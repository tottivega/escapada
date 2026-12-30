import { gzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { GET } from '../api/weather.ts'

const town = (i: number) => ({
  lat: '20',
  lon: '-103',
  ides: '14',
  idmun: String(i),
  dloc: '20261230T00',
  tmax: '25',
  tmin: '10',
  probprec: '0',
  raf: '10',
  desciel: 'Despejado',
})
const smnSends = (body: BodyInit, status = 200) =>
  vi.stubGlobal('fetch', async () => new Response(body, { status }))

afterEach(() => vi.unstubAllGlobals())

it('unpacks the forecast and lets the CDN keep it', async () => {
  smnSends(gzipSync(JSON.stringify(Array.from({ length: 1200 }, (_, i) => town(i)))))
  const response = await GET()
  expect(response.status).toBe(200)
  expect((await response.json()).towns).toHaveLength(1200)
  expect(response.headers.get('CDN-Cache-Control')).toContain('s-maxage=10800')
})

it.each([
  ['a block page that says 200', '<html>Request Rejected</html>', 200],
  ['an error', 'oops', 500],
  ['a nearly empty list', JSON.stringify([town(1)]), 200],
])('sends no towns on %s, and only for five minutes', async (_, body, status) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  smnSends(body, status)
  const response = await GET()
  expect(response.status).toBe(200)
  expect((await response.json()).towns).toEqual([])
  expect(response.headers.get('CDN-Cache-Control')).toBe('public, s-maxage=300')
})
