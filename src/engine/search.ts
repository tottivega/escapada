import type { Graph, Tolls } from './graph.ts'

/**
 * Answers "where can I get with this much time and this much money?".
 *
 * Time and money pull in different directions: the toll road is faster, the free road is cheaper.
 * One shortest path per town is not enough, because the best route changes with the budget. So the
 * search keeps, for every node, all the routes worth keeping: each one cheaper than every route
 * that arrives earlier (the Pareto front).
 *
 * Doing that is cheap thanks to one observation, from the BOA* paper (Hernández Ulloa et al., 2020):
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

type Column = Uint32Array | Int32Array | Float32Array | Uint16Array

/** The same column with room for more. */
function resize<T extends Column>(column: T, length: number): T {
  const copy = new (column.constructor as new (length: number) => T)(length)
  copy.set(length < column.length ? column.subarray(0, length) : column)
  return copy
}

/**
 * Routes that still have to be looked at: one bucket per tenth of a second, each a linked list
 * (Dial's queue). Slots are used again as soon as they are empty. Millions of routes go through the
 * queue, and only a few hundred thousand are in it at any time.
 */
class Queue {
  bucket: Int32Array
  node = new Uint32Array(1 << 16)
  meters = new Uint32Array(1 << 16)
  toll = new Float32Array(1 << 16)
  parent = new Int32Array(1 << 16)
  ticket = new Uint16Array(1 << 16)
  next = new Int32Array(1 << 16)
  private used = 0
  private empty = NONE

  constructor(maxTime: number) {
    this.bucket = new Int32Array(maxTime + 1).fill(NONE)
  }

  /** A slot in the bucket for that time. The caller fills in the rest. */
  add(time: number): number {
    let slot = this.empty
    if (slot !== NONE) this.empty = this.next[slot]
    else {
      slot = this.used++
      if (slot === this.node.length) this.grow()
    }
    this.next[slot] = this.bucket[time]
    this.bucket[time] = slot
    return slot
  }

  free(slot: number) {
    this.next[slot] = this.empty
    this.empty = slot
  }

  private grow() {
    const length = this.node.length * 2
    this.node = resize(this.node, length)
    this.meters = resize(this.meters, length)
    this.toll = resize(this.toll, length)
    this.parent = resize(this.parent, length)
    this.ticket = resize(this.ticket, length)
    this.next = resize(this.next, length)
  }
}

