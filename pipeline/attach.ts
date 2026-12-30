/**
 * Step 2. Ties everything that is not a road to the road network: toll plazas, banned turns, towns
 * and places worth a visit.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { CACHE } from './columns.ts'
import { readGeometry } from './gpkg.ts'
import { loadRoads } from './network.ts'
import { kmBetween } from '../src/data/geo.ts'
import { findBackDoors } from './backdoors.ts'
import * as edits from './edits.ts'
import { categorize, isBuilding, isOpen, sameName, samePlace, tidyName } from './sights.ts'
import { findStories, type Story } from './stories.ts'
import { isIsland, loadLand } from './land.ts'
import { HERITAGE_CITIES, MAGIC_TOWNS } from './towns.ts'
import type { Category } from '../src/data/places.ts'

export interface Plaza {
  id: number
  name: string
  /** Name of the toll road, or N/D. */
  stretch: string
  /** Row of the road the plaza stands on. */
  road: number
  type: 'open' | 'entry' | 'exit'
  lon: number
  lat: number
}
export interface Tariff {
  plaza: number
  entry: number
  car: number
}
export interface Spot {
  id: number
  name: string
  node: number
  lon: number
  lat: number
}
export interface Town extends Spot {
  /** INEGI key: 2 digits of state, 3 of municipality, 4 of locality. */
  key: string
}
export interface Site extends Spot {
  category: Category
  /** Unique across catalogs: a letter for the catalog, then its id there. */
  key: string
  story?: Story
  /** Meters from the closest road to the place, in a straight line. */
  beyond: number
  /** That last stretch is over water. */
  boat: boolean
}
export interface Attachments {
  plazas: Plaza[]
  tariffs: Tariff[]
  bans: { node: number; from: number; to: number }[]
  towns: Town[]
  sites: Site[]
}

/** What is on the coast but is not a beach. */
const FRESH =
  /laguna|lago|cenote|presa|cascada|manantial|ojo de|alberca|acu[aá]tico|estero|\br[ií]o\b|parque|club|hotel/i

