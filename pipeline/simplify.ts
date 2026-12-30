/**
 * Step 5. Turns the roads that matter into the network the browser loads: joins everything between
 * two junctions into one link, straightens bends too small to see, and packs the result.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { CACHE } from './columns.ts'
import type { Credits } from './credits.ts'
import { gzipSync } from 'node:zlib'
import {
  decodeNetwork,
  encodeNetwork,
  FERRY,
  MAJOR,
  ONE_WAY,
  TICKET,
  TOLL_ROAD,
  UNPAVED,
  type Network,
} from '../src/engine/network.ts'
import { KINDS } from './kinds.ts'
import { loadColumns } from './columns.ts'
import { driveTime, loadRoads } from './network.ts'
import { loadAttachments } from './routable.ts'

const OUT = new URL('../public/data/', import.meta.url)
/** Bends that move the line less than this are cut. In hundred-thousandths of a degree, so 60 m. */
const TOLERANCE = 60

const roads = loadRoads()
const { used } = loadColumns<{ used: Uint8Array<ArrayBuffer> }>('used.bin')
const extras = loadAttachments()
const RAMP = KINDS.indexOf('Enlace')

// ---------------------------------------------------------------------------------------------
// One link per road to begin with.

interface Link {
  a: number
  b: number
  time: number
  meters: number
  unpaved: number
  flags: number
  plaza: number
  /** lon, lat pairs from a to b, ends included. */
  line: number[]
  /** First and last original road, for matching banned turns. */
  firstRoad: number
  lastRoad: number
}

const plazaIndex = new Map(extras.plazas.map((p, i) => [p.id, i + 1]))
const plazaOn = new Map(extras.plazas.map((p) => [p.road, plazaIndex.get(p.id)!]))
const ticketRoads = findTicketRoads()

let links: (Link | null)[] = []
for (let i = 0; i < used.length; i++) {
  if (!used[i]) continue
  const line: number[] = []
  for (let p = roads.shapeStart[i]; p < roads.shapeStart[i + 1]; p++)
    line.push(Math.round(roads.shape[p] / 10))
  links.push({
    a: roads.from[i],
    b: roads.to[i],
    time: driveTime(roads.meters[i], roads.speed[i]),
    meters: roads.meters[i],
    unpaved: roads.paved[i] ? 0 : roads.meters[i],
    flags:
      (roads.oneWay[i] ? ONE_WAY : 0) |
      (ticketRoads.has(i) ? TICKET : 0) |
      (roads.toll[i] ? TOLL_ROAD : 0) |
      (roads.scale[i] <= 2 && roads.kind[i] !== RAMP ? MAJOR : 0) |
      (KINDS[roads.kind[i]] === 'Transbordador' ? FERRY : 0),
    plaza: plazaOn.get(i) ?? 0,
    line,
    firstRoad: i,
    lastRoad: i,
  })
}
console.log(`roads used: ${links.length}`)

/**
 * Roads where a toll ticket stays good: toll roads, ramps, and the few ordinary streets that join a
 * toll road to one of its plazas.
 */
