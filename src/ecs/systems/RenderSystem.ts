import { cosmeticRandom } from '../../core/DeterministicRandom';
import { IDENTITY_RIG, isIdentityRig, screenToWorld, uprightMatrix, viewBounds, worldToScreen } from '../../core/CameraView';
import type { GameContext } from '../Systems';
import { constructionStage, STAGE_HEIGHT } from '../../economy/ConstructionRules';
import { materializeFraction } from '../../economy/Materialize';
import { Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction, UnitType, WorkerState, Selected, HitFlashTimer, VeterancyState, BuffType, BuffTimer, StatusEffects, ConstructionProgress, MaterializeTimer, UnitStance, Patrol, HeroProgression, GroundItems, Garrison, GarrisonedIn, CreepState, FortificationState, NavalCombatState, OutpostState, TradeCaravanState, HeroRunes, PetCompanionState, StealthState, ObeliskState, RelicVaultState, UnitLayer, AvatarState, SiegeTowerState, DestructibleTerrainState, ActiveFlakClouds, AerialState, Flying, GlobalCelestialState, ActiveSeismicFissures, EspionageState, ActiveSatchelCharges, PoisonedBuildings, CityStates, WorldBossState, ActiveHazardAuras, SacredSiteState, MoraleState, SuperweaponState, AetheriumCrystalState, TacticalCoverState, ActiveCraters, ActiveSmokeScreens, ActiveEntities, RadarState, ActiveRadarBlips, ActiveSatelliteScans, FortificationTrapState, ActivePitchInfernos, GeneratorState, PowerGridState, GhostMemory, ActiveObserverWards, ActiveFlareReveals, FlareCooldowns, FormationOffsetX, FormationOffsetY, Squad, SquadTargetX, SquadTargetY } from '../Components';
import { getVeterancyProfile } from '../../combat/Veterancy';
import { computeHitFlashVisual, computeRangePreview, getChevronOffsets } from '../../render/CombatVisuals';
import {
    classifyRallyTarget,
    computePathChevrons,
    getOrderPingPalette,
    getRallyVisualStyle,
    type RallyTargetKind,
} from '../../render/GroundOrderPings';
import {
    computeDayNightLighting,
    computeEntityShadowSpec,
    computeNightLightSpec,
    type DayNightLightingState,
} from '../../render/DayNightLighting';
import { isStaticStructure } from '../structureTypes';
import * as PIXI from 'pixi.js';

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
    const { entityGraphics, mapGraphics, blightGraphics, selectionGraphics, uiText } = gameCtx;
    
    if (gameCtx.blightNeedsRedraw) {
        blightGraphics.clear();
        const ff = gameCtx.enemyFlowField;
        for (let r = 0; r < ff.rows; r++) {
            for (let c = 0; c < ff.cols; c++) {
                const idx = r * ff.cols + c;
                if (gameCtx.blightMap[idx] === 1) {
                    blightGraphics.rect(c * ff.cellSize, r * ff.cellSize, ff.cellSize, ff.cellSize).fill({ color: 0x3d0c5f }); // Deep purple blight
                } else if (gameCtx.blightMap[idx] === 2) {
                    blightGraphics.rect(c * ff.cellSize, r * ff.cellSize, ff.cellSize, ff.cellSize).fill({ color: 0x14532d }); // Dark green/brown roots
                }
            }
        }
    }

    // Draw Map (Only if changed)
    if (gameCtx.mapNeedsRedraw) {
        mapGraphics.clear();
        const ff = gameCtx.enemyFlowField;
        
        for (let r = 0; r < ff.rows; r++) {
            for (let c = 0; c < ff.cols; c++) {
                const idx = r * ff.cols + c;
                if (ff.costField[idx] === 255) {
                    const px = c * ff.cellSize + ff.cellSize / 2;
                    const py = r * ff.cellSize + ff.cellSize / 2;
                    // Draw tree shadow/trunk
                    mapGraphics.circle(px, py + 2, 4).fill({ color: 0x4a2e1b });
                    // Draw tree leaves (dark green)
                    mapGraphics.circle(px, py - 4, 8).fill({ color: 0x064e3b });
                }
            }
        }
        
        
        const removedSprites = gameCtx.mapSpriteContainer.removeChildren();
        for (const s of removedSprites) {
            s.destroy();
        }
        
        for (const node of gameCtx.resourceNodes) {
            const sprite = new PIXI.Sprite(gameCtx.textures.mine);
            sprite.anchor.set(0.5);
            sprite.position.set(node.x, node.y);
            sprite.width = 40;
            sprite.height = 40;
            sprite.blendMode = 'multiply';
            gameCtx.mapSpriteContainer.addChild(sprite);
        }
        
        for (const node of gameCtx.treeNodes) {
            const sprite = new PIXI.Sprite(gameCtx.textures.tree);
            sprite.anchor.set(0.5);
            sprite.position.set(node.x, node.y);
            sprite.width = 40;
            sprite.height = 40;
            sprite.blendMode = 'multiply';
            gameCtx.mapSpriteContainer.addChild(sprite);
        }
        
        for (const node of gameCtx.stoneNodes) {
            const sprite = new PIXI.Sprite(gameCtx.textures.stone);
            sprite.anchor.set(0.5);
            sprite.position.set(node.x, node.y);
            sprite.width = 40;
            sprite.height = 40;
            sprite.blendMode = 'multiply';
            gameCtx.mapSpriteContainer.addChild(sprite);
        }

        gameCtx.mapNeedsRedraw = false;
    }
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

    // ── Observer Wards: contribute their vision circles to the FOW ──
    if (gameCtx.fowEnabled) {
        for (let w = ActiveObserverWards.wards.length - 1; w >= 0; w--) {
            const ward = ActiveObserverWards.wards[w];
            ward.duration -= gameCtx.dt;
            if (ward.duration <= 0) {
                ActiveObserverWards.wards.splice(w, 1);
                continue;
            }
            if (shouldUpdateFow && ward.faction === visionFaction) {
                gameCtx.fowVisionGraphics.circle(ward.x, ward.y, ward.radius).fill({ color: 0xffffff, alpha: 1 });
                stampExplored(ward.x, ward.y, ward.radius);
            }
        }

        // ── Flare Gun reveals: briefly strip FOW in a 400px area ──
        for (let f = ActiveFlareReveals.flares.length - 1; f >= 0; f--) {
            const flare = ActiveFlareReveals.flares[f];
            flare.duration -= gameCtx.dt;
            if (flare.duration <= 0) {
                ActiveFlareReveals.flares.splice(f, 1);
                continue;
            }
            if (shouldUpdateFow && flare.faction === visionFaction) {
                const alpha = Math.min(1, flare.duration / 1.5); // fade out last 1.5s
                gameCtx.fowVisionGraphics.circle(flare.x, flare.y, flare.radius).fill({ color: 0xffffff, alpha });
                stampExplored(flare.x, flare.y, flare.radius);
            }
        }
    }


    if (gameCtx.minimapNeedsUpdate) {
        gameCtx.minimapGraphics.clear();
    }

    const activeCount = ActiveEntities.count;
    const dense = ActiveEntities.dense;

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

                // World Boss Overhead Phase & Telegraph Banners
                if (WorldBossState.isWorldBoss[i] === 1 && curHp > 0) {
                    const bossPhase = WorldBossState.phase[i];
                    const isEnraged = WorldBossState.isEnraged[i] === 1;
                    const isTrans = WorldBossState.transitionTimer[i] > 0;
                    const bMaxHp = Combat.maxHp[i] || 1;
                
                    // Draw Large Boss Health Bar
                    g.ui.rect(-35, -45, 70, 7).fill({ color: 0x1e293b });
                    const hpRatio = Math.max(0, curHp / bMaxHp);
                    const barCol = isEnraged ? 0xdc2626 : (bossPhase === 2 ? 0xf59e0b : 0xef4444);
                    g.ui.rect(-34, -44, 68 * hpRatio, 5).fill({ color: barCol });
                    g.ui.rect(-35, -45, 70, 7).stroke({ color: 0xfbbf24, width: 1.5 });

                    // Phase Markers
                    g.ui.rect(-35 + 68 * 0.33, -45, 1, 7).fill({ color: 0xffffff });
                    g.ui.rect(-35 + 68 * 0.66, -45, 1, 7).fill({ color: 0xffffff });

                    if (isTrans) {
                        g.ui.roundRect(-30, -58, 60, 10, 3).fill({ color: 0x3b82f6 }).stroke({ color: 0xffffff, width: 1 });
                    } else if (isEnraged) {
                        const pulse = (Math.sin(Date.now() * 0.01) + 1) * 0.5;
                        g.ui.circle(0, -52, 6 + pulse * 2).fill({ color: 0xef4444 });
                    }
                }

                // Tactical Stealth & True Sight Visibility
                if (StealthState.isStealthed[i] === 1) {
                    if (curFac === 0) {
                        g.sprite.alpha = 0.45;
                    } else {
                        if (StealthState.isDetected[i] === 1) {
                            g.sprite.visible = true;
                            g.sprite.alpha = 0.80;
                        } else {
                            g.sprite.visible = false;
                            g.ui.visible = false;
                        }
                    }
                } else {
                    if (curFac !== 0) g.sprite.visible = true;
                    g.sprite.alpha = 1.0;
                }

                if (curSel === 1) {
                    const isBig = isBase || isCastle || isSiegeWorkshop || isLumberMill || isGoldMine || isRootedGoldMine || isAltar || isTavern || isShipyard || isOrcShipyard || isCursedDock || isElvenAnchorage || isAviary || isBestiary || isBoneyard || isAncientOfWind || isKeep || isStronghold || isFortress || isHallsOfTheDead || isBlackCitadel || isTreeOfAges || isTreeOfEternity || isMountainTitan || isDragonBroodmother || isSeaLeviathan || isFountainOfHealth || isFountainOfMana || isGearlingMerchant || curType === 148;
                    const isMedium = isTower || isGuardTower || isCoastalCannon || isSunkenShipwreck || isCavalry || isBarracks || isBlacksmith || isKing || isWall || isGate || isGiantZombie || isCannonTower || isMagicTower || isCaskwarden || isDarkRanger || isBattleship || isFrigate || isTransportShip || isAirTransport || isBoneGalleon || isOrcJuggernaut || isDragonTurtle || isGlaiveClipper || isRimeDrake || isTwinmaw || isWraithRaider || isRaiderSkiff || isStoneshrike || isAshwingRider || isAetherSkiff || isThornwingRider || isOgreMage || isRockGolem || isFrostWolf || isDragonWhelp || isFleshhulkMarauder || isSeaGiant;
                    const radiusX = isBig ? 45 : (isMedium ? 25 : 16);
                    const radiusY = radiusX * 0.6;
                    const color = curFac === 0 ? playerColor : (curFac === 2 ? 0xf59e0b : (curFac === 3 ? 0x10b981 : 0xef4444));
                    g.ui.ellipse(0, radiusY * 0.5, radiusX, radiusY).stroke({ width: 2, color: color });
                }

                if (curBuff > 0) {
                    const isBig = isBase || isCastle || isSiegeWorkshop || isLumberMill || isGoldMine || isRootedGoldMine || isShipyard || isOrcShipyard || isCursedDock || isElvenAnchorage || isAviary || isBestiary || isBoneyard || isAncientOfWind || isKeep || isStronghold || isFortress || isHallsOfTheDead || isBlackCitadel || isTreeOfAges || isTreeOfEternity || isMountainTitan || isDragonBroodmother || isSeaLeviathan;
                    const isMedium = isTower || isGuardTower || isCoastalCannon || isCavalry || isBarracks || isBlacksmith || isKing || isWall || isGate || isGiantZombie || isCannonTower || isMagicTower || isBattleship || isFrigate || isTransportShip || isAirTransport || isBoneGalleon || isOrcJuggernaut || isDragonTurtle || isGlaiveClipper || isRimeDrake || isTwinmaw || isOgreMage || isRockGolem || isFleshhulkMarauder || isSeaGiant;
                    const radiusX = isBig ? 48 : (isMedium ? 28 : 19);
                    const radiusY = radiusX * 0.6;
                    let buffColor = 0xffffff;
                    if (curBuff === 1) buffColor = 0x8888ff; // Shield Wall
                    else if (curBuff === 2) buffColor = 0xff4444; // Frenzy
                    else if (curBuff === 3) buffColor = 0xff8888; // Bloodlust
                    else if (curBuff === 4) buffColor = 0x888888; // Stunned
                    g.ui.ellipse(0, radiusY * 0.5, radiusX, radiusY).stroke({ width: 2, color: buffColor, alpha: 0.7 });
                }

                // Garrison passenger badges
                if (Garrison.has(i)) {
                    const passengers = Garrison.get(i)!;
                    if (passengers.length > 0) {
                        for (let p = 0; p < passengers.length; p++) {
                            const pipX = -((passengers.length - 1) * 3) + p * 6;
                            g.ui.circle(pipX, -30, 2.5).fill({ color: 0x38bdf8 }).stroke({ color: 0xffffff, width: 0.5 });
                        }
                    }
                }

                const isHero = (Masks[i] & ComponentMask.Hero) !== 0;
                if (isHero) {
                    g.ui.ellipse(0, 8, 18, 10).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.8 });
                    const hLevel = HeroProgression.level[i] || 1;
                    const badgeColor = hLevel >= 6 ? 0xf59e0b : 0x3b82f6;
                    g.ui.circle(0, -28, 3.5).fill({ color: badgeColor }).stroke({ color: 0xffffff, width: 1 });
                }

                // Visible Unit Veterancy Chevrons (Rank 1=Bronze, 2=Silver, 3=Gold + subtle Legend aura)
                if (curVetRank > 0 && !isProjectile) {
                    const vetProfile = getVeterancyProfile(curVetRank);
                    if (curVetRank >= 3) {
                        g.ui.ellipse(0, 8, 16, 8.5).stroke({ width: 1.4, color: vetProfile.color, alpha: 0.65 });
                    }
                    const chevronY = (curHp < Combat.maxHp[i] || curSel === 1) ? -27 : -22;
                    const offsets = getChevronOffsets(curVetRank, chevronY);
                    for (let c = 0; c < offsets.length; c++) {
                        const cx = offsets[c].x;
                        const cy = offsets[c].y;
                        g.ui.moveTo(cx - 2.6, cy + 1.5).lineTo(cx, cy - 2.2).lineTo(cx + 2.6, cy + 1.5)
                            .stroke({ width: 2.6, color: 0x0f172a, alpha: 0.9 });
                        g.ui.moveTo(cx - 2.4, cy + 1.3).lineTo(cx, cy - 2.0).lineTo(cx + 2.4, cy + 1.3)
                            .stroke({ width: 1.4, color: vetProfile.color, alpha: 1.0 });
                    }
                }

                if (isMountainTitan || isDragonBroodmother || isSeaLeviathan) {
                    const bossAuraColor = isMountainTitan ? 0xd97706 : (isDragonBroodmother ? 0xb91c1c : 0x0f766e);
                    g.ui.ellipse(0, 14, 40, 20).stroke({ width: 2.5, color: bossAuraColor, alpha: 0.8 });
                }

                if (isCoastalCannon) {
                    // Heavy shore cannon muzzle & heated shot flame ring
                    g.ui.circle(0, -8, 7).stroke({ width: 2, color: 0x475569 });
                    g.ui.circle(0, -8, 3.5).fill({ color: 0xf97316 });
                }

                if (isSunkenShipwreck) {
                    // Sunken treasure shimmer & bubbles
                    g.ui.ellipse(0, 0, 18, 10).stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.6 });
                    g.ui.circle(0, -4, 4).fill({ color: 0xfbbf24, alpha: 0.9 });
                }

                if (CreepState.isSleeping[i] === 1) {
                    g.ui.circle(0, -26, 3.0).fill({ color: 0x93c5fd });
                }
                
                if ((curHp < Combat.maxHp[i] || curSel === 1) && !isProjectile) {
                    const actualPct = Math.max(0, curHp / Combat.maxHp[i]);
                    const dispPct = Math.max(0, g.displayedHp / Combat.maxHp[i]);
                    
                    // Black background
                    g.ui.rect(-12, -22, 24, 4).fill({color: 0x000000});
                    
                    // Red/White damage trail behind the green bar
                    if (dispPct > actualPct) {
                        g.ui.rect(-12, -22, 24 * dispPct, 4).fill({color: 0xffffff}); // White flash trail
                    }
                    
                    // Green current health
                    g.ui.rect(-12, -22, 24 * actualPct, 4).fill({color: 0x22c55e});
                    
                    if (Combat.maxHp[i] > 1 && !isWorker) { 
                        let dColor = 0xcccccc; // Normal
                        if (curDType === 1) dColor = 0xffff00; // Piercing
                        if (curDType === 2) dColor = 0x9933ff; // Magic
                        if (curDType === 3) dColor = 0xff6600; // Siege
                        
                        let aColor = 0x88ff88; // Light
                        if (curAType === 1) aColor = 0x888888; // Heavy
                        if (curAType === 2) aColor = 0xaa5500; // Fortified
                        
                        g.ui.circle(-16, -20, 2.5).fill({color: dColor});
                        g.ui.circle(16, -20, 2.5).fill({color: aColor});

                        // Overhead Morale Bar (Total War-Style Cyan/Yellow/Red)
                        const mVal = MoraleState.morale[i];
                        const mPct = Math.max(0, Math.min(1, mVal / 100));
                        const mCol = mVal >= 80 ? 0x06b6d4 : (mVal >= 40 ? 0x22c55e : (mVal >= 15 ? 0xfacc15 : 0xef4444));
                        
                        g.ui.rect(-12, -17, 24, 2.5).fill({ color: 0x000000 });
                        g.ui.rect(-12, -17, 24 * mPct, 2.5).fill({ color: mCol });

                        // Company of Heroes-Style Directional Cover Shield Badges (🟢 Heavy, 🟡 Light, 🔵 Crater, 🔴 Exposed)
                        const cType = TacticalCoverState.coverType[i];
                        if (cType > 0) {
                            const cColor = cType === 2 ? 0x22c55e : (cType === 1 ? 0xeab308 : (cType === 3 ? 0x38bdf8 : 0xef4444));
                            g.ui.circle(0, -22, 3.5).fill({ color: cColor });
                            g.ui.circle(0, -22, 3.5).stroke({ width: 1, color: 0xffffff, alpha: 0.9 });
                        }

                        // Suppression Bar (0-100) & Pinned Badge
                        const suppVal = TacticalCoverState.suppression[i];
                        if (suppVal > 0) {
                            const sPct = Math.min(1, suppVal / 100);
                            const sCol = suppVal >= 100 ? 0xef4444 : 0xf59e0b;
                            g.ui.rect(-12, -19.5, 24, 1.8).fill({ color: 0x000000 });
                            g.ui.rect(-12, -19.5, 24 * sPct, 1.8).fill({ color: sCol });

                            if (TacticalCoverState.isPinned[i] === 1) {
                                g.ui.rect(-8, -26, 16, 3).fill({ color: 0xef4444, alpha: 0.85 });
                            }
                        }

                        // Animated Routing White Flag
                        if (MoraleState.isRouting[i] === 1) {
                            const wave = Math.sin(Date.now() * 0.01) * 2;
                            g.ui.rect(-2, -32 + wave, 6, 4).fill({ color: 0xffffff });
                            g.ui.rect(-3, -34, 1.5, 8).fill({ color: 0x64748b });
                        }
                    }
                    
                    if (curConst > 0) {
                        g.ui.rect(-12, -28, 24, 4).fill({color: 0x000000}); // Black background for construction bar
                        g.ui.rect(-12, -28, 24 * (curConst / 100), 4).fill({color: 0x88ccff}); // Blue construction bar
                    }
                }
                
                drawConstructionSite(g, i, curConst);
                if (curMat > 0) drawMaterializeBar(g, i);

                if (HitFlashTimer[i] > 0) {
                    const flashVis = computeHitFlashVisual(HitFlashTimer[i]);
                    HitFlashTimer[i] -= gameCtx.dt;
                    if (HitFlashTimer[i] <= 0) {
                        HitFlashTimer[i] = 0;
                        g.sprite.blendMode = 'normal';
                        g.isDrawn = false; // Force next-frame redraw to restore faction tint
                    } else {
                        g.sprite.tint = 0xfffbeb;
                        g.sprite.blendMode = flashVis.useAdditive ? 'add' : 'normal';
                        g.sprite.alpha = 1.0;
                        if (!isProjectile) {
                            const hitRad = Math.max(10, Render.radius[i] || 12) * (1 + (1 - flashVis.intensity) * 0.35);
                            g.ui.circle(0, 0, hitRad).stroke({ width: 2, color: 0xffffff, alpha: flashVis.intensity * 0.72 });
                        }
                    }
                } else {
                    if (curConst > 0) {
                        g.sprite.tint = STAGE_TINT[constructionStage(curConst)];
                    }
                    else if (isStunned) g.sprite.tint = 0x888888;
                    else if (isBurned) g.sprite.tint = 0xff7700;
                    else if (isPoisoned) g.sprite.tint = 0x00ff00;
                    else if (isSlowed) g.sprite.tint = 0x00aaff;
                    else if (isRegen) g.sprite.tint = 0xffff00;
                }
                if (curMat > 0) {
                    // A forming unit fades in from a pale silhouette.
                    g.sprite.alpha = 0.25 + 0.65 * materializeFraction(i);
                    g.sprite.tint = 0xb8d8ff;
                }
                
                g.isDrawn = HitFlashTimer[i] <= 0;
                g.lastHp = curHp;
                g.lastState = curState;
                g.lastSel = curSel;
                g.lastType = curType;
                g.lastFac = curFac;
                g.lastBuff = curBuff;
                g.lastDType = curDType;
                g.lastAType = curAType;
                g.lastConst = curConst;
                g.lastMat = curMat;
                g.lastVetRank = curVetRank;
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

            // ── WC3 Enhanced Vision Radii ─────────────────────────────────────────
            // Returns the vision radius for a given entity ID (uses its UnitType + Flying state)
            const getVisionRadius = (eid: number): number => {
                const pType = UnitType[eid];
                if (pType === 5 || pType === 75 || pType === 76 || pType === 77 || pType === 78 || pType === 79 || pType === 80 || pType === 81) return 400; // Bases / Keeps / Fortresses / Trees of Ages
                if (pType === 4 || pType === 10 || pType === 45 || pType === 22 || pType === 23 || pType === 168) return 260; // Towers / Castle / Guard Tower / Coastal Cannon
                if (pType === 8 || pType === 21 || pType === 35 || pType === 152 || pType === 153) return 300; // Cavalry / Paladin / Totem Wolf — Scout 2x vision
                if (Flying[eid] === 1) return 280; // Aerial units — high altitude vision
                if (pType === 240) return 650; // Radar Tower — extended sensor
                if (pType === 3 || pType === 55 || pType === 14) return 50;  // Projectiles
                if (pType === 31 || pType === 39 || pType === 95 || pType === 96) return 100; // Resource nodes / Fountains (small)
                return 150; // Standard infantry, workers, ranged, structures
            };

            // Determine if unit is visible in Fog of War
            let isVisibleInFow = true;
            if (gameCtx.fowEnabled && curFac !== visionFaction) {
                isVisibleInFow = false;
                const nearby = gameCtx.grid.query(x, y, 650); // Max vision is now 650 (Radar Tower)
                for (const pid of nearby) {
                    const isAlly = Faction[pid] === visionFaction || (gameCtx.allyVisionEnabled && Faction[pid] === 3);
                    if (isAlly && (Masks[pid] & mask) === mask) {
                        let pVision = getVisionRadius(pid);

                        const nightPenalty = 1 - (gameCtx.darkness / 0.6) * 0.4;
                        pVision *= nightPenalty;
                        const distSq = (x - Transform.x[pid]) ** 2 + (y - Transform.y[pid]) ** 2;
                        if (distSq <= pVision * pVision) {
                            isVisibleInFow = true;
                            break;
                        }
                    }
                }

                // Also check active Observer Ward vision
                if (!isVisibleInFow) {
                    for (const ward of ActiveObserverWards.wards) {
                        if (ward.faction === visionFaction || (gameCtx.allyVisionEnabled && ward.faction === 3)) {
                            const distSq = (x - ward.x) ** 2 + (y - ward.y) ** 2;
                            if (distSq <= ward.radius * ward.radius) {
                                isVisibleInFow = true;
                                break;
                            }
                        }
                    }
                }

                // Also check active Flare Reveal areas
                if (!isVisibleInFow) {
                    for (const flare of ActiveFlareReveals.flares) {
                        if (flare.faction !== visionFaction) continue;
                        const distSq = (x - flare.x) ** 2 + (y - flare.y) ** 2;
                        if (distSq <= flare.radius * flare.radius) {
                            isVisibleInFow = true;
                            break;
                        }
                    }
                }
            }

            // Always update FOW vision for player & allied units, even if offscreen
            const contributesFowVision = curFac === visionFaction || (gameCtx.allyVisionEnabled && curFac === 3);
            if (gameCtx.fowEnabled && contributesFowVision) {
                if (shouldUpdateFow) {
                    let visionRadius = getVisionRadius(i);
                    const nightPenalty = 1 - (gameCtx.darkness / 0.6) * 0.4;
                    visionRadius *= nightPenalty;
                    gameCtx.fowVisionGraphics.circle(g.x, g.y, visionRadius).fill({ color: 0xffffff, alpha: 1 });
                    stampExplored(g.x, g.y, visionRadius);
                }

                // Tick Flare Gun cooldown for cavalry / paladin / spirit wolf
                if ((curType === 8 || curType === 21 || curType === 35) && FlareCooldowns[i] > 0) {
                    FlareCooldowns[i] = Math.max(0, FlareCooldowns[i] - gameCtx.dt);
                }
            }

            // ── Ghost Memory Update: track last-seen position of enemy BUILDINGS ──────
            const isBuilding = (curFac !== 0) && (
                curType === 4 || curType === 5 || curType === 7 || curType === 9 ||
                curType === 10 || curType === 11 || curType === 22 || curType === 23 ||
                curType === 29 || curType === 30 || curType === 31 || curType === 32 ||
                curType === 45 || curType === 46 || curType === 51 || curType === 52 ||
                curType === 68 || curType === 69 || curType === 70 || curType === 71 ||
                curType === 72 || curType === 73 || curType === 74 || curType === 75 ||
                curType === 76 || curType === 77 || curType === 78 || curType === 79 ||
                curType === 80 || curType === 81 || curType === 148 || curType === 168 ||
                curType === 240 || curType === 241 || (curType >= 200 && curType <= 239) ||
                (curType >= 260 && curType <= 263)
            );
            if (gameCtx.fowEnabled && isBuilding) {
                if (isVisibleInFow) {
                    // Update ghost memory with current position
                    GhostMemory.hasBeenSeen[i] = 1;
                    GhostMemory.lastSeenX[i] = x;
                    GhostMemory.lastSeenY[i] = y;
                    GhostMemory.lastSeenUnitType[i] = curType;
                    GhostMemory.lastSeenFaction[i] = curFac;
                } else if (GhostMemory.hasBeenSeen[i] === 1) {
                    // Draw ghost outline in grey-fog memory layer
                    const gx = GhostMemory.lastSeenX[i];
                    const gy = GhostMemory.lastSeenY[i];
                    const ghostSize = (curType === 5 || curType === 10 || curType === 75 || curType === 76 || curType === 77 || curType === 78 || curType === 79 || curType === 80 || curType === 81) ? 26
                        : (curType === 4 || curType === 22 || curType === 23 || curType === 45) ? 16
                        : (curType === 11) ? 10
                        : 18;
                    gameCtx.ghostMemoryGraphics.rect(gx - ghostSize, gy - ghostSize, ghostSize * 2, ghostSize * 2)
                        .stroke({ width: 1.5, color: 0x8899aa, alpha: 0.35 });
                }
            }

            // Frustum Culling & FOW Hiding
            if (!isVisibleInFow || g.x < viewLeft - padding || g.x > viewRight + padding || g.y < viewTop - padding || g.y > viewBottom + padding) {
                g.visible = false;
            } else {
                g.visible = true;
            }

            
            // Draw on minimap if visible in FOW
            if (gameCtx.minimapNeedsUpdate && isVisibleInFow) {
                let color = curFac === 0 ? playerColor : 0xf87171;
                let markerSize = 4;
                if (curFac === 2) {
                    if (isMountainTitan || isDragonBroodmother || isSeaLeviathan) {
                        color = 0xfacc15; // Yellow/Gold World Boss Skull
                        markerSize = 6;
                    } else if (isDragonWhelp || isFleshhulkMarauder || isSeaGiant) {
                        color = 0xef4444; // Red Hard Camp
                    } else if (isOgreMage || isRockGolem || isFrostWolf) {
                        color = 0xf59e0b; // Orange Medium Camp
                    } else {
                        color = 0x22c55e; // Green Easy Camp
                    }
                } else if (curFac === 3) {
                    color = isFountainOfHealth ? 0x22c55e : (isFountainOfMana ? 0x38bdf8 : 0xfbbf24);
                    markerSize = 5;
                }
                gameCtx.minimapGraphics.rect(x - markerSize/2, y - markerSize/2, markerSize, markerSize).fill({ color });
            }
        } else {
            if (entityGraphics[i]) {
                entityGraphics[i].visible = false;
            }
        }
    }

    // Draw In-World Ground Item Drops
    if (GroundItems.length > 0) {
        for (const gItem of GroundItems) {
            if (gItem.x >= viewLeft - 30 && gItem.x <= viewRight + 30 && gItem.y >= viewTop - 30 && gItem.y <= viewBottom + 30) {
                const py = gItem.y + gItem.bounceOffset;
                gameCtx.particleGraphics.ellipse(gItem.x, gItem.y + 6, 8, 4).fill({ color: 0x000000, alpha: 0.35 });
                gameCtx.particleGraphics.circle(gItem.x, py, 6).fill({ color: 0xfbbf24, alpha: 0.9 }).stroke({ color: 0xffffff, width: 1.5 });
                gameCtx.particleGraphics.circle(gItem.x, py, 2.5).fill({ color: 0xffffff, alpha: 1.0 });
            }
        }
    }

    // Draw Active World Boss Telegraph Circles & Persistent Hazard Zones
    const bossDense = ActiveEntities.dense;
    const bossCount = ActiveEntities.count;
    for (let idx = 0; idx < bossCount; idx++) {
        const b = bossDense[idx];
        if (WorldBossState.isWorldBoss[b] === 1 && WorldBossState.telegraphTimer[b] > 0) {
            const tx = WorldBossState.telegraphX[b];
            const ty = WorldBossState.telegraphY[b];
            const trad = WorldBossState.telegraphRadius[b];
            const tType = WorldBossState.telegraphType[b];
            const tPct = 1 - (WorldBossState.telegraphTimer[b] / 2.0);
            const tColor = tType === 1 ? 0xef4444 : (tType === 2 ? 0x06b6d4 : 0xa855f7);

            // Telegraph Warning Decal
            gameCtx.particleGraphics.circle(tx, ty, trad).stroke({ color: tColor, width: 2, alpha: 0.8 });
            gameCtx.particleGraphics.circle(tx, ty, trad * tPct).fill({ color: tColor, alpha: 0.35 });
        }
    }

    if (ActiveHazardAuras.length > 0) {
        for (const aura of ActiveHazardAuras) {
            if (aura.x >= viewLeft - aura.radius && aura.x <= viewRight + aura.radius && aura.y >= viewTop - aura.radius && aura.y <= viewBottom + aura.radius) {
                const aCol = aura.type === 'magma' ? 0xef4444 : (aura.type === 'whirlpool' ? 0x06b6d4 : 0xa855f7);
                const pulse = (Math.sin(Date.now() * 0.006 + aura.x) + 1) * 0.5;
                gameCtx.particleGraphics.circle(aura.x, aura.y, aura.radius + pulse * 4).fill({ color: aCol, alpha: 0.35 });
                gameCtx.particleGraphics.circle(aura.x, aura.y, aura.radius).stroke({ color: 0xffffff, width: 1.5, alpha: 0.6 });
            }
        }
    }
    
    // Draw Hero VFX & Spells
    if (gameCtx.effectManager) {
        gameCtx.effectManager.render(gameCtx.particleGraphics, viewLeft, viewTop, viewRight, viewBottom);
    }
    
    // Draw Minimap Pings
    if (gameCtx.minimapNeedsUpdate && gameCtx.minimapPings && gameCtx.minimapPings.length > 0) {
        for (const ping of gameCtx.minimapPings) {
            const ratio = 1 - (ping.life / ping.maxLife);
            const pingRadius = 6 + ratio * 24;
            const pingAlpha = Math.max(0, ping.life / ping.maxLife);
            gameCtx.minimapGraphics.circle(ping.x, ping.y, pingRadius).stroke({ color: 0xff2222, width: 2, alpha: pingAlpha });
        }
    }

    // 🟢 Observer Ward minimap dots (green eye) 
    if (gameCtx.minimapNeedsUpdate && ActiveObserverWards.wards.length > 0) {
        for (const ward of ActiveObserverWards.wards) {
            if (ward.faction !== 0) continue;
            const lifeRatio = ward.duration / ward.maxDuration;
            const wardAlpha = 0.5 + lifeRatio * 0.5;
            gameCtx.minimapGraphics.circle(ward.x, ward.y, 7).fill({ color: 0x22c55e, alpha: wardAlpha });
            gameCtx.minimapGraphics.circle(ward.x, ward.y, 7).stroke({ width: 1.5, color: 0xffffff, alpha: wardAlpha * 0.8 });
        }
    }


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

    // Selection Box
    selectionGraphics.clear();
    if (gameCtx.selectionBox.active) {
        const box = gameCtx.selectionBox;
        if (isIdentityRig(camRig)) {
            selectionGraphics.rect(box.startX, box.startY, box.endX - box.startX, box.endY - box.startY);
        } else {
            // The drag is a screen rectangle; draw its ground footprint (a parallelogram).
            const vw = window.innerWidth, vh = window.innerHeight;
            const a = worldToScreen(gameCtx.camera, camRig, box.startX, box.startY, vw, vh);
            const b = worldToScreen(gameCtx.camera, camRig, box.endX, box.endY, vw, vh);
            const c1 = screenToWorld(gameCtx.camera, camRig, b.x, a.y, vw, vh);
            const c2 = screenToWorld(gameCtx.camera, camRig, a.x, b.y, vw, vh);
            selectionGraphics.poly([box.startX, box.startY, c1.x, c1.y, box.endX, box.endY, c2.x, c2.y], true);
        }
        selectionGraphics.fill({ color: 0x00ff00, alpha: 0.2 });
        selectionGraphics.stroke({ width: 1, color: 0x00ff00 });
    }

    // Wall Drag-to-Build Preview
    const wStart = (gameCtx as any).wallDragStart;
    const wCur = (gameCtx as any).wallDragCurrent;
    if (wStart && wCur) {
        const startCol = Math.floor(wStart.x / 20);
        const startRow = Math.floor(wStart.y / 20);
        const endCol = Math.floor(wCur.x / 20);
        const endRow = Math.floor(wCur.y / 20);

        const dx = Math.abs(endCol - startCol);
        const dy = Math.abs(endRow - startRow);
        const sx = startCol < endCol ? 1 : -1;
        const sy = startRow < endRow ? 1 : -1;
        let err = dx - dy;

        let curCol = startCol;
        let curRow = startRow;
        while (true) {
            selectionGraphics.rect(curCol * 20, curRow * 20, 20, 20).fill({ color: 0x38bdf8, alpha: 0.4 }).stroke({ width: 1.5, color: 0x60a5fa });
            if (curCol === endCol && curRow === endRow) break;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; curCol += sx; }
            if (e2 < dx) { err += dx; curRow += sy; }
        }
    }

    // Grappling Tether Ropes & Sonar Radar Pings
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) !== 0 && Combat.hp[i] > 0) {
            const gTarg = NavalCombatState.grappleTarget[i];
            if (gTarg !== -1 && gTarg > i && (Masks[gTarg] & ComponentMask.Transform) !== 0 && Combat.hp[gTarg] > 0) {
                selectionGraphics.moveTo(Transform.x[i], Transform.y[i]);
                selectionGraphics.lineTo(Transform.x[gTarg], Transform.y[gTarg]);
                selectionGraphics.stroke({ width: 3, color: 0x78350f }); // Heavy hemp boarding rope
            }
            if (NavalCombatState.sonarActive[i] === 1) {
                const sonarPct = ((Date.now() * 0.002) % 1);
                selectionGraphics.circle(Transform.x[i], Transform.y[i], 350 * sonarPct).stroke({ width: 2, color: 0x38bdf8, alpha: 1 - sonarPct });
            }
            if (UnitType[i] === 106) { // Capturable Outpost Zone & Progress Ring
                const ox = Transform.x[i];
                const oy = Transform.y[i];
                const ctrl = OutpostState.controllingFaction[i];
                const zoneColor = ctrl === 0 ? 0x3b82f6 : (ctrl === 1 ? 0xef4444 : 0xfbbf24);

                // 90px capture radius boundary
                selectionGraphics.circle(ox, oy, 90).stroke({ width: 1.5, color: zoneColor, alpha: 0.35 });

                // Active capture progress ring
                const prog = OutpostState.captureProgress[i];
                if (prog > 0) {
                    const capFac = OutpostState.capturingFaction[i];
                    const ringColor = capFac === 0 ? 0x38bdf8 : 0xef4444;
                    const pct = prog / 8.0;
                    const startAngle = -Math.PI / 2;
                    const endAngle = startAngle + pct * Math.PI * 2;
                    selectionGraphics.arc(ox, oy, 42, startAngle, endAngle).stroke({ width: 4, color: ringColor, alpha: 0.9 });
                }
            }
            if (UnitType[i] === 108 && Selected[i] === 1 && TradeCaravanState.hasRoute[i] === 1) { // Trade Route Line
                selectionGraphics.moveTo(TradeCaravanState.homeX[i], TradeCaravanState.homeY[i]);
                selectionGraphics.lineTo(TradeCaravanState.targetX[i], TradeCaravanState.targetY[i]);
                selectionGraphics.stroke({ width: 2, color: 0xfbbf24, alpha: 0.75 });
            }

            // Hero Socketed Elemental Aura Halos
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Combat.hp[i] > 0) {
                const wRune = HeroRunes.weaponRune[i];
                const aRune = HeroRunes.armorRune[i];
                if (wRune > 0 || aRune > 0) {
                    const runeColors = [0xffffff, 0xef4444, 0x38bdf8, 0xfacc15, 0xa855f7, 0x22c55e];
                    const hx = Transform.x[i];
                    const hy = Transform.y[i];
                    const auraColor = runeColors[wRune || aRune] || 0xffffff;
                    const pulse = 18 + Math.sin(Date.now() * 0.005) * 3;
                    selectionGraphics.circle(hx, hy, pulse).stroke({ width: 2, color: auraColor, alpha: 0.65 });
                    if (cosmeticRandom() < 0.05) {
                        gameCtx.spawnParticle(hx, hy, auraColor, 2, 0.4, (cosmeticRandom() - 0.5) * 20, -15);
                    }
                }
            }

            // Ascended Hero Double Crest Aura
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Combat.hp[i] > 0 && HeroProgression.ascendancyPath[i] > 0) {
                const asc = HeroProgression.ascendancyPath[i];
                const hx = Transform.x[i];
                const hy = Transform.y[i];
                const ascColor = asc === 1 ? 0xfbbf24 : 0xa855f7;
                const rot = Date.now() * 0.003;
                selectionGraphics.circle(hx, hy, 22).stroke({ width: 2, color: ascColor, alpha: 0.75 });
                selectionGraphics.circle(hx, hy, 26).stroke({ width: 1.5, color: ascColor, alpha: 0.45 });
                // Small rotating orbital crest blips
                const ox1 = hx + Math.cos(rot) * 24;
                const oy1 = hy + Math.sin(rot) * 24;
                const ox2 = hx - Math.cos(rot) * 24;
                const oy2 = hy - Math.sin(rot) * 24;
                selectionGraphics.circle(ox1, oy1, 3).fill({ color: ascColor, alpha: 0.9 });
                selectionGraphics.circle(ox2, oy2, 3).fill({ color: ascColor, alpha: 0.9 });
                if (cosmeticRandom() < 0.06) {
                    gameCtx.spawnParticle(hx, hy, ascColor, 2, 0.5, (cosmeticRandom() - 0.5) * 15, -25);
                }
            }

            // Mounted Hero Golden Ring & Shield VFX
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Combat.hp[i] > 0 && PetCompanionState.isMounted[i] === 1) {
                const hx = Transform.x[i];
                const hy = Transform.y[i];
                selectionGraphics.circle(hx, hy, 28).stroke({ width: 3, color: 0xfbbf24, alpha: 0.85 });
                if (cosmeticRandom() < 0.08) {
                    gameCtx.spawnParticle(hx, hy, 0xfbbf24, 2.5, 0.35, (cosmeticRandom() - 0.5) * 30, -20);
                }
            }

            // Pet Companion Tether Line (when selected)
            if (PetCompanionState.bondedHeroId[i] !== -1 && Selected[i] === 1) {
                const heroId = PetCompanionState.bondedHeroId[i];
                if (Masks[heroId] !== 0 && Combat.hp[heroId] > 0) {
                    selectionGraphics.moveTo(Transform.x[i], Transform.y[i]);
                    selectionGraphics.lineTo(Transform.x[heroId], Transform.y[heroId]);
                    selectionGraphics.stroke({ width: 1.5, color: 0x22c55e, alpha: 0.6 });
                }
            }

            // Sentry Ward (115) True Sight Radius & Duration Ring
            if (UnitType[i] === 115) {
                const wx = Transform.x[i];
                const wy = Transform.y[i];
                selectionGraphics.circle(wx, wy, 250).stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.35 });
                const remainingPct = Math.max(0, StealthState.wardTimer[i] / 120.0);
                const startAngle = -Math.PI / 2;
                const endAngle = startAngle + remainingPct * Math.PI * 2;
                selectionGraphics.arc(wx, wy, 14, startAngle, endAngle).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.85 });
            }

            // Ancient Obelisk (116) Sacred Circle, Channeling & Charge Ring
            if (UnitType[i] === 116) {
                const ox = Transform.x[i];
                const oy = Transform.y[i];
                const ctrl = ObeliskState.controllingFaction[i];
                const oType = ObeliskState.obeliskType[i];
                const oColors = [0xffffff, 0xf59e0b, 0x818cf8, 0x06b6d4, 0x10b981];
                const ringColor = ctrl === 0 ? 0x22c55e : (ctrl === 1 ? 0xef4444 : 0xffffff);

                // 120px Sacred Circle Ground Glyph
                selectionGraphics.circle(ox, oy, 120).stroke({ width: 2, color: ringColor, alpha: 0.45 });
                selectionGraphics.circle(ox, oy, 110).stroke({ width: 1, color: oColors[oType], alpha: 0.25 });

                // Channeling Progress Arc (0 to 10s)
                if (ObeliskState.channelProgress[i] > 0) {
                    const cPct = Math.min(1.0, ObeliskState.channelProgress[i] / 10.0);
                    const chanColor = ObeliskState.channelingFaction[i] === 0 ? 0x22c55e : 0xef4444;
                    selectionGraphics.arc(ox, oy, 125, -Math.PI / 2, -Math.PI / 2 + cPct * Math.PI * 2).stroke({ width: 4, color: chanColor, alpha: 0.9 });
                }

                // Charge Progress Circle Bar (0 to 90s)
                const chargePct = Math.min(1.0, ObeliskState.chargeTimer[i] / 90.0);
                selectionGraphics.arc(ox, oy, 24, -Math.PI / 2, -Math.PI / 2 + chargePct * Math.PI * 2).stroke({ width: 3, color: oColors[oType], alpha: 0.85 });

                // Pulsating Divine Crown if Ready
                if (ObeliskState.isReady[i] === 1) {
                    const pulse = 32 + Math.sin(Date.now() * 0.006) * 4;
                    selectionGraphics.circle(ox, oy, pulse).stroke({ width: 2.5, color: oColors[oType], alpha: 0.9 });
                    if (cosmeticRandom() < 0.08) {
                        gameCtx.spawnParticle(ox, oy, oColors[oType], 3, 0.6, (cosmeticRandom() - 0.5) * 30, -35);
                    }
                }

                // Active Miracle Ground Reticle
                if (ObeliskState.activeMiracleTimer[i] > 0) {
                    const tx = ObeliskState.miracleTargetX[i];
                    const ty = ObeliskState.miracleTargetY[i];
                    selectionGraphics.circle(tx, ty, 220).stroke({ width: 2.5, color: oColors[oType], alpha: 0.75 });
                    selectionGraphics.circle(tx, ty, 100).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });
                }
            }

            // Faction Relic Vault (117) 3-Pedestal Mystical Aura & Floating Relics
            if (UnitType[i] === 117 && Combat.hp[i] > 0) {
                const vx = Transform.x[i];
                const vy = Transform.y[i];
                const r1 = RelicVaultState.pedestal1[i];
                const r2 = RelicVaultState.pedestal2[i];
                const r3 = RelicVaultState.pedestal3[i];
                const rColors = [0x475569, 0xef4444, 0xf97316, 0x06b6d4, 0xf59e0b];

                // Sanctuary ground ring
                selectionGraphics.circle(vx, vy, 42).stroke({ width: 2, color: 0xfef08a, alpha: 0.5 });

                // 3 Floating Pedestals above the Vault (-22px, 0px, +22px offset)
                const pOffsets = [{ x: -22, y: -26 }, { x: 0, y: -36 }, { x: 22, y: -26 }];
                const pRelics = [r1, r2, r3];

                for (let p = 0; p < 3; p++) {
                    const r = pRelics[p];
                    const px = vx + pOffsets[p].x;
                    const py = vy + pOffsets[p].y + Math.sin(Date.now() * 0.004 + p * 1.5) * 3;
                    const col = rColors[r];

                    selectionGraphics.circle(px, py, 6).fill({ color: col, alpha: r > 0 ? 0.9 : 0.4 });
                    selectionGraphics.circle(px, py, 8).stroke({ width: 1.5, color: col, alpha: r > 0 ? 1.0 : 0.5 });

                    if (r > 0 && cosmeticRandom() < 0.05) {
                        gameCtx.spawnParticle(px, py, col, 2, 0.4, (cosmeticRandom() - 0.5) * 15, -15);
                    }
                }
            }

            // Cave Entrance & Tunnel Shaft Portal Vortex (118, 119)
            if ((UnitType[i] === 118 || UnitType[i] === 119) && Combat.hp[i] > 0) {
                const px = Transform.x[i];
                const py = Transform.y[i];
                const isShaft = UnitType[i] === 119;
                const pColor = isShaft ? 0xd97706 : 0x8b5cf6;
                const angle = (Date.now() * 0.003) % (Math.PI * 2);

                selectionGraphics.circle(px, py, isShaft ? 22 : 28).stroke({ width: 2, color: pColor, alpha: 0.8 });
                selectionGraphics.circle(px, py, isShaft ? 14 : 18).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });

                if (cosmeticRandom() < 0.08) {
                    const rDist = cosmeticRandom() * 20;
                    gameCtx.spawnParticle(px + Math.cos(angle) * rDist, py + Math.sin(angle) * rDist, pColor, 2, 0.4, -Math.sin(angle) * 20, Math.cos(angle) * 20);
                }
            }

            // Glow-Crystal Mineral Node Shimmer (120)
            if (UnitType[i] === 120 && Combat.hp[i] > 0) {
                const gx = Transform.x[i];
                const gy = Transform.y[i];
                selectionGraphics.circle(gx, gy, 18).stroke({ width: 1.5, color: 0x22d3ee, alpha: 0.6 });
                if (cosmeticRandom() < 0.05) {
                    gameCtx.spawnParticle(gx + (cosmeticRandom() - 0.5) * 25, gy + (cosmeticRandom() - 0.5) * 25, 0x22d3ee, 2, 0.5, 0, -10);
                }
            }

            // Magma Wurm Infernal Circle (123)
            if (UnitType[i] === 123 && Combat.hp[i] > 0) {
                const mx = Transform.x[i];
                const my = Transform.y[i];
                selectionGraphics.circle(mx, my, 40).stroke({ width: 2.5, color: 0xef4444, alpha: 0.7 });
                if (cosmeticRandom() < 0.1) {
                    gameCtx.spawnParticle(mx + (cosmeticRandom() - 0.5) * 40, my + (cosmeticRandom() - 0.5) * 40, 0xf97316, 3, 0.5, 0, -20);
                }
            }

            // Divine Avatar Mythic Auras & 90s Manifestation Arc (124..127)
            if (UnitType[i] >= 124 && UnitType[i] <= 127 && Combat.hp[i] > 0) {
                const ax = Transform.x[i];
                const ay = Transform.y[i];
                const aType = UnitType[i];
                const aCol = aType === 125 ? 0xdc2626 : (aType === 126 ? 0x38bdf8 : (aType === 127 ? 0xc084fc : 0xfef08a));
                const dur = AvatarState.durationRemaining[i];
                const durPct = Math.max(0, dur / 90.0);

                // Celestial Ground Halo Ring
                selectionGraphics.circle(ax, ay, 36).stroke({ width: 2.5, color: aCol, alpha: 0.85 });
                selectionGraphics.circle(ax, ay, 24).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });

                // Manifestation Duration Arc above unit head
                const barW = 40;
                const barH = 4;
                selectionGraphics.rect(ax - barW / 2, ay - 42, barW, barH).fill({ color: 0x000000, alpha: 0.6 });
                selectionGraphics.rect(ax - barW / 2, ay - 42, barW * durPct, barH).fill({ color: aCol, alpha: 0.9 });

                if (cosmeticRandom() < 0.1) {
                    gameCtx.spawnParticle(ax + (cosmeticRandom() - 0.5) * 30, ay + (cosmeticRandom() - 0.5) * 30, aCol, 2, 0.4, (cosmeticRandom() - 0.5) * 15, -25);
                }
            }

            // Siege Tower Lowered Assault Ramp (128)
            if (UnitType[i] === 128 && SiegeTowerState.isDocked[i] === 1 && Combat.hp[i] > 0) {
                const sx = Transform.x[i];
                const sy = Transform.y[i];
                const wId = SiegeTowerState.dockedWallId[i];
                if (wId !== -1 && Masks[wId] !== 0) {
                    const wx = Transform.x[wId];
                    const wy = Transform.y[wId];
                    selectionGraphics.moveTo(sx, sy);
                    selectionGraphics.lineTo(wx, wy);
                    selectionGraphics.stroke({ width: 6, color: 0x78716c, alpha: 0.9 });
                    selectionGraphics.moveTo(sx, sy);
                    selectionGraphics.lineTo(wx, wy);
                    selectionGraphics.stroke({ width: 2, color: 0xfbbf24, alpha: 0.8 });
                }
            }

            // Trade Caravan Glowing Route Lines & Connection Overlays (UnitType 108)
            if (UnitType[i] === 108 && TradeCaravanState.hasRoute[i] === 1 && Combat.hp[i] > 0) {
                const hx = TradeCaravanState.homeX[i];
                const hy = TradeCaravanState.homeY[i];
                const tx = TradeCaravanState.targetX[i];
                const ty = TradeCaravanState.targetY[i];
                const tier = TradeCaravanState.caravanTier[i] || 1;
                const rCol = tier === 3 ? 0x7c3aed : (tier === 2 ? 0x38bdf8 : 0xf59e0b);

                selectionGraphics.moveTo(hx, hy);
                selectionGraphics.lineTo(tx, ty);
                selectionGraphics.stroke({ width: 2.5, color: rCol, alpha: 0.35 });

                const cx = Transform.x[i];
                const cy = Transform.y[i];
                selectionGraphics.circle(cx, cy, 14).stroke({ width: 1.5, color: rCol, alpha: 0.65 });
            }

            // Plundered Cargo Chest Shimmer & Loot Glow (UnitType 161)
            if (UnitType[i] === 161) {
                const px = Transform.x[i];
                const py = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.005) * 3;
                selectionGraphics.rect(px - 10, py - 8, 20, 16).fill({ color: 0x78350f, alpha: 0.95 });
                selectionGraphics.rect(px - 10, py - 8, 20, 16).stroke({ width: 2, color: 0xfbbf24, alpha: 0.9 });
                selectionGraphics.circle(px, py, 14 + pulse).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.6 });
            }

            // Mythic Ascended Demigod Celestial Halo Aura
            if (HeroProgression.isMythicAscended[i] === 1 && Combat.hp[i] > 0) {
                const hx = Transform.x[i];
                const hy = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.006) * 4;
                selectionGraphics.circle(hx, hy, 22 + pulse).stroke({ width: 2.5, color: 0xffd700, alpha: 0.85 });
                selectionGraphics.circle(hx, hy, 28 + pulse * 1.5).stroke({ width: 1.2, color: 0xfef08a, alpha: 0.6 });
                const angle = Date.now() * 0.003;
                for (let s = 0; s < 4; s++) {
                    const sa = angle + (s * Math.PI) / 2;
                    const spx = hx + Math.cos(sa) * (25 + pulse);
                    const spy = hy + Math.sin(sa) * (25 + pulse);
                    selectionGraphics.circle(spx, spy, 2.5).fill({ color: 0xffffff, alpha: 0.9 });
                }
            }

            // Celestial Ascension Shrine Decals (UnitType 162)
            if (UnitType[i] === 162) {
                const sx = Transform.x[i];
                const sy = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.004) * 3;
                selectionGraphics.circle(sx, sy, 32 + pulse).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.85 });
                selectionGraphics.circle(sx, sy, 20).fill({ color: 0x0284c7, alpha: 0.4 });
                selectionGraphics.circle(sx, sy, 8).fill({ color: 0x38bdf8, alpha: 0.9 });
            }

            // D.3.A.T.H. Heavy Gatling Turret (UnitType 164)
            if (UnitType[i] === 164) {
                const tx = Transform.x[i];
                const ty = Transform.y[i];
                selectionGraphics.circle(tx, ty, 16).fill({ color: 0x78350f, alpha: 0.9 });
                selectionGraphics.circle(tx, ty, 16).stroke({ width: 2, color: 0xd97706, alpha: 0.9 });
                selectionGraphics.circle(tx, ty, 6).fill({ color: 0xf59e0b, alpha: 1.0 });
            }

            // Megaton Scrap Golem (UnitType 165)
            if (UnitType[i] === 165) {
                const gx = Transform.x[i];
                const gy = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.005) * 2;
                selectionGraphics.rect(gx - 20, gy - 20, 40, 40).fill({ color: 0x451a03, alpha: 0.9 });
                selectionGraphics.rect(gx - 20, gy - 20, 40, 40).stroke({ width: 2.5, color: 0xb45309, alpha: 0.9 });
                selectionGraphics.circle(gx - 10, gy + 15, 5 + pulse).fill({ color: 0xf97316, alpha: 0.8 });
                selectionGraphics.circle(gx + 10, gy + 15, 5 + pulse).fill({ color: 0xf97316, alpha: 0.8 });
            }

            // Bio-Leviathan Bio-Dreadnought (UnitType 166)
            if (UnitType[i] === 166) {
                const lx = Transform.x[i];
                const ly = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.004) * 4;
                selectionGraphics.ellipse(lx, ly, 30 + pulse, 18).fill({ color: 0x14532d, alpha: 0.9 });
                selectionGraphics.ellipse(lx, ly, 30 + pulse, 18).stroke({ width: 2, color: 0x4ade80, alpha: 0.9 });
                selectionGraphics.circle(lx + 15, ly, 5).fill({ color: 0x86efac, alpha: 1.0 });
            }

            // Ley Line Power Shrine (UnitType 167)
            if (UnitType[i] === 167) {
                const kx = Transform.x[i];
                const ky = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.005) * 3;
                selectionGraphics.circle(kx, ky, 24 + pulse).stroke({ width: 2, color: 0xa855f7, alpha: 0.85 });
                selectionGraphics.circle(kx, ky, 12).fill({ color: 0x9333ea, alpha: 0.7 });
            }

            // Dynastic Landmark Buildings (UnitType 170-193)
            if (UnitType[i] >= 170 && UnitType[i] <= 193) {
                const lx = Transform.x[i];
                const ly = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.003) * 2;
                selectionGraphics.circle(lx, ly, 34 + pulse).stroke({ width: 2.5, color: 0xfbbf24, alpha: 0.85 });
                selectionGraphics.rect(lx - 24, ly - 24, 48, 48).stroke({ width: 1.5, color: 0xfef08a, alpha: 0.6 });
            }

            // Monumental Wonder of the World (UnitType 194)
            if (UnitType[i] === 194) {
                const wx = Transform.x[i];
                const wy = Transform.y[i];
                const pulse = Math.sin(Date.now() * 0.004) * 4;
                selectionGraphics.circle(wx, wy, 48 + pulse).stroke({ width: 3.5, color: 0xf59e0b, alpha: 0.9 });
                selectionGraphics.circle(wx, wy, 60).fill({ color: 0xfef08a, alpha: 0.15 });
            }

            // Custom Arcade Tower Defense Elemental Spires (UnitType 200-210)
            if (UnitType[i] >= 200 && UnitType[i] <= 210) {
                const tx = Transform.x[i];
                const ty = Transform.y[i];
                const ut = UnitType[i];
                const pulse = Math.sin(Date.now() * 0.005 + i) * 2;

                selectionGraphics.circle(tx, ty, 22).fill({ color: 0x1e293b });
                selectionGraphics.circle(tx, ty, 22).stroke({ width: 2, color: Render.color[i] || 0x38bdf8, alpha: 0.9 });

                const coreColor = Render.color[i] || 0x38bdf8;
                selectionGraphics.circle(tx, ty, 9 + pulse).fill({ color: coreColor, alpha: 0.9 });
                selectionGraphics.circle(tx, ty, 14 + pulse * 1.5).stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });

                if (ut === 210) {
                    const rot = Date.now() * 0.003;
                    for (let arm = 0; arm < 3; arm++) {
                        const a = rot + arm * (Math.PI * 2 / 3);
                        const ax = tx + Math.cos(a) * 26;
                        const ay = ty + Math.sin(a) * 26;
                        selectionGraphics.circle(ax, ay, 4).fill({ color: 0xec4899, alpha: 0.8 });
                    }
                }
            }

            // Command & Conquer-Style Superweapons (UnitType 222-225) & Refinery (220)
            if (UnitType[i] >= 220 && UnitType[i] <= 225) {
                const sx = Transform.x[i];
                const sy = Transform.y[i];
                const ut = UnitType[i];
                const pulse = Math.sin(Date.now() * 0.004) * 3;

                // Outer Foundation
                selectionGraphics.circle(sx, sy, 38).fill({ color: 0x0f172a });
                selectionGraphics.circle(sx, sy, 38).stroke({ width: 2.5, color: Render.color[i] || 0xef4444, alpha: 0.9 });

                // Superweapon Core Dome
                const coreCol = ut === 222 ? 0x38bdf8 : (ut === 223 ? 0xf59e0b : (ut === 224 ? 0xa855f7 : 0xec4899));
                selectionGraphics.circle(sx, sy, 18 + pulse).fill({ color: coreCol, alpha: 0.85 });
                selectionGraphics.circle(sx, sy, 26 + pulse).stroke({ width: 1.5, color: 0xffffff, alpha: 0.6 });
            }

            // Iron Curtain Magnetic Invulnerability Dome
            if (SuperweaponState.ironCurtainTimer[i] > 0) {
                const ix = Transform.x[i];
                const iy = Transform.y[i];
                const rad = Render.radius[i] || 16;
                const wave = Math.sin(Date.now() * 0.01) * 3;
                selectionGraphics.circle(ix, iy, rad + 8 + wave).fill({ color: 0xf59e0b, alpha: 0.3 });
                selectionGraphics.circle(ix, iy, rad + 8 + wave).stroke({ width: 2.5, color: 0xfef08a, alpha: 0.9 });
            }

            // Command & Conquer-Style Power Grid Energy Generators (UnitType 260-263)
            if (UnitType[i] >= 260 && UnitType[i] <= 263) {
                const gx = Transform.x[i];
                const gy = Transform.y[i];
                const ut = UnitType[i];
                const fac = Faction[i];
                const isDisabled = GeneratorState.disabledTimer[i] > 0;
                const baseCol = fac === 0 ? 0x0284c7 : (fac === 1 ? 0xb91c1c : 0xd97706);

                if (ut === 260) { // T1 Steam Turbine (+35 MW)
                    selectionGraphics.circle(gx, gy, 22).fill({ color: 0x334155 }).stroke({ width: 2.5, color: baseCol });
                    selectionGraphics.circle(gx, gy, 15).fill({ color: 0x1e293b }).stroke({ width: 1.5, color: 0x64748b });
                    const spin = isDisabled ? 0 : Date.now() * 0.005;
                    for (let b = 0; b < 6; b++) {
                        const ang = spin + (b * Math.PI / 3);
                        selectionGraphics.moveTo(gx, gy);
                        selectionGraphics.lineTo(gx + Math.cos(ang) * 14, gy + Math.sin(ang) * 14);
                        selectionGraphics.stroke({ width: 2.2, color: 0x94a3b8 });
                    }
                    selectionGraphics.circle(gx, gy, 4).fill({ color: 0xd97706 });
                    if (!isDisabled) {
                        const puffPhase = (Date.now() * 0.003 + i) % 1;
                        selectionGraphics.circle(gx + 12, gy - 12, 3 + puffPhase * 5).fill({ color: 0xf8fafc, alpha: (1 - puffPhase) * 0.4 });
                    }
                } else if (ut === 261) { // T2 Arcane Dynamo (+85 MW)
                    selectionGraphics.circle(gx, gy, 26).fill({ color: 0x1e1b4b }).stroke({ width: 2.5, color: 0x6366f1 });
                    for (let p = 0; p < 4; p++) {
                        const pAng = (p * Math.PI / 2) + Math.PI / 4;
                        const px = gx + Math.cos(pAng) * 20;
                        const py = gy + Math.sin(pAng) * 20;
                        selectionGraphics.circle(px, py, 4).fill({ color: 0x4338ca }).stroke({ width: 1.5, color: 0x818cf8 });
                    }
                    const dPulse = isDisabled ? 0 : Math.sin(Date.now() * 0.008) * 3;
                    selectionGraphics.circle(gx, gy, 12 + dPulse).fill({ color: isDisabled ? 0x374151 : 0x818cf8, alpha: 0.85 });
                    selectionGraphics.circle(gx, gy, 18 + dPulse).stroke({ width: 1.5, color: isDisabled ? 0x4b5563 : 0xc7d2fe, alpha: 0.6 });
                    if (!isDisabled && cosmeticRandom() < 0.3) {
                        const rAng = cosmeticRandom() * Math.PI * 2;
                        selectionGraphics.moveTo(gx, gy);
                        selectionGraphics.lineTo(gx + Math.cos(rAng) * 24, gy + Math.sin(rAng) * 24);
                        selectionGraphics.stroke({ width: 1.5, color: 0xa5b4fc, alpha: 0.8 });
                    }
                } else if (ut === 262) { // T3 Aetherium Fusion Core (+220 MW)
                    selectionGraphics.circle(gx, gy, 32).fill({ color: 0x0f172a }).stroke({ width: 3, color: 0x06b6d4 });
                    const r1 = isDisabled ? 0 : Date.now() * 0.003;
                    const r2 = isDisabled ? 0 : -Date.now() * 0.004;
                    selectionGraphics.circle(gx, gy, 26).stroke({ width: 2, color: 0x0891b2, alpha: 0.7 });
                    for (let a = 0; a < 3; a++) {
                        const ang = r1 + (a * Math.PI * 2 / 3);
                        selectionGraphics.circle(gx + Math.cos(ang) * 26, gy + Math.sin(ang) * 26, 3).fill({ color: 0x22d3ee });
                    }
                    selectionGraphics.circle(gx, gy, 19).stroke({ width: 2, color: 0x06b6d4, alpha: 0.8 });
                    for (let a = 0; a < 3; a++) {
                        const ang = r2 + (a * Math.PI * 2 / 3);
                        selectionGraphics.circle(gx + Math.cos(ang) * 19, gy + Math.sin(ang) * 19, 3).fill({ color: 0x67e8f9 });
                    }
                    const starPulse = isDisabled ? 0 : Math.sin(Date.now() * 0.01) * 2.5;
                    const starCol = isDisabled ? 0x475569 : 0xecfeff;
                    selectionGraphics.circle(gx, gy, 10 + starPulse).fill({ color: starCol, alpha: 0.95 });
                    selectionGraphics.circle(gx, gy, 14 + starPulse).stroke({ width: 2, color: 0x22d3ee, alpha: 0.8 });
                } else if (ut === 263) { // Emergency Capacitor Battery Bank
                    selectionGraphics.rect(gx - 20, gy - 16, 40, 32).fill({ color: 0x18181b }).stroke({ width: 2, color: 0x10b981 });
                    const capRatio = Math.max(0, Math.min(1, (PowerGridState.batteryCharge[fac] || 0) / (PowerGridState.maxBatteryCapacity[fac] || 1)));
                    const cellColor = capRatio > 0.4 ? 0x10b981 : (capRatio > 0.15 ? 0xf59e0b : 0xef4444);
                    for (let c = 0; c < 4; c++) {
                        const cx = gx - 14 + c * 9;
                        selectionGraphics.rect(cx - 2, gy - 10, 6, 20).fill({ color: 0x27272a }).stroke({ width: 1, color: 0x52525b });
                        const fillH = 18 * capRatio;
                        if (fillH > 1) {
                            selectionGraphics.rect(cx - 1, gy + 9 - fillH, 4, fillH).fill({ color: cellColor });
                        }
                    }
                }

                if (isDisabled) {
                    const sparkX = gx + (cosmeticRandom() - 0.5) * 28;
                    const sparkY = gy + (cosmeticRandom() - 0.5) * 28;
                    selectionGraphics.circle(sparkX, sparkY, 2).fill({ color: 0xef4444, alpha: 0.9 });
                    selectionGraphics.moveTo(gx, gy);
                    selectionGraphics.lineTo(sparkX, sparkY);
                    selectionGraphics.stroke({ width: 1.5, color: 0xf43f5e, alpha: 0.85 });
                    selectionGraphics.circle(gx, gy - 30, 7).fill({ color: 0xef4444 }).stroke({ width: 1.5, color: 0xffffff });
                    selectionGraphics.moveTo(gx, gy - 33); selectionGraphics.lineTo(gx, gy - 29);
                    selectionGraphics.stroke({ width: 1.5, color: 0xffffff });
                    selectionGraphics.circle(gx, gy - 26, 1).fill({ color: 0xffffff });
                }
            }

            // Short-circuit / Sparking on Powered Structures during Blackout
            const isPowerDrainStructure = UnitType[i] === 152 || (UnitType[i] >= 200 && UnitType[i] <= 210) || (UnitType[i] >= 215 && UnitType[i] <= 225) || UnitType[i] === 240 || UnitType[i] === 241;
            if (isPowerDrainStructure && PowerGridState.status[Faction[i]] === 'Blackout') {
                const px = Transform.x[i];
                const py = Transform.y[i];
                if ((Date.now() + i * 73) % 400 < 120) {
                    const sx = px + (cosmeticRandom() - 0.5) * 36;
                    const sy = py + (cosmeticRandom() - 0.5) * 36;
                    selectionGraphics.moveTo(px, py);
                    selectionGraphics.lineTo(sx, sy);
                    selectionGraphics.stroke({ width: 1.8, color: 0x38bdf8, alpha: 0.9 });
                    selectionGraphics.circle(sx, sy, 3).fill({ color: 0xffffff });
                }
                selectionGraphics.circle(px, py - 32, 6).fill({ color: 0x000000, alpha: 0.85 }).stroke({ width: 1.2, color: 0xef4444 });
                selectionGraphics.moveTo(px - 3, py - 35); selectionGraphics.lineTo(px + 3, py - 29);
                selectionGraphics.moveTo(px + 3, py - 35); selectionGraphics.lineTo(px - 3, py - 29);
                selectionGraphics.stroke({ width: 1.5, color: 0xef4444 });
            }

            // Company of Heroes-Style 2-Man Crew Weapons & Abandoned Kits (UnitType 230-233)
            if (UnitType[i] >= 230 && UnitType[i] <= 233) {
                const wx = Transform.x[i];
                const wy = Transform.y[i];
                const ut = UnitType[i];

                if (ut === 233) { // Abandoned Weapon Kit
                    const pulse = Math.sin(Date.now() * 0.006 + i) * 2;
                    selectionGraphics.rect(wx - 8, wy - 6, 16, 12).fill({ color: 0x475569 });
                    selectionGraphics.rect(wx - 8, wy - 6, 16, 12).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.9 });
                    selectionGraphics.circle(wx, wy, 14 + pulse).stroke({ width: 1, color: 0xfbbf24, alpha: 0.7 });
                } else if (ut === 230) { // Heavy Mortar Team
                    selectionGraphics.circle(wx, wy, 14).fill({ color: 0x334155 });
                    selectionGraphics.rect(wx - 3, wy - 14, 6, 14).fill({ color: 0x64748b }); // Mortar barrel
                    selectionGraphics.circle(wx + 8, wy + 4, 5).fill({ color: 0x94a3b8 }); // Operator 1
                    selectionGraphics.circle(wx - 8, wy + 4, 5).fill({ color: 0x94a3b8 }); // Operator 2
                } else if (ut === 231) { // Gatling HMG Team
                    selectionGraphics.circle(wx, wy, 14).fill({ color: 0x451a03 });
                    selectionGraphics.rect(wx - 2, wy - 16, 4, 16).fill({ color: 0xd97706 }); // Rotary barrels
                    selectionGraphics.circle(wx + 7, wy + 6, 5).fill({ color: 0xb45309 });
                    selectionGraphics.circle(wx - 7, wy + 6, 5).fill({ color: 0xb45309 });
                } else if (ut === 232) { // Anti-Armor Cannon Team
                    selectionGraphics.circle(wx, wy, 16).fill({ color: 0x1e293b });
                    selectionGraphics.rect(wx - 2.5, wy - 22, 5, 22).fill({ color: 0x94a3b8 }); // Long cannon barrel
                    selectionGraphics.circle(wx - 10, wy - 2, 4).fill({ color: 0x475569 }); // Wheel left
                    selectionGraphics.circle(wx + 10, wy - 2, 4).fill({ color: 0x475569 }); // Wheel right
                }
            }

            // High-Altitude Dynamic Ground Shadow & Thruster Glow
            if (Flying[i] === 1 && Combat.hp[i] > 0) {
                const alt = AerialState.altitude[i] || 35;
                const sx = Transform.x[i] + alt * 0.4;
                const sy = Transform.y[i] + alt * 0.6;
                const sRad = UnitType[i] === 139 ? 28 : (UnitType[i] === 140 ? 18 : 12);
                selectionGraphics.ellipse(sx, sy, sRad * 1.2, sRad * 0.7).fill({ color: 0x000000, alpha: 0.35 });

                // Floating Sky Citadel (139) Thruster Glow
                if (UnitType[i] === 139) {
                    const cx = Transform.x[i]; const cy = Transform.y[i];
                    selectionGraphics.circle(cx - 18, cy + 24, 4).fill({ color: 0x38bdf8, alpha: 0.8 });
                    selectionGraphics.circle(cx + 18, cy + 24, 4).fill({ color: 0x38bdf8, alpha: 0.8 });
                }
            }

            // Human Watch Tower Conical Searchlights at Night
            if (!GlobalCelestialState.isDay && (UnitType[i] === 4 || UnitType[i] === 45) && Combat.hp[i] > 0) {
                const tx = Transform.x[i]; const ty = Transform.y[i];
                const angle = (Date.now() * 0.001 + i * 1.5) % (Math.PI * 2);
                const sLen = 140;
                const p1x = tx + Math.cos(angle - 0.25) * sLen;
                const p1y = ty + Math.sin(angle - 0.25) * sLen;
                const p2x = tx + Math.cos(angle + 0.25) * sLen;
                const p2y = ty + Math.sin(angle + 0.25) * sLen;

                selectionGraphics.poly([tx, ty, p1x, p1y, p2x, p2y]).fill({ color: 0xfef08a, alpha: 0.18 });
            }
        }
    }

    // Lingering Anti-Air Flak Shrapnel Smoke Clouds
    for (const cloud of ActiveFlakClouds) {
        const alpha = Math.min(0.7, (cloud.life / cloud.maxLife) * 0.7);
        selectionGraphics.circle(cloud.x, cloud.y, cloud.radius).fill({ color: 0x1e293b, alpha: alpha * 0.7 });
        selectionGraphics.circle(cloud.x + 8, cloud.y - 6, cloud.radius * 0.65).fill({ color: 0x0f172a, alpha: alpha * 0.85 });
        selectionGraphics.circle(cloud.x - 10, cloud.y + 8, cloud.radius * 0.5).fill({ color: 0x334155, alpha: alpha * 0.6 });
    }

    // Active Seismic Earthquake Ground Fissure Decals
    for (const fissure of ActiveSeismicFissures) {
        const fAlpha = (fissure.life / fissure.maxLife) * 0.8;
        const rad = fissure.radius;
        // Central magma fissure circle
        selectionGraphics.circle(fissure.x, fissure.y, 16).fill({ color: 0xd97706, alpha: fAlpha });
        selectionGraphics.circle(fissure.x, fissure.y, 8).fill({ color: 0xef4444, alpha: fAlpha * 0.9 });
        // Jagged radiating crack lines
        for (let a = 0; a < 6; a++) {
            const angle = fissure.angle + (a / 6) * Math.PI * 2;
            const dist1 = rad * 0.45;
            const dist2 = rad * 0.85;
            const p1x = fissure.x + Math.cos(angle) * dist1 + (Math.sin(a * 3) * 15);
            const p1y = fissure.y + Math.sin(angle) * dist1 + (Math.cos(a * 3) * 15);
            const p2x = fissure.x + Math.cos(angle) * dist2;
            const p2y = fissure.y + Math.sin(angle) * dist2;

            selectionGraphics.moveTo(fissure.x, fissure.y);
            selectionGraphics.lineTo(p1x, p1y);
            selectionGraphics.lineTo(p2x, p2y);
            selectionGraphics.stroke({ width: 3.5, color: 0xd97706, alpha: fAlpha });

            selectionGraphics.moveTo(fissure.x, fissure.y);
            selectionGraphics.lineTo(p1x, p1y);
            selectionGraphics.stroke({ width: 1.5, color: 0xfef08a, alpha: fAlpha * 0.85 });
        }
    }

    // Active Satchel Charges Decals & Countdown Radial Bar
    for (const charge of ActiveSatchelCharges) {
        const cx = charge.x; const cy = charge.y;
        const pulse = (Math.sin(Date.now() * 0.015) + 1) * 0.5;
        selectionGraphics.circle(cx, cy - 25, 7 + pulse * 2).fill({ color: 0xef4444, alpha: 0.9 });
        selectionGraphics.circle(cx, cy - 25, 4).fill({ color: 0xfef08a, alpha: 0.95 });

        const progress = Math.max(0, charge.timer / charge.maxTimer);
        selectionGraphics.arc(cx, cy - 25, 12, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2).stroke({ width: 3, color: charge.isBeingDefused ? 0x38bdf8 : 0xf97316 });

        if (charge.isBeingDefused) {
            selectionGraphics.circle(cx, cy - 25, 16).stroke({ width: 2, color: 0x38bdf8, alpha: 0.85 });
        }
    }

    // Poisoned Buildings Green Toxic Vapor Clouds
    for (const pb of PoisonedBuildings) {
        if (pb.entityId !== -1 && Masks[pb.entityId] !== 0) {
            const bx = Transform.x[pb.entityId]; const by = Transform.y[pb.entityId];
            const pTime = Date.now() * 0.003;
            for (let v = 0; v < 3; v++) {
                const vx = bx + Math.sin(pTime + v * 2) * 16;
                const vy = by - 15 - (v * 10) + Math.cos(pTime * 0.8 + v) * 5;
                selectionGraphics.circle(vx, vy, 10 + v * 3).fill({ color: 0x22c55e, alpha: 0.25 });
            }
        }
    }

    // Commander Tactical Field Effects & Targeting Reticles
    if (gameCtx.commanderManager) {
        const cm = gameCtx.commanderManager;

        for (const gs of cm.activeGuardianShields) {
            const pulse = Math.sin(Date.now() * 0.006) * 4;
            selectionGraphics.circle(gs.x, gs.y, gs.radius + pulse).fill({ color: 0x60a5fa, alpha: 0.15 });
            selectionGraphics.circle(gs.x, gs.y, gs.radius + pulse).stroke({ width: 2, color: 0x93c5fd, alpha: 0.8 });
        }

        for (const tw of cm.activeTimeWarps) {
            const rot = Date.now() * 0.002;
            selectionGraphics.circle(tw.x, tw.y, tw.radius).fill({ color: 0xa855f7, alpha: 0.15 });
            selectionGraphics.circle(tw.x, tw.y, tw.radius).stroke({ width: 2.5, color: 0xc084fc, alpha: 0.85 });
            for (let s = 0; s < 4; s++) {
                const sa = rot + (s * Math.PI) / 2;
                const spx = tw.x + Math.cos(sa) * (tw.radius * 0.7);
                const spy = tw.y + Math.sin(sa) * (tw.radius * 0.7);
                selectionGraphics.circle(spx, spy, 3).fill({ color: 0xffffff, alpha: 0.9 });
            }
        }

        for (const tc of cm.activeToxicClouds) {
            selectionGraphics.circle(tc.x, tc.y, tc.radius).fill({ color: 0x22c55e, alpha: 0.2 });
            selectionGraphics.circle(tc.x, tc.y, tc.radius).stroke({ width: 1.5, color: 0x4ade80, alpha: 0.6 });
        }

        for (const nuke of cm.activeNukes) {
            const pulse = (Math.sin(Date.now() * 0.02) + 1) * 0.5;
            selectionGraphics.circle(nuke.targetX, nuke.targetY, 260).stroke({ width: 2.5, color: 0xef4444, alpha: 0.8 + pulse * 0.2 });
            selectionGraphics.circle(nuke.targetX, nuke.targetY, 15 + pulse * 8).fill({ color: 0xef4444, alpha: 0.9 });
            selectionGraphics.circle(nuke.targetX, nuke.targetY, 260).fill({ color: 0xef4444, alpha: 0.1 });
        }

        if (cm.activeTargetingSlot && cm.activeTargetingSlot.faction === 0 && (window as any).__lastWorldMouse) {
            const m = (window as any).__lastWorldMouse;
            const prof = cm.getProfile(0);
            const pDef = prof.powers[cm.activeTargetingSlot.slot - 1];
            const rad = pDef.radius || 100;
            const pulse = Math.sin(Date.now() * 0.008) * 3;

            selectionGraphics.circle(m.x, m.y, rad + pulse).stroke({ width: 2, color: pDef.color, alpha: 0.85 });
            selectionGraphics.circle(m.x, m.y, rad + pulse).fill({ color: pDef.color, alpha: 0.12 });
            selectionGraphics.circle(m.x, m.y, 6).fill({ color: pDef.color, alpha: 0.9 });
            selectionGraphics.moveTo(m.x - 15, m.y); selectionGraphics.lineTo(m.x + 15, m.y); selectionGraphics.stroke({ width: 1.5, color: pDef.color });
            selectionGraphics.moveTo(m.x, m.y - 15); selectionGraphics.lineTo(m.x, m.y + 15); selectionGraphics.stroke({ width: 1.5, color: pDef.color });
        }
    }

    // Holy Sacred Sites (3 Neutral Objective Capture Zones)
    for (let s = 0; s < 3; s++) {
        const sx = SacredSiteState.x[s];
        const sy = SacredSiteState.y[s];
        if (sx === 0 && sy === 0) continue;

        const ctrl = SacredSiteState.controllingFaction[s];
        const prog = SacredSiteState.captureProgress[s];
        const sColor = ctrl === 0 ? 0x38bdf8 : (ctrl === 1 ? 0xef4444 : (ctrl === 2 ? 0xa855f7 : (ctrl === 3 ? 0x22c55e : 0x94a3b8)));
        const pulse = Math.sin(Date.now() * 0.005 + s) * 3;

        selectionGraphics.circle(sx, sy, 70 + pulse).stroke({ width: 2, color: sColor, alpha: 0.75 });
        selectionGraphics.circle(sx, sy, 70).fill({ color: sColor, alpha: 0.1 });
        selectionGraphics.circle(sx, sy, 14).fill({ color: sColor, alpha: 0.85 });

        // Capture Progress Ring
        if (prog > 0) {
            const arcAngle = (prog / 15.0) * Math.PI * 2;
            selectionGraphics.arc(sx, sy, 35, -Math.PI / 2, -Math.PI / 2 + arcAngle).stroke({ width: 3.5, color: 0xfbbf24, alpha: 0.95 });
        }
    }

    // Spreading Aetherium Crystal Fields
    for (const patch of AetheriumCrystalState.crystalPatches) {
        if (patch.amount <= 0) continue;
        const pulse = Math.sin(Date.now() * 0.003 + patch.x) * 2;
        const rad = Math.min(35, 15 + (patch.amount / patch.maxAmount) * 20);

        selectionGraphics.circle(patch.x, patch.y, rad + pulse).fill({ color: 0x10b981, alpha: 0.25 });
        selectionGraphics.circle(patch.x, patch.y, rad).stroke({ width: 1.5, color: 0x34d399, alpha: 0.8 });

        // Spiky crystal cluster nodes
        for (let c = 0; c < 5; c++) {
            const ang = (c / 5) * Math.PI * 2;
            const cx = patch.x + Math.cos(ang) * (rad * 0.6);
            const cy = patch.y + Math.sin(ang) * (rad * 0.6);
            selectionGraphics.circle(cx, cy, 4 + pulse * 0.5).fill({ color: 0x6ee7b7, alpha: 0.9 });
        }
    }

    // Dynamic Blast Craters (Artillery & Mortar Impact Sites)
    for (const crater of ActiveCraters.craters) {
        selectionGraphics.circle(crater.x, crater.y, crater.radius).fill({ color: 0x0f172a, alpha: 0.75 });
        selectionGraphics.circle(crater.x, crater.y, crater.radius).stroke({ width: 2, color: 0x334155, alpha: 0.8 });
        selectionGraphics.circle(crater.x, crater.y, crater.radius * 0.5).fill({ color: 0x020617, alpha: 0.9 });
    }

    // Tactical Volumetric Smoke Screens (Concealment & Suppression Relief)
    for (const smoke of ActiveSmokeScreens.smokeScreens) {
        const pulse = Math.sin(Date.now() * 0.003 + smoke.x) * 4;
        selectionGraphics.circle(smoke.x, smoke.y, smoke.radius + pulse).fill({ color: 0x94a3b8, alpha: 0.35 });
        selectionGraphics.circle(smoke.x, smoke.y, smoke.radius * 0.7 + pulse).fill({ color: 0xe2e8f0, alpha: 0.25 });
        for (let p = 0; p < 6; p++) {
            const pa = (p / 6) * Math.PI * 2 + Date.now() * 0.001;
            const px = smoke.x + Math.cos(pa) * (smoke.radius * 0.5);
            const py = smoke.y + Math.sin(pa) * (smoke.radius * 0.5);
            selectionGraphics.circle(px, py, 18).fill({ color: 0xcbd5e1, alpha: 0.3 });
        }
    }

    const vWidth = viewRight - viewLeft;
    const vHeight = viewBottom - viewTop;
    const now = Date.now();

    // Underdark Ambient Bioluminescent Spore Motes
    if (gameCtx.currentViewLayer === 1) {
        for (let s = 0; s < 25; s++) {
            const sx = viewLeft + ((now * 0.05 + s * 97) % vWidth);
            const sy = viewTop + ((now * 0.03 + s * 131) % vHeight);
            const sCol = s % 2 === 0 ? 0x22d3ee : 0xa855f7;
            selectionGraphics.circle(sx, sy, 1.5).fill({ color: sCol, alpha: 0.6 });
        }
    }

    // Seasonal Atmospheric Floating Particle Overlays
    const season = GlobalCelestialState.currentSeason;
    if (season === 'Autumn') {
        for (let l = 0; l < 25; l++) {
            const lx = viewLeft + ((now * 0.08 + Math.sin(now * 0.001 + l) * 20 + l * 83) % vWidth);
            const ly = viewTop + ((now * 0.12 + l * 107) % vHeight);
            gameCtx.particleGraphics.ellipse(lx, ly, 4, 2).fill({ color: l % 2 === 0 ? 0xd97706 : 0xb45309, alpha: 0.65 });
        }
    } else if (season === 'Spring') {
        for (let p = 0; p < 20; p++) {
            const px = viewLeft + ((now * 0.06 + Math.sin(now * 0.001 + p) * 15 + p * 91) % vWidth);
            const py = viewTop + ((now * 0.08 + p * 113) % vHeight);
            gameCtx.particleGraphics.circle(px, py, 2.5).fill({ color: 0xf472b6, alpha: 0.55 });
        }
    } else if (season === 'Winter') {
        for (let s = 0; s < 30; s++) {
            const sx = viewLeft + ((now * 0.1 + Math.sin(now * 0.001 + s) * 15 + s * 67) % vWidth);
            const sy = viewTop + ((now * 0.2 + s * 79) % vHeight);
            gameCtx.particleGraphics.circle(sx, sy, 2).fill({ color: 0xffffff, alpha: 0.6 });
        }
    }

    // Dynamic Weather Atmospheric Particle Effects & Sky Flash
    const weather = gameCtx.currentWeather;

    if (weather === 'Rain') {
        for (let r = 0; r < 40; r++) {
            const rx = viewLeft + ((now * 0.4 + r * 67) % vWidth);
            const ry = viewTop + ((now * 0.9 + r * 83) % vHeight);
            gameCtx.particleGraphics.moveTo(rx, ry);
            gameCtx.particleGraphics.lineTo(rx - 4, ry + 16);
            gameCtx.particleGraphics.stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.6 });
        }
    } else if (weather === 'Blizzard') {
        for (let s = 0; s < 55; s++) {
            const sx = viewLeft + ((now * 0.25 + Math.sin(now * 0.002 + s) * 30 + s * 53) % vWidth);
            const sy = viewTop + ((now * 0.35 + s * 71) % vHeight);
            const snowSize = (s % 3) + 2;
            gameCtx.particleGraphics.circle(sx, sy, snowSize).fill({ color: 0xffffff, alpha: 0.75 });
        }
    } else if (weather === 'Sandstorm') {
        for (let d = 0; d < 30; d++) {
            const dx = viewLeft + ((now * 0.6 + d * 97) % vWidth);
            const dy = viewTop + ((now * 0.15 + d * 61) % vHeight);
            gameCtx.particleGraphics.ellipse(dx, dy, 12, 4).fill({ color: 0xd97706, alpha: 0.35 });
        }
    } else if (weather === 'Thunderstorm') {
        for (let r = 0; r < 50; r++) {
            const rx = viewLeft + ((now * 0.5 + r * 59) % vWidth);
            const ry = viewTop + ((now * 1.1 + r * 79) % vHeight);
            gameCtx.particleGraphics.moveTo(rx, ry);
            gameCtx.particleGraphics.lineTo(rx - 6, ry + 20);
            gameCtx.particleGraphics.stroke({ width: 1.8, color: 0x818cf8, alpha: 0.65 });
        }
    }

    // Thunderstorm Full-Screen Lightning Sky Flash
    if (gameCtx.lightningFlashAlpha && gameCtx.lightningFlashAlpha > 0) {
        selectionGraphics.rect(viewLeft, viewTop, vWidth, vHeight).fill({ color: 0xffffff, alpha: gameCtx.lightningFlashAlpha * 0.65 });
    }

    // ==========================================
    // 📡 RADAR SENSOR NETWORKS & EW JAMMING
    // ==========================================
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;

        const rad = RadarState.radarRadius[i];
        if (rad > 0) {
            const rx = Transform.x[i];
            const ry = Transform.y[i];
            const angle = RadarState.sweepAngle[i];
            const isJammer = RadarState.isJammer[i] === 1;
            const ringColor = isJammer ? 0xa855f7 : 0x06b6d4;

            // Faint detection boundary ring
            selectionGraphics.circle(rx, ry, rad).stroke({ width: 1.5, color: ringColor, alpha: 0.3 });

            // Rotating radar beam line
            const bx = rx + Math.cos(angle) * rad;
            const by = ry + Math.sin(angle) * rad;
            selectionGraphics.moveTo(rx, ry);
            selectionGraphics.lineTo(bx, by);
            selectionGraphics.stroke({ width: 2, color: ringColor, alpha: 0.75 });

            // Rotating translucent radar sweep wedge cone (25 degrees)
            const wedge = 0.45;
            const p1x = rx + Math.cos(angle - wedge) * rad;
            const p1y = ry + Math.sin(angle - wedge) * rad;
            selectionGraphics.poly([rx, ry, p1x, p1y, bx, by]).fill({ color: ringColor, alpha: 0.12 });

            // Jammer static pulse aura
            if (isJammer) {
                const jPulse = (Math.sin(Date.now() * 0.008 + i) + 1) * 0.5;
                selectionGraphics.circle(rx, ry, 250).stroke({ width: 2, color: 0x8b5cf6, alpha: 0.4 + jPulse * 0.4 });
            }
        }

        // Dedicated Structure Models for Radar Tower (240) and Mobile Radar Jammer (241)
        if (UnitType[i] === 240) { // Radar Sensor Tower
            const rx = Transform.x[i]; const ry = Transform.y[i];
            const sAngle = RadarState.sweepAngle[i];
            selectionGraphics.circle(rx, ry, 20).fill({ color: 0x0f172a });
            selectionGraphics.circle(rx, ry, 20).stroke({ width: 2, color: 0x06b6d4 });
            selectionGraphics.rect(rx - 5, ry - 5, 10, 10).fill({ color: 0x0284c7 });
            // Parabolic Antenna Dish
            const dishX = rx + Math.cos(sAngle) * 12;
            const dishY = ry + Math.sin(sAngle) * 12;
            selectionGraphics.arc(dishX, dishY, 10, sAngle - Math.PI/2, sAngle + Math.PI/2).stroke({ width: 3, color: 0x38bdf8 });
        } else if (UnitType[i] === 241) { // Mobile Radar Jammer Vehicle
            const jx = Transform.x[i]; const jy = Transform.y[i];
            selectionGraphics.rect(jx - 12, jy - 8, 24, 16).fill({ color: 0x3b0764 });
            selectionGraphics.rect(jx - 12, jy - 8, 24, 16).stroke({ width: 2, color: 0xa855f7 });
            // Dual Jamming Emitters
            const emitPulse = Math.sin(Date.now() * 0.01) * 3;
            selectionGraphics.circle(jx - 6, jy, 4 + emitPulse).stroke({ width: 1.5, color: 0xd8b4fe, alpha: 0.8 });
            selectionGraphics.circle(jx + 6, jy, 4 + emitPulse).stroke({ width: 1.5, color: 0xd8b4fe, alpha: 0.8 });
        }
    }

    // ==========================================
    // 🔴 FOG-OF-WAR RADAR BLIPS (SONAR ECHOES)
    // ==========================================
    for (const blip of ActiveRadarBlips.blips) {
        const pct = blip.life / blip.maxLife;
        const bRad = (1 - pct) * 45;
        const bColor = blip.faction === 1 ? 0xef4444 : 0xa855f7;

        // Central blip diamond
        selectionGraphics.poly([
            blip.x, blip.y - 5,
            blip.x + 5, blip.y,
            blip.x, blip.y + 5,
            blip.x - 5, blip.y
        ]).fill({ color: bColor, alpha: pct });

        // Expanding sonar radar ping wave
        selectionGraphics.circle(blip.x, blip.y, bRad).stroke({ width: 2, color: bColor, alpha: pct * 0.85 });
    }

    // ==========================================
    // 🛰️ OMNI-SATELLITE SENSOR BEAMS
    // ==========================================
    for (const scan of ActiveSatelliteScans.scans) {
        const sPct = ((Date.now() * 0.002) % 1);
        selectionGraphics.circle(scan.x, scan.y, scan.radius).fill({ color: 0x38bdf8, alpha: 0.12 });
        selectionGraphics.circle(scan.x, scan.y, scan.radius).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.85 });
        selectionGraphics.circle(scan.x, scan.y, scan.radius * sPct).stroke({ width: 1.5, color: 0x0284c7, alpha: 1 - sPct });
        
        // Orbital Reticle Crosshairs
        selectionGraphics.moveTo(scan.x - 25, scan.y); selectionGraphics.lineTo(scan.x + 25, scan.y);
        selectionGraphics.moveTo(scan.x, scan.y - 25); selectionGraphics.lineTo(scan.x, scan.y + 25);
        selectionGraphics.stroke({ width: 2, color: 0x38bdf8, alpha: 0.9 });
    }

    // ==========================================
    // 🏰 STRONGHOLD CASTLE FORTIFICATIONS & TRAPS
    // ==========================================
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        const ut = UnitType[i];
        const tx = Transform.x[i];
        const ty = Transform.y[i];

        if (ut === 255) { // Water Moat Tile
            // Animated water surface
            const wave = Math.sin(Date.now() * 0.003 + i) * 2;
            selectionGraphics.rect(tx - 10, ty - 10, 20, 20).fill({ color: 0x0284c7, alpha: 0.85 });
            selectionGraphics.rect(tx - 10, ty - 10, 20, 20).stroke({ width: 1.5, color: 0x0369a1, alpha: 0.7 });
            selectionGraphics.moveTo(tx - 6, ty + wave); selectionGraphics.lineTo(tx + 6, ty - wave);
            selectionGraphics.stroke({ width: 1.2, color: 0xbae6fd, alpha: 0.6 });
        } else if (ut === 253) { // Working Drawbridge
            const isRaised = FortificationTrapState.isDrawbridgeRaised[i] === 1;
            if (isRaised) {
                // Raised Heavy Wooden Wall Barrier
                selectionGraphics.rect(tx - 16, ty - 8, 32, 16).fill({ color: 0x451a03 }).stroke({ width: 2, color: 0x78350f });
                // Iron Portcullis Spikes & Chains
                selectionGraphics.moveTo(tx - 14, ty - 8); selectionGraphics.lineTo(tx - 14, ty - 18);
                selectionGraphics.moveTo(tx + 14, ty - 8); selectionGraphics.lineTo(tx + 14, ty - 18);
                selectionGraphics.stroke({ width: 2, color: 0x94a3b8 });
            } else {
                // Lowered Wooden Plank Deck
                selectionGraphics.rect(tx - 18, ty - 12, 36, 24).fill({ color: 0x92400e }).stroke({ width: 1.5, color: 0xb45309 });
                for (let p = -12; p <= 12; p += 6) {
                    selectionGraphics.moveTo(tx + p, ty - 12); selectionGraphics.lineTo(tx + p, ty + 12);
                    selectionGraphics.stroke({ width: 1, color: 0x78350f, alpha: 0.7 });
                }
            }
        } else if (ut === 254) { // Camouflaged Pitch Tar Trap
            // Dark glistening oily puddle
            const pPulse = (Math.sin(Date.now() * 0.002 + i) + 1) * 0.5;
            selectionGraphics.ellipse(tx, ty, 14, 9).fill({ color: 0x09090b, alpha: 0.75 + pPulse * 0.2 });
            selectionGraphics.ellipse(tx + 2, ty - 1, 6, 3).fill({ color: 0x27272a, alpha: 0.6 });
        } else if (ut === 252) { // Boiling Oil Cauldron Pot
            selectionGraphics.circle(tx, ty, 14).fill({ color: 0x292524 }).stroke({ width: 2, color: 0xf97316 });
            // Molten bubbling tar surface
            const bPhase = (Date.now() * 0.005 + i) % (Math.PI * 2);
            selectionGraphics.circle(tx + Math.cos(bPhase) * 4, ty + Math.sin(bPhase) * 4, 3).fill({ color: 0xf97316, alpha: 0.8 });
        } else if (ut === 245) { // Granary
            selectionGraphics.rect(tx - 24, ty - 18, 48, 36).fill({ color: 0x78350f }).stroke({ width: 2, color: 0xd97706 });
            // Grain sacks & barrel roof
            selectionGraphics.poly([tx - 24, ty - 18, tx, ty - 30, tx + 24, ty - 18]).fill({ color: 0xb45309 });
            selectionGraphics.circle(tx - 10, ty + 4, 5).fill({ color: 0xfde047 });
            selectionGraphics.circle(tx + 10, ty + 4, 5).fill({ color: 0xfde047 });
        } else if (ut === 247) { // Bakery
            selectionGraphics.rect(tx - 18, ty - 16, 36, 32).fill({ color: 0x854d0e }).stroke({ width: 2, color: 0xf59e0b });
            // Stone oven chimney with rising heat smoke
            selectionGraphics.rect(tx + 8, ty - 22, 6, 10).fill({ color: 0x475569 });
            selectionGraphics.circle(tx, ty + 2, 7).fill({ color: 0xef4444, alpha: 0.8 }); // Oven glow
        } else if (ut === 248) { // Apple Orchard
            selectionGraphics.circle(tx - 10, ty - 6, 12).fill({ color: 0x15803d });
            selectionGraphics.circle(tx + 10, ty + 6, 12).fill({ color: 0x16a34a });
            // Red apples on trees
            selectionGraphics.circle(tx - 8, ty - 8, 2.5).fill({ color: 0xef4444 });
            selectionGraphics.circle(tx - 12, ty - 2, 2.5).fill({ color: 0xef4444 });
            selectionGraphics.circle(tx + 8, ty + 4, 2.5).fill({ color: 0xef4444 });
            selectionGraphics.circle(tx + 12, ty + 8, 2.5).fill({ color: 0xef4444 });
        } else if (ut === 250) { // Brewery
            selectionGraphics.rect(tx - 20, ty - 16, 40, 32).fill({ color: 0x713f12 }).stroke({ width: 2, color: 0xca8a04 });
            // Ale Fermentation Vats
            selectionGraphics.circle(tx - 8, ty + 2, 6).fill({ color: 0xca8a04 });
            selectionGraphics.circle(tx + 8, ty + 2, 6).fill({ color: 0xca8a04 });
        } else if (ut === 251) { // Pitch Rig
            selectionGraphics.rect(tx - 16, ty - 14, 32, 28).fill({ color: 0x0f172a }).stroke({ width: 2, color: 0x475569 });
            // Rocking Tar Pump Arm
            const pAngle = Math.sin(Date.now() * 0.004 + i) * 0.4;
            selectionGraphics.moveTo(tx - 12, ty + 6);
            selectionGraphics.lineTo(tx + Math.cos(pAngle) * 16, ty - 12 + Math.sin(pAngle) * 16);
            selectionGraphics.stroke({ width: 3, color: 0x38bdf8 });
        }
    }

    // ==========================================
    // 🔥 RAGING PITCH INFERNO TRAP PLUMES
    // ==========================================
    for (const inferno of ActivePitchInfernos.infernos) {
        const infPct = inferno.duration / inferno.maxDuration;
        const iRad = inferno.radius;
        // Central roaring fire pool
        selectionGraphics.circle(inferno.x, inferno.y, iRad).fill({ color: 0xf97316, alpha: 0.35 * infPct });
        selectionGraphics.circle(inferno.x, inferno.y, iRad * 0.7).fill({ color: 0xef4444, alpha: 0.55 * infPct });
        selectionGraphics.circle(inferno.x, inferno.y, iRad * 0.4).fill({ color: 0xfde047, alpha: 0.75 * infPct });

        // Billowing black pitch smoke particles
        for (let s = 0; s < 6; s++) {
            const smkAngle = (Date.now() * 0.002 + s * 1.2) % (Math.PI * 2);
            const smkDist = (Date.now() * 0.02 + s * 18) % iRad;
            const smkX = inferno.x + Math.cos(smkAngle) * smkDist;
            const smkY = inferno.y + Math.sin(smkAngle) * smkDist - 12;
            selectionGraphics.circle(smkX, smkY, 8 + (s % 4)).fill({ color: 0x1e293b, alpha: 0.45 * infPct });
        }
    }

    // ==========================================
    // 🗺️ SUPREME COMMANDER STRATEGIC NATO ICONS (LOD)
    // ==========================================
    if (gameCtx.camera.scale < 0.45) {
        const iconScale = Math.min(2.8, 0.45 / gameCtx.camera.scale);
        const sz = 8 * iconScale;

        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
            if (GarrisonedIn[i] !== -1) continue;
            if (UnitLayer[i] !== (gameCtx.currentViewLayer || 0)) continue;

            const ux = Transform.x[i];
            const uy = Transform.y[i];
            const fac = Faction[i];
            const ut = UnitType[i];
            const isHero = (Masks[i] & ComponentMask.Hero) !== 0 || HeroProgression.level[i] > 0;
            const isFlyer = Flying[i] === 1;

            const iconColor = fac === 0 ? 0x38bdf8 : (fac === 1 ? 0xef4444 : 0xf59e0b);

            // Selection diamond halo in strategic view
            if (Selected[i] === 1) {
                selectionGraphics.circle(ux, uy, sz * 1.5).stroke({ width: 2.5, color: 0x22c55e, alpha: 0.95 });
            }

            if (isHero) { // Crown / Star Hero Icon
                selectionGraphics.circle(ux, uy, sz * 1.3).fill({ color: 0xf59e0b }).stroke({ width: 2, color: 0xffffff });
                selectionGraphics.poly([
                    ux, uy - sz * 1.1,
                    ux + sz * 0.4, uy - sz * 0.2,
                    ux + sz * 1.0, uy,
                    ux + sz * 0.4, uy + sz * 0.4,
                    ux, uy + sz * 0.8,
                    ux - sz * 0.4, uy + sz * 0.4,
                    ux - sz * 1.0, uy,
                    ux - sz * 0.4, uy - sz * 0.2
                ]).fill({ color: 0x78350f });
            } else if (isFlyer) { // Delta Wing Aircraft Icon
                selectionGraphics.poly([
                    ux, uy - sz * 1.2,
                    ux + sz * 1.1, uy + sz * 0.8,
                    ux, uy + sz * 0.3,
                    ux - sz * 1.1, uy + sz * 0.8
                ]).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
            } else if (ut === 13 || ut === 26 || ut === 27 || (ut >= 230 && ut <= 232)) { // Artillery / Crew / Siege (Target Dot)
                selectionGraphics.circle(ux, uy, sz).fill({ color: 0x0f172a }).stroke({ width: 2, color: iconColor });
                selectionGraphics.circle(ux, uy, sz * 0.4).fill({ color: iconColor });
            } else if (ut === 8 || ut === 21 || ut === 35) { // Cavalry (NATO Slash Box)
                selectionGraphics.rect(ux - sz, uy - sz * 0.7, sz * 2, sz * 1.4).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
                selectionGraphics.moveTo(ux - sz, uy + sz * 0.7);
                selectionGraphics.lineTo(ux + sz, uy - sz * 0.7);
                selectionGraphics.stroke({ width: 1.8, color: 0x000000 });
            } else if (ut === 2 || ut === 17 || ut === 43) { // Ranged (Target Chevron)
                selectionGraphics.poly([
                    ux, uy - sz,
                    ux + sz, uy,
                    ux, uy + sz,
                    ux - sz, uy
                ]).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
                selectionGraphics.moveTo(ux, uy - sz * 0.6);
                selectionGraphics.lineTo(ux, uy + sz * 0.6);
                selectionGraphics.stroke({ width: 1.5, color: 0x000000 });
            } else if (ut === 1) { // Worker (Inverted Triangle)
                selectionGraphics.poly([
                    ux - sz * 0.8, uy - sz * 0.6,
                    ux + sz * 0.8, uy - sz * 0.6,
                    ux, uy + sz * 0.8
                ]).fill({ color: iconColor }).stroke({ width: 1.2, color: 0xffffff });
            } else if (ut === 4 || ut === 5 || ut === 7 || ut === 9 || ut === 10 || ut === 11 || ut === 22 || ut === 23 || ut === 240) { // Structures (Bold Square / Fortress)
                selectionGraphics.rect(ux - sz * 1.2, uy - sz * 1.2, sz * 2.4, sz * 2.4).fill({ color: 0x1e293b }).stroke({ width: 2, color: iconColor });
            } else if (ut >= 260 && ut <= 263) { // Power Grid Energy Generators (⚡ Lightning Bolt)
                selectionGraphics.circle(ux, uy, sz * 1.2).fill({ color: 0x0f172a }).stroke({ width: 2, color: 0xfacc15 });
                selectionGraphics.poly([
                    ux + sz * 0.2, uy - sz * 0.8,
                    ux - sz * 0.4, uy,
                    ux, uy,
                    ux - sz * 0.2, uy + sz * 0.8,
                    ux + sz * 0.4, uy,
                    ux, uy
                ]).fill({ color: 0xfacc15 });
            } else { // Standard Infantry (Crossed Diamond)
                selectionGraphics.poly([
                    ux, uy - sz,
                    ux + sz, uy,
                    ux, uy + sz,
                    ux - sz, uy
                ]).fill({ color: iconColor }).stroke({ width: 1.5, color: 0xffffff });
                selectionGraphics.moveTo(ux - sz * 0.5, uy - sz * 0.5);
                selectionGraphics.lineTo(ux + sz * 0.5, uy + sz * 0.5);
                selectionGraphics.moveTo(ux - sz * 0.5, uy + sz * 0.5);
                selectionGraphics.lineTo(ux + sz * 0.5, uy - sz * 0.5);
                selectionGraphics.stroke({ width: 1.5, color: 0x000000 });
            }
        }
    }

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
    drawSelectedRangePreviews(selectionGraphics, gameCtx, activeCount, dense);

    // UI
    uiText.text = `Resources: ${Math.floor((gameCtx as any).resources || 0)}`;
}

