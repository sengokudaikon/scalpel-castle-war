/** The plugin's data. Scalpel runs the plugin twice, in separate processes that
 *  share only `ctx.storage`: once in its main overlay, which records events,
 *  raises alerts and reads the screen, and once in the map window, which follows
 *  what the first one stored. Both load the feed, mostly from the shared cache. */

import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { changes, type EventKind } from './events'
import { type Castle, type Faction, fetchSnapshot, isLeague, LEAGUES, type LeagueName, type Snapshot } from './feed'
import { type Reading, sameAccount, toReading, War } from './model'
import { castleLabel, castleName, type NameBook } from './names'
import { readScreen, stopReader } from './scan'
import { findCastle, parseTooltip } from './tooltip'

export interface Settings {
  account: string
  /** Null: the league set in Scalpel, which may not offer SSF ones. */
  league: LeagueName | null
  /** Null: use the faction of the account's castles. */
  faction: Faction | null
  army: number
  /** Events that open the map window for a moment. */
  alerts: Record<EventKind, boolean>
  scanDelay: number
}

type Patch = Partial<Omit<Settings, 'alerts'>> & { alerts?: Partial<Settings['alerts']> }

const DEFAULTS: Settings = {
  account: '',
  league: null,
  faction: null,
  army: 0,
  alerts: { 'lost-mine': false, 'attack-mine': false, gained: false, weapon: false, destroyed: false },
  scanDelay: 150,
}

export interface LogEntry {
  /** Feed time. */
  at: number
  /** When this computer noticed. */
  seen: number
  kind: EventKind
  league: LeagueName
  index: number
  text: string
}

export type View = 'reach' | 'mine' | 'all' | 'holders' | 'activity'

interface Scan {
  ok: boolean
  /** Another castle fits almost as well. */
  unsure?: boolean
  text: string
}

export interface State {
  settings: Settings
  /** The league played, which alerts and finding a castle are about. */
  home: LeagueName
  /** The league on screen. */
  league: LeagueName
  snapshots: Partial<Record<LeagueName, Snapshot>>
  learned: NameBook
  readings: Reading[]
  log: LogEntry[]
  selected: number | null
  loading: boolean
  error: string | null
  /** What pressing Refresh did, for a few seconds. */
  refreshed: string | null
  scan: Scan | null
  /** The open list, or null for the map alone. */
  view: View | null
  /** Whether the tab shows its settings. */
  settingsOpen: boolean
}

/** What the main overlay last asked the map window to show. */
interface Focus {
  at: number
  league: LeagueName
  selected?: number | null
  scan?: Scan
  view?: View
  /** An alert opened the window. */
  alert?: true
}

const POLL_MS = 5 * 60_000
/** Older data than this isn't compared: the list of changes would be a flood. */
const COMPARE_WITHIN_MS = 60 * 60_000
export const ALERT_MS = 20_000
/** How often the map window looks for something new to follow. */
const FOLLOW_MS = 500
/** A request older than this was for an earlier look at the map. */
const FOCUS_FRESH_MS = 60_000
/** How long opening the tab may take after settings are picked in the radial menu. */
const SETTINGS_ASKED_MS = 2000
const REFRESHED_MS = 5000
const MAX_LOG = 60
const MAX_READINGS = 30
/** How far tooltip and feed commander counts may differ for a Power reading to be kept. */
const MAX_DRIFT = 0.03

const homeLeague = (name: string): LeagueName => (isLeague(name) ? name : LEAGUES[0].name)

const merge = (settings: Settings, patch: Patch | null): Settings => ({
  ...settings,
  ...patch,
  alerts: { ...settings.alerts, ...patch?.alerts },
})

export function myFaction(settings: Settings, snapshot: Snapshot | undefined): Faction | null {
  return settings.faction ?? snapshot?.castles.find((c) => sameAccount(c.account, settings.account))?.faction ?? null
}

