import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CHECKSUM_INTERVAL_TURNS,
    LOCKSTEP_TICKS_PER_TURN,
    LockstepController,
} from '../LockstepController';
import { routeGamePacket } from '../GameNetRouter';
import { parseNetworkPacket } from '../PacketGuard';
import { LobbyUI } from '../LobbyUI';
import { CustomMapStorage } from '../../editor/CustomMapStorage';
import { PRESET_MAPS } from '../../editor/PresetMaps';
import {
    Combat,
    ComponentMask,
    ConstructionProgress,
    Faction,
    Masks,
    Transform,
    UnitType,
} from '../../ecs/Components';
import {
    getSimulationRandomState,
    seedSimulationRandom,
    simulationRandom,
} from '../../core/DeterministicRandom';
import { createTechState, recordResearch, type TechState } from '../../combat/TechState';
import type { UpgradeTechName } from '../../config/CommandAllowlists';
import type { CustomMapData } from '../../config/CustomScenarioTypes';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';
import type { PeerConnection } from '../PeerConnection';
import type {
    DesyncReportPayload,
    LobbyStatePayload,
    NetworkCommand,
    NetworkPacket,
} from '../NetworkTypes';

/**
 * Two-peer lockstep integration test (in-memory transport, no PeerJS).
 *
 * This replaces the automatable part of the manual two-browser check: a
 * guest receives the host's custom map over the wire without it being
 * persisted into the guest's localStorage, the match starts from that
 * in-memory map with a shared seed, and two simulation instances exchange
 * lockstep turn packets for 120 turns. Every packet crosses a JSON
 * round-trip plus the real PacketGuard and GameNetRouter, commands of many
 * kinds are issued by both players, the state checksum is compared after
 * every turn, and the production checksum samples (turns 0/50/100) are
 * exchanged and compared by the controllers themselves.
 *
 * The ECS component arrays and the simulation PRNG are module globals (one
 * match per page in production), so each peer here owns a snapshot of that
 * global state and restores it before running, exactly as if the two peers
 * were separate browser processes. The fake Game below is a deterministic
 * stand-in for the real simulation systems: it applies each command the
 * real LockstepController dispatches to resources, tech, entity positions
 * and HP, drawing from simulationRandom() like the real systems do.
 *
 * What this does NOT cover, and still needs the manual two-browser pass:
 * real PeerJS/WebRTC connection and NAT traversal, rendering/input in two
 * real pages, and the full Game simulation systems (movement, combat, AI)
 * running identically on both sides.
 */

const SEED = 20261223;
const TOTAL_TURNS = 120;

// Entity ids in the shared starting world (host 10-17, guest 20-27).
const HOST = { base: 10, barracks: 11, tower: 12, fighter: 13, archer: 14, hero: 15, worker: 16, blacksmith: 17 };
const GUEST = { base: 20, barracks: 21, tower: 22, fighter: 23, archer: 24, hero: 25, worker: 26, blacksmith: 27 };

function makeHostMap(): CustomMapData {
    const cols = 32;
    const rows = 32;
    return {
        version: 1,
        id: 'host-only-map-7f3a',
        name: 'Host Arena',
        subtitle: '',
        description: '',
        storyBriefing: '',
        createdAt: 1,
        modifiedAt: 1,
        cols,
        rows,
        tileGrid: Array.from({ length: rows }, () => Array(cols).fill(0)),
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        aiDifficulty: 'Easy',
        heroName: 'Paladin',
        heroType: 21,
        playerStart: { gold: 500, wood: 300, stone: 200, food: 100 },
        fowEnabled: true,
        playerBase: { x: 200, y: 200 },
        enemyBase: { x: 1200, y: 1200 },
        resourceNodes: [],
        treeNodes: [],
        stoneNodes: [],
        camps: [],
        shops: [],
        placedUnits: [],
        placedBuildings: [],
        objectives: [],
    };
}

// ---------------------------------------------------------------------------
// Deterministic fake simulation (one instance per peer)
// ---------------------------------------------------------------------------

interface FakeGame {
    resources: number; wood: number; stone: number; food: number;
    aiResources: number; aiWood: number; aiStone: number; aiFood: number;
    gameTime: number;
    tech: TechState[];
    log: string[];
    nextEntityId: number;
    [key: string]: unknown;
}

