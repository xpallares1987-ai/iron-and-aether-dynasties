import { simulationRandom } from '../../core/DeterministicRandom';
import type { GameContext } from '../Systems';
import { Masks, ComponentMask, Transform, Velocity, Faction, UnitType, WorkerState, Squad, UnitStance, Patrol, Combat, MAX_ENTITIES, SquadTargetX, SquadTargetY, FormationOffsetX, FormationOffsetY, BuffType, BuffTimer, StatusEffects, WorkerTargetEntity, GarrisonedIn, TradeCaravanState, PetCompanionState, EspionageState, GlobalEspionageTech, TunnelBorerState, CityStates, WorldBossSlayerBuff, TacticalMicroState, TacticalCoverState, ActiveEntities, MaterializeTimer, MoraleState, GlobalCelestialState } from '../Components';
import { isStaticStructure, isFlyingType } from '../structureTypes';
import { acquireDistSqBuffer, acquireQueryBuffer, queryGridCircleInto, releaseDistSqBuffer, releaseQueryBuffer } from '../EntityPool';
import { getFormationSpeedMultiplier } from '../../morale/Formations';
import { computeColumnToLineFanOut, type Vec2 } from './SteeringHelpers';
import { getCoreAbilitySpeedMultiplier } from '../../combat/UnitAbilities';
import { computeAsymmetricSpeedMultiplier, type AsymmetricMovementContext } from '../../combat/FactionAsymmetry';
import { TileType } from '../../map/MapGenerator';
import { computeEnvironmentGroundSpeedMultiplier } from '../../weather/WeatherModifiers';
import { computeTerrainTileModifiers } from '../../map/TerrainTactics';
import type { WeatherType } from '../../weather/WeatherManager';

// Reusable per-tick squad aggregation buffers (zero allocations per tick).
const SQUAD_COM_X = new Float32Array(20);
const SQUAD_COM_Y = new Float32Array(20);
const SQUAD_COUNT = new Int32Array(20);
const SQUAD_MAX_STRAGGLE = new Float32Array(20);
const FAN_OUT_SCRATCH: Vec2 = { x: 0, y: 0 };
const ASYM_MOVE_CTX: AsymmetricMovementContext = {
    factionName: '',
    tile: TileType.Grass,
    onBlight: false,
    isNight: false,
};

let centaurSpeedMask = 0;
let playerSwiftMarchBonus = 0;

