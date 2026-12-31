import { Masks, ComponentMask, Combat, Faction, UnitType, snapshotActiveEntities, Transform, Squad, SquadTargetX, SquadTargetY, GlobalCelestialState, StatusEffects } from '../ecs/Components';
import type { Game } from '../Game';
import { isTownHall } from '../ecs/structureTypes';
import { materialize } from '../economy/Materialize';
import { getAIDifficultyProfile, type AIDifficultyProfile } from './AIDifficulty';
import { getAIPersonalityProfile, type AIPersonalityProfile } from './AIPersonality';
import {
    computeCounterUnitPlan,
    scanEnemyThreatProfile,
    type CounterFocusId,
    type CounterUnitPlan,
    type EnemyThreatProfile,
} from './AICounterPlanner';
import {
    updateObjectiveRaidSquad,
    type ObjectiveRaidStateSnapshot,
} from './AIObjectiveRaider';
import { updateAIHeroTactics } from './AIHeroTactics';
import {
    collectExistingStructurePositions,
    dispatchAIScout,
    findSafeAISpot,
    runAIExpansionPlanner,
} from './AIExpansionPlanner';
import {
    applyWaveMilestoneTechUpgrades,
    maintainAIWorkers,
    runAIArmyProduction,
    runAIMarketTrading,
} from './AIEconomyController';
import {
    collectAIArmyCensus,
    evaluateWeatherCelestialWaveTiming,
    executeAIWaveManeuvers,
    type AIFormationMemory,
    type AIWavePosture,
} from './AIWaveTacticsController';
import { runAICreepingAndSpecializedStrategies } from './AISpecializedStrategies';

export type AIPostureLabel = AIWavePosture;

export interface AITacticalTelemetry {
    difficulty: string;
    personalityName: string;
    posture: AIPostureLabel;
    counterFocus: CounterFocusId;
    counterFocusLabel: string;
    activeObjectiveRaid: ObjectiveRaidStateSnapshot | null;
    heroRetreating: boolean;
    wave: number;
    weatherDirective?: string | null;
}

export class AIDirector {
    private game: Game;
    /** When true this director controls the player side (faction 0). */
    public readonly isPlayerSide: boolean;
    public currentWave: number = 0;
    public waveTimer: number = 60;
    
    public aiUpgradeMelee: number = 0;
    public aiUpgradeRanged: number = 0;
    public aiUpgradeArmor: number = 0;
    
    public aiState: 'Gathering' | 'Attacking' = 'Gathering';
    public waveStateTimer: number = 0;
    public rallyPoint: { x: number, y: number } = { x: 0, y: 0 };
    
    public flankPhase: 'Positioning' | 'Attacking' = 'Positioning';
    public flankTimer: number = 0;
    
    private timeSinceAiUpdate: number = 0;
    private scoutTimer: number = 0;
    private scoutWaypointIndex: number = 0;
    private formationMemory: AIFormationMemory = {
        lastMainFormation: 0,
        lastFlankFormation: 0,
        lastFormationEvalTime: -999,
    };
    private retreatingHeroIds: Set<number> = new Set();
    private lastCounterPlan: CounterUnitPlan | null = null;
    private lastObjectiveRaid: ObjectiveRaidStateSnapshot | null = null;
    private lastPosture: AIPostureLabel = 'Gathering';
    private lastHeroRetreating: boolean = false;
    private lastWeatherDirective: string | null = null;

    // ── Faction helpers ──────────────────────────────────────────────
    /** The numeric faction this director owns (0 = player side, 1 = enemy side). */
    public get myFactionId(): number { return this.isPlayerSide ? 0 : 1; }
    /** The opposing numeric faction. */
    public get enemyFactionId(): number { return this.isPlayerSide ? 1 : 0; }
    /** The string faction name for this director's side. */
    public get myFactionName() { return this.isPlayerSide ? this.game.playerFaction : this.game.aiFaction; }

    // ── Resource accessors ───────────────────────────────────────────
    // These read/write the correct pool depending on which side we control.
    public get gold()  { return this.isPlayerSide ? this.game.resources   : this.game.aiResources; }
    public set gold(v) { if (this.isPlayerSide) this.game.resources = v;   else this.game.aiResources = v; }

    public get myWood()  { return this.isPlayerSide ? this.game.wood  : this.game.aiWood; }
    public set myWood(v) { if (this.isPlayerSide) this.game.wood = v; else this.game.aiWood = v; }

    public get myStone()  { return this.isPlayerSide ? this.game.stone  : this.game.aiStone; }
    public set myStone(v) { if (this.isPlayerSide) this.game.stone = v; else this.game.aiStone = v; }

    public get myFood()  { return this.isPlayerSide ? this.game.food  : this.game.aiFood; }
    public set myFood(v) { if (this.isPlayerSide) this.game.food = v; else this.game.aiFood = v; }

