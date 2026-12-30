/** Reads the Atlas castle tooltip from OCR text and finds the castle it shows. */

import type { Castle, Snapshot } from './feed'
import { castleName, KNOWN_NAMES, type NameBook } from './names'

export interface Tooltip {
  /** One of the known castle names, or null. */
  name: string | null
  /** The name was read almost letter for letter, so it is safe to remember. */
  nameExact: boolean
  /** As read: letters can be wrong, the four digits rarely are. */
  account: string | null
  commanders: number | null
  power: number | null
}

/** 1 for the same text, 0 for nothing in common (edit distance over length). */
export function similarity(a: string, b: string): number {
  const s = a.toLowerCase()
  const t = b.toLowerCase()
  if (!s.length || !t.length) return 0
  let row = Array.from({ length: t.length + 1 }, (_, i) => i)
  for (let i = 1; i <= s.length; i++) {
    const next = [i]
    for (let j = 1; j <= t.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (s[i - 1] === t[j - 1] ? 0 : 1))
    }
    row = next
  }
  return 1 - row[t.length]! / Math.max(s.length, t.length)
}

const best = (text: string, options: string[]): [option: string, score: number] =>
  options.reduce<[string, number]>(
    (top, o) => {
      const score = similarity(text, o)
      return score > top[1] ? [o, score] : top
    },
    ['', 0],
  )

export function parseTooltip(text: string): Tooltip | null {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const account = text.match(/owned\s*by\s*[:;.]?\s*([^\s#]+(?: [^\s#]+)?)\s*#\s*(\d{4})/i)
  // "Stationed" sets the tooltip apart from this plugin's own window, which can be in the picture too.
  const commanders = text.match(/station\w*\s+commanders?\s*[:;.]?\s*(\d[\d.,]*)/i)
  if (!account && !commanders) return null

  // The title sits above "Faction:", sometimes with a line of noise between them.
  let name: string | null = null
  let nameExact = false
  const factionAt = lines.findIndex((l) => /^\W*fact/i.test(l))
  for (const line of lines.slice(Math.max(0, factionAt - 3), Math.max(0, factionAt)).reverse()) {
    const words = line.match(/[a-z]{3,}/gi)?.join(' ') ?? ''
    const [known, score] = best(words, KNOWN_NAMES)
    if (score >= 0.7) {
      name = known
      nameExact = score >= 0.9
      break
    }
  }

  // The fist icon beside Enemy Power often reads as an extra leading digit. The
  // requirement is always two thirds of Power, so only a pair that fits counts.
  const numbers = [...text.matchAll(/\d[\d.,]{3,}/g)].map((m) => m[0].replace(/\D/g, ''))
  const rounded = (a: string, b: string) => a.endsWith('000') && b.endsWith('000')
  let power: number | null = null
  for (let i = 0; i < numbers.length && power === null; i++) {
    for (let j = i + 1; j < numbers.length && power === null; j++) {
      for (const p of [numbers[i]!, numbers[i]!.slice(1), numbers[i]!.slice(2)]) {
        // Two round numbers are this plugin's own estimates.
        if (Number(p) >= 1000 && !rounded(p, numbers[j]!) && Math.abs((Number(p) * 2) / 3 - Number(numbers[j])) <= 1) {
          power = Number(p)
          break
        }
      }
    }
  }
  return {
    name,
    nameExact,
    account: account ? `${account[1]}#${account[2]}` : null,
    commanders: commanders ? Number(commanders[1]!.replace(/\D/g, '')) : null,
    power,
  }
}

export interface Match {
  castle: Castle
  /** False when another castle fits almost as well. */
  sure: boolean
}

/** Finds the castle by owner, name and commander count. Works without names,
 *  since only one league's are known. */
export function findCastle(tip: Tooltip, snapshot: Snapshot, learned: NameBook): Match | null {
  const scored = snapshot.castles
    .map((castle) => {
      let score = 0
      if (tip.account && castle.account) {
        const [name = '', tag] = tip.account.split('#')
        const [owner = '', ownerTag] = castle.account.split('#')
        // Names in other alphabets don't survive OCR, so the tag alone counts for some.
        if (tag === ownerTag) score += 2 + 2 * similarity(name, owner)
      }
      const known = castleName(castle, snapshot.league, learned)
      if (tip.name && known) score += tip.name.toLowerCase() === known.toLowerCase() ? 4 : -1
      if (tip.commanders !== null) {
        // The feed runs a few minutes behind, so counts are close rather than equal.
        const gap = Math.abs(tip.commanders - castle.commanders) / Math.max(20, tip.commanders)
        score += Math.max(0, 1 - 4 * gap)
      }
      return { castle, score }
    })
    .sort((a, b) => b.score - a.score)
  const [first, second] = scored
  if (!first || first.score < 2.5) return null
  return { castle: first.castle, sure: first.score - (second?.score ?? 0) >= 0.25 }
}
