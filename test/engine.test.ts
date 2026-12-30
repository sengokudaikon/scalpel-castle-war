import type { ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ALERT_MS, Engine } from '../src/engine'
import fixture from './fixtures/trade.json'

const TOOLTIP =
  'HINEKORA HOLD\nFACTION: EZOMYTE\nOWNED BY: PLAYER0#1000\nSTATIONED COMMANDERS: 897\n851,945\n567,963'
const screen = vi.hoisted(() => ({ text: '' }))
vi.mock('../src/scan', () => ({ stopReader: () => undefined, readScreen: async () => screen.text }))

/** Scalpel with both of the plugin's processes, which share only storage and the window. */
function scalpel() {
  const store = new Map<string, string>()
  const host = { feed: structuredClone(fixture), open: false, onVisible: (_: boolean) => undefined as void }
  const setOpen = (open: boolean) => {
    if (host.open === open) return
    host.open = open
    host.onVisible(open)
  }
  const context = () =>
    ({
      getLeague: () => 'Conquerors of Wraeclast',
      onLeagueChange: () => () => undefined,
      log: () => undefined,
      fetch: async () => Response.json(host.feed),
      storage: {
        get: async (k: string) => (store.has(k) ? JSON.parse(store.get(k)!) : null),
        set: async (k: string, v: unknown) => void store.set(k, JSON.stringify(v)),
      },
      openOverlay: () => setOpen(true),
      closeOverlay: () => setOpen(false),
      isOverlayVisible: async () => host.open,
      onOverlayVisibility: (h: (v: boolean) => void) => ((host.onVisible = h), () => undefined),
    }) as unknown as ScalpelPluginContext
  return { host, main: new Engine(context()), map: new Engine(context()) }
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
  expect(map.state.refreshed).toBe('Nothing newer yet.')
  await vi.advanceTimersByTimeAsync(5000)
  expect(map.state.refreshed).toBeNull()
  castleFalls(host)
  await map.refreshNow()
  expect(map.state.refreshed).toBe('Castles updated.')
  map.stop()
})
