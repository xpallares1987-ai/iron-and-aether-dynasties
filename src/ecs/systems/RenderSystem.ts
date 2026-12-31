import { IDENTITY_RIG, isIdentityRig, uprightMatrix, viewBounds } from '../../core/CameraView';
import type { GameContext } from '../Systems';
import { materializeFraction } from '../../economy/Materialize';
import {
    ActiveEntities,
    BuffTimer,
    BuffType,
    CityStates,
    Combat,
    ComponentMask,
    ConstructionProgress,
    DestructibleTerrainState,
    EspionageState,
    Faction,
    FlareCooldowns,
    FortificationState,
    GarrisonedIn,
    GlobalCelestialState,
    HeroProgression,
    HitFlashTimer,
    Masks,
    MaterializeTimer,
    ObeliskState,
    OutpostState,
    Selected,
    StatusEffects,
    Transform,
    UnitLayer,
    UnitStance,
    UnitType,
    Velocity,
    VeterancyState,
    WorkerState,
    WorldBossState,
} from '../Components';
import { computeHitFlashVisual } from '../../render/CombatVisuals';
import { computeDayNightLighting } from '../../render/DayNightLighting';
import { computeVisionMultiplier } from '../../weather/WeatherModifiers';
import {
    acquireDistSqBuffer,
    acquireQueryBuffer,
    releaseDistSqBuffer,
    releaseQueryBuffer,
} from '../EntityPool';
import * as PIXI from 'pixi.js';
import {
    computeMaxVisionRadiusForFaction,
    getEntityVisionRadius,
    isPointVisibleInFow,
    updateFowWardsAndFlares,
} from './render/RenderFowVision';
import {
    drawDynamicShadows,
    drawNightLightPools,
} from './render/RenderLightingAndShadows';
import {
    drawDragFormationPreview,
    drawGroundOrderPings,
    drawSelectedFormationGuides,
    drawSelectedRangePreviews,
    drawStrategicNatoIcons,
    drawTacticalWaypointsAndRallies,
} from './render/RenderTacticalOverlays';
import {
    drawEnvironmentalAndWeatherEffects,
    drawMinimapTacticalOverlays,
    drawWorldObjectivesAndResources,
    redrawBlightAndStaticMap,
} from './render/RenderMapAndMinimap';
import {
    drawEntityStatusOverlays,
    drawMinimapEntityDot,
    updateGhostMemoryOverlay,
} from './render/RenderEntityOverlays';
import {
    drawGroundItemDrops,
    drawHeroSpellVfx,
    drawWorldBossTelegraphsAndHazards,
} from './render/RenderBossTelegraphsAndVfx';
import {
    drawBattlefieldHazardDecals,
    drawRadarAndFortificationOverlays,
    drawSelectionBoxAndWallPreview,
    drawWorldEntityAurasAndMechanics,
} from './render/RenderWorldEntitiesAndStructures';

export { getEntityVisionRadius, computeMaxVisionRadiusForFaction, isPointVisibleInFow };

// Base (texture-normalising) scale captured right after a sprite is sized via width/height.
// Animations multiply this instead of overwriting scale with absolute 1.0, which would blow
// high-resolution textures (e.g. 1024px) up to their raw size.
const UI_UPRIGHT = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
const UI_MATRIX = new PIXI.Matrix();
const IDENTITY_UI_KEY = IDENTITY_RIG.yaw * 1000 + IDENTITY_RIG.tilt;
const baseScaleCache = new WeakMap<PIXI.Sprite, { tex: PIXI.Texture; x: number; y: number }>();
function baseSpriteScale(sprite: PIXI.Sprite): { x: number; y: number } {
    const c = baseScaleCache.get(sprite);
    if (c && c.tex === sprite.texture) return c;
    const e = { tex: sprite.texture, x: Math.abs(sprite.scale.x) || 1, y: Math.abs(sprite.scale.y) || 1 };
    baseScaleCache.set(sprite, e);
    return e;
}

