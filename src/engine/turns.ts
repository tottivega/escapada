/** Arcs by node. A heading is a road in one direction: `road * 2`, plus one when driven backwards. */
export interface Arcs {
  nodeCount: number
  /** The arcs leaving node `i` are `first[i]` up to `first[i + 1]`. */
  first: Uint32Array
  head: Uint32Array
  heading: Uint32Array
}

/**
 * Applies forbidden turns by splitting nodes. If turning from road A into road B is forbidden, A is
 * rerouted to a copy of the junction whose exits are the same minus B. Searches then respect the ban
 * without knowing that bans exist. `alias` maps each copy back to its junction, and every other node
 * to itself.
 */
export function splitTurns(
  { nodeCount, first, head, heading }: Arcs,
  bans: Iterable<[from: number, to: number]>,
  endOf: (heading: number) => number,
): Arcs & { alias: Uint32Array } {
  const banned = new Map<number, Set<number>>()
  for (const [from, to] of bans) {
    const exits = banned.get(from)
    if (exits) exits.add(to)
    else banned.set(from, new Set([to]))
  }
  const copyFor = new Map([...banned.keys()].map((from, i) => [from, nodeCount + i]))
  const total = nodeCount + banned.size
  const alias = Uint32Array.from({ length: total }, (_, i) => i)
  const heads = head.slice()
  for (let arc = 0; arc < heading.length; arc++) heads[arc] = copyFor.get(heading[arc]) ?? head[arc]

  const extraHead: number[] = []
  const extraHeading: number[] = []
  const starts = new Uint32Array(total + 1)
  starts.set(first)
  for (const [from, exits] of banned) {
    const node = endOf(from)
    const copy = copyFor.get(from)!
    alias[copy] = node
    for (let arc = first[node]; arc < first[node + 1]; arc++) {
      if (exits.has(heading[arc])) continue
      extraHead.push(heads[arc])
      extraHeading.push(heading[arc])
    }
    starts[copy + 1] = heading.length + extraHeading.length
  }
  return {
    nodeCount: total,
    first: starts,
    head: concat(heads, extraHead),
    heading: concat(heading, extraHeading),
    alias,
  }
}

function concat(a: Uint32Array, b: number[]) {
  const both = new Uint32Array(a.length + b.length)
  both.set(a)
  both.set(b, a.length)
  return both
}
