/**
 * Runtime validation for packets received over the PeerJS data channel (AUD-C03).
 *
 * The remote peer is untrusted: `conn.on('data')` hands us whatever the other
 * side serialised. TypeScript types are erased at runtime, so every packet is
 * checked against its NetworkPacket variant here and dropped when it does not
 * match. String fields are length-capped and colours must be plain hex values,
 * which also keeps peer data out of CSS/HTML contexts (see sanitize.ts).
 */
import type { CustomMapData } from '../config/CustomScenarioTypes';
import type {
    ChatMessagePayload,
    DesyncReportPayload,
    LobbyStatePayload,
    LockstepTurnPayload,
    NetworkCommand,
    NetworkCommandType,
    NetworkPacket,
    PlayerSlot,
    TacticalPingPayload,
} from './NetworkTypes';
import { isSafeColor } from './sanitize';

export const LIMITS = {
    shortText: 32,
    chat: 200,
    longText: 2000,
    thumbnail: 512 * 1024,
    maxSlots: 8,
    maxCommandsPerTurn: 256,
    maxEntityIds: 512,
    minMapSide: 8,
    maxMapSide: 512,
    maxMapObjects: 4096,
} as const;

type Obj = Record<string, unknown>;

const FACTIONS = ['Humans', 'Orcs', 'Undead', 'NightElves'] as const;
const AI_DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Brutal', 'Endless'] as const;
const CHAT_CHANNELS = ['all', 'team'] as const;
const PING_TYPES = ['attack', 'defend', 'retreat', 'warning'] as const;
const COMMAND_TYPES: readonly NetworkCommandType[] = [
    'MOVE', 'ATTACK_TARGET', 'ATTACK_MOVE', 'HOLD_POSITION', 'STOP', 'SET_STANCE',
    'CAST_SPELL', 'TRAIN_UNIT', 'CANCEL_TRAIN', 'BUILD_STRUCTURE', 'UPGRADE_BUILDING',
    'BUY_ITEM', 'DROP_ITEM', 'USE_ITEM', 'REVIVE_HERO',
    'PATROL', 'POSSESS', 'UNGARRISON', 'RESEARCH', 'MORALE_ABILITY', 'COMMANDER_ABILITY', 'UI_ACTION', 'SET_RALLY',
];
const VALID_TILE_IDS = new Set([0, 1, 2, 3, 4, 5, 6]);

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isOneOf = <T extends string>(v: unknown, values: readonly T[]): v is T =>
    typeof v === 'string' && (values as readonly string[]).includes(v);
const optional = (v: unknown, check: (x: unknown) => boolean) => v === undefined || check(v);

function isPoint(v: unknown): boolean {
    return isObj(v) && isNum(v.x) && isNum(v.y);
}

function isBoundedArray(v: unknown, max: number, item: (x: unknown) => boolean): boolean {
    return Array.isArray(v) && v.length <= max && v.every(item);
}

export function isPlayerSlot(v: unknown): v is PlayerSlot {
    return isObj(v)
        && isStr(v.id, 128)
        && isStr(v.name, LIMITS.shortText)
        && isOneOf(v.faction, FACTIONS)
        && isInt(v.heroType)
        && isStr(v.heroName, LIMITS.shortText)
        && isSafeColor(v.color)
        && isBool(v.isReady)
        && isBool(v.isHost)
        && isNum(v.pingMs);
}

/** SLOT_UPDATE carries a partial slot: every present field must still be valid. */
export function isPartialPlayerSlot(v: unknown): v is Partial<PlayerSlot> {
    if (!isObj(v)) return false;
    const checks: Record<keyof PlayerSlot, (x: unknown) => boolean> = {
        id: x => isStr(x, 128),
        name: x => isStr(x, LIMITS.shortText),
        faction: x => isOneOf(x, FACTIONS),
        heroType: isInt,
        heroName: x => isStr(x, LIMITS.shortText),
        color: isSafeColor,
        isReady: isBool,
        isHost: isBool,
        pingMs: isNum,
    };
    return Object.keys(v).every(key =>
        key in checks && checks[key as keyof PlayerSlot](v[key]));
}

