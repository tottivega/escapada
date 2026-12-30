/**
 * Knocks once a day on public data services and writes down who answered. One small request each,
 * one after another, and a single second try for those that fail.
 *
 *   node monitor/check.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { SERVICES, type Service } from './services.ts'
import type { History, Visit } from './history.ts'

const FILE = new URL('../public/data/status.json', import.meta.url)
const DAYS_KEPT = 180

async function visit(service: Service): Promise<Visit> {
  const started = performance.now()
  const took = () => Math.round(performance.now() - started)
  try {
    const response = await fetch(service.url, {
      signal: AbortSignal.timeout(30_000),
      headers: { 'User-Agent': 'escapada-status (+https://github.com/tottivega/escapada)' },
    })
    const start = await firstBytes(response)
    // Many services answer 200 with an error page, so what counts is getting the data.
    const state = !response.ok ? 'refused' : service.expect.test(start) ? 'up' : 'wrong'
    // Goes to the log, to tell a broken service from a check that expects the wrong thing.
    if (state !== 'up')
      console.log(service.id, response.status, JSON.stringify(start.slice(0, 160)))
    return { state, ms: took(), code: response.status }
  } catch (error) {
    const { message, cause } = error as Error
    console.log(service.id, message, cause ?? '')
    return { state: 'silent', ms: took() }
  }
}

/** Enough to recognize the answer. The rest is not downloaded. */
async function firstBytes(response: Response, enough = 32_768): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const pieces: Uint8Array[] = []
  let length = 0
  while (length < enough) {
    const { done, value } = await reader.read()
    if (done) break
    pieces.push(value)
    length += value.length
  }
  await reader.cancel().catch(() => {})
  // One character per byte, so binary files can be matched too.
  return Buffer.concat(pieces).toString('latin1')
}

const history: History = JSON.parse(readFileSync(FILE, 'utf8'))
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format()
const day: History['days'][string] = {}

for (const service of SERVICES) {
  day[service.id] = await visit(service)
  await sleep(1500)
}
const failing = SERVICES.filter((s) => day[s.id].state !== 'up')
if (failing.length) await sleep(60_000)
for (const service of failing) {
  const again = await visit(service)
  if (again.state === 'up') day[service.id] = again
  await sleep(1500)
}

history.days[today] = day
history.days = Object.fromEntries(
  Object.entries(history.days)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-DAYS_KEPT),
)
writeFileSync(FILE, JSON.stringify(history, null, 1) + '\n')
for (const s of SERVICES) console.log(day[s.id].state.padEnd(8), day[s.id].code ?? '', s.name)