    // ── Base position helpers ────────────────────────────────────────
    /** Position of *our* home base (spawn point for workers, rally, etc.). */
    private get myBase() { return this.isPlayerSide ? this.game.mapManager.playerBase : this.game.mapManager.enemyBase; }
    /** Position of the *opponent's* base (attack target). */
    private get theirBase() { return this.isPlayerSide ? this.game.mapManager.enemyBase : this.game.mapManager.playerBase; }

    // ── Flow-field helpers ───────────────────────────────────────────
    private get mainFlowField()  { return this.isPlayerSide ? this.game.pathfindingManager.playerAIFlowField!  : this.game.pathfindingManager.enemyFlowField; }
    private get flankFlowField() { return this.isPlayerSide ? this.game.pathfindingManager.playerAIFlankFlowField! : this.game.pathfindingManager.enemyFlankFlowField; }

    // ── Squad ID helpers (each side uses distinct squad IDs) ─────────
    private get mainSquadId()  { return this.isPlayerSide ? 12 : 10; }
    private get flankSquadId() { return this.isPlayerSide ? 13 : 11; }
    private get obeliskSquadId() { return this.isPlayerSide ? 15 : 14; }
    private get scoutSquadId() { return this.isPlayerSide ? 17 : 16; }
    private get objectiveSquadId() { return this.isPlayerSide ? 19 : 18; }

    public getDifficultyProfile(): AIDifficultyProfile {
        return getAIDifficultyProfile(this.game.aiDifficulty || this.game.currentScenario?.aiDifficulty);
    }

    public getPersonalityProfile(): AIPersonalityProfile {
        return getAIPersonalityProfile(this.game.aiPersonality);
    }

    public getEffectiveTargets(): { maxWorkers: number; targetTowers: number; waveTargetSize: number; initialWaveTimer: number } {
        const profile = this.getDifficultyProfile();
        const personality = this.getPersonalityProfile();
        return {
            maxWorkers: Math.max(4, Math.round(profile.maxWorkers * personality.maxWorkersScale)),
            targetTowers: Math.max(0, this.currentWave + 1 + personality.towerTargetBonus),
            waveTargetSize: Math.max(4, Math.round((10 + this.currentWave * 5) * profile.waveSizeScale * personality.waveSizeScale)),
            initialWaveTimer: Math.max(12, Math.round(profile.initialWaveTimer * personality.waveTimerScale)),
        };
    }

    constructor(game: Game, isPlayerSide: boolean = false) {
        this.game = game;
        this.isPlayerSide = isPlayerSide;
    }
    
    public resetForScenario() {
        const profile = this.getDifficultyProfile();
        const personality = this.getPersonalityProfile();
        this.currentWave = profile.startingWave;
        this.waveTimer = Math.max(12, Math.round(profile.initialWaveTimer * personality.waveTimerScale));
        this.aiUpgradeArmor = profile.startingUpgrades.armor;
        this.aiUpgradeMelee = profile.startingUpgrades.melee;
        this.aiUpgradeRanged = profile.startingUpgrades.ranged;
        this.timeSinceAiUpdate = 0;
        this.scoutTimer = 0;
        this.scoutWaypointIndex = 0;
        this.retreatingHeroIds.clear();
        this.lastCounterPlan = null;
        this.lastObjectiveRaid = null;
        this.lastPosture = 'Gathering';
        this.lastHeroRetreating = false;
        this.lastWeatherDirective = null;
        this.formationMemory.lastMainFormation = 0;
        this.formationMemory.lastFlankFormation = 0;
        this.formationMemory.lastFormationEvalTime = -999;
        this.escortMilestones = [2400, 1800, 1200, 600];
        this.scriptedEventFlags.clear();
        this.citadelStage = 1;
        this.sirenStage = 1;
        this.lichBossId = -1;
        this.lichPhase = 1;
        this.lichFrostNovaTimer = 4.0;
        this.lichSummonTimer = 10.0;
        this.lichDeathAndDecayTimer = 12.0;
        this.citadelCounterAttackTimer = 75.0;
    }

    public getTacticalTelemetry(): AITacticalTelemetry {
        const profile = this.getDifficultyProfile();
        const personality = this.getPersonalityProfile();
        return {
            difficulty: profile.level,
            personalityName: personality.label,
            posture: this.lastPosture,
            counterFocus: this.lastCounterPlan?.focus ?? 'Balanced',
            counterFocusLabel: this.lastCounterPlan?.focusLabel ?? 'Balanced Forces',
            activeObjectiveRaid: this.lastObjectiveRaid?.active ? this.lastObjectiveRaid : null,
            heroRetreating: this.lastHeroRetreating,
            wave: this.currentWave,
            weatherDirective: this.lastWeatherDirective,
        };
    }
    private escortMilestones: number[] = [];
    private scriptedEventFlags: Set<string> = new Set();
    private citadelStage: number = 1;
    private sirenStage: number = 1;
    private lichBossId: number = -1;
    private lichPhase: number = 1;
    private lichFrostNovaTimer: number = 4.0;
    private lichSummonTimer: number = 10.0;
    private lichDeathAndDecayTimer: number = 12.0;
    private citadelCounterAttackTimer: number = 75.0;

