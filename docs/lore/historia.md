# Iron & Aether: Dynasties — Biblia de la historia

> Tono: épico y serio. Narra una cronista neutral. Cada dinastía tiene su prólogo y su motivo para luchar.
> Fuente de datos para el juego: `src/campaign/story/Lore.ts` (los textos que se muestran en pantalla están en inglés).

## 1. El mundo: el Vael y el Éter

El **Vael** es una tierra de llanuras, bosques antiguos y montañas de hierro. Bajo ella corre el **Éter**, un río de poder que asoma por las *líneas ley*. Con el Éter se templa el hierro que sostiene las murallas, maduran las cosechas, los magos lanzan hechizos, y algunos, en su desesperación, retienen a sus muertos.

Hace cuatrocientos años, cuatro dinastías que se desangraban por el Éter firmaron la **Concordia de las Cuatro Coronas**. En la meseta de Stormforge levantaron el **Motor de la Concordia** (la *Arcane Leyline Spire* del mapa), una aguja de hierro y cristal que reparte el Éter a partes iguales. Desde entonces ha habido cuatro siglos de paz armada.

## 2. El conflicto: la Atenuación

Desde hace tres inviernos el Éter **se apaga**. Las cosechas fallan, las forjas se enfrían y las torres de vigía se quedan a oscuras. Los cronistas lo llaman **la Atenuación**. Cada dinastía culpa a las demás, y la Concordia se rompe en una sola noche.

La versión oficial es que el Motor está muriendo y que solo sobrevivirá quien controle las líneas ley.
La verdad, que se descubre en el Acto III, es que el Motor no muere: **alguien lo está vaciando**. Bajo la ciudadela final hay un trono antiguo, el **Trono Hueco**, que absorbe el Éter de todo el Vael. Quien se sienta en él gana un poder inmenso mientras el mundo se seca. El soberano de la dinastía enemiga ya está sentado en él.

## 3. Las cuatro dinastías

| Facción (id interno) | Dinastía | Sede | Por qué lucha |
| --- | --- | --- | --- |
| `Humans` | **La Corona del Alba** | Gran Ciudadela del Alba | Su reino se sostiene con hierro templado en Éter. Sin él, sus murallas caen. Luchan por **proteger** a su pueblo. |
| `Orcs` | **Los Clanes Cenicientos** | Cañón de Bloodgorge | Los dejaron fuera de la Concordia y los desterraron a las tierras de ceniza. Luchan por **reparar** una injusticia antigua. |
| `Undead` | **El Sínodo Pálido** | Necrópolis de Obsidiana | Sus muertos siguen en pie gracias al Éter. Si se apaga, sus antepasados se deshacen en polvo. Luchan por **no desaparecer**. |
| `NightElves` | **Los Guardianes de la Luna** | Fuente de Aurelia | Creen que el Motor es una herida en el mundo. Luchan por **apagarlo** y dejar que el Éter sane. |

Con la configuración actual, el enemigo es el **Sínodo Pálido**. Si el jugador elige el Sínodo, el enemigo pasa a ser la **Corona del Alba**. La historia funciona en los dos casos porque el Trono Hueco está bajo la ciudadela final, sea quien sea su dueño.

## 4. Personajes recurrentes

- **Ysolde Marrow, la última Guardiana de la Concordia** (narradora). Archivera del Motor, neutral, a la que nadie hace caso. Abre y cierra cada acto. Es la primera en sospechar que el Éter no se apaga, sino que se lo están llevando.
- **El héroe del jugador.** Habla en primera persona en los momentos clave. Usa los héroes que ya existen:
  - *King Halric*: el deber de un rey que ve morir de hambre a su pueblo.
  - *Paladin Aldric*: la fe puesta a prueba.
  - *Archmage Vessaran*: el estudioso que comprende el Motor.
  - *Farseer Korvath*: el visionario que vio la Atenuación en sueños.
