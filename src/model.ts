/** The rules of the castle war, worked out from the feed.
 *
 *  Hourly change: checked against 2,261 three-hour windows of recorded history
 *  (median error 0.01 points an hour).
 *  Siege requirement: exactly two thirds of Power in three in-game readings.
 *  Full Power by castles held: a community table that matched an in-game reading
 *  to 0.01% at 34 castles. Other counts are less certain, so tooltip scans are
 *  added to it as extra points (see `Reading`). */

import type { Castle, Faction, LeagueName, Snapshot } from './feed'

const HOUR = 3_600_000
/** A castle at 0% strength keeps a tenth of its full Power. */
const FLOOR = 0.1
export const SIEGE_SHARE = 2 / 3

const FULL_POWER: [castles: number, power: number][] = [
  [10, 8_285_714],
  [20, 4_000_000],
  [30, 1_000_000],
  [40, 700_000],
  [50, 400_000],
  [60, 300_000],
  [70, 200_000],
  [80, 100_000],
  [90, 55_000],
  [100, 10_000],
]

/** Full Power read from the game for a faction while it held `held` castles. */
export interface Reading {
  league: LeagueName
  faction: Faction
  held: number
  full: number
}

export class War {
  readonly byIndex: ReadonlyMap<number, Castle>
  private readonly held = new Map<Faction, number>()

  constructor(
    readonly snapshot: Snapshot,
    private readonly readings: readonly Reading[] = [],
  ) {
    this.byIndex = new Map(snapshot.castles.map((c) => [c.index, c]))
    for (const c of snapshot.castles) {
      if (c.faction && !c.destroyed) this.held.set(c.faction, this.heldBy(c.faction) + 1)
    }
  }

  heldBy(faction: Faction): number {
    return this.held.get(faction) ?? 0
  }

  neighbours(c: Castle): Castle[] {
    return c.neighbours.flatMap((i) => this.byIndex.get(i) ?? [])
  }

  /** Neighbours that wear this castle down. Destroyed castles don't. */
  enemies(c: Castle): Castle[] {
    if (c.destroyed || !c.faction) return []
    return this.neighbours(c).filter((n) => n.faction && n.faction !== c.faction && !n.destroyed)
  }

  /** Strength change in points (percent of full) an hour, before the 0 and 100% limits. */
  hourly(c: Castle): number {
    if (c.destroyed) return 0
    const enemies = this.enemies(c)
    const surplus = c.commanders - enemies.reduce((sum, n) => sum + n.commanders, 0)
    return 0.5 - enemies.length + 0.05 * Math.max(0, surplus)
  }

  /** Commanders to add so the castle stops losing strength, if nothing else changes. */
  commandersToHold(c: Castle): number {
    if (this.hourly(c) >= 0) return 0
    const enemies = this.enemies(c)
    return enemies.reduce((sum, n) => sum + n.commanders, 0) + 20 * enemies.length - 10 - c.commanders
  }

  fullPower(faction: Faction): number {
    const held = this.heldBy(faction)
    const points = new Map(FULL_POWER)
    for (const r of this.readings) {
      if (r.league === this.snapshot.league && r.faction === faction) points.set(r.held, r.full)
    }
    const table = [...points].sort((a, b) => a[0] - b[0])
    const next = table.findIndex(([n]) => held <= n)
    if (next === 0) return table[0]![1]
    if (next < 0) return table.at(-1)![1]
    const [n0, p0] = table[next - 1]!
    const [n1, p1] = table[next]!
    return p0 + ((p1 - p0) * (held - n0)) / (n1 - n0)
  }

  power(c: Castle, strength = c.strength): number {
    if (c.destroyed || !c.faction) return 0
    return this.fullPower(c.faction) * (FLOOR + (1 - FLOOR) * strength)
  }

  siegePower(c: Castle, strength = c.strength): number {
    return this.power(c, strength) * SIEGE_SHARE
  }

  /** Hours until an army of this Power can siege the castle if nothing changes
   *  hands: 0 is now, null is never. */
  hoursUntilReach(c: Castle, army: number): number | null {
    if (c.destroyed || !c.faction || army <= 0) return null
    if (army >= this.siegePower(c)) return 0
    if (army < this.siegePower(c, 0)) return null
    const rate = this.hourly(c)
    if (rate >= 0) return null
    const target = (army / SIEGE_SHARE / this.fullPower(c.faction) - FLOOR) / (1 - FLOOR)
    return ((c.strength - target) * 100) / -rate
  }
}

/** Full Power implied by the Power shown on a castle's tooltip. */
export function toReading(war: War, c: Castle, power: number): Reading | null {
  if (!c.faction || c.destroyed) return null
  const full = Math.round(power / (FLOOR + (1 - FLOOR) * c.strength))
  return { league: war.snapshot.league, faction: c.faction, held: war.heldBy(c.faction), full }
}

export const count = (n: number): string => Math.round(n).toLocaleString('en-US')
/** Estimates, so three digits are plenty. */
export const rough = (n: number): string => count(Number(n.toPrecision(3)))

/** A forecast, so whole hours are plenty. */
export const inAbout = (hours: number): string => (hours < 1 ? 'within an hour' : `in about ${Math.round(hours)}h`)

export function duration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes}m`
  if (ms < 48 * HOUR) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `${Math.floor(ms / (24 * HOUR))}d ${Math.floor((ms % (24 * HOUR)) / HOUR)}h`
}

export const sameAccount = (a: string | null, b: string): boolean => {
  if (!a || !b.trim()) return false
  const mine = b.trim().toLowerCase()
  // Without the #1234 tag, match the name part alone.
  return mine.includes('#') ? a.toLowerCase() === mine : a.toLowerCase().split('#')[0] === mine
}