function drawDashedCircle(
    gfx: PIXI.Graphics,
    cx: number,
    cy: number,
    radius: number,
    color: number,
    width: number,
    alpha: number,
    segments: number = 36,
): void {
    if (radius < 10) return;
    const step = (Math.PI * 2) / segments;
    const dashFrac = 0.56;
    for (let s = 0; s < segments; s++) {
        const a0 = s * step;
        const a1 = a0 + step * dashFrac;
        gfx.moveTo(cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius);
        gfx.lineTo(cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius);
    }
    gfx.stroke({ width, color, alpha });
}

function drawSelectedRangePreviews(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    const viewLayer = gameCtx.currentViewLayer || 0;
    const mode = gameCtx.interactionMode;
    let drawn = 0;
    const MAX_RINGS = 12;

    for (let k = 0; k < activeCount && drawn < MAX_RINGS; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (Selected[i] !== 1) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const isHero = (Masks[i] & ComponentMask.Hero) !== 0;
        const spec = computeRangePreview(UnitType[i], Combat.attackRange[i], isHero, mode);
        if (!spec) continue;

        const ux = Transform.x[i];
        const uy = Transform.y[i];
        if (spec.fillAlpha > 0) {
            gfx.circle(ux, uy, spec.radius).fill({ color: spec.color, alpha: spec.fillAlpha });
        }
        drawDashedCircle(gfx, ux, uy, spec.radius, spec.color, 1.5, spec.alpha, spec.radius >= 180 ? 44 : 32);

        if (spec.secondaryRadius && spec.secondaryColor) {
            drawDashedCircle(gfx, ux, uy, spec.secondaryRadius, spec.secondaryColor, 1.2, 0.34, 48);
        }
        drawn++;
    }
}

