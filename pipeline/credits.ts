/**
 * Step 4. Photographers on Wikimedia Commons ask for credit, so this finds out who took each photo
 * and under which license, 50 at a time. Photos without a free license are left out.
 *
 *   node pipeline/credits.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Attachments } from './attach.ts'
import { CACHE } from './columns.ts'

const FILE = new URL('credits.json', CACHE)
const FREE = /^(cc|public domain|pd|attribution|gfdl|fal|no restrictions|copyrighted free use)/i

export type Credits = Record<string, { author: string; license: string } | null>

const { sites }: Attachments = JSON.parse(readFileSync(new URL('attachments.json', CACHE), 'utf8'))
const credits: Credits = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}
const photos = [...new Set(sites.flatMap((s) => s.story?.photo ?? []))].filter(
  (p) => !(p in credits),
)

const plain = (html = '') =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Commons says how long to wait when it is busy, and this waits that long and a bit more. */
async function ask(query: Record<string, string>, tries = 6): Promise<Response> {
  const response = await fetch(
    `https://commons.wikimedia.org/w/api.php?${new URLSearchParams(query)}`,
    { headers: { 'User-Agent': 'road-map-builder/1.0' } },
  )
  if (response.ok) return response
  // What was found so far is saved, so the next run continues from here.
  if (response.status !== 429 || tries === 1) throw new Error(`Commons: ${response.status}`)
  await sleep(1000 * (Number(response.headers.get('retry-after')) || 60) + 3000)
  return ask(query, tries - 1)
}

for (let i = 0; i < photos.length; i += 50) {
  const batch = photos.slice(i, i + 50)
  const response = await ask({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'imageinfo',
    iiprop: 'extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName',
    titles: batch.map((p) => `File:${p}`).join('|'),
  })
  const { query } = await response.json()
  const renamed = new Map<string, string>()
  for (const { from, to } of query.normalized ?? []) renamed.set(to, from)
  for (const page of query.pages) {
    const about = page.imageinfo?.[0]?.extmetadata
    const license = plain(about?.LicenseShortName?.value)
    const title: string = renamed.get(page.title) ?? page.title
    credits[title.replace(/^File:/, '')] = FREE.test(license)
      ? { author: plain(about.Artist?.value).slice(0, 60) || 'Wikimedia Commons', license }
      : null
  }
  writeFileSync(FILE, JSON.stringify(credits))
  await sleep(8000)
}
const usable = Object.values(credits).filter(Boolean).length
console.log(`${usable} of ${Object.keys(credits).length} photos can be used`)