export class Engine {
  state: State
  /** The league set in Scalpel. */
  private scalpelLeague: LeagueName
  private listeners = new Set<() => void>()
  private timers: ReturnType<typeof setTimeout>[] = []
  private closeAlert: ReturnType<typeof setTimeout> | undefined
  private clearRefreshed: ReturnType<typeof setTimeout> | undefined
  private follower = false
  private followed = ''
  private focusAt = Date.now() - FOCUS_FRESH_MS
  private settingsAsked = 0
  /** Settings are saved one change at a time; `edits` counts the changes made here. */
  private saving: Promise<void> = Promise.resolve()
  private edits = 0
  private saved = 0
  private scanning = false
  private stopped = false

  constructor(private readonly ctx: ScalpelPluginContext) {
    const home = homeLeague(ctx.getLeague())
    this.scalpelLeague = home
    this.state = {
      settings: DEFAULTS,
      home,
      league: home,
      snapshots: {},
      learned: {},
      readings: [],
      log: [],
      selected: null,
      loading: false,
      error: null,
      refreshed: null,
      scan: null,
      view: 'all',
      settingsOpen: false,
    }
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getState = (): State => this.state

  private set(patch: Partial<State>): void {
    this.state = { ...this.state, ...patch }
    for (const fn of this.listeners) fn()
  }

  /** Starts as the main copy. */
  async start(): Promise<void> {
    const last = await this.ctx.storage.get<Snapshot>('last')
    if (this.stopped) return
    if (last) this.set({ snapshots: { [last.league]: last } })
    void this.ctx.storage.set('open', await this.ctx.isOverlayVisible())
    this.ctx.onLeagueChange(() => void this.refresh())
    this.timers.push(setInterval(() => void this.refresh(), POLL_MS))
    await this.refresh()
  }

  /** Starts as the map window's copy, working only while the window is open. */
  async follow(): Promise<void> {
    this.follower = true
    this.set({ view: null })
    let told = false
    this.ctx.onOverlayVisibility((visible) => {
      told = true
      this.shown(visible)
    })
    const visible = await this.ctx.isOverlayVisible()
    if (this.stopped) return
    if (!told) {
      this.shown(visible)
      if (!visible) this.awaitShown()
    }
    const last = await this.ctx.storage.get<Snapshot>('last')
    if (last && !this.state.snapshots[last.league])
      this.set({ snapshots: { ...this.state.snapshots, [last.league]: last } })
  }

  private shown(visible: boolean): void {
    void this.ctx.storage.set('open', visible)
    this.stopTimers()
    if (visible) this.resume()
    else this.showSettings(false)
  }

  /** The window can load hidden: after a reload while it was closed, or during an
   *  alt-tab. Scalpel doesn't tell the plugin when returning from the latter shows it. */
  private awaitShown(): void {
    const look = async () => {
      const { timers } = this
      if ((await this.ctx.isOverlayVisible()) && timers === this.timers) this.shown(true)
    }
    this.timers.push(setInterval(() => void look(), FOLLOW_MS))
  }

  private resume(): void {
    this.timers.push(
      setInterval(() => void this.catchUp(), FOLLOW_MS),
      setInterval(() => void this.refresh(), POLL_MS),
    )
    void this.refresh()
  }

  /** Takes over what the other copy stored, and loads its league if that is new. */
  async catchUp(): Promise<void> {
    const { league } = this.state
    await this.sync()
    if (this.state.league !== league) await this.refresh()
  }

  private findHome(): void {
    const home = this.state.settings.league ?? this.scalpelLeague
    if (home !== this.state.home) this.set({ home, league: home, selected: null, scan: null })
  }

  private stopTimers(): void {
    for (const t of this.timers) clearInterval(t)
    this.timers = []
  }

  /** Takes over what the other copy stored. */
  async sync(): Promise<void> {
    const { storage } = this.ctx
    const edits = this.edits
    const [settings, learned, readings, log, focus, league] = await Promise.all([
      storage.get<Patch>('settings'),
      storage.get<NameBook>('names'),
      storage.get<Reading[]>('readings'),
      storage.get<LogEntry[]>('log'),
      storage.get<Focus>('focus'),
      storage.get<LeagueName>('league'),
    ])
    if (this.stopped) return
    const stored = JSON.stringify([settings, learned, readings, log])
    // Settings changed here in the meantime are newer than what was just read.
    const current = this.edits === edits && this.saved === edits
    if (current && stored !== this.followed) {
      this.followed = stored
      this.set({
        settings: merge(DEFAULTS, settings),
        learned: learned ?? {},
        readings: readings ?? [],
        log: log ?? [],
      })
    }
    // Scalpel tells neither copy about every change, and the map window's own
    // answer never changes, so the main copy looks and passes it on.
    if (this.follower) this.scalpelLeague = league ?? this.scalpelLeague
    else {
      this.scalpelLeague = homeLeague(this.ctx.getLeague())
      if (league !== this.scalpelLeague) void storage.set('league', this.scalpelLeague)
    }
    this.findHome()
    if (this.follower && focus && focus.at > this.focusAt) {
      this.focusAt = focus.at
      const { selected = null, scan = null, view = null, alert } = focus
      if (scan || view || alert) this.set({ league: focus.league, selected, scan, view, settingsOpen: false })
    }
  }

  stop(): void {
    this.stopped = true
    this.stopTimers()
    clearTimeout(this.closeAlert)
    clearTimeout(this.clearRefreshed)
    stopReader()
  }

  /** `fresh` asks GGG even when the browser's copy of the feed hasn't expired. */
  async refresh(fresh = false): Promise<void> {
    if (this.stopped) return
    await this.sync()
    this.set({ loading: true })
    const { home, league } = this.state
    const results = await Promise.allSettled([...new Set([home, league])].map((l) => this.load(l, fresh)))
    const failed = results.find((r) => r.status === 'rejected')
    if (failed) this.ctx.log('castle feed failed', failed.reason)
    this.set({
      loading: false,
      error: failed ? 'Couldn’t reach the castle feed. Trying again within 5 minutes.' : null,
    })
  }

  /** Refreshes because the player asked, so it says what came of it. */
  async refreshNow(): Promise<void> {
    const { league } = this.state
    const before = this.state.snapshots[league]?.updatedAt ?? 0
    clearTimeout(this.clearRefreshed)
    this.set({ refreshed: null })
    await this.refresh(true)
    const { error, snapshots } = this.state
    if (this.stopped || error || this.state.league !== league) return
    const newer = (snapshots[league]?.updatedAt ?? 0) > before
    this.set({ refreshed: newer ? 'Castles updated.' : 'Up to date. GGG’s feed changes about every 5 minutes.' })
    this.clearRefreshed = setTimeout(() => this.set({ refreshed: null }), REFRESHED_MS)
  }

  private async load(league: LeagueName, fresh: boolean): Promise<void> {
    const next = await fetchSnapshot(this.ctx.fetch, league, fresh)
    const prev = this.state.snapshots[league]
    if (this.stopped) return
    if (prev && prev.updatedAt > next.updatedAt) {
      // An older backup says nothing new, only that GGG's feed is down.
      if (next.backup) throw new Error('Only an older backup copy is available')
      return
    }
    this.set({ snapshots: { ...this.state.snapshots, [league]: next } })
    if (this.follower || league !== this.state.home) return
    void this.ctx.storage.set('last', next)
    if (prev && next.updatedAt - prev.updatedAt < COMPARE_WITHIN_MS) this.record(prev, next)
  }

  private record(prev: Snapshot, next: Snapshot): void {
    const { settings, learned } = this.state
    const mine = myFaction(settings, prev)
    const fresh = changes(prev, next, { faction: mine, account: settings.account }).map((e): LogEntry => {
      const name = castleLabel(e.castle, next.league, learned)
      const text = {
        'lost-mine': `You lost ${name}${e.castle.destroyed ? ': it was destroyed' : e.castle.faction ? ` to ${e.castle.faction}` : ''}`,
        'attack-mine': `${name} is under attack`,
        gained: `${mine} took ${name}${e.before.faction ? ` from ${e.before.faction}` : ''}`,
        weapon: `Siege weapon ready at ${name}`,
        destroyed: `${name} was destroyed`,
      }[e.kind]
      return { at: next.updatedAt, seen: Date.now(), kind: e.kind, league: next.league, index: e.castle.index, text }
    })
    if (!fresh.length) return
    const log = [...fresh, ...this.state.log].slice(0, MAX_LOG)
    this.set({ log })
    void this.ctx.storage.set('log', log)
    const news = fresh.find((e) => settings.alerts[e.kind])
    if (news) void this.alert(news)
  }

  /** Opens the map window on a castle for a while, unless the player already has it open. */
  private async alert({ league, index }: LogEntry): Promise<void> {
    if (this.closeAlert === undefined) {
      if (await this.ctx.isOverlayVisible()) return
      // Alt-tab hides an open window until the player is back; closing it then would lose it.
      if (await this.ctx.storage.get<boolean>('open')) return
    }
    clearTimeout(this.closeAlert)
    void this.ctx.storage.set('focus', { at: Date.now(), league, selected: index, alert: true } satisfies Focus)
    this.ctx.openOverlay()
    this.closeAlert = setTimeout(() => {
      this.closeAlert = undefined
      this.ctx.closeOverlay()
      // The window's copy isn't told when it was already hidden by alt-tab.
      void this.ctx.storage.set('open', false)
    }, ALERT_MS)
  }

  update(patch: Patch): void {
    this.set({ settings: merge(this.state.settings, patch) })
    const edit = ++this.edits
    if (patch.league !== undefined) {
      this.findHome()
      void this.refresh()
    }
    // The other copy may have changed something else since this one last looked.
    this.saving = this.saving
      .then(async () => {
        const stored = await this.ctx.storage.get<Patch>('settings')
        await this.ctx.storage.set('settings', merge(merge(DEFAULTS, stored), patch))
      })
      .catch((err) => this.ctx.log('settings not saved', err))
      .then(() => void (this.saved = edit))
  }

  view(league: LeagueName): void {
    this.set({ league, selected: null, scan: null, refreshed: null })
    void this.refresh()
  }

  select(index: number | null): void {
    this.set({ selected: index, scan: null })
  }

  showSettings(settingsOpen: boolean): void {
    this.set({ settingsOpen })
  }

  /** Shows settings in the tab that is about to open. */
  askForSettings(): void {
    this.settingsAsked = Date.now()
    this.showSettings(true)
  }

  /** Scalpel renders the tab anew whenever its panel opens or closes. It starts
   *  on the map, unless settings were just asked for. */
  tabRendered(): void {
    this.showSettings(Date.now() - this.settingsAsked < SETTINGS_ASKED_MS)
  }

  showList(view: View | null): void {
    this.set({ view })
  }

  /** Opens the map window, on a list if one is given. */
  openMap(focus: Omit<Focus, 'at' | 'league'> = {}): void {
    clearTimeout(this.closeAlert)
    this.closeAlert = undefined
    void this.ctx.storage.set('focus', { at: Date.now(), league: this.state.home, ...focus } satisfies Focus)
    this.ctx.openOverlay()
  }

  async toggleMap(): Promise<void> {
    if (!(await this.ctx.isOverlayVisible())) return this.openMap()
    clearTimeout(this.closeAlert)
    this.closeAlert = undefined
    this.ctx.closeOverlay()
  }

  /** Reads the castle tooltip on screen once and shows that castle in the map window. */
  async showOnMap(): Promise<void> {
    if (this.scanning) return
    this.scanning = true
    try {
      const { home } = this.state
      await this.sync()
      this.set({ scan: await this.scan(home) })
    } catch (err) {
      this.ctx.log('castle scan failed', err)
      this.set({ scan: { ok: false, text: 'The text reader didn’t start. It needs internet the first time.' } })
    } finally {
      this.scanning = false
    }
    const { scan, selected } = this.state
    this.openMap({ selected: scan?.ok ? selected : null, scan: scan ?? undefined })
  }

  /** `before` is the league whose castles were being kept up to date. */
  private async scan(before: LeagueName): Promise<State['scan']> {
    const text = await readScreen(this.ctx, this.state.settings.scanDelay)
    if (text === null) return { ok: false, text: 'Path of Exile wasn’t in front, so there was nothing to read.' }
    const tip = parseTooltip(text)
    if (!tip) {
      this.ctx.log('no castle tooltip in', text)
      return { ok: false, text: 'No castle tooltip found. Hover a castle on the Atlas, then press the hotkey.' }
    }
    if (this.state.home !== before || !this.state.snapshots[before]) await this.refresh()
    const { home, snapshots, learned } = this.state
    const snapshot = snapshots[home]
    if (!snapshot) return { ok: false, text: 'The castle feed hasn’t loaded yet.' }
    const match = findCastle(tip, snapshot, learned)
    if (!match) {
      this.ctx.log('no castle matches', tip)
      return { ok: false, text: `Read the tooltip, but no castle in ${home} matches it.` }
    }
    const { castle, sure } = match
    const label = castleLabel(castle, home, learned)
    this.set({ league: home, selected: castle.index })
    if (!sure) return { ok: true, unsure: true, text: `Probably ${label}. Another castle fits almost as well.` }

    if (tip.name && tip.nameExact) await this.learn(tip.name, castle, snapshot)
    // Power changes with strength, so it only says something about a feed that is as recent.
    const current =
      tip.name !== null &&
      tip.name === castleName(castle, home, this.state.learned) &&
      !castle.underAttack &&
      Math.abs((tip.commanders ?? 0) - castle.commanders) <= Math.max(3, castle.commanders * MAX_DRIFT)
    const reading = tip.power === null || !current ? null : toReading(new War(snapshot), castle, tip.power)
    if (reading) {
      const same = (r: Reading) =>
        r.league === reading.league && r.faction === reading.faction && r.held === reading.held
      const readings = [reading, ...this.state.readings.filter((r) => !same(r))].slice(0, MAX_READINGS)
      this.set({ readings })
      void this.ctx.storage.set('readings', readings)
    }
    const power = tip.power === null ? '' : `: ${tip.power.toLocaleString('en-US')} Power`
    return { ok: true, text: `Found ${tip.name ?? label}${power}` }
  }

  /** Remembers a name the feed doesn't give. A castle taken minutes ago is still
   *  someone else's in the feed, and its name would go to another castle of the
   *  same owner, so two updates of the feed have to agree. */
  private async learn(name: string, castle: Castle, { league, updatedAt }: Snapshot): Promise<void> {
    const { learned } = this.state
    if (castleName(castle, league, {}) || castleName(castle, league, learned) === name) return
    const { storage } = this.ctx
    const key = [league, castle.index, castle.x, castle.y].join('/')
    const heard = (await storage.get<Record<string, { name: string; at: number }>>('heard')) ?? {}
    const first = heard[key]
    if (first?.name !== name) return storage.set('heard', { ...heard, [key]: { name, at: updatedAt } })
    if (first.at >= updatedAt) return
    const others = Object.entries(learned[league] ?? {}).filter(([, entry]) => entry[0] !== name)
    const names: NameBook = {
      ...learned,
      [league]: { ...Object.fromEntries(others), [castle.index]: [name, castle.x, castle.y] },
    }
    this.set({ learned: names })
    await storage.set('names', names)
  }
}
