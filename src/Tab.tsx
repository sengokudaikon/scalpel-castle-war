import { SettingSelectBox, SettingToggleBox } from '@scalpelpoe/plugin-sdk'
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ALERT_MS, type Engine, myFaction, type Settings, type View } from './engine'
import type { EventKind } from './events'
import { type Castle, type Faction, FACTIONS, LEAGUES, type LeagueName } from './feed'
import { count, duration, inAbout, rough, sameAccount, War } from './model'
import { castleLabel } from './names'
import { CSS } from './style'
import { Mark, UI_ICONS } from './theme'
import { WarMap } from './WarMap'

const STALE_MS = 20 * 60_000
/** Castles change hands too often for a longer forecast to mean anything. */
const FORECAST_HOURS = 72

const VIEWS: [View, string][] = [
  ['reach', 'In reach'],
  ['mine', 'Mine'],
  ['all', 'All'],
  ['holders', 'Holders'],
  ['activity', 'Activity'],
]

const ALERTS: [EventKind, string][] = [
  ['lost-mine', 'I lose a castle'],
  ['attack-mine', 'My castle is attacked'],
  ['gained', 'My faction takes a castle'],
  ['weapon', 'A siege weapon is ready'],
  ['destroyed', 'A castle is destroyed'],
]

const percent = (strength: number) => `${(strength * 100).toFixed(1)}%`
const rate = (perHour: number) => `${perHour > 0 ? '+' : ''}${perHour.toFixed(2)}% an hour`

interface Props {
  engine: Engine
  openExternal: (url: string) => void
  /** Whether Scalpel can open a radial menu for this plugin. */
  ring: boolean
  /** The separate map window: the map fills it and the rest is a panel below. */
  popped?: boolean
}

