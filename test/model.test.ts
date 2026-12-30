import { describe, expect, it } from 'vitest'
import { changes } from '../src/events'
import { type Castle, parseFeed, type Snapshot } from '../src/feed'
import { sameAccount, toReading, War } from '../src/model'
import { castleName } from '../src/names'
import fixture from './fixtures/trade.json'

const LEAGUE = 'Conquerors of Wraeclast'
const trade = parseFeed(fixture, LEAGUE)
const edit = (index: number, patch: Partial<Castle>, later = 300_000): Snapshot => ({
  ...trade,
  updatedAt: trade.updatedAt + later,
  castles: trade.castles.map((c) => (c.index === index ? { ...c, ...patch } : c)),
})

describe('feed', () => {
  it('reads every castle', () => {
    expect(trade.castles).toHaveLength(100)
    expect(trade.castles.find((c) => c.index === 43)).toMatchObject({ destroyed: true, account: null })
  })
  it('skips junk entries and rejects a wrong shape', () => {
    const one = { index: 1, block_x: -1, block_y: 2 }
    expect(
      parseFeed({ data: [one, null, {}], meta: { last_update: '2026-12-27T00:00:00Z' } }, LEAGUE).castles,
    ).toHaveLength(1)
    expect(() => parseFeed({ error: 'x' }, LEAGUE)).toThrow()
  })
  it('names castles only on the block they were checked on', () => {
    const c = trade.castles.find((x) => x.index === 0)!
    expect(castleName(c, LEAGUE, {})).toBe('Hinekora Hold')
    expect(castleName({ ...c, x: 5 }, LEAGUE, {})).toBeNull()
  })
})

describe('war rules', () => {
  it('matches the Power and siege requirement read in game at 34 castles', () => {
    const castles = trade.castles.map((c, i) => ({
      ...c,
      faction: i < 34 ? ('Ezomyte' as const) : ('Karui' as const),
      destroyed: false,
    }))
    const war = new War({ ...trade, castles })
    const c = { ...castles[0]!, strength: 0.96443 }
    expect(Math.abs(war.power(c) / 851_945 - 1)).toBeLessThan(0.0005)
    expect(Math.abs(war.siegePower(c) / 567_963 - 1)).toBeLessThan(0.0005)
  })
  it('finds the exact number of commanders that stops a decline', () => {
    const war = new War(trade)
    const falling = trade.castles.filter((c) => war.hourly(c) < 0)
    expect(falling.length).toBeGreaterThan(5)
    for (const c of falling) {
      expect(war.hourly({ ...c, commanders: c.commanders + war.commandersToHold(c) })).toBeCloseTo(0, 9)
    }
  })
  it('predicts the hour a castle drops into reach', () => {
    const war = new War(trade)
    const c = trade.castles.find((x) => war.hourly(x) < 0 && x.strength > 0.5)!
    const army = war.siegePower(c, c.strength - 0.1)
    const hours = war.hoursUntilReach(c, army)!
    expect(c.strength + (war.hourly(c) * hours) / 100).toBeCloseTo(c.strength - 0.1, 6)
    expect(war.hoursUntilReach(c, 1e9)).toBe(0)
    expect(war.hoursUntilReach(c, 1)).toBeNull()
  })
  it('uses a tooltip reading at that castle count and blends it into nearby ones', () => {
    const war = new War(trade)
    const c = trade.castles.find((x) => x.faction === 'Karui')!
    const reading = toReading(war, c, 1_500_000)!
    expect(new War(trade, [reading]).power(c)).toBeCloseTo(1_500_000, -1)
    expect(new War(trade, [{ ...reading, league: 'SSF Conquerors of Wraeclast' }]).power(c)).toBe(war.power(c))
  })
})

describe('events', () => {
  const owned = trade.castles.find((c) => c.account && c.faction === 'Ezomyte')!
  const me = { faction: 'Ezomyte' as const, account: owned.account! }
  it('reports losing a castle and an attack on it', () => {
    expect(changes(trade, edit(owned.index, { account: 'other#1', faction: 'Karui' }), me).map((e) => e.kind)).toEqual([
      'lost-mine',
    ])
    expect(changes(trade, edit(owned.index, { underAttack: true }), me).map((e) => e.kind)).toEqual(['attack-mine'])
  })
  it('reports a castle my faction took', () => {
    const enemy = trade.castles.find((c) => c.faction === 'Karui')!
    expect(
      changes(trade, edit(enemy.index, { faction: 'Ezomyte', account: 'other#1' }), me).map((e) => e.kind),
    ).toEqual(['gained'])
  })
  it('ignores the same reading and a castle that moved', () => {
    expect(changes(trade, trade, me)).toEqual([])
    expect(changes(trade, edit(owned.index, { x: 99, account: 'other#1' }), me)).toEqual([])
  })
  it('matches accounts with or without the tag', () => {
    expect(sameAccount('Abc#1234', 'abc')).toBe(true)
    expect(sameAccount('Abc#1234', 'abc#9999')).toBe(false)
    expect(sameAccount('Abc#1234', ' ')).toBe(false)
  })
})
