import { FERRY, ONE_WAY, TICKET } from '../src/engine/network.ts'

/** A stretch of road without choices: one road at first, and many once they are joined. */
export interface Link {
  a: number
  b: number
  time: number
  meters: number
  unpaved: number
  flags: number
  plaza: number
  /** lon, lat pairs from a to b, ends included. */
  line: number[]
  /** First and last original road, for matching banned turns. */
  firstRoad: number
  lastRoad: number
}

export const reverse = (l: Link): Link => {
  const line: number[] = []
  for (let i = l.line.length - 2; i >= 0; i -= 2) line.push(l.line[i], l.line[i + 1])
  return { ...l, a: l.b, b: l.a, line, firstRoad: l.lastRoad, lastRoad: l.firstRoad }
}

/**
 * Joins roads end to end wherever a junction offers no choice, and leaves out the ones that nobody
 * would take. `places` are the junctions where trips start and end.
 */
export function contract(
  roads: Link[],
  places: Iterable<number>,
  bans: { node: number; from: number; to: number }[],
): Link[] {
  let links: (Link | null)[] = [...roads]
  const pinned = new Set(places)
  const banned = new Set(bans.flatMap((b) => [b.from, b.to]))
  const banNodes = new Set(bans.map((b) => b.node))
  for (const node of banNodes) pinned.add(node)
  // Where a turn is forbidden, drivers go on to the next corner and turn back. Joining that corner
  // into a longer link would send them all the way to its end.
  for (const l of roads) {
    if (l.flags & ONE_WAY) continue
    if (banNodes.has(l.a)) pinned.add(l.b)
    if (banNodes.has(l.b)) pinned.add(l.a)
  }

  do joinChains()
  while (dropDuplicates() > 0)
  return links as Link[]

  function joinChains() {
    const at = new Map<number, number[]>()
    links.forEach((l, i) => {
      for (const node of [l!.a, l!.b]) {
        const list = at.get(node)
        if (list) list.push(i)
        else at.set(node, [i])
      }
    })
    for (const [node, around] of at) {
      if (around.length !== 2 || around[0] === around[1] || pinned.has(node)) continue
      let one = links[around[0]]!
      let two = links[around[1]]!
      // A ticket must not outlive its toll road, and a link has room for one plaza.
      if ((one.flags & (TICKET | ONE_WAY | FERRY)) !== (two.flags & (TICKET | ONE_WAY | FERRY)))
        continue
      if (one.plaza && two.plaza) continue
      if (one.flags & ONE_WAY) {
        if (one.a === node) [one, two] = [two, one]
        if (one.b !== node || two.a !== node) continue
      } else {
        if (one.a === node) one = reverse(one)
        if (two.b === node) two = reverse(two)
      }
      if (one.a === two.b) continue
      const whole: Link = {
        a: one.a,
        b: two.b,
        time: one.time + two.time,
        meters: one.meters + two.meters,
        unpaved: one.unpaved + two.unpaved,
        // The joined link looks like most of its length.
        flags: one.meters >= two.meters ? one.flags : two.flags,
        plaza: one.plaza || two.plaza,
        line: one.line.concat(two.line.slice(2)),
        firstRoad: one.firstRoad,
        lastRoad: two.lastRoad,
      }
      links[around[0]] = whole
      links[around[1]] = null
      // Whoever pointed at the second link now points at the joined one.
      for (const end of [whole.a, whole.b]) {
        const list = at.get(end)!
        for (let i = 0; i < list.length; i++) if (list[i] === around[1]) list[i] = around[0]
      }
    }
    links = links.filter((l) => l !== null)
  }

  /**
   * Of several links between the same two junctions, drops the ones that are both slower and longer.
   * Not next to a forbidden turn: the slow lane may be the only one that is allowed to turn.
   */
  function dropDuplicates(): number {
    const between = new Map<string, number[]>()
    links.forEach((l, i) => {
      const key = l!.a < l!.b ? `${l!.a}-${l!.b}` : `${l!.b}-${l!.a}`
      const list = between.get(key)
      if (list) list.push(i)
      else between.set(key, [i])
    })
    let dropped = 0
    for (const list of between.values()) {
      if (list.length < 2) continue
      for (const i of list)
        for (const j of list) {
          const worse = links[i]
          const better = links[j]
          if (i === j || !worse || !better || worse.plaza || better.plaza) continue
          if ([worse, better].some((l) => banned.has(l.firstRoad) || banned.has(l.lastRoad)))
            continue
          if (worse.time < better.time || worse.meters < better.meters) continue
          if ((worse.flags & TICKET) !== (better.flags & TICKET)) continue
          const covers =
            !(better.flags & ONE_WAY) || (worse.flags & ONE_WAY && worse.a === better.a)
          if (!covers) continue
          links[i] = null
          dropped++
        }
    }
    links = links.filter((l) => l !== null)
    return dropped
  }
}
