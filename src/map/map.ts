import {
  MercatorCoordinate,
  AttributionControl,
  Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import './map.css'
import type { Site, Town } from '../data/load.ts'
import { CATEGORIES, type Category } from '../data/places.ts'
import type { Roads, RoadTimes } from '../engine/protocol.ts'
import { duration } from '../i18n.ts'
import { plateImage } from '../ui/icons.tsx'
import { RoadsLayer } from './roads-layer.ts'

setWorkerUrl(workerUrl)

export interface MapEvents {
  onSite(index: number): void
  onTown(index: number): void
}

type SourceData = Parameters<GeoJSONSource['setData']>[0]

const FONT = ['Overpass Variable']
const MEXICO: [number, number, number, number] = [-117.4, 14.3, -86.5, 32.9]

const points = (features: { at: [number, number]; properties: Record<string, unknown> }[]) => ({
  type: 'FeatureCollection' as const,
  features: features.map(({ at, properties }) => ({
    type: 'Feature' as const,
    properties,
    geometry: { type: 'Point' as const, coordinates: at },
  })),
})

const lines = (paths: [number, number][][]) => ({
  type: 'FeatureCollection' as const,
  features: paths.map((coordinates) => ({
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates },
  })),
})

/** Small towns get a name only up close. */
const TOWN_FITS: ExpressionSpecification = [
  '>=',
  ['get', 'rank'],
  ['step', ['zoom'], 2500000, 5, 900000, 6, 250000, 7, 60000, 8, 20000, 9.5, 0],
]

/** The map, wrapped so that the rest of the page only says what to show. */
export class RoadMap {
  readonly map: MapLibre
  private roads: RoadsLayer | null = null
  private movedByHand = false
  private framed: Point[] = []
  private sites: Site[]
  private towns: Town[]
  private limit = 0
  private kinds: ReadonlySet<Category> = new Set()
  private minutes: Float32Array | null = null
  private origins: Town[] = []
  private chosen: Site | null = null
  /** The latest data of every source that changes. */
  private shown = new Map<string, SourceData>()

  /** Fails without a graphics card, or when it is not there by the time that `patience` ends. */
  static async create(
    container: HTMLElement,
    towns: Town[],
    sites: Site[],
    events: MapEvents,
    patience: Promise<unknown>,
  ): Promise<RoadMap> {
    // Labels are drawn with the page's own font, which has to be there first.
    const font = document.fonts.load('600 16px "Overpass Variable"').catch(() => {})
    await Promise.race([font, patience])
    const map = new MapLibre({
      container,
      bounds: MEXICO,
      fitBoundsOptions: { padding: 24 },
      minZoom: 3.5,
      maxZoom: 13,
      // Wide enough to the west for Tijuana to clear the panel.
      maxBounds: [-146, 4, -74, 42],
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          states: { type: 'geojson', data: lines([]) },
        },
        layers: [
          { id: 'sea', type: 'background', paint: { 'background-color': '#0a1213' } },
          { id: 'land', type: 'fill', source: 'states', paint: { 'fill-color': '#132022' } },
          {
            id: 'borders',
            type: 'line',
            source: 'states',
            paint: { 'line-color': '#2f4647', 'line-width': 1 },
          },
        ],
      },
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(
      new AttributionControl({ compact: true, customAttribution: 'INEGI · SIC · SMN' }),
    )
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    const loaded = new Promise((resolve) => map.once('load', () => resolve(true)))
    if (!(await Promise.race([loaded, patience.then(() => false)]))) {
      map.remove()
      throw new Error('the map did not load')
    }
    const result = new RoadMap(map, towns, sites)
    // Not part of the style, because the map would wait forever for outlines that do not come.
    result.show('states', `${import.meta.env.BASE_URL}data/states.json`)
    await result.addPlaces(events)
    return result
  }

  private constructor(map: MapLibre, towns: Town[], sites: Site[]) {
    this.map = map
    this.towns = towns
    this.sites = sites
  }

