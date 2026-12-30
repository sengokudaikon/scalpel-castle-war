/** Mirrors GGG's castle feed and logs what changed. Run by the collect workflow:
 *  node collect.mjs <data directory> */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LEAGUES = {
  trade: 'Conquerors of Wraeclast',
  hc: 'HC Conquerors of Wraeclast',
  ssf: 'SSF Conquerors of Wraeclast',
  'hc-ssf': 'HC SSF Conquerors of Wraeclast',
}
const out = process.argv[2]
if (!out) throw new Error('usage: node collect.mjs <data directory>')

/** What makes a castle worth a line in the log. Strength and commanders always move. */
const key = (c) => JSON.stringify([c.faction, c.account, c.captured, c.flags])

async function collect([slug, league]) {
  const res = await fetch(`https://web.poecdn.com/api/endgame-castles/${encodeURIComponent(league)}`, {
    headers: { 'User-Agent': 'scalpel-castle-war collector' },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`${league}: HTTP ${res.status}`)
  const feed = await res.json()
  if (!Array.isArray(feed.data) || !feed.data.length) throw new Error(`${league}: no castles`)

  const dir = join(out, slug)
  const latest = join(dir, 'latest.json')
  mkdirSync(dir, { recursive: true })
  const before = new Map(
    existsSync(latest) ? JSON.parse(readFileSync(latest, 'utf8')).data.map((c) => [c.index, key(c)]) : [],
  )
  const at = feed.meta.last_update
  const lines = feed.data
    .filter((c) => before.get(c.index) !== key(c))
    .map((c) => JSON.stringify({ at, ...c, adjacent_castle_indices: undefined }) + '\n')
  if (lines.length) appendFileSync(join(dir, `changes-${at.slice(0, 7)}.jsonl`), lines.join(''))
  writeFileSync(latest, JSON.stringify(feed) + '\n')
  console.log(`${slug}: ${feed.data.length} castles, ${lines.length} changed`)
}

const results = await Promise.allSettled(Object.entries(LEAGUES).map(collect))
for (const r of results) {
  if (r.status === 'rejected') {
    console.error(r.reason)
    process.exitCode = 1
  }
}
