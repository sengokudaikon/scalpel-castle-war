import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ALERT_MS, Engine } from '../src/engine'
import fixture from './fixtures/trade.json'

const TOOLTIP = 'HINEKORA HOLD\nFACTION: EZOMYTE\nOWNED BY: PLAYER0#1000\nSTATIONED COMMANDERS: 897\n851,945\n567,963'
const screen = vi.hoisted(() => ({ text: '' }))
vi.mock('../src/scan', () => ({ stopReader: () => undefined, readScreen: async () => screen.text }))

/** Scalpel with both of the plugin's processes, which share only storage and the window. */
function scalpel() {
  const store = new Map<string, string>()
  const host = {
    feed: structuredClone(fixture),
    backup: null as typeof fixture | null,
    open: false,
    /** Alt-tab hides the window, but the plugin isn't told. */
    away: false,
    /** The main copy sees Scalpel's league change; the map window's copy never does. */
    league: 'Conquerors of Wraeclast',
    urls: [] as string[],
    /** How each request was allowed to use the browser's copy. */
    caches: [] as (string | undefined)[],
    onVisible: (_: boolean) => undefined as void,
  }
  const setOpen = (open: boolean) => {
    if (host.open === open) return
    host.open = open
    host.onVisible(open)
  }
  const context = (window: boolean) =>
    ({
      getLeague: () => (window ? 'Conquerors of Wraeclast' : host.league),
      onLeagueChange: () => () => undefined,
      log: () => undefined,
      fetch: async (url: string, init?: RequestInit) => {
        host.caches.push(init?.cache)
        host.urls.push(decodeURIComponent(url))
        if (!host.backup) return Response.json(host.feed)
        if (url.includes('poecdn')) throw new TypeError('Failed to fetch')
        return Response.json(host.backup)
      },
      storage: {
        get: async (k: string) => (store.has(k) ? JSON.parse(store.get(k)!) : null),
        set: async (k: string, v: unknown) => void store.set(k, JSON.stringify(v)),
      },
      openOverlay: () => setOpen(true),
      closeOverlay: () => setOpen(false),
      isOverlayVisible: async () => host.open && !host.away,
      onOverlayVisibility: (h: (v: boolean) => void) => ((host.onVisible = h), () => undefined),
    }) as unknown as ScalpelPluginContext
  return { host, main: new Engine(context(false)), map: new Engine(context(true)) }
}

/** The next feed: castle 0 falls to Karui five minutes later. */
function castleFalls(host: ReturnType<typeof scalpel>['host']) {
  host.feed = structuredClone(host.feed)
  host.feed.meta.last_update = new Date(Date.parse(host.feed.meta.last_update) + 300_000).toISOString()
  Object.assign(host.feed.data[0]!, { faction: 'Karui', account: 'other#9999' })
}

beforeEach(() => {
  vi.useFakeTimers()
  screen.text = TOOLTIP
})
afterEach(() => void vi.useRealTimers())

async function started() {
  const s = scalpel()
  await s.main.start()
  s.main.openMap()
  await s.map.follow()
  await vi.advanceTimersByTimeAsync(1000)
  return s
}

it('shows a found castle and a picked list in the map window', async () => {
  const { main, map } = await started()
  expect(map.state.view).toBeNull()
  await main.showOnMap()
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state).toMatchObject({ selected: 0, scan: { ok: true, text: 'Found Hinekora Hold: 851,945 Power' } })
  expect(map.state.readings).toHaveLength(1)

  map.select(5)
  await vi.advanceTimersByTimeAsync(2000)
  expect(map.state.selected).toBe(5)

  main.openMap({ view: 'reach' })
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state).toMatchObject({ view: 'reach', scan: null })
})

it('shows a found castle when the scan is what first opens the window', async () => {
  const { main, map } = scalpel()
  await main.start()
  await main.showOnMap()
  await map.follow()
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state.selected).toBe(0)
})

it('does not point at a castle when the scan finds none', async () => {
  const { main, map } = await started()
  main.select(7)
  screen.text = 'Kingsmarch'
  await main.showOnMap()
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state).toMatchObject({ selected: null, scan: { ok: false } })
})

it('opens the window for a chosen alert, records it once, and closes again', async () => {
  const { host, main, map } = await started()
  main.update({ account: 'player0#1000', alerts: { ...main.state.settings.alerts, 'lost-mine': true } })
  await main.toggleMap()
  expect(host.open).toBe(false)
  castleFalls(host)
  await main.refresh()
  await vi.advanceTimersByTimeAsync(1000)
  expect(host.open).toBe(true)
  expect(map.state.log.map((e) => e.text)).toEqual(['You lost Hinekora Hold to Karui'])
  expect(map.state.selected).toBe(0)
  await vi.advanceTimersByTimeAsync(ALERT_MS)
  expect(host.open).toBe(false)
})

