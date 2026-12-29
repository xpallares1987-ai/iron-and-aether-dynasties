import { simulationRandom } from '../../core/DeterministicRandom';
import { techFor } from '../../combat/TechState';
import type { GameContext } from '../Systems';
import { isTownHall } from '../structureTypes';
import { ActiveEntities, Masks, ComponentMask, Transform, UnitType, WorkerState, MineCooldown, CarryAmount, CarryType, Faction, MAX_ENTITIES, WorkerTargetEntity, ConstructionProgress, ConstructionAutoBuild, ConstructionTime, Combat, GarrisonedIn, Selected, Render, MaterializeTimer } from '../Components';
import { builderEffort, progressGain } from '../../economy/ConstructionRules';
import { acquireEntityBuffer, releaseEntityBuffer, snapshotActiveEntitiesInto } from '../EntityPool';
import {
    harvestFromNode,
    findNearestActiveNode,
    type ResourceNode,
    type ResourceNodeKind,
} from '../../economy/ResourceNodes';

// Pooled typed-array scratch buffers for WorkerSystem (zero per-tick heap allocations).
const TOWN_HALLS_BUF = new Int32Array(MAX_ENTITIES);
const HOUSED_BUILDERS = new Uint16Array(MAX_ENTITIES);
const DIRTY_SITES = new Int32Array(MAX_ENTITIES);

/**
 * Puts a builder housed in `site` back into the world, on a ring around the site
 * (slot `k` of `n`), and leaves it idle.
 */
function releaseBuilder(id: number, site: number, k: number, n: number): void {
    const angle = (k / Math.max(1, n)) * Math.PI * 2;
    const r = Math.max(20, Render.radius[site]) + 14;
    Transform.x[id] = Transform.x[site] + Math.cos(angle) * r;
    Transform.y[id] = Transform.y[site] + Math.sin(angle) * r;
    Transform.prevX[id] = Transform.x[id];
    Transform.prevY[id] = Transform.y[id];
    GarrisonedIn[id] = -1;
    WorkerState[id] = 0;
    WorkerTargetEntity[id] = -1;
}

/** Releases every builder housed in `site`, in id order (deterministic, zero allocations). */
function releaseAllBuilders(site: number): void {
    const ids = acquireEntityBuffer();
    try {
        let len = 0;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const j = dense[k];
            if (GarrisonedIn[j] === site && WorkerState[j] === 6 && (Masks[j] & ComponentMask.Transform) !== 0) {
                // Insertion sort into ids[0..len] so builders are released in deterministic ID order.
                let pos = len;
                while (pos > 0 && ids[pos - 1] > j) {
                    ids[pos] = ids[pos - 1];
                    pos--;
                }
                ids[pos] = j;
                len++;
            }
        }
        for (let k = 0; k < len; k++) releaseBuilder(ids[k], site, k, len);
    } finally {
        releaseEntityBuffer();
    }
}

