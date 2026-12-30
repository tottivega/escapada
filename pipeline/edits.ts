/**
 * What no rule gets right. The official lists and Wikidata are written by thousands of people, and the
 * most famous places are the ones where a mistake shows. Keys are the ones in sites.json.
 */
import type { Category } from '../src/data/places.ts'

/** Closed for good, not open yet, inside another place on the list, or not a place. */
export const NOT_PLACES = new Set([
  'i22997', // La Feria de Chapultepec, closed in 2019
  'q1811321',
  'z225', // Cerro de los Remedios, not open yet
  'q1929180', // Tlatilco, a culture whose site is under a suburb
  'q1128327', // The main pyramid of Chichén Itzá
  'z14', // Xpuhil, the same ruins as Xpujil
  'i14166', // Mexcaltitán, already there as a magic town
  'i29292', // Hotels
  'i10551',
  'i6374', // Bahía de los Ángeles, already there as a beach
])

/** The article is about something else that has the same name. */
export const NOT_THEIR_STORY = new Set([
  'i30', // Jardines del Pedregal, a suburb
  'i16042', // Parque Papagayo
  'm1337',
])

export const CATEGORIES: Record<string, Category> = {
  i17849: 'history', // Torre Latinoamericana
  q15401946: 'history', // Isla de las Muñecas
}

export const NAMES: Record<string, string> = {
  q15401946: 'Isla de las Muñecas',
  q134996543: 'Playas de Cancún',
  q848571: 'Islas Todos Santos', // Not the town, which is 1,000 km away
  i6695: 'El Arco de Cabo San Lucas',
  i245: 'Parque Nacional Alejandro de Humboldt',
  z96: 'Tulum',
}

/** Places without a road that no map shows as islands, with the kilometers of the crossing. */
export const BY_BOAT: Record<string, number> = {
  q5031539: 5, // Underwater museum
  i6695: 2,
  t180150038: 1, // Mexcaltitán
}

/** Reserves whose middle is far from any road, by their entrance. */
export const ENTRANCES: Record<string, [lon: number, lat: number]> = {
  q559789: [-87.47, 20.1], // Sian Ka'an
  q5043814: [-106.42039, 31.34265], // Médanos de Samalayuca, by the dunes next to the highway
}

/** Ferries that INEGI has much slower than they are, by ID_TRANS, in km/h. */
export const FERRY_SPEED: Record<number, number> = { 24: 17 } // Cozumel: a bit over an hour, not two

/** Worth adding whatever Wikidata says they are. */
export const WORTH_ADDING: Record<string, Category> = { Q912409: 'beach' } // Isla Contoy

/** On no list. */
export const MISSING: {
  key: string
  name: string
  category: Category
  lon: number
  lat: number
}[] = [{ key: 'e1', name: 'Cenote Ik Kil', category: 'water', lon: -88.5506, lat: 20.6608 }]

/** Collages of a city turn to mush in a small picture, so these use one of its landmarks instead. */
export const PHOTOS: Record<string, string | null> = {
  t170200001: 'Ex Convento Dominico Siglo XVI.jpg', // Tepoztlán
  t040020001: 'Campeche6.jpg', // Campeche
  t120010001: 'La Quebrada in Acapulco, Mexico.jpg', // Acapulco
  t140670001: 'Puerto Vallarta cathedral 1.jpg', // Puerto Vallarta
  t170070001: 'Cuernavaca Palacio Cortes.JPG', // Cuernavaca
  t230050001: 'Skyline cancun mexico. (24209557802).jpg', // Cancún
  t240280001: 'Metropolitan Cathedral - San Luis Potosi - Mexico (32486136258).jpg', // San Luis Potosí
  t310500001: 'Merida-cathedral.jpg', // Mérida
  t080190001: 'ChihuahuaCathFacade1.jpg', // Chihuahua
  t060020001: 'Catedral de Colima.jpg', // Colima
  i8800: null, // Another butterfly sanctuary, by the sign in the photo
}

