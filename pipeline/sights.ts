/** Decides which of INEGI's and the culture ministry's places are worth a trip, and as what. */
import type { Category } from '../src/data/places.ts'

const BY_SUBCLASS: Record<string, Category> = {
  'Zona Arqueológica': 'ruins',
  Ruinas: 'ruins',
  Balneario: 'water',
  Cascada: 'water',
  Cenote: 'water',
  Manantial: 'water',
  Poza: 'water',
  'Lago/Laguna': 'water',
  Presa: 'water',
  Barra: 'beach',
  Cabo: 'beach',
  Isla: 'beach',
  Arrecife: 'beach',
  'Área Natural Protegida': 'nature',
  Ecoturismo: 'nature',
  'Monumento Natural': 'nature',
  Alpinismo: 'nature',
  Dunas: 'nature',
  Volcán: 'nature',
  Cerro: 'nature',
  Montaña: 'nature',
  Monte: 'nature',
  Cañón: 'nature',
  Barranca: 'nature',
  Gruta: 'nature',
  Estero: 'nature',
  Manglar: 'nature',
  Ciénaga: 'nature',
  Acantilado: 'nature',
  Monolito: 'nature',
  'Ex Hacienda': 'history',
  Mina: 'history',
  'Teleférico/Funicular': 'family',
  Zoológico: 'family',
  Acuario: 'family',
  'Refugio de Vida Salvaje': 'family',
  'Parque de Animales Salvajes': 'family',
  Historia: 'museum',
  Arte: 'museum',
  Ciencia: 'museum',
  Niños: 'museum',
}

export function categorize(kind: string, subkind: string, name: string): Category | undefined {
  if (kind === 'Lugar de Esparcimiento')
    // Mostly football fields and town squares, but the beaches are filed here too.
    return /^(playas?|bah[ií]a) /i.test(name) && !/campo|unidad|parque/i.test(name)
      ? 'beach'
      : undefined
  if (kind === 'Monumento Histórico')
    // Mostly statues. The buildings are the ones worth the drive.
    return /^(ex |templo|convento|misi[oó]n|acueducto|castillo|fuerte|hacienda|catedral)/i.test(
      name,
    )
      ? 'history'
      : undefined
  if (kind === 'Mirador') return 'nature'
  if (kind === 'Parque de Diversiones') return 'family'
  // INEGI files some missions and haciendas under beaches and lakes, so subclass comes last.
  return BY_SUBCLASS[subkind]
}

const FILLER = new Set(
  'de del la el los las y en museo zona arqueologica sitio casa centro isla reserva biosfera parque nacional regional comunitario'.split(
    ' ',
  ),
)

const words = (name: string) =>
  new Set(
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1 && !FILLER.has(w))
      // Barranca del Cobre, Barrancas del Cobre
      .map((w) => (w.length > 4 ? w.replace(/s$/, '') : w)),
  )

/** Whether two names likely mean the same place. Only meant for places already close together. */
export function sameName(a: string, b: string): boolean {
  const x = words(a)
  const y = words(b)
  if (!x.size || !y.size) return true
  const shared = [...x].filter((w) => y.has(w)).length
  return shared / Math.min(x.size, y.size) >= 0.5
}

/**
 * 0 to 1, how alike two names are. Stricter than sameName: every word of the shorter name must be in
 * the longer one, so that Museo de Guanajuato does not become the city of Guanajuato's cathedral.
 */
export function similarName(a: string, b: string): number {
  const x = words(a)
  const y = words(b)
  const shared = [...x].filter((w) => y.has(w)).length
  if (!shared || shared < Math.min(x.size, y.size)) return 0
  return shared / Math.max(x.size, y.size)
}

/** Whether two sights of the same kind are one place that two catalogs name a little differently. */
export function samePlace(a: string, b: string): boolean {
  const bare = (name: string) =>
    name.replace(/^(parque nacional )?(volcán|laguna|lago)( de)? /i, '')
  // Toh Cok, Tohcok
  const letters = (name: string) => [...words(name)].join('')
  return similarName(bare(a), bare(b)) === 1 || letters(bare(a)) === letters(bare(b))
}

/** Names the official lists get wrong. The first has a lowercase L where the I should be. */
const CORRECTIONS: Record<string, string> = {
  'Chichén ltzá': 'Chichén Itzá',
  'El Tajin': 'El Tajín',
}

/** Some places have no name, and some say in their name that they are closed. */
export const isOpen = (name: string) =>
  !/^(N\/D|parque|casa museo|museo)$|\bcerrad[oa]\b|remodelaci[oó]n|pr[oó]xima/i.test(name.trim())

