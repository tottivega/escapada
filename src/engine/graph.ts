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
  /**
   * 1 where a ticket taken at the entrance of a closed toll road is still good: toll roads and
   * their ramps. Anywhere else the driver has left and the ticket is forgotten.
   */
  arcTicket: Uint8Array
  /** Toll plaza standing on each arc, or 0. */
  arcPlaza: Uint16Array
}

export interface Tariff {
  plaza: number
  /** Plaza where the driver came in. Same as `plaza` for a flat price. */
  entry: number
  /** Pesos for a car. Negative when the plaza gives part of an earlier payment back. */
  car: number
}

/**
 * What each plaza charges. Mexico mixes three systems:
 *
 * - open: a flat price at the plaza.
 * - closed: a ticket at the entrance, and a price at the exit that depends on it.
 * - mixed: both, sometimes with a refund for drivers who paid the full road and left early.
 *
 * They all reduce to one rule: a plaza charges the price for the ticket the driver holds, or its
 * flat price if there is none.
 */
export class Tolls {
  private byTicket = new Map<number, number>()
  private flat = new Map<number, number>()
  private handsOut: Set<number>
  private collects: Set<number>
  /** The most any plaza gives back. */
  readonly largestRefund: number

  constructor(tariffs: Tariff[], exits: Iterable<number> = []) {
    this.handsOut = new Set()
    this.collects = new Set(exits)
    this.largestRefund = tariffs.reduce((most, t) => Math.max(most, -t.car), 0)
    for (const { plaza, entry, car } of tariffs) {
      if (plaza === entry) this.flat.set(plaza, car)
      else {
        this.byTicket.set(plaza * 65536 + entry, car)
        this.handsOut.add(entry)
      }
    }
  }

  price(plaza: number, ticket: number): number {
    if (ticket !== 0) {
      const price = this.byTicket.get(plaza * 65536 + ticket)
      if (price !== undefined) return price
    }
    return this.flat.get(plaza) ?? 0
  }

  /** The ticket a driver holds after passing a plaza. 0 is none. */
  ticketAfter(plaza: number, ticket: number): number {
    if (this.handsOut.has(plaza)) return plaza
    return this.collects.has(plaza) ? 0 : ticket
  }
}
