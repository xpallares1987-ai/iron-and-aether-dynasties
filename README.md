# Iron & Aether: Dynasties

A browser-based real-time strategy game written in TypeScript. The codebase
contains a custom entity-component-system (ECS) simulation, a PixiJS renderer,
an AI director for single-player matches, a world campaign, a map editor,
replays, and peer-to-peer multiplayer over WebRTC with deterministic lockstep
synchronisation.

This is a private, work-in-progress prototype (`"private": true`,
`"version": "0.0.0"` in `package.json`). There is no published release and no
declared licence yet; see [Licence status](#licence-status).

## Stack

| Area | Technology |
| --- | --- |
| Language | TypeScript (`strict`, `noUnusedLocals`, `noUnusedParameters`) |
| Build / dev server | Vite 8 |
| 2D rendering | PixiJS 8 |
| 3D rendering | Three.js (`src/render3d/`) |
| Multiplayer transport | PeerJS (WebRTC data connections) |
| Icons | Lucide |
| Noise generation | simplex-noise |
| Tests | Vitest |
| Package manager | pnpm (`pnpm-lock.yaml`; CI pins pnpm 11.5.1) |

## Running locally

Requirements: Node.js 22 or 24 (the versions exercised by CI) and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` starts the Vite development server; open the local URL it prints.
The entry point is `index.html`, which loads `src/main.ts`.

### Scripts

These are the exact scripts declared in `package.json`:

| Command | Script | Purpose |
| --- | --- | --- |
| `pnpm dev` | `vite` | Development server |
| `pnpm run build` | `tsc && vite build` | Type-check, then production build into `dist/` |
| `pnpm test` | `vitest run` | Unit test suite (single run) |
| `pnpm run preview` | `vite preview` | Serve the production build locally |
| `pnpm run audit:innerhtml` | `node scripts/check-innerhtml.mjs` | Ratchet check on `innerHTML` usage against `scripts/innerhtml-baseline.json` |

## Multiplayer status

Multiplayer is peer-to-peer: one player hosts a room identified by a short
room code and the other joins as guest, over a PeerJS/WebRTC data connection
(`src/network/PeerConnection.ts`). There is no game server.

Synchronisation is deterministic lockstep (`src/network/LockstepController.ts`):

- Both peers run the same simulation and exchange only player orders.
- A lockstep turn is 50 ms (3 simulation ticks at 60 Hz), with an input delay
  of 2 turns.
- The simulation random generator is seeded from a seed shared by both peers
  at match start (`src/core/DeterministicRandom.ts`).
- Orders travel as typed commands (movement, attack, training, construction,
  research, hero and commander abilities, and registered UI actions; see
  `src/network/NetworkTypes.ts` and `src/network/UiActionRegistry.ts`) and are
  validated on receipt (`src/network/PacketGuard.ts`, `src/network/RateLimiter.ts`).
- Peers exchange a sampled state checksum every 50 turns to detect desyncs.
- In multiplayer, no AI director runs on either peer: both factions are
  human-controlled.

Known limitations, stated plainly:

- **No manual two-browser test has been recorded yet.** Unit tests cover the
  lockstep controller, turn handling, packet validation and guest-side
  selection/construction logic, but building and selecting as the guest in a
  real two-browser match still needs manual verification.
- **STUN only, no TURN.** ICE is configured with public STUN servers, so
  connections can fail behind symmetric NAT or restrictive corporate networks.
- The checksum is a sampled state hash, not a full-state comparison, so it
  detects desyncs rather than preventing or repairing them. There is no
  reconnection flow after a dropped connection.

## Repository structure

```text
index.html            Page shell and UI markup; loads src/main.ts
public/               Static assets (images, portraits, icons)
scripts/              Repository checks (innerHTML ratchet) and their tests
docs/                 Audit notes and lore (docs/lore/)
src/
  main.ts             Application bootstrap and UI wiring
  Game.ts             Match orchestration
  ai/                 AI director for single-player
  audio/              Sound effects and dynamic music
  campaign/           World campaign, pacing, doctrines, story/chronicle
  castle/ celestial/  Domain managers (castle life, celestial events)
  combat/             Abilities, naval, espionage, mercenaries, bosses, ...
  commander/          Commander system
  config/             Game configuration, scenarios, command allowlists
  core/               Constants, deterministic random, storage, match result
  diplomacy/          City-states
  dynastic/           Dynastic progression
  economy/            Resources, construction rules, production queues
  ecs/                Components, ECS core, spatial hash grid, systems
    systems/          Combat, movement, rendering, worker systems
  editor/             Map editor and custom-map storage
  effects/            Visual effects
  entities/           Spawners (units, buildings, heroes, neutrals, ...)
  items/              Item database
  managers/           Input, camera, selection, placement, rendering, ...
  map/ pathfinding/   Map generation and flow-field pathfinding
  morale/ power/ radar/ relics/ tactical/ td/ weather/ world/
                      Domain managers (morale, power, radar, relics,
                      tactical cover, tower defence, weather, creeps)
  network/            PeerJS transport, lobby, lockstep controller,
                      packet guard, rate limiter, UI action registry
  render3d/           Three.js renderer, models, animation, effects
  replay/             Replay recording and viewer
  ui/                 HUD, modals, command builders
```

Developer and agent conventions for working in this codebase are in
[`AGENTS.md`](AGENTS.md).

## Tests and CI

Unit tests use Vitest and live next to the code they cover, in `__tests__/`
directories under `src/` (plus `scripts/check-innerhtml.test.mjs`). Coverage
includes the lockstep controller and turn logic, packet validation, ECS
systems, construction rules, campaign pacing, and the map editor storage.

GitHub Actions workflows:

- **CI** (`.github/workflows/ci.yml`): on pull requests and pushes to `main`,
  installs with the frozen lockfile on Node 22 and 24, then runs
  `pnpm run build`, `pnpm test` and `pnpm run audit:innerhtml`. A separate job
  runs `pnpm audit --audit-level high`.
- **CodeQL** and **Secret scan**: static analysis and secret scanning.
- **Auto-merge**: merges a pull request only when it carries the `automerge`
  label and all checks are green.

## Licence status

No licence has been declared for this repository: there is no `LICENSE` file
and no `license` field in `package.json`. Until the owner chooses one, this
README grants no rights to use, copy, modify or distribute the code.

Two related points are also unresolved:

- **Asset provenance is not documented.** The images under `public/` have no
  recorded source or licence, so their redistribution terms are unknown.
  [`CREDITS.md`](CREDITS.md) lists every asset with its provenance declared
  unknown/pending; it claims no rights.
- One third-party file carries its own notice and keeps it:
  `src/audio/zzfx.ts` is MIT-licensed (Copyright 2019 Frank Force). That
  notice covers that file only, not the project as a whole.