function drawDashedSegment(
    gfx: PIXI.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dashLen: number,
    gapLen: number,
    color: number,
    width: number,
    alpha: number,
): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const total = Math.hypot(dx, dy);
    if (total < 1) return;
    const ux = dx / total;
    const uy = dy / total;
    const step = dashLen + gapLen;
    for (let d = 0; d < total; d += step) {
        const end = Math.min(total, d + dashLen);
        gfx.moveTo(x1 + ux * d, y1 + uy * d);
        gfx.lineTo(x1 + ux * end, y1 + uy * end);
    }
    gfx.stroke({ width, color, alpha });
}

function drawDirectionalChevrons(
    gfx: PIXI.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    alpha: number,
    phase: number,
): void {
    const chevrons = computePathChevrons(x1, y1, x2, y2, 62, phase);
    if (chevrons.length === 0) return;
    const arm = 5.5;
    for (let i = 0; i < chevrons.length; i++) {
        const c = chevrons[i];
        const leftAng = c.angle + Math.PI * 0.78;
        const rightAng = c.angle - Math.PI * 0.78;
        gfx.moveTo(c.x + Math.cos(leftAng) * arm, c.y + Math.sin(leftAng) * arm);
        gfx.lineTo(c.x, c.y);
        gfx.lineTo(c.x + Math.cos(rightAng) * arm, c.y + Math.sin(rightAng) * arm);
    }
    gfx.stroke({ width: 1.8, color, alpha });
}

