interface Point {
  lon: number
  lat: number
}

/** In a straight line. Good for short distances, because it takes the Earth to be flat in between. */
export const kmBetween = (a: Point, b: Point) =>
  111.2 * Math.hypot((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.lat)
