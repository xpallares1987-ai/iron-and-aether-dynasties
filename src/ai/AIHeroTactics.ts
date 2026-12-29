import { simulationRandom } from '../core/DeterministicRandom';
import {
    Combat,
    ComponentMask,
    Faction,
    HeroCooldowns,
    HeroProgression,
    HeroRunes,
    HitFlashTimer,
    Masks,
    ObeliskState,
    PetCompanionState,
    RelicVaultState,
    Squad,
    SquadTargetX,
    SquadTargetY,
    TacticalMicroState,
    Transform,
    UnitType,
    snapshotActiveEntities,
} from '../ecs/Components';
import { beginConstruction } from '../economy/Construction';
import { buildTimeSeconds } from '../economy/ConstructionRules';
import { materialize } from '../economy/Materialize';
import type { Game } from '../Game';
import type { BuildSpotPoint } from './AIBuildPlacement';
import type { AIDifficultyLevel } from './AIDifficulty';
import type { AIPersonalityId } from './AIPersonality';

export interface HeroRetreatThresholds {
    enabled: boolean;
    triggerHpRatio: number;
    recoverHpRatio: number;
}

export interface HeroRetreatDecision {
    shouldRetreat: boolean;
    shouldUsePotion: boolean;
    hpRatio: number;
}

/**
 * Returns hero retreat hysteresis thresholds scaled by difficulty and personality.
 * Easy AI skips micro retreat; Hard/Brutal preserve heroes aggressively.
 */
export function getHeroRetreatThresholds(
    difficulty: AIDifficultyLevel,
    personality: AIPersonalityId
): HeroRetreatThresholds {
    if (difficulty === 'Easy') {
        return { enabled: false, triggerHpRatio: 0, recoverHpRatio: 0 };
    }

    let trigger = difficulty === 'Medium' ? 0.30 : difficulty === 'Hard' ? 0.38 : 0.44;
    let recover = difficulty === 'Medium' ? 0.68 : difficulty === 'Hard' ? 0.74 : 0.80;

    if (personality === 'turtle') {
        trigger += 0.05;
        recover += 0.04;
    } else if (personality === 'rusher') {
        trigger -= 0.04;
        recover -= 0.04;
    }

    return {
        enabled: true,
        triggerHpRatio: Math.max(0.22, Math.min(0.55, trigger)),
        recoverHpRatio: Math.max(0.55, Math.min(0.90, recover)),
    };
}

/**
 * Pure hysteresis state machine for AI Hero retreat micro.
 * Once a hero enters retreat (< triggerHpRatio), it stays retreating until healed
 * above recoverHpRatio so it does not oscillate in and out of combat.
 */
export function evaluateHeroRetreatState(params: {
    hp: number;
    maxHp: number;
    currentlyRetreating: boolean;
    difficulty: AIDifficultyLevel;
    personality: AIPersonalityId;
}): HeroRetreatDecision {
    const maxHp = Math.max(1, params.maxHp);
    const hpRatio = Math.max(0, Math.min(1, params.hp / maxHp));
    const thresholds = getHeroRetreatThresholds(params.difficulty, params.personality);

    const shouldUsePotion = hpRatio > 0 && hpRatio < 0.38;

    if (!thresholds.enabled || params.hp <= 0) {
        return { shouldRetreat: false, shouldUsePotion, hpRatio };
    }

    if (params.currentlyRetreating) {
        return {
            shouldRetreat: hpRatio < thresholds.recoverHpRatio,
            shouldUsePotion,
            hpRatio,
        };
    }

    return {
        shouldRetreat: hpRatio < thresholds.triggerHpRatio,
        shouldUsePotion,
        hpRatio,
    };
}

/**
 * Picks the nearest safe allied anchor (Tower or Town Hall) for a retreating hero.
 */
export function findNearestSafeAnchor(
    heroX: number,
    heroY: number,
    anchors: readonly { x: number; y: number }[],
    fallbackBase: { x: number; y: number }
): { x: number; y: number } {
    if (anchors.length === 0) return fallbackBase;
    let best = anchors[0];
    let bestDistSq = (best.x - heroX) ** 2 + (best.y - heroY) ** 2;
    for (let i = 1; i < anchors.length; i++) {
        const dSq = (anchors[i].x - heroX) ** 2 + (anchors[i].y - heroY) ** 2;
        if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = anchors[i];
        }
    }
    return best;
}