function drawWaypointNode(gfx: PIXI.Graphics, x: number, y: number, color: number, radius: number = 5, outerHalo: boolean = false): void {
    if (outerHalo) {
        gfx.circle(x, y, radius + 4).stroke({ width: 1.3, color, alpha: 0.45 });
    }
    gfx.poly([
        x, y - radius,
        x + radius, y,
        x, y + radius,
        x - radius, y,
    ]).fill({ color, alpha: 0.92 }).stroke({ width: 1.4, color: 0x0f172a, alpha: 0.95 });
}

function drawRallyFlag(gfx: PIXI.Graphics, x: number, y: number, targetKind: RallyTargetKind, timeSec: number): void {
    const style = getRallyVisualStyle(targetKind);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    const flutter = Math.sin(timeSec * 8.5 + x * 0.05) * 2.4;

    // Grounded shadow & animated pulse ring
    gfx.ellipse(x + 2, y + 2, 9, 4.5).fill({ color: 0x020617, alpha: 0.42 });
    gfx.circle(x, y, 7.5 + pulse * 3.5).stroke({ width: 1.5, color: style.lineColor, alpha: 0.45 + (1 - pulse) * 0.35 });
    gfx.circle(x, y, 4.5).fill({ color: style.flagColor, alpha: 0.35 }).stroke({ width: 1.6, color: style.lineColor, alpha: 0.92 });

    // Flag pole with metallic finial
    gfx.moveTo(x, y).lineTo(x, y - 26).stroke({ width: 2.2, color: 0xfef3c7, alpha: 0.96 });
    gfx.circle(x, y - 27, 2.2).fill({ color: 0xfde047, alpha: 0.98 });

    // Animated fluttering pennant
    gfx.poly([
        x, y - 25,
        x + 17, y - 19 + flutter,
        x + 13, y - 15 + flutter * 0.6,
        x, y - 11,
    ])
        .fill({ color: style.flagColor, alpha: 0.96 })
        .stroke({ width: 1.3, color: style.strokeColor, alpha: 0.95 });
}

