import type { CameraRig } from '../core/CameraView';
import type { TechState } from '../combat/TechState';
import * as PIXI from 'pixi.js';
import { FlowField } from '../pathfinding/FlowField';
import { SpatialHashGrid } from './SpatialHashGrid';
import { AudioManager } from '../audio/AudioManager';
import { EffectManager } from '../effects/EffectManager';
import type { WaypointManager } from '../core/WaypointQueue';
import type { GroundOrderPingStore } from '../render/GroundOrderPings';
import type { DayNightLightingState } from '../render/DayNightLighting';
import type { DragFormationPreview } from '../morale/DragFormation';


export interface GameContext {
    dt: number;
    playerFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    aiFaction: 'Humans' | 'Orcs' | 'Undead' | 'NightElves';
    fowEnabled: boolean;
    /** Faction whose units and wards reveal the fog (render only). Default 0. */
    fowVisionFaction?: number;
    darkness: number;
    playerSquadFlowFields: FlowField[];
    enemyFlowField: FlowField;
    enemyFlankFlowField: FlowField;
    /** Flow field for player-side AI main army (AI-vs-AI mode). */
    playerAIFlowField?: FlowField;
    /** Flow field for player-side AI flank army (AI-vs-AI mode). */
    playerAIFlankFlowField?: FlowField;
    resourceFlowField: FlowField;
    treeFlowField: FlowField;
    stoneFlowField: FlowField;
    baseFlowField: FlowField;
    enemyBaseFlowField: FlowField;
    grid: SpatialHashGrid;
    playerBase: {x: number, y: number};
    enemyBase: {x: number, y: number};
    resourceNodes: {x: number, y: number}[];
    treeNodes: {x: number, y: number}[];
    stoneNodes: {x: number, y: number}[];
    addResource: (amount: number, type: number) => void;
    addResourceAI: (amount: number, type: number) => void;
    addFavor?: (amount: number) => void;
    addFavorAI?: (amount: number) => void;
    favor?: number;
    aiFavor?: number;
    playerDoctrine?: string | null;
    aiDoctrine?: string | null;
    selectionBox: {active: boolean, startX: number, startY: number, endX: number, endY: number};
    spawnProjectile: (x: number, y: number, vx: number, vy: number, damage: number, faction: number, isExplosive?: boolean, damageType?: number, targetDist?: number, ownerId?: number) => void;
    spawnParticle: (x: number, y: number, color: number, size: number, life: number, vx: number, vy: number) => void;
    spawnDamageText: (x: number, y: number, amount: number | string, isPlayerTakingDamage?: boolean, forceColor?: number) => void;
    toggleObstacle: (x: number, y: number, isObstacle: boolean) => void;
    onGameOver: (losingFaction: number, losingEntityId?: number, reason?: string) => void;
    onCriticalEntityDeath?: (deadId: number, faction: number, unitType: number) => void;
    globalDamageMult?: number;
    destroyEntity: (id: number) => void;
    spawnSkeleton: (faction: number, x: number, y: number) => void;
    spawnCorpse: (x: number, y: number) => void;
    spawnSylvanUnit: (type: number, faction: number, x: number, y: number) => void;
    hasBuilding: (typeId: number, faction: number) => boolean;
    onAttackAlert?: (x: number, y: number) => void;
    onBuildingComplete?: (entityId: number) => void;
    cameraShake?: (val: number) => void;
    /** Researched technologies per faction (index 0 and 1); read with techFor(ctx.tech, faction). */
    tech: readonly TechState[];
    upgradeMelee: number;
    upgradeRanged: number;
    aiUpgradeMelee: number;
    aiUpgradeRanged: number;
    upgradeOrcCleave: boolean;
    upgradeOrcEnsnare: boolean;
    upgradeHumanDefend: boolean;
    upgradeHumanLongbows: boolean;
    upgradeGuardTower?: boolean;
    upgradeImprovedHarvesting?: boolean;
    upgradeReinforcedMasonry?: boolean;
    upgradeSpikedBarricades?: boolean;
    upgradeGunpowder?: boolean;
    upgradeBurningArrows?: boolean;
    wallDragStart?: { x: number, y: number } | null;
    wallDragCurrent?: { x: number, y: number } | null;
    dragFormationPreview?: DragFormationPreview | null;
    upgradeNavalArmor?: boolean;
    upgradeHeavyBroadsides?: boolean;
    upgradeArrowSlits?: boolean;
    upgradeKeepTier?: number;
    tileGrid?: number[][];
    alpha: number;
    camera: { x: number, y: number, scale: number };
    /** Yaw/tilt of the 3D camera rig; absent or identity = classic top-down view. */
    cameraRig?: CameraRig;
    