function spend(game: FakeGame, player: number, gold: number, wood = 0, stone = 0): void {
    if (player === 0) {
        game.resources -= gold; game.wood -= wood; game.stone -= stone;
    } else {
        game.aiResources -= gold; game.aiWood -= wood; game.aiStone -= stone;
    }
}

function placeEntity(id: number, faction: number, type: number, x: number, y: number, hp: number): void {
    Masks[id] = ComponentMask.Render | ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
    Faction[id] = faction;
    UnitType[id] = type;
    Transform.x[id] = x;
    Transform.y[id] = y;
    Combat.hp[id] = hp;
    ConstructionProgress[id] = 0;
}

const STRUCTURE_TYPE_CODES: Record<string, number> = {
    Tower: 4, Barracks: 7, Blacksmith: 9, Wall: 11, Gate: 32,
};

function makeFakeGame(): FakeGame {
    const game: FakeGame = {
        resources: 100000, wood: 100000, stone: 100000, food: 100000,
        aiResources: 100000, aiWood: 100000, aiStone: 100000, aiFood: 100000,
        gameTime: 0,
        tech: [createTechState(), createTechState()],
        log: [],
        nextEntityId: 100,
    };
    const log = (entry: string) => { game.log.push(entry); };
    const moveToward = (ids: number[], x: number, y: number, divisor: number) => {
        for (const id of ids) {
            const jitter = Math.floor(simulationRandom() * 3);
            Transform.x[id] += Math.round((x - Transform.x[id]) / divisor) + jitter;
            Transform.y[id] += Math.round((y - Transform.y[id]) / divisor);
        }
    };

    game.inputManager = {
        orderCommandHandler: {
            executeMoveOrder: (ids: number[], x: number, y: number, player: number) => {
                moveToward(ids, x, y, 4);
                log(`${player}:MOVE:${ids.join(',')}->${x},${y}`);
            },
            executePatrolOrder: (ids: number[], x: number, y: number) => {
                moveToward(ids, x, y, 8);
                log(`${Faction[ids[0]]}:PATROL:${ids.join(',')}->${x},${y}`);
            },
            executePossessOrder: (ids: number[], x: number, y: number) => {
                moveToward(ids, x, y, 2);
                log(`${Faction[ids[0]]}:POSSESS:${ids.join(',')}->${x},${y}`);
            },
        },
        buildingPlacementHandler: {
            executeBuildStructure: (x: number, y: number, type: string, player: number, ids: number[]) => {
                spend(game, player, 80, 40);
                const id = game.nextEntityId++;
                placeEntity(id, player, STRUCTURE_TYPE_CODES[type] ?? 7, x, y, 300);
                ConstructionProgress[id] = 30;
                log(`${player}:BUILD_STRUCTURE:${type}@${x},${y}:by${ids.join(',')}:as${id}`);
            },
        },
    };
    game.combatManager = {
        researchUpgrade: (tech: string, _source: number | undefined, player: number) => {
            spend(game, player, 100, 50);
            recordResearch(game.tech[player], tech as UpgradeTechName);
            log(`${player}:RESEARCH:${tech}`);
        },
        castHeroAbilityForEntity: (caster: number, spell: string) => {
            Combat.hp[caster] -= 5 + Math.floor(simulationRandom() * 5);
            log(`${Faction[caster]}:CAST_SPELL:${spell}:by${caster}`);
        },
        ungarrisonAll: (host: number) => {
            Combat.hp[host] += 10;
            log(`${Faction[host]}:UNGARRISON:${host}`);
        },
        applyTowerUpgrade: (tower: number, kind: string) => {
            UnitType[tower] = kind === 'GuardTower' ? 45 : kind === 'CannonTower' ? 22 : 23;
            Combat.hp[tower] += 100;
            log(`${Faction[tower]}:UPGRADE_BUILDING:${kind}:${tower}`);
        },
        applyFlakUpgrade: (tower: number) => {
            Combat.hp[tower] += 50;
            log(`${Faction[tower]}:UPGRADE_BUILDING:Flak:${tower}`);
        },
    };
    game.heroManager = {
        useItem: (id: number, slot: number) => {
            Combat.hp[id] += 20;
            log(`${Faction[id]}:USE_ITEM:${id}:slot${slot}`);
        },
    };
    game.moraleManager = {
        setSquadFormation: (ids: number[], formation: number) => {
            for (const id of ids) Transform.y[id] += formation;
            log(`${Faction[ids[0]]}:MORALE_ABILITY:formation${formation}:${ids.join(',')}`);
        },
        triggerRallyHorn: (player: number) => { spend(game, player, -10); log(`${player}:MORALE_ABILITY:rallyHorn`); },
        triggerFearRoar: (player: number) => { log(`${player}:MORALE_ABILITY:fearRoar`); },
        triggerHoldLine: (player: number) => { log(`${player}:MORALE_ABILITY:holdLine`); },
    };
    game.commanderManager = {
        setArchetype: (faction: number, value: number) => { log(`${faction}:COMMANDER_ABILITY:archetype${value}`); },
        setMastery: (faction: number, which: number, value: number) => { log(`${faction}:COMMANDER_ABILITY:mastery${which}=${value}`); },
        executePower: (faction: number, slot: number, x: number, y: number) => {
            spend(game, faction, 25);
            const splash = Math.floor(simulationRandom() * 10);
            log(`${faction}:COMMANDER_ABILITY:power${slot}@${x},${y}:splash${splash}`);
        },
    };
    game.applyStance = (ids: number[], stance: number) => {
        log(`${Faction[ids[0]]}:SET_STANCE:${stance}:${ids.join(',')}`);
    };
    game.queueUnit = (building: number, unitName: string, player: number) => {
        spend(game, player, 50, 10);
        Combat.hp[building] += Math.floor(simulationRandom() * 3);
        log(`${player}:TRAIN_UNIT:${unitName}@${building}`);
    };
    game.cancelQueueItem = (building: number, slot: number) => {
        spend(game, Faction[building], -25);
        log(`${Faction[building]}:CANCEL_TRAIN:${building}:slot${slot}`);
    };
    game.hasBuilding = () => true;
    game.getTownHallTier = () => 3;
    return game;
}

