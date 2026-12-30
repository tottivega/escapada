/**
 * Step 3. Finds out which roads matter.
 *
 * Dropping small roads by class looks sensible and is badly wrong: real routes use short local
 * streets to connect big roads, and without them half the trips out of Oaxaca get 26 minutes
 * longer. So this asks the data instead. It drives from every town to every other town and sight
 * within reach, in four styles, and records each road used along the way.
 *
 * Starting only from municipal seats is not enough. Roads that lead to a small town are kept, but
 * not the ones that lead out of it, and one-way streets make those different.
 */
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { saveColumns } from './columns.ts'
import { loadRoutable, PESOS_PER_METER } from './routable.ts'

const NONE = 0xffffffff
/** Tenths of a second: 10 hours. */
const REACH = 10 * 36000
/** What an hour is worth, in pesos, to drivers who mind both the clock and the money. */
const VALUE_OF_TIME = [250, 60]

const share = <T extends Uint32Array | Int32Array>(a: T): T => {
  const Type = a.constructor as new (b: SharedArrayBuffer) => T
  const copy = new Type(new SharedArrayBuffer(a.byteLength))
  copy.set(a as never)
  return copy
}

if (isMainThread) {
  const { roads, extras, graph, time } = loadRoutable()

  const priceOn = new Map<number, number>()
  const plazaRoad = new Map(extras.plazas.map((p) => [p.id, p.road]))
  const prices = new Map<number, number[]>()
  for (const t of extras.tariffs) prices.set(t.plaza, [...(prices.get(t.plaza) ?? []), t.car])
  for (const [plaza, list] of prices) {
    const road = plazaRoad.get(plaza)
    // On closed roads the price depends on the entry. The middle one is close enough to choose roads.
    if (road !== undefined) priceOn.set(road, list.sort((a, b) => a - b)[list.length >> 1])
  }

  const arcs = graph.head.length
  const fast = new Uint32Array(arcs)
  const free = new Uint32Array(arcs)
  const weighed = VALUE_OF_TIME.map(() => new Uint32Array(arcs))
  for (let a = 0; a < arcs; a++) {
    const row = graph.road[a] >> 1
    const price = priceOn.get(row)
    fast[a] = time[row]
    free[a] = roads.toll[row] || price !== undefined ? NONE : time[row]
    const pesos = Math.max(0, price ?? 0) + roads.meters[row] * PESOS_PER_METER
    VALUE_OF_TIME.forEach((value, i) => {
      weighed[i][a] = time[row] + Math.round(pesos * (36000 / value))
    })
  }

  const targets = Uint32Array.from(
    new Set([...extras.towns, ...extras.sites].map((spot) => spot.node)),
  )
  const starts = [...new Set(extras.towns.map((t) => t.node))]
  const limit = Number(process.argv[2] ?? starts.length)
  const origins = Uint32Array.from(starts.slice(0, limit))
  const used = new Uint8Array(new SharedArrayBuffer(roads.from.length))
  const cursor = new Int32Array(new SharedArrayBuffer(4))
  const shared = {
    first: share(graph.first),
    head: share(graph.head),
    alias: share(graph.alias),
    road: share(graph.road),
    costs: [fast, free, ...weighed].map(share),
    targets,
    origins,
    used,
    cursor,
  }
  const started = Date.now()
  const workers = Math.max(1, availableParallelism() - 1)
  await Promise.all(
    Array.from(
      { length: workers },
      () =>
        new Promise<void>((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), { workerData: shared })
          w.on('message', (done: number) => {
            if (done % 200 === 0)
              console.log(
                `${done}/${origins.length}, ${Math.round((Date.now() - started) / 1000)} s`,
              )
          })
          w.on('error', reject)
          w.on('exit', (code) => (code ? reject(new Error(`worker exited: ${code}`)) : resolve()))
        }),
    ),
  )
  let kept = 0
  let km = 0
  for (let i = 0; i < used.length; i++)
    if (used[i]) {
      kept++
      km += roads.meters[i] / 1000
    }
  console.log({ kept, of: used.length, km: Math.round(km) })
  saveColumns('used.bin', { used: Uint8Array.from(used) })
} else {
  const { first, head, alias, road, costs, targets, origins, used, cursor } = workerData as {
    first: Uint32Array
    head: Uint32Array
    alias: Uint32Array
    road: Uint32Array
    costs: Uint32Array[]
    targets: Uint32Array
    origins: Uint32Array
    used: Uint8Array
    cursor: Int32Array
  }
  const nodes = first.length - 1
  // Copies of a junction (see applyBans) count as the junction when they are the way to arrive.
  const copies = new Map<number, number[]>()
  for (let i = 0; i < nodes; i++)
    if (alias[i] !== i) copies.set(alias[i], [...(copies.get(alias[i]) ?? []), i])
  const arrivalsAt = Array.from(targets, (t) => [t, ...(copies.get(t) ?? [])])

  const best = new Uint32Array(nodes)
  const via = new Uint32Array(nodes)
  const parent = new Uint32Array(nodes)
  const next = new Uint32Array(nodes)
  const previous = new Uint32Array(nodes)
  const walked = new Uint32Array(nodes)
  const bucket = new Uint32Array(REACH + 1)
  let run = 0

  /** Dijkstra with a bucket per tick. Buckets are linked lists, so moving a node costs nothing. */
  const drive = (origin: number, cost: Uint32Array) => {
    best.fill(NONE)
    bucket.fill(NONE)
    best[origin] = 0
    via[origin] = NONE
    next[origin] = previous[origin] = NONE
    bucket[0] = origin
    for (let now = 0; now <= REACH; now++) {
      while (bucket[now] !== NONE) {
        const node = bucket[now]
        bucket[now] = next[node]
        if (next[node] !== NONE) previous[next[node]] = NONE
        for (let a = first[node]; a < first[node + 1]; a++) {
          if (cost[a] === NONE) continue
          const arrival = now + cost[a]
          const to = head[a]
          if (arrival >= best[to] || arrival > REACH) continue
          if (best[to] !== NONE) {
            // Take it out of its old bucket.
            if (previous[to] !== NONE) next[previous[to]] = next[to]
            else bucket[best[to]] = next[to]
            if (next[to] !== NONE) previous[next[to]] = previous[to]
          }
          best[to] = arrival
          via[to] = a
          parent[to] = node
          previous[to] = NONE
          next[to] = bucket[arrival]
          if (bucket[arrival] !== NONE) previous[bucket[arrival]] = to
          bucket[arrival] = to
        }
      }
    }
  }

  for (;;) {
    const turn = Atomics.add(cursor, 0, 1)
    if (turn >= origins.length) break
    for (const cost of costs) {
      drive(origins[turn], cost)
      run++
      for (const options of arrivalsAt) {
        let node = options[0]
        for (const o of options) if (best[o] < best[node]) node = o
        if (best[node] === NONE) continue
        while (walked[node] !== run && via[node] !== NONE) {
          walked[node] = run
          used[road[via[node]] >> 1] = 1
          node = parent[node]
        }
      }
    }
    parentPort!.postMessage(turn + 1)
  }
}
