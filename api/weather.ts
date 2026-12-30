import { gunzipSync } from 'node:zlib'
import type { TownForecast } from '../src/data/forecast.ts'

const SMN = 'https://smn.conagua.gob.mx/tools/GUI/webservices/?method=1'

/** After a failure, leave SMN alone for this long. */
const REST_MS = 5 * 60_000
let failedAt = -Infinity

/**
 * Visitors never reach SMN directly. The CDN keeps each answer for three hours in each region, so
 * SMN sees a handful of requests a day no matter how many people use the map. When SMN is down, the
 * CDN goes on sending the last good answer for a day.
 */
export async function GET(): Promise<Response> {
  if (Date.now() - failedAt < REST_MS) return failure()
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
          'Cache-Control':
            'public, s-maxage=10800, stale-while-revalidate=86400, stale-if-error=86400',
        },
      },
    )
  } catch (error) {
    console.error('weather', error)
    failedAt = Date.now()
    return failure()
  }
}

const failure = () => Response.json({ error: 'SMN is not answering' }, { status: 502 })

type Row = Record<string, string | null>

/** Like Number, but nothing is not zero. */
const read = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '' ? NaN : Number(value)

/** SMN sends 9,852 rows of 19 columns, one per town and day. The map needs a fraction of that. */
export function compactForecast(rows: Row[]): TownForecast[] {
  const towns = new Map<string, TownForecast>()
  for (const r of rows) {
    const lat = read(r.lat)
    const lon = read(r.lon)
    const max = read(r.tmax)
    const min = read(r.tmin)
    // A day with missing numbers is left out instead of showing up as 0 degrees.
    if (![lat, lon, max, min].every(Number.isFinite) || !r.dloc) continue
    const key = `${r.ides}-${r.idmun}`
    let town = towns.get(key)
    if (!town) towns.set(key, (town = { lat, lon, days: [] }))
    town.days.push({
      date: `${r.dloc.slice(0, 4)}-${r.dloc.slice(4, 6)}-${r.dloc.slice(6, 8)}`,
      min: Math.round(min),
      max: Math.round(max),
      rain: Math.round(read(r.probprec) || 0),
      gust: Math.round(read(r.raf) || 0),
      sky: r.desciel ?? '',
    })
  }
  for (const t of towns.values()) t.days.sort((a, b) => a.date.localeCompare(b.date))
  return [...towns.values()]
}