export function workerSystem(ctx: GameContext) {
    const activeMask = ComponentMask.Transform;
    // Pooled Int32Array snapshot: possessing a tree/corpse can create/destroy entities mid-pass.
    const activeIds = acquireEntityBuffer();
    let dirtySiteCount = 0;
    try {
    const activeCount = snapshotActiveEntitiesInto(activeIds);

    // Pre-collect friendly/enemy Town Halls once per tick (zero allocations).
    let townHallCount = 0;
    for (let k = 0; k < activeCount; k++) {
        const j = activeIds[k];
        if ((Masks[j] & ComponentMask.Faction) !== 0 && isTownHall(UnitType[j])) {
            TOWN_HALLS_BUF[townHallCount++] = j;
        }
    }

    for (let k = 0; k < activeCount; k++) {
        const i = activeIds[k];
        if ((Masks[i] & activeMask) === activeMask) {
            if ((UnitType[i] === 1 || UnitType[i] === 102) && MaterializeTimer[i] <= 0) { // Worker or Gearling Shredder (ready)
                const isShredder = UnitType[i] === 102;
                const isPlayer = Faction[i] === 0;
                if (WorkerState[i] === 0 || WorkerState[i] === 2 || WorkerState[i] === 4) { 
                    const nodes = (WorkerState[i] === 0 ? ctx.resourceNodes : (WorkerState[i] === 2 ? ctx.treeNodes : ctx.stoneNodes)) as ResourceNode[];
                    const carryType = WorkerState[i] === 0 ? 0 : (WorkerState[i] === 2 ? 1 : 2);
                    const nodeKind: ResourceNodeKind = carryType === 0 ? 'gold' : (carryType === 1 ? 'wood' : 'stone');
                    
                    for (const node of nodes) {
                        if (node.depleted || (typeof node.amount === 'number' && node.amount <= 0)) continue;
                        const dx = Transform.x[i] - node.x;
                        const dy = Transform.y[i] - node.y;
                        if (dx * dx + dy * dy < 400) { 
                            MineCooldown[i] += ctx.dt;
                            if (MineCooldown[i] > (isShredder ? 0.6 : 1.0)) { 
                                MineCooldown[i] = 0;
                                const isWood = carryType === 1;
                                const isGold = carryType === 0;
                                const isNightElf = (isPlayer && ctx.playerFaction === 'NightElves') || (!isPlayer && ctx.aiFaction === 'NightElves');
                                
                                const hasLumberMill = isWood && ctx.hasBuilding(30, Faction[i]);
                                const hasGoldMine = isGold && ctx.hasBuilding(31, Faction[i]);
                                const techBonus = techFor(ctx.tech, Faction[i]).ImprovedHarvesting ? 1 : 0;
                                const buffed = hasLumberMill || hasGoldMine;
                                
                                ctx.audio.playSpatial('mine', Transform.x[i], Transform.y[i], (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
                                
                                const midasBonus = (isPlayer && (ctx as any).boonManager?.hasBoon('midas_extraction')) ? (ctx as any).boonManager.getStack('midas_extraction') : 0;
                                const requestedStep = (isNightElf && isWood && !isShredder)
                                    ? ((buffed ? 2 : 1) + techBonus)
                                    : (isShredder ? 50 : ((buffed ? 2 : 1) + techBonus + midasBonus));

                                const res = harvestFromNode(node, nodeKind, requestedStep);
                                const kindLabel = nodeKind === 'gold' ? 'Gold Mine' : (nodeKind === 'wood' ? 'Timber Grove' : 'Stone Quarry');

                                if (isPlayer && res.justCrossedLow) {
                                    ctx.spawnDamageText(node.x, node.y - 26, `${kindLabel} Low!`, false, 0xf59e0b);
                                    ctx.onResourceAlert?.(`${kindLabel} running low (${Math.round(res.remaining)} left)`, node.x, node.y);
                                }
                                if (res.justDepleted) {
                                    if (isPlayer) {
                                        ctx.spawnDamageText(node.x, node.y - 26, `${kindLabel} Depleted!`, true, 0xef4444);
                                        ctx.onResourceAlert?.(`${kindLabel} depleted — workers relocating`, node.x, node.y);
                                    }
                                    // Auto-transfer worker toward nearest active node of the same resource
                                    const nextNode = findNearestActiveNode(nodes, node.x, node.y, node);
                                    if (nextNode) {
                                        Transform.x[i] += Math.sign(nextNode.x - Transform.x[i]) * 2;
                                        Transform.y[i] += Math.sign(nextNode.y - Transform.y[i]) * 2;
                                    }
                                }

                                if (res.harvested > 0) {
                                    if (isNightElf && isWood && !isShredder) {
                                        // Wisps passively stream lumber directly into the bank without returning!
                                        if (isPlayer) {
                                            ctx.addResource(res.harvested, 1);
                                            ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 14, `+${res.harvested} Wood`, false, 0x4ade80);
                                        } else {
                                            ctx.addResourceAI(res.harvested, 1);
                                        }
                                        ctx.onUnitResourceGathered?.(i, UnitType[i], Faction[i], res.harvested);
                                    } else {
                                        CarryAmount[i] += res.harvested;
                                        const carryLimit = isShredder ? 200 : ((buffed ? 20 : 10) + (techBonus * 10) + (midasBonus * 5));
                                        if (CarryAmount[i] >= carryLimit || res.justDepleted) {
                                            WorkerState[i] = WorkerState[i] === 0 ? 1 : (WorkerState[i] === 2 ? 3 : 5);
                                            CarryType[i] = carryType;
                                        }
                                    }
                                }
                            }
                            break;
                        }
                    }
                } else if (WorkerState[i] === 1 || WorkerState[i] === 3 || WorkerState[i] === 5) { 
                    // Find nearest friendly base (Tier 1, 2, or 3 Town Hall/Castle)
                    let nearestBaseSq = Infinity;
                    const fac = Faction[i];
                    const wx = Transform.x[i];
                    const wy = Transform.y[i];
                    for (let t = 0; t < townHallCount; t++) {
                        const j = TOWN_HALLS_BUF[t];
                        if (Faction[j] === fac && (Masks[j] & ComponentMask.Faction) !== 0) {
                            const dx = wx - Transform.x[j];
                            const dy = wy - Transform.y[j];
                            const dSq = dx * dx + dy * dy;
                            if (dSq < nearestBaseSq) {
                                nearestBaseSq = dSq;
                            }
                        }
                    }

                    if (nearestBaseSq < 2500) { 
                        const depositedAmount = CarryAmount[i];
                        if (isPlayer) {
                            const amount = depositedAmount;
                            const carryType = CarryType[i];
                            ctx.addResource(amount, carryType);
                            ctx.audio.playSpatial('deposit', Transform.x[i], Transform.y[i], (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale, (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale);
                            if (amount > 0) {
                                const label = carryType === 0 ? `+${amount} Gold` : carryType === 1 ? `+${amount} Wood` : `+${amount} Stone`;
                                const color = carryType === 0 ? 0xfbbf24 : carryType === 1 ? 0x4ade80 : 0xcbd5e1;
                                ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 18, label, false, color);
                            }
                        } else {
                            ctx.addResourceAI(depositedAmount, CarryType[i]);
                        }
                        if (depositedAmount > 0) {
                            ctx.onUnitResourceGathered?.(i, UnitType[i], Faction[i], depositedAmount);
                        }
                        CarryAmount[i] = 0;
                        WorkerState[i] = CarryType[i] === 0 ? 0 : (CarryType[i] === 1 ? 2 : 4);
                    }
                } else if (WorkerState[i] === 6) { // Building: walk to the site, move in, work from inside
                    const target = WorkerTargetEntity[i];
                    if (target >= 0 && target < MAX_ENTITIES && (Masks[target] & ComponentMask.Transform) !== 0 && ConstructionProgress[target] > 0) {
                        if (GarrisonedIn[i] !== target) {
                            const dx = Transform.x[i] - Transform.x[target];
                            const dy = Transform.y[i] - Transform.y[target];
                            if (GarrisonedIn[i] === -1 && dx * dx + dy * dy < 6400) { // Within 80px: housed inside the site
                                GarrisonedIn[i] = target;
                                Selected[i] = 0;
                            }
                        }
                        if (GarrisonedIn[i] === target) {
                            if (HOUSED_BUILDERS[target] === 0) {
                                DIRTY_SITES[dirtySiteCount++] = target;
                            }
                            HOUSED_BUILDERS[target]++;
                        }
                    } else {
                        if (target >= 0 && target < MAX_ENTITIES && GarrisonedIn[i] === target) releaseBuilder(i, target, 0, 1);
                        WorkerState[i] = 0; // Target is gone or finished, go idle
                        WorkerTargetEntity[i] = -1;
                    }
                } else if (WorkerState[i] === 7) { // Moving to Entangle Mine
                    const target = WorkerTargetEntity[i];
                    if (target >= 0 && target < MAX_ENTITIES && (Masks[target] & ComponentMask.Transform) !== 0) {
                        const dx = Transform.x[i] - Transform.x[target];
                        const dy = Transform.y[i] - Transform.y[target];
                        if (dx * dx + dy * dy < 6400) { // Within 80px
                            if (CarryAmount[target] < 5) { // Max 5 wisps
                                CarryAmount[target]++;
                                Combat.hp[i] = 0; // Consume Wisp
                            } else {
                                WorkerState[i] = 0; // Mine full, go back to idle
                                WorkerTargetEntity[i] = -1;
                            }
                        }
                    } else {
                        WorkerState[i] = 0;
                        WorkerTargetEntity[i] = -1;
                    }
                } else if (WorkerState[i] === 8) { // Possessing
                    const target = WorkerTargetEntity[i];
                    if (target >= 0 && target < MAX_ENTITIES && (Masks[target] & ComponentMask.Transform) !== 0) {
                        const dx = Transform.x[i] - Transform.x[target];
                        const dy = Transform.y[i] - Transform.y[target];
                        if (dx * dx + dy * dy < 6400) { // Within 80px
                            MineCooldown[i] += ctx.dt;
                            ctx.spawnParticle(Transform.x[i], Transform.y[i], 0x14532d, 3, 0.5, (simulationRandom()-0.5)*50, -20);
                            
                            if (MineCooldown[i] > 1.0) { // Take 1 second to possess
                                const targetType = CarryType[i]; // 0=Tree, 1=Stone, 2=Corpse
                                Combat.hp[i] = 0; // Consume Sprite
                                
                                if (targetType === 0) { // Tree
                                    for (const node of ctx.treeNodes) {
                                        if (node.x === Transform.x[target] && node.y === Transform.y[target]) {
                                            node.x = -1000; node.y = -1000; break;
                                        }
                                    }
                                    // Spawn Treant (Moonstalker 41) or Thorn-Weaver (Archer 42)
                                    let spawnType = 41; // Basic Treant (using Moonstalker stats)
                                    const curCount = ActiveEntities.count;
                                    const curDense = ActiveEntities.dense;
                                    for (let m = 0; m < curCount; m++) {
                                        const j = curDense[m];
                                        if ((Masks[j] & ComponentMask.Transform) !== 0 && UnitType[j] === 5 && Faction[j] === Faction[i]) { // Barracks = Thorn Shrine
                                            if (Math.hypot(Transform.x[j] - Transform.x[target], Transform.y[j] - Transform.y[target]) < 400) {
                                                spawnType = 42; break; // Thorn-Weaver (Archer)
                                            }
                                        }
                                    }
                                    ctx.spawnSylvanUnit(spawnType, Faction[i], Transform.x[target], Transform.y[target]);
                                } else if (targetType === 1) { // Stone
                                    for (const node of ctx.stoneNodes) {
                                        if (node.x === Transform.x[target] && node.y === Transform.y[target]) {
                                            node.x = -1000; node.y = -1000; break;
                                        }
                                    }
                                    ctx.spawnSylvanUnit(43, Faction[i], Transform.x[target], Transform.y[target]); // Golem (Briarkin)
                                } else if (targetType === 2) { // Corpse
                                    let closestCorpse = -1;
                                    let minDist = Infinity;
                                    const curCount = ActiveEntities.count;
                                    const curDense = ActiveEntities.dense;
                                    for (let m = 0; m < curCount; m++) {
                                        const j = curDense[m];
                                        if ((Masks[j] & ComponentMask.Transform) !== 0 && UnitType[j] === 38) {
                                            const d = Math.hypot(Transform.x[j] - Transform.x[target], Transform.y[j] - Transform.y[target]);
                                            if (d < minDist) { minDist = d; closestCorpse = j; }
                                        }
                                    }
                                    if (closestCorpse !== -1) ctx.destroyEntity(closestCorpse);
                                    ctx.spawnSylvanUnit(44, Faction[i], Transform.x[target], Transform.y[target]); // Fungal Spore (Glaive)
                                }
                                ctx.destroyEntity(target);
                            }
                        }
                    } else {
                        WorkerState[i] = 0;
                        WorkerTargetEntity[i] = -1;
                    }
                } else if (WorkerState[i] === 9) { // Repairing
                    const target = WorkerTargetEntity[i];
                    if (target >= 0 && target < MAX_ENTITIES && (Masks[target] & ComponentMask.Combat) !== 0) {
                        const dx = Transform.x[i] - Transform.x[target];
                        const dy = Transform.y[i] - Transform.y[target];
                        if (dx * dx + dy * dy < 6400) { // Within 80px
                            if (Combat.hp[target] < Combat.maxHp[target]) {
                                const repairSpeed = 35 * ctx.dt; // 35 HP per second
                                Combat.hp[target] = Math.min(Combat.maxHp[target], Combat.hp[target] + repairSpeed);
                                
                                if (simulationRandom() < 0.25) {
                                    ctx.spawnParticle(Transform.x[target] + (simulationRandom() - 0.5) * 20, Transform.y[target] + (simulationRandom() - 0.5) * 20, 0xffd700, 2, 0.4, (simulationRandom() - 0.5) * 40, -30);
                                    const camX = (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale;
                                    const camY = (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale;
                                    if (ctx.audio.playConstructionClick) {
                                        ctx.audio.playConstructionClick('build_hammer', Transform.x[i], Transform.y[i], camX, camY);
                                    } else {
                                        ctx.audio.playSpatial('build', Transform.x[i], Transform.y[i], camX, camY);
                                    }
                                }
                            } else {
                                // Fully repaired!
                                WorkerState[i] = 0;
                                WorkerTargetEntity[i] = -1;
                                ctx.spawnDamageText(Transform.x[target], Transform.y[target] - 20, 'Repaired!', false, 0x22c55e);
                            }
                        }
                    } else {
                        WorkerState[i] = 0;
                        WorkerTargetEntity[i] = -1;
                    }
                }
            }
        }
    }

    // Auto-build logic for Undead and Verdant Wardens, and Rooted Mine Gold Generation
    const buildCount = ActiveEntities.count;
    const buildDense = ActiveEntities.dense;
    for (let k = 0; k < buildCount; k++) {
        const i = buildDense[k];
        if ((Masks[i] & ComponentMask.Transform) !== 0) {
            
            // Rooted Gold Mine Passive Gold Generation
            if (UnitType[i] === 39 && ConstructionProgress[i] === 0) {
                MineCooldown[i] += ctx.dt;
                if (MineCooldown[i] > 1.0) {
                    MineCooldown[i] = 0;
                    const loadedWisps = CarryAmount[i]; // Number of wisps inside
                    if (loadedWisps > 0) {
                        const isPlayer = Faction[i] === 0;
                        if (isPlayer) {
                            ctx.addResource(loadedWisps, 0); // 1 gold per wisp per second
                            ctx.spawnDamageText(Transform.x[i], Transform.y[i] - 24, `+${loadedWisps} Gold`, false, 0xfbbf24);
                        } else {
                            ctx.addResourceAI(loadedWisps, 0);
                        }
                        ctx.onUnitResourceGathered?.(i, UnitType[i], Faction[i], loadedWisps);
                        
                        // Particle effect to show it's active
                        ctx.spawnParticle(Transform.x[i], Transform.y[i], 0xffd700, 2, 0.3, 0, -30);
                    }
                }
            }
            
            if (ConstructionProgress[i] > 0) {
                const isNightElf = (Faction[i] === 0 && ctx.playerFaction === 'NightElves') || (Faction[i] === 1 && ctx.aiFaction === 'NightElves');
                const isUndead = (Faction[i] === 0 && ctx.playerFaction === 'Undead') || (Faction[i] === 1 && ctx.aiFaction === 'Undead');
                const builders = HOUSED_BUILDERS[i];
                const autoBuild = ConstructionAutoBuild[i] === 1 || isNightElf || isUndead;
                const effort = builderEffort(builders) + (autoBuild ? 1 : 0);

                if (effort > 0) {
                    const before = ConstructionProgress[i];
                    const after = Math.min(100, before + progressGain(effort, ConstructionTime[i], ctx.dt));
                    ConstructionProgress[i] = after;
                    const hpGain = Combat.maxHp[i] * (after - before) / 100;
                    Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + hpGain);

                    if (simulationRandom() < 0.1 + 0.05 * builders) {
                        const color = isUndead ? 0x8a2be2 : (isNightElf ? 0x00ff00 : 0xaaaaaa);
                        ctx.spawnParticle(Transform.x[i] + (simulationRandom() - 0.5) * 30, Transform.y[i], color, 3, 0.5, (simulationRandom() - 0.5) * 50, -20);
                    }
                    if (builders > 0 && simulationRandom() < 0.02 * builders) {
                        const camX = (-ctx.camera.x + window.innerWidth / 2) / ctx.camera.scale;
                        const camY = (-ctx.camera.y + window.innerHeight / 2) / ctx.camera.scale;
                        if (ctx.audio.playConstructionClick) {
                            ctx.audio.playConstructionClick('build_hammer', Transform.x[i], Transform.y[i], camX, camY);
                        } else {
                            ctx.audio.playSpatial('build', Transform.x[i], Transform.y[i], camX, camY);
                        }
                    }

                    if (after >= 100) {
                        ConstructionProgress[i] = 0; // Finished!
                        ConstructionAutoBuild[i] = 0;
                        releaseAllBuilders(i);
                        ctx.onBuildingComplete?.(i);
                    }
                }
            }
        }
    }
    } finally {
        for (let d = 0; d < dirtySiteCount; d++) {
            HOUSED_BUILDERS[DIRTY_SITES[d]] = 0;
        }
        releaseEntityBuffer();
    }
}
