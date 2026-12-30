import { Tolls } from './graph.ts'
import { roundTrip } from './bill.ts'
import { decodeNetwork, landmasses, toGraph } from './network.ts'
import { cutPieces, timesAlong, type Cut } from './pieces.ts'
import { MAX_BUDGET, MAX_HOURS, type Request, type Response } from './protocol.ts'
import { passing, TICKS_PER_MINUTE, waysTo, type World } from './routes.ts'
import { arrivals, search, UNREACHED, type Labels } from './search.ts'
import { HARDLY_LATER } from './value.ts'

/** Skipping routes that save less than this keeps the search instant. See docs/accuracy.md. */
const MIN_SAVING = 3
/** Bends under about 300 m do not show when the country is in view. In fractions of the world. */
const FAR_TOLERANCE = 300 / 40_075_000

let world: World
let tolls: Tolls
let siteNodes: Uint32Array
let landOf: Uint32Array
let near: Cut
let far: Cut

/** A finished search. */
interface Trip {
  origin: number
  fuelPerMeter: number
  labels: Labels
  took: number
}
let trip: Trip | undefined

const post = (message: Response, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer)

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === 'load') await load(data)
    else if (data.type === 'sites') siteNodes = data.nodes
    else if (data.type === 'origin') {
      const { node, budget } = data
      const fuelPerMeter = data.pesosPerKm / 1000
      const moved = trip?.origin !== node
      if (moved || trip?.fuelPerMeter !== fuelPerMeter) trip = travel(node, fuelPerMeter)
      sendArrivals(trip!, budget, moved)
    } else if (!trip) throw new Error(`${data.type} came before the first origin`)
    else if (data.type === 'budget') sendArrivals(trip, data.budget, false)
    else
      post({
        type: 'routes',
        node: data.node,
        options: waysTo(world, trip, data.node, data.budget),
      })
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
  const network = decodeNetwork(new Uint8Array(await new globalThis.Response(stream).arrayBuffer()))
  world = { network, graph: toGraph(network), plazaNames: tollData.plazas }
  landOf = landmasses(network)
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
  const labels = search(world.graph, tolls, [{ node: origin, time: 0, meters: 0 }], {
    maxTime: MAX_HOURS * 60 * TICKS_PER_MINUTE,
    // Budgets cover the round trip, and the way back is taken to cost the same.
    maxMoney: MAX_BUDGET / 2,
    fuelPerMeter,
    minSaving: MIN_SAVING,
  })
  return { origin, fuelPerMeter, labels, took: performance.now() - started }
}

function sendArrivals(
  { origin, labels, fuelPerMeter, took }: Trip,
  budget: number,
  fresh: boolean,
) {
  const { network, graph } = world
  const { time, label, best } = arrivals(
    labels,
    network.nodeCount,
    budget / 2,
    fuelPerMeter,
    graph.alias,
    HARDLY_LATER * TICKS_PER_MINUTE,
  )
  const minutes = Float32Array.from(time, (t) =>
    t === UNREACHED ? Infinity : t / TICKS_PER_MINUTE,
  )
  const costOf = (i: number) => labels.toll[i] + labels.meters[i] * fuelPerMeter
  const spent = Float32Array.from(label, (i) => (i < 0 ? Infinity : costOf(i)))
  const metersLeft = spent.map((pesos) => (budget / 2 - pesos) / fuelPerMeter)
  // Roads light up as early as possible, but places show the route that people would take.
  const toSites = Int32Array.from(siteNodes, (node) => best[node])
  const entered = passing(graph, network.linkCount, labels, label, toSites)
  const reach = { minutes, metersLeft, entered }
  const times = {
    near: timesAlong(near, network, reach, TICKS_PER_MINUTE),
    far: timesAlong(far, network, reach, TICKS_PER_MINUTE),
  }
  const places = {
    minutes: Float32Array.from(toSites, (i) =>
      i < 0 ? Infinity : labels.time[i] / TICKS_PER_MINUTE,
    ),
    pesos: Float32Array.from(toSites, (i) => (i < 0 ? Infinity : roundTrip(costOf(i)))),
    ferry: Uint8Array.from(siteNodes, (node) => (landOf[origin] !== landOf[node] ? 1 : 0)),
  }
  post({ type: 'arrivals', fresh, times, places, took, labels: labels.count }, [
    times.near.buffer,
    times.far.buffer,
    places.minutes.buffer,
    places.pesos.buffer,
    places.ferry.buffer,
  ])
}