export function isCustomMapData(v: unknown): v is CustomMapData {
    if (!isObj(v)) return false;
    const { cols, rows, tileGrid } = v;
    if (!isInt(cols) || !isInt(rows)) return false;
    if (cols < LIMITS.minMapSide || cols > LIMITS.maxMapSide) return false;
    if (rows < LIMITS.minMapSide || rows > LIMITS.maxMapSide) return false;
    if (!Array.isArray(tileGrid) || tileGrid.length !== rows) return false;
    for (const row of tileGrid) {
        if (!Array.isArray(row) || row.length !== cols) return false;
        for (const tile of row) if (!VALID_TILE_IDS.has(tile as number)) return false;
    }
    const objects = (x: unknown) => isBoundedArray(x, LIMITS.maxMapObjects, isPoint);
    return isInt(v.version)
        && isStr(v.id, 128)
        && isStr(v.name, 64)
        && isStr(v.subtitle, 128)
        && isStr(v.description, LIMITS.longText)
        && isStr(v.storyBriefing, LIMITS.longText)
        && optional(v.author, x => isStr(x, 64))
        && isNum(v.createdAt)
        && isNum(v.modifiedAt)
        && isOneOf(v.playerFaction, FACTIONS)
        && isOneOf(v.aiFaction, FACTIONS)
        && isOneOf(v.aiDifficulty, AI_DIFFICULTIES)
        && optional(v.aiVsAI, isBool)
        && isStr(v.heroName, LIMITS.shortText)
        && isInt(v.heroType)
        && isObj(v.playerStart)
        && isNum(v.playerStart.gold) && isNum(v.playerStart.wood)
        && isNum(v.playerStart.stone) && isNum(v.playerStart.food)
        && isBool(v.fowEnabled)
        && optional(v.startDarkness, isBool)
        && isPoint(v.playerBase)
        && isPoint(v.enemyBase)
        && objects(v.resourceNodes)
        && objects(v.treeNodes)
        && objects(v.stoneNodes)
        && objects(v.camps)
        && objects(v.shops)
        && objects(v.placedUnits)
        && objects(v.placedBuildings)
        && isBoundedArray(v.objectives, 64, isObj)
        && optional(v.thumbnail, x => isStr(x, LIMITS.thumbnail));
}

export function isLobbyState(v: unknown): v is LobbyStatePayload {
    return isObj(v)
        && isStr(v.roomCode, 64)
        && isStr(v.mapId, 128)
        && isStr(v.mapName, 64)
        && isObj(v.mapSize) && isInt(v.mapSize.cols) && isInt(v.mapSize.rows)
        && isBool(v.isCustomMap)
        && optional(v.customMapData, isCustomMapData)
        && isNum(v.playerStartGold)
        && isNum(v.playerStartWood)
        && isBool(v.fowEnabled)
        && isNum(v.gameSpeed)
        && isBoundedArray(v.slots, LIMITS.maxSlots, isPlayerSlot)
        && isBool(v.allReady);
}

export function isChatMessage(v: unknown): v is ChatMessagePayload {
    return isObj(v)
        && isStr(v.senderId, 128)
        && isStr(v.senderName, LIMITS.shortText)
        && isSafeColor(v.senderColor)
        && isStr(v.message, LIMITS.chat)
        && isOneOf(v.channel, CHAT_CHANNELS)
        && isNum(v.timestamp);
}

export function isTacticalPing(v: unknown): v is TacticalPingPayload {
    return isObj(v)
        && isStr(v.senderName, LIMITS.shortText)
        && isSafeColor(v.senderColor)
        && isNum(v.x) && isNum(v.y)
        && isOneOf(v.pingType, PING_TYPES)
        && isNum(v.timestamp);
}

