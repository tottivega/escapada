import { describe, expect, it } from 'vitest'
import { Tolls, type Graph, type Tariff } from '../src/engine/graph.ts'
import { arrivals, search, trace, UNREACHED } from '../src/engine/search.ts'

interface Arc {
  from: number
  to: number
  time: number
  meters: number
  /** Part of a toll road. */
  toll?: boolean
  plaza?: number
}

function build(nodeCount: number, arcs: Arc[]): Graph {
  const sorted = [...arcs].sort((a, b) => a.from - b.from)
  const firstArc = new Uint32Array(nodeCount + 1)
  for (const a of sorted) firstArc[a.from + 1]++
  for (let i = 0; i < nodeCount; i++) firstArc[i + 1] += firstArc[i]
  return {
    nodeCount,
    firstArc,
    arcHead: Uint32Array.from(sorted, (a) => a.to),
    arcTime: Uint32Array.from(sorted, (a) => a.time),
    arcMeters: Uint32Array.from(sorted, (a) => a.meters),
    arcTicket: Uint8Array.from(sorted, (a) => (a.toll ? 1 : 0)),
    arcPlaza: Uint16Array.from(sorted, (a) => a.plaza ?? 0),
  }
}

const start = (node: number) => [{ node, time: 0, meters: 0 }]

