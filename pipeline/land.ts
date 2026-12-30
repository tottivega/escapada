/** Tells islands from the mainland, with INEGI's state outlines in full detail. */
import { readFileSync } from 'node:fs'

type Ring = [lon: number, lat: number][]
interface Piece {
  ring: Ring
  box: [west: number, south: number, east: number, north: number]
}

const MAINLAND = 0
const SEA = -1

function loadPieces(): { mainland: Piece[]; islands: Piece[] } {
  const { features } = JSON.parse(
    readFileSync(new URL('../data/raw/states.json', import.meta.url), 'utf8'),
  ) as { features: { geometry: { coordinates: Ring[][] } }[] }
  const mainland: Piece[] = []
  const islands: Piece[] = []
  for (const { geometry } of features) {
    const pieces = geometry.coordinates
      .map(([ring]) => ({ ring, box: boxOf(ring) }))
      .sort((a, b) => sizeOf(b) - sizeOf(a))
    // The biggest piece of every state is on the mainland.
    mainland.push(pieces[0])
    islands.push(...pieces.slice(1))
  }
  return { mainland, islands }
}

function boxOf(ring: Ring): Piece['box'] {
  const box: Piece['box'] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of ring) {
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x)
    box[3] = Math.max(box[3], y)
  }
  return box
}
const sizeOf = ({ box }: Piece) => (box[2] - box[0]) * (box[3] - box[1])

function contains({ ring, box }: Piece, lon: number, lat: number): boolean {
  if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) return false
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[j]
    if (ay > lat !== by > lat && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

export function loadLand() {
  const { mainland, islands } = loadPieces()
  /** 0 on the mainland, -1 in the sea, and a number of its own for each island. */
  const landAt = (lon: number, lat: number) => {
    const island = islands.findIndex((piece) => contains(piece, lon, lat))
    if (island >= 0) return island + 1
    return mainland.some((piece) => contains(piece, lon, lat)) ? MAINLAND : SEA
  }

  /** Whether the last stretch, from the end of the road to a place, is over water. */
  function needsBoat(
    name: string,
    place: { lon: number; lat: number },
    road: { lon: number; lat: number },
  ): boolean {
    const there = landAt(place.lon, place.lat)
    const here = landAt(road.lon, road.lat)
    if (there > 0 || here > 0) return there !== here && (there !== SEA || isIsland(name))
    // The outlines do not have the islands of lakes, but their names give them away.
    return isIsland(name)
  }
  /** Not in the sea, so it is in a lake or a river. */
  const isInland = (lon: number, lat: number) => landAt(lon, lat) === MAINLAND
  /** Within half a kilometer of the sea. Beyond the outlines there are also other countries. */
  const isCoast = (lon: number, lat: number) => {
    const abroad =
      (lon > -113.2 && lon < -106 && lat > 31.2) ||
      (lon >= -106 && lon < -97.3 && lat > 25.7) ||
      (lon <= -113.2 && lat > 32.4 && lon > -117) ||
      (lon > -92.3 && lon < -88.5 && lat < 17.9)
    if (abroad) return false
    for (let i = 0; i < 16; i++) {
      const [x, y] = [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]
      if (landAt(lon + x * 0.005, lat + y * 0.005) === SEA) return true
    }
    return false
  }
  return { needsBoat, isInland, isCoast }
}

export const isIsland = (name: string) => /^(islas?|archipi[eé]lago|cayos?|arrecifes?) /i.test(name)
