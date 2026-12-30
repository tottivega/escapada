import type { CustomLayerInterface, CustomRenderMethodInput, Map } from 'maplibre-gl'
import type { RoadPieces } from '../engine/protocol.ts'

/**
 * Draws the whole road network, coloured by how long it takes to get there.
 *
 * Each road piece is one instance of a small rectangle. Arrival times are uploaded when the origin
 * or the budget changes, but the time limit is only a number in the shader. That is why dragging
 * the hours slider relights the country at full frame rate with no work on the CPU.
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
out float time;
out float side;
out float width;
flat out float kind;
void main() {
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
  if (!lit && glow > 0.0) discard;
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

/** One colour every 96 minutes, from the origin outwards. Lightness falls all the way. */
export const RAMP = ['#fff6c8', '#ffc53d', '#ff7a45', '#f0468c', '#9a4fe0', '#4a5fd0']
const UNLIT = '#26393a'

const WAVE_MS = 1700

export class RoadsLayer implements CustomLayerInterface {
  readonly id = 'roads'
  readonly type = 'custom'
  readonly renderingMode = '2d'
  private map!: Map
  private gl!: WebGL2RenderingContext
  private program!: WebGLProgram
  private vao!: WebGLVertexArrayObject
  private timesBuffer!: WebGLBuffer
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private pieces: RoadPieces
  private times: Float32Array | null = null
  private timesChanged = false
  private limit = 0
  private waveStart = -Infinity
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(pieces: RoadPieces) {
    this.pieces = pieces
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
      'quiet',
      'ramp',
      'unlit',
    ])
      this.uniforms[name] = gl.getUniformLocation(this.program, name)

    this.vao = gl.createVertexArray()!
    gl.bindVertexArray(this.vao)
    const attribute = (
      location: number,
      data: ArrayBufferView<ArrayBuffer>,
      size: number,
      type: number,
      usage: number,
    ) => {
      const buffer = gl.createBuffer()!
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, data, usage)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, type, false, 0, 0)
      gl.vertexAttribDivisor(location, 1)
      return buffer
    }
    const { ends, rank, count } = this.pieces
    attribute(0, ends as Float32Array<ArrayBuffer>, 4, gl.FLOAT, gl.STATIC_DRAW)
    const nowhere = new Float32Array(count * 2).fill(1e6)
    this.timesBuffer = attribute(1, nowhere, 2, gl.FLOAT, gl.DYNAMIC_DRAW)
    attribute(2, rank as Uint8Array<ArrayBuffer>, 1, gl.UNSIGNED_BYTE, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    // The context can be lost and rebuilt, so the last known times go back up.
    this.timesChanged = this.times !== null
  }

  onRemove() {
    this.gl.deleteProgram(this.program)
    this.gl.deleteVertexArray(this.vao)
  }

  setTimes(times: Float32Array, fresh: boolean) {
    this.times = times
    this.timesChanged = true
    if (fresh && !this.reducedMotion.matches) this.waveStart = performance.now()
    this.map?.triggerRepaint()
  }

  setLimit(minutes: number) {
    this.limit = minutes
    this.map?.triggerRepaint()
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const gl = context as WebGL2RenderingContext
    if (this.timesChanged && this.times) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.timesBuffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.times)
      this.timesChanged = false
    }
    const u = this.uniforms
    const zoom = this.map.getZoom()
    const progress = Math.min(1, (performance.now() - this.waveStart) / WAVE_MS)
    const front = progress < 1 ? (1 - (1 - progress) ** 2) * this.limit * 1.06 : 1e5
    const ratio = this.map.getPixelRatio()

    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)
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

    // Halo first, on major roads only, then the roads themselves.
    gl.uniform1f(u.glow, 0.2)
    gl.uniform1f(u.grow, 5 * ratio)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.pieces.majorCount)
    gl.uniform1f(u.glow, 0)
    gl.uniform1f(u.grow, ratio * 0.6)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.pieces.count)
    gl.bindVertexArray(null)

    if (progress < 1) this.map.triggerRepaint()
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
