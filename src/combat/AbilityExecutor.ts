import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import { isBuildingType } from '../ecs/structureTypes';
import type { HeroAbilityName } from '../config/CommandAllowlists';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { MAX_ENTITIES } from '../core/Constants';
import {
    Masks, UnitType, ComponentMask, Combat, Transform, Faction, Selected,
    HeroProgression, HeroCooldowns, StatusEffects, BuffType, BuffTimer,
    HitFlashTimer, AutoCastState, AutoCastAbility, TacticalMicroState, MaterializeTimer,
    snapshotActiveEntities
} from '../ecs/Components';
import {
    acquireEntityBuffer, releaseEntityBuffer, snapshotActiveEntitiesInto,
    acquireQueryBuffer, releaseQueryBuffer, queryGridInto
} from '../ecs/EntityPool';
import { getAIDifficultyProfile } from '../ai/AIDifficulty';
import { updateCoreUnitAbilities } from './UnitAbilities';

/** Hero ability names (the runtime list lives in CommandAllowlists). */
export type HeroAbilityType = HeroAbilityName;

export class AbilityExecutor {
    private game: Game;
    private cm: CombatManager;

    constructor(game: Game, cm: CombatManager) {
        this.game = game;
        this.cm = cm;
    }

    private recordSpellDamage(casterId: number, casterType: number, casterFaction: number, amount: number): void {
        if (amount > 0) {
            this.game.matchAnalytics?.recordUnitDamage(
                casterId,
                casterType,
                casterFaction,
                amount,
                Transform.x[casterId],
                Transform.y[casterId],
                this.game.gameTime,
            );
        }
    }

    private applySpellHeal(healerId: number, healerType: number, healerFaction: number, targetId: number, amount: number): number {
        const before = Combat.hp[targetId];
        Combat.hp[targetId] = Math.min(Combat.maxHp[targetId], before + amount);
        const actual = Combat.hp[targetId] - before;
        if (actual > 0) {
            this.game.matchAnalytics?.recordUnitHeal(
                healerId,
                healerType,
                healerFaction,
                actual,
                Transform.x[targetId],
                Transform.y[targetId],
                this.game.gameTime,
            );
        }
        return actual;
    }

    public castHeroAbility(ability: HeroAbilityType) {
        for (const i of snapshotActiveEntities()) {
            if (Selected[i] === 1 && Faction[i] === 0) {
                this.castHeroAbilityForEntity(i, ability);
                break;
            }
        }
    }

    public toggleAutoCast(entityId: number, abilityFlag: number) {
        if (entityId < 0 || entityId >= MAX_ENTITIES) return;
        AutoCastState.flags[entityId] ^= abilityFlag;
        const isEnabled = (AutoCastState.flags[entityId] & abilityFlag) !== 0;
        this.game.audio.playUIClick();
        const msg = isEnabled ? '⚡ Auto-Cast ON' : '⚪ Auto-Cast OFF';
        const col = isEnabled ? 0xfbbf24 : 0x94a3b8;
        this.game.renderManager.spawnDamageText(Transform.x[entityId], Transform.y[entityId] - 25, msg, false, col);
    }

    public isAutoCastEnabled(entityId: number, abilityFlag: number): boolean {
        if (entityId < 0 || entityId >= MAX_ENTITIES) return false;
        return (AutoCastState.flags[entityId] & abilityFlag) !== 0;
    }

