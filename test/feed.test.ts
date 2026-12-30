import { describe, expect, it } from 'vitest'
import { fetchSnapshot, parseFeed } from '../src/feed'
import fixture from './fixtures/trade.json'

const LEAGUE = 'HC SSF Conquerors of Wraeclast'

/** Answers each request by host, as GGG's feed or the mirror would. */
const network = (hosts: Record<string, () => Response>) => {
  const asked: string[] = []
  const fetcher = (async (url: string) => {
    asked.push(url)
    return hosts[new URL(url).host]!()
  }) as unknown as typeof fetch
  return { asked, fetcher }
}
const blocked = () => {
  throw new TypeError('Failed to fetch')
}
const GGG = 'web.poecdn.com'
const MIRROR = 'raw.githubusercontent.com'

describe('fetching', () => {
  it('leaves the mirror alone when GGG answers', async () => {
    const { asked, fetcher } = network({ [GGG]: () => Response.json(fixture) })
    const live = await fetchSnapshot(fetcher, LEAGUE)
    expect(live.castles).toHaveLength(100)
    expect(live.backup).toBeUndefined()
    expect(asked).toEqual(['https://web.poecdn.com/api/endgame-castles/HC%20SSF%20Conquerors%20of%20Wraeclast'])
  })
  it('uses the mirror when GGG is blocked', async () => {
    const { asked, fetcher } = network({ [GGG]: blocked, [MIRROR]: () => Response.json(fixture) })
    expect(await fetchSnapshot(fetcher, LEAGUE)).toMatchObject({ league: LEAGUE, backup: true })
    expect(asked[1]).toBe('https://raw.githubusercontent.com/sengokudaikon/scalpel-castle-war/data/hc-ssf/latest.json')
  })
  it('reports the GGG error when both fail', async () => {
    const { fetcher } = network({ [GGG]: blocked, [MIRROR]: () => new Response('', { status: 404 }) })
    await expect(fetchSnapshot(fetcher, LEAGUE)).rejects.toThrow('Failed to fetch')
  })
})

it('reads the siege weapon timer beside the flags or among them', () => {
  const at = '2026-12-30T12:00:00Z'
  const feed = structuredClone(fixture) as { data: object[]; meta: object }
  Object.assign(feed.data[0]!, { weapon_ready_at: at })
  Object.assign(feed.data[1]!, { flags: { WeaponPreparing: true, weapon_ready_at: at } })
  const [beside, among] = parseFeed(feed, LEAGUE).castles
  expect(beside?.weaponReadyAt).toBe(Date.parse(at))
  expect(among).toMatchObject({ weaponPreparing: true, weaponReadyAt: Date.parse(at) })
})
