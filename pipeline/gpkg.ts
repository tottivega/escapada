/** Minimal GeoPackage reader: the file is SQLite, and geometries are WKB behind a small header. */
export type Point = [number, number]

/** Returns the parts of a point or line geometry. A point is one part with one position. */
export function readGeometry(blob: Uint8Array): Point[][] {
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength)
  if (blob[0] !== 0x47 || blob[1] !== 0x50) throw new Error('not a GeoPackage geometry')
  const envelope = [0, 32, 48, 48, 64][(blob[3] >> 1) & 7]
  let at = 8 + envelope

  const parts: Point[][] = []
  const readOne = () => {
    const little = view.getUint8(at) === 1
    const raw = view.getUint32(at + 1, little)
    at += 5
    // Z and M are flagged either as +1000/+2000 (ISO) or in the high bits (EWKB).
    const base = (raw & 0xffff) % 1000
    const iso = Math.floor((raw & 0xffff) / 1000)
    const dims =
      2 + (iso === 1 || iso === 2 ? 1 : iso === 3 ? 2 : 0) + (raw >>> 31) + ((raw >>> 30) & 1)
    const position = (): Point => {
      const p: Point = [view.getFloat64(at, little), view.getFloat64(at + 8, little)]
      at += dims * 8
      return p
    }
    if (base === 1) parts.push([position()])
    else if (base === 2) {
      const n = view.getUint32(at, little)
      at += 4
      const line: Point[] = []
      for (let i = 0; i < n; i++) line.push(position())
      parts.push(line)
    } else if (base >= 4 && base <= 6) {
      const n = view.getUint32(at, little)
      at += 4
      for (let i = 0; i < n; i++) readOne()
    } else throw new Error(`unsupported geometry type ${raw}`)
  }
  readOne()
  return parts
}