/** Builds the identical starting world both peers derive from the map. */
function buildWorld(map: CustomMapData): void {
    Masks.fill(0); Faction.fill(0); UnitType.fill(0);
    Transform.x.fill(0); Transform.y.fill(0);
    Combat.hp.fill(0); ConstructionProgress.fill(0);
    const sides = [
        { ids: HOST, faction: 0, base: map.playerBase, heroType: 21 },
        { ids: GUEST, faction: 1, base: map.enemyBase, heroType: 34 },
    ];
    for (const { ids, faction, base, heroType } of sides) {
        placeEntity(ids.base, faction, 5, base.x, base.y, 1000);
        placeEntity(ids.barracks, faction, 7, base.x + 60, base.y, 600);
        placeEntity(ids.tower, faction, 4, base.x, base.y + 60, 400);
        placeEntity(ids.fighter, faction, 0, base.x + 30, base.y + 30, 120);
        placeEntity(ids.archer, faction, 2, base.x + 40, base.y + 30, 90);
        placeEntity(ids.hero, faction, heroType, base.x + 50, base.y + 30, 500);
        placeEntity(ids.worker, faction, 1, base.x + 20, base.y + 10, 60);
        placeEntity(ids.blacksmith, faction, 9, base.x + 60, base.y + 60, 500);
    }
}

// ---------------------------------------------------------------------------
// Peer wrapper: own snapshot of the module-global simulation state
// ---------------------------------------------------------------------------

interface SimSnapshot {
    masks: Uint16Array; faction: Uint8Array; unitType: Uint16Array;
    x: Float32Array; y: Float32Array; hp: Float32Array; progress: Float32Array;
    prngState: number;
}

function captureSnapshot(): SimSnapshot {
    return {
        masks: Masks.slice(), faction: Faction.slice(), unitType: UnitType.slice(),
        x: Transform.x.slice(), y: Transform.y.slice(),
        hp: Combat.hp.slice(), progress: ConstructionProgress.slice(),
        prngState: getSimulationRandomState(),
    };
}

function restoreSnapshot(s: SimSnapshot): void {
    Masks.set(s.masks); Faction.set(s.faction); UnitType.set(s.unitType);
    Transform.x.set(s.x); Transform.y.set(s.y);
    Combat.hp.set(s.hp); ConstructionProgress.set(s.progress);
    seedSimulationRandom(s.prngState);
}

class Peer {
    readonly game: FakeGame;
    readonly controller: LockstepController;
    readonly desyncs: DesyncReportPayload[] = [];
    /** Sampled turns whose production checksum arrived from the other peer. */
    readonly receivedChecksumTurns: number[] = [];
    private outbox: NetworkPacket[] = [];
    private snapshot: SimSnapshot;
    readonly playerIndex: number;

