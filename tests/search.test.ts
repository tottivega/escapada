import { describe, expect, it } from 'vitest'
import type { Graph, TollTable } from '../src/engine/graph.ts'
import { NO_TOLLS } from '../src/engine/graph.ts'
import { arrivals, search, trace, UNREACHED } from '../src/engine/search.ts'

interface Arc {
  from: number
  to: number
  time: number
  meters: number
  toll?: boolean
}

function build(nodeCount: number, arcs: Arc[], plazas: Record<number, number> = {}): Graph {
  const sorted = [...arcs].sort((a, b) => a.from - b.from)
  const firstArc = new Uint32Array(nodeCount + 1)
  for (const a of sorted) firstArc[a.from + 1]++
  for (let i = 0; i < nodeCount; i++) firstArc[i + 1] += firstArc[i]
  const nodePlaza = new Uint16Array(nodeCount)
  for (const [node, plaza] of Object.entries(plazas)) nodePlaza[Number(node)] = plaza
  return {
    nodeCount,
    firstArc,
    arcHead: Uint32Array.from(sorted, (a) => a.to),
    arcTime: Uint32Array.from(sorted, (a) => a.time),
    arcMeters: Uint32Array.from(sorted, (a) => a.meters),
    arcToll: Uint8Array.from(sorted, (a) => (a.toll ? 1 : 0)),
    nodePlaza,
  }
}

const start = (node: number) => [{ node, time: 0, meters: 0 }]

describe('search', () => {
  // The toll road takes 60 and costs 100. The free road takes 90.
  const twoRoads = build(
    3,
    [
      { from: 0, to: 1, time: 30, meters: 0, toll: true },
      { from: 1, to: 2, time: 30, meters: 0, toll: true },
      { from: 0, to: 2, time: 90, meters: 0 },
    ],
    { 1: 1 },
  )
  const flat: TollTable = { pass: () => ({ price: 100, entry: 0 }) }

  it('keeps both the fast road and the cheap one', () => {
    const labels = search(twoRoads, flat, start(0), {
      maxTime: 1000,
      maxMoney: 1000,
      fuelPerMeter: 0,
      minSaving: 0,
    })
    expect(arrivals(labels, 3, 100, 0).time[2]).toBe(60)
    expect(arrivals(labels, 3, 99, 0).time[2]).toBe(90)
    const { label } = arrivals(labels, 3, 100, 0)
    expect(trace(labels, label[2])).toEqual([0, 1, 2])
  })

  it('charges by where the driver entered a closed toll road', () => {
    // 0 -> 1 (entry A) -> 2 -> 4 (exit), or join at 3 (entry B) -> 2.
    const g = build(
      6,
      [
        { from: 0, to: 1, time: 10, meters: 0 },
        { from: 1, to: 2, time: 10, meters: 0, toll: true },
        { from: 0, to: 3, time: 50, meters: 0 },
        { from: 3, to: 2, time: 10, meters: 0, toll: true },
        { from: 2, to: 4, time: 10, meters: 0, toll: true },
        { from: 4, to: 5, time: 10, meters: 0 },
      ],
      { 1: 1, 3: 2, 4: 3 },
    )
    const closed: TollTable = {
      pass: (plaza, entry) =>
        plaza === 3 ? { price: entry === 1 ? 200 : 50, entry: 0 } : { price: 0, entry: plaza },
    }
    const labels = search(g, closed, start(0), {
      maxTime: 1000,
      maxMoney: 1000,
      fuelPerMeter: 0,
      minSaving: 0,
    })
    // Node 2 is reached first from entry A. A search with one label per node would stop there and
    // never find that entering at B is cheaper in the end.
    expect(arrivals(labels, 6, 1000, 0).time[5]).toBe(40)
    expect(arrivals(labels, 6, 60, 0).time[5]).toBe(80)
    expect(arrivals(labels, 6, 40, 0).time[5]).toBe(UNREACHED)
  })

  it('agrees with brute force on random networks', () => {
    let seed = 7
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return (seed >> 8) % n
    }
    for (let round = 0; round < 150; round++) {
      const n = 5 + random(5)
      const arcs: Arc[] = []
      for (let i = 0; i < n * 3; i++)
        arcs.push({
          from: random(n),
          to: random(n),
          time: 1 + random(20),
          meters: random(30),
          toll: random(3) > 0,
        })
      // Plazas 1-2 let drivers in, 3 charges by entry, 4 is a flat price.
      const plazas: Record<number, number> = {}
      for (let i = 0; i < 4; i++) plazas[1 + random(n - 1)] = i + 1
      const tolls: TollTable = {
        pass: (plaza, entry) => {
          if (plaza <= 2) return { price: 0, entry: plaza }
          if (plaza === 3) return { price: [40, 10, 70][entry] ?? 0, entry: 0 }
          return { price: 25, entry }
        },
      }
      const g = build(n, arcs, plazas)
      const maxTime = 60
      const maxMoney = 120
      const labels = search(g, tolls, start(0), {
        maxTime,
        maxMoney,
        fuelPerMeter: 1,
        minSaving: 0,
      })
      const truth = everyRoute(g, tolls, maxTime, maxMoney)
      for (const money of [0, 15, 40, 80, 120]) {
        const { time } = arrivals(labels, n, money, 1)
        for (let node = 0; node < n; node++) {
          const best = truth
            .filter((r) => r.node === node && r.money <= money)
            .reduce((min, r) => Math.min(min, r.time), UNREACHED)
          expect(time[node]).toBe(best)
        }
      }
    }
  })

  it('stops at the time and money limits', () => {
    const line = build(3, [
      { from: 0, to: 1, time: 50, meters: 100 },
      { from: 1, to: 2, time: 50, meters: 100 },
    ])
    const run = (maxTime: number, maxMoney: number) => [
      ...search(line, NO_TOLLS, start(0), { maxTime, maxMoney, fuelPerMeter: 1, minSaving: 0 })
        .node,
    ]
    expect(run(100, 200)).toEqual([0, 1, 2])
    expect(run(99, 200)).toEqual([0, 1])
    expect(run(100, 199)).toEqual([0, 1])
  })
})

/** Walks every state (node, entry, meters, toll) that fits the limits. Slow and obviously right. */
function everyRoute(g: Graph, tolls: TollTable, maxTime: number, maxMoney: number) {
  const found: { node: number; time: number; money: number }[] = []
  const seen = new Set<string>()
  const queue = [{ node: 0, entry: 0, time: 0, money: 0 }]
  while (queue.length) {
    const s = queue.pop()!
    const key = `${s.node},${s.entry},${s.time},${s.money}`
    if (seen.has(key)) continue
    seen.add(key)
    found.push(s)
    for (let a = g.firstArc[s.node]; a < g.firstArc[s.node + 1]; a++) {
      const node = g.arcHead[a]
      let entry = g.arcToll[a] ? s.entry : 0
      let money = s.money + g.arcMeters[a]
      if (g.nodePlaza[node]) {
        const step = tolls.pass(g.nodePlaza[node], entry)
        money += step.price
        entry = step.entry
      }
      const time = s.time + g.arcTime[a]
      if (time <= maxTime && money <= maxMoney) queue.push({ node, entry, time, money })
    }
  }
  return found
}