function drawGroundOrderPings(gfx: PIXI.Graphics, gameCtx: GameContext): void {
    const pings = gameCtx.groundOrderPings?.getActive();
    if (!pings || pings.length === 0) return;

    for (let i = 0; i < pings.length; i++) {
        const ping = pings[i];
        const t = Math.max(0, Math.min(1, ping.age / ping.duration));
        const easeOut = 1 - (1 - t) * (1 - t);
        const fade = Math.max(0, 1 - t);
        const pal = getOrderPingPalette(ping.kind);

        // Outer expanding shockwave ring
        const outerR = 4 + easeOut * pal.maxRadius;
        gfx.circle(ping.x, ping.y, outerR).stroke({ width: 2.2 * fade + 0.6, color: pal.primary, alpha: fade * 0.9 });

        // Crisp inner counter-pulse ring
        const innerR = ping.kind === 'move' || ping.kind === 'gather'
            ? Math.max(2, pal.maxRadius * 0.58 * (1 - easeOut))
            : 3 + easeOut * (pal.maxRadius * 0.52);
        gfx.circle(ping.x, ping.y, innerR).stroke({ width: 1.5, color: pal.accent, alpha: fade * 0.85 });

        if (ping.kind === 'attackMove') {
            // Tactical crosshair ticks converging on target
            const tickOut = 6 + (1 - easeOut) * 10;
            const tickIn = Math.max(2, tickOut - 5);
            gfx.moveTo(ping.x - tickOut, ping.y).lineTo(ping.x - tickIn, ping.y);
            gfx.moveTo(ping.x + tickIn, ping.y).lineTo(ping.x + tickOut, ping.y);
            gfx.moveTo(ping.x, ping.y - tickOut).lineTo(ping.x, ping.y - tickIn);
            gfx.moveTo(ping.x, ping.y + tickIn).lineTo(ping.x, ping.y + tickOut);
            gfx.stroke({ width: 2, color: pal.accent, alpha: fade * 0.95 });
        } else if (ping.kind === 'patrol') {
            // Crisp cyan diamond marker
            const d = 5 + easeOut * 8;
            gfx.poly([ping.x, ping.y - d, ping.x + d, ping.y, ping.x, ping.y + d, ping.x - d, ping.y])
                .stroke({ width: 1.6, color: pal.accent, alpha: fade * 0.85 });
        } else if (ping.kind === 'rally' || ping.kind === 'gather') {
            // Ground center spark dot
            gfx.circle(ping.x, ping.y, 3.2 * fade + 1).fill({ color: pal.accent, alpha: fade * 0.9 });
        }
    }
}

