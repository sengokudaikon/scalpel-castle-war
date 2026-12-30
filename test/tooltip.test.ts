import { describe, expect, it } from 'vitest'
import { parseFeed } from '../src/feed'
import { findCastle, parseTooltip } from '../src/tooltip'
import fixture from './fixtures/trade.json'

// Real OCR output of one tooltip at different sizes, with the account replaced.
const READS = {
  full: 'ea.\nHiNEKoRA HoLp\nFacTi ON: Ezo MYTE\n(®\nOWNED BY: PLAYER0#1000\nSTATIONED COMMANDERS: 878\nA COASTAL GARRISON CARVED\n—\nEnemy Bis 851945\n85,674\n13,315\n2,998\n7,990\n"Required:\n567,963\n',
  cut: 'Ta WIEpel SRT\nHINEKORA HoLp i\nFACTION: EzoMYTE\nOWNED BY: PLAYER0#1000\nSTATIONED COMMANDERS: 878\nEnemy Power: 4851945\n1,51 |\n9,763\n11,981\n_ Required:\n4 567.963\n',
  small:
    'a\nHINEKORA Hotp\nNEP\nFACTION: EzomYTE\nOWNED BY: PLAYER0#1000\nSTATIONED COMMANDERS: 878\nEnemy Power\n851945\n.\n7.990)\n567,963\n',
  block:
    '+ 44 HINEKORA HOLD Ns!\n© FACTION: EZOMYTE a\nOWNED BY: PLAYER0#1000 ps\nSTATIONED COMMANDERS: 878 :\nEnemy Power: €%851,945 .\n013,315 I] €12.998/%\n',
}
const LEAGUE = 'Conquerors of Wraeclast'
const trade = parseFeed(fixture, LEAGUE)

describe('castle tooltip', () => {
  it.each(Object.entries(READS))('reads the %s sample', (_, text) => {
    const tip = parseTooltip(text)!
    expect(tip).toMatchObject({ name: 'Hinekora Hold', account: 'PLAYER0#1000', commanders: 878 })
    expect(findCastle(tip, trade, {})).toMatchObject({ castle: { index: 0 }, sure: true })
  })
  it('trusts Power only when it agrees with the siege requirement', () => {
    expect(parseTooltip(READS.full)).toMatchObject({ power: 851_945 })
    expect(parseTooltip(READS.cut)).toMatchObject({ power: 851_945 })
    expect(parseTooltip(READS.small)).toMatchObject({ power: 851_945 })
    expect(parseTooltip(READS.block)).toMatchObject({ power: null })
  })
  it('marks a loosely read name as not worth remembering', () => {
    const read = (title: string) => parseTooltip(`${title}\nFACTION: KARUI\nSTATIONED COMMANDERS: 5`)
    expect(read('GREATWOLF KEEP')).toMatchObject({ name: 'Greatwolf Keep', nameExact: true })
    expect(read('GREATWOIF KFFP')).toMatchObject({ nameExact: false })
  })
  it('is not misled by its own map window in the same picture', () => {
    const own =
      'Hinekora Hold Ezomyte\nOwner PLAYER0#1000\nCommanders 986\nPower about 852,000\nNeeded to siege about 568,000\n'
    expect(parseTooltip(own)).toBeNull()
    expect(parseTooltip(own + READS.full)).toMatchObject({ commanders: 878, power: 851_945 })
  })
  it('ignores screens without a castle tooltip', () => {
    expect(parseTooltip('Kingsmarch\nLevel 80\n123,456')).toBeNull()
  })
  it('finds every owned castle from its owner and commanders alone', () => {
    const owned = trade.castles.filter((c) => c.account)
    const wrong = owned.filter((c) => {
      const m = findCastle(
        { name: null, nameExact: false, account: c.account!.toUpperCase(), commanders: c.commanders + 2, power: null },
        trade,
        {},
      )
      return m?.sure && m.castle.index !== c.index
    })
    expect(wrong).toEqual([])
  })
  it('does not guess when the owner is not in the feed', () => {
    expect(
      findCastle({ name: null, nameExact: false, account: 'NOBODY#0001', commanders: 40, power: null }, trade, {}),
    ).toBeNull()
  })
})
