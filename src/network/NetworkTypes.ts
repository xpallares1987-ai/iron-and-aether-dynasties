import type { CustomMapData } from '../config/CustomScenarioTypes';

export type NetRole = 'host' | 'guest' | 'spectator' | 'offline';

export interface PlayerSlot {
    id: string;
    name: string;
    faction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    heroType: number; // 21 (Paladin), 34 (Stormseer), 36 (Grave Knight), 40 (Forest Avatar), etc.
    heroName: string;
    color: string;
    isReady: boolean;
    isHost: boolean;
    pingMs: number;
}

export type NetworkCommandType = 
    | 'UI_ACTION'
    | 'MOVE'
    | 'ATTACK_TARGET'
    | 'ATTACK_MOVE'
    | 'HOLD_POSITION'
    | 'STOP'
    | 'SET_STANCE'
    | 'CAST_SPELL'
    | 'TRAIN_UNIT'
    | 'CANCEL_TRAIN'
    | 'BUILD_STRUCTURE'
    | 'UPGRADE_BUILDING'
    | 'BUY_ITEM'
    | 'DROP_ITEM'
    | 'USE_ITEM'
    | 'REVIVE_HERO'
    | 'PATROL'
    | 'POSSESS'
    | 'UNGARRISON'
    | 'RESEARCH'
    | 'MORALE_ABILITY'
    | 'COMMANDER_ABILITY'
    | 'SET_RALLY';

export interface NetworkCommand {
    type: NetworkCommandType;
    playerIndex: number; // 0 for Host/Player 1, 1 for Guest/Player 2
    entityIds?: number[];
    targetX?: number;
    targetY?: number;
    /** When true, Shift-queues MOVE / ATTACK_MOVE / PATROL behind existing waypoints. */
    queue?: boolean;
    /** Optional explicit squad facing angle (radians) from right-click Drag-Formation orders. */
    facingAngle?: number;
    targetEntityId?: number;
    spellName?: string;
    unitType?: number;
    buildingType?: string;
    /** TRAIN_UNIT: name of the unit to queue (validated against TRAINABLE_UNIT_NAMES). */
    unitName?: string;
    itemId?: string;
    slotIndex?: number;
    stance?: number;
    /** RESEARCH: the technology (validated against RESEARCH_TECHS). */
    techName?: string;
    /**
     * MORALE_ABILITY / COMMANDER_ABILITY: which ability (validated against
     * MORALE_ABILITIES / COMMANDER_ABILITIES).
     */
    abilityName?: string;
    /** Integer argument of an ability: formation, archetype or mastery value. */
    value?: number;
    /** UI_ACTION: registered action name (see UiActionRegistry). */
    actionName?: string;
    /** UI_ACTION: acting entity (own unit or usable neutral structure). */
    actorId?: number;
    /** UI_ACTION: string argument (fallen hero id, item id, commodity...). */
    param?: string;
    timestamp: number;
}

export interface LobbyStatePayload {
    roomCode: string;
    mapId: string;
    mapName: string;
    mapSize: { cols: number; rows: number };
    isCustomMap: boolean;
    customMapData?: CustomMapData;
    playerStartGold: number;
    playerStartWood: number;
    fowEnabled: boolean;
    gameSpeed: number;
    slots: PlayerSlot[];
    allReady: boolean;
}

export interface ChatMessagePayload {
    senderId: string;
    senderName: string;
    senderColor: string;
    message: string;
    channel: 'all' | 'team';
    timestamp: number;
}

export type TacticalPingType = 'attack' | 'defend' | 'retreat' | 'warning';

export interface TacticalPingPayload {
    senderName: string;
    senderColor: string;
    x: number;
    y: number;
    pingType: TacticalPingType;
    timestamp: number;
}

export interface LockstepTurnPayload {
    turn: number;
    commands: NetworkCommand[];
    stateChecksum?: number;
}

export interface DesyncReportPayload {
    turn: number;
    localChecksum: number;
    remoteChecksum: number;
    localEntitiesCount: number;
}

export type NetworkPacket = 
    | { type: 'PING'; timestamp: number }
    | { type: 'PONG'; origTimestamp: number; ping: number }
    | { type: 'LOBBY_STATE'; payload: LobbyStatePayload }
    | { type: 'SLOT_UPDATE'; payload: Partial<PlayerSlot> }
    | { type: 'MAP_DATA_TRANSFER'; payload: CustomMapData }
    | { type: 'CHAT_MESSAGE'; payload: ChatMessagePayload }
    | { type: 'TACTICAL_PING'; payload: TacticalPingPayload }
    | { type: 'GAME_START'; seed: number; lobbyState: LobbyStatePayload }
    | { type: 'LOCKSTEP_TURN'; payload: LockstepTurnPayload }
    | { type: 'DESYNC_DETECTED'; payload: DesyncReportPayload }
    | { type: 'PLAYER_PAUSE'; isPaused: boolean; requestedBy: string };
