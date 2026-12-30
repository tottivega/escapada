/**
 * Measures accuracy, part two: tolls. Drives from every entrance of a closed toll road to every exit
 * that lists a price for it, and compares what the search charges with INEGI's price.
 *
 * INEGI lists every pair of booths, even when the exit is across the road and getting there means
 * leaving and turning around. Those only count as explained if another booth with the same name, on
 * the right side, charges what INEGI says.
 *
 *   node pipeline/check-tolls.ts
 */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Tolls } from '../src/engine/graph.ts'
import { decodeNetwork, toGraph } from '../src/engine/network.ts'
import { search } from '../src/engine/search.ts'
import { loadAttachments } from './routable.ts'

const read = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url))
const network = decodeNetwork(gunzipSync(read('network.bin')))
const graph = toGraph(network)
const packed = JSON.parse(read('tolls.json').toString()).tariffs as [number, number, number][]
const tolls = new Tolls(packed.map(([plaza, entry, car]) => ({ plaza, entry, car })))
const linkOf = new Map<number, number>()
network.plaza.forEach((plaza, link) => plaza && linkOf.set(plaza, link))

// The prices come straight from INEGI, before anything this project does to them.
const { plazas, tariffs } = loadAttachments()
const numberOf = new Map(plazas.map((p, i) => [p.id, i + 1]))
const charged = new Map(tariffs.map((t) => [`${t.plaza} ${t.entry}`, t.car]))
const byEntry = new Map<number, [plaza: number, price: number][]>()
let noTrip = 0
let prepaid = 0
for (const t of tariffs) {
  if (t.plaza === t.entry) continue
  // Zero means paid at the entrance, and a refund larger than what the entrance charged is a discount.
  // What to expect from those is this project's reading, not INEGI's price.
  if (t.car === 0 || (t.car < 0 && (charged.get(`${t.entry} ${t.entry}`) ?? 0) < -t.car)) {
    prepaid++
    continue
  }
  const [plaza, entry] = [numberOf.get(t.plaza) ?? 0, numberOf.get(t.entry) ?? 0]
  if (!linkOf.has(plaza) || !linkOf.has(entry)) {
    noTrip++
    continue
  }
  const list = byEntry.get(entry)
  if (list) list.push([plaza, t.car])
  else byEntry.set(entry, [[plaza, t.car]])
}

interface Trip {
  from: string
  to: string
  listed: number
  paid: number
  /** Meters driven without a ticket. */
  offRoad: number
}
const HOUR = 36_000
const trips: Trip[] = []
for (const [entry, list] of byEntry) {
  const start = network.a[linkOf.get(entry)!]
  // Everybody goes through the entrance.
  const arcTime = graph.arcTime.slice()
  for (let arc = graph.firstArc[start]; arc < graph.firstArc[start + 1]; arc++)
    if (graph.arcPlaza[arc] !== entry) arcTime[arc] = 10 * HOUR
  const labels = search({ ...graph, arcTime }, tolls, [{ node: start, time: 0, meters: 0 }], {
    maxTime: 5 * HOUR,
    maxMoney: 1e6,
    fuelPerMeter: 0,
    // So large that only the fastest way to each place is kept.
    minSaving: 1e7,
  })
  for (const [plaza, listed] of list) {
    const link = linkOf.get(plaza)!
    const trip = { from: plazas[entry - 1].name, to: plazas[plaza - 1].name, listed }
    let [paid, offRoad] = [NaN, Infinity]
    for (let i = 0; i < labels.count; i++) {
      const before = labels.parent[i]
      if (before < 0 || graph.alias[labels.node[i]] !== network.b[link]) continue
      if (graph.alias[labels.node[before]] !== network.a[link]) continue
      paid = labels.toll[i] - labels.toll[before]
      offRoad = 0
      for (let at = before; labels.parent[at] >= 0; at = labels.parent[at]) {
        const previous = labels.parent[at]
        if (!keepsTicket(labels.node[previous], labels.node[at]))
          offRoad += labels.meters[at] - labels.meters[previous]
      }
      break
    }
    trips.push({ ...trip, paid, offRoad })
  }
}

function keepsTicket(from: number, to: number) {
  for (let arc = graph.firstArc[from]; arc < graph.firstArc[from + 1]; arc++)
    if (graph.arcHead[arc] === to && graph.arcTicket[arc]) return true
  return false
}

/** Tula I and Tula II are booths of the same junction. */
const junction = (name: string) => name.replace(/ (I+|\d)$/, '')
const pair = (t: Trip) => `${junction(t.from)} > ${junction(t.to)}`
const isExact = (t: Trip) => Math.abs(t.paid - t.listed) < 0.5
const direct = trips.filter((t) => t.offRoad === 0)
const confirmed = new Set(direct.filter(isExact).map(pair))
const turning = trips.filter((t) => t.offRoad > 0)
const unexplained = turning.filter((t) => !confirmed.has(pair(t)))
console.log({
  'listed prices': trips.length + noTrip + prepaid,
  'booths that no trip between towns goes through': noTrip,
  'paid at the entrance, or a discount': prepaid,
  checked: trips.length,
  refunds: trips.filter((t) => t.listed < 0).length,
  exact: direct.filter(isExact).length,
  wrong: direct.filter((t) => !isExact(t)).length,
  'exit across the road, exact from the booth on the right side':
    turning.length - unexplained.length,
  unexplained: unexplained.length,
})
console.table([...direct.filter((t) => !isExact(t)), ...unexplained])
