import { gunzipSync } from 'node:zlib'
import type { TownForecast } from '../src/data/forecast.ts'

const SMN = 'https://smn.conagua.gob.mx/tools/GUI/webservices/?method=1'

/**
 * Visitors never reach SMN directly. The CDN keeps each answer for three hours in each region, so
 * SMN sees a handful of requests a day no matter how many people use the map.
 */
export async function GET(): Promise<Response> {
  try {
    const response = await fetch(SMN, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw new Error(`SMN answered ${response.status}`)
    const body = Buffer.from(await response.arrayBuffer())
    // The service sends a gzip file, not a gzip-encoded response, so fetch leaves it packed.
    const json = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body
    const towns = compactForecast(JSON.parse(json.toString('utf8')))
    if (towns.length < 1000) throw new Error(`SMN sent only ${towns.length} towns`)
    return Response.json(
      { fetchedAt: new Date().toISOString(), towns },
      {
        headers: {
          'Cache-Control': 'public, max-age=600',
          'CDN-Cache-Control': 'public, s-maxage=10800, stale-while-revalidate=86400',
        },
      },
    )
  } catch (error) {
    console.error('weather', error)
    // CDNs do not keep error responses, and a broken service should not get a request per visitor.
    // So this is a normal answer with no towns, kept for five minutes. The page shows no weather.
    return Response.json(
      { fetchedAt: new Date().toISOString(), towns: [] },
      { headers: { 'CDN-Cache-Control': 'public, s-maxage=300' } },
    )
  }
}

type Row = Record<string, string>

/** SMN sends 9,852 rows of 19 columns, one per town and day. The map needs a fraction of that. */
export function compactForecast(rows: Row[]): TownForecast[] {
  const towns = new Map<string, TownForecast>()
  for (const r of rows) {
    const lat = Number(r.lat)
    const lon = Number(r.lon)
    const max = Number(r.tmax)
    const min = Number(r.tmin)
    // A town with missing numbers is left out instead of showing up as 0 degrees.
    if (![lat, lon, max, min].every(Number.isFinite) || !r.dloc || r.tmax === '') continue
    const key = `${r.ides}-${r.idmun}`
    let town = towns.get(key)
    if (!town) towns.set(key, (town = { lat, lon, days: [] }))
    town.days.push({
      date: `${r.dloc.slice(0, 4)}-${r.dloc.slice(4, 6)}-${r.dloc.slice(6, 8)}`,
      min: Math.round(min),
      max: Math.round(max),
      rain: Math.round(Number(r.probprec) || 0),
      gust: Math.round(Number(r.raf) || 0),
      sky: r.desciel,
    })
  }
  for (const t of towns.values()) t.days.sort((a, b) => a.date.localeCompare(b.date))
  return [...towns.values()]
}