    constructor(playerIndex: number, initialSnapshot: SimSnapshot) {
        this.playerIndex = playerIndex;
        this.game = makeFakeGame();
        this.snapshot = initialSnapshot;
        const replay = { isRecording: false, recordTurn: vi.fn() };
        this.controller = new LockstepController(
            this.game as unknown as Game,
            replay as unknown as ReplayManager,
            { onDesync: report => { this.desyncs.push(report); } },
        );
    }

    /** Runs fn with this peer's simulation state installed, then saves it back. */
    run<T>(fn: () => T): T {
        restoreSnapshot(this.snapshot);
        try {
            return fn();
        } finally {
            this.snapshot = captureSnapshot();
        }
    }

    init(seed: number): void {
        const conn = {
            sendPacket: (packet: NetworkPacket) => { this.outbox.push(packet); return true; },
            disconnect: vi.fn(),
        };
        this.run(() => this.controller.initMultiplayer(conn as unknown as PeerConnection, this.playerIndex, seed));
    }

    queue(cmd: Omit<NetworkCommand, 'playerIndex' | 'timestamp'>): void {
        this.run(() => this.controller.queueLocalCommand(cmd));
    }

    update(): boolean {
        return this.run(() => this.controller.update(0));
    }

    checksum(): number {
        return this.run(() => this.controller.calculateStateChecksum());
    }

    /** LOCKSTEP_TICKS_PER_TURN deterministic simulation ticks (Game.updateLogic stand-in). */
    tickTurn(): void {
        this.run(() => {
            for (let i = 0; i < LOCKSTEP_TICKS_PER_TURN; i++) {
                const draw = simulationRandom();
                this.game.resources += 2; this.game.aiResources += 2;
                this.game.wood += 1; this.game.aiWood += 1;
                for (let id = 0; id < 1000; id++) {
                    if ((Masks[id] & ComponentMask.Render) === 0) continue;
                    if (draw > 0.5) Transform.x[id] += 1;
                    if (draw > 0.75 && Combat.hp[id] < 1000) Combat.hp[id] += 1;
                    if (ConstructionProgress[id] > 0) ConstructionProgress[id] = Math.max(0, ConstructionProgress[id] - 1);
                }
                this.game.gameTime += 1 / 60;
            }
        });
    }

    /** Delivers every queued packet to the other peer over the in-memory wire. */
    deliverTo(other: Peer): void {
        for (const packet of this.outbox.splice(0)) {
            // The wire is JSON, and the receiving side runs the real guard.
            const wire = JSON.parse(JSON.stringify(packet)) as unknown;
            const parsed = parseNetworkPacket(wire);
            expect(parsed, `packet ${packet.type} must pass PacketGuard`).not.toBeNull();
            other.receive(parsed!);
        }
    }

    private receive(packet: NetworkPacket): void {
        if (packet.type === 'LOCKSTEP_TURN' && packet.payload.stateChecksum !== undefined) {
            this.receivedChecksumTurns.push(packet.payload.turn - this.controller.turnDelay);
        }
        const routed = this.run(() => routeGamePacket(packet, {
            handleRemoteTurnPacket: payload => this.controller.handleRemoteTurnPacket(payload),
            displayChatMessage: vi.fn(),
            displayTacticalPing: vi.fn(),
            applyRemotePause: vi.fn(),
            showRemoteDesync: vi.fn(),
        }));
        expect(routed).toBe(true);
    }
}

function makePeerPair(map: CustomMapData, seed: number): { host: Peer; guest: Peer } {
    buildWorld(map);
    seedSimulationRandom(seed);
    const initial = captureSnapshot();
    const host = new Peer(0, initial);
    const guest = new Peer(1, captureSnapshot());
    host.init(seed);
    guest.init(seed);
    return { host, guest };
}

// ---------------------------------------------------------------------------
// Command script: both players, many command kinds, spread over the match
// ---------------------------------------------------------------------------

type QueuedCommand = Omit<NetworkCommand, 'playerIndex' | 'timestamp'>;