    private updateScriptedScenarioEvents(dt: number) {
        if (this.isPlayerSide) return;
        const scId = this.game.currentScenario?.id;
        const time = this.game.gameTime;

        if (scId === 'highseas_ch1') {
            // Ch 1: Isle of Daggers (Naval strike flotillas)
            if (time > 90 && !this.scriptedEventFlags.has('hs1_flotilla')) {
                this.scriptedEventFlags.add('hs1_flotilla');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                materialize(this.game.combatManager.spawnFrigate(1, ex - 200, ey - 100), 'reinforcement');
                materialize(this.game.combatManager.spawnFrigate(1, ex - 200, ey + 100), 'reinforcement');
                this.game.triggerAttackAlert(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y);
            }
            if (time > 180 && !this.scriptedEventFlags.has('hs1_battleship')) {
                this.scriptedEventFlags.add('hs1_battleship');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                materialize(this.game.combatManager.spawnBattleship(1, ex - 250, ey), 'reinforcement');
            }
        } else if (scId === 'highseas_ch2') {
            // Ch 2: Bastion of Ironclad (Wave assault against gate)
            if (time > 60 && !this.scriptedEventFlags.has('hs2_wave1')) {
                this.scriptedEventFlags.add('hs2_wave1');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                materialize(this.game.combatManager.spawnCatapult(1, ex - 50, ey - 50), 'reinforcement');
                materialize(this.game.combatManager.spawnFighter(1, ex, ey - 50), 'reinforcement');
                materialize(this.game.combatManager.spawnFighter(1, ex + 50, ey - 50), 'reinforcement');
                this.game.triggerAttackAlert(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y + 500);
            }
            if (time > 180 && !this.scriptedEventFlags.has('hs2_wave2_zep')) {
                this.scriptedEventFlags.add('hs2_wave2_zep');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                const zep = materialize(this.game.combatManager.spawnAirTransport(1, ex, ey), 'reinforcement');
                const g1 = materialize(this.game.combatManager.spawnPikeman(1, ex, ey), 'reinforcement');
                const g2 = materialize(this.game.combatManager.spawnPikeman(1, ex, ey), 'reinforcement');
                this.game.combatManager.garrisonUnit(g1, zep);
                this.game.combatManager.garrisonUnit(g2, zep);
                this.game.triggerAttackAlert(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y);
            }
            if (time > 300 && !this.scriptedEventFlags.has('hs2_final_siege')) {
                this.scriptedEventFlags.add('hs2_final_siege');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                materialize(this.game.combatManager.spawnBatteringRam(1, ex - 60, ey), 'reinforcement');
                materialize(this.game.combatManager.spawnBatteringRam(1, ex + 60, ey), 'reinforcement');
                materialize(this.game.combatManager.spawnCatapult(1, ex, ey - 60), 'reinforcement');
            }
        } else if (scId === 'highseas_ch3') {
            // Ch 3: Operation Skyfall
            if (time > 120 && !this.scriptedEventFlags.has('hs3_air_patrol')) {
                this.scriptedEventFlags.add('hs3_air_patrol');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                materialize(this.game.combatManager.spawnRimeDrake(1, ex - 80, ey + 100), 'reinforcement');
                materialize(this.game.combatManager.spawnStoneshrike(1, ex + 80, ey + 100), 'reinforcement');
                materialize(this.game.combatManager.spawnStoneshrike(1, ex, ey + 120), 'reinforcement');
                this.game.triggerAttackAlert(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y);
            }
        } else if (scId === 'highseas_ch4') {
            // Ch 4: The Siege of Kul Tiras
            if (time > 150 && !this.scriptedEventFlags.has('hs4_naval_strike')) {
                this.scriptedEventFlags.add('hs4_naval_strike');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                materialize(this.game.combatManager.spawnBoneGalleon(1, ex - 100, ey + 200), 'reinforcement');
                materialize(this.game.combatManager.spawnWraithRaider(1, ex + 100, ey + 200), 'reinforcement');
                materialize(this.game.combatManager.spawnWraithRaider(1, ex, ey + 220), 'reinforcement');
                this.game.triggerAttackAlert(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y);
            }
            if (time > 270 && !this.scriptedEventFlags.has('hs4_air_drop')) {
                this.scriptedEventFlags.add('hs4_air_drop');
                const ex = this.myBase.x;
                const ey = this.myBase.y;
                const zep1 = materialize(this.game.combatManager.spawnAirTransport(1, ex - 100, ey), 'reinforcement');
                const zep2 = materialize(this.game.combatManager.spawnAirTransport(1, ex + 100, ey), 'reinforcement');
                for (let i = 0; i < 3; i++) {
                    const u1 = materialize(this.game.combatManager.spawnSkeleton(1, ex, ey), 'reinforcement');
                    const u2 = materialize(this.game.combatManager.spawnZombie(1, ex, ey), 'reinforcement');
                    this.game.combatManager.garrisonUnit(u1, zep1);
                    this.game.combatManager.garrisonUnit(u2, zep2);
                }
                this.game.triggerAttackAlert(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y);
            }
        } else if (scId === 'siege_citadel') {
            // Find or confirm High Rimecaller Boss Entity
            if (this.lichBossId === -1 || Combat.hp[this.lichBossId] <= 0 || (Masks[this.lichBossId] & ComponentMask.Combat) === 0) {
                for (const i of snapshotActiveEntities()) {
                    if (UnitType[i] === 37 && Faction[i] === 1 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                        this.lichBossId = i;
                        break;
                    }
                }
            }

            // --- STAGE 1: Outer Gate & Perimeter Defense ---
            if (this.citadelStage === 1) {
                let outerGateAlive = false;
                for (const i of snapshotActiveEntities()) {
                    if (UnitType[i] === 32 && Faction[i] === 1 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                        if (Transform.y[i] >= 1350 && Transform.y[i] <= 1450) {
                            outerGateAlive = true;
                            break;
                        }
                    }
                }

                if (!outerGateAlive) {
                    this.citadelStage = 2;
                    if (this.game.currentScenario?.objectives?.[0]) {
                        (this.game.currentScenario.objectives[0] as any).isCompleted = true;
                    }
                    this.game.audio.playAgeUpFanfare();
                    this.game.cameraShake = 10;
                    this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 120, '⭐ STAGE 1 COMPLETE: Outer Gate Breached!', false, 0xfbbf24);
                    this.game.triggerAttackAlert(1200, 1400);

                    // Courtyard defenders alert & reinforce choke
                    for (const i of snapshotActiveEntities()) {
                        if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 1 && (UnitType[i] === 18 || UnitType[i] === 16)) {
                            if (Transform.y[i] >= 800 && Transform.y[i] <= 1100) {
                                Transform.prevY[i] = Transform.y[i];
                                Transform.y[i] = Math.min(1060, Transform.y[i] + 40);
                            }
                        }
                    }
                }
            }

