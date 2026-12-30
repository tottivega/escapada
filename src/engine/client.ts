import type { PlaceArrivals, Request, Response, RoadPieces, RouteOption } from './protocol.ts'

export interface EngineEvents {
  onLoaded(pieces: RoadPieces): void
  onArrivals(arrivals: {
    fresh: boolean
    times: Float32Array
    places: PlaceArrivals
    took: number
    labels: number
  }): void
  onRoutes(node: number, options: RouteOption[]): void
  onFailed(message: string): void
}

/**
 * Talks to the routing worker. Sliders ask for far more updates than the worker can answer, so only
 * the newest question waits in line and the ones it replaces are never asked.
 */
export class Engine {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  private busy = false
  private waiting: Request | null = null

  constructor(events: EngineEvents) {
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.type === 'loaded') events.onLoaded(data.pieces)
      else if (data.type === 'routes') events.onRoutes(data.node, data.options)
      else if (data.type === 'failed') events.onFailed(data.message)
      else {
        this.busy = false
        events.onArrivals(data)
        if (this.waiting) {
          const next = this.waiting
          this.waiting = null
          this.ask(next)
        }
      }
    }
    this.worker.onerror = (e) => events.onFailed(e.message)
    this.send({ type: 'load', base: import.meta.env.BASE_URL })
  }

  /** Where the sights are. Has to come before the first origin. */
  setSites(nodes: Uint32Array) {
    this.send({ type: 'sites', nodes })
  }

  /** Finds everything within reach of a town. */
  setOrigin(node: number, pesosPerKm: number, budget: number) {
    this.ask({ type: 'origin', node, pesosPerKm, budget })
  }

  setBudget(budget: number) {
    // A new origin that is still waiting must not be forgotten, only updated.
    if (this.waiting?.type === 'origin') this.waiting = { ...this.waiting, budget }
    else this.ask({ type: 'budget', budget })
  }

  routesTo(node: number, budget: number) {
    this.send({ type: 'routes', node, budget })
  }

  stop() {
    this.worker.terminate()
  }

  private ask(request: Request) {
    if (this.busy) this.waiting = request
    else {
      this.busy = true
      this.send(request)
    }
  }

  private send(request: Request) {
    this.worker.postMessage(request)
  }
}
