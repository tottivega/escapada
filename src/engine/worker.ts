import { Tolls } from './graph.ts'
import {
  decodeNetwork,
  FERRY,
  toGraph,
  UNPAVED,
  type Network,
  type RoutableGraph,
} from './network.ts'
import { cutPieces, largest, timesAlong, type Cut } from './pieces.ts'
import { MAX_BUDGET, MAX_HOURS, type Request, type Response, type RouteOption } from './protocol.ts'
import { arrivals, search, trace, UNREACHED, type Labels } from './search.ts'

/** Skipping routes that save less than this keeps the search instant. See docs/accuracy.md. */
const MIN_SAVING = 3
const TICKS_PER_MINUTE = 600
/** Bends under about 300 m do not show when the country is in view. In fractions of the world. */
const FAR_TOLERANCE = 300 / 40_075_000

let network: Network
let graph: RoutableGraph
let tolls: Tolls
let plazaNames: string[]
let siteNodes: Uint32Array
let near: Cut
let far: Cut

/** One finished search per origin. */
interface Trip {
  origin: number
  fuelPerMeter: number
  labels: Labels
  took: number
}
let trips: Trip[] = []

const post = (message: Response, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer)

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === 'load') await load(data)
    else if (data.type === 'sites') siteNodes = data.nodes
    else if (data.type === 'origins') {
      const fuelPerMeter = data.pesosPerKm / 1000
      const before = trips.map((t) => t.origin)
      // Adding a second town should not search again from the first.
      trips = data.nodes.map(
        (node) =>
          trips.find((t) => t.origin === node && t.fuelPerMeter === fuelPerMeter) ??
          travel(node, fuelPerMeter),
      )
      const moved = String(before) !== String(trips.map((t) => t.origin))
      sendArrivals(data.budget, moved)
    } else if (data.type === 'budget') sendArrivals(data.budget, false)
    else sendRoutes(data.node, data.budget)
  } catch (error) {
    post({ type: 'failed', message: String(error) })
  }
}

async function load(request: Extract<Request, { type: 'load' }>) {
  const [packed, tollData] = await Promise.all([
    fetch(`${request.base}data/network.bin`),
    fetch(`${request.base}data/tolls.json`).then((r) => r.json()),
  ])
  if (!packed.ok || !packed.body) throw new Error(`network.bin answered ${packed.status}`)
  const stream = packed.body.pipeThrough(new DecompressionStream('gzip'))
  network = decodeNetwork(new Uint8Array(await new globalThis.Response(stream).arrayBuffer()))
  graph = toGraph(network)
  plazaNames = tollData.plazas
  tolls = new Tolls(
    (tollData.tariffs as [number, number, number][]).map(([plaza, entry, car]) => ({
      plaza,
      entry,
      car,
    })),
  )
  near = cutPieces(network)
  far = cutPieces(network, FAR_TOLERANCE)
  const roads = { near: near.pieces, far: far.pieces }
  post(
    { type: 'loaded', roads },
    Object.values(roads).flatMap((r) => [r.ends.buffer, r.rank.buffer]),
  )
}

function travel(origin: number, fuelPerMeter: number): Trip {
  const started = performance.now()
  const labels = search(graph, tolls, [{ node: origin, time: 0, meters: 0 }], {
    maxTime: MAX_HOURS * 60 * TICKS_PER_MINUTE,
    // Budgets cover the round trip, and the way back is taken to cost the same.
    maxMoney: MAX_BUDGET / 2,
    fuelPerMeter,
    minSaving: MIN_SAVING,
  })
  return { origin, fuelPerMeter, labels, took: performance.now() - started }
}

function sendArrivals(budget: number, fresh: boolean) {
  const all = trips.map(({ labels, fuelPerMeter }) => {
    const { time, label } = arrivals(
      labels,
      network.nodeCount,
      budget / 2,
      fuelPerMeter,
      graph.alias,
    )
    const minutes = Float32Array.from(time, (t) =>
      t === UNREACHED ? Infinity : t / TICKS_PER_MINUTE,
    )
    const spent = Float32Array.from(label, (i) =>
      i < 0 ? Infinity : labels.toll[i] + labels.meters[i] * fuelPerMeter,
    )
    const metersLeft = spent.map((pesos) => (budget / 2 - pesos) / fuelPerMeter)
    const reach = { minutes, metersLeft }
    return {
      near: timesAlong(near, network, reach, TICKS_PER_MINUTE),
      far: timesAlong(far, network, reach, TICKS_PER_MINUTE),
      minutes: Float32Array.from(siteNodes, (node) => minutes[node]),
      pesos: Float32Array.from(siteNodes, (node) => 2 * spent[node]),
    }
  })
  const times = { near: largest(all.map((a) => a.near)), far: largest(all.map((a) => a.far)) }
  const places = {
    minutes: largest(all.map((a) => a.minutes)),
    pesos: largest(all.map((a) => a.pesos)),
  }
  const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
  post(
    {
      type: 'arrivals',
      fresh,
      times,
      places,
      took: sum(trips.map((t) => t.took)),
      labels: sum(trips.map((t) => t.labels.count)),
    },
    [times.near.buffer, times.far.buffer, places.minutes.buffer, places.pesos.buffer],
  )
}

