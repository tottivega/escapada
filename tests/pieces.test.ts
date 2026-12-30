import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { decodeNetwork, FERRY } from '../src/engine/network.ts'
import { cutPieces, largest, timesAlong } from '../src/engine/pieces.ts'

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