if (import.meta.main) {
  const db = new DatabaseSync(new URL('../data/raw/rnc2026.gpkg', import.meta.url).pathname, {
    readOnly: true,
  })
  const all = (sql: string, ...args: any[]) => db.prepare(sql).all(...args) as Record<string, any>[]
  const roads = loadRoads()
  const metersPerDegree = 111_320

  const nearby = db.prepare(
    `select v.ID_RED id from rtree_red_vial_geom r join red_vial v on v.fid = r.id
     where r.minx <= ? and r.maxx >= ? and r.miny <= ? and r.maxy >= ?`,
  )
  let farthest = 0
  const plazas: Plaza[] = all('select * from plaza_cobro').flatMap((p) => {
    const [[[lon, lat]]] = readGeometry(p.geom)
    const reach = 0.0005
    let best = { road: -1, distance: Infinity }
    for (const { id } of nearby.all(lon + reach, lon - reach, lat + reach, lat - reach) as {
      id: number
    }[]) {
      const road = roads.rowOfId[id]
      if (road < 0) continue
      const distance = metersTo(road, lon, lat)
      if (distance < best.distance) best = { road, distance }
    }
    // One plaza stands on a road that is not open yet.
    if (best.road < 0) return []
    farthest = Math.max(farthest, best.distance)
    return {
      id: p.ID_PLAZA,
      name: p.NOMBRE,
      stretch: p.SECCION,
      road: best.road,
      type: p.FUNCIONAL === 'Entrada' ? 'entry' : p.FUNCIONAL === 'Salida' ? 'exit' : 'open',
      lon,
      lat,
    }
  })
  console.log(`plazas: ${plazas.length}, farthest from its road: ${farthest.toFixed(1)} m`)

  /** From a point to the closest point of a road. */
  function metersTo(road: number, lon: number, lat: number) {
    const { shape, shapeStart } = roads
    const squash = Math.cos((lat * Math.PI) / 180)
    let best = Infinity
    for (let i = shapeStart[road]; i + 2 < shapeStart[road + 1]; i += 2) {
      const ax = (shape[i] / 1e6 - lon) * squash * metersPerDegree
      const ay = (shape[i + 1] / 1e6 - lat) * metersPerDegree
      const dx = (shape[i + 2] / 1e6 - lon) * squash * metersPerDegree - ax
      const dy = (shape[i + 3] / 1e6 - lat) * metersPerDegree - ay
      const length = Math.hypot(dx, dy)
      const t = length ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length ** 2)) : 0
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    }
    return best
  }

  const tariffs: Tariff[] = all('select ID_PLAZA p, ID_PLAZA_E e, T_AUTO car from tarifas').map(
    (t) => ({ plaza: t.p, entry: t.e, car: t.car }),
  )

  // Bans that span three or more roads (9%) are skipped. Nearly all of them forbid a U-turn through
  // the gap in a median, which no fastest route wants anyway.
  const bans = all(
    `select ID_UNION node, ID_RED1 a, ID_RED2 b from maniobra_prohibida where ID_RED3 = 'N/A'`,
  )
    .map((b) => ({
      node: b.node,
      from: roads.rowOfId[Number(b.a)] ?? -1,
      to: roads.rowOfId[Number(b.b)] ?? -1,
    }))
    .filter((b) => b.from >= 0 && b.to >= 0)

  const { needsBoat, isInland, isCoast } = loadLand()
  /** Where the drive to a place ends, and what is left after that. */
  const arrive = (name: string, road: number, lon: number, lat: number) => {
    const { shape, shapeStart } = roads
    const at = (i: number) => ({ lon: shape[i] / 1e6, lat: shape[i + 1] / 1e6 })
    const start = at(shapeStart[road])
    const end = at(shapeStart[road + 1] - 2)
    const away = (p: typeof start) => Math.hypot(p.lon - lon, (p.lat - lat) * 1.06)
    const startIsCloser = away(start) <= away(end)
    const node = startIsCloser ? roads.from[road] : roads.to[road]
    const beyond = Math.round(metersTo(road, lon, lat))
    const boat = beyond > 300 && needsBoat(name, { lon, lat }, startIsCloser ? start : end)
    // The middle of an island with roads of its own is not a place to get to.
    return { node, beyond: isIsland(name) && !boat ? 0 : beyond, boat }
  }
  /** How far from a road a place may be, in degrees. The middle of a park or an island is far. */
  const reach = ({ name, category }: { name: string; category?: Category }) =>
    isIsland(name) || name === 'Yaxchilán'
      ? 0.2
      : ['nature', 'water', 'beach'].includes(category!)
        ? 0.1
        : 0.02
  const locate = (rows: any[]) => {
    const spots = new Map<number, Record<string, any> & Spot>()
    for (const row of rows) {
      if (spots.has(row.id)) continue
      const [[[lon, lat]]] = readGeometry(row.geom)
      // Some come linked to a street without cars, and a few to one on the other side of the state.
      const linked = roads.rowOfId[row.road]
      const road =
        linked >= 0 && metersTo(linked, lon, lat) < 500 ? linked : nearestRoad(lon, lat, reach(row))
      if (road < 0) {
        console.log(`no road near ${row.name}`)
        continue
      }
      const spot = { ...row, geom: undefined, lon, lat, ...arrive(row.name, road, lon, lat) }
      spots.set(row.id, spot as any)
    }
    return [...spots.values()]
  }

  const towns = locate(
    all(`select l.ID_LOC id, l.NOMBRE name, l.CVEGEO key, l.geom, t.ID_RED road
         from localidad l join tred_localidad t using (ID_LOC)
         where l.TIPO = 'Urbana' or l.CVEGEO like '%0001'
           or l.CVEGEO in (${Object.keys(MAGIC_TOWNS).map((key) => `'${key}'`)})`),
  ) as unknown as Town[]

  const sights: Site[] = locate(
    all(`select s.ID_PI id, s.NOMBRE name, s.CLASE class, s.SUBCLASE sub, s.geom, t.ID_RED road
         from sitio_de_interes s join tred_sitio_de_interes t using (ID_PI)`).flatMap((s) => {
      const category = categorize(s.class, s.sub, s.name)
      const known = `i${s.id}` in edits.CATEGORIES
      if (!category || !isOpen(s.name)) return []
      if (category === 'nature' && isBuilding(s.name) && !known) return []
      return { ...s, name: tidyName(s.name), category }
    }),
  ).map((s: any) => ({
    ...pick(s),
    // Bathing places on the coast are beaches, whatever the list calls them.
    ...(s.sub === 'Balneario' && !FRESH.test(s.name) && isCoast(s.lon, s.lat)
      ? { name: s.name.replace(/^Balneario /, 'Playa '), category: 'beach' }
      : { name: s.name, category: s.category }),
    key: `i${s.id}`,
    beyond: s.beyond,
    boat: s.boat,
  }))

  for (const { key, ...place } of edits.MISSING) {
    const road = nearestRoad(place.lon, place.lat)
    sights.push({ ...place, id: 0, key, ...arrive(place.name, road, place.lon, place.lat) })
  }

  const localities = new Map(towns.map((t) => [t.key, t]))
  // The boat to Yaxchilán leaves from a town farther away than the closest road.
  const yaxchilan = sights.find((s) => s.name === 'Yaxchilán')
  const port = localities.get('070590431')!
  if (yaxchilan) Object.assign(yaxchilan, { node: port.node, beyond: 17_000, boat: true })

  const destinations = (list: Record<string, string>, category: Category): Site[] =>
    Object.entries(list).flatMap(([key, name]) => {
      const town = localities.get(key)
      if (!town) return []
      return [{ ...pick(town), name, category, key: `t${key}`, beyond: 0, boat: false }]
    })

  // The culture ministry knows many more museums and links to a page about each. Where both lists
  // have a place, its entry wins.
  const ministry = (table: string, category: Category): Site[] => {
    const rows = JSON.parse(
      readFileSync(new URL(`../data/raw/sic-${table}.json`, import.meta.url), 'utf8'),
    ) as Record<string, any>[]
    return rows.flatMap((row) => {
      const lat = row.gmaps_latitud
      const lon = row.gmaps_longitud
      if (!lat || !lon || !isOpen(row[`${table}_nombre`])) return []
      const road = nearestRoad(lon, lat)
      if (road < 0) return []
      return [
        {
          id: row[`${table}_id`],
          name: tidyName(row[`${table}_nombre`]),
          lon,
          lat,
          category,
          key: `${table[0]}${row[`${table}_id`]}`,
          ...arrive(tidyName(row[`${table}_nombre`]), road, lon, lat),
        },
      ]
    })
  }
  const official = [...ministry('zona_arqueologica', 'ruins'), ...ministry('museo', 'museum')]
  const sites = [
    ...destinations(MAGIC_TOWNS, 'town'),
    ...destinations(HERITAGE_CITIES, 'history'),
    ...Object.entries(edits.CITIES).flatMap(([key, [name, category]]) =>
      destinations({ [key]: name }, category),
    ),
    ...official,
    ...sights.filter(
      (s) =>
        !official.some(
          (o) =>
            o.category === s.category &&
            kmBetween(o, s) < (s.category === 'ruins' ? 4 : 0.5) &&
            sameName(o.name, s.name),
        ),
    ),
  ]
    .filter((s) => !edits.NOT_PLACES.has(s.key))
    .map((s) => ({
      ...s,
      name: edits.NAMES[s.key] ?? s.name,
      category: edits.CATEGORIES[s.key] ?? s.category,
    }))
  // INEGI repeats some places, once per entrance.
  const unique = sites.filter(
    (s, i) =>
      !sites.some(
        (o, j) => j < i && o.category === s.category && kmBetween(o, s) < 2 && o.name === s.name,
      ),
  )
  const { stories, missing } = findStories(unique)
  unique.forEach((site, i) => (site.story = stories[i]))
  for (const found of missing) {
    // The ministry knows best where its ruins are.
    const ruin = unique.find(
      (s) =>
        s.key.startsWith('z') &&
        !s.story &&
        found.category === 'ruins' &&
        kmBetween(s, found) < 20 &&
        samePlace(s.name, found.name),
    )
    if (ruin) {
      ruin.story = found.story
      continue
    }
    const [lon, lat] = edits.ENTRANCES[found.id.toLowerCase()] ?? [found.lon, found.lat]
    const place = { ...found, lon, lat }
    const road = nearestRoad(lon, lat, reach(place))
    if (road < 0) continue
    unique.push({
      ...place,
      id: 0,
      key: place.id.toLowerCase(),
      ...arrive(place.name, road, place.lon, place.lat),
    })
  }
  for (const site of unique) {
    site.category = edits.CATEGORIES[site.key] ?? site.category
    const crossing = edits.BY_BOAT[site.key]
    if (crossing) Object.assign(site, { boat: true, beyond: crossing * 1000 })
    if (site.category === 'beach' && /^isla/i.test(site.name) && isInland(site.lon, site.lat))
      site.category = 'water'
  }
  console.log(`${stories.filter(Boolean).length} stories, ${missing.length} famous places missing`)

  // The same volcano comes from INEGI, from its national park and from Wikidata, kilometers apart,
  // because nobody agrees on where a volcano is. The famous entry stays.
  const fame = (s: Site) => s.story?.fame ?? 0
  // Nobody runs boats to most islands far out in the Gulf of California.
  const isRemote = (s: Site) => s.boat && s.beyond > 10_000 && fame(s) < 13
  const wide = (s: Site) => ['nature', 'water', 'ruins'].includes(s.category)
  const known = (s: Site) => fame(s) + (s.story || s.key in edits.DESCRIPTIONS ? 0.5 : 0)
  const places = unique.filter(
    (s, i) =>
      !isRemote(s) &&
      !unique.some(
        (o, j) =>
          o.category === s.category &&
          // Two unknown places with one name may well be two places, unless they are neighbors.
          (known(o) > known(s)
            ? kmBetween(o, s) < (/^Reserva/.test(s.name) ? 60 : wide(s) ? 20 : 1)
            : known(o) === known(s) && j < i && kmBetween(o, s) < 4) &&
          samePlace(o.name, s.name),
      ),
  )
  console.log(`${unique.length - places.length} places were there twice or out of reach`)

  const tally: Record<string, number> = {}
  for (const s of places) tally[s.category] = (tally[s.category] ?? 0) + 1
  console.log(tally)

  function pick({ id, name, node, lon, lat }: Spot): Spot {
    return { id, name, node, lon, lat }
  }

  function nearestRoad(lon: number, lat: number, farthest = 0.02): number {
    for (const reach of [0.001, 0.005, 0.02, 0.05, farthest]) {
      if (reach > farthest) break
      let best = Infinity
      let found = -1
      for (const { id } of nearby.all(lon + reach, lon - reach, lat + reach, lat - reach) as {
        id: number
      }[]) {
        const road = roads.rowOfId[id]
        if (road < 0) continue
        const distance = metersTo(road, lon, lat)
        if (distance < best) {
          best = distance
          found = road
        }
      }
      if (found >= 0) return found
    }
    return -1
  }

  // No street opens onto the lanes of a toll road right after the booth.
  const doors = findBackDoors(roads, plazas)
  bans.push(...doors)
  console.log(`${doors.length} ways around a booth closed`)

  const keys = new Set(places.map((s) => s.key))
  const lost = [edits.DESCRIPTIONS, edits.NAMES, edits.CATEGORIES, edits.BY_BOAT, edits.PHOTOS]
    .flatMap(Object.keys)
    .filter((key) => !keys.has(key))
  if (lost.length) console.warn(`corrections for places that are not there: ${lost.join()}`)

  const result: Attachments = { plazas, tariffs, bans, towns, sites: places }
  writeFileSync(new URL('attachments.json', CACHE), JSON.stringify(result))
  console.log({
    tariffs: tariffs.length,
    bans: bans.length,
    towns: towns.length,
    sites: places.length,
  })
}
