import { describe, expect, it } from 'vitest';
import { isHostOnlyPacket, parseNetworkPacket } from '../PacketGuard';
import { escapeHtml, safeColor, FALLBACK_COLOR } from '../sanitize';

const slot = {
    id: 'peer-1', name: 'Alice', faction: 'Humans', heroType: 0, heroName: 'Paladin',
    color: '#3b82f6', isReady: false, isHost: true, pingMs: 0,
};
const lobby = {
    roomCode: 'A7X9', mapId: 'm1', mapName: 'Map', mapSize: { cols: 64, rows: 64 },
    isCustomMap: false, playerStartGold: 500, playerStartWood: 200, fowEnabled: true,
    gameSpeed: 1, slots: [slot], allReady: false,
};
const chat = { senderId: 'p', senderName: 'Bob', senderColor: '#ef4444', message: 'hi', channel: 'all', timestamp: 1 };

function map(overrides: Record<string, unknown> = {}) {
    const cols = 8, rows = 8;
    return {
        version: 1, id: 'custom-1', name: 'Arena', subtitle: '', description: '', storyBriefing: '',
        createdAt: 1, modifiedAt: 1, cols, rows,
        tileGrid: Array.from({ length: rows }, () => Array(cols).fill(0)),
        playerFaction: 'Humans', aiFaction: 'Orcs', aiDifficulty: 'Easy',
        heroName: 'Paladin', heroType: 0,
        playerStart: { gold: 1, wood: 1, stone: 1, food: 1 }, fowEnabled: true,
        playerBase: { x: 1, y: 1 }, enemyBase: { x: 6, y: 6 },
        resourceNodes: [], treeNodes: [], stoneNodes: [], camps: [], shops: [],
        placedUnits: [], placedBuildings: [], objectives: [],
        ...overrides,
    };
}

describe('sanitize', () => {
    it('escapes HTML metacharacters', () => {
        expect(escapeHtml('<img src=x onerror="a()">&\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
        expect(escapeHtml(undefined)).toBe('');
    });
    it('only accepts hex colours', () => {
        expect(safeColor('#abc')).toBe('#abc');
        expect(safeColor('#3b82f6')).toBe('#3b82f6');
        expect(safeColor('red;background:url(x)')).toBe(FALLBACK_COLOR);
        expect(safeColor(42)).toBe(FALLBACK_COLOR);
    });
});

describe('parseNetworkPacket', () => {
    it('accepts well-formed packets', () => {
        expect(parseNetworkPacket({ type: 'PING', timestamp: 1 })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'PONG', origTimestamp: 1, ping: 3 })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'LOBBY_STATE', payload: lobby })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'SLOT_UPDATE', payload: { isReady: true } })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'CHAT_MESSAGE', payload: chat })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'GAME_START', seed: 42, lobbyState: lobby })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'MAP_DATA_TRANSFER', payload: map() })).not.toBeNull();
        expect(parseNetworkPacket({
            type: 'LOCKSTEP_TURN',
            payload: { turn: 3, commands: [{ type: 'MOVE', playerIndex: 1, entityIds: [1, 2], targetX: 10, targetY: 5, timestamp: 1 }] },
        })).not.toBeNull();
        expect(parseNetworkPacket({ type: 'PLAYER_PAUSE', isPaused: true, requestedBy: 'p' })).not.toBeNull();
    });

    it('rejects non-objects and unknown types', () => {
        expect(parseNetworkPacket(null)).toBeNull();
        expect(parseNetworkPacket('PING')).toBeNull();
        expect(parseNetworkPacket({ type: 'EVAL', code: 'x' })).toBeNull();
    });

    it('rejects XSS-shaped slot and chat payloads', () => {
        expect(parseNetworkPacket({ type: 'SLOT_UPDATE', payload: { name: 'x'.repeat(33) } })).toBeNull();
        expect(parseNetworkPacket({ type: 'SLOT_UPDATE', payload: { color: 'red" onmouseover="a()' } })).toBeNull();
        expect(parseNetworkPacket({ type: 'SLOT_UPDATE', payload: { faction: '<script>' } })).toBeNull();
        expect(parseNetworkPacket({ type: 'SLOT_UPDATE', payload: { isAdmin: true } })).toBeNull();
        expect(parseNetworkPacket({ type: 'CHAT_MESSAGE', payload: { ...chat, senderColor: 'url(javascript:a)' } })).toBeNull();
        expect(parseNetworkPacket({ type: 'CHAT_MESSAGE', payload: { ...chat, message: 'x'.repeat(201) } })).toBeNull();
    });

    it('accepts the lockstep command types and fields added for block 7', () => {
        const turn = (command: Record<string, unknown>) =>
            parseNetworkPacket({ type: 'LOCKSTEP_TURN', payload: { turn: 1, commands: [{ playerIndex: 0, timestamp: 1, ...command }] } });
        expect(turn({ type: 'PATROL', entityIds: [1], targetX: 1, targetY: 2 })).not.toBeNull();
        expect(turn({ type: 'RESEARCH', techName: 'Melee', targetEntityId: 3 })).not.toBeNull();
        expect(turn({ type: 'MORALE_ABILITY', abilityName: 'formation', value: 2, entityIds: [1] })).not.toBeNull();
        expect(turn({ type: 'COMMANDER_ABILITY', abilityName: 'power', slotIndex: 1, targetX: 0, targetY: 0 })).not.toBeNull();
        expect(turn({ type: 'BUY_HERO', unitType: 21 })).toBeNull();
        expect(turn({ type: 'RESEARCH', techName: 'x'.repeat(65) })).toBeNull();
        expect(turn({ type: 'MORALE_ABILITY', abilityName: 'formation', value: 1.5 })).toBeNull();
        expect(turn({ type: 'COMMANDER_ABILITY', abilityName: 42 })).toBeNull();
    });

    it('rejects malformed maps and commands', () => {
        expect(parseNetworkPacket({ type: 'MAP_DATA_TRANSFER', payload: map({ cols: 100000 }) })).toBeNull();
        expect(parseNetworkPacket({ type: 'MAP_DATA_TRANSFER', payload: map({ tileGrid: [[0]] }) })).toBeNull();
        expect(parseNetworkPacket({ type: 'MAP_DATA_TRANSFER', payload: map({ id: 42 }) })).toBeNull();
        expect(parseNetworkPacket({
            type: 'LOCKSTEP_TURN',
            payload: { turn: 1, commands: [{ type: 'DELETE_ALL', playerIndex: 0, timestamp: 1 }] },
        })).toBeNull();
        expect(parseNetworkPacket({
            type: 'LOCKSTEP_TURN',
            payload: { turn: 1, commands: [{ type: 'MOVE', playerIndex: 0, targetX: Infinity, timestamp: 1 }] },
        })).toBeNull();
        expect(parseNetworkPacket({ type: 'GAME_START', seed: 1.5, lobbyState: lobby })).toBeNull();
    });

    it('classifies host-only packets (guest must never send them)', () => {
        expect(isHostOnlyPacket('GAME_START')).toBe(true);
        expect(isHostOnlyPacket('LOBBY_STATE')).toBe(true);
        expect(isHostOnlyPacket('MAP_DATA_TRANSFER')).toBe(true);
        expect(isHostOnlyPacket('SLOT_UPDATE')).toBe(false);
        expect(isHostOnlyPacket('CHAT_MESSAGE')).toBe(false);
        expect(isHostOnlyPacket('LOCKSTEP_TURN')).toBe(false);
        expect(isHostOnlyPacket('PING')).toBe(false);
    });
});