            // --- STAGE 2: Inner Bastion & Courtyard Lieutenants ---
            if (this.citadelStage === 2) {
                let necroAlive = false;
                let courtyardTowersAlive = false;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 1 && Combat.hp[i] > 0) {
                        if (UnitType[i] === 19 && Transform.y[i] >= 750 && Transform.y[i] <= 1150) {
                            necroAlive = true;
                        }
                        if (UnitType[i] === 45 && Transform.y[i] >= 850 && Transform.y[i] <= 1050) {
                            courtyardTowersAlive = true;
                        }
                    }
                }

                if (!necroAlive && !courtyardTowersAlive) {
                    this.citadelStage = 3;
                    if (this.game.currentScenario?.objectives?.[1]) {
                        (this.game.currentScenario.objectives[1] as any).isCompleted = true;
                    }
                    this.game.audio.playAgeUpFanfare();
                    this.game.cameraShake = 12;
                    this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 120, '⭐ STAGE 2 COMPLETE: Inner Bastion Secured!', false, 0xfbbf24);
                    this.game.triggerAttackAlert(1200, 430);
                }
            }

            // --- HIGH RIMECALLER BOSS MULTI-PHASE SCRIPTING ---
            if (this.lichBossId !== -1 && (Masks[this.lichBossId] & ComponentMask.Combat) !== 0 && Combat.hp[this.lichBossId] > 0) {
                const lx = Transform.x[this.lichBossId];
                const ly = Transform.y[this.lichBossId];
                const hp = Combat.hp[this.lichBossId];
                const maxHp = Combat.maxHp[this.lichBossId];

                // Phase 2 Transition Check (< 50% HP)
                if (hp <= maxHp * 0.5 && this.lichPhase === 1) {
                    this.lichPhase = 2;
                    this.game.cameraShake = 20;
                    this.game.effectManager.addShockwave(lx, ly, 380, 0x7e22ce, 0.8, 6, 0.35);
                    this.game.effectManager.addMagicRune(lx, ly, 95, 0x9333ea, 'skull', 2.5);
                    this.game.audio.playHeroSpellSound('DeathAndDecay', lx, ly, this.game.camera.x, this.game.camera.y);
                    this.game.renderManager.spawnDamageText(lx, ly - 50, '⚡ PHASE 2: HIGH RIMECALLER UNLEASHED! ⚡', false, 0xd946ef);

                    // Spawn Giant Fleshhulks as bodyguards
                    materialize(this.game.combatManager.spawnGiantZombie(1, lx - 70, ly + 30), 'reinforcement');
                    materialize(this.game.combatManager.spawnGiantZombie(1, lx + 70, ly + 30), 'reinforcement');
                    this.game.triggerAttackAlert(lx, ly);
                }

                // Check for engaged player units (< 380px)
                let playerNearby = false;
                for (const j of snapshotActiveEntities()) {
                    if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === 0 && Combat.hp[j] > 0) {
                        const dx = lx - Transform.x[j];
                        const dy = ly - Transform.y[j];
                        if (dx * dx + dy * dy < 380 * 380) {
                            playerNearby = true;
                            break;
                        }
                    }
                }

                if (playerNearby) {
                    // Frost Nova
                    this.lichFrostNovaTimer -= dt;
                    const novaCd = this.lichPhase === 1 ? 8.0 : 5.0;
                    if (this.lichFrostNovaTimer <= 0) {
                        this.lichFrostNovaTimer = novaCd;
                        this.game.effectManager.addShockwave(lx, ly, 240, 0x38bdf8, 0.6, 5, 0.3);
                        this.game.effectManager.addMagicRune(lx, ly, 60, 0x0284c7, 'frost', 1.0);
                        this.game.audio.playHeroSpellSound('FrostNova', lx, ly, this.game.camera.x, this.game.camera.y);
                        this.game.renderManager.spawnDamageText(lx, ly - 25, '❄️ Frost Nova!', false, 0x38bdf8);

                        for (const j of snapshotActiveEntities()) {
                            if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === 0 && Combat.hp[j] > 0) {
                                const dx = lx - Transform.x[j];
                                const dy = ly - Transform.y[j];
                                if (dx * dx + dy * dy < 240 * 240) {
                                    const dmg = 85;
                                    Combat.hp[j] -= dmg;
                                    StatusEffects.slowTimer[j] = 5.0;
                                    this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], dmg, false, 0x88ccff);
                                    if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                                }
                            }
                        }
                    }

                    // Skeleton Summons
                    this.lichSummonTimer -= dt;
                    const summonCd = this.lichPhase === 1 ? 12.0 : 8.5;
                    if (this.lichSummonTimer <= 0) {
                        this.lichSummonTimer = summonCd;
                        this.game.effectManager.addMagicRune(lx, ly, 45, 0x84cc16, 'circle', 0.8);
                        this.game.renderManager.spawnDamageText(lx, ly - 25, '💀 Rise, Undead!', false, 0x84cc16);
                        materialize(this.game.combatManager.spawnSkeleton(1, lx - 40, ly + 30), 'reinforcement');
                        materialize(this.game.combatManager.spawnSkeleton(1, lx + 40, ly + 30), 'reinforcement');
                        if (this.lichPhase === 2) {
                            materialize(this.game.combatManager.spawnSkeletonArcher(1, lx, ly + 40), 'reinforcement');
                        }
                    }

                    // Phase 2: Expanding Death & Decay Dark Zone
                    if (this.lichPhase === 2) {
                        this.lichDeathAndDecayTimer -= dt;
                        if (this.lichDeathAndDecayTimer <= 0) {
                            this.lichDeathAndDecayTimer = 13.0;
                            this.game.cameraShake = 12;
                            this.game.effectManager.addGroundEffect(lx, ly, 320, 'DeathAndDecay', 4.5, 0x9333ea);
                            this.game.effectManager.addMagicRune(lx, ly, 85, 0x9333ea, 'skull', 2.0);
                            this.game.effectManager.addShockwave(lx, ly, 320, 0x7e22ce, 0.7, 5, 0.3);
                            this.game.audio.playHeroSpellSound('DeathAndDecay', lx, ly, this.game.camera.x, this.game.camera.y);
                            this.game.renderManager.spawnDamageText(lx, ly - 35, '☠️ Death & Decay!', false, 0x9333ea);

                            for (const j of snapshotActiveEntities()) {
                                if ((Masks[j] & ComponentMask.Combat) !== 0 && Faction[j] === 0 && Combat.hp[j] > 0) {
                                    const dx = lx - Transform.x[j];
                                    const dy = ly - Transform.y[j];
                                    if (dx * dx + dy * dy < 320 * 320) {
                                        const drainDmg = Math.max(120, Math.round(Combat.maxHp[j] * 0.35));
                                        Combat.hp[j] -= drainDmg;
                                        this.game.renderManager.spawnDamageText(Transform.x[j], Transform.y[j], drainDmg, false, 0x9333ea);
                                        if (Combat.hp[j] <= 0) this.game.destroyEntity(j);
                                    }
                                }
                            }
                        }
                    }
                }
            } else if (this.citadelStage === 3 && this.lichBossId !== -1) {
                if (this.game.currentScenario?.objectives?.[2]) {
                    (this.game.currentScenario.objectives[2] as any).isCompleted = true;
                }
            }

            // Minor Harass / Counter-attacks from Citadel towards player camp
            this.citadelCounterAttackTimer -= dt;
            if (this.citadelCounterAttackTimer <= 0) {
                this.citadelCounterAttackTimer = 80.0;
                const raid1 = materialize(this.game.combatManager.spawnSkeleton(1, 1200 - 30, 1100), 'reinforcement');
                const raid2 = materialize(this.game.combatManager.spawnSkeleton(1, 1200 + 30, 1100), 'reinforcement');
                const raid3 = materialize(this.game.combatManager.spawnSkeletonArcher(1, 1200, 1080), 'reinforcement');
                Squad[raid1] = this.mainSquadId;
                Squad[raid2] = this.mainSquadId;
                Squad[raid3] = this.mainSquadId;
                SquadTargetX[this.mainSquadId] = this.game.mapManager.playerBase.x;
                SquadTargetY[this.mainSquadId] = this.game.mapManager.playerBase.y;
            }
        } else if (scId === 'archipelago_sirens') {
            const wrecksSalvaged = (this.game as any).salvagedShipwreckCount || 0;

            // Stage 1: Salvage 2 Sunken Shipwrecks & Clear Corsair Skiffs
            if (this.sirenStage === 1) {
                let corsairsAlive = 0;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 1 && Combat.hp[i] > 0) {
                        // Check hostile skiffs in western channel
                        if (UnitType[i] === 59 && Transform.x[i] < this.game.cols * 10) {
                            corsairsAlive++;
                        }
                    }
                }

                if (wrecksSalvaged >= 2 && corsairsAlive === 0) {
                    this.sirenStage = 2;
                    if (this.game.currentScenario?.objectives?.[0]) {
                        (this.game.currentScenario.objectives[0] as any).isCompleted = true;
                    }
                    this.game.audio.playAgeUpFanfare();
                    this.game.cameraShake = 12;
                    this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 120, '⭐ STAGE 1 COMPLETE: Sunken Wrecks Salvaged! Central Vortex Stirs...', false, 0xfbbf24);
                    this.game.triggerAttackAlert(this.game.cols * 10, this.game.rows * 10);
                }
            }

            // Stage 2: Slay Abyssal Kraken in Central Vortex
            if (this.sirenStage === 2) {
                let krakenAlive = false;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && UnitType[i] === 156 && Combat.hp[i] > 0) {
                        krakenAlive = true;
                        break;
                    }
                }

                if (!krakenAlive) {
                    this.sirenStage = 3;
                    if (this.game.currentScenario?.objectives?.[1]) {
                        (this.game.currentScenario.objectives[1] as any).isCompleted = true;
                    }
                    this.game.audio.playAgeUpFanfare();
                    this.game.cameraShake = 15;
                    this.game.renderManager.spawnDamageText(this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y - 120, '⭐ STAGE 2 COMPLETE: Abyssal Kraken Slain! Sea Lanes Cleared for Invasion!', false, 0x38bdf8);
                    this.game.triggerAttackAlert(this.game.mapManager.enemyBase.x, this.game.mapManager.enemyBase.y);

                    // Clear Central Vortex Whirlpool
                    this.game.navalManager.clearMaelstroms();
                    this.game.renderManager.spawnDamageText(this.game.cols * 10, this.game.rows * 10, '🌊 Vortex Calmed!', false, 0x38bdf8);
                }
            }

            // Stage 3: Breach Coastal Shore Batteries & Destroy Enemy Citadel
            if (this.sirenStage === 3) {
                let coastalBatteriesAlive = 0;
                let enemyBaseAlive = false;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 1 && Combat.hp[i] > 0) {
                        if (UnitType[i] === 168) coastalBatteriesAlive++;
                        if (isTownHall(UnitType[i])) enemyBaseAlive = true;
                    }
                }

                if (coastalBatteriesAlive === 0 && !enemyBaseAlive) {
                    if (this.game.currentScenario?.objectives?.[2]) {
                        (this.game.currentScenario.objectives[2] as any).isCompleted = true;
                    }
                }
            }

            // Optional Bonus Objective: Salvage all 3 Sunken Shipwrecks
            if (wrecksSalvaged >= 3) {
                if (this.game.currentScenario?.objectives?.[3]) {
                    (this.game.currentScenario.objectives[3] as any).isCompleted = true;
                }
            }
        }
    }

    public update(dt: number) {
        if (this.game.isGameOver) return;
        this.updateScriptedScenarioEvents(dt);
        
        const profile = this.getDifficultyProfile();
        this.timeSinceAiUpdate += dt;
        this.scoutTimer += dt;
        if (this.timeSinceAiUpdate >= profile.decisionIntervalSec) {
            this.timeSinceAiUpdate = 0;

            maintainAIWorkers({
                myFactionId: this.myFactionId,
                currentWave: this.currentWave,
                myBase: this.myBase,
                profile,
                personality: this.getPersonalityProfile(),
                getGold: () => this.gold,
                setGold: (v) => { this.gold = v; },
                spawnWorker: (x, y, fac) => this.game.combatManager.spawnWorker(x, y, fac),
            });

            this.updateExpansion();
            this.updateTargeting(profile);
            this.updateAICreepingAndBossContest();

            if (this.scoutTimer >= profile.scoutIntervalSec) {
                this.scoutTimer = 0;
                this.dispatchScout();
            }
        }

        const obj = this.game.currentScenario?.objectives[0];
        
        // Endless Sandbox scenario shouldn't block waves, but wait, sandbox actually *does* have waves now if we want,
        if (!obj) {
            return;
        }

        let kingY = 0;
        if (obj.type === 'Escort') {
            // Escort logic only applies to the enemy-side director
            if (this.isPlayerSide) return;
            for (const i of snapshotActiveEntities()) {
                if ((Masks[i] & ComponentMask.UnitType) !== 0 && UnitType[i] === 15 && Faction[i] === 0) {
                    kingY = Transform.y[i];
                    break;
                }
            }
            if (this.escortMilestones.length > 0 && kingY < this.escortMilestones[0] && kingY > 0) {
                this.escortMilestones.shift();
                this.currentWave += 2;
                this.gold += 500;
                this.myFood += 500;
            }
            return;
        }
    }

    
    private assessPlayerThreat(): EnemyThreatProfile {
        return scanEnemyThreatProfile(this.myFactionId, this.enemyFactionId);
    }

    private dispatchScout() {
        this.scoutWaypointIndex = dispatchAIScout({
            game: this.game,
            myFactionId: this.myFactionId,
            theirBase: this.theirBase,
            scoutSquadId: this.scoutSquadId,
            scoutWaypointIndex: this.scoutWaypointIndex,
        });
    }

    private updateExpansion() {
        const threat = this.assessPlayerThreat();
        runAIExpansionPlanner({
            game: this.game,
            myFactionId: this.myFactionId,
            theirBase: this.theirBase,
            currentWave: this.currentWave,
            difficulty: this.getDifficultyProfile().level,
            personality: this.getPersonalityProfile(),
            threat,
            getGold: () => this.gold,
            setGold: (v) => { this.gold = v; },
            getWood: () => this.myWood,
            setWood: (v) => { this.myWood = v; },
            getStone: () => this.myStone,
            setStone: (v) => { this.myStone = v; },
        });
    }

    private updateTargeting(profile: AIDifficultyProfile) {
        if (this.game.currentScenario?.id === 'siege_citadel' && !this.isPlayerSide) {
            // In Siege of the Dread Citadel, garrisoned bastions guard their defensive posts
            return;
        }
        const personality = this.getPersonalityProfile();
        const weatherTiming = evaluateWeatherCelestialWaveTiming({
            myFactionName: this.myFactionName,
            weather: this.game.weatherManager?.currentWeather ?? 'Clear',
            season: GlobalCelestialState.currentSeason,
            isDay: GlobalCelestialState.isDay,
            celestialEvent: GlobalCelestialState.currentEvent,
            isWaterFrozen: Boolean(this.game.mapManager?.isWaterFrozen),
        });
        this.lastWeatherDirective = weatherTiming.reason;

        const baseWaveTarget = Math.max(4, Math.round((10 + this.currentWave * 5) * profile.waveSizeScale * personality.waveSizeScale));
        const waveTargetSize = Math.max(4, Math.round(baseWaveTarget * weatherTiming.waveSizeMultiplier));

        const census = collectAIArmyCensus({
            myFactionId: this.myFactionId,
            enemyFactionId: this.enemyFactionId,
            mainSquadId: this.mainSquadId,
            flankSquadId: this.flankSquadId,
            objectiveSquadId: this.objectiveSquadId,
            scoutSquadId: this.scoutSquadId,
            obeliskSquadId: this.obeliskSquadId,
            retreatingHeroIds: this.retreatingHeroIds,
        });

        const threat = this.assessPlayerThreat();
        const counterPlan = computeCounterUnitPlan(threat, profile.level, personality.id, census.injuredAllyRatio);
        this.lastCounterPlan = counterPlan;

        runAIArmyProduction({
            myFactionId: this.myFactionId,
            myFactionName: this.myFactionName,
            myBarracks: census.myBarracks,
            mySiegeWorkshops: census.mySiegeWorkshops,
            myDocks: census.myDocks,
            myAirBuildings: census.myAirBuildings,
            currentArmySize: census.currentArmySize,
            waveTargetSize,
            counterPlan,
            getTownHallTier: (fac) => this.game.getTownHallTier(fac),
            getBuildingQueue: (bId) => this.game.getBuildingQueue(bId),
            queueUnit: (bId, key, fac) => this.game.queueUnit(bId, key, fac),
        });

        // Wave State Transitions & Milestone Tech Progression
        if (this.aiState === 'Gathering' && census.currentArmySize >= waveTargetSize) {
            this.aiState = 'Attacking';
            this.flankPhase = 'Positioning';
            this.flankTimer = 0;
            this.currentWave++;

            const upgrades = applyWaveMilestoneTechUpgrades(this.myFactionId, this.currentWave);
            this.aiUpgradeMelee += upgrades.meleeDelta;
            this.aiUpgradeRanged += upgrades.rangedDelta;
            this.aiUpgradeArmor += upgrades.armorDelta;

            const camCx = -this.game.camera.x + (typeof window !== 'undefined' ? window.innerWidth / 2 : 0);
            const camCy = -this.game.camera.y + (typeof window !== 'undefined' ? window.innerHeight / 2 : 0);
            this.game.audio.playSpatial('alert', camCx, camCy, camCx, camCy);
        } else if (this.aiState === 'Attacking' && census.currentArmySize < 3) {
            this.aiState = 'Gathering';
            if (!this.isPlayerSide) {
                this.game.onWaveCleared(this.currentWave);
            }
        }

        const heroTactics = updateAIHeroTactics({
            game: this.game,
            myFactionId: this.myFactionId,
            myFactionName: this.myFactionName,
            myBase: this.myBase,
            theirBase: this.theirBase,
            myBaseId: census.myBaseId,
            necroId: census.necroId,
            targetId: census.targetId,
            enemyTotalHP: census.enemyTotalHP,
            myTowers: census.myTowers,
            obeliskSquadId: this.obeliskSquadId,
            mainSquadId: this.mainSquadId,
            difficulty: profile.level,
            personality: personality.id,
            retreatingHeroIds: this.retreatingHeroIds,
            getGold: () => this.gold,
            setGold: (v) => { this.gold = v; },
            getWood: () => this.myWood,
            setWood: (v) => { this.myWood = v; },
            getStone: () => this.myStone,
            setStone: (v) => { this.myStone = v; },
            collectOccupied: () => collectExistingStructurePositions(this.game),
            findSafeSpot: (ox, oy, minR, maxR, occupied, options) =>
                findSafeAISpot(this.game, ox, oy, minR, maxR, occupied, options),
        });
        this.lastHeroRetreating = heroTactics.heroRetreating;

        // Dispatch nimble raid squad to contest or defend Skirmish Objectives (Shrine, Depot, Relic)
        this.lastObjectiveRaid = updateObjectiveRaidSquad({
            myFactionId: this.myFactionId,
            enemyFactionId: this.enemyFactionId,
            objectiveSquadId: this.objectiveSquadId,
            mainSquadId: this.mainSquadId,
            myBaseX: this.myBase.x,
            myBaseY: this.myBase.y,
            difficulty: profile.level,
            personality: personality.id,
            baseUnderAttack: threat.enemyNearBase,
            availableArmyCount: census.currentArmySize,
        });

        // AI Economic Balancing & Marketplace Trading
        runAIMarketTrading({
            myFactionId: this.myFactionId,
            profile,
            personality,
            gold: this.gold,
            wood: this.myWood,
            stone: this.myStone,
            sellCommodity: (fac, res, amt) => this.game.economyManager.sellCommodity(fac, res, amt),
            buyCommodity: (fac, res, amt) => this.game.economyManager.buyCommodity(fac, res, amt),
        });

        // Tactical Wave Maneuvers, Retreat, Defense & Counter-Formations
        const maneuver = executeAIWaveManeuvers({
            myFactionId: this.myFactionId,
            enemyFactionId: this.enemyFactionId,
            mainSquadId: this.mainSquadId,
            flankSquadId: this.flankSquadId,
            cols: this.game.cols,
            rows: this.game.rows,
            gameTime: this.game.gameTime,
            simTick: this.game.simTick,
            aiState: this.aiState,
            flankPhase: this.flankPhase,
            flankTimer: this.flankTimer,
            aiPersonality: this.game.aiPersonality,
            profile,
            personality,
            myBase: this.myBase,
            theirBase: this.theirBase,
            rallyPoint: this.rallyPoint,
            enemyNearBase: threat.enemyNearBase,
            objectiveRaidActive: Boolean(this.lastObjectiveRaid?.active),
            preferFrozenRiverFlank: weatherTiming.preferFrozenRiverFlank,
            census,
            formationMemory: this.formationMemory,
            unclearedCamp: this.game.creepManager.camps.find((c) => !c.isCleared),
            routeMainSquad: (col, row) => this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{ col, row }]),
            routeFlankSquad: (col, row) => this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{ col, row }]),
            replayManager: this.game.replayManager,
        });

        this.lastPosture = maneuver.posture;
        this.flankPhase = maneuver.flankPhase;
        this.flankTimer = maneuver.flankTimer;
    }

    private updateAICreepingAndBossContest() {
        runAICreepingAndSpecializedStrategies({
            game: this.game,
            isPlayerSide: this.isPlayerSide,
            myFactionId: this.myFactionId,
            enemyFactionId: this.enemyFactionId,
            myFactionName: this.myFactionName,
            currentWave: this.currentWave,
            aiState: this.aiState,
            mainSquadId: this.mainSquadId,
            flankSquadId: this.flankSquadId,
            myBase: this.myBase,
            theirBase: this.theirBase,
            getGold: () => this.gold,
            setGold: (v) => { this.gold = v; },
            getWood: () => this.myWood,
            setWood: (v) => { this.myWood = v; },
            getStone: () => this.myStone,
            setStone: (v) => { this.myStone = v; },
            getWaveTimer: () => this.waveTimer,
            setWaveTimer: (v) => { this.waveTimer = v; },
            routeMainSquad: (col, row) => this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{ col, row }]),
            routeFlankSquad: (col, row) => this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{ col, row }]),
        });
    }
}