export function Tab({ engine, openExternal, ring, popped = false }: Props) {
  const state = useSyncExternalStore(engine.subscribe, engine.getState)
  const { settings, league, learned, readings, selected, view, settingsOpen } = state
  const snapshot = state.snapshots[league]
  const [search, setSearch] = useState('')
  const [only, setOnly] = useState<Faction | null>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (!popped) void engine.catchUp()
    const t = setInterval(() => setNow(Date.now()), popped ? 5000 : 30_000)
    return () => clearInterval(t)
  }, [engine, popped])

  const map = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected !== null && !popped) map.current?.scrollIntoView({ block: 'nearest' })
  }, [selected, popped])

  const war = useMemo(() => (snapshot ? new War(snapshot, readings) : null), [snapshot, readings])
  const mine = myFaction(settings, snapshot)
  const label = (c: Castle) => castleLabel(c, league, learned)
  const isMine = (c: Castle) => sameAccount(c.account, settings.account)

  const reach = useMemo(() => {
    if (!war || !mine || settings.army <= 0) return []
    return war.snapshot.castles
      .filter((c) => c.faction !== mine)
      .flatMap((castle) => {
        const hours = war.hoursUntilReach(castle, settings.army)
        return hours === null || hours > FORECAST_HOURS ? [] : [{ castle, hours }]
      })
      .sort((a, b) => a.hours - b.hours || war.siegePower(a.castle) - war.siegePower(b.castle))
  }, [war, mine, settings.army])

  const listed = useMemo(() => {
    if (!war) return []
    const text = search.trim().toLowerCase()
    const pool =
      view === 'reach'
        ? reach.map((r) => r.castle)
        : view === 'mine'
          ? war.snapshot.castles.filter(isMine)
          : war.snapshot.castles
    const found = pool.filter(
      (c) =>
        (!only || c.faction === only) &&
        (!text || label(c).toLowerCase().includes(text) || (c.account ?? '').toLowerCase().includes(text)),
    )
    return view === 'reach'
      ? found
      : found.sort((a, b) => Number(a.destroyed) - Number(b.destroyed) || a.strength - b.strength)
  }, [war, view, reach, search, only, settings.account, learned])

  const narrowed = only !== null || search.trim() !== '' || view === 'reach' || view === 'mine'
  const highlight = useMemo(() => (narrowed ? new Set(listed.map((c) => c.index)) : null), [narrowed, listed])
  const castle = war?.byIndex.get(selected ?? -1)
  const age = snapshot ? now - snapshot.updatedAt : 0

  const alerts = popped
    ? state.log.filter((e) => e.league === league && settings.alerts[e.kind] && Date.now() - e.seen < 2 * ALERT_MS)
    : []

  const foot = (!popped || settingsOpen) && (
    <div className="cw-foot">
      This product isn't affiliated with or endorsed by Grinding Gear Games in any way.{' '}
      <a
        href="https://github.com/sengokudaikon/scalpel-castle-war"
        onClick={(e) => {
          e.preventDefault()
          openExternal(e.currentTarget.href)
        }}
      >
        Source code
      </a>
    </div>
  )

  if (settingsOpen) {
    return (
      <div className="cw">
        <style>{CSS}</style>
        <div className="cw-row">
          <button type="button" className="cw-btn" onClick={() => engine.showSettings(false)}>
            <Icon name="back" />
            Back to map
          </button>
        </div>
        <SettingsForm ring={ring} settings={settings} onChange={(p) => engine.update(p)} />
        {foot}
      </div>
    )
  }

  const factions = (
    <div className="cw-factions" role="group" aria-label="Show one faction" data-only={only ?? undefined}>
      {FACTIONS.map((f) => (
        <button
          key={f}
          type="button"
          className="cw-btn"
          aria-pressed={only === f}
          aria-label={`${f}, ${war?.heldBy(f)} castles${f === mine ? ', your faction' : ''}`}
          title={f === mine ? `${f}, your faction` : f}
          onClick={() => setOnly(only === f ? null : f)}
        >
          <Mark faction={f} size={12} />
          {!popped && f} <strong>{war?.heldBy(f)}</strong>
          {!popped && f === mine && <span className="cw-dim">you</span>}
        </button>
      ))}
    </div>
  )

  return (
    <div className={popped ? 'cw cw-popped' : 'cw'}>
      <style>{CSS}</style>
      <div className="cw-row">
        <select
          className="cw-field cw-league"
          aria-label="League"
          value={league}
          onChange={(e) => engine.view(e.target.value as LeagueName)}
        >
          {LEAGUES.map((l) => (
            <option key={l.name} value={l.name}>
              {l.label}
            </option>
          ))}
        </select>
        {popped && war && factions}
        <span className="cw-grow" />
        <span
          className="cw-dim cw-age"
          title="Age of the castle feed"
          style={age > STALE_MS ? { color: 'var(--warn)' } : undefined}
        >
          {snapshot ? `${duration(age)} ago` : state.loading ? 'Loading' : ''}
        </span>
        <button
          type="button"
          className="cw-btn cw-icon cw-quiet"
          aria-label="Refresh"
          title="Refresh"
          disabled={state.loading}
          onClick={() => void engine.refreshNow()}
        >
          <Icon name="refresh" />
        </button>
        <button
          type="button"
          className={popped ? 'cw-btn cw-icon cw-quiet' : 'cw-btn'}
          aria-label="Settings"
          title="Settings"
          onClick={() => engine.showSettings(true)}
        >
          <Icon name="settings" />
          {!popped && 'Settings'}
        </button>
      </div>

      {alerts.slice(0, 1).map((e) => (
        <button
          key={`${e.at}-${e.kind}-${e.index}`}
          type="button"
          className="cw-notice"
          style={tone('--accent')}
          onClick={() => engine.select(e.index)}
        >
          <Icon name="event" />
          <span className="cw-grow">{e.text}</span>
          {alerts.length > 1 && <span className="cw-dim">{alerts.length - 1} more in Activity</span>}
        </button>
      ))}
      {/* In the window the castle's own card already says what was found. */}
      {state.scan && !(popped && state.scan.ok && !state.scan.unsure) && (
        <Notice ok={state.scan.ok && !state.scan.unsure}>{state.scan.text}</Notice>
      )}
      {state.error && <Notice>{state.error}</Notice>}
      {!state.error && snapshot?.backup && age > STALE_MS && (
        <Notice>{`Can’t reach GGG’s live feed from here. This is a backup copy from ${duration(age)} ago.`}</Notice>
      )}
      {state.refreshed && <Notice ok={state.refreshed === 'Castles updated.'}>{state.refreshed}</Notice>}
      {!popped && !settings.account.trim() && !settings.faction && settings.army <= 0 && (
        <div className="cw-card cw-row">
          <span className="cw-grow">Add your account and army Power to see what you can siege.</span>
          <button type="button" className="cw-btn" onClick={() => engine.showSettings(true)}>
            Set up
          </button>
        </div>
      )}

      {war && (
        <>
          {!popped && factions}
          <div ref={map} className="cw-map">
            <WarMap
              key={league}
              war={war}
              label={label}
              isMine={isMine}
              highlight={highlight}
              selected={selected}
              onSelect={(i) => engine.select(i)}
              height={popped ? '100%' : 400}
            />
          </div>
          <div className="cw-panel">
            {castle && (
              <Details
                war={war}
                castle={castle}
                label={label}
                mine={mine}
                army={settings.army}
                now={now}
                short={popped}
                onSelect={(i) => engine.select(i)}
              />
            )}
            <div className="cw-tabs" role="group" aria-label="Lists">
              {VIEWS.map(([v, text]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => engine.showList(popped && view === v ? null : v)}
                >
                  {text}
                </button>
              ))}
            </div>
            {(view === 'all' || view === 'reach' || view === 'mine') && (
              <input
                type="text"
                className="cw-field"
                aria-label="Search castles"
                placeholder="Castle or player"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
            {list()}
          </div>
        </>
      )}
      {foot}
    </div>
  )

  function list(): ReactNode {
    if (!war || !view) return null
    if (view === 'activity') {
      const log = state.log.filter((e) => e.league === league)
      if (!log.length) return <Empty>Changes show up here while Scalpel is running.</Empty>
      return (
        <div className="cw-list">
          {log.map((e, i) => (
            <button key={`${e.at}-${i}`} type="button" className="cw-item" onClick={() => engine.select(e.index)}>
              <span>{e.text}</span>
              <span className="cw-dim">{duration(now - e.at)} ago</span>
            </button>
          ))}
        </div>
      )
    }
    if (view === 'holders')
      return <Holders war={war} only={only} onPick={(name) => (setSearch(name), engine.showList('all'))} />
    if (view === 'mine' && !settings.account.trim()) return needsSetup('Add your account name to list your castles.')
    if (view === 'reach' && (!mine || settings.army <= 0)) {
      return needsSetup('Add your faction and army Power to see what you can siege.')
    }
    if (view === 'reach' && !reach.length) return <Empty>Nothing in reach within {FORECAST_HOURS} hours.</Empty>
    if (!listed.length) return <Empty>No castles match.</Empty>
    return (
      <div className="cw-list">
        {listed.map((c) => (
          <button key={c.index} type="button" className="cw-item" onClick={() => engine.select(c.index)}>
            {c.faction && !c.destroyed ? <Mark faction={c.faction} /> : <span>✕</span>}
            <span>{label(c)}</span>
            <span className="cw-dim">{c.destroyed ? 'destroyed' : c.account}</span>
            <span>{value(c)}</span>
          </button>
        ))}
      </div>
    )

    function needsSetup(text: string): ReactNode {
      return (
        <Empty>
          {text}
          <button type="button" className="cw-btn" onClick={() => engine.showSettings(true)}>
            Open settings
          </button>
        </Empty>
      )
    }

    function value(c: Castle): string {
      if (c.destroyed || !war) return ''
      if (view === 'reach') {
        const hours = reach.find((r) => r.castle === c)?.hours ?? 0
        return `needs ${rough(war.siegePower(c))}, ${hours === 0 ? 'can start now' : inAbout(hours)}`
      }
      if (view === 'mine') {
        const add = war.commandersToHold(c)
        return `${percent(c.strength)}, ${add ? `${add} more commanders to hold` : 'holding'}`
      }
      return percent(c.strength)
    }
  }
}