function drawTacticalWaypointsAndRallies(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    const wpMgr = gameCtx.waypoints!;
    const timeSec = gameCtx.gameTime ?? 0;
    const marchPhase = (timeSec * 42) % 62;
    const drawnChains = new Set<string>();
    const drawnRallies = new Set<string>();

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (Selected[i] !== 1) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== (gameCtx.currentViewLayer || 0)) continue;

        const ux = Transform.x[i];
        const uy = Transform.y[i];

        // 1. Selected production building rally point (resource-aware tint + marching chevrons + fluttering pennant)
        const rally = wpMgr.getRallyPoint(i);
        if (rally) {
            const targetKind = classifyRallyTarget(
                rally.x,
                rally.y,
                gameCtx.resourceNodes,
                gameCtx.treeNodes,
                gameCtx.stoneNodes,
            );
            const rStyle = getRallyVisualStyle(targetKind);
            drawDashedSegment(gfx, ux, uy, rally.x, rally.y, 10, 7, rStyle.lineColor, 2.1, 0.85);
            drawDirectionalChevrons(gfx, ux, uy, rally.x, rally.y, rStyle.lineColor, 0.9, marchPhase);
            const rKey = `${Math.round(rally.x / 4)},${Math.round(rally.y / 4)}`;
            if (!drawnRallies.has(rKey)) {
                drawnRallies.add(rKey);
                drawRallyFlag(gfx, rally.x, rally.y, targetKind, timeSec);
            }
            continue;
        }

        // 2. Selected unit active patrol loop
        const queue = wpMgr.getQueue(i);
        if (Patrol.active[i] === 1) {
            const sx = Patrol.startX[i];
            const sy = Patrol.startY[i];
            const tx = Patrol.targetX[i];
            const ty = Patrol.targetY[i];
            const destX = Patrol.movingToTarget[i] === 1 ? tx : sx;
            const destY = Patrol.movingToTarget[i] === 1 ? ty : sy;
            drawDashedSegment(gfx, ux, uy, destX, destY, 8, 6, 0x22d3ee, 1.5, 0.55);

            const chainKey = `P:${Math.round(sx / 8)},${Math.round(sy / 8)}->${Math.round(tx / 8)},${Math.round(ty / 8)}:${queue.length}`;
            if (!drawnChains.has(chainKey)) {
                drawnChains.add(chainKey);
                drawDashedSegment(gfx, sx, sy, tx, ty, 9, 6, 0x22d3ee, 2, 0.84);
                drawDirectionalChevrons(gfx, sx, sy, tx, ty, 0x22d3ee, 0.82, marchPhase);
                drawWaypointNode(gfx, sx, sy, 0x22d3ee, 4.5, false);
                drawWaypointNode(gfx, tx, ty, 0x22d3ee, 5.5, true);

                let prevX = tx;
                let prevY = ty;
                let hasQueuedPatrol = false;
                for (let qIdx = 0; qIdx < queue.length; qIdx++) {
                    const node = queue[qIdx];
                    const nColor = node.kind === 'attackMove' ? 0xf43f5e : (node.kind === 'patrol' ? 0x22d3ee : 0x22c55e);
                    drawDashedSegment(gfx, prevX, prevY, node.x, node.y, 8, 6, nColor, 2, 0.85);
                    drawDirectionalChevrons(gfx, prevX, prevY, node.x, node.y, nColor, 0.8, marchPhase);
                    drawWaypointNode(gfx, node.x, node.y, nColor, 5, qIdx === queue.length - 1);
                    if (node.kind === 'patrol') hasQueuedPatrol = true;
                    prevX = node.x;
                    prevY = node.y;
                }
                if (hasQueuedPatrol) {
                    // Close multi-point patrol polygon visually back to start
                    drawDashedSegment(gfx, prevX, prevY, sx, sy, 6, 6, 0x22d3ee, 1.4, 0.45);
                }
            }
            continue;
        }

        // 3. Selected unit active Move / Attack-Move + Shift-queued waypoint chain
        const active = wpMgr.getActiveOrder(i);
        if (!active && queue.length === 0) continue;

        const first = active ?? queue[0];
        const firstColor = first.kind === 'attackMove' ? 0xf43f5e : (first.kind === 'patrol' ? 0x22d3ee : 0x22c55e);
        drawDashedSegment(gfx, ux, uy, first.x, first.y, 8, 6, firstColor, 1.5, 0.45);

        const chainSig = `${first.kind}:${Math.round(first.x / 8)},${Math.round(first.y / 8)}:${queue.length}`;
        if (!drawnChains.has(chainSig)) {
            drawnChains.add(chainSig);
            drawDirectionalChevrons(gfx, ux, uy, first.x, first.y, firstColor, 0.72, marchPhase);
            drawWaypointNode(gfx, first.x, first.y, firstColor, 5, queue.length === 0);
            let prevX = first.x;
            let prevY = first.y;
            const startIdx = active ? 0 : 1;
            for (let qIdx = startIdx; qIdx < queue.length; qIdx++) {
                const node = queue[qIdx];
                const nColor = node.kind === 'attackMove' ? 0xf43f5e : (node.kind === 'patrol' ? 0x22d3ee : 0x22c55e);
                drawDashedSegment(gfx, prevX, prevY, node.x, node.y, 9, 6, nColor, 2, 0.85);
                drawDirectionalChevrons(gfx, prevX, prevY, node.x, node.y, nColor, 0.85, marchPhase);
                drawWaypointNode(gfx, node.x, node.y, nColor, 5, qIdx === queue.length - 1);
                prevX = node.x;
                prevY = node.y;
            }
        }
    }
}