  private async addPlaces(events: MapEvents) {
    const { map, towns } = this
    await Promise.all(
      CATEGORIES.flatMap((kind) => [
        plateImage(kind).then((image) => map.addImage(kind, image, { pixelRatio: 2 })),
        plateImage(kind, true).then((image) =>
          map.addImage(`${kind}-on`, image, { pixelRatio: 2 }),
        ),
      ]),
    )
    map.addSource('route', { type: 'geojson', data: lines([]) })
    map.addSource('last-stretch', { type: 'geojson', data: lines([]) })
    map.addSource('sites', { type: 'geojson', data: points([]) })
    map.addSource('chosen', { type: 'geojson', data: points([]) })
    map.addSource('origin', { type: 'geojson', data: points([]) })
    map.addSource('towns', {
      type: 'geojson',
      data: points(
        towns.flatMap((t, i) =>
          t.people > 0
            ? [
                {
                  at: [t.lon, t.lat],
                  properties: {
                    i,
                    name: t.name,
                    people: t.people,
                    rank: t.people * (t.capital ? 5 : 1),
                  },
                },
              ]
            : [],
        ),
      ),
    })
    map.addLayer({
      id: 'route-case',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#0a1213', 'line-width': 9 },
    })
    map.addLayer({
      id: 'route',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 4 },
    })
    // What is left after the road ends, on foot or by boat.
    map.addLayer({
      id: 'last-stretch',
      type: 'line',
      source: 'last-stretch',
      paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-dasharray': [1, 1.6] },
    })
    map.addLayer({
      id: 'sites',
      type: 'symbol',
      source: 'sites',
      layout: {
        'icon-image': ['get', 'kind'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.55, 8, 0.8, 12, 1],
        'icon-padding': ['interpolate', ['linear'], ['zoom'], 4, 22, 8, 14, 12, 1],
        'symbol-sort-key': ['get', 'order'],
      },
    })
    // After the pictograms: later layers choose their spot first, and names matter more.
    map.addLayer({
      id: 'towns',
      type: 'symbol',
      source: 'towns',
      filter: TOWN_FITS,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['log10', ['get', 'people']], 4, 11, 6.3, 15],
        'symbol-sort-key': ['-', ['get', 'rank']],
        'text-padding': 6,
        'text-max-width': 8,
      },
      paint: {
        'text-color': '#f4f7f5',
        'text-halo-color': '#0a1213',
        'text-halo-width': 1.6,
      },
    })
    map.addLayer({
      id: 'chosen',
      type: 'symbol',
      source: 'chosen',
      layout: {
        'icon-image': ['concat', ['get', 'kind'], '-on'],
        'icon-size': 1.35,
        'icon-allow-overlap': true,
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 15,
        'text-offset': [0, 1.5],
        'text-anchor': 'top',
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#0a1213', 'text-halo-width': 2 },
    })
    map.addLayer({
      id: 'origin',
      type: 'circle',
      source: 'origin',
      paint: {
        'circle-radius': 7,
        'circle-color': '#006847',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    })
    // Circles do not keep labels away, so an invisible icon does.
    map.addImage('space', { width: 24, height: 24, data: new Uint8Array(24 * 24 * 4) })
    map.addLayer({
      id: 'origin-name',
      type: 'symbol',
      source: 'origin',
      layout: {
        'icon-image': 'space',
        'icon-allow-overlap': true,
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 16,
        'text-offset': [0, -0.9],
        'text-anchor': 'bottom',
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#0a1213', 'text-halo-width': 2 },
    })
    for (const [layer, handler] of [
      ['sites', events.onSite],
      ['towns', events.onTown],
    ] as const) {
      map.on('click', layer, (e) => {
        const index = e.features?.[0]?.properties.i
        if (typeof index !== 'number' || e.defaultPrevented) return
        e.preventDefault()
        handler(index)
      })
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
    }
    this.nameOnHover()
    map.on('movestart', (e) => {
      if (e.originalEvent) this.movedByHand = true
    })
  }

  /** A small label with the name of the pictogram under the mouse. */
  private nameOnHover() {
    const { map } = this
    const tip = document.createElement('div')
    tip.className = 'tip'
    tip.hidden = true
    map.getContainer().append(tip)
    map.on('mousemove', 'sites', (e) => {
      const { i, minutes } = e.features![0].properties
      const { name, lon, lat } = this.sites[i]
      const { x, y } = map.project([lon, lat])
      const time = document.createElement('small')
      time.textContent = duration(minutes)
      tip.replaceChildren(name, time)
      tip.style.left = `${x}px`
      tip.style.top = `${y}px`
      tip.hidden = false
    })
    const hide = () => (tip.hidden = true)
    map.on('mouseleave', 'sites', hide)
    map.on('movestart', hide)
  }

  setRoads(roads: Roads) {
    this.roads = new RoadsLayer(roads)
    this.roads.setLimit(this.limit)
    this.map.addLayer(this.roads, 'route-case')
    // Phones take the graphics card away from pages in the background. MapLibre brings back what it
    // knew at that moment, but not this layer, nor anything that changed in between.
    this.map.on('webglcontextrestored', () => this.map.once('styledata', () => this.restore()))
  }

  private restore() {
    if (this.roads && !this.map.getLayer('roads')) this.map.addLayer(this.roads, 'route-case')
    for (const [source, data] of this.shown) this.show(source, data)
    this.filterSites()
    this.hideOriginNames()
  }

  private show(source: string, data: SourceData) {
    this.shown.set(source, data)
    this.map.getSource<GeoJSONSource>(source)?.setData(data)
  }

  setTimes(times: RoadTimes, fresh: boolean) {
    this.roads?.setTimes(times, fresh)
  }

  setLimit(minutes: number) {
    this.limit = minutes
    this.roads?.setLimit(minutes)
    this.filterSites()
  }

  setKinds(kinds: ReadonlySet<Category>) {
    this.kinds = kinds
    this.filterSites()
  }

  /** `order` ranks sites so the most interesting ones win when there is no room for all. */
  setSites(minutes: Float32Array, order: number[]) {
    this.minutes = minutes
    const rank = new Map(order.map((site, i) => [site, i]))
    this.show(
      'sites',
      points(
        this.sites.flatMap((s, i) =>
          Number.isFinite(minutes[i])
            ? [
                {
                  at: [s.lon, s.lat],
                  properties: {
                    i,
                    kind: s.category,
                    minutes: minutes[i],
                    order: rank.get(i) ?? 1e6,
                  },
                },
              ]
            : [],
        ),
      ),
    )
    this.filterSites()
  }

  private filterSites() {
    if (!this.minutes || !this.map.getLayer('sites')) return
    const near: ExpressionSpecification = ['<=', ['get', 'minutes'], this.limit]
    this.map.setFilter(
      'sites',
      this.kinds.size ? ['all', near, ['in', ['get', 'kind'], ['literal', [...this.kinds]]]] : near,
    )
  }

  setOrigins(towns: Town[]) {
    this.show(
      'origin',
      points(towns.map((t) => ({ at: [t.lon, t.lat], properties: { name: t.name } }))),
    )
    this.origins = towns
    this.hideOriginNames()
  }

  /** Their usual labels would sit under the dots. */
  private hideOriginNames() {
    if (!this.map.getLayer('towns')) return
    const hidden = this.origins.map((town) => this.towns.indexOf(town))
    this.map.setFilter('towns', [
      'all',
      TOWN_FITS,
      ['!', ['in', ['get', 'i'], ['literal', hidden]]],
    ])
  }

  /**
   * Frames these towns and every road within reach. Whoever moved the map by hand keeps their view,
   * unless `force` is set or nothing within reach is left in it.
   */
  showReach(towns: Point[], padding: Padding, force: boolean) {
    const box = this.roads?.litBox()
    const corner = (x: number, y: number) => {
      const { lng, lat } = new MercatorCoordinate(x, y).toLngLat()
      return { lon: lng, lat }
    }
    const reach = box ? [corner(box[0], box[1]), corner(box[2], box[3])] : towns
    if (this.movedByHand && !force && this.isInSight(reach, padding)) return
    this.frame([...towns, ...reach], padding)
  }

  /** Whether the box around these points touches the part of the map that nothing covers. */
  private isInSight(points: Point[], padding: Padding): boolean {
    const spots = points.map(({ lon, lat }) => this.map.project([lon, lat]))
    const { clientWidth, clientHeight } = this.map.getContainer()
    const [xs, ys] = [spots.map((p) => p.x), spots.map((p) => p.y)]
    return (
      Math.max(...xs) > padding.left &&
      Math.min(...xs) < clientWidth - padding.right &&
      Math.max(...ys) > padding.top &&
      Math.min(...ys) < clientHeight - padding.bottom
    )
  }

  /** Frames the same as last time, after the window changes. */
  reframe(padding: Padding) {
    if (!this.movedByHand) this.frame(this.framed, padding)
  }

  private frame(points: Point[], padding: Padding) {
    if (!points.length) return
    this.movedByHand = false
    this.framed = points
    const lons = points.map((p) => p.lon)
    const lats = points.map((p) => p.lat)
    this.map.fitBounds(
      [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
      { padding, maxZoom: 9, duration: 1200 },
    )
  }

  choose(site: Site | null) {
    this.chosen = site
    this.show(
      'chosen',
      points(
        site
          ? [{ at: [site.lon, site.lat], properties: { kind: site.category, name: site.name } }]
          : [],
      ),
    )
    if (!site) this.showRoutes([])
  }

  showRoutes(paths: [number, number][][], padding?: Padding) {
    this.show('route', lines(paths))
    const end = paths[0]?.at(-1)
    const site = this.chosen
    this.show('last-stretch', lines(end && site?.beyond ? [[end, [site.lon, site.lat]]] : []))
    if (padding)
      this.frame(
        [...paths.flat().map(([lon, lat]) => ({ lon, lat })), ...(site ? [site] : [])],
        padding,
      )
  }
}

interface Point {
  lon: number
  lat: number
}

export interface Padding {
  top: number
  right: number
  bottom: number
  left: number
}