    public castHeroAbilityForEntity(i: number, ability: string) {
        if (i < 0 || i >= MAX_ENTITIES || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) return;
        // Allies share the caster's faction, every other faction is hostile; summons and conversions
        // belong to the caster. (This used to hard-code the player as 0 and the AI as 1.)
        const casterFaction = Faction[i];
        const hx = Transform.x[i];
        const hy = Transform.y[i];
        const r1 = Math.max(1, HeroProgression.skill1Rank[i]);
        const r2 = Math.max(1, HeroProgression.skill2Rank[i]);
        const r3 = Math.max(1, HeroProgression.skill3Rank[i]);
        const rUlt = HeroProgression.ultimateRank[i];

        if (UnitType[i] === 15) { // King
            if (ability === 'BattleCry' && HeroCooldowns.battleCry[i] <= 0) {
                HeroCooldowns.battleCry[i] = 15;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addShockwave(hx, hy, 220, 0xfbbf24, 0.6, 5, 0.2);
                this.game.effectManager.addMagicRune(hx, hy, 45, 0xfbbf24, 'circle', 0.8);
                this.game.cameraShake = 5;

                const buffDuration = 6 + r1 * 2; // 8s, 10s, 12s
                for (const j of snapshotActiveEntities()) {
                    if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 220 * 220) {
                            BuffTimer[j] = buffDuration;
                            this.game.effectManager.addBeam(Transform.x[j], Transform.y[j] - 40, Transform.x[j], Transform.y[j], 0xfbbf24, 0xffffff, 0.4, 8);
                            for (let p = 0; p < 6; p++) {
                                this.game.effectManager.spawnParticle(Transform.x[j], Transform.y[j], 0xfbbf24, 3, 0.6, (simulationRandom() - 0.5) * 40, -40 - simulationRandom() * 40);
                            }
                        }
                    }
                }
            } else if (ability === 'Meteor' && HeroCooldowns.meteor[i] <= 0) {
                HeroCooldowns.meteor[i] = 30;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                const dmg = 100 * r3; // 100, 200, 300
                this.game.effectManager.addShockwave(hx, hy, 200, 0xff4500, 0.7, 5, 0.3);
                this.game.effectManager.addMagicRune(hx, hy, 55, 0xff4500, 'star', 1.2);
                this.game.effectManager.addGroundEffect(hx, hy, 160, 'MeteorCrater', 3.0, 0xf97316);
                this.game.effectManager.addBeam(hx + 80, hy - 250, hx, hy, 0xff4500, 0xffea00, 0.5, 20);
                this.game.cameraShake = 14;

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 180 * 180) {
                            Combat.hp[j] -= dmg;
                            this.recordSpellDamage(i, 15, casterFaction, dmg);
                            HitFlashTimer[j] = 0.2;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], dmg, false, 0xff3300);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'MeteorSwarm' && rUlt >= 1 && HeroCooldowns.meteorSwarm[i] <= 0) {
                HeroCooldowns.meteorSwarm[i] = 50; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.cameraShake = 22;
                this.game.effectManager.addMagicRune(hx, hy, 90, 0xff4500, 'star', 3.0);

                // Spawn 4 cascading meteors
                for (let m = 0; m < 4; m++) {
                    const offsetAngle = (m / 4) * Math.PI * 2;
                    const mx = hx + Math.cos(offsetAngle) * 80;
                    const my = hy + Math.sin(offsetAngle) * 80;
                    this.game.effectManager.addBeam(mx + 100, my - 300, mx, my, 0xff4500, 0xffea00, 0.6, 26);
                    this.game.effectManager.addShockwave(mx, my, 180, 0xff4500, 0.8, 6, 0.3);
                    this.game.effectManager.addGroundEffect(mx, my, 150, 'MeteorCrater', 4.0, 0xf97316);
                }

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 280 * 280) {
                            Combat.hp[j] -= 500;
                            this.recordSpellDamage(i, 15, casterFaction, 500);
                            StatusEffects.stunTimer[j] = 3.0; // 3s Stun!
                            HitFlashTimer[j] = 0.3;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], 500, false, 0xff0000);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'Reinforce' && HeroCooldowns.reinforce[i] <= 0) {
                HeroCooldowns.reinforce[i] = 45;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                const bx = this.game.mapManager.playerBase.x;
                const by = this.game.mapManager.playerBase.y;
                const spawnCount = r2 * 2; // 2, 4, 6
                for (let s = 0; s < spawnCount; s++) {
                    const sx = bx + (simulationRandom() - 0.5) * 60;
                    const sy = by + 30 + (simulationRandom() - 0.5) * 40;
                    if (s % 2 === 0) materialize(this.cm.spawnFighter(casterFaction, sx, sy), 'spellSummon');
                    else materialize(this.cm.spawnArcher(casterFaction, sx, sy), 'spellSummon');
                    this.game.effectManager.addBeam(sx, sy - 100, sx, sy, 0xfbbf24, 0xffffff, 0.5, 14);
                }
            }
        } else if (UnitType[i] === 21) { // Paladin
            if (ability === 'Heal' && HeroCooldowns.heal[i] <= 0) {
                HeroCooldowns.heal[i] = 10;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                const healAmt = 150 * r1; // 150, 300, 450
                this.game.effectManager.addShockwave(hx, hy, 180, 0x4ade80, 0.6, 4, 0.2);
                this.game.effectManager.addMagicRune(hx, hy, 45, 0x4ade80, 'cross', 0.8);
                this.game.effectManager.addBeam(hx, hy - 80, hx, hy, 0x4ade80, 0xffffff, 0.5, 16);

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 180 * 180) {
                            this.applySpellHeal(i, 21, casterFaction, j, healAmt);
                            StatusEffects.regenTimer[j] = 5.0;
                            this.game.effectManager.addBeam(Transform.x[j], Transform.y[j] - 50, Transform.x[j], Transform.y[j], 0x4ade80, 0xffffff, 0.4, 10);
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], healAmt, false, 0x4ade80);
                        }
                    }
                }
            } else if (ability === 'Smite' && HeroCooldowns.smite[i] <= 0) {
                HeroCooldowns.smite[i] = 16;
                let closestEnemy = -1;
                let minSq = 200 * 200;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        const distSq = dx * dx + dy * dy;
                        if (distSq < minSq) {
                            minSq = distSq; closestEnemy = j;
                        }
                    }
                }
                if (closestEnemy !== -1) {
                    const ex = Transform.x[closestEnemy];
                    const ey = Transform.y[closestEnemy];
                    const smiteDmg = 140 * r2; // 140, 280, 420
                    this.game.voice.onHeroCast(ability, i);
                    this.game.audio.playHeroSpellSound(ability, ex, ey, this.game.camera.x, this.game.camera.y);
                    Combat.hp[closestEnemy] -= smiteDmg;
                    this.recordSpellDamage(i, 21, casterFaction, smiteDmg);
                    HitFlashTimer[closestEnemy] = 0.2;
                    this.game.renderManager.spawnDamageText(ex, ey, smiteDmg, false, 0xffff00);
                    this.game.effectManager.addBeam(ex, ey - 220, ex, ey, 0xfacc15, 0xffffff, 0.6, 26);
                    this.game.effectManager.addShockwave(ex, ey, 80, 0xfacc15, 0.5, 5, 0.3);
                    this.game.effectManager.addMagicRune(ex, ey, 35, 0xfacc15, 'cross', 0.8);
                    this.game.cameraShake = 10;
                    if (Combat.hp[closestEnemy] <= 0) this.game.destroyEntity(closestEnemy);
                }
            } else if (ability === 'Resurrection' && rUlt >= 1 && HeroCooldowns.resurrection[i] <= 0) {
                HeroCooldowns.resurrection[i] = 55; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addBeam(hx, hy - 250, hx, hy, 0xfacc15, 0xffffff, 1.0, 32);
                this.game.effectManager.addShockwave(hx, hy, 220, 0xfacc15, 0.8, 6, 0.3);
                this.game.effectManager.addMagicRune(hx, hy, 80, 0xfacc15, 'cross', 2.5);

                for (let k = 0; k < 6; k++) {
                    const rx = hx + (simulationRandom() - 0.5) * 120;
                    const ry = hy + (simulationRandom() - 0.5) * 120;
                    if (k % 2 === 0) materialize(this.cm.spawnFighter(casterFaction, rx, ry), 'spellSummon');
                    else materialize(this.cm.spawnArcher(casterFaction, rx, ry), 'spellSummon');
                    this.game.effectManager.addBeam(rx, ry - 80, rx, ry, 0x4ade80, 0xffffff, 0.5, 12);
                }
            }
        } else if (UnitType[i] === 28) { // Mage
            if (ability === 'Fireball' && HeroCooldowns.fireball[i] <= 0) {
                HeroCooldowns.fireball[i] = 8;
                let closestEnemy = -1;
                let minSq = 240 * 240;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        const distSq = dx * dx + dy * dy;
                        if (distSq < minSq) {
                            minSq = distSq; closestEnemy = j;
                        }
                    }
                }
                if (closestEnemy !== -1) {
                    const ex = Transform.x[closestEnemy];
                    const ey = Transform.y[closestEnemy];
                    const fbDmg = 100 * r1; // 100, 200, 300
                    this.game.voice.onHeroCast(ability, i);
                    this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                    this.game.effectManager.addSpellProjectile(hx, hy, ex, ey, 520, 0xf97316, 0xff4500, 7, () => {
                        if (Masks[closestEnemy] !== 0 && Combat.hp[closestEnemy] > 0) {
                            Combat.hp[closestEnemy] -= fbDmg;
                            this.recordSpellDamage(i, 28, casterFaction, fbDmg);
                            HitFlashTimer[closestEnemy] = 0.2;
                            this.game.renderManager.spawnDamageText(Transform.x[closestEnemy], Transform.y[closestEnemy], fbDmg, false, 0xff5500);
                            this.game.effectManager.addShockwave(Transform.x[closestEnemy], Transform.y[closestEnemy], 60, 0xff4500, 0.4, 4, 0.25);
                            if (Combat.hp[closestEnemy] <= 0) this.game.destroyEntity(closestEnemy);
                        }
                    });
                }
            } else if (ability === 'Blizzard' && HeroCooldowns.blizzard[i] <= 0) {
                HeroCooldowns.blizzard[i] = 25;
                const blizzDmg = 40 * r2; // 40, 80, 120
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addGroundEffect(hx, hy, 250, 'Blizzard', 3.0, 0x00d2ff);
                this.game.effectManager.addMagicRune(hx, hy, 70, 0x38bdf8, 'frost', 1.5);
                this.game.effectManager.addShockwave(hx, hy, 250, 0x38bdf8, 0.6, 4, 0.2);
                this.game.cameraShake = 8;

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 250 * 250) {
                            Combat.hp[j] -= blizzDmg;
                            this.recordSpellDamage(i, 28, casterFaction, blizzDmg);
                            StatusEffects.slowTimer[j] = 5.0;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], blizzDmg, false, 0x00aaff);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'MassTeleport' && rUlt >= 1 && HeroCooldowns.massTeleport[i] <= 0) {
                HeroCooldowns.massTeleport[i] = 45; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                const basePos = this.game.mapManager.playerBase;
                if (basePos) {
                    this.game.effectManager.addBeam(hx, hy - 200, hx, hy, 0x38bdf8, 0xffffff, 0.8, 25);
                    Transform.x[i] = basePos.x; Transform.y[i] = basePos.y + 40;
                    for (const j of snapshotActiveEntities()) {
                        if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === casterFaction) {
                            const dx = hx - Transform.x[j];
                            const dy = hy - Transform.y[j];
                            if (dx * dx + dy * dy < 200 * 200) {
                                Transform.x[j] = basePos.x + (simulationRandom() - 0.5) * 50;
                                Transform.y[j] = basePos.y + 40 + (simulationRandom() - 0.5) * 50;
                            }
                        }
                    }
                    this.game.effectManager.addBeam(basePos.x, basePos.y - 160, basePos.x, basePos.y, 0x38bdf8, 0xffffff, 0.8, 25);
                }
            }
        } else if (UnitType[i] === 34) { // Stormseer
            if (ability === 'ChainLightning' && HeroCooldowns.chainLightning[i] <= 0) {
                HeroCooldowns.chainLightning[i] = 10;
                const clDmg = 70 * r1; // 70, 140, 210
                const maxTargets = 2 + r1; // 3, 4, 5
                let closestEnemy = -1;
                let minSq = 200 * 200;
                let hitTargets: number[] = [];

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        const distSq = dx * dx + dy * dy;
                        if (distSq < minSq) {
                            minSq = distSq; closestEnemy = j;
                        }
                    }
                }

                if (closestEnemy !== -1) {
                    this.game.voice.onHeroCast(ability, i);
                    this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                    hitTargets.push(closestEnemy);
                    Combat.hp[closestEnemy] -= clDmg;
                    this.recordSpellDamage(i, 34, casterFaction, clDmg);
                    HitFlashTimer[closestEnemy] = 0.2;
                    this.game.renderManager.spawnDamageText(Transform.x[closestEnemy], Transform.y[closestEnemy], clDmg, false, 0x38bdf8);

                    let currentTarget = closestEnemy;
                    for (let bounce = 0; bounce < maxTargets - 1; bounce++) {
                        let nextTarget = -1;
                        let bounceMinSq = 160 * 160;
                        for (const j of snapshotActiveEntities()) {
                            if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction && !hitTargets.includes(j)) {
                                const dx = Transform.x[currentTarget] - Transform.x[j];
                                const dy = Transform.y[currentTarget] - Transform.y[j];
                                const distSq = dx * dx + dy * dy;
                                if (distSq < bounceMinSq) {
                                    bounceMinSq = distSq; nextTarget = j;
                                }
                            }
                        }
                        if (nextTarget !== -1) {
                            hitTargets.push(nextTarget);
                            Combat.hp[nextTarget] -= clDmg * 0.85;
                            this.recordSpellDamage(i, 34, casterFaction, clDmg * 0.85);
                            HitFlashTimer[nextTarget] = 0.2;
                            this.game.renderManager.spawnDamageText(Transform.x[nextTarget], Transform.y[nextTarget], Math.round(clDmg * 0.85), false, 0x38bdf8);
                            currentTarget = nextTarget;
                        } else break;
                    }

                    const chainPoints = [{ x: hx, y: hy }, ...hitTargets.map(t => ({ x: Transform.x[t], y: Transform.y[t] }))];
                    this.game.effectManager.addChainLightning(chainPoints, 0x38bdf8);
                    this.game.effectManager.addShockwave(Transform.x[closestEnemy], Transform.y[closestEnemy], 60, 0x38bdf8, 0.35, 3);
                    this.game.cameraShake = 6;
                    for (const target of hitTargets) {
                        if (Combat.hp[target] <= 0) this.game.destroyEntity(target);
                    }
                }
            } else if (ability === 'FeralSpirit' && HeroCooldowns.feralSpirit[i] <= 0) {
                HeroCooldowns.feralSpirit[i] = 35;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                materialize(this.cm.spawnTotemWolf(casterFaction, hx - 20, hy + 20), 'spellSummon');
                materialize(this.cm.spawnTotemWolf(casterFaction, hx + 20, hy + 20), 'spellSummon');
                this.game.effectManager.addShockwave(hx, hy, 80, 0x38bdf8, 0.5, 4, 0.25);
            } else if (ability === 'Earthquake' && rUlt >= 1 && HeroCooldowns.earthquake[i] <= 0) {
                HeroCooldowns.earthquake[i] = 50; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addGroundEffect(hx, hy, 350, 'MeteorCrater', 8.0, 0xa16207);
                this.game.effectManager.addShockwave(hx, hy, 350, 0xd97706, 1.0, 8, 0.4);
                this.game.cameraShake = 20;

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 350 * 350) {
                            StatusEffects.slowTimer[j] = 8.0;
                            const uType = UnitType[j];
                            const isBldg = uType === 4 || uType === 5 || uType === 7 || uType === 9 || uType === 10;
                            const dmg = isBldg ? 800 : 250;
                            Combat.hp[j] -= dmg;
                            this.recordSpellDamage(i, 34, casterFaction, dmg);
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], dmg, false, 0xd97706);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            }
        } else if (UnitType[i] === 36) { // Grave Knight
            if (ability === 'DeathCoil' && HeroCooldowns.deathCoil[i] <= 0) {
                HeroCooldowns.deathCoil[i] = 7;
                let bestTarget = -1;
                let minSq = 300 * 300;
                let isAlly = false;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        const distSq = dx * dx + dy * dy;
                        if (distSq < minSq) {
                            const tIsUndead = [16, 17, 18, 19, 20, 25, 27, 36, 37].includes(UnitType[j]);
                            if (Faction[j] === casterFaction && tIsUndead && Combat.hp[j] < Combat.maxHp[j]) {
                                minSq = distSq; bestTarget = j; isAlly = true;
                            } else if (Faction[j] !== casterFaction && !tIsUndead) {
                                minSq = distSq; bestTarget = j; isAlly = false;
                            }
                        }
                    }
                }
                if (bestTarget !== -1) {
                    const tx = Transform.x[bestTarget];
                    const ty = Transform.y[bestTarget];
                    const projColor = isAlly ? 0x22c55e : 0x9333ea;
                    const trailColor = isAlly ? 0x4ade80 : 0xa855f7;
                    const coilDmg = 130 * r1; // 130, 260, 390
                    const coilHeal = 175 * r1;

                    this.game.voice.onHeroCast(ability, i);
                    this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                    this.game.effectManager.addSpellProjectile(hx, hy, tx, ty, 480, projColor, trailColor, 7, () => {
                        if (Masks[bestTarget] !== 0) {
                            if (isAlly) {
                                this.applySpellHeal(i, 36, casterFaction, bestTarget, coilHeal);
                                this.game.renderManager.spawnDamageText(Transform.x[bestTarget], Transform.y[bestTarget], coilHeal, false, 0x4ade80);
                            } else {
                                Combat.hp[bestTarget] -= coilDmg;
                                this.recordSpellDamage(i, 36, casterFaction, coilDmg);
                                HitFlashTimer[bestTarget] = 0.2;
                                this.game.renderManager.spawnDamageText(Transform.x[bestTarget], Transform.y[bestTarget], coilDmg, false, 0x7e22ce);
                                if (Combat.hp[bestTarget] <= 0) this.game.destroyEntity(bestTarget);
                            }
                        }
                    });
                }
            } else if (ability === 'AnimateDead' && rUlt >= 1 && HeroCooldowns.animateDead[i] <= 0) {
                HeroCooldowns.animateDead[i] = 45; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addMagicRune(hx, hy, 85, 0x9333ea, 'skull', 2.0);
                this.game.effectManager.addShockwave(hx, hy, 140, 0x9333ea, 0.7, 5, 0.25);

                for (let s = 0; s < 6; s++) {
                    const sx = hx + (simulationRandom() - 0.5) * 80;
                    const sy = hy + (simulationRandom() - 0.5) * 80;
                    const skel = materialize(this.cm.spawnSkeleton(casterFaction, sx, sy), 'spellSummon');
                    BuffType[skel] = 99; BuffTimer[skel] = 35.0;
                    this.game.effectManager.addBeam(sx, sy - 80, sx, sy, 0x9333ea, 0x22c55e, 0.6, 12);
                }
            } else if (ability === 'DeathPact' && HeroCooldowns.deathPact[i] <= 0) {
                HeroCooldowns.deathPact[i] = 18;
                const pactHeal = 200 * r2;
                this.applySpellHeal(i, 36, casterFaction, i, pactHeal);
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.renderManager.spawnDamageText(hx, hy, pactHeal, false, 0x4ade80);
                this.game.effectManager.addShockwave(hx, hy, 60, 0x22c55e, 0.4, 4, 0.25);
            }
        } else if (UnitType[i] === 37) { // Rimecaller
            if (ability === 'FrostNova' && HeroCooldowns.frostNova[i] <= 0) {
                HeroCooldowns.frostNova[i] = 10;
                const novaDmg = 80 * r1;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addShockwave(hx, hy, 200, 0x38bdf8, 0.5, 5, 0.3);
                this.game.effectManager.addMagicRune(hx, hy, 50, 0x0284c7, 'frost', 0.8);

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 200 * 200) {
                            Combat.hp[j] -= novaDmg;
                            this.recordSpellDamage(i, 37, casterFaction, novaDmg);
                            StatusEffects.slowTimer[j] = 4.0;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], novaDmg, false, 0x88ccff);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'FrostArmor' && HeroCooldowns.frostArmor[i] <= 0) {
                HeroCooldowns.frostArmor[i] = 12;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                BuffType[i] = 5; BuffTimer[i] = 12.0;
                this.game.effectManager.addMagicRune(hx, hy, 35, 0x38bdf8, 'frost', 1.2);
                this.game.effectManager.addShockwave(hx, hy, 40, 0x38bdf8, 0.4, 3, 0.2);
            } else if (ability === 'DeathAndDecay' && rUlt >= 1 && HeroCooldowns.deathAndDecay[i] <= 0) {
                HeroCooldowns.deathAndDecay[i] = 45; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addGroundEffect(hx, hy, 300, 'DeathAndDecay', 4.0, 0x9333ea);
                this.game.effectManager.addMagicRune(hx, hy, 85, 0x9333ea, 'skull', 2.0);
                this.game.effectManager.addShockwave(hx, hy, 300, 0x7e22ce, 0.7, 5, 0.3);
                this.game.cameraShake = 12;

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 300 * 300) {
                            const drainDmg = Math.max(150, Math.round(Combat.maxHp[j] * 0.4));
                            Combat.hp[j] -= drainDmg;
                            this.recordSpellDamage(i, 37, casterFaction, drainDmg);
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], drainDmg, false, 0x9333ea);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'DarkRitual' && HeroCooldowns.darkRitual[i] <= 0) {
                HeroCooldowns.darkRitual[i] = 18;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                HeroCooldowns.frostNova[i] = 0;
                HeroCooldowns.frostArmor[i] = 0;
                HeroCooldowns.deathAndDecay[i] = 0;
                this.game.effectManager.addShockwave(hx, hy, 50, 0xffffff, 0.4, 3, 0.3);
            }
        } else if (UnitType[i] === 40) { // Forest Avatar
            if (ability === 'Overgrowth' && HeroCooldowns.overgrowth[i] <= 0) {
                HeroCooldowns.overgrowth[i] = 18;
                const numTrees = 2 + r2;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addShockwave(hx, hy, 120, 0x22c55e, 0.6, 4, 0.2);
                this.game.effectManager.addMagicRune(hx, hy, 50, 0x22c55e, 'nature', 1.0);
                for (let k = 0; k < numTrees; k++) {
                    const angle = simulationRandom() * Math.PI * 2;
                    const dist = 50 + simulationRandom() * 50;
                    const tx = hx + Math.cos(angle) * dist;
                    const ty = hy + Math.sin(angle) * dist;
                    this.game.mapManager.treeNodes.push({ x: tx, y: ty });
                    this.game.effectManager.addShockwave(tx, ty, 35, 0x15803d, 0.4, 2, 0.2);
                }
            } else if (ability === 'EntanglingRoots' && HeroCooldowns.entanglingRoots[i] <= 0) {
                HeroCooldowns.entanglingRoots[i] = 12;
                const rootDuration = 4 + r1 * 2; // 6s, 8s, 10s
                const rootDmg = 90 * r1;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addGroundEffect(hx, hy, 220, 'EntanglingRoots', 2.5, 0x15803d);
                this.game.effectManager.addShockwave(hx, hy, 220, 0x15803d, 0.5, 4, 0.2);

                for (const j of snapshotActiveEntities()) {
                    if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== Faction[i]) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 220 * 220) {
                            StatusEffects.rootTimer[j] = rootDuration;
                            Combat.hp[j] -= rootDmg;
                            this.recordSpellDamage(i, 40, casterFaction, rootDmg);
                            this.game.effectManager.addBeam(Transform.x[j], Transform.y[j], Transform.x[j], Transform.y[j] - 30, 0x8b4513, 0x22c55e, 0.5, 8);
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], rootDmg, false, 0x15803d);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'Starfall' && rUlt >= 1 && HeroCooldowns.starfall[i] <= 0) {
                HeroCooldowns.starfall[i] = 50; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addMagicRune(hx, hy, 90, 0x22c55e, 'star', 3.0);
                this.game.effectManager.addShockwave(hx, hy, 300, 0x22c55e, 0.9, 6, 0.3);
                this.game.cameraShake = 16;

                // Rains 12 star shards
                for (let s = 0; s < 12; s++) {
                    const sx = hx + (simulationRandom() - 0.5) * 260;
                    const sy = hy + (simulationRandom() - 0.5) * 260;
                    this.game.effectManager.addBeam(sx + 50, sy - 250, sx, sy, 0x22c55e, 0xffffff, 0.5, 14);
                }

                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0) {
                        const dx = hx - Transform.x[j];
                        const dy = hy - Transform.y[j];
                        if (dx * dx + dy * dy < 300 * 300) {
                            if (Faction[j] === casterFaction) {
                                this.applySpellHeal(i, 40, casterFaction, j, 200);
                                this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], 200, false, 0x22c55e);
                            } else {
                                Combat.hp[j] -= 320;
                                this.recordSpellDamage(i, 40, casterFaction, 320);
                                HitFlashTimer[j] = 0.2;
                                this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], 320, false, 0x15803d);
                                if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                            }
                        }
                    }
                }
            }
        } else if (UnitType[i] === 53) { // Caskwarden
            if (ability === 'BreathOfFire' && HeroCooldowns.breathOfFire[i] <= 0) {
                HeroCooldowns.breathOfFire[i] = 10;
                const dmg = 120 * r1;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addShockwave(hx, hy, 180, 0xf97316, 0.5, 5, 0.2);
                for (let p = 0; p < 20; p++) {
                    this.game.effectManager.spawnParticle(hx, hy, 0xff5500, 5, 0.8, (simulationRandom() - 0.5) * 160, (simulationRandom() - 0.5) * 160);
                }
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = Transform.x[j] - hx;
                        const dy = Transform.y[j] - hy;
                        if (dx * dx + dy * dy < 200 * 200) {
                            StatusEffects.burnTimer[j] = 4.0;
                            Combat.hp[j] -= dmg;
                            this.recordSpellDamage(i, 53, casterFaction, dmg);
                            HitFlashTimer[j] = 0.2;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], dmg, false, 0xf97316);
                            if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                        }
                    }
                }
            } else if (ability === 'DrunkenHaze' && HeroCooldowns.drunkenHaze[i] <= 0) {
                HeroCooldowns.drunkenHaze[i] = 12;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addMagicRune(hx, hy, 60, 0xd97706, 'circle', 2.0);
                this.game.effectManager.addShockwave(hx, hy, 160, 0xd97706, 0.5, 4, 0.2);
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = Transform.x[j] - hx;
                        const dy = Transform.y[j] - hy;
                        if (dx * dx + dy * dy < 180 * 180) {
                            StatusEffects.slowTimer[j] = 6.0;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], 'Drunken Haze!', false, 0xd97706);
                        }
                    }
                }
            } else if (ability === 'StormEarthFire' && rUlt >= 1 && HeroCooldowns.stormEarthFire[i] <= 0) {
                HeroCooldowns.stormEarthFire[i] = 50; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addBeam(hx, hy - 250, hx, hy, 0xf59e0b, 0xffffff, 1.0, 30);
                this.game.effectManager.addShockwave(hx, hy, 220, 0xf59e0b, 0.7, 6, 0.3);
                this.game.cameraShake = 12;

                for (let s = 0; s < 3; s++) {
                    const sx = hx + (simulationRandom() - 0.5) * 60;
                    const sy = hy + (simulationRandom() - 0.5) * 60;
                    const spirit = materialize(this.cm.spawnFighter(casterFaction, sx, sy), 'spellSummon');
                    Combat.maxHp[spirit] = 450;
                    Combat.hp[spirit] = 450;
                    Combat.damage[spirit] = 26;
                    BuffType[spirit] = 2; // Frenzy buff
                    BuffTimer[spirit] = 25.0;
                    this.game.effectManager.addBeam(sx, sy - 80, sx, sy, s === 0 ? 0x38bdf8 : s === 1 ? 0x8b5a2b : 0xef4444, 0xffffff, 0.5, 12);
                }
                this.game.renderManager.spawnDamageText(hx, hy - 25, 'Storm, Earth & Fire!', false, 0xf59e0b);
            }
        } else if (UnitType[i] === 54) { // Dark Ranger
            if (ability === 'BlackArrow' && HeroCooldowns.blackArrow[i] <= 0) {
                HeroCooldowns.blackArrow[i] = 8;
                const dmg = 130 * r1;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                
                let targetEnemy = -1;
                let minD = 220 * 220;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = Transform.x[j] - hx;
                        const dy = Transform.y[j] - hy;
                        const d2 = dx * dx + dy * dy;
                        if (d2 < minD) { minD = d2; targetEnemy = j; }
                    }
                }
                if (targetEnemy !== -1) {
                    const tx = Transform.x[targetEnemy];
                    const ty = Transform.y[targetEnemy];
                    this.game.effectManager.addSpellProjectile(hx, hy, tx, ty, 500, 0x6b21a8, 0x000000, 6, () => {
                        if (Masks[targetEnemy] !== 0) {
                            Combat.hp[targetEnemy] -= dmg;
                            this.recordSpellDamage(i, 54, casterFaction, dmg);
                            HitFlashTimer[targetEnemy] = 0.2;
                            this.game.renderManager.spawnDamageText(tx, ty, dmg, false, 0x9333ea);
                            if (Combat.hp[targetEnemy] <= 0) {
                                materialize(this.cm.spawnSkeleton(casterFaction, tx, ty), 'spellSummon');
                                this.game.destroyEntity(targetEnemy);
                            }
                        }
                    });
                }
            } else if (ability === 'Silence' && HeroCooldowns.silence[i] <= 0) {
                HeroCooldowns.silence[i] = 14;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addMagicRune(hx, hy, 80, 0x6b21a8, 'circle', 2.5);
                this.game.effectManager.addShockwave(hx, hy, 200, 0x6b21a8, 0.6, 5, 0.25);
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = Transform.x[j] - hx;
                        const dy = Transform.y[j] - hy;
                        if (dx * dx + dy * dy < 200 * 200) {
                            StatusEffects.stunTimer[j] = 3.0;
                            this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], 'Silenced!', false, 0x6b21a8);
                        }
                    }
                }
            } else if (ability === 'LifeDrain' && HeroCooldowns.lifeDrain[i] <= 0) {
                HeroCooldowns.lifeDrain[i] = 12;
                const drainAmt = 70 * r2;
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);
                
                let targetEnemy = -1;
                let minD = 220 * 220;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction) {
                        const dx = Transform.x[j] - hx;
                        const dy = Transform.y[j] - hy;
                        const d2 = dx * dx + dy * dy;
                        if (d2 < minD) { minD = d2; targetEnemy = j; }
                    }
                }
                if (targetEnemy !== -1) {
                    const tx = Transform.x[targetEnemy];
                    const ty = Transform.y[targetEnemy];
                    this.game.effectManager.addBeam(tx, ty, hx, hy, 0x22c55e, 0x6b21a8, 0.8, 14);
                    Combat.hp[targetEnemy] -= drainAmt;
                    this.recordSpellDamage(i, 54, casterFaction, drainAmt);
                    this.applySpellHeal(i, 54, casterFaction, i, drainAmt);
                    HitFlashTimer[targetEnemy] = 0.2;
                    this.game.renderManager.spawnDamageText(tx, ty, drainAmt, false, 0x6b21a8);
                    this.game.renderManager.spawnDamageText(hx, hy, `+${drainAmt} HP`, false, 0x22c55e);
                    if (Combat.hp[targetEnemy] <= 0) this.game.destroyEntity(targetEnemy);
                }
            } else if (ability === 'Charm' && rUlt >= 1 && HeroCooldowns.charm[i] <= 0) {
                HeroCooldowns.charm[i] = 45; // Ultimate
                this.game.voice.onHeroCast(ability, i);
                this.game.audio.playHeroSpellSound(ability, hx, hy, this.game.camera.x, this.game.camera.y);

                let targetEnemy = -1;
                let minD = 240 * 240;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== casterFaction && !this.game.heroManager.isHero(j)) {
                        const u = UnitType[j];
                        const isBuilding = isBuildingType(u);
                        if (!isBuilding) {
                            const dx = Transform.x[j] - hx;
                            const dy = Transform.y[j] - hy;
                            const d2 = dx * dx + dy * dy;
                            if (d2 < minD) { minD = d2; targetEnemy = j; }
                        }
                    }
                }
                if (targetEnemy !== -1) {
                    Faction[targetEnemy] = casterFaction; // Convert to the caster's side
                    const tx = Transform.x[targetEnemy];
                    const ty = Transform.y[targetEnemy];
                    this.game.effectManager.addBeam(hx, hy - 100, tx, ty, 0xa855f7, 0xffffff, 0.8, 16);
                    this.game.effectManager.addMagicRune(tx, ty, 60, 0xa855f7, 'star', 2.0);
                    this.game.renderManager.spawnDamageText(tx, ty, 'Charmed!', false, 0xa855f7);
                }
            }
        }
    }

    public updateTacticalMicroAndAutoCast(dt: number) {
        const aiDecisionDelay = getAIDifficultyProfile(this.game.aiDifficulty).microDelaySec;
        const grid = this.game.grid;

        const activeBuf = acquireEntityBuffer();
        const qBuf = acquireQueryBuffer();
        try {
            // Check proximity for Plundered Cargo Chest pickups
            let activeCount = snapshotActiveEntitiesInto(activeBuf);
            for (let k = 0; k < activeCount; k++) {
                const c = activeBuf[k];
                if (Masks[c] !== 0 && UnitType[c] === 161) {
                    const cx = Transform.x[c];
                    const cy = Transform.y[c];
                    let collector = -1;
                    const qCount = queryGridInto(grid, cx, cy, 30, qBuf);
                    for (let qi = 0; qi < qCount; qi++) {
                        const u = qBuf[qi];
                        const ut = UnitType[u];
                        if (Masks[u] !== 0 && (Masks[u] & ComponentMask.Combat) !== 0 && Combat.hp[u] > 0 && ut !== 161 && ut !== 3 && ut !== 14 && ut !== 108) {
                            const dx = Transform.x[u] - cx;
                            const dy = Transform.y[u] - cy;
                            if (dx * dx + dy * dy <= 900) {
                                collector = u;
                                break;
                            }
                        }
                    }
                    if (collector !== -1) {
                        this.game.economyManager.collectPlunderChest(collector, c);
                    }
                }
            }

            // Refresh active snapshot in-place into the same pooled Int32Array buffer
            activeCount = snapshotActiveEntitiesInto(activeBuf);

            // Core unit tactical skills (Shield Wall, Volley, Cavalry Charge)
            updateCoreUnitAbilities(dt, activeBuf, activeCount, (entityId, def) => {
                this.game.renderManager.spawnDamageText(
                    Transform.x[entityId],
                    Transform.y[entityId] - 22,
                    def.name,
                    false,
                    def.color
                );
            });

            for (let k = 0; k < activeCount; k++) {
                const i = activeBuf[k];
                if ((Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0 || MaterializeTimer[i] > 0) continue;

                // Update timers
                if (TacticalMicroState.fallbackTimer[i] > 0) TacticalMicroState.fallbackTimer[i] -= dt;
                if (TacticalMicroState.kiteTimer[i] > 0) TacticalMicroState.kiteTimer[i] -= dt;
                TacticalMicroState.lastTacticalDecision[i] += dt;

                const isAI = Faction[i] === 1 || this.game.isAIVsAI;
                const reactionThreshold = isAI ? aiDecisionDelay : 0.25;

                if (TacticalMicroState.lastTacticalDecision[i] < reactionThreshold) continue;
                TacticalMicroState.lastTacticalDecision[i] = 0;

                const uType = UnitType[i];
                const isHero = this.game.heroManager.isHero(i);
                const myFaction = Faction[i];
                const hpRatio = Combat.hp[i] / Combat.maxHp[i];
                const ux = Transform.x[i];
                const uy = Transform.y[i];

                // 1. Emergency Fallback Retreat (Heroes and High-Tier units when low HP)
                if ((isHero || uType === 8 || uType === 24 || uType === 25 || uType === 35) && hpRatio < 0.25) {
                    if (TacticalMicroState.fallbackTimer[i] <= 0 && Combat.attackCooldown[i] > 0.2) {
                        TacticalMicroState.fallbackTimer[i] = 2.5;
                        this.game.renderManager.spawnDamageText(ux, uy - 25, '🏃 Fallback!', false, 0xef4444);
                    }
                }

                // 2. Smart Auto-Cast for Heroes (O(K) pooled spatial queries instead of O(N) full-world scans)
                if (isHero) {
                    const autoFlags = AutoCastState.flags[i];
                    const allowAutoCast = isAI || autoFlags > 0;
                    if (!allowAutoCast) continue;

                    if (uType === 21) { // Paladin
                        // Auto-cast Holy Light
                        if ((isAI || (autoFlags & AutoCastAbility.HolyLight) !== 0) && HeroCooldowns.heal[i] <= 0) {
                            let shouldCast = false;
                            const qCount = queryGridInto(grid, ux, uy, 180, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === myFaction && Combat.hp[j] > 0) {
                                    if (Combat.hp[j] / Combat.maxHp[j] < 0.55) {
                                        const dx = ux - Transform.x[j];
                                        const dy = uy - Transform.y[j];
                                        if (dx * dx + dy * dy < 32400) {
                                            shouldCast = true;
                                            break;
                                        }
                                    }
                                }
                            }
                            if (shouldCast) {
                                this.castHeroAbilityForEntity(i, 'Heal');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '⚡ Holy Light', false, 0x4ade80);
                            }
                        }
                        // Auto-cast Smite
                        if ((isAI || (autoFlags & AutoCastAbility.Smite) !== 0) && HeroCooldowns.smite[i] <= 0) {
                            let shouldCast = false;
                            const qCount = queryGridInto(grid, ux, uy, 200, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== myFaction && Combat.hp[j] > 0) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 40000) {
                                        shouldCast = true;
                                        break;
                                    }
                                }
                            }
                            if (shouldCast) {
                                this.castHeroAbilityForEntity(i, 'Smite');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '⚡ Smite', false, 0xfacc15);
                            }
                        }
                    } else if (uType === 28) { // Aethermage
                        // Auto-cast Blizzard on clusters
                        if ((isAI || (autoFlags & AutoCastAbility.Blizzard) !== 0) && HeroCooldowns.blizzard[i] <= 0) {
                            let enemyClusterCount = 0;
                            const qCount = queryGridInto(grid, ux, uy, 250, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== myFaction && Combat.hp[j] > 0) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 62500) {
                                        enemyClusterCount++;
                                        if (enemyClusterCount >= 3) break;
                                    }
                                }
                            }
                            if (enemyClusterCount >= 3) {
                                this.castHeroAbilityForEntity(i, 'Blizzard');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '❄️ Blizzard', false, 0x38bdf8);
                            }
                        }
                        // Auto-cast Fireball
                        if ((isAI || (autoFlags & AutoCastAbility.Fireball) !== 0) && HeroCooldowns.fireball[i] <= 0) {
                            let shouldCast = false;
                            const qCount = queryGridInto(grid, ux, uy, 220, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== myFaction && Combat.hp[j] > 0) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 48400) {
                                        shouldCast = true;
                                        break;
                                    }
                                }
                            }
                            if (shouldCast) {
                                this.castHeroAbilityForEntity(i, 'Fireball');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '🔥 Fireball', false, 0xf97316);
                            }
                        }
                    } else if (uType === 36) { // Grave Knight
                        // Auto-cast Death Coil (single spatial query checks both wounded allies and enemies)
                        if ((isAI || (autoFlags & AutoCastAbility.DeathCoil) !== 0) && HeroCooldowns.deathCoil[i] <= 0) {
                            let targetUndead = -1;
                            let targetEnemy = -1;
                            const qCount = queryGridInto(grid, ux, uy, 220, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Combat.hp[j] > 0) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 48400) {
                                        if (Faction[j] === myFaction) {
                                            if (Combat.hp[j] / Combat.maxHp[j] < 0.45) {
                                                targetUndead = j;
                                                break;
                                            }
                                        } else if (targetEnemy === -1) {
                                            targetEnemy = j;
                                        }
                                    }
                                }
                            }
                            if (targetUndead !== -1 || targetEnemy !== -1) {
                                this.castHeroAbilityForEntity(i, 'DeathCoil');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '💀 Death Coil', false, 0x84cc16);
                            }
                        }
                    } else if (uType === 37) { // Rimecaller
                        // Auto-cast Frost Nova
                        if ((isAI || (autoFlags & AutoCastAbility.FrostNova) !== 0) && HeroCooldowns.frostNova[i] <= 0) {
                            let shouldCast = false;
                            const qCount = queryGridInto(grid, ux, uy, 200, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== myFaction && Combat.hp[j] > 0) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 40000) {
                                        shouldCast = true;
                                        break;
                                    }
                                }
                            }
                            if (shouldCast) {
                                this.castHeroAbilityForEntity(i, 'FrostNova');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '❄️ Frost Nova', false, 0x06b6d4);
                            }
                        }
                    } else if (uType === 40) { // Forest Avatar
                        // Auto-cast Entangling Roots
                        if ((isAI || (autoFlags & AutoCastAbility.Roots) !== 0) && HeroCooldowns.entanglingRoots[i] <= 0) {
                            let shouldCast = false;
                            const qCount = queryGridInto(grid, ux, uy, 220, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== myFaction && Combat.hp[j] > 0 && StatusEffects.rootTimer[j] <= 0) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 48400) {
                                        shouldCast = true;
                                        break;
                                    }
                                }
                            }
                            if (shouldCast) {
                                this.castHeroAbilityForEntity(i, 'EntanglingRoots');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '🌿 Entangling Roots', false, 0x22c55e);
                            }
                        }
                    } else if (uType === 54) { // Dark Ranger
                        // Auto-cast Silence
                        if ((isAI || (autoFlags & AutoCastAbility.Silence) !== 0) && HeroCooldowns.silence[i] <= 0) {
                            let shouldCast = false;
                            const qCount = queryGridInto(grid, ux, uy, 220, qBuf);
                            for (let qi = 0; qi < qCount; qi++) {
                                const j = qBuf[qi];
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] !== myFaction && Combat.hp[j] > 0 && this.game.heroManager.isHero(j)) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 48400) {
                                        shouldCast = true;
                                        break;
                                    }
                                }
                            }
                            if (shouldCast) {
                                this.castHeroAbilityForEntity(i, 'Silence');
                                this.game.renderManager.spawnDamageText(ux, uy - 30, '🔇 Silence', false, 0xa855f7);
                            }
                        }
                    }
                } else if (uType === 6) { // Healer / Priest
                    if (Combat.attackCooldown[i] <= 0) {
                        const qCount = queryGridInto(grid, ux, uy, 160, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const j = qBuf[qi];
                            if (j !== i && (Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === myFaction && Combat.hp[j] > 0) {
                                if (Combat.hp[j] < Combat.maxHp[j] * 0.8) {
                                    const dx = ux - Transform.x[j];
                                    const dy = uy - Transform.y[j];
                                    if (dx * dx + dy * dy < 25600) {
                                        Combat.attackCooldown[i] = 1.6;
                                        this.applySpellHeal(i, uType, myFaction, j, 35);
                                        this.game.effectManager.addBeam(ux, uy - 20, Transform.x[j], Transform.y[j], 0x4ade80, 0xffffff, 0.4, 8);
                                        this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], 35, false, 0x4ade80);
                                        break;
                                    }
                                }
                            }
                        }
                    }
                } else if (uType === 19) { // Necromancer
                    if (Combat.attackCooldown[i] <= 0) {
                        let corpseId = -1;
                        const qCount = queryGridInto(grid, ux, uy, 180, qBuf);
                        for (let qi = 0; qi < qCount; qi++) {
                            const j = qBuf[qi];
                            if (UnitType[j] === 38 && Masks[j] !== 0) { // Corpse
                                const dx = ux - Transform.x[j];
                                const dy = uy - Transform.y[j];
                                if (dx * dx + dy * dy < 32400) {
                                    corpseId = j;
                                    break;
                                }
                            }
                        }
                        if (corpseId !== -1) {
                            Combat.attackCooldown[i] = 6.0;
                            const sx = Transform.x[corpseId];
                            const sy = Transform.y[corpseId];
                            this.game.destroyEntity(corpseId);
                            materialize(this.cm.spawnSkeleton(myFaction, sx - 10, sy), 'spellSummon');
                            materialize(this.cm.spawnSkeletonArcher(myFaction, sx + 10, sy), 'spellSummon');
                            this.game.effectManager.addBeam(ux, uy - 30, sx, sy, 0xa855f7, 0x22c55e, 0.5, 12);
                            this.game.effectManager.addShockwave(sx, sy, 50, 0xa855f7, 0.4, 4, 0.2);
                            this.game.renderManager.spawnDamageText(ux, uy - 25, '💀 Raise Dead', false, 0xa855f7);
                        }
                    }
                }
            }
        } finally {
            releaseQueryBuffer();
            releaseEntityBuffer();
        }
    }
}