function drawSelectedFormationGuides(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    activeCount: number,
    dense: Int32Array,
): void {
    const viewLayer = gameCtx.currentViewLayer || 0;
    const selectedMobile: number[] = [];
    const formCounts = [0, 0, 0, 0, 0, 0];
    let cx = 0;
    let cy = 0;
    let cosSum = 0;
    let sinSum = 0;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;
        if (Selected[i] !== 1) continue;
        if (GarrisonedIn[i] !== -1 || UnitLayer[i] !== viewLayer) continue;
        const ut = UnitType[i];
        if (isStaticStructure(ut) || ut === 4 || ut === 5 || ut === 7 || ut === 9 || ut === 10 || ut === 11) continue;
        selectedMobile.push(i);
        cx += Transform.x[i];
        cy += Transform.y[i];
        const ang = MoraleState.facingAngle[i] || 0;
        cosSum += Math.cos(ang);
        sinSum += Math.sin(ang);
        const f = MoraleState.formationType[i] || 0;
        if (f >= 0 && f < formCounts.length) formCounts[f]++;
    }

    const n = selectedMobile.length;
    if (n === 0) return;

    let dominant = 0;
    let bestCount = formCounts[0];
    for (let f = 1; f < formCounts.length; f++) {
        if (formCounts[f] > bestCount) {
            bestCount = formCounts[f];
            dominant = f;
        }
    }
    if (dominant === 0 && n < 3) return;

    cx /= n;
    cy /= n;
    const facing = (cosSum * cosSum + sinSum * sinSum > 0.001) ? Math.atan2(sinSum, cosSum) : 0;
    const fx = Math.cos(facing);
    const fy = Math.sin(facing);
    const rx = -fy;
    const ry = fx;

    let maxDist = 28;
    for (let k = 0; k < n; k++) {
        const id = selectedMobile[k];
        const d = Math.hypot(Transform.x[id] - cx, Transform.y[id] - cy);
        if (d > maxDist) maxDist = d;
    }
    const span = Math.min(125, Math.max(30, maxDist + 12));
    const toWorld = (fwd: number, right: number): [number, number] => [
        cx + fx * fwd + rx * right,
        cy + fy * fwd + ry * right,
    ];

    if (dominant === 1) {
        // Wedge: spearhead chevron pointing along march facing
        const [tipX, tipY] = toWorld(span * 0.95, 0);
        const [leftX, leftY] = toWorld(-span * 0.6, -span * 0.78);
        const [rightX, rightY] = toWorld(-span * 0.6, span * 0.78);
        gfx.moveTo(leftX, leftY).lineTo(tipX, tipY).lineTo(rightX, rightY)
            .stroke({ width: 2.4, color: 0xf59e0b, alpha: 0.72 });
        const [iTipX, iTipY] = toWorld(span * 0.55, 0);
        const [iLeftX, iLeftY] = toWorld(-span * 0.3, -span * 0.44);
        const [iRightX, iRightY] = toWorld(-span * 0.3, span * 0.44);
        gfx.moveTo(iLeftX, iLeftY).lineTo(iTipX, iTipY).lineTo(iRightX, iRightY)
            .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.42 });
    } else if (dominant === 2) {
        // Shield Wall: reinforced frontal shield arc
        const steps = 10;
        const arcSpan = Math.PI * 0.68;
        for (let s = 0; s <= steps; s++) {
            const a = facing - arcSpan / 2 + (arcSpan * s) / steps;
            const px = cx + Math.cos(a) * span * 0.85;
            const py = cy + Math.sin(a) * span * 0.85;
            if (s === 0) gfx.moveTo(px, py);
            else gfx.lineTo(px, py);
        }
        gfx.stroke({ width: 3.2, color: 0x38bdf8, alpha: 0.78 });
    } else if (dominant === 3) {
        // Phalanx: wide frontal wall with projecting pike ticks
        const [lX, lY] = toWorld(span * 0.45, -span * 0.9);
        const [rX, rY] = toWorld(span * 0.45, span * 0.9);
        gfx.moveTo(lX, lY).lineTo(rX, rY).stroke({ width: 2.5, color: 0x22d3ee, alpha: 0.78 });
        const pikes = 5;
        for (let p = 0; p < pikes; p++) {
            const lateral = -span * 0.75 + (span * 1.5 * p) / (pikes - 1);
            const [bX, bY] = toWorld(span * 0.45, lateral);
            const [tX, tY] = toWorld(span * 0.92, lateral);
            gfx.moveTo(bX, bY).lineTo(tX, tY).stroke({ width: 1.8, color: 0xa5f3fc, alpha: 0.72 });
        }
    } else if (dominant === 4) {
        // Loose Skirmish: dashed wide scatter diamond
        const [nX, nY] = toWorld(span * 0.95, 0);
        const [eX, eY] = toWorld(0, span * 0.95);
        const [sX, sY] = toWorld(-span * 0.95, 0);
        const [wX, wY] = toWorld(0, -span * 0.95);
        drawDashedSegment(gfx, nX, nY, eX, eY, 7, 6, 0x34d399, 1.8, 0.65);
        drawDashedSegment(gfx, eX, eY, sX, sY, 7, 6, 0x34d399, 1.8, 0.65);
        drawDashedSegment(gfx, sX, sY, wX, wY, 7, 6, 0x34d399, 1.8, 0.65);
        drawDashedSegment(gfx, wX, wY, nX, nY, 7, 6, 0x34d399, 1.8, 0.65);
    } else if (dominant === 5) {
        // Square Box: hollow 4-wall defensive perimeter + inner sheltered core
        const h = span * 0.82;
        const [flX, flY] = toWorld(h, -h);
        const [frX, frY] = toWorld(h, h);
        const [brX, brY] = toWorld(-h, h);
        const [blX, blY] = toWorld(-h, -h);
        gfx.poly([flX, flY, frX, frY, brX, brY, blX, blY])
            .stroke({ width: 2.4, color: 0xfbbf24, alpha: 0.76 });
        const inner = h * 0.48;
        const [iflX, iflY] = toWorld(inner, -inner);
        const [ifrX, ifrY] = toWorld(inner, inner);
        const [ibrX, ibrY] = toWorld(-inner, inner);
        const [iblX, iblY] = toWorld(-inner, -inner);
        gfx.poly([iflX, iflY, ifrX, ifrY, ibrX, ibrY, iblX, iblY])
            .stroke({ width: 1.4, color: 0x60a5fa, alpha: 0.42 });
    } else {
        // Standard Line: subtle frontage bracket + facing tick
        const [lX, lY] = toWorld(span * 0.42, -span * 0.8);
        const [rX, rY] = toWorld(span * 0.42, span * 0.8);
        const [midX, midY] = toWorld(span * 0.42, 0);
        const [tipX, tipY] = toWorld(span * 0.72, 0);
        gfx.moveTo(lX, lY).lineTo(rX, rY).stroke({ width: 1.8, color: 0x38bdf8, alpha: 0.5 });
        gfx.moveTo(midX, midY).lineTo(tipX, tipY).stroke({ width: 1.8, color: 0x38bdf8, alpha: 0.55 });
    }

    // Draw destination formation slot markers when marching to a distinct squad target
    const squadId = Squad[selectedMobile[0]];
    if (squadId >= 0 && squadId < 10) {
        const tx = SquadTargetX[squadId];
        const ty = SquadTargetY[squadId];
        if (Math.hypot(tx - cx, ty - cy) > 36) {
            const slotColor = dominant === 1 ? 0xf59e0b
                : dominant === 5 ? 0xfbbf24
                : dominant === 4 ? 0x34d399
                : 0x38bdf8;
            for (let k = 0; k < n; k++) {
                const id = selectedMobile[k];
                if (Squad[id] !== squadId) continue;
                const sx = tx + FormationOffsetX[id];
                const sy = ty + FormationOffsetY[id];
                gfx.circle(sx, sy, 3.2).stroke({ width: 1.3, color: slotColor, alpha: 0.55 });
            }
        }
    }
}

