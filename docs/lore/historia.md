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
| `Humans` | **La Concordia de Hierro** (*Iron Concord*) | Gran Ciudadela del Alba | Su reino se sostiene con hierro templado en Éter. Sin él, sus murallas caen. Luchan por **proteger** a su pueblo. |
| `Orcs` | **Los Clanes Cenicientos** (*Ashen Clans*) | Cañón de Bloodgorge | Los dejaron fuera de la Concordia y los desterraron a las tierras de ceniza. Luchan por **reparar** una injusticia antigua. |
| `Undead` | **El Dominio Pálido** (*Pale Dominion*) | Necrópolis de Obsidiana | Sus muertos siguen en pie gracias al Éter. Si se apaga, sus antepasados se deshacen en polvo. Luchan por **no desaparecer**. |
| `NightElves` | **Los Guardianes Verdes** (*Verdant Wardens*) | Fuente de Aurelia | Creen que el Motor es una herida en el mundo. Luchan por **apagarlo** y dejar que el Éter sane. |

Con la configuración actual, el enemigo es el **Dominio Pálido**. Si el jugador elige el Dominio, el enemigo pasa a ser la **Concordia de Hierro**. La historia funciona en los dos casos porque el Trono Hueco está bajo la ciudadela final, sea quien sea su dueño.

## 4. Personajes recurrentes

- **Ysolde Marrow, la última Guardiana de la Concordia** (narradora). Archivera del Motor, neutral, a la que nadie hace caso. Abre y cierra cada acto. Es la primera en sospechar que el Éter no se apaga, sino que se lo están llevando.
- **El héroe del jugador.** Habla en primera persona en los momentos clave. Usa los héroes que ya existen:
  - *King Halric*: el deber de un rey que ve morir de hambre a su pueblo.
  - *Paladin Aldric*: la fe puesta a prueba.
  - *Archmage Vessaran*: el estudioso que comprende el Motor.
  - *Farseer Korvath*: el visionario que vio la Atenuación en sueños.
- **El soberano enemigo**, que solo aparece en cartas y apariciones hasta el final:
  - **Hierarca Morvane del Dominio Pálido**, si el enemigo es el Dominio. Fue el último firmante vivo de la Concordia y se niega a morir dos veces.
  - **Reina Regente Ilsabet de la Concordia de Hierro**, si el enemigo es la Concordia. Decidió que, para salvar a su pueblo, el resto del mundo puede secarse.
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

- **Punto 2 (ritmo):** hecho. Ver la sección 8.
- **Punto 3 (presentación):** hecho. Ver la sección 9.
- **Revisión de nombres heredados:** hecha en los puntos 2 y 3 (secciones 8 y 9).

## 8. Ritmo de campaña (punto 2)

Los valores están en `src/campaign/CampaignPacing.ts`.

- **Menos recursos por turno:** cada provincia paga el 60 % de su oro, madera y piedra base, y el 75 % de su gloria. Los edificios pagan su bonificación completa, así que construir pesa más que conquistar.
- **Pacificación:** una provincia recién conquistada no paga nada durante 2 turnos. El botín de captura baja de ×2 a ×1 de su ingreso.
- **Más turnos:** los actos de la historia abren el mapa por fases. Las provincias del acto II no se pueden atacar antes del turno 8, ni las del acto III antes del turno 16. Además, hace falta haber ganado el acto anterior. Al abrirse un acto, aparece su texto de apertura.
- **Enemigo más paciente:** la probabilidad de contraataque sube de `0,15 + 0,02 × turno` hasta un máximo de 0,5 (antes era `0,20 + 0,04 × turno`, con máximo 0,6). La fuerza del atacante crece un 2 % por turno (antes, un 4 %).
- **Las decisiones vuelven:** la partida guarda cada elección de los dilemas. Algunas abren un suceso posterior, que tiene un 50 % de probabilidad de ocupar el dilema del turno hasta que se responde:

