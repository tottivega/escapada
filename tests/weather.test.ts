import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { compactForecast } from '../api/weather.ts'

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

let GET: () => Promise<Response>
beforeEach(async () => {
  // It remembers the last failure, so every test starts with a new copy.
  vi.resetModules()
  ;({ GET } = await import('../api/weather.ts'))
})
afterEach(() => vi.unstubAllGlobals())

it('unpacks the forecast and lets the CDN keep it, longer when SMN is down', async () => {
  smnSends(gzipSync(JSON.stringify(Array.from({ length: 1200 }, (_, i) => town(i)))))
  const response = await GET()
  expect(response.status).toBe(200)
  expect((await response.json()).towns).toHaveLength(1200)
  expect(response.headers.get('Cache-Control')).toContain('s-maxage=10800')
  expect(response.headers.get('Cache-Control')).toContain('stale-if-error=86400')
})

it.each([
  ['a block page that says 200', '<html>Request Rejected</html>', 200],
  ['an error', 'oops', 500],
  ['a nearly empty list', JSON.stringify([town(1)]), 200],
])('fails on %s, so that the CDN keeps the last good answer', async (_, body, status) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  smnSends(body, status)
  expect((await GET()).status).toBe(502)
  // And it does not ask again right away.
  const again = vi.fn()
  vi.stubGlobal('fetch', again)
  expect((await GET()).status).toBe(502)
  expect(again).not.toHaveBeenCalled()
})

it('leaves out a day with missing numbers instead of calling it 0 degrees', () => {
  const [one] = compactForecast([
    { ...town(1), tmin: '' },
    { ...town(1), dloc: '20261231T00', tmax: null },
    { ...town(1), dloc: '20270101T00' },
  ])
  expect(one.days.map((d) => d.date)).toEqual(['2027-01-01'])
})
