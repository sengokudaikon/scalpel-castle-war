import type { Castle, Faction, Snapshot } from './feed'
import { sameAccount } from './model'

export type EventKind = 'lost-mine' | 'attack-mine' | 'gained' | 'weapon' | 'destroyed'

export interface WarEvent {
  kind: EventKind
  castle: Castle
  /** Who held it before. */
  before: Castle
}

/** What changed between two readings that matters to this player. */
export function changes(prev: Snapshot, next: Snapshot, me: { faction: Faction | null; account: string }): WarEvent[] {
  if (prev.league !== next.league || next.updatedAt <= prev.updatedAt) return []
  const old = new Map(prev.castles.map((c) => [c.index, c]))
  const events: WarEvent[] = []
  for (const castle of next.castles) {
    const before = old.get(castle.index)
    // The same index on another block is a different castle.
    if (!before || before.x !== castle.x || before.y !== castle.y) continue
    const add = (kind: EventKind) => events.push({ kind, castle, before })
    const wasMine = sameAccount(before.account, me.account)
    const fell = castle.destroyed && !before.destroyed
    const lost = wasMine && !before.destroyed && (fell || !sameAccount(castle.account, me.account))
    if (lost) add('lost-mine')
    if (fell) add('destroyed')
    else if (!lost && me.faction && castle.faction === me.faction && before.faction !== me.faction) add('gained')
    if (wasMine && castle.underAttack && !before.underAttack) add('attack-mine')
    if (castle.weaponPrepared && !before.weaponPrepared) add('weapon')
  }
  return events
}
