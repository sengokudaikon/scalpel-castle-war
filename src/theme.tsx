import type { Faction } from './feed'

/** The factions' in-game colours, in shades checked for colour-blind separation
 *  on Scalpel's dark panel. Each faction also has its own shape. */
export const COLOR: Record<Faction, string> = { Ezomyte: '#c8323c', Maraketh: '#c4900a', Karui: '#1fa88f' }

/** Faction shape centred on 0,0 with a radius of about 1. */
export const SHAPE: Record<Faction, string> = {
  Ezomyte: 'M0-1A1 1 0 1 1 0 1A1 1 0 1 1 0-1Z',
  Maraketh: 'M0-1.25L1.25 0L0 1.25L-1.25 0Z',
  Karui: 'M0-1.2L1.2 0.9L-1.2 0.9Z',
}

export function Mark({ faction, size = 10 }: { faction: Faction; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-1.3 -1.3 2.6 2.6" style={{ flex: 'none' }} aria-hidden>
      <path d={SHAPE[faction]} fill={COLOR[faction]} />
    </svg>
  )
}

export const ICON =
  '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round">' +
  '<path d="M8 42V8h7v6h6V8h6v6h6V8h7v34z"/><path d="M19 42V31a5 5 0 0 1 10 0v11"/></svg>'

const glyph = (body: string) =>
  `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

export const RING_ICONS = {
  find: glyph('<circle cx="24" cy="24" r="13"/><path d="M24 5v10M24 33v10M5 24h10M33 24h10"/>'),
  window: glyph('<path d="M6 12l12-5 12 5 12-5v29l-12 5-12-5-12 5z"/><path d="M18 7v29M30 12v29"/>'),
  reach: glyph('<path d="M9 9l26 26M39 9L13 35M8 30l10 10M40 30L30 40"/>'),
  mine: glyph('<path d="M12 43V6M12 8h26l-7 9 7 9H12"/>'),
  settings: glyph(
    '<path d="M6 14h20M36 14h6M6 34h6M22 34h20"/><circle cx="31" cy="14" r="5"/><circle cx="17" cy="34" r="5"/>',
  ),
}

const line = (d: string) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    stroke="currentColor"
    strokeWidth={4}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
)

export const UI_ICONS = {
  refresh: line('M40 14v11H29M8 34V23h11M39 25a16 16 0 0 0-28-10l-3 4M9 23a16 16 0 0 0 28 10l3-4'),
  settings: line(
    'M6 14h19M37 14h5M6 34h5M23 34h19M31 8a6 6 0 1 0 0 12a6 6 0 1 0 0-12M17 28a6 6 0 1 0 0 12a6 6 0 1 0 0-12',
  ),
  back: line('M20 10L6 24l14 14M6 24h36'),
  close: line('M12 12l24 24M36 12L12 36'),
  plus: line('M24 10v28M10 24h28'),
  minus: line('M10 24h28'),
  whole: line('M6 16V6h10M32 6h10v10M42 32v10H32M16 42H6V32'),
  key: line('M17 18a7 7 0 1 1 11 6c-3 2-4 3-4 7M24 39v.1'),
  warn: line('M24 6L4 41h40zM24 19v10M24 35v.1'),
  found: line('M8 25l11 11L40 13'),
  event: line('M12 43V6M12 8h26l-7 9 7 9H12'),
}
