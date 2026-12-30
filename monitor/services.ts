export interface Service {
  id: string
  name: string
  agency: string
  /** What it gives you, in Spanish and English. */
  what: [es: string, en: string]
  url: string
  /** Must appear in the first bytes of a good answer. Being online is not enough. */
  expect: RegExp
  /** Escapada depends on it. */
  used?: boolean
}

/** Today's official gazette may not be out yet, so ask for a day that surely has one. */
const LAST_YEAR = `15-01-${new Date().getFullYear() - 1}`

export const SERVICES: Service[] = [
  {
    id: 'inegi-mapas',
    name: 'Marco Geoestadístico',
    agency: 'INEGI',
    what: [
      'Límites y población de estados y municipios',
      'Boundaries and population of every municipality',
    ],
    url: 'https://gaia.inegi.org.mx/wscatgeo/v2/mgee/09',
    expect: /cvegeo/,
    used: true,
  },
  {
    id: 'inegi-sakbe',
    name: 'Sakbé, API de ruteo',
    agency: 'INEGI',
    what: [
      'Rutas y casetas (solo revisamos la página de registro)',
      'Routes and tolls (we only check the sign-up page)',
    ],
    url: 'https://gaia.inegi.org.mx/sakbe_v3.1/genera_token.jsp',
    expect: /Generar Token/,
  },
  {
    id: 'smn',
    name: 'Pronóstico por municipio',
    agency: 'SMN, Conagua',
    what: ['El clima de los próximos 4 días', 'Weather for the next 4 days'],
    url: 'https://smn.conagua.gob.mx/tools/GUI/webservices/?method=1',
    // A gzip file: these are its first bytes.
    expect: /^\x1f\x8b/,
    used: true,
  },
  {
    id: 'sic',
    name: 'Sistema de Información Cultural',
    agency: 'Secretaría de Cultura',
    what: ['Museos, zonas arqueológicas, teatros', 'Museums, ruins, theaters'],
    url: 'https://sic.cultura.gob.mx/opendata/d/0_patrimonio_humanidad_directorio.json',
    expect: /patrimonio_humanidad_id/,
    used: true,
  },
  {
    id: 'sismos',
    name: 'Últimos sismos',
    agency: 'SSN, UNAM',
    what: ['Los temblores más recientes', 'The latest earthquakes'],
    url: 'http://www.ssn.unam.mx/rss/ultimos-sismos.xml',
    expect: /<rss|<item/,
  },
  {
    id: 'dof',
    name: 'Diario Oficial de la Federación',
    agency: 'Segob',
    what: ['Leyes, avisos y nombramientos, día por día', 'Laws and notices, day by day'],
    url: `https://sidof.segob.gob.mx/dof/sidof/notas/${LAST_YEAR}`,
    expect: /messageCode|codNota|Matutina/i,
  },
  {
    id: 'enciclovida',
    name: 'EncicloVida',
    agency: 'Conabio',
    what: ['Las especies de México', 'The species of Mexico'],
    url: 'https://api.enciclovida.mx/autocompleta/especies/ajolote',
    expect: /Ambystoma|ajolote/i,
  },
  {
    id: 'datamexico',
    name: 'Data México',
    agency: 'Secretaría de Economía',
    what: ['Comercio, empleo e industria', 'Trade, jobs and industry'],
    url: 'https://www.economia.gob.mx/apidatamexico/tesseract/cubes',
    expect: /"cubes"|"name"/,
  },
  {
    id: 'sat-69b',
    name: 'Lista 69-B',
    agency: 'SAT',
    what: ['Empresas que facturan operaciones simuladas', 'Companies caught selling fake invoices'],
    url: 'http://omawww.sat.gob.mx/cifras_sat/Documents/Listado_Completo_69-B.csv',
    expect: /69-B|RFC/,
  },
  {
    id: 'banxico',
    name: 'Sistema de Información Económica',
    agency: 'Banxico',
    what: ['Tipo de cambio, inflación y tasas', 'Exchange rate, inflation and interest'],
    // The data needs a token. Without one the front door answers an empty object.
    url: 'https://www.banxico.org.mx/SieAPIRest/service/v1/',
    expect: /^\{\}/,
  },
  {
    id: 'ecobici',
    name: 'Ecobici',
    agency: 'Ciudad de México',
    what: ['Bicicletas disponibles, en vivo', 'Bikes available, live'],
    url: 'https://gbfs.mex.lyftbikes.com/gbfs/gbfs.json',
    expect: /station_status/,
  },
  {
    id: 'datos-gob',
    name: 'Datos Abiertos',
    agency: 'Gobierno de México',
    what: ['El catálogo nacional de datos', 'The national data catalog'],
    url: 'https://www.datos.gob.mx/api/3/action/package_search?rows=1',
    expect: /"success"/,
  },
  {
    id: 'gasolina',
    name: 'Precios de gasolina',
    agency: 'CNE',
    what: ['El precio en cada gasolinera', 'The price at every gas station'],
    url: 'https://publicacionexterna.cne.gob.mx/publicacionexterna/prices',
    expect: /<prices|<place/,
  },
  {
    id: 'cdmx',
    name: 'Datos Abiertos CDMX',
    agency: 'Ciudad de México',
    what: ['Movilidad, seguridad y servicios', 'Transit, safety and services'],
    url: 'https://datos.cdmx.gob.mx/api/3/action/package_search?rows=1',
    expect: /"success"/,
  },
  {
    id: 'jalisco',
    name: 'Datos Abiertos Jalisco',
    agency: 'Gobierno de Jalisco',
    what: ['El catálogo del estado', 'The state catalog'],
    url: 'https://datos.jalisco.gob.mx/api/3/action/package_search?rows=1',
    expect: /"success"/,
  },
  {
    id: 'aire',
    name: 'SINAICA',
    agency: 'INECC',
    what: ['Calidad del aire en las ciudades', 'Air quality in the cities'],
    url: 'https://sinaica.inecc.gob.mx/',
    expect: /SINAICA|calidad del aire/i,
  },
]
