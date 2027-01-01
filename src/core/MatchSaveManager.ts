import type { Game } from '../Game';
import { safeParseJson } from './storage';
import type { ScenarioConfig } from '../config/Scenarios';
import type { AIPersonalityId } from '../ai/AIPersonality';
import type { TechState } from '../combat/TechState';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    ConstructionProgress,
    DynasticAgeState,
    Faction,
    Flying,
    GlobalCelestialState,
    Masks,
    MoraleState,
    Render,
    SacredSiteState,
    Squad,
    Transform,
    UnitLayer,
    UnitStance,
    UnitType,
    VeterancyState,
    WorkerState,
} from '../ecs/Components';
import { isBuildingType, isFlyingType } from '../ecs/structureTypes';
import type { WeatherType } from '../weather/WeatherManager';

export const MATCH_SAVE_STORAGE_KEY = 'iron_aether_match_saves_v1'; // gitleaks:allow
export const MATCH_SAVE_VERSION = 1;
export const MAX_SAVE_SLOTS = 6;
export const QUICKSAVE_SLOT_ID = 'quicksave';

export interface SavedEntityRecord {
    unitType: number;
    faction: number;
    masks: number;
    x: number;
    y: number;
    z: number;
    rotation: number;
    color: number;
    radius: number;
    hp: number;
    maxHp: number;
    damage: number;
    attackRange: number;
    damageType: number;
    armorType: number;
    stance: number;
    squad: number;
    workerState: number;
    constructionProgress: number;
    veterancyKills: number;
    veterancyRank: number;
    veterancyXp: number;
    morale: number;
    formationType: number;
    flying: number;
    layer: number;
    rallyX?: number;
    rallyY?: number;
}

export interface SavedResourceNodeReserve {
    x: number;
    y: number;
    remaining: number;
    maxAmount: number;
}

export interface MatchSaveSlotMeta {
    slotId: string;
    label: string;
    savedAt: number;
    scenarioName: string;
    playerFaction: string;
    aiFaction: string;
    biome: string;
    aiDifficulty: string;
    gameTime: number;
    entityCount: number;
}

export interface MatchSaveSnapshot {
    version: number;
    meta: MatchSaveSlotMeta;
    scenario: ScenarioConfig;
    seed: number;
    gameTime: number;
    simTick: number;
    timeOfDay: number;
    currentWeather: WeatherType;
    playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiDifficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless';
    aiPersonality: AIPersonalityId;
    fowEnabled: boolean;
    cols: number;
    rows: number;
    camera: { x: number; y: number; scale: number };
    economy: {
        resources: number;
        wood: number;
        stone: number;
        food: number;
        aiResources: number;
        aiWood: number;
        aiStone: number;
        aiFood: number;
    };
    score: {
        killsBlue: number;
        lossesBlue: number;
        killsRed: number;
        lossesRed: number;
    };
    tech: [TechState, TechState];
    dynasticAges: [number, number, number, number];
    sacredSites: {
        controllingFaction: [number, number, number];
        capturingFaction: [number, number, number];
        captureProgress: [number, number, number];
        holdTimers?: [number, number];
    };
    nodeReserves: {
        gold: SavedResourceNodeReserve[];
        wood: SavedResourceNodeReserve[];
        stone: SavedResourceNodeReserve[];
    };
    entities: SavedEntityRecord[];
}