/** Sprite tint per construction stage: raw timber, framed, plastered, nearly finished. */
const STAGE_TINT: readonly number[] = [0x8b7355, 0xb8a27a, 0xd8ccb0, 0xf2eee4];

/**
 * Draws a structure under construction rising from its base: the sprite is cut
 * down to the current stage's height (bottom edge fixed) and a foundation plus
 * scaffolding is drawn over the part still to build. Restores the sprite once
 * the site is finished.
 */
interface ConstructionGfx {
    sprite: PIXI.Sprite;
    ui: PIXI.Graphics;
    /** Sprite scale.y before construction squashed it; undefined when not under construction. */
    constBaseScaleY?: number;
}

function drawConstructionSite(g: ConstructionGfx, i: number, progress: number): void {
    const sprite = g.sprite;
    if (progress <= 0) {
        if (g.constBaseScaleY !== undefined) {
            sprite.scale.y = g.constBaseScaleY;
            sprite.y = 0;
            g.constBaseScaleY = undefined;
        }
        return;
    }
    if (g.constBaseScaleY === undefined) g.constBaseScaleY = sprite.scale.y;
    const stage = constructionStage(progress);
    const frac = STAGE_HEIGHT[stage];
    const fullH = Math.abs(sprite.texture.height * g.constBaseScaleY);
    sprite.scale.y = g.constBaseScaleY * frac;
    sprite.y = fullH * (1 - frac) / 2; // keep the bottom edge where the finished building stands

    const r = Math.max(12, Render.radius[i]);
    const top = -fullH / 2;
    const bottom = fullH / 2;
    const builtTop = bottom - fullH * frac;
    // Foundation slab
    g.ui.rect(-r, bottom - 4, r * 2, 5).fill({ color: 0x6b5b45, alpha: 0.9 });
    // Scaffold poles over the whole height, planks over the unbuilt part
    const poles = [-r, -r / 3, r / 3, r];
    for (const x of poles) {
        g.ui.moveTo(x, bottom).lineTo(x, top).stroke({ width: 1.5, color: 0x8b5a2b, alpha: 0.9 });
    }
    for (let y = builtTop; y > top; y -= 8) {
        g.ui.moveTo(-r, y).lineTo(r, y).stroke({ width: 1, color: 0xa0703c, alpha: 0.8 });
    }
    if (stage < 2) {
        // Cross-bracing while the frame is still open
        g.ui.moveTo(-r, bottom).lineTo(r, top).stroke({ width: 1, color: 0x8b5a2b, alpha: 0.6 });
        g.ui.moveTo(r, bottom).lineTo(-r, top).stroke({ width: 1, color: 0x8b5a2b, alpha: 0.6 });
    }
}

/** Violet bar above a summoned / hired unit while it materializes. */
function drawMaterializeBar(g: { ui: PIXI.Graphics }, i: number): void {
    const f = materializeFraction(i);
    g.ui.rect(-12, -34, 24, 3).fill({ color: 0x000000, alpha: 0.7 });
    g.ui.rect(-12, -34, 24 * f, 3).fill({ color: 0xc084fc });
}

// Precomputed 10-point unit circle for zero-allocation rotated cast shadows.
const SHADOW_RING_STEPS = 10;
const SHADOW_UNIT_COS = new Float32Array(SHADOW_RING_STEPS);
const SHADOW_UNIT_SIN = new Float32Array(SHADOW_RING_STEPS);
for (let s = 0; s < SHADOW_RING_STEPS; s++) {
    const a = (s / SHADOW_RING_STEPS) * Math.PI * 2;
    SHADOW_UNIT_COS[s] = Math.cos(a);
    SHADOW_UNIT_SIN[s] = Math.sin(a);
}
const SHADOW_POLY_BUF: number[] = new Array(SHADOW_RING_STEPS * 2);

function drawRotatedShadowEllipse(
    gfx: PIXI.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    cosA: number,
    sinA: number,
    color: number,
    alpha: number,
): void {
    for (let s = 0; s < SHADOW_RING_STEPS; s++) {
        const lx = SHADOW_UNIT_COS[s] * rx;
        const ly = SHADOW_UNIT_SIN[s] * ry;
        SHADOW_POLY_BUF[s * 2] = cx + lx * cosA - ly * sinA;
        SHADOW_POLY_BUF[s * 2 + 1] = cy + lx * sinA + ly * cosA;
    }
    gfx.poly(SHADOW_POLY_BUF, true).fill({ color, alpha });
}

/**
 * Draws real-time directional cast shadows for visible trees, structures, units, heroes,
 * and altitude-offset flying units on the 2D battlefield canvas.
 */
function drawDynamicShadows(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    lighting: DayNightLightingState,
    activeCount: number,
    dense: Int32Array,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    padding: number,
): void {
    gfx.clear();
    if (!gfx.visible || lighting.shadowAlpha <= 0.01) return;

    const cosA = lighting.shadowDirX;
    const sinA = lighting.shadowDirY;
    const cullPad = padding + 90;
    const minX = viewLeft - cullPad;
    const maxX = viewRight + cullPad;
    const minY = viewTop - cullPad;
    const maxY = viewBottom + cullPad;

    // 1. Dynamic tree canopy shadows on the surface layer
    const viewLayer = gameCtx.currentViewLayer || 0;
    if (viewLayer === 0 && gameCtx.treeNodes.length > 0) {
        const treeCastDist = 11 * lighting.shadowLength;
        const treeRx = 13 * (0.9 + lighting.shadowLength * 0.36);
        const treeRy = 8.5;
        const treeAlpha = lighting.shadowAlpha * 0.72;
        const offX = cosA * treeCastDist;
        const offY = sinA * treeCastDist + 5;
        for (let t = 0; t < gameCtx.treeNodes.length; t++) {
            const node = gameCtx.treeNodes[t];
            if (node.x < minX || node.x > maxX || node.y < minY || node.y > maxY) continue;
            drawRotatedShadowEllipse(
                gfx,
                node.x + offX,
                node.y + offY,
                treeRx,
                treeRy,
                cosA,
                sinA,
                lighting.shadowColor,
                treeAlpha,
            );
        }
    }

    // 2. Entity ground-contact and directional cast shadows
    const alphaInterp = gameCtx.alpha;
    const entityGraphics = gameCtx.entityGraphics;
    const needMask = ComponentMask.Transform | ComponentMask.Render;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & needMask) !== needMask) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const ut = UnitType[i];
        if (ut === 3 || ut === 55) continue; // Projectiles don't cast heavy ground shadows
        if ((Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] <= 0) continue;

        const g = entityGraphics[i] as PIXI.Container | undefined;
        if (g && !g.visible) continue;

        const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alphaInterp;
        const y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alphaInterp;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;

        const z = Transform.z[i] || 0;
        const isFlying = Flying[i] === 1 || z > 2;
        const isStructure = isStaticStructure(ut);
        const isHero = (Masks[i] & ComponentMask.Hero) !== 0 || ut === 15;
        const baseRadius = Math.max(8, Render.radius[i] || (isStructure ? 22 : 11));

        const spec = computeEntityShadowSpec(baseRadius, isStructure, isHero, isFlying, z, lighting);

        if (!isFlying) {
            // Soft ambient-occlusion ground contact shadow directly beneath feet / foundation
            gfx.ellipse(x, y + baseRadius * 0.26, spec.contactRx, spec.contactRy)
                .fill({ color: spec.color, alpha: spec.alpha * 0.68 });
        }

        // Directional cast shadow elongated along the sun/moon ray
        drawRotatedShadowEllipse(
            gfx,
            x + spec.castOffsetX,
            y + spec.castOffsetY,
            spec.castRx,
            spec.castRy,
            cosA,
            sinA,
            spec.color,
            spec.alpha * (isFlying ? 0.80 : 0.66),
        );
    }
}

/**
 * Draws warm flickering additive torch, hearth, tower beacon, hero aura, and ember light pools
 * during dusk, night, solar eclipses, and dark campaign scenarios.
 */
function drawNightLightPools(
    gfx: PIXI.Graphics,
    gameCtx: GameContext,
    lighting: DayNightLightingState,
    activeCount: number,
    dense: Int32Array,
    viewLeft: number,
    viewRight: number,
    viewTop: number,
    viewBottom: number,
    padding: number,
): void {
    gfx.clear();
    if (lighting.nightGlowFactor <= 0.03) return;

    const cullPad = padding + 140;
    const minX = viewLeft - cullPad;
    const maxX = viewRight + cullPad;
    const minY = viewTop - cullPad;
    const maxY = viewBottom + cullPad;

    const viewLayer = gameCtx.currentViewLayer || 0;
    const alphaInterp = gameCtx.alpha;
    const timeSec = gameCtx.gameTime ?? 0;
    const entityGraphics = gameCtx.entityGraphics;
    const needMask = ComponentMask.Transform | ComponentMask.Render;

    let drawn = 0;
    const MAX_NIGHT_LIGHTS = 120;

    for (let k = 0; k < activeCount && drawn < MAX_NIGHT_LIGHTS; k++) {
        const i = dense[k];
        if ((Masks[i] & needMask) !== needMask) continue;
        if (GarrisonedIn[i] !== -1) continue;
        if (UnitLayer[i] !== viewLayer) continue;

        const ut = UnitType[i];
        const isProjectile = ut === 3 || ut === 55;
        if (!isProjectile && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] <= 0) continue;

        const g = entityGraphics[i] as PIXI.Container | undefined;
        if (g && !g.visible) continue;

        const isStructure = !isProjectile && isStaticStructure(ut);
        const isHero = !isProjectile && ((Masks[i] & ComponentMask.Hero) !== 0 || ut === 15);
        const spec = computeNightLightSpec(ut, isStructure, isHero, isProjectile, lighting, timeSec, i);
        if (!spec) continue;

        const x = Transform.prevX[i] + (Transform.x[i] - Transform.prevX[i]) * alphaInterp;
        const y = Transform.prevY[i] + (Transform.y[i] - Transform.prevY[i]) * alphaInterp - (Transform.z[i] || 0);
        if (x < minX || x > maxX || y < minY || y > maxY) continue;

        // Three soft concentric additive rings approximate a smooth warm radial light pool
        gfx.circle(x, y, spec.radius).fill({ color: spec.color, alpha: spec.alpha * 0.24 });
        gfx.circle(x, y, spec.radius * 0.62).fill({ color: spec.color, alpha: spec.alpha * 0.36 });
        gfx.circle(x, y, spec.innerRadius).fill({ color: spec.coreColor, alpha: spec.alpha * 0.42 });
        drawn++;
    }
}

