/**
 * Step 1. Reads INEGI's 2.9 GB road network once and keeps what routing needs in flat arrays.
 * Everything after this step works from the result, which loads in about a second.
 */
import { DatabaseSync } from 'node:sqlite'
import { FERRY_SPEED } from './edits.ts'
import { readGeometry } from './gpkg.ts'
import { KINDS } from './kinds.ts'
import { saveColumns } from './columns.ts'

const db = new DatabaseSync(new URL('../data/raw/rnc2026.gpkg', import.meta.url).pathname, {
  readOnly: true,
})

const { n } = db.prepare('select max(fid) n from red_vial').get() as { n: number }
const { u } = db.prepare('select max(ID_UNION) u from union_p').get() as { u: number }
const { r } = db.prepare('select max(ID_RED) r from red_vial').get() as { r: number }
// Three lines cross the Gulf of California, and a crossing takes most of a night. INEGI does
// not say what a ticket costs, and it is far from free, so a map about money leaves them out.
const ferries = db
  .prepare(
    `select * from transbordador where NOMBRE not like 'Baja Ferri%' and NOMBRE <> 'Santa Rosalía'`,
  )
  .all() as Record<string, any>[]
const size = n + ferries.length

const from = new Uint32Array(size)
const to = new Uint32Array(size)
const meters = new Float32Array(size)
const speed = new Uint8Array(size)
const kind = new Uint8Array(size)
const oneWay = new Uint8Array(size)
const toll = new Uint8Array(size)
const paved = new Uint8Array(size)
const scale = new Uint8Array(size)
const id = new Uint32Array(size)
const rowOfId = new Int32Array(r + 1).fill(-1)
const shapeStart = new Uint32Array(size + 1)
let shape = new Int32Array(1 << 27)
let shapeLength = 0
let count = 0

function addShape(blob: Uint8Array) {
  const [line] = readGeometry(blob)
  if (shapeLength + line.length * 2 > shape.length) {
    const bigger = new Int32Array(shape.length * 2)
    bigger.set(shape)
    shape = bigger
  }
  // Millionths of a degree: about 10 cm.
  for (const [x, y] of line) {
    shape[shapeLength++] = Math.round(x * 1e6)
    shape[shapeLength++] = Math.round(y * 1e6)
  }
  shapeStart[count + 1] = shapeLength
}

const roads = db
  .prepare(
    `select geom, ID_RED, TIPO_VIAL, COND_PAV, PEAJE, CIRCULA, ESCALA_VIS, VELOCIDAD, UNION_INI,
            UNION_FIN, LONGITUD
     from red_vial
     where CIRCULA in ('Un sentido', 'Dos sentidos') and ESTATUS = 'Habilitado'
       and TIPO_VIAL not in ('Andador', 'Peatonal', 'Rampa de frenado')`,
  )
  .iterate() as Iterable<Record<string, any>>

for (const road of roads) {
  from[count] = road.UNION_INI
  to[count] = road.UNION_FIN
  meters[count] = road.LONGITUD
  speed[count] = Number(road.VELOCIDAD)
  const k = (KINDS as readonly string[]).indexOf(road.TIPO_VIAL)
  kind[count] = k < 0 ? KINDS.length - 1 : k
  oneWay[count] = road.CIRCULA === 'Un sentido' ? 1 : 0
  toll[count] = road.PEAJE === 'Si' ? 1 : 0
  // Streets have no surface recorded. Only roads known to be dirt or gravel count as unpaved.
  paved[count] = road.COND_PAV === 'Sin pavimento' ? 0 : 1
  scale[count] = road.ESCALA_VIS
  id[count] = road.ID_RED
  rowOfId[road.ID_RED] = count
  addShape(road.geom)
  count++
}
for (const ferry of ferries) {
  from[count] = ferry.UNION_INI
  to[count] = ferry.UNION_FIN
  meters[count] = ferry.LONGITUD
  speed[count] = FERRY_SPEED[ferry.ID_TRANS] ?? (Number(ferry.VELOCIDAD) || 10)
  kind[count] = KINDS.indexOf('Transbordador')
  paved[count] = 1
  scale[count] = ferry.ESCALA_VIS
  addShape(ferry.geom)
  count++
}

saveColumns('roads.bin', {
  from: from.slice(0, count),
  to: to.slice(0, count),
  meters: meters.slice(0, count),
  speed: speed.slice(0, count),
  kind: kind.slice(0, count),
  oneWay: oneWay.slice(0, count),
  toll: toll.slice(0, count),
  paved: paved.slice(0, count),
  scale: scale.slice(0, count),
  id: id.slice(0, count),
  rowOfId,
  shapeStart: shapeStart.slice(0, count + 1),
  shape: shape.slice(0, shapeLength),
})
console.log({ roads: count, vertices: shapeLength / 2, highestNode: u })