function findTicketRoads(): Set<number> {
  const result = new Set<number>()
  const into = new Map<number, number[]>()
  const outOf = new Map<number, number[]>()
  const add = (map: Map<number, number[]>, node: number, road: number) => {
    const list = map.get(node)
    if (list) list.push(road)
    else map.set(node, [road])
  }
  for (let i = 0; i < used.length; i++) {
    if (!used[i]) continue
    if (roads.toll[i] || roads.kind[i] === RAMP || plazaOn.has(i)) result.add(i)
    add(outOf, roads.from[i], i)
    add(into, roads.to[i], i)
    if (!roads.oneWay[i]) {
      add(outOf, roads.to[i], i)
      add(into, roads.from[i], i)
    }
  }
  for (const plaza of extras.plazas) {
    if (plaza.type === 'open' || roads.toll[plaza.road] || !used[plaza.road]) continue
    // Exits are reached from the toll road, entries lead to it.
    const steps = plaza.type === 'exit' ? into : outOf
    const cameBy = new Map<number, number>()
    const start = plaza.type === 'exit' ? roads.from[plaza.road] : roads.to[plaza.road]
    let ring: [node: number, meters: number][] = [[start, 0]]
    let found = -1
    while (ring.length && found < 0) {
      const nextRing: typeof ring = []
      for (const [node, meters] of ring)
        for (const road of steps.get(node) ?? []) {
          if (roads.toll[road]) {
            found = node
            break
          }
          const next = roads.from[road] === node ? roads.to[road] : roads.from[road]
          if (next === start || cameBy.has(next) || meters + roads.meters[road] > 2500) continue
          cameBy.set(next, road)
          nextRing.push([next, meters + roads.meters[road]])
        }
      ring = nextRing
    }
    for (let node = found; node >= 0 && node !== start;) {
      const road = cameBy.get(node)!
      result.add(road)
      node = roads.from[road] === node ? roads.to[road] : roads.from[road]
    }
  }
  return result
}

// ---------------------------------------------------------------------------------------------
// Join links end to end wherever a node offers no choice.

const pinned = new Set<number>()
for (const spot of [...extras.towns, ...extras.sites]) pinned.add(spot.node)
const bans = extras.bans.filter((b) => used[b.from] && used[b.to])
for (const b of bans) pinned.add(b.node)
// Where a turn is forbidden, drivers go on to the next corner and turn back. Joining that corner into
// a longer link would send them all the way to its end.
const banNodes = new Set(bans.map((b) => b.node))
for (const l of links as Link[]) {
  if (l.flags & ONE_WAY) continue
  if (banNodes.has(l.a)) pinned.add(l.b)
  if (banNodes.has(l.b)) pinned.add(l.a)
}

const reverse = (l: Link): Link => {
  const line: number[] = []
  for (let i = l.line.length - 2; i >= 0; i -= 2) line.push(l.line[i], l.line[i + 1])
  return { ...l, a: l.b, b: l.a, line, firstRoad: l.lastRoad, lastRoad: l.firstRoad }
}

function joinChains(): number {
  const at = new Map<number, number[]>()
  links.forEach((l, i) => {
    for (const node of [l!.a, l!.b]) {
      const list = at.get(node)
      if (list) list.push(i)
      else at.set(node, [i])
    }
  })
  let joined = 0
  for (const [node, around] of at) {
    if (around.length !== 2 || around[0] === around[1] || pinned.has(node)) continue
    let one = links[around[0]]!
    let two = links[around[1]]!
    // A ticket must not outlive its toll road, and a link has room for one plaza.
    if ((one.flags & (TICKET | ONE_WAY | FERRY)) !== (two.flags & (TICKET | ONE_WAY | FERRY)))
      continue
    if (one.plaza && two.plaza) continue
    if (one.flags & ONE_WAY) {
      if (one.a === node) [one, two] = [two, one]
      if (one.b !== node || two.a !== node) continue
    } else {
      if (one.a === node) one = reverse(one)
      if (two.b === node) two = reverse(two)
    }
    if (one.a === two.b) continue
    const whole: Link = {
      a: one.a,
      b: two.b,
      time: one.time + two.time,
      meters: one.meters + two.meters,
      unpaved: one.unpaved + two.unpaved,
      // The joined link looks like most of its length.
      flags: one.meters >= two.meters ? one.flags : two.flags,
      plaza: one.plaza || two.plaza,
      line: one.line.concat(two.line.slice(2)),
      firstRoad: one.firstRoad,
      lastRoad: two.lastRoad,
    }
    links[around[0]] = whole
    links[around[1]] = null
    // Whoever pointed at the second link now points at the joined one.
    for (const end of [whole.a, whole.b]) {
      const list = at.get(end)!
      for (let i = 0; i < list.length; i++) if (list[i] === around[1]) list[i] = around[0]
    }
    joined++
  }
  links = links.filter((l) => l !== null)
  return joined
}

