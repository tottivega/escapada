import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map,
} from 'maplibre-gl'
import type { RoadPieces, Roads, RoadTimes } from '../engine/protocol.ts'
import { RAMP } from './ramp.ts'

/**
 * Draws the whole road network, coloured by how long it takes to get there.
 *
 * Each road piece is one instance of a small rectangle. Arrival times are uploaded when the origin
 * or the budget changes, but the time limit is only a number in the shader. That is why dragging
 * the hours slider relights the country at full frame rate.
 *
 * From far away it draws a copy without the small bends, and up close it skips what is out of view.
 */
const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ends;
layout(location = 1) in vec2 times;
layout(location = 2) in float rank;
uniform mat4 matrix;
uniform vec2 viewport;
uniform float zoom;
uniform float grow;
uniform float limit;
uniform float front;
uniform bool lights;
out float time;
out float side;
out float width;
flat out float kind;
void main() {
  // Nothing to draw here: all of it is out of reach, or none of it is.
  float reach = min(limit, front);
  if (lights ? min(times.x, times.y) > reach : max(times.x, times.y) <= reach) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec4 a = matrix * vec4(ends.xy, 0.0, 1.0);
  vec4 b = matrix * vec4(ends.zw, 0.0, 1.0);
  vec2 along = (b.xy / b.w - a.xy / a.w) * viewport;
  float size = length(along);
  along = size > 0.0 ? along / size : vec2(1.0, 0.0);
  float base = rank > 0.5 ? mix(0.9, 3.4, smoothstep(4.0, 11.0, zoom))
                          : mix(0.35, 2.2, smoothstep(5.0, 12.0, zoom));
  width = base * grow + 1.0;
  side = (corner.y * 2.0 - 1.0) * width;
  vec4 p = mix(a, b, corner.x);
  vec2 offset = vec2(-along.y, along.x) * side + along * (corner.x * 2.0 - 1.0) * base * 0.4;
  p.xy += offset / viewport * p.w * 2.0;
  gl_Position = p;
  time = corner.x < 0.5 ? times.x : times.y;
  kind = rank;
}`

const FRAGMENT = `#version 300 es
precision highp float;
in float time;
in float side;
in float width;
flat in float kind;
uniform float limit;
uniform float front;
uniform float glow;
uniform float quiet;
uniform bool lights;
uniform vec3 ramp[6];
uniform vec3 unlit;
out vec4 color;
vec3 shade(float t) {
  float x = clamp(t, 0.0, 1.0) * 5.0;
  int i = min(int(x), 4);
  return mix(ramp[i], ramp[i + 1], x - float(i));
}
void main() {
  float edge = clamp(width - abs(side), 0.0, 1.0);
  bool lit = time <= min(limit, front);
  if (lit != lights) discard;
  vec3 rgb = lit ? shade(time / 480.0) : unlit;
  float alpha = lit ? 1.0 : (kind > 0.5 ? 1.0 : quiet);
  if (lit) {
    // The wave that spreads out from the origin leaves a bright edge behind.
    float wave = front < 480.0 ? smoothstep(26.0, 0.0, front - time) : 0.0;
    rgb = mix(rgb, vec3(1.0), wave * 0.75);
  }
  if (glow > 0.0) {
    float fade = 1.0 - abs(side) / width;
    alpha = fade * fade * glow;
  }
  alpha *= edge;
  color = vec4(rgb * alpha, glow > 0.0 ? 0.0 : alpha);
}`

/** Roads out of reach. */
const UNLIT = '#26393a'

const WAVE_MS = 1700

/** Up to this zoom a pixel covers more than what the far copy leaves out. */
const FAR_ZOOM = 6.5

/** One copy of the roads on the graphics card. */
interface Copy {
  pieces: RoadPieces
  vao: WebGLVertexArrayObject
  buffers: { ends: WebGLBuffer; times: WebGLBuffer; rank: WebGLBuffer }
}

export class RoadsLayer implements CustomLayerInterface {
  readonly id = 'roads'
  readonly type = 'custom'
  readonly renderingMode = '2d'
  private map!: Map
  private gl!: WebGL2RenderingContext
  private program!: WebGLProgram
  private near!: Copy
  private far!: Copy
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private roads: Roads
  private times: RoadTimes | null = null
  private timesChanged = false
  private limit = 0
  private waveStart = -Infinity
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(roads: Roads) {
    this.roads = roads
  }

  onAdd(map: Map, context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map
    const gl = (this.gl = context as WebGL2RenderingContext)
    this.program = link(gl)
    for (const name of [
      'matrix',
      'viewport',
      'zoom',
      'grow',
      'limit',
      'front',
      'glow',
      'lights',
      'quiet',
      'ramp',
      'unlit',
    ])
      this.uniforms[name] = gl.getUniformLocation(this.program, name)

    this.near = this.upload(this.roads.near)
    this.far = this.upload(this.roads.far)
    // After a lost context the layer is added again, and the last known times go back up.
    this.timesChanged = this.times !== null
  }

  private upload(pieces: RoadPieces): Copy {
    const gl = this.gl
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const buffer = (location: number, data: ArrayBufferView, usage: number) => {
      const made = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, made)
      gl.bufferData(gl.ARRAY_BUFFER, data as ArrayBufferView<ArrayBuffer>, usage)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribDivisor(location, 1)
      return made
    }
    const nowhere = new Float32Array(pieces.count * 2).fill(1e6)
    const buffers = {
      ends: buffer(0, pieces.ends, gl.STATIC_DRAW),
      times: buffer(1, nowhere, gl.DYNAMIC_DRAW),
      rank: buffer(2, pieces.rank, gl.STATIC_DRAW),
    }
    gl.bindVertexArray(null)
    return { pieces, vao, buffers }
  }

  onRemove() {
    this.gl.deleteProgram(this.program)
    for (const { vao, buffers } of [this.near, this.far]) {
      this.gl.deleteVertexArray(vao)
      for (const buffer of Object.values(buffers)) this.gl.deleteBuffer(buffer)
    }
  }

  setTimes(times: RoadTimes, fresh: boolean) {
    this.times = times
    this.timesChanged = true
    if (fresh && !this.reducedMotion.matches) this.waveStart = performance.now()
    this.map?.triggerRepaint()
  }

  setLimit(minutes: number) {
    this.limit = minutes
    this.map?.triggerRepaint()
  }

  /** West, north, east and south of the roads within reach, in fractions of the world. */
  litBox(): [number, number, number, number] | null {
    const { far } = this.roads
    if (!this.times) return null
    let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = 0; i < far.count; i++) {
      if (Math.max(this.times.far[i * 2], this.times.far[i * 2 + 1]) > this.limit) continue
      for (const at of [i * 4, i * 4 + 2]) {
        west = Math.min(west, far.ends[at])
        east = Math.max(east, far.ends[at])
        north = Math.min(north, far.ends[at + 1])
        south = Math.max(south, far.ends[at + 1])
      }
    }
    return west < east ? [west, north, east, south] : null
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const gl = context as WebGL2RenderingContext
    if (this.timesChanged && this.times) {
      for (const copy of ['near', 'far'] as const) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this[copy].buffers.times)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.times[copy])
      }
      this.timesChanged = false
    }
    const u = this.uniforms
    const zoom = this.map.getZoom()
    const progress = Math.min(1, (performance.now() - this.waveStart) / WAVE_MS)
    const front = progress < 1 ? (1 - (1 - progress) ** 2) * this.limit * 1.06 : 1e5
    const ratio = this.map.getPixelRatio()

    gl.useProgram(this.program)
    const copy = zoom < FAR_ZOOM ? this.far : this.near
    const runs = this.inView(copy.pieces)
    gl.bindVertexArray(copy.vao)
    gl.uniformMatrix4fv(u.matrix, false, input.defaultProjectionData.mainMatrix as Float32Array)
    gl.uniform2f(u.viewport, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.uniform1f(u.zoom, zoom)
    gl.uniform1f(u.limit, this.limit)
    gl.uniform1f(u.front, front)
    gl.uniform1f(u.quiet, Math.min(1, Math.max(0.25, (zoom - 5) / 4)))
    gl.uniform3fv(u.ramp, RAMP.flatMap(rgb))
    gl.uniform3fv(u.unlit, rgb(UNLIT))
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.STENCIL_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    // Roads out of reach go first. The two directions of a highway are so close that a dark one could
    // cover the other.
    gl.uniform1i(u.lights, 0)
    gl.uniform1f(u.glow, 0)
    gl.uniform1f(u.grow, ratio * 0.6)
    for (const [from, to] of runs) this.draw(copy, from, to)
    // Then the halo, on major roads only, and the lit roads on top.
    gl.uniform1i(u.lights, 1)
    // From close by, halos of short bends pile up and look like bristles.
    const glow = 0.18 * Math.min(1, 8.5 - zoom)
    if (glow > 0) {
      gl.uniform1f(u.glow, glow)
      gl.uniform1f(u.grow, 5 * ratio)
      for (const [from, to] of runs)
        if (from < copy.pieces.majorCount)
          this.draw(copy, from, Math.min(to, copy.pieces.majorCount))
    }
    gl.uniform1f(u.glow, 0)
    gl.uniform1f(u.grow, ratio * 0.6)
    for (const [from, to] of runs) this.draw(copy, from, to)
    gl.bindVertexArray(null)

    if (progress < 1) this.map.triggerRepaint()
  }

  /** Runs of pieces, from and to, whose blocks touch what is on screen. */
  private inView({ blockStart, boxes }: RoadPieces): [number, number][] {
    const bounds = this.map.getBounds()
    const corners = [
      MercatorCoordinate.fromLngLat(bounds.getNorthWest()),
      MercatorCoordinate.fromLngLat(bounds.getSouthEast()),
    ]
    // Lines are wider than the roads they follow, so look a little past the edges.
    const margin = 16 / (512 * 2 ** this.map.getZoom())
    const west = corners[0].x - margin
    const north = corners[0].y - margin
    const east = corners[1].x + margin
    const south = corners[1].y + margin
    const runs: [number, number][] = []
    for (let block = 0; block < blockStart.length - 1; block++) {
      const at = block * 4
      if (boxes[at] > east || boxes[at + 2] < west) continue
      if (boxes[at + 1] > south || boxes[at + 3] < north) continue
      const last = runs[runs.length - 1]
      if (last && last[1] === blockStart[block]) last[1] = blockStart[block + 1]
      else runs.push([blockStart[block], blockStart[block + 1]])
    }
    return runs
  }

  /** WebGL has no "start at instance", so the buffers are read from further in instead. */
  private draw({ buffers }: Copy, from: number, to: number) {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.ends)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, from * 16)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.times)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, from * 8)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.rank)
    gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, from)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from)
  }
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? 'shader did not compile')
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'program did not link')
  return program
}
