/** Messages between the page and the worker that owns the road network. */

/** Drawable road pieces. Straight segments, major roads first. */
export interface RoadPieces {
  count: number
  /** How many, from the start, are worth drawing when the whole country is in view. */
  majorCount: number
  /** x0, y0, x1, y1 in web mercator, 0 to 1. */
  ends: Float32Array
  /** Drawing width class: 0 minor, 1 major, 2 toll road, 3 ferry. */
  rank: Uint8Array
  /** Pieces come in blocks that lie close together. Where each block starts, and one last end. */
  blockStart: Uint32Array
  /** West, north, east and south edges of each block, in web mercator. */
  boxes: Float32Array
}

/** The same roads twice: with every bend, and with only what shows when the country is in view. */
export interface Roads {
  near: RoadPieces
  far: RoadPieces
}

/** Minutes at both ends of each road piece. */
export interface RoadTimes {
  near: Float32Array
  far: Float32Array
}

/**
 * The recommended route to each sight: affordable, and the best value among the fastest ones. With two
 * origins, the numbers of whoever takes longer and of whoever pays more.
 */
export interface PlaceArrivals {
  /** Minutes to each sight, in the order of sites.json. Infinity when out of budget. */
  minutes: Float32Array
  /** Tolls and fuel for that route, there and back. */
  pesos: Float32Array
  /** 1 where no road goes, only a ferry. */
  ferry: Uint8Array
}

/** One way to get somewhere. None is both faster and cheaper than another. */
export interface RouteOption {
  /**
   * No other route arrives earlier. If the first one shown is not the fastest, the fastest costs more
   * and wins less than 5 minutes.
   */
  fastest: boolean
  /**
   * No other route costs less. If the last one shown is not the cheapest, the cheapest is slower and
   * saves less than 20 pesos each way.
   */
  cheapest: boolean
  minutes: number
  km: number
  /** Pesos in tolls, one way. */
  toll: number
  /** Pesos in fuel, one way. */
  fuel: number
  unpavedKm: number
  ferry: boolean
  plazas: { name: string; price: number }[]
  /** lon, lat pairs. */
  path: [number, number][]
}

export type Request =
  | { type: 'load'; base: string }
  | { type: 'sites'; nodes: Uint32Array }
  /** One origin, or two when people want to meet somewhere. */
  | { type: 'origins'; nodes: number[]; pesosPerKm: number; budget: number }
  | { type: 'budget'; budget: number }
  | { type: 'routes'; node: number; budget: number }

export type Response =
  | { type: 'loaded'; roads: Roads }
  | {
      type: 'arrivals'
      /** True when an origin changed, not just the budget or the car. */
      fresh: boolean
      times: RoadTimes
      places: PlaceArrivals
      /** How long the search took, in milliseconds. */
      took: number
      /** Routes compared. */
      labels: number
    }
  /** For each origin, every sensible way to get there. */
  | { type: 'routes'; node: number; options: RouteOption[][] }
  | { type: 'failed'; message: string }

export const MAX_HOURS = 8
/** Pesos, there and back. */
export const MAX_BUDGET = 5000
