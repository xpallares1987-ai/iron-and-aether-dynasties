import { simulationRandom } from '../../core/DeterministicRandom';
import type { GameContext } from '../Systems';
import { Masks, ComponentMask, Transform, Velocity, Faction, UnitType, WorkerState, Squad, UnitStance, Patrol, Combat, MAX_ENTITIES, SquadTargetX, SquadTargetY, FormationOffsetX, FormationOffsetY, BuffType, BuffTimer, StatusEffects, WorkerTargetEntity, GarrisonedIn, TradeCaravanState, PetCompanionState, EspionageState, GlobalEspionageTech, TunnelBorerState, CityStates, WorldBossSlayerBuff, TacticalMicroState, TacticalCoverState, ActiveEntities, MaterializeTimer } from '../Components';
import { isStaticStructure, isFlyingType } from '../structureTypes';

// Flow field imports handled via ctx type assuming ctx has them. 
let currentMovementCtx: GameContext | null = null;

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

    // Centaur Clan Suzerain Perk: +15% Army Movement Speed (Plains Strider)
    if (CityStates.some(cs => cs.type === 'centaur' && cs.suzerain === factionId && !cs.isRazed)) {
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
    
    // Blizzard Weather Slow (-20% for ground non-naval units)
    if (weather === 'Blizzard' && t !== 24 && t !== 25 && t !== 50 && t !== 47 && t !== 48 && t !== 49 && t !== 56 && t !== 57 && t !== 58 && t !== 59 && t !== 60 && t !== 61 && t !== 62 && t !== 63 && t !== 64 && t !== 65 && t !== 66 && t !== 67) {
        baseSpeed *= 0.8;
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

    // Roguelike Boon: Swift March
    if (factionId === 0 && (currentMovementCtx as any)?.boonManager?.hasBoon('swift_march')) {
        const stacks = (currentMovementCtx as any).boonManager.getStack('swift_march');
        baseSpeed += 25 + 15 * (stacks - 1);
    }

    return baseSpeed;
}
const SEPARATION_RADIUS = 30;

export function movementSystem(ctx: GameContext) {
    currentMovementCtx = ctx;
    const activeMask = ComponentMask.Transform;
    const squadCoMX = new Float32Array(20);
    const squadCoMY = new Float32Array(20);
    const squadCount = new Int32Array(20);
    const squadMaxStraggle = new Float32Array(20);
    const activeCount = ActiveEntities.count;
    const dense = ActiveEntities.dense;

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            if (Squad[i] >= 0 && Squad[i] < 20) {
                squadCoMX[Squad[i]] += Transform.x[i];
                squadCoMY[Squad[i]] += Transform.y[i];
                squadCount[Squad[i]]++;
            }
        }
    }
    for (let s = 0; s < 20; s++) {
        if (squadCount[s] > 0) {
            squadCoMX[s] /= squadCount[s];
            squadCoMY[s] /= squadCount[s];
        }
    }
    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            if (Squad[i] >= 0 && Squad[i] < 20) {
                const sid = Squad[i];
                const formX = squadCoMX[sid] + FormationOffsetX[i];
                const formY = squadCoMY[sid] + FormationOffsetY[i];
                const distSq = (Transform.x[i] - formX)**2 + (Transform.y[i] - formY)**2;
                if (distSq > squadMaxStraggle[sid]) {
                    squadMaxStraggle[sid] = distSq;
                }
            }
        }
    }

    for (let k = 0; k < activeCount; k++) {
        const i = dense[k];
        if ((Masks[i] & activeMask) === activeMask) {
            const isProjectile = UnitType[i] === 3 || UnitType[i] === 14 || UnitType[i] === 55;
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

            const isPlayer = Faction[i] === 0;
            const t = UnitType[i];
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

            let flowField = null;
            if (UnitType[i] === 1) { // Worker
                let isMining = false;
                if (WorkerState[i] === 0 || WorkerState[i] === 2 || WorkerState[i] === 4) { 
                    const nodes = WorkerState[i] === 0 ? ctx.resourceNodes : (WorkerState[i] === 2 ? ctx.treeNodes : ctx.stoneNodes);
                    for (const node of nodes) {
                        const dx = Transform.x[i] - node.x;
                        const dy = Transform.y[i] - node.y;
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
            
            const isFlying = isFlyingType(UnitType[i]);
            const isNaval = UnitType[i] === 47 || UnitType[i] === 48 || UnitType[i] === 49;
            
            if (Patrol.active[i] === 1) {
                if (UnitStance[i] !== 1) { // If not Hold Position
                    const tx = Patrol.movingToTarget[i] === 1 ? Patrol.targetX[i] : Patrol.startX[i];
                    const ty = Patrol.movingToTarget[i] === 1 ? Patrol.targetY[i] : Patrol.startY[i];
                    
                    const dx = tx - Transform.x[i];
                    const dy = ty - Transform.y[i];
                    const distSq = dx * dx + dy * dy;
                    
                    if (distSq < 2500) { // arrived (50 distance)
                        Patrol.movingToTarget[i] = Patrol.movingToTarget[i] === 1 ? 0 : 1;
                    } else {
                        const dist = Math.sqrt(distSq);
                        desiredX = (dx / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction);
                        desiredY = (dy / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction);
                    }
                }
            } else if (UnitType[i] === 108 && TradeCaravanState.hasRoute[i] === 1) { // Automated Trade Caravan Shuttle
                const headingToTarget = TradeCaravanState.headingToTarget[i] === 1;
                const destX = headingToTarget ? TradeCaravanState.targetX[i] : TradeCaravanState.homeX[i];
                const destY = headingToTarget ? TradeCaravanState.targetY[i] : TradeCaravanState.homeY[i];

                const dx = destX - Transform.x[i];
                const dy = destY - Transform.y[i];
                const distSq = dx * dx + dy * dy;

                if (distSq <= 35 * 35) {
                    // Arrived at trade post! Award gold!
                    const goldYield = Math.max(50, Math.floor(TradeCaravanState.cargoValue[i]));
                    if (Faction[i] === 0) {
                        ctx.addResource(goldYield, 0);
                        ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 15, `+${goldYield} Gold (Trade)`, false, 0xfbbf24);
                        if (ctx.audio) ctx.audio.playSpatial('deposit', Transform.x[i], Transform.y[i], 0, 0);
                    } else if (Faction[i] === 1) {
                        ctx.addResourceAI(goldYield, 0);
                    }
                    // Flip direction to return or repeat
                    TradeCaravanState.headingToTarget[i] = headingToTarget ? 0 : 1;
                } else {
                    const dist = Math.sqrt(distSq);
                    const spd = getUnitSpeed(i, 108, ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                    desiredX = (dx / dist) * spd;
                    desiredY = (dy / dist) * spd;
                }
            } else if (PetCompanionState.bondedHeroId[i] !== -1 && Squad[i] === -1 && UnitStance[i] !== 1) { // Tethered Pet Companion Escort AI
                const heroId = PetCompanionState.bondedHeroId[i];
                if (Masks[heroId] !== 0 && Combat.hp[heroId] > 0) {
                    if (PetCompanionState.isMounted[heroId] === 1 && (UnitType[i] === 112 || UnitType[i] === 114)) {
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
                            let spd = getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                            if (dist > 350) spd *= 1.5; // Sprint to catch up when leashed far
                            desiredX = (dx / dist) * spd;
                            desiredY = (dy / dist) * spd;
                        }
                    }
                }
            } else if ((isFlying || isNaval) && UnitStance[i] !== 1) {
                let targetX = Transform.x[i];
                let targetY = Transform.y[i];
                if (Faction[i] === 0 && Squad[i] !== -1) {
                    targetX = SquadTargetX[Squad[i]];
                    targetY = SquadTargetY[Squad[i]];
                } else if (Faction[i] === 1) {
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
                    desiredX = (dx / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction);
                    desiredY = (dy / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction);
                }
            } else if (flowField && UnitStance[i] !== 1) { // If not Hold Position
                const col = Math.floor(Transform.x[i] / flowField.cellSize);
                const row = Math.floor(Transform.y[i] / flowField.cellSize);
                
                let isFormationSteering = false;
                const squadId = Squad[i];
                if (squadId >= 0 && squadId < 20) {
                    const targetX = SquadTargetX[squadId];
                    const targetY = SquadTargetY[squadId];
                    const distToTargetSq = (Transform.x[i] - targetX) ** 2 + (Transform.y[i] - targetY) ** 2;
                    
                    // If we are within 200 pixels of the squad target center, transition to terminal formation
                    if (distToTargetSq < 40000) {
                        const finalX = targetX + FormationOffsetX[i];
                        const finalY = targetY + FormationOffsetY[i];
                        const dx = finalX - Transform.x[i];
                        const dy = finalY - Transform.y[i];
                        const distSq = dx * dx + dy * dy;
                        if (distSq > 25) {
                            const dist = Math.sqrt(distSq);
                            desiredX = (dx / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                            desiredY = (dy / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                        } else {
                            desiredX = 0;
                            desiredY = 0;
                        }
                        isFormationSteering = true;
                    } else {
                        // While moving: strict formation steering
                        const formX = squadCoMX[squadId] + FormationOffsetX[i];
                        const formY = squadCoMY[squadId] + FormationOffsetY[i];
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
                            desiredX = (dirX / len) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather) * speedMod;
                            desiredY = (dirY / len) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather) * speedMod;
                        }
                        isFormationSteering = true;
                    }
                }
                
                if (!isFormationSteering && col >= 0 && col < flowField.cols && row >= 0 && row < flowField.rows) {
                    const idx = row * flowField.cols + col;
                    desiredX = flowField.flowFieldX[idx] * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                    desiredY = flowField.flowFieldY[idx] * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                }
            }
            
            if (UnitType[i] === 1 && (WorkerState[i] === 6 || WorkerState[i] === 7 || WorkerState[i] === 8)) {
                const targetId = WorkerTargetEntity[i];
                if (targetId >= 0 && targetId < MAX_ENTITIES && (Masks[targetId] & ComponentMask.Transform) !== 0) {
                    const dx = Transform.x[targetId] - Transform.x[i];
                    const dy = Transform.y[targetId] - Transform.y[i];
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist > 50) {
                        desiredX = (dx / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                        desiredY = (dy / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                    } else {
                        desiredX = 0; desiredY = 0;
                    }
                }
            }

            let sepX = 0;
            let sepY = 0;
            let count = 0;
            let attacking = false;

            const neighbors = ctx.grid.query(Transform.x[i], Transform.y[i], 120);
            
            // Check if we are attacking
            let targetEnemy = -1;
            let targetScore = -Infinity;
            if (UnitStance[i] !== 2) { // Not Passive
                for (const neighborId of neighbors) {
                    if (neighborId !== i && UnitType[neighborId] !== 3 && Faction[neighborId] !== Faction[i] && Combat.hp[neighborId] > 0 && (Masks[neighborId] & ComponentMask.Combat) !== 0) {
                        const isTargetFlying = isFlyingType(UnitType[neighborId]);
                        const amIRanged = Combat.attackRange[i] > 30 || UnitType[i] === 4 || UnitType[i] === 22 || UnitType[i] === 23 || UnitType[i] === 5 || UnitType[i] === 10;
                        if (isTargetFlying && !isFlying && !amIRanged) continue; // Melee cannot attack flyers
                        
                        const dx = Transform.x[i] - Transform.x[neighborId];
                        const dy = Transform.y[i] - Transform.y[neighborId];
                        const distSq = dx * dx + dy * dy;
                        let score = -distSq;
                        if (score > targetScore) {
                            targetScore = score;
                            targetEnemy = neighborId;
                        }
                    }
                }
            }

            if (targetEnemy !== -1 && (Masks[i] & ComponentMask.Combat) !== 0) {
                const dx = Transform.x[targetEnemy] - Transform.x[i];
                const dy = Transform.y[targetEnemy] - Transform.y[i];
                const distSq = dx * dx + dy * dy;
                if (distSq <= Combat.attackRange[i] * Combat.attackRange[i]) {
                    attacking = true;
                } else if (UnitStance[i] === 0) { // Aggressive chase
                    const dist = Math.sqrt(distSq);
                    desiredX = (dx / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction);
                    desiredY = (dy / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction);
                }
            }

            let alignX = 0;
            let alignY = 0;
            let alignCount = 0;
            
            let cohX = 0;
            let cohY = 0;
            let cohCount = 0;

            for (const neighborId of neighbors) {
                if (neighborId !== i && UnitType[neighborId] !== 3) {
                    const isNeighborFlying = UnitType[neighborId] === 24 || UnitType[neighborId] === 25;
                    if (isFlying !== isNeighborFlying) continue; // Flyers don't collide with ground units
                    
                    const dx = Transform.x[i] - Transform.x[neighborId];
                    const dy = Transform.y[i] - Transform.y[neighborId];
                    const distSq = dx * dx + dy * dy;
                    
                    if (distSq < SEPARATION_RADIUS * SEPARATION_RADIUS && distSq > 0) {
                        const dist = Math.sqrt(distSq);
                        const weight = (SEPARATION_RADIUS - dist) / SEPARATION_RADIUS;
                        sepX += (dx / dist) * weight;
                        sepY += (dy / dist) * weight;
                        count++;
                    }
                    
                    // Alignment and Cohesion for allies
                    if (Faction[neighborId] === Faction[i] && distSq < 10000 && distSq > 0) {
                        alignX += Velocity.x[neighborId];
                        alignY += Velocity.y[neighborId];
                        alignCount++;
                        
                        cohX += Transform.x[neighborId];
                        cohY += Transform.y[neighborId];
                        cohCount++;
                    }
                }
            }

            if (count > 0) {
                sepX = (sepX / count) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather) * 1.5;
                sepY = (sepY / count) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather) * 1.5;
            }
            if (alignCount > 0) {
                alignX = alignX / alignCount;
                alignY = alignY / alignCount;
            }
            if (cohCount > 0) {
                cohX = cohX / cohCount;
                cohY = cohY / cohCount;
                
                // Vector towards center of mass
                const dx = cohX - Transform.x[i];
                const dy = cohY - Transform.y[i];
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > 0) {
                    cohX = (dx / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                    cohY = (dy / dist) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather);
                }
            }

            // Tactical Fallback Retreat Micro
            if (TacticalMicroState.fallbackTimer[i] > 0) {
                const base = Faction[i] === 0 ? ctx.playerBase : ctx.enemyBase;
                const fdx = base.x - Transform.x[i];
                const fdy = base.y - Transform.y[i];
                const fDist = Math.hypot(fdx, fdy) || 1;
                const spd = getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather) * 1.15;
                Transform.x[i] += (fdx / fDist) * spd * ctx.dt;
                Transform.y[i] += (fdy / fDist) * spd * ctx.dt;
                Transform.rotation[i] = Math.atan2(fdy, fdx);
                continue;
            }

            // Tactical Ranged Kiting Micro
            if (TacticalMicroState.kiteTimer[i] > 0) {
                const spd = getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction, ctx.currentWeather) * 0.9;
                Transform.x[i] += TacticalMicroState.kiteDirX[i] * spd * ctx.dt;
                Transform.y[i] += TacticalMicroState.kiteDirY[i] * spd * ctx.dt;
                Transform.rotation[i] = Math.atan2(-TacticalMicroState.kiteDirY[i], -TacticalMicroState.kiteDirX[i]);
                continue;
            }

            const arrived = (desiredX === 0 && desiredY === 0);

            if (!attacking) {
                // Flocking blending
                let targetVx = desiredX;
                let targetVy = desiredY;
                
                if (!arrived) {
                    targetVx = desiredX * 0.6 + alignX * 0.1 + cohX * 0.3;
                    targetVy = desiredY * 0.6 + alignY * 0.1 + cohY * 0.3;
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
                    Transform.x[i] += (vx / speed) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction) * ctx.dt;
                    Transform.y[i] += (vy / speed) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction) * ctx.dt;
                    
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
                    Transform.x[i] += (sepX / speed) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction) * ctx.dt * 0.5;
                    Transform.y[i] += (sepY / speed) * getUnitSpeed(i, UnitType[i], ctx.darkness, Faction[i], ctx.playerFaction) * ctx.dt * 0.5;
                }
            }
        }
    }
}
