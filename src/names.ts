import trade from './data/names-trade.json'
import type { Castle, LeagueName } from './feed'

type Book = Record<string, [name: string, x: number, y: number]>

/** Names by feed index, with the block they were checked on. The feed has no
 *  names and every league has its own layout. A scan teaches the missing ones. */
export type NameBook = Partial<Record<LeagueName, Book>>

const BUILT_IN: NameBook = { 'Conquerors of Wraeclast': trade as unknown as Book }

export const KNOWN_NAMES = Object.values(trade as unknown as Book).map(([name]) => name)

export function castleName(c: Castle, league: LeagueName, learned: NameBook): string | null {
  for (const book of [learned, BUILT_IN]) {
    const entry = book[league]?.[c.index]
    if (entry && entry[1] === c.x && entry[2] === c.y) return entry[0]
  }
  return null
}

export const castleLabel = (c: Castle, league: LeagueName, learned: NameBook): string =>
  castleName(c, league, learned) ?? `Castle #${c.index}`
