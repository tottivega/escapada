/** Decides which of the many routes to a place are worth offering, and which one to recommend. */
import type { Labels } from './search.ts'

/** Nobody pays more to arrive less than this much earlier. In minutes. */
export const HARDLY_LATER = 5

/** Pesos, one way. Nobody takes a slower road to save less. */
const REAL_MONEY = 20

export interface Way {
  label: number
  minutes: number
  /** Pesos, one way. */
  cost: number
}

/**
 * For each junction, the cheapest route that arrives hardly later than the fastest affordable one.
 * `arrived` has the label of the fastest one, or -1, and labels are ordered by time.
 */
export function bestValue(
  labels: Labels,
  arrived: Int32Array,
  alias: Uint32Array,
  costOf: (label: number) => number,
  hardlyLater: number,
): Int32Array {
  const best = arrived.slice()
  for (let i = 0; i < labels.count; i++) {
    const node = alias[labels.node[i]]
    const fastest = arrived[node]
    if (fastest < 0 || i <= fastest) continue
    if (labels.time[i] > labels.time[fastest] + hardlyLater) continue
    if (costOf(i) < costOf(best[node])) best[node] = i
  }
  return best
}

/**
 * The search can keep dozens of routes that differ by a few pesos. People choose between a handful:
 * the fastest, the best within budget, the cheapest, and any in between that save real money. Takes
 * routes from fastest to cheapest.
 */
export function worthShowing(ways: Way[], budget: number): Way[] {
  if (!ways.length) return []
  /** The cheapest one that is hardly slower than `from`, looking no further than `end`. */
  const valueFrom = (from: number, end: number) => {
    let i = from
    while (i + 1 < end && ways[i + 1].minutes <= ways[from].minutes + HARDLY_LATER) i++
    return i
  }
  const affordable = ways.findIndex((w) => w.cost <= budget)
  const recommended = affordable < 0 ? -1 : valueFrom(affordable, ways.length)
  const cheapest = ways.length - 1
  const start =
    affordable === 0 ? recommended : valueFrom(0, affordable < 0 ? ways.length : affordable)

  const shown = [start]
  for (let i = start + 1; i < ways.length; i++) {
    const last = shown[shown.length - 1]
    const saves = ways[last].cost - ways[i].cost
    const waits = ways[i].minutes - ways[last].minutes
    if (i === recommended || (i === cheapest && saves >= REAL_MONEY)) {
      if (waits < HARDLY_LATER && last !== recommended) shown.pop()
      shown.push(i)
    } else if (waits >= HARDLY_LATER && saves >= Math.max(40, ways[last].cost * 0.15)) {
      // Affordable ones that come before the recommended one are hardly faster, and cost more.
      if (i < affordable || i > recommended) shown.push(i)
    }
  }
  return shown.map((i) => ways[i])
}