const Empty = ({ children }: { children: ReactNode }) => <div className="cw-empty">{children}</div>

const Icon = ({ name }: { name: keyof typeof UI_ICONS }) => UI_ICONS[name]

const tone = (color: string) => ({ '--tone': `var(${color})` }) as CSSProperties

const Notice = ({ ok = false, children }: { ok?: boolean; children: ReactNode }) => (
  <div className="cw-notice" role="status" style={tone(ok ? '--match' : '--warn')}>
    <Icon name={ok ? 'found' : 'warn'} />
    <span>{children}</span>
  </div>
)

function Holders({ war, only, onPick }: { war: War; only: Faction | null; onPick: (account: string) => void }) {
  const held = new Map<string, Castle[]>()
  for (const c of war.snapshot.castles) {
    if (c.account && c.faction && !c.destroyed && (!only || c.faction === only)) {
      held.set(c.account, [...(held.get(c.account) ?? []), c])
    }
  }
  const rows = [...held].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 25)
  return (
    <div className="cw-list">
      {rows.map(([account, castles]) => (
        <button key={account} type="button" className="cw-item" onClick={() => onPick(account)}>
          <Mark faction={castles[0]!.faction!} />
          <span>{account}</span>
          <span>{castles.length === 1 ? '1 castle' : `${castles.length} castles`}</span>
        </button>
      ))}
    </div>
  )
}

