import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import type { Castle } from './feed'
import { rough, type War } from './model'
import { COLOR, SHAPE, UI_ICONS } from './theme'

interface Props {
  war: War
  label: (c: Castle) => string
  isMine: (c: Castle) => boolean
  /** Castles to keep bright; null keeps all. */
  highlight: ReadonlySet<number> | null
  selected: number | null
  onSelect: (index: number | null) => void
  /** CSS height of the map. */
  height: number | string
}

const STEP = 20
const R = 6.5
const PAD = 22
/** Smallest marker radius on screen, and how far a small map may enlarge markers to get there. */
const MIN_PX = 3
const MAX_GROWTH = 1.9
/** How far from a castle, in screen px, the pointer still picks it. */
const PICK_PX = 14

const STAR = 'M7-12L8.6-8.6L12-8L9.4-5.6L10-2L7-3.8L4-2L4.6-5.6L2-8L5.4-8.6Z'

/** The Atlas is the block grid with y pointing up, turned 45 degrees. */
export const project = (c: Pick<Castle, 'x' | 'y'>): [number, number] => [
  (c.x - c.y) * Math.SQRT1_2 * STEP,
  -(c.x + c.y) * Math.SQRT1_2 * STEP,
]

export function WarMap({ war, label, isMine, highlight, selected, onSelect, height }: Props) {
  const { castles, league } = war.snapshot
  const [hover, setHover] = useState<number | null>(null)
  const [keyOpen, setKeyOpen] = useState(false)
  const [zoom, setZoom] = useState({ k: 1, x: 0, y: 0 })
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  const at = useMemo(() => new Map(castles.map((c) => [c.index, project(c)])), [castles])
  const box = useMemo(() => {
    const xs = [...at.values()].map((p) => p[0])
    const ys = [...at.values()].map((p) => p[1])
    const x = Math.min(...xs) - PAD
    const y = Math.min(...ys) - PAD
    return { x, y, w: Math.max(...xs) + PAD - x, h: Math.max(...ys) + PAD - y }
  }, [at])
  const [shown, setShown] = useState({ w: 540, h: 400 })
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      if (width && height) setShown({ w: width, h: height })
    })
    watch.observe(svg.current!)
    return () => watch.disconnect()
  }, [])

  const links = useMemo(
    () =>
      castles.flatMap((c) =>
        war
          .neighbours(c)
          .filter((n) => n.index > c.index || !n.neighbours.includes(c.index))
          .map((n) => ({ c, n, front: war.enemies(c).includes(n) })),
      ),
    [war, castles],
  )

  const view = { x: box.x + zoom.x, y: box.y + zoom.y, w: box.w / zoom.k, h: box.h / zoom.k }
  /** Map units per screen px, allowing for the empty margin around the viewBox. */
  const unit = () => {
    const r = svg.current!.getBoundingClientRect()
    return { r, u: Math.max(view.w / r.width, view.h / r.height) }
  }
  const clamp = (k: number, x: number, y: number) => ({
    k,
    x: Math.min(box.w - box.w / k, Math.max(0, x)),
    y: Math.min(box.h - box.h / k, Math.max(0, y)),
  })
  const zoomBy = (factor: number, fx = 0.5, fy = 0.5) =>
    setZoom((z) => {
      const k = Math.min(6, Math.max(1, z.k * factor))
      return clamp(k, z.x + (box.w / z.k - box.w / k) * fx, z.y + (box.h / z.k - box.h / k) * fy)
    })

  const perPx = Math.max(view.w / shown.w, view.h / shown.h)
  const grow = Math.min(MAX_GROWTH, Math.max(1, (MIN_PX * perPx) / R))
  const ring = Math.max(R * grow + 7, 9 * perPx)

  /** The castle nearest the pointer: markers are too small and close to aim at. */
  const nearest = (e: { clientX: number; clientY: number }): number | null => {
    const { r, u } = unit()
    const x = view.x + view.w / 2 + (e.clientX - r.x - r.width / 2) * u
    const y = view.y + view.h / 2 + (e.clientY - r.y - r.height / 2) * u
    let best: number | null = null
    let reach = PICK_PX * u
    for (const [index, [cx, cy]] of at) {
      const away = Math.hypot(cx - x, cy - y)
      if (away < reach) [best, reach] = [index, away]
    }
    return best
  }

  const wheel = useRef<(e: WheelEvent) => void>(() => undefined)
  wheel.current = (e) => {
    // Nothing to zoom out of, so let the page scroll.
    if (zoom.k === 1 && e.deltaY > 0) return
    e.preventDefault()
    const { r, u } = unit()
    const fx = 0.5 + ((e.clientX - r.x - r.width / 2) * u) / view.w
    const fy = 0.5 + ((e.clientY - r.y - r.height / 2) * u) / view.h
    zoomBy(e.deltaY < 0 ? 1.25 : 0.8, fx, fy)
  }
  useEffect(() => {
    // React's own wheel handler is passive and can't stop the tab from scrolling too.
    const el = svg.current!
    const onWheel = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const focus = war.byIndex.get(hover ?? -1)
  const tip = focus && at.get(focus.index)
  const picked = war.byIndex.get(selected ?? -1)
  const pickedAt = picked && at.get(picked.index)

  return (
    <div style={{ position: 'relative', height }}>
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          cursor: hover !== null ? 'pointer' : zoom.k > 1 ? 'grab' : 'default',
          touchAction: 'none',
        }}
        role="img"
        aria-label={`Castle map, ${league}`}
        onPointerDown={(e) => (drag.current = { x: e.clientX, y: e.clientY, moved: false })}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || !e.buttons) return setHover(nearest(e))
          const dx = e.clientX - d.x
          const dy = e.clientY - d.y
          if (!d.moved && Math.hypot(dx, dy) < 4) return
          const { u } = unit()
          drag.current = { x: e.clientX, y: e.clientY, moved: true }
          setZoom((z) => clamp(z.k, z.x - dx * u, z.y - dy * u))
        }}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          if (!drag.current?.moved) onSelect(nearest(e))
        }}
      >
        {links.map(({ c, n, front }) => {
          const [x1, y1] = at.get(c.index)!
          const [x2, y2] = at.get(n.index)!
          return (
            <line
              key={`${c.index}-${n.index}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={front ? 'var(--text-dim, #9e9480)' : c.faction && !c.destroyed ? COLOR[c.faction] : '#55556a'}
              strokeWidth={front ? 1.2 : 2}
              strokeDasharray={front ? '3 3' : undefined}
              opacity={front ? 0.75 : 0.3}
            />
          )
        })}
        {pickedAt && (
          <circle
            cx={pickedAt[0]}
            cy={pickedAt[1]}
            r={ring}
            fill="none"
            stroke="#fff"
            strokeWidth={Math.max(2, 1.6 * perPx)}
          >
            <animate attributeName="r" values={`${ring * 2};${ring}`} dur="0.5s" repeatCount="1" />
          </circle>
        )}
        {castles.map((c) => {
          const [x, y] = at.get(c.index)!
          const dim = highlight !== null && !highlight.has(c.index) && c.index !== selected
          return (
            <g
              key={c.index}
              data-castle={c.index}
              transform={`translate(${x} ${y}) scale(${grow})`}
              opacity={dim ? (isMine(c) ? 0.6 : 0.28) : 1}
            >
              {c.destroyed || !c.faction ? (
                <path d="M-4-4L4 4M4-4L-4 4" stroke="#9e9480" strokeWidth={2} />
              ) : (
                <g transform={`scale(${R})`}>
                  <path d={SHAPE[c.faction]} fill="var(--bg-solid, #171821)" />
                  <path
                    d={SHAPE[c.faction]}
                    fill={COLOR[c.faction]}
                    fillOpacity={0.12 + 0.88 * c.strength}
                    stroke={isMine(c) ? '#fff' : COLOR[c.faction]}
                    strokeWidth={isMine(c) ? 0.38 : 0.24}
                  />
                </g>
              )}
              {c.underAttack && (
                <circle r={R + 3.5} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="4 2.5" />
              )}
              {(c.hasWeapon || c.weaponPrepared) && <path d={STAR} fill="#fff" stroke="#171821" />}
            </g>
          )
        })}
      </svg>
      <div className="cw-tools">
        {zoom.k > 1 && tool('Show the whole map', 'whole', () => setZoom({ k: 1, x: 0, y: 0 }))}
        {tool('Zoom out', 'minus', () => zoomBy(1 / 1.5), zoom.k <= 1)}
        {tool('Zoom in', 'plus', () => zoomBy(1.5), zoom.k >= 6)}
        <button
          type="button"
          className="cw-btn cw-icon"
          aria-label="Map key"
          title="Map key"
          aria-expanded={keyOpen}
          onClick={() => setKeyOpen(!keyOpen)}
        >
          {UI_ICONS.key}
        </button>
      </div>
      {keyOpen && <Key />}
      {focus && tip && (
        <div
          className="cw-float"
          style={{
            // Below the pointer's castle in the top half, above it in the bottom half.
            ...((tip[1] - view.y) / view.h < 0.5 ? { bottom: 0 } : { top: 0 }),
            left: 0,
            pointerEvents: 'none',
          }}
        >
          <strong>{label(focus)}</strong>
          <div style={{ color: 'var(--text-dim, #9e9480)' }}>
            {focus.destroyed
              ? 'Destroyed'
              : `${focus.faction ?? 'No faction'}, ${Math.round(focus.strength * 100)}% strength${focus.faction ? `, siege needs about ${rough(war.siegePower(focus))}` : ''}`}
          </div>
          {focus.underAttack && <div>Under attack</div>}
          {(focus.hasWeapon || focus.weaponPrepared) && <div>Siege weapon here</div>}
        </div>
      )}
    </div>
  )

  function tool(name: string, icon: keyof typeof UI_ICONS, onClick: () => void, disabled = false) {
    return (
      <button
        type="button"
        className="cw-btn cw-icon"
        aria-label={name}
        title={name}
        disabled={disabled}
        onClick={onClick}
      >
        {UI_ICONS[icon]}
      </button>
    )
  }
}

function Key() {
  const sign = (drawing: ReactNode, text: string) => (
    <>
      <svg viewBox="-11 -8 22 16" aria-hidden>
        {drawing}
      </svg>
      <span>{text}</span>
    </>
  )
  const grey = '#b9b4a8'
  return (
    <div className="cw-float cw-key">
      {sign(
        <>
          <circle cx={-6} r={4} fill={grey} fillOpacity={0.2} stroke={grey} strokeWidth={1.5} />
          <circle cx={5} r={4} fill={grey} stroke={grey} strokeWidth={1.5} />
        </>,
        'Weak, strong',
      )}
      {sign(<circle r={4.5} fill={grey} fillOpacity={0.5} stroke="#fff" strokeWidth={2.2} />, 'Yours')}
      {sign(<path d="M-10 0H10" stroke={grey} strokeWidth={1.6} strokeDasharray="3 3" />, 'Enemies next to each other')}
      {sign(<circle r={6} fill="none" stroke="#fff" strokeWidth={1.8} strokeDasharray="4 2.5" />, 'Under attack')}
      {sign(<path d={STAR} transform="translate(-9 9) scale(1.25)" fill="#fff" />, 'Siege weapon')}
      {sign(<path d="M-4-4L4 4M4-4L-4 4" stroke={grey} strokeWidth={2} />, 'Destroyed')}
    </div>
  )
}