function commandScript(): Map<number, { host: QueuedCommand[]; guest: QueuedCommand[] }> {
    const script = new Map<number, { host: QueuedCommand[]; guest: QueuedCommand[] }>();
    const at = (turn: number, host: QueuedCommand[], guest: QueuedCommand[]) => {
        const entry = script.get(turn) ?? { host: [], guest: [] };
        entry.host.push(...host);
        entry.guest.push(...guest);
        script.set(turn, entry);
    };

    at(0,
        [{ type: 'MOVE', entityIds: [HOST.fighter, HOST.archer], targetX: 500, targetY: 400 }],
        [{ type: 'MOVE', entityIds: [GUEST.fighter, GUEST.archer], targetX: 900, targetY: 1000 }]);
    at(1,
        [{ type: 'TRAIN_UNIT', targetEntityId: HOST.barracks, unitName: 'Fighter' }],
        [{ type: 'TRAIN_UNIT', targetEntityId: GUEST.barracks, unitName: 'Archer' }]);
    at(3,
        [{ type: 'SET_STANCE', entityIds: [HOST.fighter], stance: 2 }],
        [{ type: 'SET_STANCE', entityIds: [GUEST.fighter], stance: 1 }]);
    at(5,
        [{ type: 'RESEARCH', techName: 'Melee', targetEntityId: HOST.blacksmith }],
        [{ type: 'RESEARCH', techName: 'Ranged', targetEntityId: GUEST.blacksmith }]);
    at(8,
        [{ type: 'BUILD_STRUCTURE', buildingType: 'Tower', targetX: 320, targetY: 200, entityIds: [HOST.worker] }],
        [{ type: 'BUILD_STRUCTURE', buildingType: 'Barracks', targetX: 1080, targetY: 1200, entityIds: [GUEST.worker] }]);
    at(12,
        [{ type: 'CAST_SPELL', entityIds: [HOST.hero], spellName: 'BattleCry' }],
        [{ type: 'CAST_SPELL', entityIds: [GUEST.hero], spellName: 'ChainLightning' }]);
    at(16,
        [{ type: 'PATROL', entityIds: [HOST.archer], targetX: 600, targetY: 300 }],
        [{ type: 'POSSESS', entityIds: [GUEST.archer], targetX: 800, targetY: 1100 }]);
    at(20,
        [{ type: 'MORALE_ABILITY', abilityName: 'formation', value: 3, entityIds: [HOST.fighter, HOST.archer] }],
        [{ type: 'MORALE_ABILITY', abilityName: 'rallyHorn' }]);
    at(24,
        [{ type: 'COMMANDER_ABILITY', abilityName: 'archetype', value: 1 }],
        [{ type: 'COMMANDER_ABILITY', abilityName: 'power', slotIndex: 1, targetX: 700, targetY: 700 }]);
    at(28,
        [{ type: 'UPGRADE_BUILDING', targetEntityId: HOST.tower, buildingType: 'GuardTower' }],
        [{ type: 'UPGRADE_BUILDING', targetEntityId: GUEST.tower, buildingType: 'GuardTower' }]);
    at(32,
        [
            { type: 'TRAIN_UNIT', targetEntityId: HOST.barracks, unitName: 'Cavalry' },
            { type: 'CANCEL_TRAIN', targetEntityId: HOST.barracks, slotIndex: 0 },
        ],
        [
            { type: 'TRAIN_UNIT', targetEntityId: GUEST.barracks, unitName: 'Pikeman' },
            { type: 'CANCEL_TRAIN', targetEntityId: GUEST.barracks, slotIndex: 0 },
        ]);
    at(36,
        [{ type: 'RESEARCH', techName: 'Armor', targetEntityId: HOST.blacksmith }],
        [{ type: 'RESEARCH', techName: 'OrcCleave', targetEntityId: GUEST.blacksmith }]);
    at(40,
        [{ type: 'RESEARCH', techName: 'HumanDefend', targetEntityId: HOST.blacksmith }],
        [{ type: 'RESEARCH', techName: 'Armor', targetEntityId: GUEST.blacksmith }]);
    at(44,
        [{ type: 'USE_ITEM', entityIds: [HOST.hero], slotIndex: 0 }],
        [{ type: 'USE_ITEM', entityIds: [GUEST.hero], slotIndex: 1 }]);
    at(55,
        [{ type: 'BUILD_STRUCTURE', buildingType: 'Wall', targetX: 340, targetY: 260, entityIds: [HOST.worker] }],
        [{ type: 'BUILD_STRUCTURE', buildingType: 'Gate', targetX: 1060, targetY: 1140, entityIds: [GUEST.worker] }]);
    at(60,
        [{ type: 'UPGRADE_BUILDING', targetEntityId: HOST.tower, buildingType: 'Flak' }],
        [{ type: 'UPGRADE_BUILDING', targetEntityId: GUEST.tower, buildingType: 'Flak' }]);
    at(66,
        [{ type: 'RESEARCH', techName: 'Melee', targetEntityId: HOST.blacksmith }],
        [{ type: 'RESEARCH', techName: 'Ranged', targetEntityId: GUEST.blacksmith }]);
    at(72,
        [{ type: 'TRAIN_UNIT', targetEntityId: HOST.barracks, unitName: 'Mage' }],
        [{ type: 'TRAIN_UNIT', targetEntityId: GUEST.barracks, unitName: 'Healer' }]);
    at(80,
        [{ type: 'CAST_SPELL', entityIds: [HOST.hero], spellName: 'Heal' }],
        [{ type: 'CAST_SPELL', entityIds: [GUEST.hero], spellName: 'Fireball' }]);
    at(88,
        [{ type: 'UNGARRISON', targetEntityId: HOST.barracks }],
        [{ type: 'UNGARRISON', targetEntityId: GUEST.barracks }]);
    at(96,
        [{ type: 'MOVE', entityIds: [HOST.hero, HOST.fighter], targetX: 700, targetY: 700 }],
        [{ type: 'PATROL', entityIds: [GUEST.hero, GUEST.fighter], targetX: 700, targetY: 700 }]);
    at(104,
        [{ type: 'COMMANDER_ABILITY', abilityName: 'mastery1', value: 10 }],
        [{ type: 'COMMANDER_ABILITY', abilityName: 'archetype', value: 2 }]);
    at(110,
        [{ type: 'TRAIN_UNIT', targetEntityId: HOST.base, unitName: 'Worker' }],
        [{ type: 'TRAIN_UNIT', targetEntityId: GUEST.base, unitName: 'Worker' }]);

    // Recurring move orders so the match never goes quiet between set pieces.
    for (let turn = 10; turn < TOTAL_TURNS; turn += 10) {
        at(turn,
            [{ type: 'MOVE', entityIds: [HOST.fighter], targetX: 400 + turn, targetY: 350 }],
            [{ type: 'MOVE', entityIds: [GUEST.fighter], targetX: 1000 - turn, targetY: 1050 }]);
    }
    return script;
}

