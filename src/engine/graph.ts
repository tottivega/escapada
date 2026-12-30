/**
 * The road graph, stored as flat typed arrays (compressed sparse rows): the arcs leaving node `n`
 * are `firstArc[n] .. firstArc[n + 1]`. There are no objects per road, so the whole country fits in
 * a few megabytes and can be handed to a worker without copying.
 */
export interface Graph {
  nodeCount: number
  firstArc: Uint32Array
  arcHead: Uint32Array
  /** Driving time in tenths of a second. Always at least 1, which the search relies on. */
  arcTime: Uint32Array
  arcMeters: Uint32Array
  /** 1 when the arc is part of a toll road. */
  arcToll: Uint8Array
  /** Toll plaza standing on each node, or 0. */
  nodePlaza: Uint16Array
}

/** What happens to a driver who passes a plaza. */
export interface TollStep {
  /** Pesos charged here. */
  price: number
  /** Plaza where the driver is now considered to have entered a closed toll road, or 0. */
  entry: number
}

export interface TollTable {
  pass(plaza: number, entry: number): TollStep
}

export const NO_TOLLS: TollTable = { pass: (_plaza, entry) => ({ price: 0, entry }) }
