/** GGG's public castle feed: https://www.pathofexile.com/developer/docs/reference */

export const FACTIONS = ['Ezomyte', 'Maraketh', 'Karui'] as const
export type Faction = (typeof FACTIONS)[number]

/** Feed league names. Scalpel uses the same ones, but may not offer SSF. */
export const LEAGUES = [
  { name: 'Conquerors of Wraeclast', label: 'Trade', slug: 'trade' },
  { name: 'HC Conquerors of Wraeclast', label: 'Hardcore', slug: 'hc' },
  { name: 'SSF Conquerors of Wraeclast', label: 'SSF', slug: 'ssf' },
  { name: 'HC SSF Conquerors of Wraeclast', label: 'HC SSF', slug: 'hc-ssf' },
] as const
export type LeagueName = (typeof LEAGUES)[number]['name']

export interface Castle {
  index: number
  x: number
  y: number
  /** Epoch ms, or null when the feed gives none. */
  capturedAt: number | null
  faction: Faction | null
  account: string | null
  /** 0 to 1, relative to the castle's full Power. */
  strength: number
  commanders: number
  neighbours: number[]
  underAttack: boolean
  bloodMoon: boolean
  destroyed: boolean
  hasWeapon: boolean
  weaponPrepared: boolean
  weaponPreparing: boolean
  weaponReadyAt: number | null
}

export interface Snapshot {
  league: LeagueName
  updatedAt: number
  castles: Castle[]
  /** From this repository's copy, which can be hours old. */
  backup?: true
}

const FEED = 'https://web.poecdn.com/api/endgame-castles/'
/** Written by .github/workflows/collect.yml. Used only when the feed can't be
 *  reached, which includes Scalpel's dev server (the feed sends no CORS header). */
const MIRROR = 'https://raw.githubusercontent.com/sengokudaikon/scalpel-castle-war/data/'
const TIMEOUT_MS = 15_000

export const isLeague = (name: string): name is LeagueName => LEAGUES.some((l) => l.name === name)

const time = (v: unknown): number | null => {
  const t = typeof v === 'string' ? Date.parse(v) : Number.NaN
  return Number.isNaN(t) ? null : t
}

/** Reads a feed response. Entries that aren't castles are dropped; the list can
 *  be short of 100 and can name neighbours that it doesn't contain. */
export function parseFeed(json: unknown, league: LeagueName): Snapshot {
  const body = json as { data?: unknown; meta?: { last_update?: unknown } } | null
  const updatedAt = time(body?.meta?.last_update)
  if (!Array.isArray(body?.data) || updatedAt === null) throw new Error('The castle feed sent something unexpected')
  const castles: Castle[] = []
  for (const c of body.data) {
    if (!Number.isInteger(c?.index) || !Number.isFinite(c.block_x) || !Number.isFinite(c.block_y)) continue
    const flags = c.flags ?? {}
    castles.push({
      index: c.index,
      x: c.block_x,
      y: c.block_y,
      capturedAt: time(c.captured),
      faction: FACTIONS.includes(c.faction) ? c.faction : null,
      account: typeof c.account === 'string' && c.account ? c.account : null,
      strength: Math.min(1, Math.max(0, Number(c.relative_strength) || 0)),
      commanders: Math.max(0, Number(c.commanders) || 0),
      neighbours: Array.isArray(c.adjacent_castle_indices) ? c.adjacent_castle_indices.filter(Number.isInteger) : [],
      underAttack: flags.UnderAttack === true,
      bloodMoon: flags.BloodMoon === true,
      destroyed: flags.Destroyed === true,
      hasWeapon: flags.HasWeapon === true,
      weaponPrepared: flags.WeaponPrepared === true,
      weaponPreparing: flags.WeaponPreparing === true,
      // GGG's docs can be read either way, and no weapon has been in the feed yet.
      weaponReadyAt: time(flags.weapon_ready_at) ?? time(c.weapon_ready_at),
    })
  }
  if (!castles.length) throw new Error('The castle feed is empty')
  return { league, updatedAt, castles }
}

/** The feed is cacheable for about five minutes, so repeat calls inside that
 *  time are answered from the browser cache and never reach GGG, unless `fresh`.
 *  A cached copy can outlive the next update by half a minute. */
export async function fetchSnapshot(fetcher: typeof fetch, league: LeagueName, fresh = false): Promise<Snapshot> {
  const get = async (url: string): Promise<Snapshot> => {
    const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: fresh ? 'no-cache' : 'default' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return parseFeed(await res.json(), league)
  }
  try {
    return await get(FEED + encodeURIComponent(league))
  } catch (direct) {
    const slug = LEAGUES.find((l) => l.name === league)?.slug
    const copy = await get(`${MIRROR}${slug}/latest.json`).catch(() => {
      throw direct
    })
    return { ...copy, backup: true }
  }
}
