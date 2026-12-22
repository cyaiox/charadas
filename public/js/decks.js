const DESCRIBE = "Den pistas sin decir la palabra.";
const MIME = "Actúenla sin hablar.";
const HUM = "Tarareen la melodía, sin cantar la letra.";

export const DECKS = [
  {
    name: "Animales",
    rule: DESCRIBE,
    words: [
      "Elefante", "Jirafa", "Pingüino", "Canguro", "Cocodrilo", "Perezoso", "Guacamaya", "Llama", "Pulpo", "Tiburón",
      "Ballena", "Delfín", "Mono", "León", "Tigre", "Oso polar", "Oso panda", "Camello", "Hipopótamo", "Rinoceronte",
      "Cebra", "Murciélago", "Búho", "Colibrí", "Pavo real", "Flamenco", "Gallina", "Vaca", "Cerdo", "Oveja",
      "Cabra", "Burro", "Caballo", "Conejo", "Ardilla", "Mapache", "Zorro", "Lobo", "Tortuga", "Iguana",
      "Serpiente", "Rana", "Caracol", "Mariposa", "Abeja", "Hormiga", "Mosquito", "Cucaracha", "Araña", "Escorpión",
      "Medusa", "Cangrejo", "Caballito de mar", "Carpincho", "Oso hormiguero", "Tucán",
    ],
  },
  {
    name: "Comida",
    rule: DESCRIBE,
    words: [
      "Arepa", "Empanada", "Tacos", "Ceviche", "Asado", "Sushi", "Pizza", "Hamburguesa", "Papas fritas", "Lasaña",
      "Espagueti", "Guacamole", "Tamal", "Paella", "Tortilla de papas", "Sopa", "Ensalada", "Huevo frito", "Pan con mantequilla", "Queso",
      "Aguacate", "Sandía", "Piña", "Mango", "Coco", "Plátano", "Fresa", "Limón", "Maíz", "Cebolla",
      "Ajo", "Zanahoria", "Tomate", "Champiñones", "Chocolate", "Helado", "Flan", "Churros", "Alfajor", "Dulce de leche",
      "Tres leches", "Gelatina", "Torta de cumpleaños", "Palomitas de maíz", "Chicle", "Algodón de azúcar", "Café con leche", "Mate", "Limonada", "Miel",
      "Picante", "Galletas", "Dona", "Perro caliente",
    ],
  },
  {
    name: "Películas",
    rule: DESCRIBE,
    words: [
      "Titanic", "El rey león", "Tiburón", "Harry Potter", "El señor de los anillos", "Matrix", "Avatar", "Rocky", "El padrino", "Shrek",
      "Buscando a Nemo", "Toy Story", "Coco", "Encanto", "Frozen", "La sirenita", "Aladín", "La bella y la bestia", "Jurassic Park", "Star Wars",
      "Volver al futuro", "Indiana Jones", "Mi pobre angelito", "Karate Kid", "El exorcista", "Eso", "El conjuro", "Los juegos del hambre", "Crepúsculo", "Rápidos y furiosos",
      "Misión imposible", "Piratas del Caribe", "Gladiador", "Forrest Gump", "Náufrago", "E.T.", "King Kong", "Godzilla", "Batman", "El Hombre Araña",
      "Barbie", "Oppenheimer", "Los Cazafantasmas", "Hombres de negro", "Intensamente", "Los Increíbles", "Ratatouille", "Up", "El laberinto del fauno", "Relatos salvajes",
      "Roma", "La máscara", "Mary Poppins", "El mago de Oz",
    ],
  },
  {
    name: "Mímica",
    rule: MIME,
    words: [
      "Cepillarse los dientes", "Cambiar un pañal", "Andar en bicicleta", "Pescar", "Planchar", "Bailar salsa", "Bailar tango", "Tocar la guitarra", "Tocar la batería", "Dirigir una orquesta",
      "Hacer una pizza", "Batir huevos", "Pelar una banana", "Comer espagueti", "Tomar sopa caliente", "Lavar los platos", "Barrer", "Colgar la ropa", "Pintar una pared", "Clavar un clavo",
      "Escalar una montaña", "Nadar", "Surfear", "Esquiar", "Boxear", "Hacer yoga", "Levantar pesas", "Saltar la cuerda", "Patear un penal", "Jugar al tenis",
      "Jugar al boliche", "Remar", "Volar una cometa", "Paracaidismo", "Caminar en la luna", "Cuerda floja", "Tomarse una selfie", "Buscar señal", "Estacionar el auto", "Perder el autobús",
      "Quedarse dormido", "Roncar", "Estornudar", "Pisar un chicle", "Matar un mosquito", "Llorar con una película", "Pedir matrimonio", "Soplar las velas", "Romper una piñata", "Abrir un regalo feo",
      "Ponerse los lentes de contacto", "Afeitarse", "Maquillarse", "Ordeñar una vaca",
    ],
  },
  {
    name: "Famosos",
    rule: DESCRIBE,
    words: [
      "Shakira", "Lionel Messi", "Diego Maradona", "Pelé", "Cristiano Ronaldo", "Frida Kahlo", "Bad Bunny", "Karol G", "Ricky Martin", "Luis Miguel",
      "Juan Gabriel", "Celia Cruz", "Selena", "Chayanne", "Daddy Yankee", "Rubén Blades", "Juan Luis Guerra", "Cantinflas", "Chespirito", "Sofía Vergara",
      "Salma Hayek", "Pedro Pascal", "Guillermo del Toro", "Gabriel García Márquez", "Simón Bolívar", "Pablo Neruda", "Jorge Luis Borges", "Albert Einstein", "Isaac Newton", "Marie Curie",
      "Leonardo da Vinci", "Pablo Picasso", "Vincent van Gogh", "Salvador Dalí", "Cleopatra", "Napoleón", "Cristóbal Colón", "Michael Jackson", "Madonna", "Elvis Presley",
      "Freddie Mercury", "Beyoncé", "Taylor Swift", "Lady Gaga", "Charles Chaplin", "Marilyn Monroe", "Bruce Lee", "Mozart", "Beethoven", "Shakespeare",
      "Usain Bolt", "Rafael Nadal", "Serena Williams", "Michael Jordan",
    ],
  },
  {
    name: "Canciones",
    rule: HUM,
    words: [
      "Despacito", "La bamba", "Bésame mucho", "Cielito lindo", "Macarena", "La camisa negra", "Waka Waka", "Vivir mi vida", "Gasolina", "Bailando",
      "Suavemente", "Pedro Navaja", "Oye cómo va", "El rey", "Color esperanza", "De música ligera", "Rayando el sol", "Burbujas de amor", "Ojalá que llueva café", "La vida es un carnaval",
      "Cali pachanguero", "Caballo viejo", "Alma llanera", "Obsesión", "Danza kuduro", "Feliz Navidad", "Las mañanitas", "La cucaracha", "Estrellita, ¿dónde estás?", "Los pollitos dicen",
      "Noche de paz", "Cumpleaños feliz", "Guantanamera", "Bidi bidi bom bom", "Hips Don't Lie", "Livin' la vida loca", "Thriller", "Billie Jean", "We Will Rock You", "Bohemian Rhapsody",
      "Hey Jude", "Let It Be", "Imagine", "Hotel California", "Eye of the Tiger", "My Heart Will Go On", "Gangnam Style", "Baby Shark", "Dancing Queen", "Seven Nation Army",
      "Himno a la alegría", "Marcha nupcial",
    ],
  },
  {
    name: "Oficios",
    rule: DESCRIBE,
    words: [
      "Bombero", "Astronauta", "Dentista", "Cirujano", "Enfermera", "Veterinario", "Maestra", "Panadero", "Carnicero", "Chef",
      "Mesero", "Barista", "Peluquero", "Carpintero", "Plomero", "Electricista", "Albañil", "Arquitecto", "Jardinero", "Agricultor",
      "Pescador", "Marinero", "Piloto", "Azafata", "Taxista", "Camionero", "Policía", "Detective", "Juez", "Abogado",
      "Contador", "Cajero", "Bibliotecario", "Periodista", "Fotógrafo", "Actor", "Payaso", "Mago", "Bailarina", "Cantante",
      "DJ", "Director de cine", "Escritor", "Pintor", "Tatuador", "Sastre", "Zapatero", "Relojero", "Cartero", "Salvavidas",
      "Árbitro", "Entrenador", "Científico", "Programador", "Torero", "Mariachi",
    ],
  },
  {
    name: "Lugares",
    rule: DESCRIBE,
    words: [
      "Machu Picchu", "Torre Eiffel", "Salto Ángel", "Cataratas del Iguazú", "Islas Galápagos", "Río de Janeiro", "Buenos Aires", "Ciudad de México", "Caracas", "Bogotá",
      "Cartagena", "La Habana", "Cancún", "Patagonia", "Amazonas", "Desierto de Atacama", "Salar de Uyuni", "Isla de Pascua", "Chichén Itzá", "Canal de Panamá",
      "Nueva York", "Las Vegas", "Hollywood", "Gran Cañón", "Miami", "Disney World", "Londres", "Venecia", "Roma", "Barcelona",
      "Pisa", "Grecia", "Egipto", "Muralla China", "Tokio", "India", "Australia", "Hawái", "Alaska", "Polo Norte",
      "La Luna", "El Everest", "El Vaticano", "Playa", "Aeropuerto", "Hospital", "Supermercado", "Gimnasio", "Cementerio", "Zoológico",
      "Biblioteca", "Estadio de fútbol", "Parque de diversiones", "Cine",
    ],
  },
];