/** Of several links between the same two nodes, drops the ones that are both slower and longer. */
function dropDuplicates(): number {
  const between = new Map<string, number[]>()
  links.forEach((l, i) => {
    const key = l!.a < l!.b ? `${l!.a}-${l!.b}` : `${l!.b}-${l!.a}`
    const list = between.get(key)
    if (list) list.push(i)
    else between.set(key, [i])
  })
  let dropped = 0
  const banned = new Set(bans.flatMap((b) => [b.from, b.to]))
  for (const list of between.values()) {
    if (list.length < 2) continue
    for (const i of list)
      for (const j of list) {
        const worse = links[i]
        const better = links[j]
        if (i === j || !worse || !better || worse.plaza || better.plaza) continue
        if (banned.has(worse.firstRoad) || banned.has(worse.lastRoad)) continue
        if (worse.time < better.time || worse.meters < better.meters) continue
        if ((worse.flags & TICKET) !== (better.flags & TICKET)) continue
        const covers = !(better.flags & ONE_WAY) || (worse.flags & ONE_WAY && worse.a === better.a)
        if (!covers) continue
        links[i] = null
        dropped++
      }
  }
  links = links.filter((l) => l !== null)
  return dropped
}

for (;;) {
  const joined = joinChains()
  const dropped = dropDuplicates()
  console.log(`joined ${joined}, dropped ${dropped}, left ${links.length}`)
  if (dropped === 0) break
}

// ---------------------------------------------------------------------------------------------
// Number nodes along a space-filling curve, so that neighbours get similar numbers and pack well.

const position = new Map<number, [number, number]>()
for (const l of links as Link[]) {
  position.set(l.a, [l.line[0], l.line[1]])
  position.set(l.b, [l.line[l.line.length - 2], l.line[l.line.length - 1]])
}
const order = [...position.entries()]
  .map(([node, [x, y]]) => ({ node, x, y, rank: hilbert(x + 12_000_000, y) }))
  .sort((p, q) => p.rank - q.rank)
const numberOf = new Map(order.map(({ node }, i) => [node, i]))

function hilbert(x: number, y: number): number {
  let rank = 0
  for (let side = 1 << 22; side > 0; side /= 2) {
    const rx = x & side ? 1 : 0
    const ry = y & side ? 1 : 0
    rank += side * side * ((3 * rx) ^ ry)
    if (ry === 0) {
      if (rx === 1) {
        x = (1 << 23) - 1 - x
        y = (1 << 23) - 1 - y
      }
      ;[x, y] = [y, x]
    }
  }
  return rank
}

const sorted = (links as Link[])
  .map((l) => (!(l.flags & ONE_WAY) && numberOf.get(l.a)! > numberOf.get(l.b)! ? reverse(l) : l))
  .sort(
    (p, q) => numberOf.get(p.a)! - numberOf.get(q.a)! || numberOf.get(p.b)! - numberOf.get(q.b)!,
  )

const shape: number[] = []
const shapeStart = new Uint32Array(sorted.length + 1)
sorted.forEach((l, i) => {
  shape.push(...straighten(l.line, TOLERANCE))
  shapeStart[i + 1] = shape.length / 2
})

/** Douglas-Peucker. Returns the points worth keeping, without the two ends. */
function straighten(line: number[], tolerance: number): number[] {
  const last = line.length / 2 - 1
  const keep = new Uint8Array(last + 1)
  const pending: [number, number][] = [[0, last]]
  while (pending.length) {
    const [from, to] = pending.pop()!
    const ax = line[from * 2]
    const ay = line[from * 2 + 1]
    const dx = line[to * 2] - ax
    const dy = line[to * 2 + 1] - ay
    const length = dx * dx + dy * dy
    let worst = tolerance
    let split = -1
    for (let i = from + 1; i < to; i++) {
      const px = line[i * 2] - ax
      const py = line[i * 2 + 1] - ay
      const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0
      const d = Math.hypot(px - t * dx, py - t * dy)
      if (d > worst) {
        worst = d
        split = i
      }
    }
    if (split < 0) continue
    keep[split] = 1
    pending.push([from, split], [split, to])
  }
  const kept: number[] = []
  for (let i = 1; i < last; i++) if (keep[i]) kept.push(line[i * 2], line[i * 2 + 1])
  return kept
}

