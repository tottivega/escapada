/**
 * Step 2. Ties everything that is not a road to the road network: toll plazas, banned turns, towns
 * and places worth a visit.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { CACHE } from './columns.ts'
import { readGeometry } from './gpkg.ts'
import { loadRoads } from './network.ts'
import { categorize, sameName, samePlace, tidyName } from './sights.ts'
import { findStories, type Story } from './stories.ts'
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
}
export interface Attachments {
  plazas: Plaza[]
  tariffs: Tariff[]
  bans: { node: number; from: number; to: number }[]
  towns: Town[]
  sites: Site[]
}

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

  /** The end of the road closest to a point. Towns and sites come linked to a road by INEGI. */
  const nodeFor = (road: number, lon: number, lat: number) => {
    const s = roads.shapeStart[road]
    const e = roads.shapeStart[road + 1] - 2
    const d = (i: number) =>
      Math.hypot(roads.shape[i] - lon * 1e6, (roads.shape[i + 1] - lat * 1e6) * 1.06)
    return d(s) <= d(e) ? roads.from[road] : roads.to[road]
  }
  const locate = (rows: Record<string, any>[]) => {
    const spots = new Map<number, Record<string, any> & Spot>()
    for (const row of rows) {
      const road = roads.rowOfId[row.road]
      if (road < 0 || spots.has(row.id)) continue
      const [[[lon, lat]]] = readGeometry(row.geom)
      spots.set(row.id, { ...row, geom: undefined, lon, lat, node: nodeFor(road, lon, lat) } as any)
    }
    return [...spots.values()]
  }

  const towns = locate(
    all(`select l.ID_LOC id, l.NOMBRE name, l.CVEGEO key, l.geom, t.ID_RED road
         from localidad l join tred_localidad t using (ID_LOC)
         where l.TIPO = 'Urbana' or l.CVEGEO like '%0001'`),
  ) as unknown as Town[]

  const sights: Site[] = locate(
    all(`select s.ID_PI id, s.NOMBRE name, s.CLASE class, s.SUBCLASE sub, s.geom, t.ID_RED road
         from sitio_de_interes s join tred_sitio_de_interes t using (ID_PI)`),
  ).flatMap((s: any) => {
    const category = categorize(s.class, s.sub, s.name)
    if (!category) return []
    return [{ ...pick(s), name: tidyName(s.name), category, key: `i${s.id}` }]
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
      if (!lat || !lon) return []
      const road = nearestRoad(lon, lat)
      if (road < 0) return []
      return [
        {
          id: row[`${table}_id`],
          name: tidyName(row[`${table}_nombre`]),
          node: nodeFor(road, lon, lat),
          lon,
          lat,
          category,
          key: `${table[0]}${row[`${table}_id`]}`,
        },
      ]
    })
  }
  const official = [...ministry('zona_arqueologica', 'ruins'), ...ministry('museo', 'museum')]
  const near = (a: Site, b: Site, km: number) =>
    Math.hypot((a.lon - b.lon) * 105, (a.lat - b.lat) * 111) < km
  const sites = [
    ...official,
    ...sights.filter(
      (s) =>
        !official.some(
          (o) =>
            o.category === s.category &&
            near(o, s, s.category === 'ruins' ? 4 : 0.5) &&
            sameName(o.name, s.name),
        ),
    ),
  ]
  // INEGI repeats some places, once per entrance.
  const unique = sites.filter(
    (s, i) =>
      !sites.some(
        (o, j) => j < i && o.category === s.category && near(o, s, 2) && o.name === s.name,
      ),
  )
  const { stories, missing } = findStories(unique)
  unique.forEach((site, i) => (site.story = stories[i]))
  for (const place of missing) {
    // The middle of a canyon, a lake or an island is far from any road.
    const wide = ['nature', 'water', 'beach'].includes(place.category)
    const road = nearestRoad(place.lon, place.lat, wide ? 0.06 : 0.02)
    if (road < 0) continue
    unique.push({
      ...place,
      id: 0,
      key: place.id.toLowerCase(),
      node: nodeFor(road, place.lon, place.lat),
    })
  }
  // An island with no beach within 120 km is in a lake.
  const beaches = unique.filter((s) => s.category === 'beach' && /^playa /i.test(s.name))
  for (const site of unique)
    if (site.category === 'beach' && !beaches.some((b) => near(b, site, 120)))
      site.category = 'water'
  console.log(`${stories.filter(Boolean).length} stories, ${missing.length} famous places missing`)

  // The same volcano comes from INEGI, from its national park and from Wikidata, kilometers apart,
  // because nobody agrees on where a volcano is. The famous entry stays.
  const fame = (s: Site) => s.story?.fame ?? 0
  const wide = (s: Site) => ['nature', 'water', 'ruins'].includes(s.category)
  const places = unique.filter(
    (s) =>
      !unique.some(
        (o) =>
          fame(o) > fame(s) &&
          o.category === s.category &&
          near(o, s, wide(s) ? 15 : 1) &&
          samePlace(o.name, s.name),
      ),
  )
  console.log(`${unique.length - places.length} places were there twice`)

  const tally: Record<string, number> = {}
  for (const s of places) tally[s.category] = (tally[s.category] ?? 0) + 1
  console.log(tally)

  function pick({ id, name, node, lon, lat }: Spot): Spot {
    return { id, name, node, lon, lat }
  }

  function nearestRoad(lon: number, lat: number, farthest = 0.02): number {
    for (const reach of [0.001, 0.005, farthest]) {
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

  const result: Attachments = { plazas, tariffs, bans, towns, sites: places }
  writeFileSync(new URL('attachments.json', CACHE), JSON.stringify(result))
  console.log({
    tariffs: tariffs.length,
    bans: bans.length,
    towns: towns.length,
    sites: places.length,
  })
}
