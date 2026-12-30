import type { Graph, TollTable } from './graph.ts'

/**
 * Answers "where can I get with this much time and this much money?".
 *
 * Time and money pull in different directions: the toll road is faster, the free road is cheaper.
 * One shortest path per town is not enough, because the best route changes with the budget. So the
 * search keeps, for every node, all the routes worth keeping: each one cheaper than every route
 * that arrives earlier (the Pareto front).
 *
 * Doing that is cheap thanks to one observation, from the BOA* paper (Hernández et al., 2020):
 * routes come out of the queue ordered by time, so a new arrival at a node can only be useful if it
 * is cheaper than the cheapest one already there. One number per node replaces a scan over its
 * whole list.
 */
export interface SearchOptions {
  /** Tenths of a second. */
  maxTime: number
  /** Pesos, one way. */
  maxMoney: number
  /** Pesos of fuel per meter. */
  fuelPerMeter: number
  /** A slower route must save at least this many pesos to be kept. 0 is exact. */
  minSaving: number
}

/**
 * Every route worth keeping, in order of arrival. `parent` points to the label the route came from,
 * so any route can be walked back to the origin.
 */
export interface Labels {
  count: number
  node: Uint32Array
  time: Uint32Array
  meters: Uint32Array
  toll: Float32Array
  parent: Int32Array
}

const NONE = -1

/** Growable columns: the number of labels is not known up front. */
class Pool {
  capacity: number
  count = 0
  node: Uint32Array
  time: Uint32Array
  meters: Uint32Array
  toll: Float32Array
  parent: Int32Array
  entry: Uint16Array
  /** Next label in the same queue bucket. */
  next: Int32Array

  constructor(capacity: number) {
    this.capacity = capacity
    this.node = new Uint32Array(capacity)
    this.time = new Uint32Array(capacity)
    this.meters = new Uint32Array(capacity)
    this.toll = new Float32Array(capacity)
    this.parent = new Int32Array(capacity)
    this.entry = new Uint16Array(capacity)
    this.next = new Int32Array(capacity)
  }

  grow() {
    this.capacity *= 2
    const bigger = <T extends Uint32Array | Int32Array | Float32Array | Uint16Array>(old: T): T => {
      const copy = new (old.constructor as new (n: number) => T)(this.capacity)
      copy.set(old)
      return copy
    }
    this.node = bigger(this.node)
    this.time = bigger(this.time)
    this.meters = bigger(this.meters)
    this.toll = bigger(this.toll)
    this.parent = bigger(this.parent)
    this.entry = bigger(this.entry)
    this.next = bigger(this.next)
  }
}

export function search(
  graph: Graph,
  tolls: TollTable,
  origins: { node: number; time: number; meters: number }[],
  { maxTime, maxMoney, fuelPerMeter, minSaving }: SearchOptions,
): Labels {
  const { firstArc, arcHead, arcTime, arcMeters, arcToll, nodePlaza } = graph

  // Cheapest arrival so far at each node, for drivers who are not inside a closed toll road.
  const cheapest = new Float64Array(graph.nodeCount).fill(Infinity)
  // Drivers inside a closed toll road owe a price that depends on where they entered, so arrivals
  // are only comparable when they share the entry plaza. Few nodes need this, hence a map.
  const cheapestInside = new Map<number, number>()

  const pool = new Pool(1 << 20)
  // Dial's queue: one bucket per tenth of a second, each a linked list of labels.
  const bucket = new Int32Array(maxTime + 1).fill(NONE)

  let settledIds = new Int32Array(1 << 20)
  let settledCount = 0

  const isWorthKeeping = (node: number, entry: number, money: number) => {
    if (entry === 0) return money < cheapest[node] - minSaving
    const known = cheapestInside.get(node * 65536 + entry)
    return known === undefined || money < known - minSaving
  }

  const push = (
    node: number,
    time: number,
    meters: number,
    toll: number,
    entry: number,
    parent: number,
  ) => {
    if (time > maxTime) return
    const plaza = nodePlaza[node]
    if (plaza !== 0) {
      const step = tolls.pass(plaza, entry)
      toll += step.price
      entry = step.entry
    }
    const money = toll + meters * fuelPerMeter
    if (money > maxMoney || !isWorthKeeping(node, entry, money)) return
    if (pool.count === pool.capacity) pool.grow()
    const id = pool.count++
    pool.node[id] = node
    pool.time[id] = time
    pool.meters[id] = meters
    pool.toll[id] = toll
    pool.entry[id] = entry
    pool.parent[id] = parent
    pool.next[id] = bucket[time]
    bucket[time] = id
  }

  for (const o of origins) push(o.node, o.time, o.meters, 0, 0, NONE)

  for (let now = 0; now <= maxTime; now++) {
    // Arcs take at least one tick, so nothing is added to the bucket being emptied.
    for (let id = bucket[now]; id !== NONE; id = pool.next[id]) {
      const node = pool.node[id]
      const entry = pool.entry[id]
      const toll = pool.toll[id]
      const meters = pool.meters[id]
      const money = toll + meters * fuelPerMeter
      // A cheaper route may have arrived since this one was queued.
      if (!isWorthKeeping(node, entry, money)) continue
      if (entry === 0) cheapest[node] = money
      else cheapestInside.set(node * 65536 + entry, money)

      if (settledCount === settledIds.length) {
        const copy = new Int32Array(settledIds.length * 2)
        copy.set(settledIds)
        settledIds = copy
      }
      const position = settledCount++
      settledIds[position] = id

      for (let arc = firstArc[node]; arc < firstArc[node + 1]; arc++) {
        push(
          arcHead[arc],
          now + arcTime[arc],
          meters + arcMeters[arc],
          toll,
          // Leaving the toll road ends the trip through it.
          arcToll[arc] ? entry : 0,
          position,
        )
      }
    }
  }

  const labels: Labels = {
    count: settledCount,
    node: new Uint32Array(settledCount),
    time: new Uint32Array(settledCount),
    meters: new Uint32Array(settledCount),
    toll: new Float32Array(settledCount),
    parent: new Int32Array(settledCount),
  }
  for (let i = 0; i < settledCount; i++) {
    const id = settledIds[i]
    labels.node[i] = pool.node[id]
    labels.time[i] = pool.time[id]
    labels.meters[i] = pool.meters[id]
    labels.toll[i] = pool.toll[id]
    labels.parent[i] = pool.parent[id]
  }
  return labels
}

export const UNREACHED = 0xffffffff

/**
 * Earliest arrival at every node without spending more than `money`. Labels are ordered by time, so
 * the first affordable one per node is the answer: one pass, fast enough to run while the user
 * drags the budget slider. Returns label positions too, to trace the route behind each arrival.
 */
export function arrivals(
  labels: Labels,
  nodeCount: number,
  money: number,
  fuelPerMeter: number,
): { time: Uint32Array; label: Int32Array } {
  const time = new Uint32Array(nodeCount).fill(UNREACHED)
  const label = new Int32Array(nodeCount).fill(NONE)
  for (let i = 0; i < labels.count; i++) {
    const node = labels.node[i]
    if (label[node] !== NONE) continue
    if (labels.toll[i] + labels.meters[i] * fuelPerMeter > money) continue
    time[node] = labels.time[i]
    label[node] = i
  }
  return { time, label }
}

/** Nodes along the route that ends at `label`, origin first. */
export function trace(labels: Labels, label: number): number[] {
  const nodes: number[] = []
  for (let i = label; i !== NONE; i = labels.parent[i]) nodes.push(labels.node[i])
  return nodes.reverse()
}