type Words = [es: string, en: string]
export const DESCRIPTIONS: Record<string, Words> = {
  e1: [
    'Cenote abierto con lianas, cerca de Chichén Itzá',
    'Open cenote with hanging vines, near Chichén Itzá',
  ],
  q559789: [
    'Selva, manglares y playas, Patrimonio de la Humanidad',
    'Jungle, mangroves and beaches, a World Heritage site',
  ],
  q912409: ['Isla de aves con visitas limitadas', 'Bird island with limited visits'],
  t090030001: [
    'Plazas, mercado y la casa de Frida Kahlo',
    'Plazas, a market and the house of Frida Kahlo',
  ],
  z119: [
    'Ciudad maya de la pirámide de Kukulcán, una de las nuevas siete maravillas del mundo',
    'Maya city of the pyramid of Kukulcán, one of the new seven wonders of the world',
  ],
  z39: [
    'Las pirámides del Sol y de la Luna, y la Calzada de los Muertos',
    'The pyramids of the Sun and the Moon, and the Avenue of the Dead',
  ],
  z17: [
    'Ciudad maya en la selva, con la tumba del rey Pakal',
    'Maya city in the jungle, with the tomb of King Pakal',
  ],
  i1730: ['La montaña más alta de México', 'The highest mountain in Mexico'],
  i3316: [
    'Ciudad maya de estilo Puuc, con la pirámide del Adivino',
    'Maya city in the Puuc style, with the Pyramid of the Magician',
  ],
  q610961: [
    'La catedral del Zócalo, que tardó más de dos siglos en construirse',
    'The cathedral on the main square, more than two centuries in the making',
  ],
  i9143: ['El volcán que nació en un maizal en 1943', 'The volcano born in a cornfield in 1943'],
  z5: [
    'Gran ciudad maya en medio de la selva, rival de Tikal',
    'Great Maya city deep in the jungle, rival of Tikal',
  ],
  q20119933: [
    'Isla del Caribe, famosa por el buceo en sus arrecifes',
    'Caribbean island, famous for diving on its reefs',
  ],
  z76: [
    'Capital zapoteca en lo alto de un cerro, junto a Oaxaca',
    'Zapotec capital on a hilltop above Oaxaca',
  ],
  q664059: [
    'La Mujer Dormida, la tercera montaña más alta de México',
    'The Sleeping Woman, the third highest mountain in Mexico',
  ],
  z96: ['Ciudad maya amurallada frente al mar Caribe', 'Walled Maya city by the Caribbean Sea'],
  i9902: [
    'Volcán apagado, vecino del Volcán de Fuego, que sigue activo',
    'Extinct volcano, next to the Volcán de Fuego, which is still active',
  ],
  z68: [
    'Ciudad en la cima de un cerro, con el templo de la Serpiente Emplumada',
    'Hilltop city with the Temple of the Feathered Serpent',
  ],
  z115: [
    'Ciudad de la pirámide de los Nichos y de muchos juegos de pelota',
    'City of the Pyramid of the Niches and many ball courts',
  ],
  m807: [
    'El gran museo de las culturas prehispánicas, con la Piedra del Sol',
    'The great museum of pre-Hispanic cultures, home of the Aztec Sun Stone',
  ],
  q318350: ['El lago más grande de México', 'The largest lake in Mexico'],
  i2804: [
    'Volcán con un lago en el cráter, que hizo erupción en 1982',
    'Volcano with a crater lake that erupted in 1982',
  ],
  m1080: [
    'Palacio de mármol con murales de Rivera, Orozco y Siqueiros',
    'Marble palace with murals by Rivera, Orozco and Siqueiros',
  ],
  z131: ['La última gran capital maya de Yucatán', 'The last great Maya capital of Yucatán'],
  i8800: [
    'Bosque donde millones de mariposas pasan el invierno, de noviembre a marzo',
    'Forest where millions of butterflies spend the winter, from November to March',
  ],
  m2360: [
    'La historia de México en los murales de Diego Rivera',
    'The history of Mexico in the murals of Diego Rivera',
  ],
  i504: ['Volcán con dos lagunas en el cráter', 'Volcano with two lakes in its crater'],
  i3206: [
    'Ciudad maya entre lagunas, con la pirámide de Nohoch Mul',
    'Maya city among lagoons, with the pyramid of Nohoch Mul',
  ],
  z22: [
    'Ciudad de adobe del norte, Patrimonio de la Humanidad',
    'Adobe city of the north, a World Heritage site',
  ],
  z28: [
    'El gran templo de Tenochtitlan, junto al Zócalo',
    'The great temple of Tenochtitlan, next to the main square',
  ],
  m287: [
    'La Casa Azul, donde nació y murió Frida Kahlo',
    'The Blue House, where Frida Kahlo was born and died',
  ],
  q432483: [
    'Desierto y lagunas donde nacen las ballenas grises en invierno',
    'Desert and lagoons where gray whales are born in winter',
  ],
  q1020769: ['Isla del Caribe frente a Cancún', 'Caribbean island off Cancún'],
  z52: ['Capital tolteca, con sus Atlantes de piedra', 'Toltec capital, with its stone warriors'],
  i3768: ['Cañones de la Sierra Tarahumara', 'Canyons in the Sierra Tarahumara'],
  z75: [
    'Palacios zapotecos cubiertos de grecas de piedra',
    'Zapotec palaces covered in stone fretwork',
  ],
  i14331: [
    'Ciudad maya en la selva, a la orilla del río Usumacinta',
    'Maya city in the jungle, on the bank of the Usumacinta River',
  ],
  i18873: [
    'Acueducto del siglo XVI, Patrimonio de la Humanidad',
    '16th-century aqueduct, a World Heritage site',
  ],
  i2568: [
    'Ahuehuete con uno de los troncos más anchos del mundo',
    'Cypress with one of the widest trunks in the world',
  ],
  m478: [
    'La casa del arquitecto, Patrimonio de la Humanidad',
    "The architect's own house, a World Heritage site",
  ],
  i14429: [
    'Castillo donde vivió Maximiliano, hoy Museo Nacional de Historia',
    'Castle where Emperor Maximilian lived, now the National Museum of History',
  ],
  z15: ['Ciudad maya famosa por sus murales', 'Maya city famous for its murals'],
  z20: [
    'Ciudad maya construida sobre un cerro, con siete terrazas',
    'Maya city built up a hillside in seven terraces',
  ],
  z100: [
    'Ciudad olmeca donde se hallaron cabezas colosales',
    'Olmec city where colossal heads were found',
  ],
  i1593: [
    'Volcán apagado con una peña en forma de cofre en la cima',
    'Extinct volcano topped by a rock shaped like a chest',
  ],
  q305419: [
    'Uno de los santuarios católicos más visitados del mundo',
    'One of the most visited Catholic shrines in the world',
  ],
  i1444: ['Volcán apagado entre Tlaxcala y Puebla', 'Extinct volcano between Tlaxcala and Puebla'],
  i10525: [
    'Abismo de donde salen miles de aves al amanecer',
    'Pit cave that thousands of birds leave at dawn',
  ],
  z77: [
    'Ciudad zapoteca con fortaleza, cerca de Mitla',
    'Zapotec city with a fortress, near Mitla',
  ],
  z133: [
    'Ciudad maya con el templo de las Siete Muñecas y un cenote',
    'Maya city with the Temple of the Seven Dolls and a cenote',
  ],
  i17849: ['Rascacielos de 1956 con mirador', '1956 skyscraper with an observation deck'],
  q5853681: [
    'Desierto con bosques de cactus, Patrimonio de la Humanidad',
    'Desert with forests of cactus, a World Heritage site',
  ],
  q15401946: [
    'Chinampa de Xochimilco cubierta de muñecas viejas',
    'Island in the canals of Xochimilco covered in old dolls',
  ],
  z9: [
    'Ciudad maya con el edificio de los Cinco Pisos',
    'Maya city with the Building of the Five Stories',
  ],
  z27: [
    'Pirámide circular que un volcán rodeó de lava',
    'Round pyramid that a volcano surrounded with lava',
  ],
  z106: [
    'Murales prehispánicos que conservan sus colores',
    'Pre-Hispanic murals that keep their colors',
  ],
  i10159: ['Uno de los monolitos más altos del mundo', 'One of the tallest monoliths in the world'],
  i2809: [
    'El río Grijalva entre paredes de cientos de metros',
    'The Grijalva River between walls hundreds of meters high',
  ],
  q1352646: [
    'Lago de Janitzio y otras islas purépechas',
    'Lake of Janitzio and other Purépecha islands',
  ],
  q772613: ['La primera gran ciudad olmeca', 'The first great Olmec city'],
  z4: ['Ciudad maya rodeada por un foso', 'Maya city surrounded by a moat'],
  z123: ['Ciudad maya famosa por su arco', 'Maya city famous for its arch'],
  i2956: ['Cascadas de agua turquesa en la selva', 'Turquoise waterfalls in the jungle'],
  i8244: [
    'Isla del lago de Pátzcuaro, famosa por su Noche de Muertos',
    'Island in Lake Pátzcuaro, famous for its Night of the Dead',
  ],
  q732343: ['Iglesia colonial en Tequixquiac', 'Colonial church in Tequixquiac'],
  i14480: ['Islas deshabitadas con una playa escondida', 'Uninhabited islands with a hidden beach'],
  z129: [
    'Ciudad maya con una fachada de estuco muy bien conservada',
    'Maya city with a beautifully preserved stucco façade',
  ],
  i3081: [
    'Isla maya famosa por sus figurillas de barro',
    'Maya island famous for its clay figurines',
  ],
  z29: [
    'Ciudad hermana de Tenochtitlan, en la Plaza de las Tres Culturas',
    'Twin city of Tenochtitlan, on the Plaza of the Three Cultures',
  ],
  i27647: [
    'Cascadas de piedra y pozas con vista a la sierra',
    'Waterfalls of stone and pools overlooking the mountains',
  ],
  q1968860: [
    'Lagos de muchos colores en la frontera con Guatemala',
    'Lakes of many colors on the border with Guatemala',
  ],
  q3570845: [
    'Parque con ríos subterráneos, animales y espectáculos',
    'Park with underground rivers, animals and shows',
  ],
  i2766: ['Playa nudista de la costa de Oaxaca', 'Clothing-optional beach on the coast of Oaxaca'],
  q5031539: [
    'Cientos de esculturas bajo el mar, que se visitan en lancha o buceando',
    'Hundreds of sculptures under the sea, seen from a boat or diving',
  ],
  z155: ['Pirámides redondas, Patrimonio de la Humanidad', 'Round pyramids, a World Heritage site'],
  z182: [
    'Pirámide en la cima del cerro, sobre Tepoztlán',
    'Pyramid on a mountaintop above Tepoztlán',
  ],
  i146: [
    'Acantilado de Acapulco donde saltan los clavadistas',
    'Cliff in Acapulco where divers jump into the sea',
  ],
  i2955: [
    'Cascada alta en la selva, cerca de Palenque',
    'Tall waterfall in the jungle near Palenque',
  ],
  i3642: ['Una de las cascadas más altas de México', 'One of the tallest waterfalls in Mexico'],
  z80: [
    'La pirámide más grande del mundo por volumen, con una iglesia encima',
    'The largest pyramid in the world by volume, with a church on top',
  ],
  z79: ['Enorme ciudad fortificada en Puebla', 'Huge fortified city in Puebla'],
  z134: ['Ciudad fortificada en un cerro de Zacatecas', 'Fortified city on a hill in Zacatecas'],
  m966: ['La casa donde vivió y murió León Trotsky', 'The house where Leon Trotsky lived and died'],
  i919: [
    'Columnas de basalto y cascadas en Huasca de Ocampo',
    'Basalt columns and waterfalls in Huasca de Ocampo',
  ],
  i869: ['Pozas termales en la ladera de un cañón', 'Hot spring pools on the side of a canyon'],
  i5539: ['Presa en la frontera con Texas', 'Reservoir on the border with Texas'],
  i10633: [
    'Jardín surrealista de Edward James en la selva de Xilitla',
    'Surrealist garden by Edward James in the jungle of Xilitla',
  ],
  q376095: [
    'Canales y chinampas que se recorren en trajinera',
    'Canals and floating gardens, toured on painted boats',
  ],
  i6696: ['Arrecife de coral lleno de vida', 'Coral reef full of life'],
  q4867367: ['Basílica de la Virgen de Zapopan', 'Home of the Virgin of Zapopan'],
  q19601171: ['Bosque de niebla en Tamaulipas', 'Cloud forest in Tamaulipas'],
  q10663658: ['Catedral barroca de cantera', 'Baroque cathedral in pink stone'],
  q3663692: ['Catedral en el centro de Acapulco', 'Cathedral in downtown Acapulco'],
  q134996543: [
    'La franja de playas y hoteles frente al Caribe',
    'The strip of beaches and hotels on the Caribbean',
  ],
  i6695: [
    'Arco de roca donde se juntan el Pacífico y el golfo de California',
    'Rock arch where the Pacific meets the Gulf of California',
  ],
  z78: ['Antigua capital zapoteca', 'Ancient Zapotec capital'],
  z31: ['Zona arqueológica mexica', 'Aztec archaeological site'],
  t180150038: ['Pueblo mágico en una isla de Nayarit', 'Magic town on an island in Nayarit'],
  z116: [
    'Donde se encontró la primera cabeza colosal olmeca',
    'Where the first colossal Olmec head was found',
  ],
  i3203: [
    'Pirámides mayas en la selva, al norte de Bacalar',
    'Maya pyramids in the jungle, north of Bacalar',
  ],
  i8358: ['Volcán que nació en 1759', 'Volcano that was born in 1759'],
  i9365: [
    'Volcán que hizo erupción por última vez en el siglo XIX',
    'Volcano that last erupted in the 19th century',
  ],
  z16: [
    'Ciudad maya sobre un cenote, cerca de Montebello',
    'Maya city above a cenote, near Montebello',
  ],
  m1664: [
    'Biblioteca pública de 1646, considerada la primera de América',
    'Public library from 1646, considered the first in the Americas',
  ],
  i246: ['Grutas con pinturas olmecas', 'Caves with Olmec paintings'],
  i3137: [
    'Ciudad maya de torres que imitan pirámides',
    'Maya city of towers that imitate pyramids',
  ],
  i3270: ['Cenote donde los mayas arrojaban ofrendas', 'Cenote where the Maya threw offerings'],
  q1014974: [
    'Cerro donde, según la tradición, se apareció la Virgen de Guadalupe',
    'Hill where the Virgin of Guadalupe appeared, according to tradition',
  ],
  z3: ['Ciudad maya con un gran friso de estuco', 'Maya city with a large stucco frieze'],
  z6: [
    'Ciudad maya con una puerta en forma de fauces de monstruo',
    'Maya city with a doorway shaped like the jaws of a monster',
  ],
  z109: [
    'Capital de los totonacas, los primeros aliados de Cortés',
    'Capital of the Totonacs, the first allies of Cortés',
  ],
  i13757: [
    'Una de las montañas más altas del norte de México',
    'One of the highest mountains in northern Mexico',
  ],
  q2256382: [
    'Volcán junto al Pico de Orizaba, con el Gran Telescopio Milimétrico en la cima',
    'Volcano next to Pico de Orizaba, with the Large Millimeter Telescope on top',
  ],
  z32: ['Ciudad matlatzinca con un templo redondo', 'Matlatzinca city with a round temple'],
  z99: ['Ciudad maya construida con ladrillos', 'Maya city built with bricks'],
  i668: [
    'Los dos volcanes que se ven desde la Ciudad de México',
    'The two volcanoes that Mexico City sees on a clear day',
  ],
  i3134: [
    'Ciudad maya famosa por su edificio de tres torres',
    'Maya city famous for its building with three towers',
  ],
  i6694: [
    'Bosque de pinos y encinos en lo alto del desierto',
    'Forest of pines and oaks high above the desert',
  ],
  i9809: ['Volcán entre campos de agave azul', 'Volcano above the fields of blue agave'],
  q4847102: ['Cañones y montañas alrededor de Monterrey', 'Canyons and mountains around Monterrey'],
  z10: ['Ciudad maya con un palacio de tres pisos', 'Maya city with a three-story palace'],
  z125: [
    'Grutas habitadas desde hace miles de años',
    'Caves that people have used for thousands of years',
  ],
  m854: [
    'Palacio barroco donde vivió el emperador Iturbide',
    'Baroque palace where Emperor Iturbide lived',
  ],
  i6375: [
    'Bahía llena de islas, visitada por el tiburón ballena',
    'Bay full of islands, visited by whale sharks',
  ],
  i15052: [
    'Montaña en forma de silla de montar, símbolo de Monterrey',
    'Saddle-shaped mountain, the symbol of Monterrey',
  ],
  i15270: [
    'Volcán que sepultó Cuicuilco bajo su lava',
    'Volcano that buried Cuicuilco under its lava',
  ],
  q81291: ['El segundo lago más grande de México', 'The second largest lake in Mexico'],
  q633166: ['Desierto famoso por sus leyendas', 'Desert known for its legends'],
  q2290344: [
    'Uno de los sistemas de cuevas inundadas más largos del mundo',
    'One of the longest flooded cave systems in the world',
  ],
  q1706069: [
    'Catedral de torres amarillas, símbolo de la ciudad',
    'Cathedral with yellow spires, the symbol of the city',
  ],
  q2942237: [
    'Catedral de cantera verde, junto al zócalo',
    'Cathedral of green stone, next to the main square',
  ],
  z45: [
    'Ciudad antigua con rostros olmecas tallados en piedra',
    'Ancient city with Olmec faces carved in stone',
  ],
  z38: ['Pirámide rodeada de serpientes de piedra', 'Pyramid surrounded by stone serpents'],
  z97: ['Puerto maya desde donde se cruzaba a Cozumel', 'Maya port for the crossing to Cozumel'],
  z98: [
    'Ciudad maya con pinturas murales, cerca de la costa',
    'Maya city with murals, near the coast',
  ],
  z124: ['Ciudad maya con un laberinto', 'Maya city with a labyrinth'],
  m767: [
    'Cabezas colosales olmecas y el arte antiguo de Veracruz',
    'Colossal Olmec heads and the ancient art of Veracruz',
  ],
  i41: ['Bosque con un antiguo convento carmelita', 'Forest with an old Carmelite monastery'],
  i5814: [
    'Uno de los cenotes más profundos del mundo',
    'One of the deepest sinkholes in the world',
  ],
  i25369: [
    'Bosque de montaña al norte de la ciudad de Oaxaca',
    'Mountain forest just north of Oaxaca City',
  ],
  q2613127: [
    'Lago entre volcanes, en una región famosa por sus brujos',
    'Lake among volcanoes, in a region famous for its sorcerers',
  ],
  q3457136: [
    'Una de las selvas más grandes de México, hogar del jaguar',
    'One of the largest rainforests in Mexico, home of the jaguar',
  ],
  q3817471: [
    'La montaña más alta de la península de Baja California',
    'The highest mountain on the Baja California peninsula',
  ],
  q4407286: ['Volcán activo cerca de la costa del Golfo', 'Active volcano near the Gulf coast'],
  q5758629: [
    'Una de las catedrales más antiguas de América',
    'One of the oldest cathedrals in the Americas',
  ],
  z178: [
    'Casas de adobe en una cueva, con un granero en forma de olla',
    'Adobe houses in a cave, with a granary shaped like a pot',
  ],
  z61: [
    'Capital purépecha con cinco yácatas, junto al lago de Pátzcuaro',
    'Purépecha capital with five rounded pyramids, by Lake Pátzcuaro',
  ],
  z121: [
    'Pirámide maya con mascarones de estuco, en medio del pueblo',
    'Maya pyramid with stucco masks, in the middle of town',
  ],
  z126: [
    'Edificio maya con hileras de columnas de piedra',
    'Maya building with rows of stone columns',
  ],
  i57: ['Parque de diversiones con montañas rusas', 'Theme park with roller coasters'],
  i418: ['Bosque entre la Ciudad de México y Toluca', 'Forest between Mexico City and Toluca'],
  i2728: [
    'Lagunas y manglares en la costa de Oaxaca',
    'Lagoons and mangroves on the coast of Oaxaca',
  ],
  i13413: ['Una de las grutas más grandes de México', 'One of the largest cave systems in Mexico'],
  q1994735: ['Catedral con torres de unos 70 metros', 'Cathedral with towers about 70 meters tall'],
  q1369633: [
    'Iglesia churrigueresca de cantera rosa',
    'Pink stone church in the ornate Churrigueresque style',
  ],
  q2779092: [
    'Iglesia barroca con el interior cubierto de oro',
    'Baroque church with an interior covered in gold',
  ],
  q2344525: ['Tres volcanes en medio del desierto', 'Three volcanoes in the middle of the desert'],
  q2942252: [
    'Catedral barroca con la fachada labrada en cantera rosa',
    'Baroque cathedral with a carved façade of pink stone',
  ],
  z12: [
    'Edificio maya con una puerta en forma de fauces',
    'Maya building with a doorway shaped like a great mouth',
  ],
  z62: ['Relieves olmecas en las rocas de un cerro', 'Olmec carvings on the rocks of a hill'],
  z110: ['Pirámide en la plaza del pueblo', 'Pyramid in the town square'],
  m442: [
    'Edificio de piedra volcánica que Diego Rivera ideó para su colección',
    'Volcanic stone building that Diego Rivera designed for his collection',
  ],
  m462: ['Artes decorativas y diseño', 'Decorative arts and design'],
  i60: ['La montaña más alta de la Ciudad de México', 'The highest mountain in Mexico City'],
  i2815: [
    'La presa de Chicoasén, una de las más altas de América',
    'The Chicoasén dam, one of the tallest in the Americas',
  ],
  i6404: [
    'Bosque con cóndores y el Observatorio Astronómico Nacional',
    'Forest with condors and the National Astronomical Observatory',
  ],
  i18010: [
    'El pueblo más importante del valle antes de Monte Albán',
    'The leading town of the valley before Monte Albán',
  ],
  z94: ["Ciudad maya junto a las lagunas de Sian Ka'an", "Maya city by the lagoons of Sian Ka'an"],
  i331: ['Lagunas entre bosques, cerca de Cuernavaca', 'Lagoons among forests, near Cuernavaca'],
  i3268: [
    'Gruta con ofrendas mayas, cerca de Chichén Itzá',
    'Cave with Maya offerings, near Chichén Itzá',
  ],
  i13192: [
    'Cerro con la estatua monumental de Cristo Rey',
    'Hill with the monumental statue of Christ the King',
  ],
  i14432: ['Zoológico en el Bosque de Chapultepec', 'Zoo in Chapultepec Park'],
  m804: ['Pintura europea en un palacio neoclásico', 'European painting in a neoclassical palace'],
  m797: [
    'Palacio virreinal con una cabeza de serpiente azteca en la esquina',
    'Colonial palace with an Aztec serpent head in its corner',
  ],
  z42: ['Pirámide azteca con su templo reconstruido', 'Aztec pyramid with its temple rebuilt'],
}

