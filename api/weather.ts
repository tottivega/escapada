import { gunzipSync } from 'node:zlib'
import { compactForecast } from '../src/data/forecast.ts'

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