function readSaveMap(): Record<string, MatchSaveSnapshot> {
    try {
        const raw = localStorage.getItem(MATCH_SAVE_STORAGE_KEY);
        if (!raw) return {};
        const parsed = safeParseJson(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const result: Record<string, MatchSaveSnapshot> = {};
        for (const [key, val] of Object.entries(parsed)) {
            if (isValidMatchSaveSnapshot(val)) {
                result[key] = val;
            }
        }
        return result;
    } catch {
        return {};
    }
}

function writeSaveMap(map: Record<string, MatchSaveSnapshot>): boolean {
    try {
        localStorage.setItem(MATCH_SAVE_STORAGE_KEY, JSON.stringify(map));
        return true;
    } catch {
        return false;
    }
}

export function isValidMatchSaveSnapshot(val: unknown): val is MatchSaveSnapshot {
    if (!val || typeof val !== 'object') return false;
    const snap = val as Partial<MatchSaveSnapshot>;
    const isRecord = (v: unknown): v is Record<string, unknown> =>
        Boolean(v) && typeof v === 'object' && !Array.isArray(v);
    if (
        snap.version !== MATCH_SAVE_VERSION ||
        typeof snap.meta?.slotId !== 'string' ||
        typeof snap.meta?.label !== 'string' ||
        typeof snap.meta?.savedAt !== 'number' ||
        typeof snap.seed !== 'number' ||
        !Number.isFinite(snap.seed) ||
        typeof snap.gameTime !== 'number' ||
        !Number.isFinite(snap.gameTime) ||
        !Array.isArray(snap.entities) ||
        !snap.scenario || typeof snap.scenario.id !== 'string' ||
        !snap.economy || typeof snap.economy.resources !== 'number' ||
        !Array.isArray(snap.tech) || snap.tech.length < 2 ||
        !Array.isArray(snap.dynasticAges) || snap.dynasticAges.length < 2 ||
        !isRecord(snap.sacredSites) ||
        !Array.isArray(snap.sacredSites.controllingFaction) ||
        !Array.isArray(snap.sacredSites.capturingFaction) ||
        !Array.isArray(snap.sacredSites.captureProgress) ||
        !isRecord(snap.nodeReserves) ||
        !Array.isArray(snap.nodeReserves.gold) ||
        !Array.isArray(snap.nodeReserves.wood) ||
        !Array.isArray(snap.nodeReserves.stone) ||
        !isRecord(snap.camera) ||
        !isRecord(snap.score)
    ) {
        return false;
    }
    return snap.entities.every(
        (e) =>
            isRecord(e) &&
            typeof e.id === 'number' &&
            typeof e.x === 'number' &&
            typeof e.y === 'number'
    );
}

/** Captures the live match state into a serializable snapshot. */
export function captureMatchSnapshot(game: Game, slotId: string, customLabel?: string): MatchSaveSnapshot | null {
    if (!game.currentScenario) return null;

    const entities: SavedEntityRecord[] = [];
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const i = dense[k];
        const mask = Masks[i];
        if ((mask & ComponentMask.Transform) === 0) continue;
        const uType = UnitType[i];
        // Skip transient projectiles & corpses
        if (uType === 3 || uType === 14 || uType === 55 || uType === 38) continue;
        if ((mask & ComponentMask.Combat) !== 0 && Combat.hp[i] <= 0) continue;

        const rally = game.waypoints?.getRallyPoint(i);
        const rec: SavedEntityRecord = {
            unitType: uType,
            faction: Faction[i],
            masks: mask,
            x: Math.round(Transform.x[i] * 10) / 10,
            y: Math.round(Transform.y[i] * 10) / 10,
            z: Math.round(Transform.z[i] * 10) / 10,
            rotation: Math.round(Transform.rotation[i] * 100) / 100,
            color: Render.color[i],
            radius: Render.radius[i],
            hp: Math.round(Combat.hp[i] * 10) / 10,
            maxHp: Math.round(Combat.maxHp[i] * 10) / 10,
            damage: Combat.damage[i],
            attackRange: Combat.attackRange[i],
            damageType: Combat.damageType[i],
            armorType: Combat.armorType[i],
            stance: UnitStance[i],
            squad: Squad[i],
            workerState: WorkerState[i],
            constructionProgress: ConstructionProgress[i],
            veterancyKills: VeterancyState.kills[i],
            veterancyRank: VeterancyState.rank[i],
            veterancyXp: VeterancyState.xp[i],
            morale: Math.round(MoraleState.morale[i] * 10) / 10,
            formationType: MoraleState.formationType[i],
            flying: Flying[i],
            layer: UnitLayer[i],
        };
        if (rally) {
            rec.rallyX = Math.round(rally.x);
            rec.rallyY = Math.round(rally.y);
        }
        entities.push(rec);
    }

    const packNodes = (nodes: { x: number; y: number; amount?: number; maxAmount?: number }[]): SavedResourceNodeReserve[] =>
        nodes.map(n => ({
            x: n.x,
            y: n.y,
            remaining: n.amount ?? n.maxAmount ?? 1000,
            maxAmount: n.maxAmount ?? 1000,
        }));

    const scenarioClone = structuredClone(game.currentScenario);
    const biomeLabel = scenarioClone.biome ?? 'Temperate';
    const label = (customLabel?.trim() || (slotId === QUICKSAVE_SLOT_ID ? 'Quicksave' : scenarioClone.name || 'Skirmish')).slice(0, 48);

    return {
        version: MATCH_SAVE_VERSION,
        meta: {
            slotId,
            label,
            savedAt: Date.now(),
            scenarioName: scenarioClone.name || 'Custom Skirmish',
            playerFaction: game.playerFaction,
            aiFaction: game.aiFaction,
            biome: biomeLabel,
            aiDifficulty: game.aiDifficulty,
            gameTime: Math.floor(game.gameTime),
            entityCount: entities.length,
        },
        scenario: scenarioClone,
        seed: game.currentSeed,
        gameTime: game.gameTime,
        simTick: game.simTick,
        timeOfDay: GlobalCelestialState.timeOfDay,
        currentWeather: game.weatherManager?.currentWeather ?? 'Clear',
        playerFaction: game.playerFaction as 'Humans' | 'Orcs' | 'Undead' | 'NightElves',
        aiFaction: game.aiFaction as 'Humans' | 'Orcs' | 'Undead' | 'NightElves',
        aiDifficulty: game.aiDifficulty as 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Endless',
        aiPersonality: game.aiPersonality,
        fowEnabled: game.fowEnabled,
        cols: game.cols,
        rows: game.rows,
        camera: { x: game.camera.x, y: game.camera.y, scale: game.camera.scale },
        economy: {
            resources: Math.floor(game.resources),
            wood: Math.floor(game.wood),
            stone: Math.floor(game.stone),
            food: Math.floor(game.food),
            aiResources: Math.floor(game.aiResources),
            aiWood: Math.floor(game.aiWood),
            aiStone: Math.floor(game.aiStone),
            aiFood: Math.floor(game.aiFood),
        },
        score: {
            killsBlue: game.killsBlue,
            lossesBlue: game.lossesBlue,
            killsRed: game.killsRed,
            lossesRed: game.lossesRed,
        },
        tech: [structuredClone(game.tech[0]), structuredClone(game.tech[1])],
        dynasticAges: [
            DynasticAgeState.currentAge[0] || 1,
            DynasticAgeState.currentAge[1] || 1,
            DynasticAgeState.currentAge[2] || 1,
            DynasticAgeState.currentAge[3] || 1,
        ],
        sacredSites: {
            controllingFaction: [
                SacredSiteState.controllingFaction[0],
                SacredSiteState.controllingFaction[1],
                SacredSiteState.controllingFaction[2],
            ],
            capturingFaction: [
                SacredSiteState.capturingFaction[0],
                SacredSiteState.capturingFaction[1],
                SacredSiteState.capturingFaction[2],
            ],
            captureProgress: [
                SacredSiteState.captureProgress[0],
                SacredSiteState.captureProgress[1],
                SacredSiteState.captureProgress[2],
            ],
            holdTimers: [game.sacredHoldTimers[0], game.sacredHoldTimers[1]],
        },
        nodeReserves: {
            gold: packNodes(game.mapManager.resourceNodes),
            wood: packNodes(game.mapManager.treeNodes),
            stone: packNodes(game.mapManager.stoneNodes),
        },
        entities,
    };
}

