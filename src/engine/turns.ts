/** Arcs by node. `way` is `road * 2`, plus one when driven backwards. */
export interface Ways {
  nodeCount: number
  /** The arcs leaving node `i` are `first[i]` up to `first[i + 1]`. */
  first: Uint32Array
  head: Uint32Array
  way: Uint32Array
}

/**
 * Applies forbidden turns by splitting nodes. If turning from road A into road B is forbidden, A is
 * rerouted to a copy of the junction whose exits are the same minus B. Searches then respect the ban
 * without knowing that bans exist. `alias` maps each copy back to its junction, and every other node
 * to itself.
 */
export function splitTurns(
  { nodeCount, first, head, way }: Ways,
  bans: Iterable<[from: number, to: number]>,
  endOf: (way: number) => number,
): Ways & { alias: Uint32Array } {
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
  for (let arc = 0; arc < way.length; arc++) heads[arc] = copyFor.get(way[arc]) ?? head[arc]

  const extraHead: number[] = []
  const extraWay: number[] = []
  const starts = new Uint32Array(total + 1)
  starts.set(first)
  for (const [from, exits] of banned) {
    const node = endOf(from)
    const copy = copyFor.get(from)!
    alias[copy] = node
    for (let arc = first[node]; arc < first[node + 1]; arc++) {
      if (exits.has(way[arc])) continue
      extraHead.push(heads[arc])
      extraWay.push(way[arc])
    }
    starts[copy + 1] = way.length + extraWay.length
  }
  return {
    nodeCount: total,
    first: starts,
    head: concat(heads, extraHead),
    way: concat(way, extraWay),
    alias,
  }
}

function concat(a: Uint32Array, b: number[]) {
  const both = new Uint32Array(a.length + b.length)
  both.set(a)
  both.set(b, a.length)
  return both
}
