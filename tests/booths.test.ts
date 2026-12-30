/** Small made-up places, to check what the pipeline concludes from how roads are drawn. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Attachments } from '../pipeline/attach.ts'
import { findBackDoors } from '../pipeline/backdoors.ts'
import { KINDS } from '../pipeline/kinds.ts'
import type { Roads } from '../pipeline/network.ts'
import { findTicketRoads } from '../pipeline/tickets.ts'

interface Road {
  from: number
  to: number
  toll?: boolean
  kind?: (typeof KINDS)[number]
  meters?: number
  scale?: number
}
const map = (list: Road[]) =>
  ({
    from: Uint32Array.from(list, (r) => r.from),
    to: Uint32Array.from(list, (r) => r.to),
    meters: Float32Array.from(list, (r) => r.meters ?? 500),
    speed: Uint8Array.from(list, () => 60),
    kind: Uint8Array.from(list, (r) => KINDS.indexOf(r.kind ?? (r.toll ? 'Carretera' : 'other'))),
    oneWay: Uint8Array.from(list, () => 1),
    toll: Uint8Array.from(list, (r) => (r.toll ? 1 : 0)),
    scale: Uint8Array.from(list, (r) => r.scale ?? 4),
  }) as unknown as Roads
const booth = (id: number, road: number) => ({ id, road }) as Attachments['plazas'][number]

describe('findBackDoors', () => {
  // A toll road with its booth between 1 and 2, and a village around it.
  const highway: Road[] = [
    { from: 0, to: 1, toll: true },
    { from: 1, to: 2, toll: true },
    { from: 2, to: 3, toll: true },
    { from: 3, to: 4, toll: true },
  ]
  const way = (more: Partial<Road> = {}): Road[] => [
    { from: 1, to: 5 },
    { from: 5, to: 3, ...more },
  ]
  const closed = (roads: Road[]) => findBackDoors(map(roads), [booth(1, 1)])

  it('closes the street that goes around the booth', () => {
    expect(closed([...highway, ...way()])).toEqual([{ node: 3, from: 5, to: 3 }])
  })

  it('leaves real ramps and other highways open', () => {
    expect(closed([...highway, ...way({ kind: 'Enlace' })])).toEqual([])
    expect(closed([...highway, ...way({ kind: 'Carretera' })])).toEqual([])
  })

  it('leaves long ways around alone, because people do take them', () => {
    expect(closed([...highway, ...way({ meters: 20_000 })])).toEqual([])
  })

  it('leaves a street that joins before the booth alone', () => {
    expect(closed([...highway, { from: 0, to: 5 }, { from: 5, to: 1 }])).toEqual([])
  })
})

describe('findTicketRoads', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  // In at one booth, across a stretch that nobody marked as a toll road, and out at another.
  const trip = (gap: number): Road[] => [
    { from: 0, to: 1, toll: true },
    { from: 1, to: 2, meters: gap },
    { from: 2, to: 3, toll: true },
    { from: 2, to: 4 },
    { from: 4, to: 5, kind: 'Enlace' },
  ]
  const valid = (roads: Road[], tariffs: { plaza: number; entry: number }[]) =>
    [
      ...findTicketRoads(map(roads), new Uint8Array(roads.length).fill(1), {
        plazas: [booth(1, 0), booth(2, 2)],
        tariffs,
      } as Attachments),
    ].sort()

  it('keeps the ticket on toll roads, ramps, and short gaps on the way to an exit', () => {
    expect(valid(trip(800), [{ plaza: 2, entry: 1 }])).toEqual([0, 1, 2, 4])
  })

  it('loses it on a long stretch, or where no price needs the gap', () => {
    expect(valid(trip(5000), [{ plaza: 2, entry: 1 }])).toEqual([0, 2, 4])
    expect(valid(trip(800), [{ plaza: 2, entry: 2 }])).toEqual([0, 2, 4])
  })
})
