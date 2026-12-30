import type { PlaceArrivals, Request, Response, Roads, RoadTimes, RouteOption } from './protocol.ts'

export interface EngineEvents {
  onLoaded(roads: Roads): void
  onArrivals(arrivals: {
    fresh: boolean
    times: RoadTimes
    places: PlaceArrivals
    took: number
    labels: number
  }): void
  onRoutes(node: number, options: RouteOption[][]): void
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
  private budget = NaN

  constructor(events: EngineEvents) {
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.type === 'loaded') events.onLoaded(data.roads)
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
    // A worker that does not even load gives no message.
    this.worker.onerror = (e) => events.onFailed(e.message || 'the engine did not load')
    this.send({ type: 'load', base: import.meta.env.BASE_URL })
  }

  /** Where the sights are. Has to come before the first origin. */
  setSites(nodes: Uint32Array) {
    this.send({ type: 'sites', nodes })
  }

  /** Finds everything within reach of a town, or of two towns at once. */
  setOrigins(nodes: number[], pesosPerKm: number, budget: number) {
    this.budget = budget
    this.ask({ type: 'origins', nodes, pesosPerKm, budget })
  }

  setBudget(budget: number) {
    if (budget === this.budget) return
    this.budget = budget
    // A new origin that is still waiting must not be forgotten, only updated.
    if (this.waiting?.type === 'origins') this.waiting = { ...this.waiting, budget }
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