it('leaves a window the player opened alone when an alert ends', async () => {
  const { host, main } = await started()
  main.update({ account: 'player0#1000', alerts: { ...main.state.settings.alerts, 'lost-mine': true } })
  castleFalls(host)
  await main.refresh()
  await vi.advanceTimersByTimeAsync(ALERT_MS * 2)
  expect(host.open).toBe(true)
})

it('opens the tab on the map, even if settings were left open', () => {
  const { main } = scalpel()
  main.showSettings(true)
  main.tabRendered()
  expect(main.getState().settingsOpen).toBe(false)
})

it('keeps settings picked in the radial menu while the panel opens, then forgets them', async () => {
  const { main } = scalpel()
  main.askForSettings()
  main.tabRendered()
  main.tabRendered()
  expect(main.getState().settingsOpen).toBe(true)
  await vi.advanceTimersByTimeAsync(5000)
  main.tabRendered()
  expect(main.getState().settingsOpen).toBe(false)
})

it('keeps settings changed in the window and in the tab', async () => {
  const { main, map } = await started()
  map.update({ account: 'player0#1' })
  map.update({ account: 'player0#1000' })
  await map.sync()
  expect(map.state.settings.account).toBe('player0#1000')
  await vi.advanceTimersByTimeAsync(100)
  main.update({ army: 5000 })
  await vi.advanceTimersByTimeAsync(1000)
  await main.sync()
  for (const { state } of [main, map]) expect(state.settings).toMatchObject({ account: 'player0#1000', army: 5000 })
})

it('closes the window\u2019s settings when it hides or is asked to show something', async () => {
  const { main, map } = await started()
  map.showSettings(true)
  main.openMap({ view: 'mine' })
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state).toMatchObject({ settingsOpen: false, view: 'mine' })
  map.showSettings(true)
  await main.toggleMap()
  expect(map.state.settingsOpen).toBe(false)
})

it('says what pressing Refresh did, and not what the timer did', async () => {
  const { host, map } = await started()
  expect(map.state.refreshed).toBeNull()
  await map.refreshNow()
  expect(map.state.refreshed).toBe('Up to date. GGG’s feed changes about every 5 minutes.')
  await vi.advanceTimersByTimeAsync(5000)
  expect(map.state.refreshed).toBeNull()
  castleFalls(host)
  await map.refreshNow()
  expect(map.state.refreshed).toBe('Castles updated.')
  map.stop()
})

it('looks past the browser’s copy of the feed only when Refresh is pressed', async () => {
  const { host, map } = await started()
  expect(host.caches).not.toContain('no-cache')
  host.caches.length = 0
  await map.refreshNow()
  expect(host.caches).toEqual(['no-cache'])
  map.stop()
})

it('still opens the window for an alert after the plugin was reloaded with the window closed', async () => {
  const { host, main, map } = scalpel()
  await main.start()
  await map.follow()
  main.update({ account: 'player0#1000', alerts: { ...main.state.settings.alerts, 'lost-mine': true } })
  await vi.advanceTimersByTimeAsync(1000)
  host.caches.length = 0
  castleFalls(host)
  await main.refresh()
  expect(host.caches).toHaveLength(1)
  expect(host.open).toBe(true)
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state.selected).toBe(0)
  main.stop()
  map.stop()
})

it('works after loading during an alt-tab, which Scalpel ends without telling the plugin', async () => {
  const { host, main, map } = scalpel()
  await main.start()
  main.openMap()
  host.away = true
  await map.follow()
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state.loading).toBe(false)
  host.away = false
  await vi.advanceTimersByTimeAsync(1000)
  main.openMap({ view: 'reach' })
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state.view).toBe('reach')
  main.stop()
  map.stop()
})

it('says the feed is down when only an older backup is left', async () => {
  const { host, map } = await started()
  host.backup = structuredClone(fixture)
  host.backup.meta.last_update = new Date(Date.parse(fixture.meta.last_update) - 6 * 3_600_000).toISOString()
  await map.refreshNow()
  expect(map.state.refreshed).toBeNull()
  expect(map.state.error).toContain('reach the castle feed')
  expect(map.state.snapshots['Conquerors of Wraeclast']?.backup).toBeUndefined()
  map.stop()
})

const SSF = 'SSF Conquerors of Wraeclast'
const HC = 'HC Conquerors of Wraeclast'

/** The same castles, some minutes later. */
function later(host: ReturnType<typeof scalpel>['host'], minutes = 5) {
  host.feed = structuredClone(host.feed)
  host.feed.meta.last_update = new Date(Date.parse(host.feed.meta.last_update) + minutes * 60_000).toISOString()
}

