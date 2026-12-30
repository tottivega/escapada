/**
 * Downloads the public data the build needs into data/raw.
 *
 * These are free public services, so the script is a polite guest: one request at a time, a pause
 * between requests, nothing is ever downloaded twice, and it stops at the first refusal instead of
 * insisting. Delete a file to refresh it.
 */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { WIKIDATA } from './wikidata.ts'

const RAW = new URL('../data/raw/', import.meta.url)
const PAUSE_MS = 2000
const AGENT = 'road-map-builder/1.0'

const INEGI = 'https://gaia.inegi.org.mx/wscatgeo/v2'
const SIC = 'https://sic.cultura.gob.mx/opendata/d'
const states = Array.from({ length: 32 }, (_, i) => String(i + 1).padStart(2, '0'))

const files: [name: string, url: string][] = [
  [
    'rnc2026.zip',
    'https://www.inegi.org.mx/contenidos/productos/prod_serv/contenidos/espanol/bvinegi/productos/geografia/caminos/2026/794551207567_gpk.zip',
  ],
  ['states.json', `${INEGI}/geo/mgee/`],
  ...states.map((s): [string, string] => [`municipalities-${s}.json`, `${INEGI}/mgem/${s}`]),
  ...['museo', 'zona_arqueologica', 'patrimonio_humanidad'].map((t): [string, string] => [
    `sic-${t}.json`,
    `${SIC}/0_${t}_directorio.json`,
  ]),
  ...WIKIDATA,
]

mkdirSync(RAW, { recursive: true })
for (const [name, url] of files) {
  const target = new URL(name, RAW)
  if (existsSync(target)) continue
  const response = await fetch(url, { headers: { 'User-Agent': AGENT } })
  if (!response.ok || !response.body) {
    console.error(`${name}: ${url} answered ${response.status}. Stopping.`)
    process.exit(1)
  }
  // Written under another name first, so an interrupted download is not mistaken for a finished one.
  const partial = new URL(`${name}.partial`, RAW)
  await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(partial))
  renameSync(partial, target)
  console.log(name)
  await sleep(PAUSE_MS)
}

const roads = new URL('rnc2026.gpkg', RAW)
if (!existsSync(roads)) {
  console.log('Unpacking 2.9 GB of roads')
  const partial = new URL('rnc2026.gpkg.partial', RAW)
  const zip = fileURLToPath(new URL('rnc2026.zip', RAW))
  const unzip = spawn('unzip', ['-p', zip, '*.gpkg'], { stdio: ['ignore', 'pipe', 'inherit'] })
  const finished = once(unzip, 'exit')
  await pipeline(unzip.stdout, createWriteStream(partial))
  const [code] = await finished
  if (code !== 0) throw new Error(`unzip ended with code ${code}`)
  renameSync(partial, roads)
}