export interface AIHeroTacticsContext {
    game: Game;
    myFactionId: number;
    myFactionName: string;
    myBase: { x: number; y: number };
    theirBase: { x: number; y: number };
    myBaseId: number;
    necroId: number;
    targetId: number;
    enemyTotalHP: number;
    myTowers: readonly { x: number; y: number }[];
    obeliskSquadId: number;
    mainSquadId: number;
    difficulty: AIDifficultyLevel;
    personality: AIPersonalityId;
    retreatingHeroIds: Set<number>;
    getGold: () => number;
    setGold: (v: number) => void;
    getWood: () => number;
    setWood: (v: number) => void;
    getStone: () => number;
    setStone: (v: number) => void;
    collectOccupied: () => BuildSpotPoint[];
    findSafeSpot: (
        originX: number,
        originY: number,
        minRadius: number,
        maxRadius: number,
        occupied: BuildSpotPoint[],
        options?: { minClearance?: number }
    ) => BuildSpotPoint | null;
}

export interface AIHeroTacticsResult {
    heroId: number;
    heroRetreating: boolean;
}

/**
 * Runs AI Hero & Necromancer tactical logic:
 * - Necromancer Dark Mending, Death Coil, Raise Giant Zombie
 * - Hero skill leveling, potion usage, rune socketing, pet bonding, Ascendancy
 * - Smart Hero Retreat & Regroup Micro when wounded
 * - Obelisk contesting/miracles, Altar revival, Relic Vault deposit/activation
 */