- **El soberano enemigo**, que solo aparece en cartas y apariciones hasta el final:
  - **Hierarca Morvane del Sínodo Pálido**, si el enemigo es el Sínodo. Fue el último firmante vivo de la Concordia y se niega a morir dos veces.
  - **Reina Regente Ilsabet de la Corona del Alba**, si el enemigo es la Corona. Decidió que, para salvar a su pueblo, el resto del mundo puede secarse.
- **Tavan Greaves, capitán mercenario.** Vende su espada al mejor postor. Enlaza con el dilema existente *Rogue Mercenary Enclave*. Puede ser aliado o traidor según las decisiones del jugador.

## 5. Estructura en tres actos

Cada acto agrupa provincias del mapa actual. El ritmo es más lento a propósito: más turnos por acto y menos recursos por turno (eso se hace en el punto 2 del rediseño).

### Acto I — «La Atenuación» (provincias fronterizas)
`p_ancient_grove` (Ancient Moon-Grove) · `p_shadowmire` (Shadowmire Marshes)

Empieza la guerra. El jugador defiende su tierra natal y toma las dos fronteras más cercanas. Ysolde llega pidiendo audiencia con un mapa de las líneas ley que nadie quiere mirar.
**Gancho de cierre:** en la marisma hay cadáveres a los que les han arrancado el Éter, y la herida no es natural.

### Acto II — «La Guerra de las Líneas Ley» (el corazón del Vael)
`p_stormforge` (Stormforge Plateau) · `p_bloodgorge` (Bloodgorge Canyon) · `p_serpent_isle` (Serpent's Reef) · `p_frostpeak` (Frostpeak Highlands)

La lucha se centra en el Motor. Al tomar Stormforge, el héroe ve con sus propios ojos que el Motor sigue funcionando y que su flujo va hacia el este. Aparece Tavan Greaves, y su lealtad depende del jugador.
**Gancho de cierre:** Ysolde descifra el destino del flujo: un trono bajo la ciudadela enemiga.

### Acto III — «El Trono Hueco» (el bastión enemigo)
`p_dragonreach` (Dragonreach Caldera) · `p_grimhold` (Grimhold Bastion) · `p_emerald_sanctuary` (Emerald Sanctuary) · `p_blighted_citadel` (Obsidian Necropolis)

El asedio final. El soberano enemigo habla por fin con el jugador y le ofrece compartir el Trono.
**Decisión final** (se conecta con el sistema de dilemas en el punto 3):
- **Romper el Trono:** el Éter vuelve al Vael y se puede forjar una nueva Concordia. Es la victoria que cuesta el poder.
- **Ocupar el Trono:** se logra el dominio total, pero la Atenuación sigue. Es un final amargo que Ysolde registra sin juzgar.

## 6. Reglas de estilo para los textos del juego

- Frases cortas y graves; nada de chistes ni guiños al jugador.
- Ningún bando es malvado sin motivo: cada soberano cree que salva a los suyos.
- Ysolde narra en pasado, como una crónica («Aquel invierno, las forjas de Ironcrag se apagaron…»). Los héroes hablan en presente.
- Todos los nombres son originales. No se toman nombres, personajes ni lugares de otros juegos.

## 7. Pendiente para los siguientes pasos

- **Punto 2 (ritmo):** turnos objetivo por acto y reducción de ingresos.
- **Punto 3 (presentación):** pantallas de crónica entre turnos, prólogo por dinastía, la decisión final como dilema, y presagios reescritos con el lenguaje de la Atenuación.
- **Revisión de nombres heredados:** algunos nombres que ya existen en el código se parecen demasiado a los de otro juego conocido. Son *Sunstrider* (provincia), *Ancient of Wind*, *Halls of the Dead*, *Tree of Ages*, *Tree of Eternity*, y *Night Elves* como etiqueta visible. Conviene cambiarlos por nombres propios del Vael. Los ids internos (`NightElves`, etc.) pueden quedarse.
