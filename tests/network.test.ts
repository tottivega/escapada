import { expect, it } from 'vitest'
import { Tolls } from '../src/engine/graph.ts'
import {
  decodeNetwork,
  encodeNetwork,
  FERRY,
  landmasses,
  ONE_WAY,
  TICKET,
  toGraph,
  TOLL_ROAD,
  UNPAVED,
  type Network,
} from '../src/engine/network.ts'
import { waysTo } from '../src/engine/routes.ts'
import { arrivals, search, UNREACHED } from '../src/engine/search.ts'

/**
 *     1
 *     |  1 and 2 meet at junction 0. Turning from 1 into 2 is forbidden, so the way
 * 3---0---2  round is through 3 and 4.
 *  \_____ 4 _/
 */
const network: Network = {
  nodeCount: 5,
  linkCount: 5,
  lon: Int32Array.of(-9900000, -9900000, -9899000, -9901000, -9900000),
  lat: Int32Array.of(1900000, 1901000, 1900000, 1900000, 1899000),
  a: Uint32Array.of(1, 0, 0, 3, 4),
  b: Uint32Array.of(0, 2, 3, 4, 2),
  time: Uint32Array.of(100, 100, 100, 100, 100),
  meters: Uint32Array.of(1000, 1000, 1000, 1500, 1500),
  flags: Uint8Array.of(0, 0, 0, ONE_WAY, TOLL_ROAD),
  plaza: Uint16Array.of(0, 0, 0, 0, 7),
  shapeStart: Uint32Array.of(0, 1, 1, 1, 3, 3),
  shape: Int32Array.of(-9900010, 1900500, -9900900, 1899500, -9900500, 1899100),
  // From link 0 forward into link 1 forward.
  bans: Uint32Array.of(0, 2),
}

const timesFrom = (n: Network, origin: number) => {
  const graph = toGraph(n)
  const labels = search(graph, new Tolls([]), [{ node: origin, time: 0, meters: 0 }], {
    maxTime: 10_000,
    maxMoney: 1000,
    fuelPerMeter: 0,
    minSaving: 0,
  })
  return [...arrivals(labels, n.nodeCount, 1000, 0, graph.alias).time]
}

it('survives being packed and unpacked', () => {
  expect(decodeNetwork(encodeNetwork(network))).toEqual(network)
})

it('goes around a forbidden turn', () => {
  expect(timesFrom(network, 1)).toEqual([100, 0, 400, 200, 300])
  expect(timesFrom({ ...network, bans: new Uint32Array() }, 1)[2]).toBe(200)
})

it('only forbids the turn in one direction', () => {
  expect(timesFrom(network, 2)[1]).toBe(200)
})

it('does not drive the wrong way', () => {
  // 3 to 4 is one way, so from 4 the only way out is through 2.
  expect(timesFrom(network, 4)[3]).toBe(300)
})

it('knows when there is no road', () => {
  const island = { ...network, a: Uint32Array.of(1, 0, 0, 3, 3), b: Uint32Array.of(0, 2, 3, 2, 2) }
  expect(timesFrom(island, 1)[4]).toBe(UNREACHED)
})

it('burns no gas on a ferry, and knows what is across the water', () => {
  // Junctions 3 and 4 become an island, with a ferry at each end.
  const water = { ...network, flags: Uint8Array.of(0, 0, FERRY, 0, FERRY) }
  const graph = toGraph(water)
  graph.arcLink.forEach((way, arc) => {
    const link = way >> 1
    expect(graph.arcMeters[arc]).toBe(link === 2 || link === 4 ? 0 : network.meters[link])
  })
  const land = landmasses(water)
  expect(land[1]).toBe(land[0])
  expect(land[2]).toBe(land[0])
  expect(land[4]).toBe(land[3])
  expect(land[3]).not.toBe(land[0])
})

it('only holds a ticket on roads that hand one out', () => {
  const tickets = (flag: number) => [
    ...toGraph({ ...network, flags: Uint8Array.of(0, 0, 0, ONE_WAY, flag) }).arcTicket,
  ]
  expect(tickets(TOLL_ROAD)).not.toContain(1)
  expect(tickets(TICKET)).toContain(1)
})

it('says which part of the way is by ferry or on a dirt road', () => {
  const byFerry = { ...network, flags: Uint8Array.of(UNPAVED, 0, FERRY, ONE_WAY, 0) }
  const graph = toGraph(byFerry)
  const labels = search(graph, new Tolls([]), [{ node: 1, time: 0, meters: 0 }], {
    maxTime: 10_000,
    maxMoney: 1000,
    fuelPerMeter: 0,
    minSaving: 0,
  })
  const world = { network: byFerry, graph, plazaNames: [] }
  const way = (node: number) => waysTo(world, { labels, fuelPerMeter: 0 }, node, 2000)[0]
  expect(way(0)).toMatchObject({ unpavedKm: 1, ferry: false })
  expect(way(3)).toMatchObject({ unpavedKm: 1, ferry: true })
})