function Details(p: {
  war: War
  castle: Castle
  label: (c: Castle) => string
  mine: Faction | null
  army: number
  now: number
  short: boolean
  onSelect: (index: number | null) => void
}) {
  const { war, castle: c, label, now } = p
  const enemies = war.enemies(c)
  const add = war.commandersToHold(c)
  const facts: [string, ReactNode][] = []
  if (!c.destroyed) {
    facts.push(
      ['Owner', c.account ?? 'nobody'],
      [
        'Strength',
        c.strength >= 1 && war.hourly(c) >= 0 ? '100%, holding' : `${percent(c.strength)}, ${rate(war.hourly(c))}`,
      ],
      ['Power', `about ${rough(war.power(c))}`],
      ['Commanders', add ? `${count(c.commanders)}, ${count(add)} short of holding` : count(c.commanders)],
    )
    if (c.capturedAt && !p.short) facts.push(['Held for', duration(now - c.capturedAt)])
  }
  if (c.underAttack) facts.push(['Attack', 'under attack'])
  if (c.bloodMoon) facts.push(['Event', 'Blood Moon'])
  if (c.weaponPrepared) facts.push(['Siege weapon', 'ready'])
  else if (c.weaponReadyAt)
    facts.push(['Siege weapon', c.weaponReadyAt > now ? `ready in ${duration(c.weaponReadyAt - now)}` : 'due now'])
  else if (c.weaponPreparing) facts.push(['Siege weapon', 'being prepared'])
  else if (c.hasWeapon) facts.push(['Siege weapon', 'here'])
  const [verdict, color] = siegeAnswer()
  return (
    <div className="cw-card">
      <div className="cw-row">
        {c.faction && !c.destroyed && <Mark faction={c.faction} size={12} />}
        <span className="cw-title">{label(c)}</span>
        <span className="cw-dim cw-grow">{c.faction}</span>
        <button
          type="button"
          className="cw-btn cw-icon cw-quiet"
          aria-label="Close castle"
          onClick={() => p.onSelect(null)}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="cw-verdict" style={{ color: `var(${color})` }}>
        {verdict}
      </div>
      <dl className="cw-facts">
        {facts.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      {!p.short && (
        <div className="cw-near">
          <span className="cw-dim">Neighbours</span>
          {war.neighbours(c).map((n) => (
            <button key={n.index} type="button" className="cw-btn" onClick={() => p.onSelect(n.index)}>
              {n.faction && !n.destroyed ? <Mark faction={n.faction} size={9} /> : '✕'}
              {label(n)}
              {enemies.includes(n) && <span className="cw-dim">enemy</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  /** What the player most wants to know about this castle, and its colour. */
  function siegeAnswer(): [string, string] {
    if (c.destroyed) return ['Destroyed', '--text-dim']
    if (!c.faction) return ['Nobody holds it', '--text-dim']
    if (c.faction === p.mine)
      return add
        ? [`Your faction is losing it: ${count(add)} more commanders would hold it`, '--warn']
        : ['Your faction is holding it', '--text']
    const needed = `about ${rough(war.siegePower(c))}`
    if (p.army <= 0) return [`A siege needs ${needed} Power`, '--text']
    const hours = war.hoursUntilReach(c, p.army)
    if (hours === 0) return [`You can start a siege: needs ${needed}, more to win`, '--match']
    if (hours !== null && hours <= FORECAST_HOURS)
      return [`In reach ${inAbout(hours)}: needs ${needed} now`, '--accent']
    return [`Out of reach: needs ${needed}, you have ${count(p.army)}`, '--text']
  }
}

const FROM_SCALPEL = 'scalpel'
const FROM_CASTLES = 'auto'

function SettingsForm({
  ring,
  settings: s,
  onChange,
}: {
  ring: boolean
  settings: Settings
  onChange: Engine['update']
}) {
  return (
    <div>
      <section className="cw-group">
        <div className="settings-section-title">You</div>
        <div>
          <label htmlFor="cw-account">Account name</label>
          <input
            id="cw-account"
            type="text"
            className="cw-field"
            placeholder="name#1234"
            value={s.account}
            onChange={(e) => onChange({ account: e.target.value })}
          />
        </div>
        <SettingSelectBox
          label="League"
          value={s.league ?? FROM_SCALPEL}
          options={[
            { value: FROM_SCALPEL, label: 'Same as Scalpel' },
            ...LEAGUES.map((l) => ({ value: l.name, label: l.label })),
          ]}
          onChange={(v) => onChange({ league: LEAGUES.find((l) => l.name === v)?.name ?? null })}
        />
        <SettingSelectBox
          label="Faction"
          value={s.faction ?? FROM_CASTLES}
          options={[
            { value: FROM_CASTLES, label: 'From my castles' },
            ...FACTIONS.map((f) => ({ value: f, label: f })),
          ]}
          onChange={(v) => onChange({ faction: FACTIONS.find((f) => f === v) ?? null })}
        />
        <div>
          <label htmlFor="cw-army">Army Power</label>
          <input
            id="cw-army"
            type="text"
            className="cw-field"
            inputMode="numeric"
            placeholder="60,000"
            value={s.army ? count(s.army) : ''}
            onChange={(e) => onChange({ army: Number(e.target.value.replace(/\D/g, '')) })}
          />
        </div>
      </section>
      <section className="cw-group">
        <div className="settings-section-title">Alerts</div>
        <p className="cw-hint">
          Open the map window for {ALERT_MS / 1000} seconds when one of these happens. The castle feed runs minutes
          behind, so news of an attack often comes too late.
        </p>
        <div>
          {ALERTS.map(([kind, text]) => (
            <SettingToggleBox
              key={kind}
              inlineLabel
              label={text}
              checked={s.alerts[kind]}
              onChange={(on) => onChange({ alerts: { [kind]: on } })}
            />
          ))}
        </div>
      </section>
      <section className="cw-group">
        <div className="settings-section-title">Finding a castle</div>
        <p className="cw-hint">
          {ring
            ? 'Bind “Castle war menu” in Scalpel’s Macros settings. Hover a castle on the Atlas, open the menu and pick “Find this castle”.'
            : 'Bind “Find castle on map” in Scalpel’s Macros settings, then press it while hovering a castle on the Atlas.'}{' '}
          It takes one picture of the game, which is read on this computer and not saved or sent anywhere.
        </p>
        <div>
          <label htmlFor="cw-delay">Wait before the picture, in milliseconds</label>
          <input
            id="cw-delay"
            type="number"
            className="cw-field"
            min={0}
            max={2000}
            step={50}
            value={s.scanDelay}
            onChange={(e) => onChange({ scanDelay: Math.min(2000, Math.max(0, Number(e.target.value) || 0)) })}
          />
        </div>
      </section>
    </div>
  )
}