function sendRoutes(node: number, budget: number) {
  post({ type: 'routes', node, options: trips.map((trip) => waysTo(trip, node, budget)) })
}

interface Way {
  label: number
  minutes: number
  /** Pesos, one way. */
  cost: number
}

/** Every sensible way to get to a node, from fastest to cheapest. */
function waysTo(trip: Trip, node: number, budget: number): RouteOption[] {
  const { labels, fuelPerMeter } = trip
  const options: Way[] = []
  let cheapest = Infinity
  for (let i = 0; i < labels.count; i++) {
    if (graph.alias[labels.node[i]] !== node) continue
    const cost = labels.toll[i] + labels.meters[i] * fuelPerMeter
    if (cost >= cheapest) continue
    cheapest = cost
    options.push({ label: i, cost, minutes: labels.time[i] / TICKS_PER_MINUTE })
  }
  return worthShowing(options, budget / 2).map((way) => describe(trip, way.label))
}

/**
 * The search can keep dozens of routes that differ by a few pesos. People choose between a handful:
 * the fastest, the cheapest, the best within budget, and any in between that save real money.
 */
function worthShowing(options: Way[], budget: number): Way[] {
  if (options.length <= 1) return options
  const within = options.find((o) => o.cost <= budget)
  const cheapestOne = options[options.length - 1]
  const shown = [options[0]]
  for (const o of options.slice(1)) {
    const last = shown[shown.length - 1]
    const saves = last.cost - o.cost
    const isKey = o === within || o === cheapestOne
    if (isKey ? saves >= 5 : saves >= Math.max(40, last.cost * 0.15)) shown.push(o)
  }
  // Nobody pays more to arrive four minutes earlier.
  return shown.filter((o, i) => i === shown.length - 1 || shown[i + 1].minutes - o.minutes >= 5)
}

function describe({ labels, fuelPerMeter }: Trip, label: number): RouteOption {
  const route = trace(labels, label)
  const path: [number, number][] = []
  const plazas: RouteOption['plazas'] = []
  let unpaved = 0
  let ferry = false
  const { lon, lat, shapeStart, shape, flags, meters, plaza } = network
  const origin = graph.alias[labels.node[route[0]]]
  path.push([lon[origin] / 1e5, lat[origin] / 1e5])
  for (let i = 1; i < route.length; i++) {
    const way = wayBetween(labels, route[i - 1], route[i])
    const link = way >> 1
    if (flags[link] & UNPAVED) unpaved += meters[link]
    if (flags[link] & FERRY) ferry = true
    const paid = labels.toll[route[i]] - labels.toll[route[i - 1]]
    if (plaza[link] && paid !== 0) plazas.push({ name: plazaNames[plaza[link] - 1], price: paid })
    const bends: [number, number][] = []
    for (let p = shapeStart[link]; p < shapeStart[link + 1]; p++)
      bends.push([shape[p * 2] / 1e5, shape[p * 2 + 1] / 1e5])
    if (way & 1) bends.reverse()
    const end = graph.alias[labels.node[route[i]]]
    path.push(...bends, [lon[end] / 1e5, lat[end] / 1e5])
  }
  return {
    minutes: labels.time[label] / TICKS_PER_MINUTE,
    km: labels.meters[label] / 1000,
    toll: labels.toll[label],
    fuel: labels.meters[label] * fuelPerMeter,
    unpavedKm: unpaved / 1000,
    ferry,
    plazas,
    path,
  }
}

/** The arc that took the route from one label to the next. */
function wayBetween(labels: Labels, from: number, to: number): number {
  const node = labels.node[from]
  const took = labels.time[to] - labels.time[from]
  const length = labels.meters[to] - labels.meters[from]
  for (let arc = graph.firstArc[node]; arc < graph.firstArc[node + 1]; arc++)
    if (
      graph.arcHead[arc] === labels.node[to] &&
      graph.arcTime[arc] === took &&
      graph.arcMeters[arc] === length
    )
      return graph.arcLink[arc]
  throw new Error('route is not connected')
}
