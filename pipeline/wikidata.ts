/** Questions for Wikidata: every place in Mexico that has a photo. */
const PLACE = `
  hint:Query hint:optimizer "None" .
  ?item wdt:P17 wd:Q96 .
  ?item wdt:P18 ?image .
  ?item wdt:P625 ?at .
  ?item wikibase:sitelinks ?links .`

const QUERIES: Record<string, string> = {
  places: `SELECT ?item (MAX(?links) AS ?articles) (SAMPLE(?at) AS ?point) (SAMPLE(?image) AS ?photo)
    (GROUP_CONCAT(DISTINCT STRAFTER(STR(?type), "entity/"); separator=" ") AS ?types)
    WHERE { ${PLACE} OPTIONAL { ?item wdt:P31 ?type } } GROUP BY ?item`,
  names: `SELECT DISTINCT ?item ?name WHERE { ${PLACE}
    ?item rdfs:label|skos:altLabel ?name FILTER(LANG(?name) = "es") }`,
  words: `SELECT ?item (SAMPLE(?es) AS ?spanish) (SAMPLE(?en) AS ?english) WHERE { ${PLACE}
    OPTIONAL { ?item schema:description ?es FILTER(LANG(?es) = "es") }
    OPTIONAL { ?item schema:description ?en FILTER(LANG(?en) = "en") } } GROUP BY ?item`,
  articles: `SELECT DISTINCT ?item ?article WHERE { ${PLACE}
    ?article schema:about ?item; schema:isPartOf <https://es.wikipedia.org/> }`,
}

export const WIKIDATA = Object.entries(QUERIES).map(([name, query]): [string, string] => [
  `wikidata-${name}.json`,
  `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query.replace(/\s+/g, ' '))}`,
])
