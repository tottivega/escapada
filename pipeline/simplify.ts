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
import { straighten } from '../src/engine/straighten.ts'
import { KINDS } from './kinds.ts'
import { loadColumns } from './columns.ts'
import { contract, reverse, type Link } from './contract.ts'
import { driveTime, loadRoads } from './network.ts'
import { loadAttachments } from './routable.ts'
import { tidyAuthor, tidyBooth, usefulWords } from './sights.ts'
import { HERITAGE_CITIES, MAGIC_TOWNS } from './towns.ts'
import { CITIES, CITY_WORDS, DESCRIPTIONS, PHOTOS } from './edits.ts'
import { readPrices } from './prices.ts'
import { findTicketRoads } from './tickets.ts'

/** Puts well-known towns before the villages that share their name. */
const KNOWN_TOWN = 25_000

const OUT = new URL('../public/data/', import.meta.url)
/** Bends that move the line less than this are cut. In hundred-thousandths of a degree, so 60 m. */
const TOLERANCE = 60

const roads = loadRoads()
const { used } = loadColumns<{ used: Uint8Array<ArrayBuffer> }>('used.bin')
const extras = loadAttachments()
const RAMP = KINDS.indexOf('Enlace')

// ---------------------------------------------------------------------------------------------
// One link per road to begin with.

const plazaIndex = new Map(extras.plazas.map((p, i) => [p.id, i + 1]))
const plazaOn = new Map(extras.plazas.map((p) => [p.road, plazaIndex.get(p.id)!]))
const ticketRoads = findTicketRoads(roads, used, extras)

const all: Link[] = []
for (let i = 0; i < used.length; i++) {
  if (!used[i]) continue
  const line: number[] = []
  for (let p = roads.shapeStart[i]; p < roads.shapeStart[i + 1]; p++)
    line.push(Math.round(roads.shape[p] / 10))
  all.push({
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
const bans = extras.bans.filter((b) => used[b.from] && used[b.to])
const places = [...extras.towns, ...extras.sites].map((spot) => spot.node)
const links = contract(all, places, bans)
console.log(`${all.length} roads joined into ${links.length} links`)

// ---------------------------------------------------------------------------------------------
// Number nodes along a space-filling curve, so that neighbours get similar numbers and pack well.

const position = new Map<number, [number, number]>()
for (const l of links) {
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

const sorted = links
  .map((l) => (!(l.flags & ONE_WAY) && numberOf.get(l.a)! > numberOf.get(l.b)! ? reverse(l) : l))
  .sort(
    (p, q) => numberOf.get(p.a)! - numberOf.get(q.a)! || numberOf.get(p.b)! - numberOf.get(q.b)!,
  )

const shape: number[] = []
const shapeStart = new Uint32Array(sorted.length + 1)
sorted.forEach((l, i) => {
  for (const i of straighten(l.line, TOLERANCE)) shape.push(l.line[i * 2], l.line[i * 2 + 1])
  shapeStart[i + 1] = shape.length / 2
})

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

const tariffs = readPrices(extras.plazas, extras.tariffs).flatMap(({ plaza, entry, car }) => {
  const [exit, start] = [plazaIndex.get(plaza), plazaIndex.get(entry)]
  return exit && start ? [[exit, start, car]] : []
})

const save = (name: string, value: unknown) =>
  writeFileSync(new URL(name, OUT), JSON.stringify(value))
save('tolls.json', { plazas: extras.plazas.map((p) => tidyBooth(p.name, p.stretch)), tariffs })
const towns = spots(extras.towns)
const sites = spots(extras.sites)
/** INEGI does not mark state capitals. People look for Guadalajara, not for its larger suburb. */
const CAPITALS =
  '010010001 020020001 030030001 040020001 050300001 060020001 071010001 080190001 090150001 100050001 110150001 120290001 130480001 140390001 151060001 160530001 170070001 180170001 190390001 200670001 211140001 220140001 230040001 240280001 250060001 260300001 270040001 280410001 290330001 300870001 310500001 320560001'.split(
    ' ',
  )

const raw = (file: string) =>
  JSON.parse(readFileSync(new URL(`../data/raw/${file}`, import.meta.url), 'utf8'))
const stateNames: Record<string, string> = {}
for (const f of raw('states.json').features)
  stateNames[f.properties.cve_ent] = shortState(f.properties.nomgeo)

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
    // Only for the few places that the road does not reach.
    ...(s.boat || s.beyond >= 1000 ? [Math.max(1, Math.round(s.beyond / 1000))] : []),
    ...(s.boat ? [1] : []),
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
        // But Ciudad Victoria is never just Victoria, except around Monterrey, where it is.
        const isCity = name.startsWith('Ciudad ') && !t.key.startsWith('19')
        if (isSeat && place && !isCity && name !== place.name && name.includes(place.name))
          name = place.name
        if (t.key === '080370001') name = 'Ciudad Juárez'
        if (t.key === '090150001') name = 'Ciudad de México'
        // Mexico City's seats are boroughs of one city, which the first of them stands for.
        const people =
          // INEGI has no numbers for small towns, and some of them everybody knows.
          !isSeat && (t.key in CITIES || t.key in MAGIC_TOWNS)
            ? KNOWN_TOWN
            : !isSeat || (t.key.startsWith('09') && t.key !== '090150001')
              ? 0
              : t.key === '090150001'
                ? 9_209_944
                : place?.people || 0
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

/** Why a town is worth the trip. Wikidata only says that it is the seat of its municipality. */
function titleOf(key: string): [es: string, en: string] | null {
  if (key in DESCRIPTIONS) return DESCRIPTIONS[key]
  const town = key.startsWith('t') ? key.slice(1) : ''
  const state = stateNames[town.slice(0, 2)]
  if (town in HERITAGE_CITIES)
    return [`Ciudad Patrimonio de la Humanidad, en ${state}`, `World Heritage city in ${state}`]
  if (town in CITIES) {
    const [es, en] = CITY_WORDS[CITIES[town][1]]!
    return [`${es} ${state}`, `${en} ${state}`]
  }
  if (town in MAGIC_TOWNS) return [`Pueblo mágico, en ${state}`, `Magic town in ${state}`]
  return null
}

/** Photos, credits and words, by site. The page loads them after the map. */
function tellStories() {
  const credits: Credits = JSON.parse(readFileSync(new URL('credits.json', CACHE), 'utf8'))
  return Object.fromEntries(
    sites.flatMap(({ key, story }) => {
      const title = titleOf(key)
      if (!story) return title ? [[key, [null, ...title, '']]] : []
      const { article } = story
      const photo = key in PHOTOS ? PHOTOS[key] : story.photo
      const [es, en] = title ?? [usefulWords(story.es, 'es'), usefulWords(story.en, 'en')]
      const isPhoto = photo && /\.(jpe?g|png)$/i.test(photo) && !/^logo\b/i.test(photo)
      const credit = isPhoto ? credits[photo] : null
      // Commons files each photo under the start of its name's MD5.
      const file = (photo ?? '').replaceAll(' ', '_')
      const folder = createHash('md5').update(file).digest('hex').slice(0, 2)
      const picture = credit ? [file, folder, tidyAuthor(credit.author), credit.license] : null
      return [[key, [picture, es ?? '', en ?? '', article ?? '']]]
    }),
  )
}
