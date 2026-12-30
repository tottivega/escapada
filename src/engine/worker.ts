import { Tolls } from './graph.ts'
import {
  decodeNetwork,
  FERRY,
  MAJOR,
  toGraph,
  TOLL_ROAD,
  UNPAVED,
  type Network,
  type RoutableGraph,
} from './network.ts'
import {
  MAX_BUDGET,
  MAX_HOURS,
  type Request,
  type Response,
  type RoadPieces,
  type RouteOption,
} from './protocol.ts'
import { arrivals, search, trace, UNREACHED, type Labels } from './search.ts'

/** Skipping routes that save less than this keeps the search instant. See docs/accuracy.md. */
const MIN_SAVING = 3
const TICKS_PER_MINUTE = 600

let network: Network
let graph: RoutableGraph
let tolls: Tolls
let plazaNames: string[]
let siteNodes: Uint32Array
/** Road piece to link, and how far along the link the piece starts and ends. */
let pieceLink: Uint32Array
let pieceSpan: Float32Array

let labels: Labels
let fuelPerMeter = 0
let searchTook = 0

const post = (message: Response, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer)

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === 'load') await load(data)
    else if (data.type === 'sites') siteNodes = data.nodes
    else if (data.type === 'origin') {
      fuelPerMeter = data.pesosPerKm / 1000
      const started = performance.now()
      labels = search(graph, tolls, [{ node: data.node, time: 0, meters: 0 }], {
        maxTime: MAX_HOURS * 60 * TICKS_PER_MINUTE,
        // Budgets cover the round trip, and the way back is taken to cost the same.
        maxMoney: MAX_BUDGET / 2,
        fuelPerMeter,
        minSaving: MIN_SAVING,
      })
      searchTook = performance.now() - started
      sendArrivals(data.budget, true)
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
    tollData.exits,
  )
  const pieces = cutPieces()
  post({ type: 'loaded', pieces }, [pieces.ends.buffer, pieces.rank.buffer])
}

const mercatorX = (lon: number) => lon / 360 + 0.5
const mercatorY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)

/** Cuts every link into straight pieces for drawing, major roads first. */
function cutPieces(): RoadPieces {
  const { linkCount, shapeStart, shape, lon, lat, a, b, flags } = network
  const count = shapeStart[linkCount] + linkCount
  const ends = new Float32Array(count * 4)
  const rank = new Uint8Array(count)
  pieceLink = new Uint32Array(count)
  pieceSpan = new Float32Array(count * 2)
  let at = 0
  let majorCount = 0
  for (const major of [true, false]) {
    for (let link = 0; link < linkCount; link++) {
      const flag = flags[link]
      if (Boolean(flag & (MAJOR | TOLL_ROAD)) !== major) continue
      const xs = [mercatorX(lon[a[link]] / 1e5)]
      const ys = [mercatorY(lat[a[link]] / 1e5)]
      for (let p = shapeStart[link]; p < shapeStart[link + 1]; p++) {
        xs.push(mercatorX(shape[p * 2] / 1e5))
        ys.push(mercatorY(shape[p * 2 + 1] / 1e5))
      }
      xs.push(mercatorX(lon[b[link]] / 1e5))
      ys.push(mercatorY(lat[b[link]] / 1e5))
      let total = 0
      const lengths = xs.map(
        (x, i) => (total += i ? Math.hypot(x - xs[i - 1], ys[i] - ys[i - 1]) : 0),
      )
      for (let i = 1; i < xs.length; i++) {
        ends.set([xs[i - 1], ys[i - 1], xs[i], ys[i]], at * 4)
        rank[at] = flag & FERRY ? 3 : flag & TOLL_ROAD ? 2 : major ? 1 : 0
        pieceLink[at] = link
        pieceSpan[at * 2] = total ? lengths[i - 1] / total : 0
        pieceSpan[at * 2 + 1] = total ? lengths[i] / total : 1
        at++
      }
    }
    if (major) majorCount = at
  }
  return { count, majorCount, ends, rank }
}

function sendArrivals(budget: number, fresh: boolean) {
  const { time, label } = arrivals(labels, network.nodeCount, budget / 2, fuelPerMeter, graph.alias)
  const minutes = (node: number) =>
    time[node] === UNREACHED ? Infinity : time[node] / TICKS_PER_MINUTE

  const times = new Float32Array(pieceLink.length * 2)
  for (let i = 0; i < pieceLink.length; i++) {
    const link = pieceLink[i]
    const atA = minutes(network.a[link])
    const atB = minutes(network.b[link])
    const across = network.time[link] / TICKS_PER_MINUTE
    // A road lights up from whichever end is reached first, or from both.
    for (const side of [0, 1]) {
      const along = pieceSpan[i * 2 + side]
      times[i * 2 + side] = Math.min(atA + across * along, atB + across * (1 - along), 1e6)
    }
  }
  const places = {
    minutes: Float32Array.from(siteNodes, minutes),
    pesos: Float32Array.from(siteNodes, (node) => {
      const i = label[node]
      return i < 0 ? Infinity : 2 * (labels.toll[i] + labels.meters[i] * fuelPerMeter)
    }),
  }
  post({ type: 'arrivals', fresh, times, places, took: searchTook, labels: labels.count }, [
    times.buffer,
    places.minutes.buffer,
    places.pesos.buffer,
  ])
}

/** Every sensible way to get to a node, from fastest to cheapest. */
function sendRoutes(node: number, budget: number) {
  const options: RouteOption[] = []
  let cheapest = Infinity
  for (let i = 0; i < labels.count; i++) {
    if (graph.alias[labels.node[i]] !== node) continue
    const money = labels.toll[i] + labels.meters[i] * fuelPerMeter
    if (money >= cheapest) continue
    cheapest = money
    options.push(describe(i))
  }
  post({ type: 'routes', node, options: worthShowing(options, budget / 2) })
}

/**
 * The search can keep dozens of routes that differ by a few pesos. People choose between a handful:
 * the fastest, the cheapest, the best within budget, and any in between that save real money.
 */
function worthShowing(options: RouteOption[], budget: number): RouteOption[] {
  const cost = (o: RouteOption) => o.toll + o.fuel
  if (options.length <= 1) return options
  const within = options.find((o) => cost(o) <= budget)
  const cheapestOne = options[options.length - 1]
  const shown = [options[0]]
  for (const o of options.slice(1)) {
    const last = shown[shown.length - 1]
    const saves = cost(last) - cost(o)
    const isKey = o === within || o === cheapestOne
    if (isKey ? saves >= 5 : saves >= Math.max(40, cost(last) * 0.15)) shown.push(o)
  }
  // Nobody pays more to arrive four minutes earlier.
  return shown.filter((o, i) => i === shown.length - 1 || shown[i + 1].minutes - o.minutes >= 5)
}

function describe(label: number): RouteOption {
  const route = trace(labels, label)
  const path: [number, number][] = []
  const plazas: RouteOption['plazas'] = []
  let unpaved = 0
  let ferry = false
  const { lon, lat, shapeStart, shape, flags, meters, plaza } = network
  const origin = graph.alias[labels.node[route[0]]]
  path.push([lon[origin] / 1e5, lat[origin] / 1e5])
  for (let i = 1; i < route.length; i++) {
    const way = wayBetween(route[i - 1], route[i])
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
function wayBetween(from: number, to: number): number {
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