export function isNetworkCommand(v: unknown): v is NetworkCommand {
    return isObj(v)
        && isOneOf(v.type, COMMAND_TYPES)
        && isInt(v.playerIndex) && v.playerIndex >= 0 && v.playerIndex < LIMITS.maxSlots
        && optional(v.entityIds, x => isBoundedArray(x, LIMITS.maxEntityIds, isInt))
        && optional(v.targetX, isNum)
        && optional(v.targetY, isNum)
        && optional(v.queue, isBool)
        && optional(v.facingAngle, isNum)
        && optional(v.targetEntityId, isInt)
        && optional(v.spellName, x => isStr(x, 64))
        && optional(v.unitType, isInt)
        && optional(v.buildingType, x => isStr(x, 64))
        && optional(v.unitName, x => isStr(x, 64))
        && optional(v.itemId, x => isStr(x, 64))
        && optional(v.slotIndex, isInt)
        && optional(v.stance, isInt)
        && optional(v.techName, x => isStr(x, 64))
        && optional(v.abilityName, x => isStr(x, 64))
        && optional(v.value, isInt)
        && optional(v.actionName, x => isStr(x, 64))
        && optional(v.actorId, isInt)
        && optional(v.param, x => isStr(x, 64))
        && isNum(v.timestamp);
}

export function isLockstepTurn(v: unknown): v is LockstepTurnPayload {
    return isObj(v)
        && isInt(v.turn) && v.turn >= 0
        && isBoundedArray(v.commands, LIMITS.maxCommandsPerTurn, isNetworkCommand)
        && optional(v.stateChecksum, isNum);
}

export function isDesyncReport(v: unknown): v is DesyncReportPayload {
    return isObj(v)
        && isInt(v.turn)
        && isNum(v.localChecksum)
        && isNum(v.remoteChecksum)
        && isInt(v.localEntitiesCount);
}

/**
 * Returns the packet when it matches a known NetworkPacket variant, otherwise null.
 * Callers must drop null packets without acting on them.
 */
export function parseNetworkPacket(data: unknown): NetworkPacket | null {
    if (!isObj(data) || typeof data.type !== 'string') return null;
    const p = data;
    switch (p.type) {
        case 'PING':
            return isNum(p.timestamp) ? (p as NetworkPacket) : null;
        case 'PONG':
            return isNum(p.origTimestamp) && isNum(p.ping) ? (p as NetworkPacket) : null;
        case 'LOBBY_STATE':
            return isLobbyState(p.payload) ? (p as NetworkPacket) : null;
        case 'SLOT_UPDATE':
            return isPartialPlayerSlot(p.payload) ? (p as NetworkPacket) : null;
        case 'MAP_DATA_TRANSFER':
            return isCustomMapData(p.payload) ? (p as NetworkPacket) : null;
        case 'CHAT_MESSAGE':
            return isChatMessage(p.payload) ? (p as NetworkPacket) : null;
        case 'TACTICAL_PING':
            return isTacticalPing(p.payload) ? (p as NetworkPacket) : null;
        case 'GAME_START':
            return isInt(p.seed) && isLobbyState(p.lobbyState) ? (p as NetworkPacket) : null;
        case 'LOCKSTEP_TURN':
            return isLockstepTurn(p.payload) ? (p as NetworkPacket) : null;
        case 'DESYNC_DETECTED':
            return isDesyncReport(p.payload) ? (p as NetworkPacket) : null;
        case 'PLAYER_PAUSE':
            return isBool(p.isPaused) && isStr(p.requestedBy, 128) ? (p as NetworkPacket) : null;
        default:
            return null;
    }
}

/**
 * Packet types only the host may send (lobby authority). A host receiving one
 * of these is being spoofed by its guest and must drop it: GAME_START would
 * force-start a match with an attacker-chosen seed/lobby, LOBBY_STATE would
 * overwrite the host's lobby, MAP_DATA_TRANSFER would replace the host's
 * lobby map with a guest-chosen one.
 */
const HOST_ONLY_PACKET_TYPES: ReadonlySet<string> = new Set([
    'GAME_START',
    'LOBBY_STATE',
    'MAP_DATA_TRANSFER',
]);

export function isHostOnlyPacket(type: string): boolean {
    return HOST_ONLY_PACKET_TYPES.has(type);
}
