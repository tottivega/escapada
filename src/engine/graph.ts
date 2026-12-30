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
 * They all reduce to one rule: a plaza charges the price for the ticket the driver holds, or its flat
 * price. Where there is no flat price, whoever shows no valid ticket pays for the longest distance.
 */
export class Tolls {
  private byTicket = new Map<number, number>()
  private flat = new Map<number, number>()
  /** The highest price by ticket at each plaza. */
  private longest = new Map<number, number>()
  /** For each plaza that hands out tickets, the plazas that list a price for them. */
  private goodAt = new Map<number, Set<number>>()
  private replaces = new Map<number, boolean>()
  /** Small consecutive numbers for the plazas that hand out tickets, for use as an index. */
  readonly kindOf = new Uint16Array(65536)
  ticketKinds = 0
  /** The most any plaza gives back. */
  readonly largestRefund: number

  constructor(tariffs: Tariff[]) {
    this.largestRefund = tariffs.reduce((most, t) => Math.max(most, -t.car), 0)
    for (const { plaza, entry, car } of tariffs) {
      if (plaza === entry) {
        this.flat.set(plaza, car)
        continue
      }
      this.byTicket.set(plaza * 65536 + entry, car)
      this.longest.set(plaza, Math.max(car, this.longest.get(plaza) ?? 0))
      const good = this.goodAt.get(entry)
      if (good) good.add(plaza)
      else {
        this.goodAt.set(entry, new Set([plaza]))
        this.kindOf[entry] = this.ticketKinds++
      }
    }
  }

  price(plaza: number, ticket: number): number {
    if (ticket !== 0) {
      const price = this.byTicket.get(plaza * 65536 + ticket)
      if (price !== undefined) return price
    }
    return this.flat.get(plaza) ?? this.longest.get(plaza) ?? 0
  }

  /**
   * The ticket a driver holds after passing a plaza. 0 is none. Some roads have several entrances in a
   * row. If any exit takes both tickets, they belong to the same road, and where the trip began is
   * what counts. Whoever gets a refund hands the ticket in, or driving in circles would pay.
   */
  ticketAfter(plaza: number, ticket: number): number {
    if (this.price(plaza, ticket) < 0) return 0
    const offered = this.goodAt.get(plaza)
    if (!offered) return ticket
    if (ticket === 0) return plaza
    const pair = plaza * 65536 + ticket
    let replace = this.replaces.get(pair)
    if (replace === undefined) {
      const held = this.goodAt.get(ticket)!
      replace = ![...offered].some((exit) => held.has(exit))
      this.replaces.set(pair, replace)
    }
    return replace ? plaza : ticket
  }
}