| Elección previa | Suceso posterior |
| --- | --- |
| Contratar a los mercenarios (`merc_hire`) | Tavan Greaves reclama su deuda: pagarle o dejar que se marche. |
| Expulsar a los mercenarios (`merc_drive`) | Tavan vuelve con el enemigo: negociar o tenderle una emboscada. |
| Imponer el orden por el hierro (`tax_iron`) | Brasas en el corazón del reino: guarnición o dos turnos sin tributo de la capital. |
| Rebajar los tributos (`tax_relief`) | El corazón del reino lo recuerda: llegan voluntarios. |
| Saquear la cripta (`crypt_plunder`) | El relicario vacío: entregárselo a Ysolde o venderlo. |

Las partidas guardadas antes de este cambio siguen cargando: empiezan en el acto I y sin decisiones registradas.

### Nombres renombrados

| Antes | Ahora |
| --- | --- |
| Sunstrider Heartland | Dawnmere Heartland (el id `p_sunstrider` no cambia) |
| Ancient of Wind | Galewood Roost |
| Halls of the Dead / Black Citadel | Ossuary Halls / Ebon Sepulchre |
| Tree of Ages / Tree of Eternity | Elder Bough / Evergrove Crown |
| Moonwell Sanctuary | Moonmere Sanctuary |
| Shadowmeld | Shade-veil |
| Night Elves (texto visible) | Verdant Wardens |
| Sunfont, Kragor Ironscream, Malcorion, World Tree | Lumen Font, Kragor Ashmaw, Vorlach the Unmade, Elderglen Root |

Los nombres de unidades que seguían pendientes se cambiaron en el punto 3 (sección 9).

## 9. Presentación de la campaña (punto 3)

El texto vive en `src/campaign/story/Chronicle.ts`. La lógica de estado está en `WorldCampaignManager`, y las ventanas en `WorldCampaignUI`.

- **Prólogo:** al abrir una campaña nueva se muestra el prólogo de la dinastía elegida: la premisa del mundo, su prólogo y su causa. Se muestra una sola vez (`prologueSeen`). Las partidas guardadas antes de este cambio lo dan por visto si ya pasaron del primer turno.
- **Crónica entre turnos:** al terminar cada turno, Ysolde Marrow escribe una página en pasado. Cuenta el tributo recaudado y los actos cerrados (con su texto de cierre). También cuenta el acto que se abre, el presagio nuevo o el que sigue activo, y la provincia atacada, si la hay. Un acto se cierra la primera vez que el jugador controla todas sus provincias (`actsClosed`, que se guarda en la partida).
- **El Trono Hueco:** cuando el jugador toma la Ciudadela Asolada (`p_blighted_citadel`), el dilema del turno pasa a ser la decisión final. *Romper el trono* da +250 de Gloria de Guerra. *Reclamar el trono* da +600 de oro, pero la Atenuación continúa. La elección queda guardada (`finalChoice`) y se muestra el epílogo. Una elección final que llegue sin que el dilema esté abierto se ignora.
- **Presagios de la Atenuación:** los cuatro presagios conservan su id y su efecto, pero cambian de nombre y de texto.

| Id | Antes | Ahora |
| --- | --- | --- |
| `omen_harvest` | Bountiful Harvest | Aether Swell |
| `omen_bloodmoon` | Blood Moon Convergence | The Hollow Hunger |
| `omen_solar` | Solar Flare | The Concord Remembered |
| `omen_blizzard` | Howling Frostwinds | The Grey Frost |

- **Ventanas sin `alert`:** los resultados de batallas automáticas, de los dilemas y del fin de turno aparecen en la ventana de crónica, que se construye con `textContent`. Los textos del dilema se escapan con `escapeHtml`.

### Tramas de capítulo reescritas

Los capítulos de `src/config/Scenarios.ts` seguían paso a paso la campaña de otro juego conocido. Ahora cuentan la historia del Vael:

| Capítulo | Antes | Ahora |
| --- | --- | --- |
| `human_ch1` | Bandidos y la plaga en Millbrook | Las forjas frías: hambre y exploradores del Dominio Pálido |
| `human_ch2` | Emberpeak & Blight (criptas de la plaga) | The Grey Foothills: un sifón de Éter que seca la tierra |
| `human_ch3` | Escolta del rey | Lord Halric, enviado de la reina regente Ilsabet |
| `human_ch4` | The Culling of Graywater | The Siphon of Saltmere: romper el sifón de Morvane |
| `undead_ch1` | La espada maldita y el soberano pálido | Los muertos de la Necrópolis se desmoronan y Caelen busca Éter |
| `undead_ch2` | La urna del rey liche | The Concord Seal: el sello de Morvane como firmante del Concordato |
| `undead_ch3` | La caída de Dawnspire y la Lumen Font | The Font of Aurelia, el último manantial de Éter |
| `orc_ch1` | Desembarco en la costa roja | The Drums Answer: los Clanes Cenicientos salen de la ceniza |
| `orc_ch2` | Leña de Thornwood y el clan Bloodfury | The Leyline Road: las piedras guía hacia la Meseta de Stormforge |
| `orc_ch3` | The Crimson Chalice (sangre del caos) | The Sealed Cache: el Éter que las coronas negaron a los clanes |
| `ne_ch1` | Invasores en el bosque | Los Guardianes avisaron del Motor y nadie escuchó |
| `ne_ch2` | El cuerno y la Legión del Vacío | The Sleeping Roots: los sifones secan las raíces |
| `ne_ch3` | La batalla de Mount Solis | Silencing the Engine: aguantar en la Meseta mientras se apaga el Motor |

Además, Arch-Lich Malakor pasa a ser el jerarca Morvane, Graywater pasa a ser Saltmere, Rimefang pasa a ser Gravefrost y la ciudad goblin Bilgewater pasa a ser Brassport.

### Unidades renombradas

| Antes | Ahora |
| --- | --- |
| Hippogryph / Hippogryph Rider | Thornwing / Thornwing Rider |
| Gryphon / Gryphon Aviary | Stormwing / Stormwing Eyrie |
| Frost Wyrm | Rime Drake |
| Meat Wagon | Carrion Cart |
| Blademaster | Ashblade |
| Farseer | Stormseer |
| Lich / Arch-Lich | Rimecaller / High Rimecaller |
| Death Knight | Grave Knight |
| Archmage | Aethermage |
| Brewmaster | Caskwarden |
| Huntress | Moonstalker |
| Dryad | Briarkin |
| Glaive Thrower | Bough Ballista |
| Wyvern / Wyvern Rider | Ashwing / Ashwing Rider |
| Chimera | Twinmaw |
| Gargoyle | Stoneshrike |
| Flying Machine | Aether Skiff |
| Spirit Wolf | Totem Wolf |
| Abomination | Fleshhulk |
| Entangled Gold Mine | Rooted Gold Mine |
| Goblin (Merchant, Sapper, Shredder, Rocketeer…) | Gearling (Merchant, Sapper, Shredder, Rocketeer…) |
| Goblin Laboratory / Goblin Zeppelin | Gearling Workshop / Gearling Airship |
| Fountain of Health / Fountain of Mana | Wellspring of Vigor / Wellspring of Aether |

Los ids que se guardan en partidas y mapas (`unit_gryphon`, `hero_farseer`, `goblin_merchant`, el tipo de ciudad-estado `goblin`, etc.) no cambian. Tampoco cambian las claves en minúsculas de costes, texturas y retratos. `Game.getUnitCost` traduce cada nombre nuevo a su clave antigua (`RENAMED_UNIT_COST_KEYS`), así que cada unidad mantiene su coste y su tiempo de entrenamiento.