export function updateAIHeroTactics(ctx: AIHeroTacticsContext): AIHeroTacticsResult {
    const { game, myFactionId, myBaseId, necroId, targetId, enemyTotalHP } = ctx;

    // 1. Necromancer AI Ability Logic
    if (necroId !== -1) {
        if (myBaseId !== -1 && Combat.hp[myBaseId] < Combat.maxHp[myBaseId]) {
            if (HeroCooldowns.darkMending[necroId] <= 0) {
                HeroCooldowns.darkMending[necroId] = 15;
                const healAmount = 1000;
                Combat.hp[myBaseId] = Math.min(Combat.maxHp[myBaseId], Combat.hp[myBaseId] + healAmount);
                game.audio.playHeroSpellSound('DeathCoil', Transform.x[myBaseId], Transform.y[myBaseId], game.camera.x, game.camera.y);
                game.renderManager.spawnDamageText(Transform.x[myBaseId], Transform.y[myBaseId], healAmount, false, 0x00ff00);
                game.effectManager.addBeam(Transform.x[myBaseId], Transform.y[myBaseId] - 80, Transform.x[myBaseId], Transform.y[myBaseId], 0x22c55e, 0xffffff, 0.5, 20);
                game.effectManager.addShockwave(Transform.x[myBaseId], Transform.y[myBaseId], 80, 0x22c55e, 0.4, 3, 0.2);
                for (let p = 0; p < 20; p++) {
                    game.combatManager.spawnParticle(Transform.x[myBaseId], Transform.y[myBaseId], 0x00ff00, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
                }
            }
        }
        if (HeroCooldowns.deathCoil[necroId] <= 0 && targetId !== -1) {
            const nx = Transform.x[necroId];
            const ny = Transform.y[necroId];
            const tx = Transform.x[targetId];
            const ty = Transform.y[targetId];
            const dx = tx - nx;
            const dy = ty - ny;
            if (dx * dx + dy * dy < 250 * 250) {
                HeroCooldowns.deathCoil[necroId] = 30;
                game.audio.playHeroSpellSound('DeathCoil', nx, ny, game.camera.x, game.camera.y);
                game.effectManager.addSpellProjectile(nx, ny, tx, ty, 450, 0x22c55e, 0x9333ea, 7, () => {
                    if (Masks[targetId] !== 0) {
                        Combat.hp[targetId] -= 200;
                        HitFlashTimer[targetId] = 0.2;
                        game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId], 200, true);
                        game.effectManager.addShockwave(Transform.x[targetId], Transform.y[targetId], 50, 0x22c55e, 0.4, 3, 0.2);
                        game.audio.playSpatial('hit', Transform.x[targetId], Transform.y[targetId], 0, 0);
                        for (let p = 0; p < 15; p++) {
                            game.combatManager.spawnParticle(Transform.x[targetId], Transform.y[targetId], 0x00ff00, 4, 0.8, (simulationRandom() - 0.5) * 150, (simulationRandom() - 0.5) * 150);
                        }
                        if (Combat.hp[targetId] < 0) Combat.hp[targetId] = 0;
                    }
                });
            }
        }
        if (HeroCooldowns.raiseGiantZombie[necroId] <= 0) {
            HeroCooldowns.raiseGiantZombie[necroId] = 60;
            const zx = Transform.x[necroId];
            const zy = Transform.y[necroId] + 30;
            materialize(game.combatManager.spawnGiantZombie(myFactionId, zx, zy), 'reinforcement');
            game.audio.playHeroSpellSound('AnimateDead', zx, zy, game.camera.x, game.camera.y);
            game.effectManager.addMagicRune(zx, zy, 45, 0x9333ea, 'skull', 1.5);
            game.effectManager.addShockwave(zx, zy, 60, 0x9333ea, 0.5, 4, 0.25);
            for (let p = 0; p < 20; p++) {
                game.combatManager.spawnParticle(zx, zy, 0x8a2be2, 5, 1.2, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
            }
        }
    }

    // 2. Locate living AI Hero
    let myHeroId = -1;
    const active = snapshotActiveEntities();
    for (let idx = 0; idx < active.length; idx++) {
        const i = active[idx];
        if ((Masks[i] & ComponentMask.Hero) !== 0 && Faction[i] === myFactionId && Combat.hp[i] > 0) {
            myHeroId = i;
            break;
        }
    }

    let heroRetreating = false;

    if (myHeroId !== -1) {
        // 2a. Auto-level skill points
        if (HeroProgression.skillPoints[myHeroId] > 0) {
            if (game.heroManager.canLearnSkill(myHeroId, 4)) {
                game.heroManager.learnSkill(myHeroId, 4);
            } else if (game.heroManager.canLearnSkill(myHeroId, 1)) {
                game.heroManager.learnSkill(myHeroId, 1);
            } else if (game.heroManager.canLearnSkill(myHeroId, 2)) {
                game.heroManager.learnSkill(myHeroId, 2);
            } else if (game.heroManager.canLearnSkill(myHeroId, 3)) {
                game.heroManager.learnSkill(myHeroId, 3);
            }
        }

        // 2b. Smart Hero Retreat & Potion Micro
        const retreatDecision = evaluateHeroRetreatState({
            hp: Combat.hp[myHeroId],
            maxHp: Combat.maxHp[myHeroId],
            currentlyRetreating: ctx.retreatingHeroIds.has(myHeroId),
            difficulty: ctx.difficulty,
            personality: ctx.personality,
        });

        if (retreatDecision.shouldUsePotion) {
            const inv = game.heroManager.getInventory(myHeroId);
            for (let sIdx = 0; sIdx < 6; sIdx++) {
                const slot = inv[sIdx];
                if (slot && (slot.itemId === 'potion_health' || slot.itemId === 'scroll_healing') && slot.cooldownTimer <= 0) {
                    game.heroManager.useItem(myHeroId, sIdx);
                    break;
                }
            }
        }

        if (retreatDecision.shouldRetreat) {
            ctx.retreatingHeroIds.add(myHeroId);
            heroRetreating = true;
            const hx = Transform.x[myHeroId];
            const hy = Transform.y[myHeroId];
            const safeAnchor = findNearestSafeAnchor(hx, hy, ctx.myTowers, ctx.myBase);
            const distToSafeSq = (safeAnchor.x - hx) ** 2 + (safeAnchor.y - hy) ** 2;
            // Disengage using TacticalMicroState fallback steering until safely near home base/tower
            if (distToSafeSq > 170 * 170) {
                TacticalMicroState.fallbackTimer[myHeroId] = Math.max(TacticalMicroState.fallbackTimer[myHeroId], 2.5);
                Squad[myHeroId] = -1;
            } else {
                // Hold near safe anchor to regenerate before rejoining
                TacticalMicroState.fallbackTimer[myHeroId] = 0;
                Squad[myHeroId] = -1;
            }
        } else if (ctx.retreatingHeroIds.has(myHeroId)) {
            ctx.retreatingHeroIds.delete(myHeroId);
            TacticalMicroState.fallbackTimer[myHeroId] = 0;
            Squad[myHeroId] = ctx.mainSquadId;
        }

        // 2c. Auto-enchant weapon rune
        if (HeroProgression.level[myHeroId] >= 3 && HeroRunes.weaponRune[myHeroId] === 0 && ctx.getGold() >= 75 && ctx.getStone() >= 50) {
            ctx.setGold(ctx.getGold() - 75);
            ctx.setStone(ctx.getStone() - 50);
            const chosenRune = ctx.myFactionName === 'Orcs' ? 3 : (ctx.myFactionName === 'Humans' ? 1 : 4);
            game.combatManager.socketHeroRune(myHeroId, 'weapon', chosenRune);
        }

        // 2d. Auto-tame pet companion
        let hasPet = false;
        for (let idx = 0; idx < active.length; idx++) {
            const p = active[idx];
            if ((Masks[p] & ComponentMask.Combat) !== 0 && PetCompanionState.bondedHeroId[p] === myHeroId && Combat.hp[p] > 0) {
                hasPet = true;
                break;
            }
        }
        if (!hasPet && HeroProgression.level[myHeroId] >= 2 && ctx.getGold() >= 120 && ctx.getWood() >= 40) {
            ctx.setGold(ctx.getGold() - 120);
            ctx.setWood(ctx.getWood() - 40);
            const petType = ctx.myFactionName === 'Orcs' ? 1 : (ctx.myFactionName === 'Humans' ? 2 : 4);
            if (petType === 1) materialize(game.combatManager.spawnDireWolf(myFactionId, Transform.x[myHeroId] + 20, Transform.y[myHeroId], myHeroId), 'pet');
            else if (petType === 2) materialize(game.combatManager.spawnArmoredBear(myFactionId, Transform.x[myHeroId] + 20, Transform.y[myHeroId], myHeroId), 'pet');
            else materialize(game.combatManager.spawnShadowPanther(myFactionId, Transform.x[myHeroId] + 20, Transform.y[myHeroId], myHeroId), 'pet');
        }

        // 2e. Sentry Ward Defensive Placement
        let wardCount = 0;
        for (let idx = 0; idx < active.length; idx++) {
            const w = active[idx];
            if ((Masks[w] & ComponentMask.Faction) !== 0 && Faction[w] === myFactionId && UnitType[w] === 115 && Combat.hp[w] > 0) {
                wardCount++;
            }
        }
        if (wardCount < 2 && ctx.getGold() >= 50 && ctx.getWood() >= 20) {
            const occupied = ctx.collectOccupied();
            const wardSpot = ctx.findSafeSpot(ctx.myBase.x, ctx.myBase.y, 80, 220, occupied, { minClearance: 44 });
            if (wardSpot) {
                ctx.setGold(ctx.getGold() - 50);
                ctx.setWood(ctx.getWood() - 20);
                beginConstruction(game.combatManager.spawnSentryWard(myFactionId, wardSpot.x, wardSpot.y), buildTimeSeconds('SentryWard'), true);
            }
        }

        // 2f. Ascendancy Specialization at Level 6
        if (HeroProgression.level[myHeroId] >= 6 && HeroProgression.ascendancyPath[myHeroId] === 0) {
            let armyCount = 0;
            for (let idx = 0; idx < active.length; idx++) {
                const a = active[idx];
                if ((Masks[a] & ComponentMask.Combat) !== 0 && Faction[a] === myFactionId && Combat.hp[a] > 0) armyCount++;
            }
            const uType = UnitType[myHeroId];
            let chosenPath: 1 | 2 = 1;
            if (uType === 34) chosenPath = armyCount > 12 ? 1 : 2;
            else if (uType === 21) chosenPath = armyCount > 10 ? 1 : 2;
            else if (uType === 15 || uType === 36) chosenPath = armyCount > 10 ? 1 : 2;
            else if (uType === 40) chosenPath = simulationRandom() < 0.5 ? 1 : 2;
            game.heroManager.chooseAscendancy(myHeroId, chosenPath);
        }

        // 2g. Obelisk Contesting & Miracle Invocations
        for (let idx = 0; idx < active.length; idx++) {
            const ob = active[idx];
            if (UnitType[ob] === 116 && Combat.hp[ob] > 0) {
                const ctrl = ObeliskState.controllingFaction[ob];
                const isReady = ObeliskState.isReady[ob] === 1;
                const obX = Transform.x[ob];
                const obY = Transform.y[ob];

                if (ctrl === myFactionId) {
                    if (isReady) {
                        const pBase = ctx.theirBase;
                        game.combatManager.invokeDivineMiracle(ob, pBase.x + (simulationRandom() - 0.5) * 100, pBase.y + (simulationRandom() - 0.5) * 100);
                    } else if (ObeliskState.chargeTimer[ob] < 90 && ctx.getGold() >= 300 && ctx.getWood() >= 200) {
                        game.combatManager.rushObeliskCharge(ob);
                    }
                } else if (simulationRandom() < 0.05) {
                    for (let j = 0; j < active.length; j++) {
                        const u = active[j];
                        if (Faction[u] === myFactionId && (Masks[u] & ComponentMask.Combat) !== 0 && Combat.hp[u] > 0 && UnitType[u] !== 1 && UnitType[u] !== 116 && u !== myHeroId) {
                            const dSq = (Transform.x[u] - obX) ** 2 + (Transform.y[u] - obY) ** 2;
                            if (dSq < 600 * 600) {
                                const obSquad = ctx.obeliskSquadId;
                                Squad[u] = obSquad;
                                SquadTargetX[obSquad] = obX + (simulationRandom() - 0.5) * 60;
                                SquadTargetY[obSquad] = obY + (simulationRandom() - 0.5) * 60;
                                break;
                            }
                        }
                    }
                }
            }
        }
    } else {
        ctx.retreatingHeroIds.clear();
        // Check for fallen heroes to revive at Altar
        const fallenList = game.heroManager.getFallenHeroes(myFactionId);
        if (fallenList.length > 0) {
            let altarId = -1;
            for (let idx = 0; idx < active.length; idx++) {
                const i = active[idx];
                if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === myFactionId && UnitType[i] === 52 && Combat.hp[i] > 0) {
                    altarId = i;
                    break;
                }
            }
            if (altarId !== -1) {
                const fallen = fallenList[0];
                if (!fallen.isReviving) {
                    const instant = game.heroManager.getReviveCost(fallen, true);
                    const isEmergency = enemyTotalHP > 400 && ctx.getGold() >= instant.gold && ctx.getWood() >= instant.wood;
                    game.heroManager.startRevive(fallen, altarId, isEmergency);
                }
            }
        }
    }

    // 3. AI Hero Relic Deposit & Relic Vault Power Activations
    let aiVaultId = -1;
    for (let idx = 0; idx < active.length; idx++) {
        const i = active[idx];
        if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === myFactionId && UnitType[i] === 117 && Combat.hp[i] > 0) {
            aiVaultId = i;
            break;
        }
    }

    if (aiVaultId !== -1) {
        if (myHeroId !== -1) {
            game.combatManager.depositHeroRelicsIntoNearestVault(myHeroId);
        }
        if (enemyTotalHP > 300) {
            if (RelicVaultState.pedestal1[aiVaultId] > 0 && RelicVaultState.activeCd1[aiVaultId] <= 0) {
                game.combatManager.activateRelicPower(aiVaultId, 1);
            } else if (RelicVaultState.pedestal2[aiVaultId] > 0 && RelicVaultState.activeCd2[aiVaultId] <= 0) {
                game.combatManager.activateRelicPower(aiVaultId, 2);
            } else if (RelicVaultState.pedestal3[aiVaultId] > 0 && RelicVaultState.activeCd3[aiVaultId] <= 0) {
                game.combatManager.activateRelicPower(aiVaultId, 3);
            }
        }
    }

    return { heroId: myHeroId, heroRetreating };
}