describe('search', () => {
  // The toll road takes 60 and costs 100. The free road takes 90.
  const twoRoads = build(3, [
    { from: 0, to: 1, time: 30, meters: 0, toll: true, plaza: 1 },
    { from: 1, to: 2, time: 30, meters: 0, toll: true },
    { from: 0, to: 2, time: 90, meters: 0 },
  ])
  const flat = new Tolls([{ plaza: 1, entry: 1, car: 100 }])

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
    expect(trace(labels, label[2]).map((i) => labels.node[i])).toEqual([0, 1, 2])
  })

  it('charges by where the driver entered a closed toll road', () => {
    // Entrances 1 and 2 lead to the same exit, 3. Entrance 1 is quicker to reach and dearer.
    const g = build(6, [
      { from: 0, to: 1, time: 10, meters: 0, plaza: 1 },
      { from: 1, to: 2, time: 10, meters: 0, toll: true },
      { from: 0, to: 3, time: 50, meters: 0, plaza: 2 },
      { from: 3, to: 2, time: 10, meters: 0, toll: true },
      { from: 2, to: 4, time: 10, meters: 0, toll: true },
      { from: 4, to: 5, time: 10, meters: 0, plaza: 3 },
    ])
    const tolls = new Tolls([
      { plaza: 3, entry: 1, car: 200 },
      { plaza: 3, entry: 2, car: 50 },
    ])
    const labels = search(g, tolls, start(0), {
      maxTime: 1000,
      maxMoney: 1000,
      fuelPerMeter: 0,
      minSaving: 0,
    })
    // Node 2 is reached first with ticket 1. A search with one label per node would stop there and
    // never find out that entering at 2 is cheaper in the end.
    expect(arrivals(labels, 6, 1000, 0).time[5]).toBe(40)
    expect(arrivals(labels, 6, 60, 0).time[5]).toBe(80)
    expect(arrivals(labels, 6, 40, 0).time[5]).toBe(UNREACHED)
  })

  it('counts refunds, even when the driver was over budget before getting one', () => {
    // Pay 100 for the whole road at plaza 1, get 40 back for leaving early at plaza 2.
    const g = build(3, [
      { from: 0, to: 1, time: 10, meters: 0, toll: true, plaza: 1 },
      { from: 1, to: 2, time: 10, meters: 0, toll: true, plaza: 2 },
    ])
    const tolls = new Tolls([
      { plaza: 1, entry: 1, car: 100 },
      { plaza: 2, entry: 1, car: -40 },
    ])
    const labels = search(g, tolls, start(0), {
      maxTime: 100,
      maxMoney: 60,
      fuelPerMeter: 0,
      minSaving: 0,
    })
    const { time } = arrivals(labels, 3, 60, 0)
    expect([...time]).toEqual([0, UNREACHED, 20])
  })

  it('charges the longest distance to whoever shows no valid ticket', () => {
    const tolls = new Tolls([
      { plaza: 3, entry: 1, car: 200 },
      { plaza: 3, entry: 2, car: 50 },
      { plaza: 4, entry: 4, car: 30 },
    ])
    expect(tolls.price(3, 2)).toBe(50)
    expect(tolls.price(3, 0)).toBe(200)
    expect(tolls.price(3, 9)).toBe(200)
    expect(tolls.price(4, 1)).toBe(30)
  })

  it('counts from the first of several entrances to the same road', () => {
    const tolls = new Tolls([
      { plaza: 3, entry: 1, car: 200 },
      { plaza: 3, entry: 2, car: 50 },
      { plaza: 6, entry: 5, car: 80 },
    ])
    expect(tolls.ticketAfter(2, 0)).toBe(2)
    expect(tolls.ticketAfter(2, 1)).toBe(1)
    expect(tolls.ticketAfter(5, 1)).toBe(5)
    expect(tolls.ticketAfter(3, 1)).toBe(1)
  })

  it('pays each refund once', () => {
    const tolls = new Tolls([
      { plaza: 1, entry: 1, car: 100 },
      { plaza: 2, entry: 1, car: -40 },
    ])
    expect(tolls.price(2, 1)).toBe(-40)
    expect(tolls.ticketAfter(2, 1)).toBe(0)
    expect(tolls.price(2, 0)).toBe(0)
  })

  it('agrees with brute force on random networks', () => {
    let seed = 7
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return (seed >> 8) % n
    }
    for (let round = 0; round < 200; round++) {
      const n = 5 + random(5)
      const arcs: Arc[] = []
      for (let i = 0; i < n * 3; i++)
        arcs.push({
          from: random(n),
          to: random(n),
          time: 1 + random(20),
          meters: random(30),
          toll: random(3) > 0,
          plaza: random(3) === 0 ? 1 + random(5) : undefined,
        })
      // 1 and 2 give tickets, 3 charges by ticket, 4 is a flat price, 5 has both and pays back.
      const tariffs: Tariff[] = [
        { plaza: 3, entry: 1, car: 40 },
        { plaza: 3, entry: 2, car: 10 },
        { plaza: 4, entry: 4, car: 25 },
        { plaza: 5, entry: 5, car: 30 },
        { plaza: 5, entry: 2, car: -15 },
      ]
      const tolls = new Tolls(tariffs)
      const g = build(n, arcs)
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
      ...search(line, new Tolls([]), start(0), { maxTime, maxMoney, fuelPerMeter: 1, minSaving: 0 })
        .node,
    ]
    expect(run(100, 200)).toEqual([0, 1, 2])
    expect(run(99, 200)).toEqual([0, 1])
    expect(run(100, 199)).toEqual([0, 1])
  })
})

/** Walks every state (node, ticket, time, money) that fits the limits. Slow and obviously right. */
function everyRoute(g: Graph, tolls: Tolls, maxTime: number, maxMoney: number) {
  const found: { node: number; time: number; money: number }[] = []
  const seen = new Set<string>()
  const queue = [{ node: 0, ticket: 0, time: 0, money: 0 }]
  while (queue.length) {
    const s = queue.pop()!
    const key = `${s.node},${s.ticket},${s.time},${s.money}`
    if (seen.has(key)) continue
    seen.add(key)
    found.push(s)
    for (let a = g.firstArc[s.node]; a < g.firstArc[s.node + 1]; a++) {
      let ticket = g.arcTicket[a] ? s.ticket : 0
      let money = s.money + g.arcMeters[a]
      const plaza = g.arcPlaza[a]
      if (plaza) {
        money += tolls.price(plaza, s.ticket)
        ticket = tolls.ticketAfter(plaza, s.ticket)
      }
      const time = s.time + g.arcTime[a]
      if (time <= maxTime && money <= maxMoney + (ticket ? 15 : 0))
        queue.push({ node: g.arcHead[a], ticket, time, money })
    }
  }
  return found
}
