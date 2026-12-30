import type { PluginTeardown, ScalpelPluginContext } from '@scalpelpoe/plugin-sdk'
import { createRoot } from 'react-dom/client'
import { Engine } from './engine'
import { Tab } from './Tab'
import { ICON, RING_ICONS } from './theme'

/** Newer than the published SDK types, and missing from older Scalpel versions. */
type Host = ScalpelPluginContext & {
  openRadialMenu?: (items: { id: string; label: string; icon?: string }[]) => Promise<string | null>
}

const RING = [
  { id: 'find', label: 'Find this castle', icon: RING_ICONS.find },
  { id: 'window', label: 'Show or hide map', icon: RING_ICONS.window },
  { id: 'reach', label: 'In reach', icon: RING_ICONS.reach },
  { id: 'mine', label: 'My castles', icon: RING_ICONS.mine },
  { id: 'settings', label: 'Settings', icon: RING_ICONS.settings },
]

export default function activate(ctx: Host): PluginTeardown {
  const engine = new Engine(ctx)
  const ring = ctx.openRadialMenu !== undefined
  // Scalpel runs this function once in each of its windows. The map window
  // shows itself by rendering the overlay, before this fires.
  const start = setTimeout(() => void engine.start().catch((err) => ctx.log('start failed', err)), 1000)

  const openRing = async () => {
    const picked = await ctx.openRadialMenu?.(RING)
    if (picked === 'find') await engine.showOnMap()
    else if (picked === 'window') await engine.toggleMap()
    else if (picked === 'reach' || picked === 'mine') engine.openMap({ view: picked })
    else if (picked === 'settings') {
      engine.askForSettings()
      ctx.openTab()
    }
  }

  const show = (container: HTMLElement, popped: boolean) => {
    const root = createRoot(container)
    root.render(<Tab engine={engine} openExternal={ctx.openExternal} ring={ring} popped={popped} />)
    return () => root.unmount()
  }

  ctx.registerTab({
    label: 'Castle War',
    icon: ICON,
    render: (container) => {
      engine.tabRendered()
      return show(container, false)
    },
  })
  ctx.registerHotkey(
    { label: ring ? 'Castle war menu' : 'Find castle on map' },
    () => void (ring ? openRing() : engine.showOnMap()).catch((err) => ctx.log('hotkey failed', err)),
  )
  ctx.registerOverlay(
    {
      title: 'Castle War',
      icon: ICON,
      // One hotkey is enough when it opens a menu.
      hotkeyLabel: ring ? undefined : 'Show or hide castle map',
      defaultSize: { width: 440, height: 580 },
      defaultPosition: { fracX: 1, fracY: 0.2 },
      snapPositions: [{ fracX: 0, fracY: 0.2 }],
    },
    (container) => {
      clearTimeout(start)
      void engine.follow()
      return show(container, true)
    },
  )
  return () => {
    clearTimeout(start)
    engine.stop()
  }
}