/** Cities worth a trip that have no title. The words after the state are added by simplify.ts. */
export const CITIES: Record<string, [name: string, category: Category]> = {
  '310500001': ['Mérida', 'history'],
  '140390001': ['Guadalajara', 'history'],
  '190390001': ['Monterrey', 'history'],
  '240280001': ['San Luis Potosí', 'history'],
  '100050001': ['Durango', 'history'],
  '080190001': ['Chihuahua', 'history'],
  '010010001': ['Aguascalientes', 'history'],
  '300870001': ['Xalapa', 'history'],
  '301930001': ['Veracruz', 'history'],
  '170070001': ['Cuernavaca', 'history'],
  '090030001': ['Coyoacán', 'history'],
  '290330001': ['Tlaxcala', 'history'],
  '050300001': ['Saltillo', 'history'],
  '060020001': ['Colima', 'history'],
  '140300001': ['Chapala', 'water'],
  '020010001': ['Ensenada', 'beach'],
  '020050001': ['Rosarito', 'beach'],
  '020070001': ['San Felipe', 'beach'],
  '030030001': ['La Paz', 'beach'],
  '030080001': ['San José del Cabo', 'beach'],
  '030080054': ['Cabo San Lucas', 'beach'],
  '060070001': ['Manzanillo', 'beach'],
  '120010001': ['Acapulco', 'beach'],
  '140670001': ['Puerto Vallarta', 'beach'],
  '140220006': ['Barra de Navidad', 'beach'],
  '180200013': ['Bucerías', 'beach'],
  '203180009': ['Puerto Escondido', 'beach'],
  '204130078': ['Huatulco', 'beach'],
  '230050001': ['Cancún', 'beach'],
  '230080001': ['Playa del Carmen', 'beach'],
  '230110001': ['Puerto Morelos', 'beach'],
  '230040053': ['Mahahual', 'beach'],
  '250120001': ['Mazatlán', 'beach'],
  '260300137': ['Bahía de Kino', 'beach'],
  '260480001': ['Puerto Peñasco', 'beach'],
  '310590001': ['Progreso', 'beach'],
  '020010114': ['Valle de Guadalupe', 'nature'],
}

/** What to say about each kind of city, before the name of its state. */
export const CITY_WORDS: Partial<Record<Category, Words>> = {
  history: ['Ciudad con centro histórico, en', 'City with a historic center, in'],
  beach: ['Ciudad de playa, en', 'Beach town in'],
  water: ['Pueblo a la orilla del lago, en', 'Lakeside town in'],
  nature: ['Viñedos y restaurantes, en', 'Vineyards and restaurants in'],
}