it('uses the league picked in settings for alerts and finding, in both copies', async () => {
  const { main, map } = await started()
  main.update({ league: SSF })
  await vi.advanceTimersByTimeAsync(1000)
  expect(main.state).toMatchObject({ home: SSF, league: SSF })
  expect(map.state).toMatchObject({ home: SSF, league: SSF })
  expect(map.state.snapshots[SSF]).toBeDefined()
  await main.showOnMap()
  await vi.advanceTimersByTimeAsync(1000)
  expect(map.state).toMatchObject({ league: SSF, selected: 0, scan: { ok: true } })
  map.stop()
})

it('follows a league change in Scalpel that neither copy is told about', async () => {
  const { host, main, map } = await started()
  host.league = HC
  await main.showOnMap()
  await vi.advanceTimersByTimeAsync(1000)
  expect(main.state.home).toBe(HC)
  expect(map.state).toMatchObject({ home: HC, league: HC, selected: 0 })
  host.urls = []
  await vi.advanceTimersByTimeAsync(300_000)
  expect(host.urls.some((u) => u.endsWith(`/${HC}`))).toBe(true)
  expect(host.urls.some((u) => u.endsWith('/Conquerors of Wraeclast'))).toBe(false)
  map.stop()
})

it('loads the new league when the tab opens after a league change', async () => {
  const { host, main, map } = await started()
  host.league = HC
  await main.catchUp()
  expect(main.state.league).toBe(HC)
  expect(main.state.snapshots[HC]).toBeDefined()
  map.stop()
})

it('remembers a castle name only once two feed updates agree on it', async () => {
  const { host, main, map } = await started()
  host.league = HC
  await main.showOnMap()
  await main.showOnMap()
  expect(main.state.learned[HC]).toBeUndefined()
  expect(main.state.readings).toEqual([])
  later(host)
  await main.refresh()
  await main.showOnMap()
  expect(main.state.learned[HC]?.[0]?.[0]).toBe('Hinekora Hold')
  expect(main.state.readings).toHaveLength(1)
  map.stop()
})

it('replaces a wrongly remembered name', async () => {
  const { host, main, map } = await started()
  host.league = HC
  for (const title of ['RASHI HOLD', 'HINEKORA HOLD'])
    for (let i = 0; i < 2; i++) {
      screen.text = TOOLTIP.replace('HINEKORA HOLD', title)
      later(host)
      await main.refresh()
      await main.showOnMap()
    }
  expect(main.state.learned[HC]?.[0]?.[0]).toBe('Hinekora Hold')
  map.stop()
})

it('does not close a window the player opened when an alert comes while alt-tabbed', async () => {
  const { host, main, map } = await started()
  main.update({ account: 'player0#1000', alerts: { 'lost-mine': true } })
  host.away = true
  castleFalls(host)
  await main.refresh()
  await vi.advanceTimersByTimeAsync(ALERT_MS * 2)
  expect(main.state.log).toHaveLength(1)
  expect(host.open).toBe(true)
  map.stop()
})

it('still raises later alerts after one that opened the window itself', async () => {
  const { host, main, map } = await started()
  await main.toggleMap()
  await vi.advanceTimersByTimeAsync(100)
  main.update({ account: 'player0#1000', faction: 'Ezomyte', alerts: { 'lost-mine': true, gained: true } })
  castleFalls(host)
  await main.refresh()
  await vi.advanceTimersByTimeAsync(ALERT_MS - 100)
  // Away when it closes, so the window's copy isn't told.
  host.onVisible = () => undefined
  await vi.advanceTimersByTimeAsync(200)
  expect(host.open).toBe(false)
  later(host)
  Object.assign(host.feed.data[0]!, { faction: 'Ezomyte', account: 'player0#1000' })
  await main.refresh()
  await vi.advanceTimersByTimeAsync(10)
  expect(host.open).toBe(true)
  map.stop()
})

it('keeps an alert turned on in the other copy', async () => {
  const { main, map } = await started()
  map.update({ alerts: { 'lost-mine': true } })
  await vi.advanceTimersByTimeAsync(10)
  main.update({ alerts: { weapon: true } })
  await vi.advanceTimersByTimeAsync(1000)
  await main.sync()
  for (const { state } of [main, map]) expect(state.settings.alerts).toMatchObject({ 'lost-mine': true, weapon: true })
  map.stop()
})

it('tells the player when their own castle is destroyed', async () => {
  const { host, main, map } = await started()
  main.update({ account: 'player0#1000', alerts: { 'lost-mine': true } })
  await main.toggleMap()
  later(host)
  Object.assign(host.feed.data[0]!, { flags: { Destroyed: true } })
  await main.refresh()
  await vi.advanceTimersByTimeAsync(10)
  expect(host.open).toBe(true)
  expect(main.state.log.map((e) => e.text)).toContain('You lost Hinekora Hold: it was destroyed')
  map.stop()
})