interface MatchResult {
    hostChecksums: number[];
    guestChecksums: number[];
}

/**
 * Runs both peers turn by turn. After every turn (commands executed plus
 * LOCKSTEP_TICKS_PER_TURN simulation ticks on each side) the two state
 * checksums are compared. `tamperAfterTurn` corrupts only the guest, after
 * that turn's checksum, to prove divergence is detected.
 */
function runMatch(
    host: Peer,
    guest: Peer,
    turns: number,
    tamperAfterTurn?: number,
): MatchResult {
    const script = commandScript();
    const hostChecksums: number[] = [];
    const guestChecksums: number[] = [];
    let tampered = false;

    expect(guest.checksum()).toBe(host.checksum());

    for (let turn = 0; turn < turns; turn++) {
        expect(host.controller.currentTurn).toBe(turn);
        expect(guest.controller.currentTurn).toBe(turn);

        const scheduled = script.get(turn);
        for (const cmd of scheduled?.host ?? []) host.queue(cmd);
        for (const cmd of scheduled?.guest ?? []) guest.queue(cmd);

        expect(host.update(), `host must not stall on turn ${turn}`).toBe(true);
        host.deliverTo(guest);
        expect(guest.update(), `guest must not stall on turn ${turn}`).toBe(true);
        guest.deliverTo(host);

        expect(host.controller.currentTurn).toBe(turn + 1);
        expect(guest.controller.currentTurn).toBe(turn + 1);

        host.tickTurn();
        guest.tickTurn();

        const hostChecksum = host.checksum();
        const guestChecksum = guest.checksum();
        hostChecksums.push(hostChecksum);
        guestChecksums.push(guestChecksum);
        if (!tampered) {
            expect(guestChecksum, `checksum after turn ${turn}`).toBe(hostChecksum);
        }

        if (turn === tamperAfterTurn) {
            tampered = true;
            // A local-only simulation consumer on the guest: one extra PRNG
            // draw plus a unit only the guest moved. Nothing is sent.
            guest.run(() => {
                simulationRandom();
                Transform.x[HOST.fighter] += 25;
            });
        }
    }
    return { hostChecksums, guestChecksums };
}