export function saveMatchSnapshot(snapshot: MatchSaveSnapshot): boolean {
    const map = readSaveMap();
    map[snapshot.meta.slotId] = snapshot;
    // Trim oldest non-quicksave slots if storage grows past MAX_SAVE_SLOTS
    const keys = Object.keys(map);
    if (keys.length > MAX_SAVE_SLOTS) {
        const sorted = keys
            .filter(k => k !== QUICKSAVE_SLOT_ID && k !== snapshot.meta.slotId)
            .sort((a, b) => map[a].meta.savedAt - map[b].meta.savedAt);
        while (Object.keys(map).length > MAX_SAVE_SLOTS && sorted.length > 0) {
            const oldest = sorted.shift();
            if (oldest) delete map[oldest];
        }
    }
    return writeSaveMap(map);
}

export function listMatchSaves(): MatchSaveSlotMeta[] {
    const map = readSaveMap();
    return Object.values(map)
        .map(s => s.meta)
        .sort((a, b) => b.savedAt - a.savedAt);
}

export function loadMatchSnapshot(slotId: string): MatchSaveSnapshot | null {
    const map = readSaveMap();
    return map[slotId] ?? null;
}

export function deleteMatchSave(slotId: string): boolean {
    const map = readSaveMap();
    if (!(slotId in map)) return false;
    delete map[slotId];
    return writeSaveMap(map);
}