/** Names come with the category in front ("Zona Arqueológica de Tula") and some in lowercase. */
export function tidyName(name: string): string {
  const short = name
    .replace(/(<br>)? *\((abiert|junio-)[^)]*\)/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/,? (S\. ?A\. de C\. ?V\.|A\. ?C\.)$/, '')
    .replace(/^(Pueblo M[aá]gico )?- /i, '')
    .replace(/^(zona arqueológica( de)?|área natural protegida) /i, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (CORRECTIONS[short]) return CORRECTIONS[short]
  // LAS LADRILLERAS
  if (/^[^a-z]{8,}$/.test(short) && short.includes(' ')) return titleCase(short)
  return short.charAt(0).toUpperCase() + short.slice(1)
}

const titleCase = (name: string) =>
  name
    .toLowerCase()
    .replace(/(^| )(?!(de|del|la|las|los|el|y|en) )\p{L}/gu, (start) => start.toUpperCase())
    .replace(/^./, (first) => first.toUpperCase())

/** INEGI files hotels, statues and museums under nature when they are close to it. */
export const isBuilding = (name: string) =>
  /^(?!mirador).*\b(hotel|museo|estatua|torre|monumento a)\b/i.test(name)

/** How empty descriptions begin. */
const KIND =
  /^(an? |una? )?(museum|building|mountain|volcano|beach|lake|lagoon|island|church|park|zoo|dam|monument|protected area|archaeological site|museo|edificio|montaña|volcán|playa|lago|laguna|isla|iglesia|parque|zoológico|presa|monumento|palacio|área protegida|(yacimiento|sitio|zona) arqueológic[oa])\b/i
const PLACE_WORDS =
  /^(a|and|art|arte|at|ciudad|city|contemporáneo|contemporary|de|del|el|en|estado|in|la|las|los|mexican|mexicano|municipality|municipio|nacional|national|of|state|the|ubicado|y)$/

/** "Museum in Mexico City, Mexico" only repeats the pictogram and the map. */
function saysOnlyWhere(words: string): boolean {
  const rest = words.replace(KIND, '')
  return (
    rest !== words &&
    rest.split(/[\s,]+/).every((word) => !word || PLACE_WORDS.test(word) || /^\p{Lu}/u.test(word))
  )
}

/** Descriptions in Wikidata are for telling things apart, and most say little to a traveler. */
export function usefulWords(text: string | undefined, language: 'es' | 'en'): string | undefined {
  const words = text?.trim().replace(/^\.|\.$/g, '')
  if (!words || words.split(/\s+/).length < 5) return undefined
  if (
    /^(localidad|cabecera|despoblado|barrio|colonia|human settlement|town in|abandoned)\b/i.test(
      words,
    )
  )
    return undefined
  if (saysOnlyWhere(words)) return undefined
  // Some are in the other language.
  const other = language === 'en' ? /\b(del|de la|ciudad|altura)\b/i : /\b(the|mexicain|of)\b/i
  return other.test(words) ? undefined : words
}

/** Booth names come with codes for the people who run them: "Huitzo (79)", "Cuitláhuac A2". */
export function tidyBooth(name: string, stretch: string): string {
  // Some have no name, but the road they are on does.
  if (name === 'N/D') return stretch === 'N/D' ? '' : stretch
  const quoted = /"(.+)"/.exec(name)
  if (quoted) return quoted[1]
  return name
    .replace(/^(P\.C\. \d+|No\. \d+|Plaza de Cobro|Estación) /, '')
    .replace(/ (P\.C\. |No\. )?\d{2,3}$/, '')
    .replace(/ \((\d*[A-Z]?|[A-Z][/.A-Z]*)\)$/, '')
    .replace(/ ([AT]\d|[A-E]|\d - [ES]|Líneas? \d.*|KM .*)$/, '')
}

/** Photographers sign in many ways. The page links to the photo on Commons for the rest. */
export function tidyAuthor(author: string): string {
  const name = author
    .replace(/^No machine-readable author provided\. (\S+).*$/, '$1')
    .replace(/~commons.*$/, '')
    .replace(/^https?:\/\/www\.flickr\.com\/photos\/([^/]+)\/?$/, '$1, Flickr')
    .replace(/^User:/, '')
    .replace(/^(The original uploader was|Photo by|Photograph by) /, '')
    .replace(/ \( .*$| ?[.;]$/, '')
  if (!name || /^(self|own work|\[\d+\]|(unknown|anonymous)\b.*)$/i.test(name))
    return 'Wikimedia Commons'
  // Longer ones were cut at 60.
  return name.length < 60 ? name : name.replace(/\s+\S*$/, '…')
}
