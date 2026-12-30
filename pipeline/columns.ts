/** Named typed arrays saved side by side in one file, so each pipeline step loads in a moment. */
import { closeSync, openSync, readSync, writeSync, mkdirSync } from 'node:fs'

export const CACHE = new URL('../data/cache/', import.meta.url)

const TYPES = {
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
} as const
export type Column = InstanceType<(typeof TYPES)[keyof typeof TYPES]>

const CHUNK = 1 << 30

export function saveColumns(name: string, columns: Record<string, Column>) {
  mkdirSync(CACHE, { recursive: true })
  const header = Buffer.from(
    JSON.stringify(
      Object.entries(columns).map(([key, c]) => [key, c.constructor.name, c.length]),
    ).padEnd(4096),
  )
  const file = openSync(new URL(name, CACHE), 'w')
  writeSync(file, header)
  for (const c of Object.values(columns)) {
    const bytes = new Uint8Array(c.buffer, c.byteOffset, c.byteLength)
    for (let at = 0; at < bytes.length;)
      at += writeSync(file, bytes, at, Math.min(CHUNK, bytes.length - at))
  }
  closeSync(file)
}

export function loadColumns<T extends Record<string, Column>>(name: string): T {
  const file = openSync(new URL(name, CACHE), 'r')
  const header = Buffer.alloc(4096)
  readSync(file, header)
  const result: Record<string, Column> = {}
  for (const [key, type, length] of JSON.parse(header.toString()) as [
    string,
    keyof typeof TYPES,
    number,
  ][]) {
    const column = new TYPES[type](length)
    const bytes = new Uint8Array(column.buffer)
    for (let at = 0; at < bytes.length;)
      at += readSync(file, bytes, at, Math.min(CHUNK, bytes.length - at), null)
    result[key] = column
  }
  closeSync(file)
  return result as T
}