// ---------------------------------------------------------------------------
// Guest lobby: host map arrives over the wire, never persisted
// ---------------------------------------------------------------------------

function stubGuestBrowser(guestOwnMap: CustomMapData): { store: Map<string, string>; rawMaps: () => string } {
    const store = new Map<string, string>();
    const seeded = JSON.stringify([...JSON.parse(JSON.stringify(PRESET_MAPS)) as CustomMapData[], guestOwnMap]);
    store.set('rts_custom_maps_v1', seeded);
    store.set('rts_player_name', 'GuestCommander');
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
    });
    // Minimal element stub covering the DOM API LobbyUI renders with
    // (style, text, attributes, child insertion). No layout is asserted here.
    const element = () => ({
        id: '', className: '', innerHTML: '', textContent: '', value: '', title: '',
        disabled: false, checked: false, type: '', placeholder: '',
        style: {} as Record<string, string>,
        dataset: {} as Record<string, string>,
        children: [] as unknown[],
        classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn(), contains: () => false },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        setAttribute: vi.fn(),
        removeAttribute: vi.fn(),
        appendChild: vi.fn(),
        append: vi.fn(),
        prepend: vi.fn(),
        replaceChildren: vi.fn(),
        remove: vi.fn(),
        focus: vi.fn(),
    });
    vi.stubGlobal('document', {
        createElement: () => element(),
        createTextNode: (text: string) => ({ textContent: text }),
        body: { appendChild: vi.fn() },
    });
    return { store, rawMaps: () => store.get('rts_custom_maps_v1')! };
}