    // FOW
    fowVisionGraphics: PIXI.Graphics;
    exploredGraphics: PIXI.Graphics;
    fowContainer: PIXI.Container;
    fowRenderTexture: PIXI.RenderTexture;
    exploredRenderTexture?: PIXI.RenderTexture;
    exploredStampContainer?: PIXI.Container;
    exploredGrid?: Uint8Array;
    exploredGridCols?: number;
    exploredGridRows?: number;
    fowNeedsUpdate?: boolean;
    worldFowSprite?: PIXI.Sprite;
    /** WC3-style grey-fog ghost outline canvas (drawn under the real FOW layer) */
    ghostMemoryGraphics: PIXI.Graphics;
    /** Whether allied-player vision is shared (multiplayer) */
    allyVisionEnabled: boolean;

    
    // Pixi properties
    pixiApp: PIXI.Application;
    worldContainer: PIXI.Container;
    entityLayer: PIXI.Container;
    entityGraphics: PIXI.Graphics[];
    mapGraphics: PIXI.Graphics;
    mapSpriteContainer: PIXI.Container;
    blightGraphics: PIXI.Graphics;
    blightMap: Uint8Array;
    elevationMap?: Uint8Array;
    getElevationAt?: (x: number, y: number) => number;
    riverFords?: { x: number; y: number }[];
    onResourceAlert?: (message: string, x: number, y: number) => void;
    blightNeedsRedraw: boolean;
    selectionGraphics: PIXI.Graphics;
    minimapGraphics: PIXI.Graphics;
    minimapFilter?: 'all' | 'military' | 'economy' | 'objectives' | 'elevation';
    minimapPings?: { x: number, y: number, life: number, maxLife: number, color?: number }[];
    particleGraphics: PIXI.Graphics;
    shadowGraphics?: PIXI.Graphics;
    nightLightGraphics?: PIXI.Graphics;
    lightingState?: DayNightLightingState;
    minimapNeedsUpdate: boolean;
    uiText: PIXI.Text;
    mapNeedsRedraw: boolean;
    textures: { [key: string]: PIXI.Texture };
    audio: AudioManager;
    effectManager?: EffectManager;
    currentWeather?: 'Clear' | 'Rain' | 'Blizzard' | 'Sandstorm' | 'Thunderstorm';
    isWaterFrozen?: boolean;
    lightningFlashAlpha?: number;
    brushMap?: Uint8Array;
    isInBrush?: (x: number, y: number) => boolean;
    currentViewLayer?: number;
    commanderManager?: any;
    moraleManager?: any;
    tacticalCoverManager?: any;
    radarManager?: any;
    castleManager?: any;
    powerManager?: any;
    boonManager?: any;
    waypoints?: WaypointManager;
    groundOrderPings?: GroundOrderPingStore;
    gameTime?: number;
    interactionMode?: string;
    onVeteranKill?: (entityId: number, unitType: number, faction: number, kills: number, rank: number, promoted: boolean) => void;
    onVeteranFallen?: (entityId: number) => void;
    onUnitDamage?: (entityId: number, unitType: number, faction: number, amount: number) => void;
    onUnitHeal?: (entityId: number, unitType: number, faction: number, amount: number) => void;
    onUnitResourceGathered?: (entityId: number, unitType: number, faction: number, amount: number) => void;
}

