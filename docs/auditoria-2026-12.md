# Auditoría completa — Iron & Aether: Dynasties

- **Fecha:** 13-12-2026
- **Base:** `origin/main` 4739296 (tras fusionar el bloque 4, PR #16)
- **Alcance:** todo `src/` (139 archivos TS, unas 55 000 líneas), configuración de build, dependencias y assets.
- **Método:** revisión por áreas: simulación y determinismo; UI y arquitectura; IA, campaña, editor, 3D y audio; red y seguridad. Cada hallazgo crítico se ha comprobado a mano en el código. Las rutas y líneas corresponden a ese commit.

---

## 1. Resumen ejecutivo

| Área | Estado | Comentario |
|---|---|---|
| Build / tipos / tests | ✅ Bueno | `tsc` limpio, 207/207 tests, sin `@ts-ignore` ni TODO, `pnpm audit` sin vulnerabilidades, CI + CodeQL |
| Seguridad (XSS, paquetes) | ✅ Bueno | Chat, nombres y replays escapados (`escapeHtml`, `safeColor`); `PacketGuard` valida tipos y longitudes |
| Corrección de la simulación | 🔴 Malo | Varios **IDs de tipo de unidad equivocados**, una lista de "es edificio" distinta en cada archivo y reutilización de IDs de entidad sin limpiar |
| Estado entre partidas | 🔴 Malo | `startGame` no reinicia gran parte del estado. Reiniciar o pasar al siguiente capítulo arrastra recursos, colas, mejoras y la bandera de conquista |
| Multijugador | 🟠 Parcial | El transporte y el lockstep ya funcionan, pero solo 4 tipos de orden pasan por él y el invitado apenas controla su facción. **No está listo para anunciar** |
| Determinismo | 🟠 Parcial | Quedan `Date.now()` en el estado de simulación, efectos cosméticos que consumen el RNG de la simulación y órdenes de la UI que escriben en el ECS |
| Rendimiento | 🟠 Mejorable | ~180 bucles completos sobre `MAX_ENTITIES` (10 000), varios por tick o por impacto; la UI recorre todo cada frame |
| Arquitectura | 🟠 Mejorable | Archivos-dios (`main.ts` 2807, `RenderSystem` 2893, `CombatSystem` 2709, `AIDirector` 2190); 18 imports circulares de `Game` |
| Assets / bundle | 🟡 Menor | 48 rutas de imagen inexistentes (404); three.js (~600 KB) se carga siempre |

### Métricas

- **Tipado:** 125 `any` fuera de tests (40 en `CombatSystem`). Ningún `@ts-ignore`.
- **Listeners:** 229 `addEventListener` frente a 6 `removeEventListener`.
- **DOM:** 65 `getElementById(...)!` con aserción no nula.
- **Escritura directa en el estado del juego desde la UI:** unas 320 llamadas directas a managers y unas 106 escrituras en los arrays del ECS. `issueOrder` solo tiene 6 llamadas.
- **Bucles completos:** unos 180 `for (i < MAX_ENTITIES)` (AIDirector 62, AbilityExecutor 37, Game 20…). Solo `MovementSystem` recorre `ActiveEntities`.
- **Bundle:** `index` 1,3 MB, `vendor-common` 608 KB (incluye three.js), `vendor-pixi` 540 KB.
- **Dependencias desactualizadas:** lucide 1.33 → 1.91, pixi.js 8.20 → 8.23, TypeScript 6 → 7.

---

## 2. Hallazgos críticos (corregir primero)

| # | Dónde | Problema | Arreglo |
|---|---|---|---|
| C1 | `Game.ts:890` | El reembolso de comida al morir usa `uType === 3` (Proyectil) para el Sanador (tipo 6). **Cada flecha destruida da comida** | Tabla de costes por `UnitTypeId`; excluir proyectiles y cadáveres |
| C2 | `Game.ts:892` | El reembolso del grifo usa el tipo 13 (Catapulta) en vez del 24 | Ídem |
| C3 | `OrderCommandHandler.ts:88` | La mina enraizada se detecta como tipo 44 (BoughBallista); la mina es el 39. Atrapar con wisp no funciona y tus balistas cuentan como minas | `UnitTypeId.RootedGoldMine` |
| C4 | `OrderCommandHandler.ts:141` | El tubo de tránsito se detecta como 144 (EarthShaker); el tubo es el 145. Las unidades se guarnecen dentro de Earth Shakers | `UnitTypeId.TransitTube` |
| C5 | `OrderCommandHandler.ts:91` | La lista de "edificio amigo" incluye el tipo 8 (Caballería): los trabajadores "reparan" a la caballería | Función común `isBuildingType()` |
| C6 | `InputManager.ts:57-94` | Al escribir en el chat se disparan los atajos: `g`/`r` generan unidades de depuración, `u` desguarnece, `v`/`b`/`h` activan habilidades de moral y los dígitos cambian grupos | Guarda `isTypingTarget(e.target)`; quitar `g`/`r` o dejarlos solo en desarrollo |
| C7 | `Game.ts:397-508` | `startGame` no reinicia: `productionQueues`, las mejoras `upgrade*`, el favor, los recursos de la IA, las doctrinas, la oleada, la pausa, la velocidad, las alertas ni el estado de unos 15 managers. Reiniciar o pasar al siguiente capítulo arrastra todo | `MatchState.reset()` y `reset()` en cada manager |
| C8 | `Game.ts:546` | `isWorldConquestBattle = true` no vuelve nunca a `false`. Cualquier partida posterior termina mostrando la interfaz de conquista | Reiniciarla en `startGame` |
| C9 | `AIDirector.ts:222,259,372…` | Los objetivos se marcan como completados sobre el objeto **estático** `Scenarios[id]`. Al reiniciar o reproducir, el escenario empieza con los objetivos ya cumplidos (victoria instantánea o desync) | `structuredClone` del escenario en `startGame` |
| C10 | `WorkerSystem.ts:62`, `AIDirector.ts:535,955,1009,1054` | Solo reconocen como ayuntamiento los tipos 5/10/76/78. **Tras mejorar el ayuntamiento, los trabajadores dejan de entregar recursos** en varias razas y la IA pierde su base de referencia | `isTownHall()` de `structureTypes.ts` |
| C11 | `ECS.ts` (`createEntity`/`destroyEntity`) | Al reutilizar un ID solo se limpian 3 columnas. `Combat`, `StatusEffects`, `UnitType`, `Garrison` y otras heredan valores antiguos. Consecuencias: el nigromante resucita cadáveres ya consumidos (`CombatSystem.ts:231`), unidades se pegan a otro anfitrión (`MovementSystem.ts:146`) y la IA confunde al jefe con otra entidad (`AIDirector.ts:198`) | Poner a cero todas las columnas al destruir; contador de generación por entidad |
| C12 | `CombatSystem.ts:1498-1507` | El daño de área de un proyectil que falla mata con `destroyEntity` sin pasar por `handleEntityDeath`. Si alcanza a la base o al rey, **no hay fin de partida**; tampoco quedan cadáveres ni se dan XP ni recompensa | Aplicar el daño y dejar que actúe la ruta normal de muerte |

---

## 3. Hallazgos altos

### 3.1 Simulación y economía

- **`CombatSystem.ts:182-196`:** recorre `ActiveEntities.dense` mientras crea y destruye entidades (swap-and-pop). Algunas entidades se saltan o se procesan dos veces en el mismo tick. → Aplicar las muertes y apariciones en diferido.
- **`ProjectileManager.ts:34-80`** (y otros spawners): no comprueban el `-1` que devuelve `createEntity` cuando se llena el pool.
- **Recompensa doble por la caravana** (`Game.ts:877` y `CombatSystem.ts:931`).
- **Población inflada** (`Game.ts:833-844`): cuenta proyectiles, cadáveres y unos 40 tipos de edificio nuevos. Eso encarece todas las unidades (+5 % por población) y falsea las estadísticas.
- **La plaga** (`Game.ts:1173`) ignora los edificios de tipo 32 y superiores a 39.
- **La ventisca nunca frena** (`MovementSystem.ts:575`): el desplazamiento real no recibe el clima.
- **El tipo 50 vuela para sí mismo pero no para los vecinos** (`MovementSystem.ts:244` frente a 437). → Función `isFlying()`.
- **Las colas de producción** son un `Map` por ID de entidad: al morir el edificio no se reembolsan y un ID reutilizado hereda la cola (`Game.ts:1125`).
- **Las muertes causadas por neutrales** se atribuyen a la facción equivocada (`Game.ts:876`, `CombatSystem.ts:988`).
- **Death Coil de la IA** (`AIDirector.ts:1042-1057`): llama directamente a `ecs.destroyEntity` y declara derrota en cuanto muere cualquier ayuntamiento.
- **Paleta del editor** (`EntityPlacementManager.ts`): `unit_peasant`, `unit_rifleman` y `unit_troll_spear` aparecen como Fighter. Los campesinos no trabajan y los tiradores no disparan.
- **`BUY_HERO`** (`LockstepController.ts:401`): cobra el precio y genera un Fighter. Hoy nadie envía esta orden; implementarla o eliminarla.

### 3.2 Determinismo y multijugador

- **Acciones fuera del lockstep:** patrulla, poseer (`OrderCommandHandler.ts:17-35`, `198-251`; poseer además no comprueba la facción y deja una entidad marcador sin borrar), desguarnecer, habilidades de moral, habilidades del comandante (43 escrituras directas en el ECS), investigación y mejoras de torres, hechizos de héroe y objetos.
  - `executeCommand` ya soporta `CAST_SPELL` y `USE_ITEM`, pero nadie los emite.
  - Faltan los tipos `PATROL`, `RESEARCH`, `UNGARRISON`, `MORALE_ABILITY` y `COMMANDER_ABILITY`.
- **`Date.now()` dentro del estado de simulación:** `EspionageManager.ts:156`, `EconomyManager.ts:171,414` y `HeroManager.ts:406,424`. → Contador determinista o tick de simulación.
- **`updateLogic` lee la selección local** (`Selected[]`) dentro del tick (`Game.ts:1100`). → Moverlo a la capa de entrada.
- **El invitado no controla su facción:** unos 140 puntos de la UI asumen `Faction === 0`, y el flow field de escuadra solo existe para la facción 0.
- **NAT:** solo hay servidores STUN (`PeerConnection.ts:49`), ningún TURN. Detrás de un NAT simétrico o de una red corporativa la conexión P2P falla.

### 3.3 UI

- **La subselección con Tab/Shift+Tab no cicla** (`Game.ts:922-942`): el primer Tab deja un solo tipo. Esto incumple la regla de AGENTS.md. → Guardar un `activeSubgroupIndex` sin deseleccionar.
- **Caché de la tarjeta de comandos** (`main.ts:1779`): la clave no incluye `disabled` ni el tooltip. Los botones se quedan bloqueados o desbloqueados y los clics ejecutan closures con la selección antigua.
- **Tres manejadores de teclado globales** con atajos que colisionan (U, R, G, V, B, D). → Un único `HotkeyRouter` con prioridad: modal, tarjeta de comandos, global.
- **Ciclo de importación en tiempo de ejecución** `main → Game → BoonManager → main` (`BoonManager.ts:3` importa `refreshIcons` desde `main.ts`).
- **`onGameOver` dentro de `Game`** (`Game.ts:658-751`) manipula el DOM y `localStorage`.
- **Bucle de UI pesado:** `updateUI` recorre las 10 000 entidades cada frame (`main.ts:2599`, `2685`), incluso en el menú.

---

## 4. Hallazgos medios y bajos

### Robustez y datos

- **`main.ts:1424`:** `JSON.parse(localStorage.rts_settings)` sin `try` al cargar el módulo. Unos ajustes corruptos **dejan la aplicación en blanco**. Mismo problema con el progreso en `main.ts:755-758` y `Game.ts:723-729`.
- **Partida de campaña** (`WorldCampaignManager.ts:585-622`): si falla al cargar, la sobrescribe con un mundo nuevo y no guarda copia del blob corrupto.
- **Importación de mapas** (`CustomMapStorage.ts:120`): solo comprueba `cols`, `rows` y `tileGrid`. → Reutilizar las comprobaciones de `PacketGuard` (dimensiones, IDs de tile, entidades conocidas).
- **Importación de replays** (`ReplayManager.ts:205`): validación superficial y sin límite de tamaño ni de turnos. Aun así, al reproducirlos las órdenes pasan por `executeCommand`, que las valida.
- **IDs numéricos erróneos en la paleta** (`CustomScenarioTypes.ts`): `bld_workshop` 26, `bld_lumbermill` 27, `bld_altar` 28, `bld_gate` 12, Rime Drake 25.
- **Campaña:**
  - Los IDs de unidad de las guarniciones no coinciden con los del juego (`WorldCampaignManager.ts:462…`).
  - Las bajas calculadas no se aplican.
  - `vet_${Date.now()}` puede colisionar.
  - Usa el RNG de simulación fuera de partida.
- **IA:**
  - Construye al instante en posiciones aleatorias, sin validar el terreno, y puede bloquear caminos con muros.
  - El coste de un ward se comprueba como 150/60, pero solo se descuentan 50/20.
  - El escuadrón 14 está compartido entre directores.
- **Límites de mapa fijos:** el *culling* de proyectiles usa 3000 en vez del tamaño real del mapa (`CombatSystem.ts:1520`).
- **`UnitType` es `Uint8Array`:** los tipos 260-263 (generadores) no caben y esas ramas son código muerto.

### Fugas de recursos

- **Editor:** cada `MapEditor.open()` añade un listener de `resize` que nunca se quita (`EditorUI.ts:112`).
- **3D:** `Renderer3D.dispose()` existe pero nadie lo llama; desactivar el 3D mantiene vivo el contexto WebGL.
- **Música:** `DynamicMusicEngine.stop()` deja nodos de audio conectados y cada `start()` crea un grafo nuevo.
- **Audio:** hay dos `AudioContext` (zzfx y música).
- **Teclado:** el handler de Escape cierra los modales tocando clases CSS, así que el `isOpen` de los modales queda desincronizado.

### Rendimiento

- **Trabajadores:** cada trabajador que vuelve a casa recorre las 10 000 entidades buscando la base (`WorkerSystem.ts:59`).
- **Recorridos completos en caminos calientes:** el daño de área, Corpse Combustion, el núcleo Phoenix y el jefe de mundo recorren las 10 000 entidades por impacto o por muerte en vez de usar `grid.query`.
- **`Game.updateLogic`:** unos 20 recorridos completos por tick (conteo de bases, plaga, objetivos, tier del ayuntamiento).
- **Asignaciones por tick:**
  - un `GameContext` de ~80 campos con closures;
  - un array nuevo en cada `SpatialHashGrid.query`;
  - 4 typed arrays en `MovementSystem`;
  - `getUnitSpeed` se calcula 10-14 veces por unidad.
- **DOM cada frame:** `innerHTML`, `setAttribute`, reasignar `onclick` y `querySelector` en el HUD (`main.ts:2420-2584`).
- **three.js:** se importa estáticamente. → `import()` diferido en `initRenderer3D` y chunk propio.

### Calidad y nombres

- **Listas de "es edificio" duplicadas:** al menos 5 copias que no coinciden. Es la causa raíz de C5, C10 y del problema de población. → `structureTypes.ts` como única fuente.
- **Números mágicos de `UnitType`:** solo unos 12 archivos usan `UnitTypeId`. → Regla de lint contra comparaciones numéricas.
- **Constantes duplicadas:** `main.ts:1716-2190` repite lo que ya hay en `ui/UIConstants.ts` (nombres, colores y retratos).
- **`getUnitCost`:** unos 45 `if` con costes fijos, repetidos en los tooltips.
- **18 módulos con `import { Game }` por valor:** con `verbatimModuleSyntax` son ciclos reales en tiempo de ejecución. → `import type`.
- **Nombres:**
  - `managers/NavalManager.ts` es un shim de 2 líneas.
  - `LeaderboardManager` es en realidad un panel.
  - `resources` significa oro.
  - Los nombres de doctrina se mapean en dos sitios.
  - `toggleGate` está muerto en `Game.ts`.
- **AGENTS.md desactualizado:** dice que hay 4 tipos de orden y hay 8.
- **Assets:** 48 rutas de imagen inexistentes, por ejemplo `/portraits/king.jpg`, `/portraits/paladin.jpg`, `/assets/gate.jpg` y `orc.jpg`. → Placeholder y comprobación en el build.
- **Efectos cosméticos con el RNG de simulación:** partículas en `AIDirector`, `CombatSystem`, `WorkerSystem` y `MovementSystem`. Un cambio visual rompe replays antiguos. → `cosmeticRandom()`.

### Accesibilidad

- Botones con solo icono y sin `aria-label`.
- Tooltips que solo aparecen con el ratón.
- Modales sin *focus trap*.
- `Ctrl+dígito` cambia de pestaña del navegador (falta `preventDefault`).
- Límites de población (`/50`) y favor (`/500`) fijos en el HUD.

---

## 5. Lo que está bien

- **Seguridad de la interfaz:** XSS controlado. Todos los strings que vienen del otro jugador o de un archivo se escapan, y `audit:innerhtml` mantiene un presupuesto de 146 sinks.
- **Validación de red:** `PacketGuard` es estricto (tipos, longitudes, colores hex, dimensiones de mapa), filtra un `playerIndex` falsificado y descarta turnos fuera de ventana.
- **Determinismo de base:** el RNG de simulación ya no toca `Math.random` global. La IA, los objetos y la configuración solo usan `simulationRandom()`.
- **Tooling:** TS estricto con `noUnusedLocals`, sin `@ts-ignore`, 0 vulnerabilidades y CI + CodeQL.

---

## 6. Plan propuesto

| Bloque | Contenido | Esfuerzo |
|---|---|---|
| **5 — Correcciones críticas** | C1–C12, ajustes y progreso con `try`, recompensa doble de la caravana, paleta del editor, `isTownHall`/`isBuildingType`/`isFlying` como fuente única, test que compruebe todas las listas contra `UnitTypeId` | 1 PR mediano |
| **6 — Ciclo de vida de partida** | `MatchState.reset()` y `reset()`/`dispose()` en managers, clonar escenarios, colas con generación, reinicio sin `location.reload()`, quitar el DOM de `onGameOver` | 1 PR mediano |
| **7 — Multijugador completo** | Pasar por lockstep patrulla, poseer, desguarnecer, moral, comandante, investigación, hechizos y objetos; quitar `Date.now()` de la simulación; quitar el supuesto `Faction === 0` de la UI; añadir TURN; **probar en dos navegadores** | 2-3 PR |
| **8 — Rendimiento** | Índices por facción y tipo, `grid.query` en daño de área, buffer reutilizable en la rejilla, `GameContext` único, HUD a 10 Hz, three.js diferido | 1-2 PR |
| **9 — Arquitectura** | Partir `main.ts` (HotkeyRouter, paneles HUD, modales, DomRefs) y `Game.ts` (MatchState, ProductionQueueManager, UnitCostTable, SelectionService); `import type`; eliminar duplicados | Varios PR |
| **10 — Pulido** | Assets que faltan, accesibilidad, Tab/Shift+Tab real, `cosmeticRandom` en efectos, actualizar dependencias | 1-2 PR |

### Nuevas características sugeridas

- **IA:** niveles de dificultad reales (tiempo de reacción, multiplicador de recursos, exploración).
- **Controles:** atajos de teclado configurables, que el `HotkeyRouter` hace posibles.
- **Multijugador:** reconexión tras una caída, espectadores y TURN propio.
- **Replays:** buscar un punto concreto (seek) con snapshots periódicos.
- **Depuración de desync:** hash de estado por tick en las builds de depuración.
- **Editor:** validación de mapa con comprobación de camino entre bases.
