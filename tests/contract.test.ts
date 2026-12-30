import { describe, expect, it } from 'vitest'
import { contract, type Link } from '../pipeline/contract.ts'
import { ONE_WAY, TICKET } from '../src/engine/network.ts'

/** Road number `id` from one junction to another. */
const road = (id: number, a: number, b: number, more: Partial<Link> = {}): Link => ({
  a,
  b,
  time: 10,
  meters: 100,
  unpaved: 0,
  flags: ONE_WAY,
  plaza: 0,
  line: [a, 0, b, 0],
  firstRoad: id,
  lastRoad: id,
  ...more,
})
const ends = (links: Link[]) => links.map((l) => `${l.a}>${l.b}`).sort()

describe('contract', () => {
  it('joins roads where there is no choice, and keeps the places where trips end', () => {
    const chain = [road(1, 1, 2), road(2, 2, 3), road(3, 3, 4)]
    expect(ends(contract(chain, [1, 4], []))).toEqual(['1>4'])
    expect(ends(contract(chain, [1, 3, 4], []))).toEqual(['1>3', '3>4'])
    const [whole] = contract(chain, [1, 4], [])
    expect(whole).toMatchObject({ time: 30, meters: 300, firstRoad: 1, lastRoad: 3 })
    expect(whole.line).toEqual([1, 0, 2, 0, 3, 0, 4, 0])
  })

  it('joins two-way roads whichever way they were drawn', () => {
    const both = [road(1, 2, 1, { flags: 0 }), road(2, 2, 3, { flags: 0 })]
    const [whole, ...rest] = contract(both, [1, 3], [])
    expect(rest).toEqual([])
    expect([whole.a, whole.b].sort()).toEqual([1, 3])
    expect(whole.line).toHaveLength(6)
  })

  it('never joins a toll road with what comes after it, or two booths', () => {
    const exit = [road(1, 1, 2, { flags: ONE_WAY | TICKET }), road(2, 2, 3)]
    expect(contract(exit, [1, 3], [])).toHaveLength(2)
    const booths = [road(1, 1, 2, { plaza: 1 }), road(2, 2, 3, { plaza: 2 })]
    expect(contract(booths, [1, 3], [])).toHaveLength(2)
  })

  const fast = road(1, 1, 2)
  const slow = road(2, 1, 2, { time: 20, meters: 200 })
  const after = [road(3, 2, 3), road(4, 2, 4)]
  const places = [1, 2, 3, 4]

  it('drops a lane that is slower and longer than the one next to it', () => {
    expect(contract([fast, slow, ...after], places, [])).toHaveLength(3)
    const bothWays = { ...slow, flags: 0 }
    expect(contract([fast, bothWays, ...after], places, [])).toHaveLength(4)
  })

  it('keeps the slow lane when the fast one is not allowed to turn', () => {
    const left = contract([fast, slow, ...after], places, [{ node: 2, from: 1, to: 3 }])
    expect(left.map((l) => l.firstRoad).sort()).toEqual([1, 2, 3, 4])
  })

  it('keeps the corner where drivers turn back after a forbidden turn', () => {
    const roads = [
      road(1, 1, 2),
      road(2, 2, 5, { flags: 0 }),
      road(3, 5, 6, { flags: 0 }),
      road(4, 2, 4),
    ]
    const left = contract(roads, [1, 4, 6], [{ node: 2, from: 1, to: 4 }])
    expect(ends(left)).toContain('2>5')
  })
})