export function search(
  graph: Graph,
  tolls: Tolls,
  origins: { node: number; time: number; meters: number }[],
  { maxTime, maxMoney, fuelPerMeter, minSaving }: SearchOptions,
): Labels {
  const { firstArc, arcHead, arcTime, arcMeters, arcTicket, arcPlaza } = graph

  // Cheapest arrival so far at each node, for drivers without a toll ticket.
  const cheapest = new Float64Array(graph.nodeCount).fill(Infinity)
  // What a driver with a ticket still owes depends on where it was issued, so those arrivals are only
  // comparable when they hold the same one. One row per junction on a toll road, one column per kind
  // of ticket.
  const rowOf = new Int32Array(graph.nodeCount)
  let rows = 0
  for (let arc = 0; arc < arcHead.length; arc++)
    if ((arcTicket[arc] || arcPlaza[arc]) && rowOf[arcHead[arc]] === 0) rowOf[arcHead[arc]] = ++rows
  const columns = tolls.ticketKinds
  const cheapestWithTicket = new Float64Array((rows + 1) * columns).fill(Infinity)
  const cell = (node: number, ticket: number) => rowOf[node] * columns + tolls.kindOf[ticket]

  const queue = new Queue(maxTime)
  const labels: Labels = {
    count: 0,
    node: new Uint32Array(1 << 18),
    time: new Uint32Array(1 << 18),
    meters: new Uint32Array(1 << 18),
    toll: new Float32Array(1 << 18),
    parent: new Int32Array(1 << 18),
  }
  const resizeLabels = (length: number) => {
    labels.node = resize(labels.node, length)
    labels.time = resize(labels.time, length)
    labels.meters = resize(labels.meters, length)
    labels.toll = resize(labels.toll, length)
    labels.parent = resize(labels.parent, length)
  }

  const isWorthKeeping = (node: number, ticket: number, money: number) => {
    if (ticket === 0) return money < cheapest[node] - minSaving
    return money < cheapestWithTicket[cell(node, ticket)] - minSaving
  }

  const push = (
    node: number,
    time: number,
    meters: number,
    toll: number,
    ticket: number,
    parent: number,
  ) => {
    if (time > maxTime) return
    const money = toll + meters * fuelPerMeter
    // Ticket holders may still get money back, so they can go over the budget for a while.
    const limit = ticket === 0 ? maxMoney : maxMoney + tolls.largestRefund
    if (money > limit || !isWorthKeeping(node, ticket, money)) return
    const slot = queue.add(time)
    queue.node[slot] = node
    queue.meters[slot] = meters
    queue.toll[slot] = toll
    queue.ticket[slot] = ticket
    queue.parent[slot] = parent
  }

  for (const o of origins) push(o.node, o.time, o.meters, 0, 0, NONE)

  for (let now = 0; now <= maxTime; now++) {
    // Arcs take at least one tick, so nothing is added to the bucket being emptied.
    for (let slot = queue.bucket[now], next = NONE; slot !== NONE; slot = next) {
      next = queue.next[slot]
      const node = queue.node[slot]
      const ticket = queue.ticket[slot]
      const toll = queue.toll[slot]
      const meters = queue.meters[slot]
      const parent = queue.parent[slot]
      queue.free(slot)
      const money = toll + meters * fuelPerMeter
      // A cheaper route may have arrived since this one was queued.
      if (!isWorthKeeping(node, ticket, money)) continue
      if (ticket === 0) cheapest[node] = money
      else cheapestWithTicket[cell(node, ticket)] = money

      if (labels.count === labels.node.length) resizeLabels(Math.ceil(labels.count * 1.5))
      const position = labels.count++
      labels.node[position] = node
      labels.time[position] = now
      labels.meters[position] = meters
      labels.toll[position] = toll
      labels.parent[position] = parent

      for (let arc = firstArc[node]; arc < firstArc[node + 1]; arc++) {
        let nextToll = toll
        let nextTicket = arcTicket[arc] ? ticket : 0
        const plaza = arcPlaza[arc]
        if (plaza !== 0) {
          nextToll += tolls.price(plaza, ticket)
          nextTicket = tolls.ticketAfter(plaza, ticket)
        }
        push(
          arcHead[arc],
          now + arcTime[arc],
          meters + arcMeters[arc],
          nextToll,
          nextTicket,
          position,
        )
      }
    }
  }

  resizeLabels(labels.count)
  return labels
}

export const UNREACHED = 0xffffffff

/**
 * Earliest arrival at every junction without spending more than `money`. Labels are ordered by
 * time, so the first affordable one per junction is the answer: one pass, fast enough to run while
 * the user drags the budget slider. Returns label positions too, to trace the route behind each
 * arrival, and in `best` the cheapest route that arrives at most `hardlyLater` after the first.
 * `alias` maps search nodes to junctions (see toGraph).
 */
export function arrivals(
  { count, node, time, meters, toll }: Labels,
  nodeCount: number,
  money: number,
  fuelPerMeter: number,
  alias?: Uint32Array,
  hardlyLater = 0,
): { time: Uint32Array; label: Int32Array; best: Int32Array } {
  const first = new Uint32Array(nodeCount).fill(UNREACHED)
  const label = new Int32Array(nodeCount).fill(NONE)
  const best = new Int32Array(nodeCount).fill(NONE)
  const lowest = new Float64Array(nodeCount)
  for (let i = 0; i < count; i++) {
    const at = alias ? alias[node[i]] : node[i]
    const isFirst = label[at] === NONE
    if (!isFirst && time[i] > first[at] + hardlyLater) continue
    const cost = toll[i] + meters[i] * fuelPerMeter
    if (cost > money || (!isFirst && cost >= lowest[at])) continue
    if (isFirst) {
      first[at] = time[i]
      label[at] = i
    }
    best[at] = i
    lowest[at] = cost
  }
  return { time: first, label, best }
}

/** Labels along the route that ends at `label`, origin first. */
export function trace(labels: Labels, label: number): number[] {
  const route: number[] = []
  for (let i = label; i !== NONE; i = labels.parent[i]) route.push(i)
  return route.reverse()
}