// ---------------------------------------------------------------------------------------------

const wayInto = new Map<string, number>()
const wayOutOf = new Map<string, number>()
sorted.forEach((l, i) => {
  wayInto.set(`${l.lastRoad} ${l.b}`, i * 2)
  wayOutOf.set(`${l.firstRoad} ${l.a}`, i * 2)
  if (!(l.flags & ONE_WAY)) {
    wayInto.set(`${l.firstRoad} ${l.a}`, i * 2 + 1)
    wayOutOf.set(`${l.lastRoad} ${l.b}`, i * 2 + 1)
  }
})
const banPairs: number[] = []
for (const { node, from, to } of bans) {
  const x = wayInto.get(`${from} ${node}`)
  const y = wayOutOf.get(`${to} ${node}`)
  if (x !== undefined && y !== undefined) banPairs.push(x, y)
}

const network: Network = {
  nodeCount: order.length,
  linkCount: sorted.length,
  lon: Int32Array.from(order, (p) => p.x),
  lat: Int32Array.from(order, (p) => p.y),
  a: Uint32Array.from(sorted, (l) => numberOf.get(l.a)!),
  b: Uint32Array.from(sorted, (l) => numberOf.get(l.b)!),
  time: Uint32Array.from(sorted, (l) => l.time),
  meters: Uint32Array.from(sorted, (l) => Math.round(l.meters)),
  flags: Uint8Array.from(sorted, (l) => l.flags | (l.unpaved > l.meters / 2 ? UNPAVED : 0)),
  plaza: Uint16Array.from(sorted, (l) => l.plaza),
  shapeStart,
  shape: Int32Array.from(shape),
  bans: Uint32Array.from(banPairs),
}

const bytes = encodeNetwork(network)
const back = decodeNetwork(bytes)
for (const key of Object.keys(network) as (keyof Network)[]) {
  const x = network[key]
  const y = back[key]
  const same =
    typeof x === 'number' ? x === y : x.every((v: number, i: number) => v === (y as Int32Array)[i])
  if (!same) throw new Error(`packing lost ${key}`)
}
const packed = gzipSync(bytes, { level: 9 })
mkdirSync(OUT, { recursive: true })
writeFileSync(new URL('network.bin', OUT), packed)

// ---------------------------------------------------------------------------------------------
// Everything with a name.

const round = (n: number) => Math.round(n * 1e5) / 1e5
const spots = <T extends { node: number }>(list: T[]) => list.filter((s) => numberOf.has(s.node))
const exits = extras.plazas.filter((p) => p.type === 'exit').map((p) => plazaIndex.get(p.id)!)

// Drivers who said at the entrance how far they are going pay there, and the exit lists a price of
// zero. Moving the charge to the exit gives the same total without having to guess the future.
const listed = new Map(extras.tariffs.map((t) => [`${t.plaza} ${t.entry}`, t.car]))
const tariffs = extras.tariffs.flatMap((t) => {
  const plaza = plazaIndex.get(t.plaza)
  const entry = plazaIndex.get(t.entry)
  if (!plaza || !entry) return []
  const prepaid = t.car === 0 && t.plaza !== t.entry ? listed.get(`${t.entry} ${t.plaza}`) : 0
  return [[plaza, entry, t.car || prepaid || 0]]
})

const save = (name: string, value: unknown) =>
  writeFileSync(new URL(name, OUT), JSON.stringify(value))