const getUnitSpeed = (i: number, t: number, darkness: number, factionId: number, playerFaction: string, weather?: string) => {
    const isOrc = (factionId === 0 && playerFaction === 'Orcs') || (factionId === 1 && playerFaction === 'Humans');
    let baseSpeed = 65; // Was 45
    if (t === 8 || t === 15) baseSpeed = isOrc ? 100 : 90; // Wolf Rider / Cavalry / King
    else if (t === 19 || t === 20 || t === 12) baseSpeed = isOrc && t === 12 ? 55 : 75; // Ogre Bruiser is slow
    else if (t === 0) baseSpeed = isOrc ? 50 : 65; // Grunt is slower than Footman
    else if (t === 1 || t === 21) baseSpeed = 60; // Worker / Paladin
    else if (t === 6) baseSpeed = 65; // Healer
    else if (t === 13 || t === 26 || t === 27) baseSpeed = 45; // Catapult / Rams / Carrion Cart
    else if (t === 14) baseSpeed = 30; // Giant Zombie
    else if (t === 24 || t === 25) baseSpeed = 110; // Flying Stormwing / Bone Dragon
    else if (t === 50) baseSpeed = 90; // Air Transport (Zeppelin)
    else if (t === 47) baseSpeed = 55; // Battleship
    else if (t === 48) baseSpeed = 100; // Frigate
    else if (t === 49) baseSpeed = 75; // Transport Ship
    else if (t === 108) baseSpeed = 95; // Trade Caravan / Pack Mule
    else if (t === 111) baseSpeed = 105; // Dire Wolf
    else if (t === 112) baseSpeed = 70;  // Armored Bear
    else if (t === 113) baseSpeed = 110; // Frost Hawk
    else if (t === 114) baseSpeed = 95;  // Shadow Panther
    else if (t === 143) baseSpeed = TunnelBorerState.isBurrowed[i] === 1 ? 55 : 42; // Tunnel Borer
    else if (t === 146) {
        const tech = factionId === 0 ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
        baseSpeed = (EspionageState.isDisguised[i] === 1 && tech.deepCover) ? 100 : 85; // Shadow Infiltrator
    } else if (t === 147) baseSpeed = 70; // Master Saboteur
    else if (t === 152) baseSpeed = 105; // Centaur Outrider
    else if (t === 153) baseSpeed = 65;  // Gearling Rocketeer
    else if (t === 154) baseSpeed = 75;  // Troll Ice-Berserker
    else if (t === 155) baseSpeed = 70;  // Pyre-Lord Ignis
    else if (t === 156) baseSpeed = 60;  // Abyssal Kraken
    else if (t === 157) baseSpeed = 55;  // Void Sovereign
    else if (t === 158) baseSpeed = 45;  // Crushing Tentacle
    else if (t === 159) baseSpeed = 85;  // Voidling

    // Centaur Clan Suzerain Perk: +15% Army Movement Speed (Plains Strider) — precomputed bitmask
    if (factionId >= 0 && factionId < 31 && (centaurSpeedMask & (1 << factionId)) !== 0) {
        baseSpeed *= 1.15;
    }

    // Slayer of the Ancients World Buff: +10% Movement Speed
    if ((factionId === 0 && WorldBossSlayerBuff.playerSlayerTimer > 0) || (factionId === 1 && WorldBossSlayerBuff.aiSlayerTimer > 0)) {
        baseSpeed *= 1.10;
    }

    if (PetCompanionState.isMounted[i] === 1) {
        baseSpeed *= 1.40; // +40% Mounted Movement Speed
    }

    // Undead get a speed boost at night (up to +40% at max darkness 0.6)
    const isUndead = (t >= 16 && t <= 20) || t === 25 || t === 27;
    if (isUndead) {
        baseSpeed *= (1 + (darkness / 0.6) * 0.4);
    }
    
    // Dynamic Weather & Season ground speed multiplier (non-flying, non-naval units)
    const isAirOrNaval = isFlyingType(t) || t === 24 || t === 25 || t === 50 || t === 47 || t === 48 || t === 49 || (t >= 56 && t <= 67);
    if (!isAirOrNaval) {
        const envSpeedMult = computeEnvironmentGroundSpeedMultiplier(
            (weather as WeatherType | undefined) ?? 'Clear',
            GlobalCelestialState.currentSeason,
        );
        baseSpeed *= envSpeedMult;
    }

    if (StatusEffects.slowTimer[i] > 0) {
        baseSpeed *= 0.5; // 50% slow
    }
    if (StatusEffects.speedTimer[i] > 0) {
        baseSpeed *= 1.3; // 30% speed boost
    }
    if (StatusEffects.rootTimer[i] > 0) {
        baseSpeed = 0; // 100% slow (rooted)
    }

    // Company of Heroes-Style Suppression & Exposed Cover Speed Penalties
    if (TacticalCoverState.isPinned[i] === 1) {
        baseSpeed *= 0.25; // Pinned down: crawling on dirt at 25% speed
    } else if (TacticalCoverState.isSuppressed[i] === 1) {
        baseSpeed *= 0.50; // Suppressed: crouched advance at 50% speed
    }
    if (TacticalCoverState.coverType[i] === 4) {
        baseSpeed *= 0.80; // Exposed in mud/water (-20% speed)
    }

    // Roguelike Boon: Swift March (precomputed once per tick)
    if (factionId === 0 && playerSwiftMarchBonus > 0) {
        baseSpeed += playerSwiftMarchBonus;
    }

    // Tactical Formation movement speed modifier (ground combat units only)
    if (t !== 1 && !isFlyingType(t) && t !== 47 && t !== 48 && t !== 49 && t !== 108) {
        const form = MoraleState.formationType[i];
        if (form !== 0) {
            baseSpeed *= getFormationSpeedMultiplier(form);
        }
    }

    // Core unit tactical ability speed modifier (Cavalry Charge +45%, Shield Wall -18%)
    baseSpeed *= getCoreAbilitySpeedMultiplier(i);

    return baseSpeed;
};
const SEPARATION_RADIUS = 30;
const SEPARATION_RADIUS_SQ = SEPARATION_RADIUS * SEPARATION_RADIUS;

