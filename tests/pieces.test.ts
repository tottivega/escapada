import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { Tolls } from '../src/engine/graph.ts'
import { decodeNetwork, FERRY, ONE_WAY, toGraph } from '../src/engine/network.ts'
import { cutPieces, largest, timesAlong } from '../src/engine/pieces.ts'
import { passing } from '../src/engine/routes.ts'
import { arrivals, search, UNREACHED } from '../src/engine/search.ts'

const file = new URL('../public/data/network.bin', import.meta.url)
const network = decodeNetwork(gunzipSync(readFileSync(file)))
const near = cutPieces(network)
const far = cutPieces(network, 300 / 40_075_000)

it('draws every bend up close, and far fewer from afar', () => {
  expect(near.pieces.count).toBe(network.linkCount + network.shape.length / 2)
  expect(far.pieces.count).toBeLessThan(near.pieces.count / 2)
})

it('puts every piece inside the box of its block', () => {
  for (const { pieces } of [near, far]) {
    const { blockStart, boxes, ends, count } = pieces
    expect(blockStart[0]).toBe(0)
    expect(blockStart[blockStart.length - 1]).toBe(count)
    let outside = 0
    for (let block = 0; block < blockStart.length - 1; block++) {
      const [west, north, east, south] = boxes.subarray(block * 4, block * 4 + 4)
      for (let i = blockStart[block] * 4; i < blockStart[block + 1] * 4; i += 2)
        if (ends[i] < west || ends[i] > east || ends[i + 1] < north || ends[i + 1] > south)
          outside++
    }
    expect(outside).toBe(0)
  }
})

describe('lighting a road', () => {
  const link = 0
  const minutes = network.time[link] / 600
  const from = (node: number, metersLeft: number, on = link) => {
    const mine = [...near.link.keys()].filter((i) => near.link[i] === on)
    const reach = {
      minutes: new Float32Array(network.nodeCount).fill(Infinity),
      metersLeft: new Float32Array(network.nodeCount).fill(-Infinity),
      entered: new Uint32Array(network.linkCount * 2).fill(UNREACHED),
    }
    reach.minutes[node] = 10
    reach.metersLeft[node] = metersLeft
    const times = timesAlong(near, network, reach, 600)
    return [times[mine[0] * 2], times[mine[mine.length - 1] * 2 + 1]]
  }

  it('starts at the end that is reached first', () => {
    const [start, end] = from(network.a[link], 1e6)
    expect(start).toBeCloseTo(10)
    expect(end).toBeCloseTo(10 + minutes, 4)
  })

  it('crosses the water without burning gas', () => {
    const ferry = network.flags.findIndex((flag) => (flag & FERRY) !== 0)
    const [start, end] = from(network.a[ferry], 0, ferry)
    expect(start).toBeCloseTo(10)
    expect(end).toBeCloseTo(10 + network.time[ferry] / 600, 3)
  })

  it('does not light one-way roads backwards', () => {
    const plain = (l: number) => !network.plaza[l]
    const oneWay = network.flags.findIndex((flag, l) => (flag & ONE_WAY) !== 0 && plain(l))
    const twoWay = network.flags.findIndex((flag, l) => !(flag & ONE_WAY) && plain(l))
    expect(from(network.b[oneWay], 1e6, oneWay)).toEqual([1e6, 1e6])
    expect(from(network.b[twoWay], 1e6, twoWay)[1]).toBeCloseTo(10)
  })

  it('stops at a plaza that nobody can pay', () => {
    const booth = network.plaza.findIndex((plaza) => plaza > 0)
    expect(from(network.a[booth], 1e6, booth)).toEqual([1e6, 1e6])
  })

  it('stops where the money runs out', () => {
    const [start, end] = from(network.a[link], network.meters[link] - 1)
    expect(start).toBeCloseTo(10)
    expect(end).toBe(1e6)
  })
})

it('waits for whoever arrives last', () => {
  const [ana, luis] = [Float32Array.of(10, 50, 30), Float32Array.of(20, 40, Infinity)]
  expect([...largest([ana, luis])]).toEqual([20, 50, Infinity])
})

it('lights the whole way to every town, not only the part that the fastest driver can pay', () => {
  const json = (name: string) =>
    JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8'))
  const graph = toGraph(network)
  const tariffs: [number, number, number][] = json('tolls.json').tariffs
  const tolls = new Tolls(tariffs.map(([plaza, entry, car]) => ({ plaza, entry, car })))
  const towns: [string, string, number][] = json('towns.json').towns
  const [, , monterrey] = towns.find(([key]) => key === '190390001')!
  const fuelPerMeter = 24 / 13_000
  const money = 750
  const labels = search(graph, tolls, [{ node: monterrey, time: 0, meters: 0 }], {
    maxTime: 4 * 36_000,
    maxMoney: money,
    fuelPerMeter,
    minSaving: 3,
  })
  const { time, label } = arrivals(labels, network.nodeCount, money, fuelPerMeter, graph.alias)
  const spent = (i: number) => labels.toll[i] + labels.meters[i] * fuelPerMeter
  const times = timesAlong(
    near,
    network,
    {
      minutes: Float32Array.from(time, (t) => (t === UNREACHED ? Infinity : t / 600)),
      metersLeft: Float32Array.from(label, (i) =>
        i < 0 ? -Infinity : (money - spent(i)) / fuelPerMeter,
      ),
      entered: passing(graph, network.linkCount, labels, label),
    },
    600,
  )
  // Lit pieces join both ends of a road. Spreading over them from Monterrey must reach every town.
  const litWhole = new Uint8Array(network.linkCount).fill(1)
  near.link.forEach((l, i) => {
    if (Math.max(times[i * 2], times[i * 2 + 1]) > 240) litWhole[l] = 0
  })
  const next: number[][] = Array.from({ length: network.nodeCount }, () => [])
  litWhole.forEach((lit, l) => {
    if (!lit) return
    next[network.a[l]].push(network.b[l])
    next[network.b[l]].push(network.a[l])
  })
  const seen = new Set([monterrey])
  for (const node of seen) for (const other of next[node]) seen.add(other)
  const reached = towns.filter(([, , node]) => label[node] >= 0)
  expect(reached.length).toBeGreaterThan(100)
  expect(reached.filter(([, , node]) => !seen.has(node)).map(([, name]) => name)).toEqual([])
})