save('tolls.json', { plazas: extras.plazas.map((p) => p.name), tariffs, exits })
const towns = spots(extras.towns)
const sites = spots(extras.sites)
/** INEGI does not mark state capitals. People look for Guadalajara, not for its larger suburb. */
const CAPITALS =
  '010010001 020020001 030030001 040020001 050300001 060020001 071010001 080190001 090150001 100050001 110150001 120290001 130480001 140390001 151060001 160530001 170070001 180170001 190390001 200670001 211140001 220140001 230040001 240280001 250060001 260300001 270040001 280410001 290330001 300870001 310500001 320560001'.split(
    ' ',
  )

save('towns.json', nameTowns(towns))
save(
  'sites.json',
  sites.map((s) => [
    s.key,
    s.name,
    s.category,
    numberOf.get(s.node),
    round(s.lon),
    round(s.lat),
    s.story?.fame ?? 0,
  ]),
)
save('stories.json', tellStories())
console.log({
  nodes: network.nodeCount,
  links: network.linkCount,
  bends: shape.length / 2,
  bans: banPairs.length / 2,
  megabytes: +(packed.length / 1e6).toFixed(2),
  towns: `${towns.length}/${extras.towns.length}`,
  sites: `${sites.length}/${extras.sites.length}`,
})

/** Adds what the search box needs: municipality, state, and people for ranking. */
function nameTowns(list: typeof towns) {
  const raw = (file: string) =>
    JSON.parse(readFileSync(new URL(`../data/raw/${file}`, import.meta.url), 'utf8'))
  const stateNames: Record<string, string> = {}
  for (const f of raw('states.json').features)
    stateNames[f.properties.cve_ent] = shortState(f.properties.nomgeo)
  const municipalities = new Map<string, { name: string; people: number }>()
  for (const state of Object.keys(stateNames))
    for (const m of raw(`municipalities-${state}.json`).datos)
      municipalities.set(m.cvegeo, { name: m.nomgeo, people: Number(m.pob_total) })

  return {
    states: stateNames,
    towns: list
      .map((t) => {
        const place = municipalities.get(t.key.slice(0, 5))
        const isSeat = t.key.endsWith('0001')
        let name = t.name
        // Official names are long: "Heroica Puebla de Zaragoza" is Puebla to everyone.
        if (isSeat && place && name !== place.name && name.includes(place.name)) name = place.name
        if (t.key === '090150001') name = 'Ciudad de México'
        // Mexico City's seats are boroughs of one city, which the first of them stands for.
        const people =
          !isSeat || (t.key.startsWith('09') && t.key !== '090150001')
            ? 0
            : t.key === '090150001'
              ? 9_209_944
              : (place?.people ?? 0)
        return [
          t.key,
          name,
          numberOf.get(t.node)!,
          round(t.lon),
          round(t.lat),
          people,
          place && place.name !== name ? place.name : '',
        ] as const
      })
      .sort((p, q) => q[5] - p[5]),
    capitals: CAPITALS,
  }
}

/** "Coahuila de Zaragoza" is Coahuila, but "Estado de México" needs its first half. */
function shortState(name: string): string {
  if (name === 'México') return 'Estado de México'
  return name.replace(/ de (Zaragoza|Ocampo|Ignacio de la Llave)$/, '')
}

/** Photos, credits and words, by site. The page loads them after the map. */
function tellStories() {
  const credits: Credits = JSON.parse(readFileSync(new URL('credits.json', CACHE), 'utf8'))
  return Object.fromEntries(
    sites.flatMap(({ key, story }) => {
      if (!story) return []
      const { photo, es, en, article } = story
      const credit = /\.(jpe?g|png)$/i.test(photo) ? credits[photo] : null
      // Commons files each photo under the start of its name's MD5.
      const file = photo.replaceAll(' ', '_')
      const folder = createHash('md5').update(file).digest('hex').slice(0, 2)
      const picture = credit ? [file, folder, credit.author, credit.license] : null
      return [[key, [picture, es ?? '', en ?? '', article ?? '']]]
    }),
  )
}