/** Applies a previously captured snapshot onto an initialized Game instance. */
export function applyMatchSnapshotToGame(game: Game, snapshot: MatchSaveSnapshot): boolean {
    if (!isValidMatchSaveSnapshot(snapshot)) return false;

    // 1. Rebuild deterministic map, elevation, fords, and managers via startGame
    game.aiPersonality = snapshot.aiPersonality;
    game.fowEnabled = snapshot.fowEnabled;
    game.startGame(snapshot.scenario, { seed: snapshot.seed });

    // 2. Clear initial spawned entities and graphics cleanly
    const existingCount = ActiveEntities.count;
    const toRemove: number[] = [];
    for (let k = 0; k < existingCount; k++) {
        toRemove.push(ActiveEntities.dense[k]);
    }
    for (const id of toRemove) {
        game.destroyEntity(id);
    }
    game.waypoints.reset();

    // 3. Reconstruct saved entities with exact stats, veterancy, morale, and rally points
    for (const rec of snapshot.entities) {
        const id = game.ecs.createEntity(rec.masks);
        if (id < 0) break;
        Masks[id] = rec.masks;
        UnitType[id] = rec.unitType;
        Faction[id] = rec.faction;
        Transform.x[id] = rec.x;
        Transform.y[id] = rec.y;
        Transform.z[id] = rec.z;
        Transform.prevX[id] = rec.x;
        Transform.prevY[id] = rec.y;
        Transform.rotation[id] = rec.rotation;
        Render.color[id] = rec.color;
        Render.radius[id] = rec.radius || (isBuildingType(rec.unitType) ? 24 : 10);
        Combat.hp[id] = rec.hp;
        Combat.maxHp[id] = rec.maxHp;
        Combat.damage[id] = rec.damage;
        Combat.attackRange[id] = rec.attackRange;
        Combat.damageType[id] = rec.damageType;
        Combat.armorType[id] = rec.armorType;
        Combat.attackCooldown[id] = 0;
        UnitStance[id] = rec.stance;
        Squad[id] = rec.squad;
        WorkerState[id] = rec.workerState;
        ConstructionProgress[id] = rec.constructionProgress;
        VeterancyState.kills[id] = rec.veterancyKills;
        VeterancyState.rank[id] = rec.veterancyRank;
        VeterancyState.xp[id] = rec.veterancyXp;
        MoraleState.morale[id] = rec.morale || 100;
        MoraleState.formationType[id] = rec.formationType || 0;
        Flying[id] = rec.flying || (isFlyingType(rec.unitType) ? 1 : 0);
        UnitLayer[id] = rec.layer || 0;
        if (rec.rallyX !== undefined && rec.rallyY !== undefined) {
            game.waypoints.setRallyPoint(id, rec.rallyX, rec.rallyY);
        }
    }

    // 4. Restore match clock, resources, score, tech, ages, objectives, and node reserves
    game.gameTime = snapshot.gameTime;
    game.simTick = snapshot.simTick;
    GlobalCelestialState.timeOfDay = snapshot.timeOfDay;
    if (game.weatherManager) {
        game.weatherManager.currentWeather = snapshot.currentWeather;
    }
    game.resources = snapshot.economy.resources;
    game.wood = snapshot.economy.wood;
    game.stone = snapshot.economy.stone;
    game.food = snapshot.economy.food;
    game.aiResources = snapshot.economy.aiResources;
    game.aiWood = snapshot.economy.aiWood;
    game.aiStone = snapshot.economy.aiStone;
    game.aiFood = snapshot.economy.aiFood;
    game.killsBlue = snapshot.score.killsBlue;
    game.lossesBlue = snapshot.score.lossesBlue;
    game.killsRed = snapshot.score.killsRed;
    game.lossesRed = snapshot.score.lossesRed;

    game.tech[0] = structuredClone(snapshot.tech[0]);
    game.tech[1] = structuredClone(snapshot.tech[1]);

    for (let f = 0; f < 4; f++) {
        DynasticAgeState.currentAge[f] = snapshot.dynasticAges[f] ?? 1;
    }
    for (let s = 0; s < 3; s++) {
        SacredSiteState.controllingFaction[s] = snapshot.sacredSites.controllingFaction[s] ?? -1;
        SacredSiteState.capturingFaction[s] = snapshot.sacredSites.capturingFaction[s] ?? -1;
        SacredSiteState.captureProgress[s] = snapshot.sacredSites.captureProgress[s] ?? 0;
    }
    game.sacredHoldTimers = [
        snapshot.sacredSites.holdTimers?.[0] ?? 0,
        snapshot.sacredSites.holdTimers?.[1] ?? 0,
    ];

    const restoreNodeList = (target: { x: number; y: number; amount?: number; maxAmount?: number; depleted?: boolean }[], saved: SavedResourceNodeReserve[]) => {
        for (let idx = 0; idx < target.length && idx < saved.length; idx++) {
            target[idx].amount = saved[idx].remaining;
            target[idx].maxAmount = saved[idx].maxAmount;
            target[idx].depleted = saved[idx].remaining <= 0;
        }
    };
    restoreNodeList(game.mapManager.resourceNodes, snapshot.nodeReserves.gold);
    restoreNodeList(game.mapManager.treeNodes, snapshot.nodeReserves.wood);
    restoreNodeList(game.mapManager.stoneNodes, snapshot.nodeReserves.stone);

    game.camera.x = snapshot.camera.x;
    game.camera.y = snapshot.camera.y;
    game.camera.scale = snapshot.camera.scale;
    game.worldContainer.position.set(game.camera.x, game.camera.y);
    game.worldContainer.scale.set(game.camera.scale);
    game.renderManager.fowUpdateTimer = 1;
    game.renderManager.minimapUpdateTimer = 1;
    game.mapNeedsRedraw = true;
    game.isPaused = false;
    game.isPlaying = true;

    return true;
}

export function formatSaveClock(seconds: number): string {
    const mins = Math.floor(Math.max(0, seconds) / 60);
    const secs = Math.floor(Math.max(0, seconds) % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