describe('two-peer lockstep integration', () => {
    beforeEach(() => {
        // Command timestamps must not differ between the two peers' copies.
        vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        Masks.fill(0);
    });

    it('guest starts from the host map in memory only, then 120 turns stay in sync', () => {
        const hostMap = makeHostMap();
        const guestOwnMap: CustomMapData = {
            ...makeHostMap(),
            id: 'guest-own-map',
            name: 'Guest Own Map',
            createdAt: 10,
            modifiedAt: 20,
        };
        const { rawMaps } = stubGuestBrowser(guestOwnMap);
        const storageBefore = rawMaps();

        const onStartGame = vi.fn();
        const lobby = new LobbyUI({} as unknown as PeerConnection, {
            onStartGame,
            onExitToMenu: vi.fn(),
        });
        lobby.isHost = false;

        const lobbyState: LobbyStatePayload = {
            roomCode: 'TEST42',
            mapId: hostMap.id,
            mapName: hostMap.name,
            mapSize: { cols: hostMap.cols, rows: hostMap.rows },
            isCustomMap: true,
            customMapData: hostMap,
            playerStartGold: 500,
            playerStartWood: 300,
            fowEnabled: true,
            gameSpeed: 1,
            slots: [
                {
                    id: 'host-1', name: 'HostCommander', faction: 'Humans', heroType: 21,
                    heroName: 'Paladin', color: '#3b82f6', isReady: true, isHost: true, pingMs: 0,
                },
                {
                    id: 'guest-1', name: 'GuestCommander', faction: 'Orcs', heroType: 34,
                    heroName: 'Stormseer', color: '#ef4444', isReady: true, isHost: false, pingMs: 0,
                },
            ],
            allReady: true,
        };

        // The exact host -> guest packet sequence, over the JSON wire and
        // through the real PacketGuard before the lobby sees each packet.
        const wirePackets: NetworkPacket[] = [
            { type: 'LOBBY_STATE', payload: lobbyState },
            { type: 'MAP_DATA_TRANSFER', payload: hostMap },
            { type: 'GAME_START', seed: SEED, lobbyState },
        ];
        for (const packet of wirePackets) {
            const parsed = parseNetworkPacket(JSON.parse(JSON.stringify(packet)) as unknown);
            expect(parsed, `${packet.type} must pass PacketGuard`).not.toBeNull();
            (lobby as unknown as { handlePacket(p: NetworkPacket): void }).handlePacket(parsed!);
            // The host map must never reach the guest's persisted map storage.
            expect(rawMaps()).toBe(storageBefore);
            expect(rawMaps()).not.toContain(hostMap.id);
        }

        expect(onStartGame).toHaveBeenCalledTimes(1);
        const [startedState, startedSeed, startedAsHost] = onStartGame.mock.calls[0] as [LobbyStatePayload, number, boolean];
        expect(startedSeed).toBe(SEED);
        expect(startedAsHost).toBe(false);
        expect(startedState.customMapData).toEqual(hostMap);
        expect(CustomMapStorage.getMap(hostMap.id)).toBeNull();
        expect(CustomMapStorage.getAllMaps().map(m => m.id)).toContain('guest-own-map');
        expect(CustomMapStorage.getAllMaps().map(m => m.id)).not.toContain(hostMap.id);
        expect(rawMaps()).toBe(storageBefore);

        // Both peers build the match from the same map: the host from its
        // own copy, the guest from the in-memory copy it just received.
        const { host, guest } = makePeerPair(startedState.customMapData!, startedSeed);
        const { hostChecksums, guestChecksums } = runMatch(host, guest, TOTAL_TURNS);

        expect(host.controller.currentTurn).toBe(TOTAL_TURNS);
        expect(guest.controller.currentTurn).toBe(TOTAL_TURNS);
        expect(guestChecksums).toEqual(hostChecksums);
        expect(new Set(hostChecksums).size).toBeGreaterThan(TOTAL_TURNS / 2);

        // The production checksum samples were exchanged and compared by the
        // controllers themselves, and neither side reported a desync.
        const expectedSamples = [0, CHECKSUM_INTERVAL_TURNS, 2 * CHECKSUM_INTERVAL_TURNS];
        expect(host.receivedChecksumTurns).toEqual(expectedSamples);
        expect(guest.receivedChecksumTurns).toEqual(expectedSamples);
        expect(host.desyncs).toEqual([]);
        expect(guest.desyncs).toEqual([]);

        // Both peers executed exactly the same commands in the same order,
        // covering every command kind in the script for both players.
        expect(guest.game.log).toEqual(host.game.log);
        const kinds = new Set(host.game.log.map(entry => entry.split(':')[1]));
        expect([...kinds].sort()).toEqual([
            'BUILD_STRUCTURE', 'CANCEL_TRAIN', 'CAST_SPELL', 'COMMANDER_ABILITY',
            'MORALE_ABILITY', 'MOVE', 'PATROL', 'POSSESS', 'RESEARCH',
            'SET_STANCE', 'TRAIN_UNIT', 'UNGARRISON', 'UPGRADE_BUILDING', 'USE_ITEM',
        ]);
        for (const player of [0, 1]) {
            expect(host.game.log.some(entry => entry.startsWith(`${player}:`))).toBe(true);
        }

        // Resource pools and researched tech also end identical.
        for (const key of ['resources', 'wood', 'stone', 'food', 'aiResources', 'aiWood', 'aiStone', 'aiFood'] as const) {
            expect(guest.game[key]).toBe(host.game[key]);
        }
        expect(guest.game.tech).toEqual(host.game.tech);
        expect(host.game.tech[0].Melee).toBe(2);
        expect(host.game.tech[1].Ranged).toBe(2);
    });

    it('detects divergence: a guest-only state change desyncs at the next checksum sample', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const { host, guest } = makePeerPair(makeHostMap(), SEED);

        // Tamper after turn 48; the next production sample is turn 50.
        const { hostChecksums, guestChecksums } = runMatch(host, guest, 56, 48);

        expect(guestChecksums.slice(0, 49)).toEqual(hostChecksums.slice(0, 49));
        expect(guestChecksums[49]).not.toBe(hostChecksums[49]);

        // Both controllers detect it from the exchanged turn-50 checksums,
        // each seeing the other's checksum as the remote one.
        expect(host.desyncs).toHaveLength(1);
        expect(guest.desyncs).toHaveLength(1);
        expect(host.desyncs[0].turn).toBe(CHECKSUM_INTERVAL_TURNS);
        expect(guest.desyncs[0].turn).toBe(CHECKSUM_INTERVAL_TURNS);
        expect(host.desyncs[0].localChecksum).not.toBe(host.desyncs[0].remoteChecksum);
        expect(host.desyncs[0].localChecksum).toBe(guest.desyncs[0].remoteChecksum);
        expect(guest.desyncs[0].localChecksum).toBe(host.desyncs[0].remoteChecksum);
    });
});