export function renderSystem(gameCtx: GameContext) {
    const { entityGraphics, selectionGraphics, uiText } = gameCtx;
    redrawBlightAndStaticMap(gameCtx);
    // Draw Entities
    const mask = ComponentMask.Transform | ComponentMask.Render;
    const camX = gameCtx.camera.x;
    const camY = gameCtx.camera.y;
    const camScale = gameCtx.camera.scale;
    
    const camRig = gameCtx.cameraRig ?? IDENTITY_RIG;
    let viewLeft: number, viewRight: number, viewTop: number, viewBottom: number;
    if (isIdentityRig(camRig)) {
        viewLeft = -camX / camScale;
        viewRight = (window.innerWidth - camX) / camScale;
        viewTop = -camY / camScale;
        viewBottom = (window.innerHeight - camY) / camScale;
    } else {
        // Rotated/tilted: cull against the world AABB of the visible ground quad.
        const vb = viewBounds(gameCtx.camera, camRig, window.innerWidth, window.innerHeight, 0);
        viewLeft = vb.minX; viewRight = vb.maxX; viewTop = vb.minY; viewBottom = vb.maxY;
    }
    const padding = 30 / camScale;
    // Billboards (bars, badges) cancel the rig's yaw/tilt so they stay upright on screen.
    const uiUpright = uprightMatrix(camRig, UI_UPRIGHT);
    const uiRigKey = camRig.yaw * 1000 + camRig.tilt;

    const shouldUpdateFow = gameCtx.fowEnabled && gameCtx.fowNeedsUpdate !== false;
    // Whose eyes the fog is drawn through: the local player, or the side a
    // replay viewer picked. Purely visual, never read by the simulation.
    const visionFaction = gameCtx.fowVisionFaction ?? 0;
    let hasNewExplored = false;
    const stampExplored = (wx: number, wy: number, radius: number) => {
        if (gameCtx.exploredGrid && gameCtx.exploredGridCols && gameCtx.exploredGridRows) {
            const c = Math.max(0, Math.min(gameCtx.exploredGridCols - 1, Math.floor(wx / 40)));
            const r = Math.max(0, Math.min(gameCtx.exploredGridRows - 1, Math.floor(wy / 40)));
            const idx = r * gameCtx.exploredGridCols + c;
            const bucket = Math.min(255, Math.max(1, Math.ceil(radius / 20)));
            if (gameCtx.exploredGrid[idx] >= bucket) return;
            gameCtx.exploredGrid[idx] = bucket;
        }
        gameCtx.exploredGraphics.circle(wx, wy, radius).fill({ color: 0xffffff, alpha: 1 });
        hasNewExplored = true;
    };

    if (shouldUpdateFow) {
        gameCtx.fowVisionGraphics.clear();
    }
    gameCtx.particleGraphics.clear();
    gameCtx.ghostMemoryGraphics.clear(); // Re-drawn each frame from GhostMemory records

    updateFowWardsAndFlares(gameCtx, shouldUpdateFow, visionFaction, stampExplored);


    if (gameCtx.minimapNeedsUpdate) {
        gameCtx.minimapGraphics.clear();
    }

    const activeCount = ActiveEntities.count;
    const dense = ActiveEntities.dense;

    // Precompute per-frame FOW vision bounds combining day/night darkness, active weather, and celestial events
    const fowNightPenalty = computeVisionMultiplier(
        gameCtx.darkness,
        gameCtx.currentWeather ?? 'Clear',
        GlobalCelestialState.currentEvent,
    );
    const fowAllyVision = Boolean(gameCtx.allyVisionEnabled);
    const fowMaxVisionRadius = gameCtx.fowEnabled
        ? computeMaxVisionRadiusForFaction(visionFaction, fowAllyVision, mask, fowNightPenalty)
        : 0;
    const fowQueryBuf = gameCtx.fowEnabled ? acquireQueryBuffer() : null;
    const fowDistSqBuf = gameCtx.fowEnabled ? acquireDistSqBuffer() : null;

    try {
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & mask) === mask) {
            let g = entityGraphics[i] as any;
            if (!g) {
                g = new PIXI.Container();
                const sprite = new PIXI.Sprite();
                sprite.anchor.set(0.5);
                const ui = new PIXI.Graphics();
                g.addChild(sprite);
                g.addChild(ui);
                g.sprite = sprite;
                g.ui = ui;
                gameCtx.entityLayer.addChild(g);
                entityGraphics[i] = g as any;
            }
            // Untouched graphics already carry the identity transform (key of the identity rig).
            if ((g.uiRigKey ?? IDENTITY_UI_KEY) !== uiRigKey) {
                g.uiRigKey = uiRigKey;
                UI_MATRIX.set(uiUpright.a, uiUpright.b, uiUpright.c, uiUpright.d, 0, 0);
                g.ui.setFromMatrix(UI_MATRIX);
            }
            // Calculate interpolation
            const alpha = gameCtx.alpha;
            const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alpha;
            let y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alpha;
            const z = Transform.z[i] || 0;
            
            g.position.set(x, y - z);
            g.zIndex = y; // Depth sorting based on true Y, not rendered Y

            // If garrisoned/boarded inside another entity, hide sprite and skip
            if (GarrisonedIn[i] !== -1) {
                g.visible = false;
                continue;
            }

            // Dual-Layer Map Isolation (Surface vs Underdark)
            const viewLayer = gameCtx.currentViewLayer || 0;
            if (UnitLayer[i] !== viewLayer) {
                g.visible = false;
                continue;
            }
            g.visible = true;

            const curFac = Faction[i];
            const playerColor = gameCtx.playerFaction === 'Orcs' ? 0x16a34a : (gameCtx.playerFaction === 'Undead' ? 0x7e22ce : 0x3b82f6);
            const curHp = Combat.hp[i];
            const curState = WorkerState[i];
            const curSel = Selected[i];
            const curType = UnitType[i];
            const curBuff = BuffTimer[i] > 0 ? BuffType[i] : 0;
            const curDType = Combat.damageType[i];
            const curAType = Combat.armorType[i];
            
            const isPoisoned = StatusEffects.poisonTimer[i] > 0;
            const isBurned = StatusEffects.burnTimer[i] > 0;
            const isSlowed = StatusEffects.slowTimer[i] > 0;
            const isStunned = StatusEffects.stunTimer[i] > 0;
            const isRegen = StatusEffects.regenTimer[i] > 0;
            const curConst = ConstructionProgress[i];
            // Materialization in 5 % steps (0 = formed), so a forming unit redraws 20 times, not every frame.
            const curMat = MaterializeTimer[i] > 0 ? 1 + Math.floor(materializeFraction(i) * 20) : 0;
            const curVetRank = VeterancyState.rank[i];
            const curVetXp = VeterancyState.xp[i];
            const curHeroLevel = HeroProgression.level[i];
            const curHeroXp = HeroProgression.xp[i];
            const curHeroSkillPoints = HeroProgression.skillPoints[i];
            const isFlashing = HitFlashTimer[i] > 0;

            const isFighter = UnitType[i] === 0;
            const isWorker = UnitType[i] === 1;
            const isArcher = UnitType[i] === 2;
            const isProjectile = UnitType[i] === 3;
            const isTower = UnitType[i] === 4;
            const isBase = UnitType[i] === 5;
            const isHealer = UnitType[i] === 6;
            const isBarracks = UnitType[i] === 7;
            const isCavalry = UnitType[i] === 8;
            const isBlacksmith = UnitType[i] === 9;
            const isCastle = UnitType[i] === 10;
            const isWall = UnitType[i] === 11;
            const isGate = UnitType[i] === 32;
            const isKing = UnitType[i] === 15;
            const isPikeman = UnitType[i] === 12;
            const isCatapult = UnitType[i] === 13;
            const isCannonTower = UnitType[i] === 22;
            const isMagicTower = UnitType[i] === 23;
            const isSkeleton = UnitType[i] === 16;
            const isSkeletonArcher = UnitType[i] === 17;
            const isZombie = UnitType[i] === 18;
            const isNecromancer = UnitType[i] === 19;
            const isGiantZombie = UnitType[i] === 20;
            const isStormwing = UnitType[i] === 24;
            const isBoneDragon = UnitType[i] === 25;
            const isRam = UnitType[i] === 26;
            const isCarrionCart = UnitType[i] === 27;
            const isMage = UnitType[i] === 28;
            const isSiegeWorkshop = UnitType[i] === 29;
            const isLumberMill = UnitType[i] === 30;
            const isGoldMine = UnitType[i] === 31;
            const isCorpse = UnitType[i] === 38;
            const isRootedGoldMine = UnitType[i] === 39;
            const isGuardTower = UnitType[i] === 45;
            const isShipyard = UnitType[i] === 46;
            const isBattleship = UnitType[i] === 47;
            const isFrigate = UnitType[i] === 48;
            const isTransportShip = UnitType[i] === 49;
            const isAirTransport = UnitType[i] === 50;
            const isNavalProjectile = UnitType[i] === 55;
            const isTavern = UnitType[i] === 51;
            const isAltar = UnitType[i] === 52;
            const isCaskwarden = UnitType[i] === 53;
            const isDarkRanger = UnitType[i] === 54;
            const isBoneGalleon = UnitType[i] === 56;
            const isWraithRaider = UnitType[i] === 57;
            const isOrcJuggernaut = UnitType[i] === 58;
            const isRaiderSkiff = UnitType[i] === 59;
            const isDragonTurtle = UnitType[i] === 60;
            const isGlaiveClipper = UnitType[i] === 61;
            const isStoneshrike = UnitType[i] === 62;
            const isRimeDrake = UnitType[i] === 63;
            const isAshwingRider = UnitType[i] === 64;
            const isAetherSkiff = UnitType[i] === 65;
            const isThornwingRider = UnitType[i] === 66;
            const isTwinmaw = UnitType[i] === 67;
            const isAviary = UnitType[i] === 68;
            const isBestiary = UnitType[i] === 69;
            const isBoneyard = UnitType[i] === 70;
            const isAncientOfWind = UnitType[i] === 71;
            const isCursedDock = UnitType[i] === 72;
            const isOrcShipyard = UnitType[i] === 73;
            const isElvenAnchorage = UnitType[i] === 74;
            const isKeep = UnitType[i] === 75;
            const isStronghold = UnitType[i] === 76;
            const isFortress = UnitType[i] === 77;
            const isHallsOfTheDead = UnitType[i] === 78;
            const isBlackCitadel = UnitType[i] === 79;
            const isTreeOfAges = UnitType[i] === 80;
            const isTreeOfEternity = UnitType[i] === 81;
            const isMilitia = UnitType[i] === 82;
            const isGnollWarden = UnitType[i] === 83;
            const isForestKobold = UnitType[i] === 84;
            const isWildBoar = UnitType[i] === 85;
            const isOgreMage = UnitType[i] === 86;
            const isRockGolem = UnitType[i] === 87;
            const isFrostWolf = UnitType[i] === 88;
            const isDragonWhelp = UnitType[i] === 89;
            const isFleshhulkMarauder = UnitType[i] === 90;
            const isSeaGiant = UnitType[i] === 91;
            const isMountainTitan = UnitType[i] === 92;
            const isDragonBroodmother = UnitType[i] === 93;
            const isSeaLeviathan = UnitType[i] === 94;
            const isFountainOfHealth = UnitType[i] === 95;
            const isFountainOfMana = UnitType[i] === 96;
            const isGearlingMerchant = UnitType[i] === 97;
            const isCoastalCannon = UnitType[i] === 168;
            const isSunkenShipwreck = UnitType[i] === 169;

            g.displayedHp = g.displayedHp ?? curHp;
            if (Math.abs(g.displayedHp - curHp) > 0.5) {
                g.displayedHp += (curHp - g.displayedHp) * 10 * gameCtx.dt;
            } else {
                g.displayedHp = curHp;
            }

            if (!g.isDrawn || 
                g.lastHp !== curHp || 
                g.lastState !== curState || 
                g.lastSel !== curSel ||
                g.lastType !== curType ||
                g.lastFac !== curFac ||
                g.lastBuff !== curBuff ||
                g.lastDType !== curDType ||
                g.lastAType !== curAType ||
                g.lastPoison !== isPoisoned ||
                g.lastBurn !== isBurned ||
                g.lastSlow !== isSlowed ||
                g.lastStun !== isStunned ||
                g.lastRegen !== isRegen ||
                g.lastConst !== curConst ||
                g.lastMat !== curMat ||
                g.lastVetRank !== curVetRank ||
                g.lastVetXp !== curVetXp ||
                g.lastHeroLevel !== curHeroLevel ||
                g.lastHeroXp !== curHeroXp ||
                g.lastHeroSkillPoints !== curHeroSkillPoints ||
                isFlashing ||
                Math.abs(g.displayedHp - curHp) > 0) {
                g.ui.clear();
                g.sprite.tint = 0xffffff; // Reset tint
                g.sprite.alpha = 1.0; // Reset alpha
                g.sprite.blendMode = 'normal';
                
                if (isFighter) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isArcher) {
                    g.sprite.texture = gameCtx.textures.archer;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isWorker) {
                    g.sprite.texture = gameCtx.textures.worker;
                    let tint = 0x3b82f6;
                    if (curState === 1) tint = 0xeab308; // Gold
                    else if (curState === 3) tint = 0x8b5a2b; // Wood (brown)
                    else if (curState === 5) tint = 0x9ca3af; // Stone (gray)
                    g.sprite.tint = curFac === 0 ? tint : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 24;
                    g.sprite.height = 24;
                } else if (isHealer) {
                    g.sprite.texture = gameCtx.textures.healer;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 24;
                    g.sprite.height = 24;
                } else if (isPikeman) {
                    g.sprite.texture = gameCtx.textures.pikeman;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isCatapult) {
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (isCavalry) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 40;
                    g.sprite.height = 40;
                } else if (isCastle) {
                    g.sprite.texture = gameCtx.textures.castle;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 80;
                    g.sprite.height = 80;
                } else if (isWall || isGate) {
                    g.sprite.texture = gameCtx.textures.wall;
                    const facStyle = FortificationState.style[i];
                    // Faction Wall Styles: 0=Human Ashlar Stone, 1=Orc Spiked Timber, 2=Undead Obsidian Bone, 3=NightElf Living Root
                    const styleTints = [0x94a3b8, 0xb45309, 0x581c87, 0x166534];
                    g.sprite.tint = styleTints[facStyle] || (curFac === 0 ? playerColor : 0xef4444);
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = isGate ? 32 : 22;
                    g.sprite.height = isGate ? 32 : 22;
                    
                    if (isGate) {
                        const gState = FortificationState.gateState[i];
                        const isOpen = UnitStance[i] === 1;
                        if (gState === 2) {
                            // Barred / Locked (+50% Armor)
                            g.sprite.alpha = 1.0;
                            g.sprite.tint = 0x991b1b; // Barred Crimson Iron
                        } else if (isOpen) {
                            g.sprite.alpha = 0.35; // Open for passage
                        } else {
                            g.sprite.alpha = 1.0;
                        }
                    }
                } else if (isCannonTower) {
                    g.sprite.texture = gameCtx.textures.cannonTower;
                    g.sprite.tint = 0xffffff;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (isMagicTower) {
                    g.sprite.texture = gameCtx.textures.magicTower;
                    g.sprite.tint = 0xffffff;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (isTower) {
                    g.sprite.texture = gameCtx.textures.tower;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 40;
                    g.sprite.height = 40;
                } else if (isBase) {
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 60;
                    g.sprite.height = 60;
                } else if (isBarracks) {
                    g.sprite.texture = gameCtx.textures.barracks;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 50;
                    g.sprite.height = 50;
                } else if (isBlacksmith) {
                    g.sprite.texture = gameCtx.textures.blacksmith;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 40;
                    g.sprite.height = 40;
                } else if (isZombie) {
                    g.sprite.texture = gameCtx.textures.zombie;
                    g.sprite.tint = 0xffffff;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isSkeleton) {
                    g.sprite.texture = gameCtx.textures.skeleton;
                    g.sprite.tint = 0xffffff;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isSkeletonArcher) {
                    g.sprite.texture = gameCtx.textures.skeleton_archer;
                    g.sprite.tint = 0xffffff;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isGiantZombie) {
                    g.sprite.texture = gameCtx.textures.giant_zombie;
                    g.sprite.tint = 0xffffff;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 64;
                    g.sprite.height = 64;
                } else if (isNecromancer) {
                    g.sprite.texture = gameCtx.textures.necromancer;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                } else if (isStormwing) {
                    g.sprite.texture = gameCtx.textures.gryphon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                } else if (isBoneDragon) {
                    g.sprite.texture = gameCtx.textures.bone_dragon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                } else if (isRam) {
                    g.sprite.texture = gameCtx.textures.catapult; // Reuse catapult sprite due to quota
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0x8b4513; // Dark wood tint
                } else if (isCarrionCart) {
                    g.sprite.texture = gameCtx.textures.catapult; // Reuse catapult sprite
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0xffaaaa; // Bone/flesh tint
                } else if (isMage) {
                    g.sprite.texture = gameCtx.textures.mage;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isSiegeWorkshop) {
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 120;
                    g.sprite.height = 120;
                } else if (isLumberMill) {
                    g.sprite.texture = gameCtx.textures.lumber_mill;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 100;
                    g.sprite.height = 100;
                } else if (isGoldMine) {
                    g.sprite.texture = gameCtx.textures.gold_mine;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 100;
                    g.sprite.height = 100;
                } else if (isRootedGoldMine) {
                    g.sprite.texture = gameCtx.textures.gold_mine;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0x88ff88; // Tinted green for Entangled
                    g.sprite.width = 100;
                    g.sprite.height = 100;
                } else if (isAltar) {
                    g.sprite.texture = gameCtx.textures.castle;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0xfbbf24 : 0xef4444; // Golden altar glow
                    g.sprite.width = 65;
                    g.sprite.height = 65;
                } else if (isTavern) {
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0xf59e0b; // Amber neutral tavern
                    g.sprite.width = 70;
                    g.sprite.height = 70;
                } else if (isCaskwarden) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0xd97706; // Amber panda
                    g.sprite.width = 36;
                    g.sprite.height = 36;
                } else if (isDarkRanger) {
                    g.sprite.texture = gameCtx.textures.archer;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0x7c3aed; // Purple dark ranger
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isCorpse) {
                    g.sprite.texture = PIXI.Texture.WHITE;
                    g.sprite.blendMode = 'normal';
                    g.sprite.tint = 0x4a0e4e; // Dark purple/blood
                    g.sprite.width = 16;
                    g.sprite.height = 16;
                } else if (isGuardTower) {
                    g.sprite.texture = gameCtx.textures.cannonTower || gameCtx.textures.tower;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x60a5fa : 0xf87171;
                    g.sprite.width = 44;
                    g.sprite.height = 44;
                } else if (isCoastalCannon) {
                    g.sprite.texture = gameCtx.textures.cannonTower || gameCtx.textures.tower;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x0284c7 : 0xd97706;
                    g.sprite.width = 50;
                    g.sprite.height = 50;
                } else if (isSunkenShipwreck) {
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = 0x78350f;
                    g.sprite.alpha = 0.75;
                    g.sprite.width = 46;
                    g.sprite.height = 32;
                } else if (isShipyard || isOrcShipyard || isCursedDock || isElvenAnchorage) {
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.blendMode = 'multiply';
                    const dockTint = isCursedDock ? 0x581c87 : (isOrcShipyard ? 0xb91c1c : (isElvenAnchorage ? 0x0d9488 : (curFac === 0 ? 0x0284c7 : 0xb91c1c)));
                    g.sprite.tint = dockTint;
                    g.sprite.width = 90;
                    g.sprite.height = 90;
                } else if (isAviary || isBestiary || isBoneyard || isAncientOfWind) {
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.blendMode = 'multiply';
                    const airTint = isBoneyard ? 0x581c87 : (isBestiary ? 0xb45309 : (isAncientOfWind ? 0x059669 : (curFac === 0 ? 0x3b82f6 : 0xef4444)));
                    g.sprite.tint = airTint;
                    g.sprite.width = 90;
                    g.sprite.height = 90;
                } else if (isBoneGalleon) {
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x581c87 : 0x3b0764;
                    g.sprite.width = 56;
                    g.sprite.height = 38;
                } else if (isWraithRaider) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x7e22ce : 0x581c87;
                    g.sprite.width = 42;
                    g.sprite.height = 28;
                    g.sprite.alpha = 0.85;
                } else if (isOrcJuggernaut) {
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0xb91c1c : 0x7f1d1d;
                    g.sprite.width = 58;
                    g.sprite.height = 40;
                } else if (isRaiderSkiff) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0xd97706 : 0x9a3412;
                    g.sprite.width = 38;
                    g.sprite.height = 26;
                } else if (isDragonTurtle) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x059669 : 0x065f46;
                    g.sprite.width = 50;
                    g.sprite.height = 44;
                    if (StatusEffects.submerged[i] === 1) g.sprite.alpha = 0.4;
                } else if (isGlaiveClipper) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x0d9488 : 0x115e59;
                    g.sprite.width = 44;
                    g.sprite.height = 28;
                } else if (isStoneshrike) {
                    g.sprite.texture = gameCtx.textures.gryphon;
                    g.sprite.blendMode = 'multiply';
                    const isStone = StatusEffects.stoneForm[i] === 1;
                    g.sprite.tint = isStone ? 0x94a3b8 : (curFac === 0 ? 0x475569 : 0x1e293b);
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isRimeDrake) {
                    g.sprite.texture = gameCtx.textures.bone_dragon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x38bdf8 : 0x0284c7;
                    g.sprite.width = 56;
                    g.sprite.height = 56;
                } else if (isAshwingRider) {
                    g.sprite.texture = gameCtx.textures.gryphon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0xeab308 : 0xca8a04;
                    g.sprite.width = 38;
                    g.sprite.height = 38;
                } else if (isAetherSkiff) {
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x3b82f6 : 0x1d4ed8;
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (isThornwingRider) {
                    g.sprite.texture = gameCtx.textures.gryphon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x8b5cf6 : 0x6d28d9;
                    g.sprite.width = 36;
                    g.sprite.height = 36;
                } else if (isTwinmaw) {
                    g.sprite.texture = gameCtx.textures.bone_dragon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x10b981 : 0x047857;
                    g.sprite.width = 52;
                    g.sprite.height = 52;
                } else if (isBattleship) {
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x1e40af : 0x991b1b;
                    g.sprite.width = 54;
                    g.sprite.height = 36;
                } else if (isFrigate) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x38bdf8 : 0xf87171;
                    g.sprite.width = 40;
                    g.sprite.height = 26;
                } else if (isTransportShip) {
                    g.sprite.texture = gameCtx.textures.battering_ram || gameCtx.textures.catapult;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0x0ea5e9 : 0xef4444;
                    g.sprite.width = 46;
                    g.sprite.height = 30;
                } else if (isAirTransport) {
                    g.sprite.texture = gameCtx.textures.gryphon;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.tint = curFac === 0 ? 0xf59e0b : 0xd97706;
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (curType === 98) { // Sea Mine
                    g.sprite.texture = PIXI.Texture.WHITE;
                    const blink = Math.sin(Date.now() * 0.008) > 0;
                    g.sprite.tint = blink ? 0xef4444 : 0x475569;
                    g.sprite.width = 12;
                    g.sprite.height = 12;
                } else if (isNavalProjectile) {
                    g.sprite.texture = PIXI.Texture.WHITE;
                    g.sprite.tint = 0xff4500;
                    g.sprite.width = 10;
                    g.sprite.height = 10;
                } else if (isProjectile) {
                    g.sprite.texture = PIXI.Texture.WHITE;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xf87171;
                    g.sprite.width = 8;
                    g.sprite.height = 8;
                } else if (isKeep) {
                    g.sprite.texture = gameCtx.textures.castle;
                    g.sprite.tint = curFac === 0 ? playerColor : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 68;
                    g.sprite.height = 68;
                } else if (isStronghold) {
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0xea580c : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 66;
                    g.sprite.height = 66;
                } else if (isFortress) {
                    g.sprite.texture = gameCtx.textures.castle;
                    g.sprite.tint = curFac === 0 ? 0xdc2626 : 0x991b1b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 80;
                    g.sprite.height = 80;
                } else if (isHallsOfTheDead) {
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x6d28d9 : 0x4c1d95;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 66;
                    g.sprite.height = 66;
                } else if (isBlackCitadel) {
                    g.sprite.texture = gameCtx.textures.castle;
                    g.sprite.tint = curFac === 0 ? 0x312e81 : 0x1e1b4b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 80;
                    g.sprite.height = 80;
                } else if (isTreeOfAges) {
                    g.sprite.texture = gameCtx.textures.tree;
                    g.sprite.tint = curFac === 0 ? 0x16a34a : 0x15803d;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 68;
                    g.sprite.height = 68;
                } else if (isTreeOfEternity) {
                    g.sprite.texture = gameCtx.textures.tree;
                    g.sprite.tint = curFac === 0 ? 0x059669 : 0x047857;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 82;
                    g.sprite.height = 82;
                } else if (isMilitia) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = curFac === 0 ? 0x38bdf8 : 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 28;
                    g.sprite.height = 28;
                } else if (isGnollWarden) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = 0xa16207;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 30;
                    g.sprite.height = 30;
                } else if (isForestKobold) {
                    g.sprite.texture = gameCtx.textures.archer;
                    g.sprite.tint = 0x65a30d;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 26;
                    g.sprite.height = 26;
                } else if (isWildBoar) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = 0x78350f;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 28;
                    g.sprite.height = 28;
                } else if (isOgreMage) {
                    g.sprite.texture = gameCtx.textures.mage;
                    g.sprite.tint = 0x3b82f6;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 40;
                    g.sprite.height = 40;
                } else if (isRockGolem) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = 0x64748b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 44;
                    g.sprite.height = 44;
                } else if (isFrostWolf) {
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = 0x38bdf8;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 36;
                    g.sprite.height = 36;
                } else if (isDragonWhelp) {
                    g.sprite.texture = gameCtx.textures.gryphon;
                    g.sprite.tint = 0xef4444;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 42;
                    g.sprite.height = 42;
                } else if (isFleshhulkMarauder) {
                    g.sprite.texture = gameCtx.textures.giant_zombie;
                    g.sprite.tint = 0x84cc16;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 54;
                    g.sprite.height = 54;
                } else if (isSeaGiant) {
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = 0x0d9488;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 50;
                    g.sprite.height = 50;
                } else if (isMountainTitan) {
                    g.sprite.texture = gameCtx.textures.giant_zombie;
                    g.sprite.tint = 0xd97706;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 76;
                    g.sprite.height = 76;
                } else if (isDragonBroodmother) {
                    g.sprite.texture = gameCtx.textures.bone_dragon;
                    g.sprite.tint = 0xb91c1c;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 84;
                    g.sprite.height = 84;
                } else if (isSeaLeviathan) {
                    g.sprite.texture = gameCtx.textures.bone_dragon || gameCtx.textures.catapult;
                    g.sprite.tint = 0x0f766e;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 80;
                    g.sprite.height = 80;
                } else if (isFountainOfHealth) {
                    g.sprite.texture = gameCtx.textures.gold_mine;
                    g.sprite.tint = 0x22c55e;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 60;
                    g.sprite.height = 60;
                } else if (isFountainOfMana) {
                    g.sprite.texture = gameCtx.textures.gold_mine;
                    g.sprite.tint = 0x38bdf8;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 60;
                    g.sprite.height = 60;
                } else if (isGearlingMerchant) {
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.tint = 0xfbbf24;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 60;
                    g.sprite.height = 60;
                } else if (curType === 99) { // Naga Myrmidon
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = curFac === 0 ? 0x059669 : 0x047857;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 40;
                    g.sprite.height = 34;
                } else if (curType === 100) { // Ogre Mage
                    g.sprite.texture = gameCtx.textures.mage;
                    g.sprite.tint = curFac === 0 ? 0x3b82f6 : 0x1d4ed8;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 44;
                    g.sprite.height = 44;
                } else if (curType === 101) { // Gearling Sapper
                    g.sprite.texture = gameCtx.textures.catapult;
                    g.sprite.tint = curFac === 0 ? 0xea580c : 0xc2410c;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 28;
                    g.sprite.height = 28;
                } else if (curType === 102) { // Gearling Shredder
                    g.sprite.texture = gameCtx.textures.battering_ram || gameCtx.textures.catapult;
                    g.sprite.tint = curFac === 0 ? 0xd97706 : 0xb45309;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 44;
                    g.sprite.height = 44;
                } else if (curType === 103) { // Mercenary Camp
                    g.sprite.texture = gameCtx.textures.barracks;
                    g.sprite.tint = 0x059669; // Emerald Camp
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 64;
                    g.sprite.height = 64;
                } else if (curType === 104) { // Gearling Workshop
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.tint = 0xd97706; // Amber Lab
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 60;
                    g.sprite.height = 60;
                } else if (curType === 105) { // Clockwork Drone
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = curFac === 0 ? 0x94a3b8 : 0x64748b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 18;
                    g.sprite.height = 18;
                } else if (curType === 106) { // Capturable Outpost
                    g.sprite.texture = gameCtx.textures.tower;
                    const ctrlFac = OutpostState.controllingFaction[i];
                    g.sprite.tint = ctrlFac === 0 ? playerColor : (ctrlFac === 1 ? 0xef4444 : 0xfbbf24);
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 56;
                    g.sprite.height = 56;
                } else if (curType === 107) { // Marketplace
                    g.sprite.texture = gameCtx.textures.siege_workshop;
                    g.sprite.tint = curFac === 0 ? 0xf59e0b : 0xd97706;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 58;
                    g.sprite.height = 58;
                } else if (curType === 108) { // Trade Caravan / Pack Mule
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = curFac === 0 ? 0xfbbf24 : 0xea580c;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 30;
                    g.sprite.height = 24;
                } else if (curType === 109) { // Mystic Runeforge
                    g.sprite.texture = gameCtx.textures.blacksmith;
                    g.sprite.tint = 0x8b5cf6;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 60;
                    g.sprite.height = 60;
                } else if (curType === 110) { // Beast Kennel
                    g.sprite.texture = gameCtx.textures.barracks;
                    g.sprite.tint = 0x15803d;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 56;
                    g.sprite.height = 56;
                } else if (curType === 111) { // Dire Wolf
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = 0x94a3b8;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 24;
                    g.sprite.height = 20;
                } else if (curType === 112) { // Armored Bear
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = 0x78350f;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 32;
                    g.sprite.height = 28;
                } else if (curType === 113) { // Frost Hawk
                    g.sprite.texture = gameCtx.textures.fighter;
                    g.sprite.tint = 0x38bdf8;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 20;
                    g.sprite.height = 18;
                } else if (curType === 114) { // Shadow Panther
                    g.sprite.texture = gameCtx.textures.cavalry;
                    g.sprite.tint = 0x1e1b4b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 26;
                    g.sprite.height = 22;
                } else if (curType === 115) { // Sentry Ward
                    g.sprite.texture = gameCtx.textures.tower;
                    g.sprite.tint = 0x38bdf8;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 20;
                    g.sprite.height = 26;
                } else if (curType === 116) { // Ancient Obelisk
                    const oType = ObeliskState.obeliskType[i];
                    const oColors = [0xffffff, 0xf59e0b, 0x818cf8, 0x06b6d4, 0x10b981];
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = oColors[oType] || 0xf59e0b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 36;
                    g.sprite.height = 54;
                } else if (curType === 117) { // Faction Relic Vault
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = 0xfef08a; // Sanctum marble gold
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 52;
                    g.sprite.height = 52;
                } else if (curType === 118) { // Cave Entrance / Underdark Portal
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = 0x8b5cf6; // Void violet portal arch
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (curType === 119) { // Tunnel Shaft
                    g.sprite.texture = gameCtx.textures.base;
                    g.sprite.tint = 0xd97706; // Gearling brass driller
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 40;
                    g.sprite.height = 40;
                } else if (curType === 120) { // Glow-Crystal Mineral Node
                    g.sprite.texture = gameCtx.textures.stone;
                    g.sprite.tint = 0x22d3ee; // Luminous cyan
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 36;
                    g.sprite.height = 36;
                } else if (curType === 121) { // Cave Crawler
                    g.sprite.texture = gameCtx.textures.spider || gameCtx.textures.base;
                    g.sprite.tint = 0xa855f7; // Underdark purple
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 24;
                    g.sprite.height = 24;
                } else if (curType === 122) { // Shadow Beholder
                    g.sprite.texture = gameCtx.textures.gargoyle || gameCtx.textures.base;
                    g.sprite.tint = 0x6366f1; // Deep shadow indigo
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 32;
                    g.sprite.height = 32;
                } else if (curType === 123) { // Magma Wurm Underdark Boss
                    g.sprite.texture = gameCtx.textures.bone_dragon || gameCtx.textures.base;
                    g.sprite.tint = 0xef4444; // Volcanic crimson
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 64;
                    g.sprite.height = 64;
                } else if (curType === 124) { // Archangel of Light
                    g.sprite.texture = gameCtx.textures.paladin || gameCtx.textures.base;
                    g.sprite.tint = 0xfef08a; // Celestial gold
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (curType === 125) { // Avatar of the Blood God
                    g.sprite.texture = gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = 0xdc2626; // Blood red
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 52;
                    g.sprite.height = 52;
                } else if (curType === 126) { // Frost Harbinger
                    g.sprite.texture = gameCtx.textures.lich || gameCtx.textures.base;
                    g.sprite.tint = 0x38bdf8; // Glacial cyan
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 50;
                    g.sprite.height = 50;
                } else if (curType === 127) { // Avatar of Elune
                    g.sprite.texture = gameCtx.textures.forest_avatar || gameCtx.textures.base;
                    g.sprite.tint = 0xc084fc; // Moonlit violet
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (curType === 128) { // Siege Tower
                    g.sprite.texture = gameCtx.textures.battering_ram || gameCtx.textures.tower || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x94a3b8 : 0xef4444;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 44;
                    g.sprite.height = 50;
                } else if (curType === 129) { // River Bridge
                    g.sprite.texture = gameCtx.textures.wall || gameCtx.textures.base;
                    g.sprite.tint = DestructibleTerrainState.isCollapsed[i] === 1 ? 0x475569 : 0xb45309;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 52;
                    g.sprite.height = 36;
                } else if (curType === 130) { // Cliff Crag
                    g.sprite.texture = gameCtx.textures.tower || gameCtx.textures.gold || gameCtx.textures.base;
                    g.sprite.tint = 0x57534e; // Dark cliff stone
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 48;
                    g.sprite.height = 48;
                } else if (curType === 131) { // Scarlet Inquisitor
                    g.sprite.texture = gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = 0xdc2626;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 34; g.sprite.height = 34;
                } else if (curType === 132) { // Arcane Golem
                    g.sprite.texture = gameCtx.textures.tower || gameCtx.textures.mine || gameCtx.textures.base;
                    g.sprite.tint = 0x818cf8;
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 38; g.sprite.height = 38;
                } else if (curType === 133) { // Iron Juggernaut
                    g.sprite.texture = gameCtx.textures.fighter || gameCtx.textures.battering_ram || gameCtx.textures.base;
                    g.sprite.tint = 0xb45309;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 38; g.sprite.height = 38;
                } else if (curType === 134) { // Void Soul-Eater
                    g.sprite.texture = gameCtx.textures.necromancer || gameCtx.textures.healer || gameCtx.textures.base;
                    g.sprite.tint = 0x7e22ce;
                    g.sprite.blendMode = 'screen';
                    g.sprite.width = 32; g.sprite.height = 32;
                } else if (curType === 135) { // Plague Fleshhulk
                    g.sprite.texture = gameCtx.textures.giant_zombie || gameCtx.textures.zombie || gameCtx.textures.base;
                    g.sprite.tint = 0x84cc16;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 42; g.sprite.height = 42;
                } else if (curType === 136) { // Dread Knight
                    g.sprite.texture = gameCtx.textures.cavalry || gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = 0x475569;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 38; g.sprite.height = 38;
                } else if (curType === 137) { // Druid of the Wild
                    g.sprite.texture = gameCtx.textures.healer || gameCtx.textures.forest_avatar || gameCtx.textures.base;
                    g.sprite.tint = 0x16a34a;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 34; g.sprite.height = 34;
                } else if (curType === 138) { // Shadow Warden
                    g.sprite.texture = gameCtx.textures.archer || gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = 0x065f46;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 32; g.sprite.height = 32;
                } else if (curType === 139) { // Floating Sky Citadel
                    g.sprite.texture = gameCtx.textures.battleship || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x38bdf8 : 0xef4444;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 68; g.sprite.height = 68;
                } else if (curType === 140) { // Gearling Carpet Bomber
                    g.sprite.texture = gameCtx.textures.air_transport || gameCtx.textures.flying_machine || gameCtx.textures.base;
                    g.sprite.tint = 0xf59e0b;
                    g.sprite.blendMode = 'multiply';
                    g.sprite.width = 44; g.sprite.height = 36;
                } else if (curType === 141) { // Anti-Air Flak Cannon
                    g.sprite.texture = gameCtx.textures.cannon_tower || gameCtx.textures.tower || gameCtx.textures.base;
                    g.sprite.tint = 0x64748b;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 40; g.sprite.height = 54;
                } else if (curType === 142) { // Paratrooper Commando
                    g.sprite.texture = gameCtx.textures.archer || gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x60a5fa : 0xf87171;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 24; g.sprite.height = 24;
                } else if (curType === 143) { // Dwarven Tunnel-Borer
                    g.sprite.texture = gameCtx.textures.battering_ram || gameCtx.textures.catapult || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0xd97706 : 0xb91c1c;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 38; g.sprite.height = 38;
                } else if (curType === 144) { // Earth Shaker Elemental
                    g.sprite.texture = gameCtx.textures.tree || gameCtx.textures.forest_avatar || gameCtx.textures.base;
                    g.sprite.tint = 0x78350f;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 44; g.sprite.height = 44;
                } else if (curType === 145) { // Subterranean Transit Tube Node
                    g.sprite.texture = gameCtx.textures.gold_mine || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x0284c7 : 0x991b1b;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 48; g.sprite.height = 48;
                } else if (curType === 146) { // Shadow Infiltrator
                    if (EspionageState.isDisguised[i] === 1 && EspionageState.isUnmasked[i] === 0) {
                        g.sprite.texture = gameCtx.textures.worker || gameCtx.textures.base;
                        const disFac = EspionageState.disguiseFaction[i];
                        g.sprite.tint = disFac === 0 ? playerColor : 0xef4444;
                        g.sprite.width = 18; g.sprite.height = 18;
                    } else {
                        g.sprite.texture = gameCtx.textures.archer || gameCtx.textures.fighter || gameCtx.textures.base;
                        g.sprite.tint = curFac === 0 ? 0x64748b : 0x475569;
                        g.sprite.width = 22; g.sprite.height = 22;
                    }
                    if (EspionageState.isUnmasked[i] === 1) {
                        const pulse = (Math.sin(Date.now() * 0.008) + 1) * 0.5;
                        g.ui.circle(0, 0, 18 + pulse * 4).stroke({ width: 2, color: 0xef4444, alpha: 0.9 });
                    }
                } else if (curType === 147) { // Master Saboteur
                    g.sprite.texture = gameCtx.textures.catapult || gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0xf59e0b : 0xd97706;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 24; g.sprite.height = 24;
                } else if (curType === 148) { // Shadow Guild
                    g.sprite.texture = gameCtx.textures.blacksmith || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x475569 : 0x334155;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 56; g.sprite.height = 56;
                } else if (curType === 149) { // Centaur Clan Stronghold
                    g.sprite.texture = gameCtx.textures.stronghold || gameCtx.textures.base;
                    g.sprite.tint = 0xd97706; // Amber
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 64; g.sprite.height = 64;
                    const cs = CityStates.find(c => c.id === i);
                    if (cs && !cs.isRazed) {
                        const crownColor = cs.suzerain === 0 ? 0x3b82f6 : (cs.suzerain === 1 ? 0xef4444 : 0xe2e8f0);
                        g.ui.circle(0, -38, 7).fill({ color: crownColor });
                        g.ui.rect(-20, -48, 40, 4).fill({ color: 0x334155 });
                        g.ui.rect(-20, -48, (cs.playerInfluence / 100) * 20, 4).fill({ color: 0x3b82f6 });
                        g.ui.rect(0, -48, (cs.aiInfluence / 100) * 20, 4).fill({ color: 0xef4444 });
                    }
                } else if (curType === 150) { // Gearling Free-City of Brassport
                    g.sprite.texture = gameCtx.textures.blacksmith || gameCtx.textures.base;
                    g.sprite.tint = 0x84cc16; // Lime Gearling
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 64; g.sprite.height = 64;
                    const cs = CityStates.find(c => c.id === i);
                    if (cs && !cs.isRazed) {
                        const crownColor = cs.suzerain === 0 ? 0x3b82f6 : (cs.suzerain === 1 ? 0xef4444 : 0xe2e8f0);
                        g.ui.circle(0, -38, 7).fill({ color: crownColor });
                        g.ui.rect(-20, -48, 40, 4).fill({ color: 0x334155 });
                        g.ui.rect(-20, -48, (cs.playerInfluence / 100) * 20, 4).fill({ color: 0x3b82f6 });
                        g.ui.rect(0, -48, (cs.aiInfluence / 100) * 20, 4).fill({ color: 0xef4444 });
                    }
                } else if (curType === 151) { // Dun Algaz Frost Troll Enclave
                    g.sprite.texture = gameCtx.textures.keep || gameCtx.textures.base;
                    g.sprite.tint = 0x38bdf8; // Sky Blue
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 64; g.sprite.height = 64;
                    const cs = CityStates.find(c => c.id === i);
                    if (cs && !cs.isRazed) {
                        const crownColor = cs.suzerain === 0 ? 0x3b82f6 : (cs.suzerain === 1 ? 0xef4444 : 0xe2e8f0);
                        g.ui.circle(0, -38, 7).fill({ color: crownColor });
                        g.ui.rect(-20, -48, 40, 4).fill({ color: 0x334155 });
                        g.ui.rect(-20, -48, (cs.playerInfluence / 100) * 20, 4).fill({ color: 0x3b82f6 });
                        g.ui.rect(0, -48, (cs.aiInfluence / 100) * 20, 4).fill({ color: 0xef4444 });
                    }
                } else if (curType === 152) { // Centaur Outrider
                    g.sprite.texture = gameCtx.textures.cavalry || gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0xf59e0b : 0xb45309;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 28; g.sprite.height = 28;
                } else if (curType === 153) { // Gearling Rocketeer
                    g.sprite.texture = gameCtx.textures.archer || gameCtx.textures.catapult || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x84cc16 : 0x4d7c0f;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 22; g.sprite.height = 22;
                } else if (curType === 154) { // Troll Ice-Berserker
                    g.sprite.texture = gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = curFac === 0 ? 0x38bdf8 : 0x0284c7;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 26; g.sprite.height = 26;
                } else if (curType === 155) { // Pyre-Lord Ignis
                    g.sprite.texture = gameCtx.textures.bone_dragon || gameCtx.textures.gryphon || gameCtx.textures.base;
                    g.sprite.tint = 0xef4444; // Fiery crimson
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 72; g.sprite.height = 72;
                    if (WorldBossState.transitionTimer[i] > 0) g.sprite.alpha = 0.5; // Airborne flight
                } else if (curType === 156) { // Abyssal Kraken
                    g.sprite.texture = gameCtx.textures.bone_dragon || gameCtx.textures.catapult || gameCtx.textures.base;
                    g.sprite.tint = 0x06b6d4; // Ocean cyan
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 76; g.sprite.height = 76;
                    if (WorldBossState.transitionTimer[i] > 0) g.sprite.alpha = 0.4; // Submerged
                } else if (curType === 157) { // Xal'Keth the Void Sovereign
                    g.sprite.texture = gameCtx.textures.lich || gameCtx.textures.forest_avatar || gameCtx.textures.base;
                    g.sprite.tint = 0xa855f7; // Void purple
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 80; g.sprite.height = 80;
                    if (WorldBossState.transitionTimer[i] > 0) g.sprite.alpha = 0.4; // Void shift
                } else if (curType === 158) { // Crushing Tentacle
                    g.sprite.texture = gameCtx.textures.fighter || gameCtx.textures.base;
                    g.sprite.tint = 0x0891b2;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 24; g.sprite.height = 36;
                } else if (curType === 159) { // Voidling
                    g.sprite.texture = gameCtx.textures.worker || gameCtx.textures.base;
                    g.sprite.tint = 0x9333ea;
                    g.sprite.blendMode = 'normal';
                    g.sprite.width = 16; g.sprite.height = 16;
                }

                const isBigRing = isBase || isCastle || isSiegeWorkshop || isLumberMill || isGoldMine || isRootedGoldMine || isAltar || isTavern || isShipyard || isOrcShipyard || isCursedDock || isElvenAnchorage || isAviary || isBestiary || isBoneyard || isAncientOfWind || isKeep || isStronghold || isFortress || isHallsOfTheDead || isBlackCitadel || isTreeOfAges || isTreeOfEternity || isMountainTitan || isDragonBroodmother || isSeaLeviathan || isFountainOfHealth || isFountainOfMana || isGearlingMerchant || curType === 148;
                const isMediumRing = isTower || isGuardTower || isCoastalCannon || isSunkenShipwreck || isCavalry || isBarracks || isBlacksmith || isKing || isWall || isGate || isGiantZombie || isCannonTower || isMagicTower || isCaskwarden || isDarkRanger || isBattleship || isFrigate || isTransportShip || isAirTransport || isBoneGalleon || isOrcJuggernaut || isDragonTurtle || isGlaiveClipper || isRimeDrake || isTwinmaw || isWraithRaider || isRaiderSkiff || isStoneshrike || isAshwingRider || isAetherSkiff || isThornwingRider || isOgreMage || isRockGolem || isFrostWolf || isDragonWhelp || isFleshhulkMarauder || isSeaGiant;

                drawEntityStatusOverlays(g, i, {
                    curFac,
                    playerColor,
                    curHp,
                    curSel,
                    curType,
                    curBuff,
                    curDType,
                    curAType,
                    curConst,
                    curMat,
                    curHeroLevel,
                    curHeroXp,
                    isPoisoned,
                    isBurned,
                    isSlowed,
                    isStunned,
                    isRegen,
                    isProjectile,
                    isWorker,
                    isBigRing,
                    isMediumRing,
                    isTier2Fortress: isKeep || isStronghold || isHallsOfTheDead || isTreeOfAges,
                    isTier3Fortress: isCastle || isFortress || isBlackCitadel || isTreeOfEternity,
                    dt: gameCtx.dt,
                });

                g.isDrawn = HitFlashTimer[i] <= 0;
                g.lastHp = curHp;
                g.lastState = curState;
                g.lastSel = curSel;
                g.lastType = curType;
                g.lastFac = curFac;
                g.lastBuff = curBuff;
                g.lastDType = curDType;
                g.lastAType = curAType;
                g.lastPoison = isPoisoned;
                g.lastBurn = isBurned;
                g.lastSlow = isSlowed;
                g.lastStun = isStunned;
                g.lastRegen = isRegen;
                g.lastConst = curConst;
                g.lastMat = curMat;
                g.lastVetRank = curVetRank;
                g.lastVetXp = curVetXp;
                g.lastHeroLevel = curHeroLevel;
                g.lastHeroXp = curHeroXp;
                g.lastHeroSkillPoints = curHeroSkillPoints;
            }

            const bs = baseSpriteScale(g.sprite);
            const flashPunch = HitFlashTimer[i] > 0 ? computeHitFlashVisual(HitFlashTimer[i]).scalePulse : 1.0;
            if ((Masks[i] & ComponentMask.Velocity) !== 0) {
                const vx = Velocity.x[i];
                const vy = Velocity.y[i];
                const speedSq = vx * vx + vy * vy;
                const time = performance.now() / 1000;
                
                if (isFighter || isArcher || isWorker || isHealer || isPikeman || isCatapult || isCavalry || isZombie || isSkeleton || isSkeletonArcher || isGiantZombie || isNecromancer || isKing || isStormwing || isBoneDragon || isRam || isCarrionCart) {
                    
                    if (Math.abs(vx) > 0.1) {
                        g.sprite.scale.x = (vx < 0 ? -bs.x : bs.x) * flashPunch;
                    } else if (g.sprite.scale.x === 0) {
                        g.sprite.scale.x = bs.x * flashPunch;
                    } else {
                        g.sprite.scale.x = Math.sign(g.sprite.scale.x) * bs.x * flashPunch;
                    }
                    
                    if (speedSq > 5) {
                        const bobRate = 15;
                        const bobAmt = 0.15;
                        g.sprite.scale.y = bs.y * (1.0 + Math.sin(time * bobRate + i) * bobAmt) * flashPunch;
                        g.sprite.position.y = -Math.abs(Math.sin(time * bobRate + i)) * 4; 
                    } else {
                        const breathRate = 2;
                        const breathAmt = 0.05;
                        g.sprite.scale.y = bs.y * (1.0 + Math.sin(time * breathRate + i) * breathAmt) * flashPunch;
                        g.sprite.position.y = 0;
                    }
                    g.sprite.rotation = 0;
                } else {
                    g.sprite.rotation = Math.atan2(vy, vx) + Math.PI / 2;
                    g.sprite.scale.x = bs.x * flashPunch;
                    g.sprite.scale.y = bs.y * flashPunch;
                    g.sprite.position.y = 0;
                }
            } else {
                g.sprite.scale.x = bs.x * flashPunch;
                g.sprite.scale.y = bs.y * flashPunch;
            }

            // Determine if unit is visible in Fog of War (zero-alloc faction-pruned circular spatial query)
            let isVisibleInFow = true;
            if (gameCtx.fowEnabled && curFac !== visionFaction) {
                isVisibleInFow = isPointVisibleInFow(
                    gameCtx.grid,
                    x,
                    y,
                    visionFaction,
                    fowAllyVision,
                    fowNightPenalty,
                    fowMaxVisionRadius,
                    mask,
                    fowQueryBuf!,
                    fowDistSqBuf!
                );
            }

            // Always update FOW vision for player & allied units, even if offscreen
            const contributesFowVision = curFac === visionFaction || (fowAllyVision && curFac === 3);
            if (gameCtx.fowEnabled && contributesFowVision) {
                if (shouldUpdateFow) {
                    let visionRadius = getEntityVisionRadius(i);
                    if (gameCtx.getElevationAt && gameCtx.getElevationAt(g.x, g.y) >= 2) {
                        visionRadius *= 1.25;
                    }
                    visionRadius *= fowNightPenalty;
                    gameCtx.fowVisionGraphics.circle(g.x, g.y, visionRadius).fill({ color: 0xffffff, alpha: 1 });
                    stampExplored(g.x, g.y, visionRadius);
                }

                // Tick Flare Gun cooldown for cavalry / paladin / spirit wolf
                if ((curType === 8 || curType === 21 || curType === 35) && FlareCooldowns[i] > 0) {
                    FlareCooldowns[i] = Math.max(0, FlareCooldowns[i] - gameCtx.dt);
                }
            }

            // Ghost Memory Update: track last-seen position of enemy buildings
            updateGhostMemoryOverlay(gameCtx, i, curFac, curType, x, y, isVisibleInFow);

            // Frustum Culling & FOW Hiding
            if (!isVisibleInFow || g.x < viewLeft - padding || g.x > viewRight + padding || g.y < viewTop - padding || g.y > viewBottom + padding) {
                g.visible = false;
            } else {
                g.visible = true;
            }

            // Draw on minimap if visible in FOW (filtered by tactical minimap mode)
            if (gameCtx.minimapNeedsUpdate && isVisibleInFow) {
                drawMinimapEntityDot(gameCtx, curFac, curType, playerColor, x, y);
            }
        } else {
            if (entityGraphics[i]) {
                entityGraphics[i].visible = false;
            }
        }
    }
    } finally {
        if (fowQueryBuf) {
            releaseDistSqBuffer();
            releaseQueryBuffer();
        }
    }

    // Draw Ground Item Drops, World Boss Telegraphs & Hazards, and Hero Spell VFX
    drawGroundItemDrops(gameCtx.particleGraphics, viewLeft, viewRight, viewTop, viewBottom);
    drawWorldBossTelegraphsAndHazards(
        gameCtx.particleGraphics,
        activeCount,
        dense,
        viewLeft,
        viewRight,
        viewTop,
        viewBottom,
        gameCtx.currentViewLayer || 0,
    );
    drawHeroSpellVfx(gameCtx, viewLeft, viewTop, viewRight, viewBottom);
    
    drawMinimapTacticalOverlays(gameCtx);


    if (gameCtx.fowEnabled) {
        if (gameCtx.worldFowSprite) gameCtx.worldFowSprite.visible = true;
        if (hasNewExplored && gameCtx.exploredRenderTexture && gameCtx.exploredStampContainer) {
            gameCtx.pixiApp.renderer.render({
                container: gameCtx.exploredStampContainer,
                target: gameCtx.exploredRenderTexture,
                clear: false
            });
            gameCtx.exploredGraphics.clear();
        }
        if (shouldUpdateFow) {
            gameCtx.pixiApp.renderer.render({
                container: gameCtx.fowContainer,
                target: gameCtx.fowRenderTexture,
                clear: true
            });
        }
    } else {
        if (gameCtx.worldFowSprite) gameCtx.worldFowSprite.visible = false;
    }

    // Selection Box, Wall Drag Preview, World Entity Auras & Battlefield Hazards
    selectionGraphics.clear();
    drawSelectionBoxAndWallPreview(selectionGraphics, gameCtx, camRig);
    drawWorldEntityAurasAndMechanics(selectionGraphics, gameCtx, activeCount, dense);
    drawBattlefieldHazardDecals(selectionGraphics, gameCtx);

    drawWorldObjectivesAndResources(selectionGraphics, gameCtx, viewLeft, viewRight, viewTop, viewBottom, camScale);
    drawEnvironmentalAndWeatherEffects(selectionGraphics, gameCtx, viewLeft, viewRight, viewTop, viewBottom);

    // Radar Sensor Networks, EW Jamming, Stronghold Fortifications & Pitch Infernos
    drawRadarAndFortificationOverlays(selectionGraphics, activeCount, dense);

    drawStrategicNatoIcons(selectionGraphics, gameCtx, activeCount, dense);

    // ==========================================
    // 🌅 DYNAMIC DAY-NIGHT SHADOWS & NIGHT LIGHT POOLS
    // ==========================================
    const activeLighting = gameCtx.lightingState ?? computeDayNightLighting(
        GlobalCelestialState.timeOfDay,
        GlobalCelestialState.currentEvent,
        gameCtx.currentWeather ?? 'Clear',
    );
    if (gameCtx.shadowGraphics) {
        drawDynamicShadows(
            gameCtx.shadowGraphics,
            gameCtx,
            activeLighting,
            activeCount,
            dense,
            viewLeft,
            viewRight,
            viewTop,
            viewBottom,
            padding,
        );
    }
    if (gameCtx.nightLightGraphics) {
        drawNightLightPools(
            gameCtx.nightLightGraphics,
            gameCtx,
            activeLighting,
            activeCount,
            dense,
            viewLeft,
            viewRight,
            viewTop,
            viewBottom,
            padding,
        );
    }

    // ==========================================
    // 🚩 TACTICAL WAYPOINTS, PATROL ROUTES, RALLY LINES & ORDER PINGS
    // ==========================================
    if (gameCtx.waypoints) {
        drawTacticalWaypointsAndRallies(selectionGraphics, gameCtx, activeCount, dense);
    }
    if (gameCtx.groundOrderPings) {
        drawGroundOrderPings(selectionGraphics, gameCtx);
    }
    drawSelectedFormationGuides(selectionGraphics, gameCtx, activeCount, dense);
    drawDragFormationPreview(selectionGraphics, gameCtx);
    drawSelectedRangePreviews(selectionGraphics, gameCtx, activeCount, dense);

    // UI
    uiText.text = `Resources: ${Math.floor((gameCtx as any).resources || 0)}`;
}