export function movementSystem(ctx: GameContext) {
    const activeMask = ComponentMask.Transform;

    // Precompute per-tick faction speed flags once (eliminates per-unit array closures).
    centaurSpeedMask = 0;
    for (let c = 0; c < CityStates.length; c++) {
        const cs = CityStates[c];
        if (cs.type === 'centaur' && !cs.isRazed && cs.suzerain >= 0 && cs.suzerain < 31) {
            centaurSpeedMask |= (1 << cs.suzerain);
        }
    }
    const boonMgr = (ctx as any).boonManager;
    if (boonMgr?.hasBoon('swift_march')) {
        const stacks = boonMgr.getStack('swift_march');
        playerSwiftMarchBonus = 25 + 15 * (stacks - 1);
    } else {
        playerSwiftMarchBonus = 0;
    }

    SQUAD_COM_X.fill(0);
    SQUAD_COM_Y.fill(0);
    SQUAD_COUNT.fill(0);
    SQUAD_MAX_STRAGGLE.fill(0);

    const activeCount = ActiveEntities.count;
    const dense = ActiveEntities.dense;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            const sid = Squad[i];
            if (sid >= 0 && sid < 20) {
                SQUAD_COM_X[sid] += Transform.x[i];
                SQUAD_COM_Y[sid] += Transform.y[i];
                SQUAD_COUNT[sid]++;
            }
        }
    }
    for (let s = 0; s < 20; s++) {
        if (SQUAD_COUNT[s] > 0) {
            SQUAD_COM_X[s] /= SQUAD_COUNT[s];
            SQUAD_COM_Y[s] /= SQUAD_COUNT[s];
        }
    }
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            const sid = Squad[i];
            if (sid >= 0 && sid < 20) {
                const dx = Transform.x[i] - (SQUAD_COM_X[sid] + FormationOffsetX[i]);
                const dy = Transform.y[i] - (SQUAD_COM_Y[sid] + FormationOffsetY[i]);
                const distSq = dx * dx + dy * dy;
                if (distSq > SQUAD_MAX_STRAGGLE[sid]) {
                    SQUAD_MAX_STRAGGLE[sid] = distSq;
                }
            }
        }
    }

    // Reuse pooled scratch buffers across every moving entity in this tick (zero heap allocations).
    const neighborBuf = acquireQueryBuffer();
    const distSqBuf = acquireDistSqBuffer();
    try {
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            const t = UnitType[i];
            const isProjectile = t === 3 || t === 14 || t === 55;
            if (isProjectile) continue; // Handled in CombatSystem

            // Garrisoned / Boarded Check
            if (GarrisonedIn[i] !== -1) {
                const hostId = GarrisonedIn[i];
                if ((Masks[hostId] & ComponentMask.Transform) !== 0) {
                    Transform.x[i] = Transform.x[hostId];
                    Transform.y[i] = Transform.y[hostId];
                    Transform.prevX[i] = Transform.x[i];
                    Transform.prevY[i] = Transform.y[i];
                } else {
                    GarrisonedIn[i] = -1; // Host destroyed, unit is freed
                }
                Velocity.x[i] = 0;
                Velocity.y[i] = 0;
                continue;
            }

            // A summoned / hired unit still materializing holds its ground; its orders wait.
            if (MaterializeTimer[i] > 0) {
                Velocity.x[i] = 0;
                Velocity.y[i] = 0;
                continue;
            }

            const myFac = Faction[i];
            const isPlayer = myFac === 0;
            const isTower = t === 4 || t === 22 || t === 23 || t === 45;
            const isBase = t === 5 || t === 10;
            const isBarracks = t === 7;
            const isBlacksmith = t === 9;
            const isCastle = t === 10;
            const isWall = t === 11 || t === 32;
            const isBuilding = isTower || isBase || isBarracks || isBlacksmith || isCastle || isWall || isStaticStructure(t);
            const isKing = t === 15;
            
            // Cannot move while stunned
            if ((BuffType[i] === 4 && BuffTimer[i] > 0) || StatusEffects.stunTimer[i] > 0) {
                Velocity.x[i] = 0;
                Velocity.y[i] = 0;
                continue;
            }
            
            if (isKing) {
                const speed = 40;
                const dx = 0 - Transform.x[i];
                const dy = 0 - Transform.y[i];
                const dist = Math.sqrt(dx * dx + dy * dy);
                
                if (dist > 150) {
                    Velocity.x[i] = (dx / dist) * speed;
                    Velocity.y[i] = (dy / dist) * speed;
                } else {
                    Velocity.x[i] = 0;
                    Velocity.y[i] = 0;
                }
                
                Transform.x[i] += Velocity.x[i] * ctx.dt;
                Transform.y[i] += Velocity.y[i] * ctx.dt;
                continue;
            }

            if (isBuilding) continue;

            // Compute unit speed once per moving unit instead of up to 8 times per tick.
            const unitSpeed = getUnitSpeed(i, t, ctx.darkness, myFac, ctx.playerFaction, ctx.currentWeather);

            let flowField = null;
            if (t === 1) { // Worker
                let isMining = false;
                if (WorkerState[i] === 0 || WorkerState[i] === 2 || WorkerState[i] === 4) { 
                    const nodes = WorkerState[i] === 0 ? ctx.resourceNodes : (WorkerState[i] === 2 ? ctx.treeNodes : ctx.stoneNodes);
                    const ux = Transform.x[i];
                    const uy = Transform.y[i];
                    for (let ni = 0; ni < nodes.length; ni++) {
                        const node = nodes[ni];
                        const dx = ux - node.x;
                        const dy = uy - node.y;
                        if (dx * dx + dy * dy < 400) { 
                            isMining = true;
                            break;
                        }
                    }
                }
                if (isMining) {
                    flowField = null;
                } else {
                    if (WorkerState[i] === 0) flowField = ctx.resourceFlowField;
                    else if (WorkerState[i] === 2) flowField = ctx.treeFlowField;
                    else if (WorkerState[i] === 4) flowField = ctx.stoneFlowField;
                    else flowField = isPlayer ? ctx.baseFlowField : ctx.enemyBaseFlowField;
                }
            } else {
                if (isPlayer) {
                    const squadId = Squad[i];
                    if (squadId === 12) {
                        flowField = ctx.playerAIFlowField;
                    } else if (squadId === 13) {
                        flowField = ctx.playerAIFlankFlowField;
                    } else if (squadId >= 0 && squadId < ctx.playerSquadFlowFields.length) {
                        flowField = ctx.playerSquadFlowFields[squadId];
                    }
                } else {
                    if (Squad[i] === 11) {
                        flowField = ctx.enemyFlankFlowField;
                    } else {
                        flowField = ctx.enemyFlowField;
                    }
                }
            }

            let desiredX = 0;
            let desiredY = 0;
            
            const isFlying = isFlyingType(t);
            const isNaval = t === 47 || t === 48 || t === 49;
            
            if (Patrol.active[i] === 1) {
                if (UnitStance[i] !== 1) { // If not Hold Position
                    const tx = Patrol.movingToTarget[i] === 1 ? Patrol.targetX[i] : Patrol.startX[i];
                    const ty = Patrol.movingToTarget[i] === 1 ? Patrol.targetY[i] : Patrol.startY[i];
                    
                    const dx = tx - Transform.x[i];
                    const dy = ty - Transform.y[i];
                    const distSq = dx * dx + dy * dy;
                    
                    if (distSq < 2500) { // arrived (50 distance)
                        if (Patrol.movingToTarget[i] === 1 && ctx.waypoints?.hasQueued(i)) {
                            const next = ctx.waypoints.shift(i)!;
                            if (next.kind === 'patrol') {
                                // Loop through all queued patrol waypoints smoothly
                                ctx.waypoints.enqueue(i, { kind: 'patrol', x: Patrol.startX[i], y: Patrol.startY[i] });
                                Patrol.startX[i] = Patrol.targetX[i];
                                Patrol.startY[i] = Patrol.targetY[i];
                                Patrol.targetX[i] = next.x;
                                Patrol.targetY[i] = next.y;
                                Patrol.movingToTarget[i] = 1;
                                ctx.waypoints.setActiveOrder(i, 'patrol', next.x, next.y);
                            } else {
                                Patrol.active[i] = 0;
                                Squad[i] = -1;
                                if (next.kind === 'attackMove') UnitStance[i] = 0;
                                ctx.waypoints.setActiveOrder(i, next.kind, next.x, next.y);
                            }
                        } else {
                            Patrol.movingToTarget[i] = Patrol.movingToTarget[i] === 1 ? 0 : 1;
                        }
                    } else {
                        const dist = Math.sqrt(distSq);
                        desiredX = (dx / dist) * unitSpeed;
                        desiredY = (dy / dist) * unitSpeed;
                    }
                }
            } else if (t === 108 && TradeCaravanState.hasRoute[i] === 1) { // Automated Trade Caravan Shuttle
                const headingToTarget = TradeCaravanState.headingToTarget[i] === 1;
                const destX = headingToTarget ? TradeCaravanState.targetX[i] : TradeCaravanState.homeX[i];
                const destY = headingToTarget ? TradeCaravanState.targetY[i] : TradeCaravanState.homeY[i];

                const dx = destX - Transform.x[i];
                const dy = destY - Transform.y[i];
                const distSq = dx * dx + dy * dy;

                if (distSq <= 35 * 35) {
                    // Arrived at trade post! Award gold!
                    const goldYield = Math.max(50, Math.floor(TradeCaravanState.cargoValue[i]));
                    if (myFac === 0) {
                        ctx.addResource(goldYield, 0);
                        ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 15, `+${goldYield} Gold (Trade)`, false, 0xfbbf24);
                        if (ctx.audio) ctx.audio.playSpatial('deposit', Transform.x[i], Transform.y[i], 0, 0);
                        ctx.onUnitResourceGathered?.(i, t, 0, goldYield);
                    } else if (myFac === 1) {
                        ctx.addResourceAI(goldYield, 0);
                        ctx.onUnitResourceGathered?.(i, t, 1, goldYield);
                    }
                    // Flip direction to return or repeat
                    TradeCaravanState.headingToTarget[i] = headingToTarget ? 0 : 1;
                } else {
                    const dist = Math.sqrt(distSq);
                    desiredX = (dx / dist) * unitSpeed;
                    desiredY = (dy / dist) * unitSpeed;
                }
            } else if (PetCompanionState.bondedHeroId[i] !== -1 && Squad[i] === -1 && UnitStance[i] !== 1) { // Tethered Pet Companion Escort AI
                const heroId = PetCompanionState.bondedHeroId[i];
                if (Masks[heroId] !== 0 && Combat.hp[heroId] > 0) {
                    if (PetCompanionState.isMounted[heroId] === 1 && (t === 112 || t === 114)) {
                        Transform.x[i] = Transform.x[heroId];
                        Transform.y[i] = Transform.y[heroId];
                        desiredX = 0;
                        desiredY = 0;
                    } else {
                        const hx = Transform.x[heroId] - 30;
                        const hy = Transform.y[heroId] + 20;
                        const dx = hx - Transform.x[i];
                        const dy = hy - Transform.y[i];
                        const distSq = dx * dx + dy * dy;

                        if (distSq > 40 * 40) {
                            const dist = Math.sqrt(distSq);
                            const spd = dist > 350 ? unitSpeed * 1.5 : unitSpeed; // Sprint to catch up when leashed far
                            desiredX = (dx / dist) * spd;
                            desiredY = (dy / dist) * spd;
                        }
                    }
                }
            } else {
                // Check arrival & advance Shift-queued waypoints for any active player order
                let activeWp = (t !== 1 || WorkerState[i] === -1) ? ctx.waypoints?.getActiveOrder(i) : undefined;
                if (activeWp && UnitStance[i] !== 1) {
                    const wpDestX = activeWp.x + FormationOffsetX[i];
                    const wpDestY = activeWp.y + FormationOffsetY[i];
                    const wdx = wpDestX - Transform.x[i];
                    const wdy = wpDestY - Transform.y[i];
                    const wDistSq = wdx * wdx + wdy * wdy;
                    if (wDistSq <= 42 * 42) {
                        const next = ctx.waypoints!.shift(i);
                        if (next) {
                            if (next.kind === 'patrol') {
                                Patrol.active[i] = 1;
                                Patrol.startX[i] = Transform.x[i];
                                Patrol.startY[i] = Transform.y[i];
                                Patrol.targetX[i] = next.x;
                                Patrol.targetY[i] = next.y;
                                Patrol.movingToTarget[i] = 1;
                                Squad[i] = -1;
                                ctx.waypoints!.setActiveOrder(i, 'patrol', next.x, next.y);
                                activeWp = undefined;
                            } else {
                                Squad[i] = -1;
                                if (next.kind === 'attackMove') UnitStance[i] = 0;
                                ctx.waypoints!.setActiveOrder(i, next.kind, next.x, next.y);
                                activeWp = ctx.waypoints!.getActiveOrder(i);
                            }
                        } else {
                            ctx.waypoints!.clearActiveOrder(i);
                            activeWp = undefined;
                        }
                    }
                }

                if ((isFlying || isNaval) && UnitStance[i] !== 1) {
                    let targetX = Transform.x[i];
                    let targetY = Transform.y[i];
                    if (activeWp) {
                        targetX = activeWp.x;
                        targetY = activeWp.y;
                    } else if (myFac === 0 && Squad[i] !== -1) {
                        targetX = SquadTargetX[Squad[i]];
                        targetY = SquadTargetY[Squad[i]];
                    } else if (myFac === 1) {
                        targetX = ctx.playerBase.x;
                        targetY = ctx.playerBase.y;
                    }

                    const finalX = targetX + FormationOffsetX[i];
                    const finalY = targetY + FormationOffsetY[i];
                    const dx = finalX - Transform.x[i];
                    const dy = finalY - Transform.y[i];
                    const distSq = dx * dx + dy * dy;
                    if (distSq > 25) {
                        const dist = Math.sqrt(distSq);
                        desiredX = (dx / dist) * unitSpeed;
                        desiredY = (dy / dist) * unitSpeed;
                    }
                } else if (activeWp && (Squad[i] === -1 || myFac !== 0) && UnitStance[i] !== 1) {
                    // Direct steering for popped Shift-queued waypoints and multiplayer guest orders
                    const finalX = activeWp.x + FormationOffsetX[i];
                    const finalY = activeWp.y + FormationOffsetY[i];
                    const dx = finalX - Transform.x[i];
                    const dy = finalY - Transform.y[i];
                    const distSq = dx * dx + dy * dy;
                    if (distSq > 25) {
                        const dist = Math.sqrt(distSq);
                        desiredX = (dx / dist) * unitSpeed;
                        desiredY = (dy / dist) * unitSpeed;
                    }
                } else if (flowField && UnitStance[i] !== 1) { // If not Hold Position
                    const col = Math.floor(Transform.x[i] / flowField.cellSize);
                    const row = Math.floor(Transform.y[i] / flowField.cellSize);
                    
                    let isFormationSteering = false;
                    const squadId = Squad[i];
                    if (squadId >= 0 && squadId < 20) {
                        const targetX = SquadTargetX[squadId];
                        const targetY = SquadTargetY[squadId];
                        const tdx = Transform.x[i] - targetX;
                        const tdy = Transform.y[i] - targetY;
                        const distToTargetSq = tdx * tdx + tdy * tdy;
                        
                        // If we are within 200 pixels of the squad target center, transition to terminal formation
                        if (distToTargetSq < 40000) {
                            const finalX = targetX + FormationOffsetX[i];
                            const finalY = targetY + FormationOffsetY[i];
                            const dx = finalX - Transform.x[i];
                            const dy = finalY - Transform.y[i];
                            const distSq = dx * dx + dy * dy;
                            if (distSq > 25) {
                                const dist = Math.sqrt(distSq);
                                desiredX = (dx / dist) * unitSpeed;
                                desiredY = (dy / dist) * unitSpeed;
                            } else {
                                desiredX = 0;
                                desiredY = 0;
                            }
                            isFormationSteering = true;
                        } else if (squadId >= 14 && (targetX !== 0 || targetY !== 0)) {
                            // Dedicated AI specialist squads (Obelisk 14/15, Scout 16/17, Objective Raid 18/19)
                            // steer directly toward their objective coordinates while avoiding local obstacles
                            const distToTarget = Math.sqrt(distToTargetSq) || 1;
                            desiredX = (-tdx / distToTarget) * unitSpeed;
                            desiredY = (-tdy / distToTarget) * unitSpeed;
                            isFormationSteering = true;
                        } else {
                            // While moving: strict formation steering
                            const formX = SQUAD_COM_X[squadId] + FormationOffsetX[i];
                            const formY = SQUAD_COM_Y[squadId] + FormationOffsetY[i];
                            const dx = formX - Transform.x[i];
                            const dy = formY - Transform.y[i];
                            const distToForm = Math.sqrt(dx * dx + dy * dy);
                            
                            let ffX = 0;
                            let ffY = 0;
                            if (col >= 0 && col < flowField.cols && row >= 0 && row < flowField.rows) {
                                const idx = row * flowField.cols + col;
                                ffX = flowField.flowFieldX[idx];
                                ffY = flowField.flowFieldY[idx];
                            }

                            // Blend flow field and formation pull
                            let dirX = ffX * 0.8;
                            let dirY = ffY * 0.8;
                            if (distToForm > 0) {
                                // Pull towards formation spot
                                const pullX = dx / distToForm;
                                const pullY = dy / distToForm;
                                const pullStrength = Math.min(1.0, distToForm / 50.0);
                                dirX += pullX * pullStrength * 1.5;
                                dirY += pullY * pullStrength * 1.5;
                            }
                            
                            const len = Math.sqrt(dirX * dirX + dirY * dirY);
                            if (len > 0) {
                                // Slow down if we are ahead of the pack
                                const speedMod = distToForm > 100 ? 0.5 : 1.0; 
                                desiredX = (dirX / len) * unitSpeed * speedMod;
                                desiredY = (dirY / len) * unitSpeed * speedMod;
                            }
                            isFormationSteering = true;
                        }
                    }
                    
                    if (!isFormationSteering && col >= 0 && col < flowField.cols && row >= 0 && row < flowField.rows) {
                        const idx = row * flowField.cols + col;
                        desiredX = flowField.flowFieldX[idx] * unitSpeed;
                        desiredY = flowField.flowFieldY[idx] * unitSpeed;
                    }
                }
            }
            
            if (t === 1 && (WorkerState[i] === 6 || WorkerState[i] === 7 || WorkerState[i] === 8)) {
                const targetId = WorkerTargetEntity[i];
                if (targetId >= 0 && targetId < MAX_ENTITIES && (Masks[targetId] & ComponentMask.Transform) !== 0) {
                    const dx = Transform.x[targetId] - Transform.x[i];
                    const dy = Transform.y[targetId] - Transform.y[i];
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist > 50) {
                        desiredX = (dx / dist) * unitSpeed;
                        desiredY = (dy / dist) * unitSpeed;
                    } else {
                        desiredX = 0; desiredY = 0;
                    }
                }
            }

            let sepX = 0;
            let sepY = 0;
            let count = 0;
            let attacking = false;

            let alignX = 0;
            let alignY = 0;
            let alignCount = 0;

            let cohX = 0;
            let cohY = 0;
            let cohCount = 0;

            const myX = Transform.x[i];
            const myY = Transform.y[i];
            // Exact circular spatial query rejects out-of-circle AABB corner buckets and precomputes distSq once.
            const nCount = queryGridCircleInto(ctx.grid, myX, myY, 120, neighborBuf, 0, 0, distSqBuf);

            let targetEnemy = -1;
            let bestTargetDistSq = Infinity;
            const canAcquireTarget = UnitStance[i] !== 2; // Not Passive
            const amIRanged = canAcquireTarget && (Combat.attackRange[i] > 30 || t === 4 || t === 22 || t === 23 || t === 5 || t === 10);

            // Single fused neighbor pass: enemy target acquisition + separation + ally alignment/cohesion
            for (let ni = 0; ni < nCount; ni++) {
                const neighborId = neighborBuf[ni];
                if (neighborId === i) continue;
                const nType = UnitType[neighborId];
                if (nType === 3) continue;

                const distSq = distSqBuf[ni];
                const nFac = Faction[neighborId];

                if (canAcquireTarget && nFac !== myFac) {
                    if (Combat.hp[neighborId] > 0 && (Masks[neighborId] & ComponentMask.Combat) !== 0) {
                        if ((amIRanged || isFlying || !isFlyingType(nType)) && distSq < bestTargetDistSq) {
                            bestTargetDistSq = distSq;
                            targetEnemy = neighborId;
                        }
                    }
                }

                const isNeighborFlying = nType === 24 || nType === 25;
                if (isFlying !== isNeighborFlying) continue; // Flyers don't collide with ground units

                if (distSq < SEPARATION_RADIUS_SQ && distSq > 0) {
                    const dx = myX - Transform.x[neighborId];
                    const dy = myY - Transform.y[neighborId];
                    const sepDistSq = dx * dx + dy * dy;
                    if (sepDistSq < SEPARATION_RADIUS_SQ && sepDistSq > 0) {
                        const dist = Math.sqrt(sepDistSq);
                        const weight = (SEPARATION_RADIUS - dist) / SEPARATION_RADIUS;
                        sepX += (dx / dist) * weight;
                        sepY += (dy / dist) * weight;
                        count++;
                    }
                }

                // Alignment and Cohesion for allies
                if (nFac === myFac && distSq < 10000 && distSq > 0) {
                    alignX += Velocity.x[neighborId];
                    alignY += Velocity.y[neighborId];
                    alignCount++;

                    cohX += Transform.x[neighborId];
                    cohY += Transform.y[neighborId];
                    cohCount++;
                }
            }

            if (targetEnemy !== -1 && (Masks[i] & ComponentMask.Combat) !== 0) {
                const atkRange = Combat.attackRange[i];
                if (bestTargetDistSq <= atkRange * atkRange) {
                    attacking = true;
                } else if (UnitStance[i] === 0) { // Aggressive chase
                    const dx = Transform.x[targetEnemy] - myX;
                    const dy = Transform.y[targetEnemy] - myY;
                    const chaseDistSq = dx * dx + dy * dy;
                    if (chaseDistSq <= atkRange * atkRange) {
                        attacking = true;
                    } else if (chaseDistSq > 0) {
                        const dist = Math.sqrt(chaseDistSq);
                        desiredX = (dx / dist) * unitSpeed;
                        desiredY = (dy / dist) * unitSpeed;
                    }
                }
            }

            if (count > 0) {
                sepX = (sepX / count) * unitSpeed * 1.5;
                sepY = (sepY / count) * unitSpeed * 1.5;
            }
            if (alignCount > 0) {
                alignX = alignX / alignCount;
                alignY = alignY / alignCount;
            }
            if (cohCount > 0) {
                cohX = cohX / cohCount;
                cohY = cohY / cohCount;
                
                // Vector towards center of mass
                const dx = cohX - myX;
                const dy = cohY - myY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > 0) {
                    cohX = (dx / dist) * unitSpeed;
                    cohY = (dy / dist) * unitSpeed;
                }
            }

            // Tactical Fallback Retreat Micro
            if (TacticalMicroState.fallbackTimer[i] > 0) {
                const base = myFac === 0 ? ctx.playerBase : ctx.enemyBase;
                const fdx = base.x - myX;
                const fdy = base.y - myY;
                const fDist = Math.hypot(fdx, fdy) || 1;
                const spd = unitSpeed * 1.15;
                Transform.x[i] += (fdx / fDist) * spd * ctx.dt;
                Transform.y[i] += (fdy / fDist) * spd * ctx.dt;
                Transform.rotation[i] = Math.atan2(fdy, fdx);
                continue;
            }

            // Tactical Ranged Kiting Micro
            if (TacticalMicroState.kiteTimer[i] > 0) {
                const spd = unitSpeed * 0.9;
                Transform.x[i] += TacticalMicroState.kiteDirX[i] * spd * ctx.dt;
                Transform.y[i] += TacticalMicroState.kiteDirY[i] * spd * ctx.dt;
                Transform.rotation[i] = Math.atan2(-TacticalMicroState.kiteDirY[i], -TacticalMicroState.kiteDirX[i]);
                continue;
            }

            const arrived = (desiredX === 0 && desiredY === 0);

            if (!attacking) {
                // Flocking + Boids column-to-line flanking fan-out
                let targetVx = desiredX;
                let targetVy = desiredY;
                
                if (!arrived) {
                    const isRangedUnit = (Masks[i] & ComponentMask.Combat) !== 0 && Combat.attackRange[i] > 65;
                    const fanOut = computeColumnToLineFanOut(
                        myX,
                        myY,
                        desiredX,
                        desiredY,
                        cohCount > 0 ? cohX : myX,
                        cohCount > 0 ? cohY : myY,
                        count,
                        i,
                        isRangedUnit,
                        unitSpeed,
                        FAN_OUT_SCRATCH
                    );
                    targetVx = desiredX * 0.62 + alignX * 0.12 + cohX * 0.26 + fanOut.x;
                    targetVy = desiredY * 0.62 + alignY * 0.12 + cohY * 0.26 + fanOut.y;
                }
                
                Velocity.x[i] = targetVx + sepX;
                Velocity.y[i] = targetVy + sepY;
                
                // Friction when arrived to prevent endless sliding
                if (arrived && count < 2) {
                    Velocity.x[i] *= 0.5;
                    Velocity.y[i] *= 0.5;
                }

                const vx = Velocity.x[i];
                const vy = Velocity.y[i];
                const speed = Math.sqrt(vx * vx + vy * vy);
                
                // Only move if speed is significant, reducing jittering
                if (speed > 5) {
                    const facName = myFac === 0 ? ctx.playerFaction : (myFac === 1 ? ctx.aiFaction : '');
                    let asymSpeedMult = 1.0;
                    let terrainSpeedMult = 1.0;
                    if (ctx.tileGrid && ctx.tileGrid.length > 0) {
                        const mapCols = ctx.tileGrid.length;
                        const mapRows = ctx.tileGrid[0]?.length ?? 1;
                        const tc = Math.max(0, Math.min(mapCols - 1, Math.floor(myX / 20)));
                        const tr = Math.max(0, Math.min(mapRows - 1, Math.floor(myY / 20)));
                        const tile = (ctx.tileGrid[tc]?.[tr] ?? TileType.Grass) as TileType;
                        const bIdx = tr * mapCols + tc;
                        const onBlight = Boolean(ctx.blightMap && bIdx >= 0 && bIdx < ctx.blightMap.length && ctx.blightMap[bIdx] === 1);
                        if (facName) {
                            ASYM_MOVE_CTX.factionName = facName;
                            ASYM_MOVE_CTX.tile = tile;
                            ASYM_MOVE_CTX.onBlight = onBlight;
                            ASYM_MOVE_CTX.isNight = ctx.darkness > 0.25;
                            asymSpeedMult = computeAsymmetricSpeedMultiplier(ASYM_MOVE_CTX);
                        }
                        const isAirOrNavalUnit = isFlyingType(t) || t === 24 || t === 25 || t === 50 || t === 47 || t === 48 || t === 49 || (t >= 56 && t <= 67);
                        if (!isAirOrNavalUnit) {
                            const elev = ctx.getElevationAt ? ctx.getElevationAt(myX, myY) : 1;
                            // Avoid double-stacking Blight speed if faction asymmetry already accounted for it
                            const effTile = (tile === TileType.Blight && onBlight && facName === 'Undead') ? TileType.Grass : tile;
                            terrainSpeedMult = computeTerrainTileModifiers(
                                effTile,
                                elev,
                                Boolean(ctx.isWaterFrozen),
                                facName || undefined,
                            ).speedMultiplier;
                        }
                    }
                    const stepSpeed = unitSpeed * Math.max(0.55, Math.min(1.45, asymSpeedMult * terrainSpeedMult));
                    Transform.x[i] += (vx / speed) * stepSpeed * ctx.dt;
                    Transform.y[i] += (vy / speed) * stepSpeed * ctx.dt;
                    
                    // Facing direction
                    Transform.rotation[i] = Math.atan2(vy, vx);

                    if (simulationRandom() < 0.1) {
                        ctx.spawnParticle(Transform.x[i], Transform.y[i] + 5, 0xaaaaaa, 2, 0.4, 0, 0);
                    }
                } else {
                    Velocity.x[i] = 0;
                    Velocity.y[i] = 0;
                }
            } else {
                Velocity.x[i] = sepX;
                Velocity.y[i] = sepY;
                const speed = Math.sqrt(sepX * sepX + sepY * sepY);
                if (speed > 5) {
                    Transform.x[i] += (sepX / speed) * unitSpeed * ctx.dt * 0.5;
                    Transform.y[i] += (sepY / speed) * unitSpeed * ctx.dt * 0.5;
                }
            }
        }
    }
    } finally {
        releaseDistSqBuffer();
        releaseQueryBuffer();
    }
}
