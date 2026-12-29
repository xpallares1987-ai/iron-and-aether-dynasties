import { simulationRandom } from '../core/DeterministicRandom';
import { Masks, ComponentMask, Combat, Faction, UnitType, snapshotActiveEntities, Transform, Squad, UnitStance, SquadTargetX, SquadTargetY, FormationOffsetX, FormationOffsetY, GroundItems, OutpostState, UnitLayer, WorkerState, AerialState, Flying, GlobalCelestialState, TunnelBorerState, TransitTubeGarrison, EarthShakerState, ActiveSatchelCharges, EspionageState, GlobalEspionageTech, CityStates, MajorDiplomacy, WorldBossState, StatusEffects, MoraleState } from '../ecs/Components';
import type { Game } from '../Game';
import { isTownHall, isBuildingType } from '../ecs/structureTypes';
import { beginConstruction } from '../economy/Construction';
import { buildTimeSeconds } from '../economy/ConstructionRules';
import { materialize } from '../economy/Materialize';
import { getAIDifficultyProfile, type AIDifficultyProfile } from './AIDifficulty';
import { getAIPersonalityProfile, type AIPersonalityProfile } from './AIPersonality';
import { analyzeEnemyComposition, chooseAICounterFormation } from './AITacticalFormations';
import { computeFormationOffsets, getFormationInfo, type FormationType } from '../morale/Formations';
import {
    computeCounterUnitPlan,
    pickBarracksUnitFromPlan,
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

export type AIPostureLabel =
    | 'Gathering'
    | 'Assaulting'
    | 'Defending'
    | 'Retreating'
    | 'Raiding Objective';

export interface AITacticalTelemetry {
    difficulty: string;
    personalityName: string;
    posture: AIPostureLabel;
    counterFocus: CounterFocusId;
    counterFocusLabel: string;
    activeObjectiveRaid: ObjectiveRaidStateSnapshot | null;
    heroRetreating: boolean;
    wave: number;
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
    private lastMainFormation: FormationType = 0;
    private lastFlankFormation: FormationType = 0;
    private lastFormationEvalTime: number = -999;
    private retreatingHeroIds: Set<number> = new Set();
    private lastCounterPlan: CounterUnitPlan | null = null;
    private lastObjectiveRaid: ObjectiveRaidStateSnapshot | null = null;
    private lastPosture: AIPostureLabel = 'Gathering';
    private lastHeroRetreating: boolean = false;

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

            let myWorkerCount = 0;
            for (const i of snapshotActiveEntities()) {
                if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.myFactionId && UnitType[i] === 1) {
                    myWorkerCount++;
                }
            }

            // Target worker count scales with waves, difficulty profile, and AI personality
            const maxWorkers = Math.max(4, Math.round(profile.maxWorkers * this.getPersonalityProfile().maxWorkersScale));
            const targetWorkers = Math.min(maxWorkers, 5 + this.currentWave * 2);

            if (myWorkerCount < targetWorkers && this.gold >= 50) {
                this.gold -= 50;
                materialize(this.game.combatManager.spawnWorker(this.myBase.x + (simulationRandom() - 0.5) * 50, this.myBase.y + (simulationRandom() - 0.5) * 50, this.myFactionId), 'worker');
            }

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

    private updateArmyProduction(
        myBarracks: {id: number, x: number, y: number}[],
        mySiegeWorkshops: {id: number, x: number, y: number}[],
        myDocks: {id: number, x: number, y: number}[],
        myAirBuildings: {id: number, x: number, y: number}[],
        currentArmySize: number,
        waveTargetSize: number,
        counterPlan: CounterUnitPlan
    ) {
        if (currentArmySize >= waveTargetSize) return; // Reached pop cap for this wave
        
        for (const b of myBarracks) {
            const queue = this.game.getBuildingQueue(b.id);
            if (queue.length >= 2) continue; // Keep queue short for responsive AI
            
            const unitKey = pickBarracksUnitFromPlan(counterPlan, simulationRandom());
            this.game.queueUnit(b.id, unitKey, this.myFactionId);
        }
        
        for (const s of mySiegeWorkshops) {
            const queue = this.game.getBuildingQueue(s.id);
            if (queue.length >= 2) continue;
            const siegeUnit = counterPlan.preferSiegeRam && simulationRandom() < 0.45 ? 'BatteringRam' : 'Catapult';
            this.game.queueUnit(s.id, siegeUnit, this.myFactionId);
        }

        // Faction Naval Fleet Production
        const currentTier = this.game.getTownHallTier(this.myFactionId);
        for (const d of myDocks) {
            const queue = this.game.getBuildingQueue(d.id);
            if (queue.length >= 2) continue;
            const r = simulationRandom();
            if (currentTier >= 3 && r < 0.5) {
                this.game.queueUnit(d.id, 'Battleship', this.myFactionId);
            } else {
                this.game.queueUnit(d.id, 'Frigate', this.myFactionId);
            }
        }

        // Faction Air Wing Production
        for (const a of myAirBuildings) {
            const queue = this.game.getBuildingQueue(a.id);
            if (queue.length >= 2) continue;
            const fac = this.myFactionName;
            const r = simulationRandom();
            if (fac === 'Undead') {
                this.game.queueUnit(a.id, (currentTier >= 3 && r < 0.4) ? 'RimeDrake' : 'Stoneshrike', this.myFactionId);
            } else if (fac === 'Orcs') {
                this.game.queueUnit(a.id, 'AshwingRider', this.myFactionId);
            } else if (fac === 'NightElves') {
                this.game.queueUnit(a.id, (currentTier >= 3 && r < 0.4) ? 'Twinmaw' : 'ThornwingRider', this.myFactionId);
            } else { // Humans
                this.game.queueUnit(a.id, (currentTier >= 3 && r < 0.4) ? 'Stormwing' : 'AetherSkiff', this.myFactionId);
            }
        }
    }

    private updateTargeting(profile: AIDifficultyProfile) {
        if (this.game.currentScenario?.id === 'siege_citadel' && !this.isPlayerSide) {
            // In Siege of the Dread Citadel, garrisoned bastions guard their defensive posts
            return;
        }
        const personality = this.getPersonalityProfile();
        const waveTargetSize = Math.max(4, Math.round((10 + this.currentWave * 5) * profile.waveSizeScale * personality.waveSizeScale));
        let px = 0, py = 0, count = 0;
        let wx = 0, wy = 0, wCount = 0;
        let necroId = -1;
        let targetId = -1;
        
        let myTotalHP = 0;
        let enemyTotalHP = 0;
        let currentArmySize = 0;
        let myTowers: {x: number, y: number}[] = [];
        let myBarracks: {id: number, x: number, y: number}[] = [];
        let mySiegeWorkshops: {id: number, x: number, y: number}[] = [];
        let myDocks: {id: number, x: number, y: number}[] = [];
        let myAirBuildings: {id: number, x: number, y: number}[] = [];
        
        const myFac = this.myFactionId;
        const enemyFac = this.enemyFactionId;

        
        let myInjuredCount = 0;
        let myTotalCombatCount = 0;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Faction) !== 0) {
                if (Faction[i] === enemyFac) {
                    if (UnitType[i] === 1) { // Worker
                        wx += Transform.x[i];
                        wy += Transform.y[i];
                        wCount++;
                    } else if (isTownHall(UnitType[i])) { // Opponent base fallback
                        wx += Transform.x[i] * 0.1;
                        wy += Transform.y[i] * 0.1;
                        wCount += 0.1;
                    }

                    px += Transform.x[i];
                    py += Transform.y[i];
                    count++;
                    if ((Masks[i] & ComponentMask.Combat) !== 0) {
                        targetId = i;
                        enemyTotalHP += Combat.hp[i];
                    }
                } else if (Faction[i] === myFac) {
                    if (UnitType[i] === 7) myBarracks.push({id: i, x: Transform.x[i], y: Transform.y[i]});
                    if (UnitType[i] === 29) mySiegeWorkshops.push({id: i, x: Transform.x[i], y: Transform.y[i]});
                    if (UnitType[i] === 46 || UnitType[i] === 72 || UnitType[i] === 73 || UnitType[i] === 74) myDocks.push({id: i, x: Transform.x[i], y: Transform.y[i]});
                    if (UnitType[i] === 68 || UnitType[i] === 69 || UnitType[i] === 70 || UnitType[i] === 71) myAirBuildings.push({id: i, x: Transform.x[i], y: Transform.y[i]});
                    if (UnitType[i] === 19) necroId = i;
                    if (UnitType[i] === 4 || UnitType[i] === 45 || isTownHall(UnitType[i])) myTowers.push({x: Transform.x[i], y: Transform.y[i]});
                    
                    if ((Masks[i] & ComponentMask.Combat) !== 0) {
                        if (!isBuildingType(UnitType[i])) {
                            myTotalHP += Combat.hp[i];
                            if (UnitType[i] !== 1 && UnitType[i] !== 29 && UnitType[i] !== 30 && UnitType[i] !== 31) {
                                currentArmySize++;
                                myTotalCombatCount++;
                                if (Combat.maxHp[i] > 0 && Combat.hp[i] < Combat.maxHp[i] * 0.72) {
                                    myInjuredCount++;
                                }
                                // Preserve active scouts, objective raiders, and retreating heroes on their dedicated assignments
                                const isReservedSquad =
                                    Squad[i] === this.objectiveSquadId ||
                                    Squad[i] === this.scoutSquadId ||
                                    Squad[i] === this.obeliskSquadId ||
                                    this.retreatingHeroIds.has(i);
                                if (!isReservedSquad) {
                                    if (UnitType[i] === 8 || UnitType[i] === 57 || UnitType[i] === 59 || UnitType[i] === 61 || UnitType[i] === 62 || UnitType[i] === 65 || UnitType[i] === 66) {
                                        Squad[i] = this.flankSquadId;
                                    } else {
                                        Squad[i] = this.mainSquadId;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        const threat = this.assessPlayerThreat();
        const injuredAllyRatio = myTotalCombatCount > 0 ? myInjuredCount / myTotalCombatCount : 0;
        const counterPlan = computeCounterUnitPlan(threat, profile.level, personality.id, injuredAllyRatio);
        this.lastCounterPlan = counterPlan;

        this.updateArmyProduction(
            myBarracks,
            mySiegeWorkshops,
            myDocks,
            myAirBuildings,
            currentArmySize,
            waveTargetSize,
            counterPlan
        );

        // State Transitions
        if (this.aiState === 'Gathering' && currentArmySize >= waveTargetSize) {
            this.aiState = 'Attacking';
            this.flankPhase = 'Positioning';
            this.flankTimer = 0;
            this.currentWave++;
            // Tech Tree Progression
            if (this.currentWave % 2 === 0) {
                this.aiUpgradeMelee += 1;
                this.aiUpgradeRanged += 1;
            }
            if (this.currentWave % 3 === 0) {
                this.aiUpgradeArmor += 10;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === myFac) {
                        if (UnitType[i] !== 4 && UnitType[i] !== 5 && UnitType[i] !== 7 && UnitType[i] !== 9 && UnitType[i] !== 32) {
                            Combat.maxHp[i] += 10;
                            Combat.hp[i] += 10;
                        }
                    }
                }
            }
            this.game.audio.playSpatial('alert', -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2, -this.game.camera.x + window.innerWidth / 2, -this.game.camera.y + window.innerHeight / 2);
        } else if (this.aiState === 'Attacking' && currentArmySize < 3) {
            this.aiState = 'Gathering';
            if (!this.isPlayerSide) {
                this.game.onWaveCleared(this.currentWave);
            }
        }

        let myBaseId = -1;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === myFac && isTownHall(UnitType[i])) {
                myBaseId = i; break;
            }
        }

        const heroTactics = updateAIHeroTactics({
            game: this.game,
            myFactionId: this.myFactionId,
            myFactionName: this.myFactionName,
            myBase: this.myBase,
            theirBase: this.theirBase,
            myBaseId,
            necroId,
            targetId,
            enemyTotalHP,
            myTowers,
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
            availableArmyCount: currentArmySize,
        });

        // AI Economic Balancing & Marketplace Trading
        const effectiveTradeAggression = Math.min(0.85, profile.tradeAggression * personality.tradeAggressionScale);
        if (simulationRandom() < effectiveTradeAggression) {
            if (this.myWood >= 350 && this.gold < 150) {
                this.game.economyManager.sellCommodity(this.myFactionId, 'wood', 100);
            } else if (this.myStone >= 250 && this.gold < 150) {
                this.game.economyManager.sellCommodity(this.myFactionId, 'stone', 100);
            } else if (this.gold >= 400 && this.myWood < 80) {
                this.game.economyManager.buyCommodity(this.myFactionId, 'wood', 100);
            }
        }

        let isRetreating = false;
        // Tactical Retreat Logic: If AI is heavily outmatched and opponent has a solid army (> 500 HP)
        const effectiveRetreatRatio = Math.min(0.85, profile.retreatHpRatio * personality.retreatHpRatioScale);
        if (enemyTotalHP > 500 && myTotalHP < enemyTotalHP * effectiveRetreatRatio) {
            isRetreating = true;
        }

        if (isRetreating && myTowers.length > 0) {
            this.lastPosture = 'Retreating';
            // Retreat to the closest/random tower or base and adopt defensive counter-formation
            const retreatTarget = myTowers[Math.floor(simulationRandom() * myTowers.length)];
            const col = Math.floor(retreatTarget.x / 20);
            const row = Math.floor(retreatTarget.y / 20);
            if (col >= 0 && col < this.game.cols && row >= 0 && row < this.game.rows) {
                this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col, row}]);
            }
            this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col, row}]);
            this.applyAIDefensiveFormation(profile, retreatTarget.x, retreatTarget.y, true);
        } else if (this.aiState === 'Gathering') {
            // If opponent threatens our base while gathering, adopt defensive counter-formation at rally/base
            if (threat.enemyNearBase) {
                this.lastPosture = 'Defending';
                const col = Math.max(0, Math.min(this.game.cols - 1, Math.floor(this.myBase.x / 20)));
                const row = Math.max(0, Math.min(this.game.rows - 1, Math.floor(this.myBase.y / 20)));
                this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col, row}]);
                this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col, row}]);
                this.applyAIDefensiveFormation(profile, this.myBase.x, this.myBase.y, enemyTotalHP > myTotalHP * 1.15);
            } else {
                this.lastPosture = this.lastObjectiveRaid?.active ? 'Raiding Objective' : 'Gathering';
                // Check for uncleared neutral creep camps to clear during calm gathering phases
                const unclearedCamp = this.game.creepManager.camps.find(c => !c.isCleared);
                if (unclearedCamp && currentArmySize >= 4) {
                    const col = Math.max(0, Math.min(this.game.cols - 1, Math.floor(unclearedCamp.x / 20)));
                    const row = Math.max(0, Math.min(this.game.rows - 1, Math.floor(unclearedCamp.y / 20)));
                    this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col, row}]);
                    this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col, row}]);
                } else {
                    const col = Math.max(0, Math.min(this.game.cols - 1, Math.floor(this.rallyPoint.x / 20)));
                    const row = Math.max(0, Math.min(this.game.rows - 1, Math.floor(this.rallyPoint.y / 20)));
                    this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col, row}]);
                    this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col, row}]);
                }
            }
        } else {
            this.lastPosture = 'Assaulting';
            // Attacking state with Flanking Maneuvers
            this.flankTimer += profile.decisionIntervalSec;
            if (this.flankTimer > profile.flankPositioningSec) {
                this.flankPhase = 'Attacking'; // Time to strike!
            }
            
            let enemyArmyX = this.theirBase.x;
            let enemyArmyY = this.theirBase.y;
            if (count > 0) {
                enemyArmyX = px / count;
                enemyArmyY = py / count;
            }
            
            let myBaseX = this.myBase.x;
            let myBaseY = this.myBase.y;
            if (myBaseId !== -1) {
                myBaseX = Transform.x[myBaseId];
                myBaseY = Transform.y[myBaseId];
            }
            
            // Vector from my base to opponent army
            const dx = enemyArmyX - myBaseX;
            const dy = enemyArmyY - myBaseY;
            const dist = Math.hypot(dx, dy) || 1;
            const nx = dx / dist;
            const ny = dy / dist;
            
            let mainTargetX = enemyArmyX;
            let mainTargetY = enemyArmyY;
            let flankTargetX = enemyArmyX;
            let flankTargetY = enemyArmyY;
            
            if (this.flankPhase === 'Positioning') {
                // Main army holds a position just outside the opponent's base/army
                mainTargetX = enemyArmyX - nx * 400;
                mainTargetY = enemyArmyY - ny * 400;
                
                // Flank army positions to the side (orthogonal to the attack vector)
                // We'll use the normal vector (-ny, nx)
                flankTargetX = enemyArmyX - ny * 500;
                flankTargetY = enemyArmyY + nx * 500;
            }
            // If Attacking, both targets converge on the opponent's army!
            
            this.calculateAIFormations(profile, mainTargetX, mainTargetY, flankTargetX, flankTargetY);
            
            const mainCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(mainTargetX / 20)));
            const mainRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(mainTargetY / 20)));
            this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col: mainCol, row: mainRow}]);
            
            const flankCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(flankTargetX / 20)));
            const flankRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(flankTargetY / 20)));
            this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col: flankCol, row: flankRow}]);
        }
    }

    private collectOpposingCombatTypes(): number[] {
        const types: number[] = [];
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (Faction[i] !== this.enemyFactionId) continue;
            const ut = UnitType[i];
            if (ut === 1 || isBuildingType(ut)) continue;
            types.push(ut);
        }
        return types;
    }

    private applyFormationGeometry(
        units: number[],
        cx: number,
        cy: number,
        targetX: number,
        targetY: number,
        formation: FormationType,
        previousFormation: FormationType,
    ): FormationType {
        const N = units.length;
        if (N === 0) return previousFormation;
        const avgX = cx / N;
        const avgY = cy / N;
        const dx = targetX - avgX;
        const dy = targetY - avgY;
        const theta = (dx * dx + dy * dy > 100) ? Math.atan2(dy, dx) : 0;

        const offsets = computeFormationOffsets(units, formation, theta, (id) => UnitType[id]);
        for (let i = 0; i < offsets.length; i++) {
            const { entityId, offsetX, offsetY } = offsets[i];
            MoraleState.formationType[entityId] = formation;
            MoraleState.facingAngle[entityId] = theta;
            FormationOffsetX[entityId] = offsetX;
            FormationOffsetY[entityId] = offsetY;
        }

        if (formation !== previousFormation && this.game.replayManager?.isRecording) {
            const info = getFormationInfo(formation);
            this.game.replayManager.recordCombatEvent({
                timestampMs: this.game.gameTime * 1000,
                turn: Math.floor(this.game.simTick / 3),
                kind: 'formation',
                faction: this.myFactionId,
                x: avgX,
                y: avgY,
                formation,
                summary: `${this.myFactionId === 0 ? 'Player 1 AI' : 'AI Opponent'} countered with ${info.name} (${N} units)`,
                detail: info.buffSummary,
            });
        }
        return formation;
    }

    private applyAIDefensiveFormation(
        profile: AIDifficultyProfile,
        anchorX: number,
        anchorY: number,
        underHeavyPressure: boolean,
    ): void {
        if (this.game.gameTime - this.lastFormationEvalTime < 3.5) return;
        this.lastFormationEvalTime = this.game.gameTime;

        const defenders: number[] = [];
        let cx = 0;
        let cy = 0;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0) continue;
            if (Faction[i] !== this.myFactionId || Combat.hp[i] <= 0) continue;
            if (Squad[i] === this.mainSquadId || Squad[i] === this.flankSquadId) {
                defenders.push(i);
                cx += Transform.x[i];
                cy += Transform.y[i];
            }
        }
        if (defenders.length === 0) return;

        SquadTargetX[this.mainSquadId] = anchorX;
        SquadTargetY[this.mainSquadId] = anchorY;
        SquadTargetX[this.flankSquadId] = anchorX;
        SquadTargetY[this.flankSquadId] = anchorY;

        const enemyComp = analyzeEnemyComposition(this.collectOpposingCombatTypes());
        const defForm = chooseAICounterFormation({
            difficulty: profile.level,
            role: 'defense',
            squadSize: defenders.length,
            enemy: enemyComp,
            underHeavyPressure,
            personality: this.game.aiPersonality,
        });
        this.lastMainFormation = this.applyFormationGeometry(
            defenders, cx, cy, this.theirBase.x, this.theirBase.y, defForm, this.lastMainFormation
        );
    }

    private calculateAIFormations(
        profile: AIDifficultyProfile,
        mainTargetX: number,
        mainTargetY: number,
        flankTargetX: number,
        flankTargetY: number,
    ) {
        SquadTargetX[this.mainSquadId] = mainTargetX;
        SquadTargetY[this.mainSquadId] = mainTargetY;
        SquadTargetX[this.flankSquadId] = flankTargetX;
        SquadTargetY[this.flankSquadId] = flankTargetY;

        const mainUnits: number[] = [];
        const flankUnits: number[] = [];
        let mainCx = 0, mainCy = 0;
        let flankCx = 0, flankCy = 0;
        
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === this.myFactionId && Combat.hp[i] > 0) {
                if (Squad[i] === this.mainSquadId) {
                    mainUnits.push(i);
                    mainCx += Transform.x[i];
                    mainCy += Transform.y[i];
                } else if (Squad[i] === this.flankSquadId) {
                    flankUnits.push(i);
                    flankCx += Transform.x[i];
                    flankCy += Transform.y[i];
                }
            }
        }

        // Re-evaluate counter-formations on a 3.5s cadence so squads hold cohesive shape
        const shouldReeval = this.game.gameTime - this.lastFormationEvalTime >= 3.5;
        let mainForm = this.lastMainFormation;
        let flankForm = this.lastFlankFormation;
        if (shouldReeval) {
            this.lastFormationEvalTime = this.game.gameTime;
            const enemyComp = analyzeEnemyComposition(this.collectOpposingCombatTypes());
            mainForm = chooseAICounterFormation({
                difficulty: profile.level,
                role: 'assault_main',
                squadSize: mainUnits.length,
                enemy: enemyComp,
                personality: this.game.aiPersonality,
            });
            flankForm = chooseAICounterFormation({
                difficulty: profile.level,
                role: 'assault_flank',
                squadSize: flankUnits.length,
                enemy: enemyComp,
                personality: this.game.aiPersonality,
            });
        }

        this.lastMainFormation = this.applyFormationGeometry(
            mainUnits, mainCx, mainCy, mainTargetX, mainTargetY, mainForm, this.lastMainFormation
        );
        this.lastFlankFormation = this.applyFormationGeometry(
            flankUnits, flankCx, flankCy, flankTargetX, flankTargetY, flankForm, this.lastFlankFormation
        );
    }

    private updateAICreepingAndBossContest() {
        if (!this.game.heroManager) return;
        const aiHeroes = this.game.heroManager.getHeroesByFaction(this.myFactionId);
        if (aiHeroes.length === 0) return;
        const heroId = aiHeroes[0];

        // 1. Healing potion usage when HP < 35%
        if (Combat.hp[heroId] < Combat.maxHp[heroId] * 0.35) {
            const inv = this.game.heroManager.getInventory(heroId);
            const potIdx = inv.findIndex((s: any) => s && (s.itemId === 'potion_health' || s.itemId === 'scroll_healing'));
            if (potIdx !== -1) {
                this.game.heroManager.useItem(heroId, potIdx);
            }
        }

        // 2. Pickup nearby ground items within 140px
        for (const gItem of GroundItems) {
            const distSq = (Transform.x[heroId] - gItem.x) ** 2 + (Transform.y[heroId] - gItem.y) ** 2;
            if (distSq < 140 * 140) {
                Transform.x[heroId] += (gItem.x - Transform.x[heroId]) * 0.1;
                Transform.y[heroId] += (gItem.y - Transform.y[heroId]) * 0.1;
                break;
            }
        }

        // 3. Boss Raid Contesting
        // Detect if player is attacking a World Boss (92, 93, 94)
        let bossToContest = -1;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 2 && (UnitType[i] === 92 || UnitType[i] === 93 || UnitType[i] === 94)) {
                if (Combat.hp[i] < Combat.maxHp[i] * 0.85) {
                    // Check if player units are nearby
                    const pNeighbors = this.game.grid.query(Transform.x[i], Transform.y[i], 350);
                    const playerNearby = pNeighbors.some(n => Faction[n] === this.enemyFactionId);
                    if (playerNearby) {
                        bossToContest = i;
                        break;
                    }
                }
            }
        }

        if (bossToContest !== -1) {
            const bx = Transform.x[bossToContest];
            const by = Transform.y[bossToContest];
            SquadTargetX[this.mainSquadId] = bx;
            SquadTargetY[this.mainSquadId] = by;
            const bCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(bx / 20)));
            const bRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(by / 20)));
            this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col: bCol, row: bRow}]);
            return;
        }

        // 4. Early-game creep camp clearing (Waves 0-2 during gathering phase)
        if (this.aiState === 'Gathering' && this.currentWave <= 2) {
            let closestCamp = -1;
            let closestDistSq = Infinity;
            for (const i of snapshotActiveEntities()) {
                if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 2 && Combat.hp[i] > 0) {
                    // Target Green/Orange camps (83-88)
                    if (UnitType[i] >= 83 && UnitType[i] <= 88) {
                        const dSq = (Transform.x[i] - this.myBase.x) ** 2 + (Transform.y[i] - this.myBase.y) ** 2;
                        if (dSq < closestDistSq) {
                            closestDistSq = dSq;
                            closestCamp = i;
                        }
                    }
                }
            }

            if (closestCamp !== -1 && closestDistSq < 1200 * 1200) {
                const cx = Transform.x[closestCamp];
                const cy = Transform.y[closestCamp];
                SquadTargetX[this.mainSquadId] = cx;
                SquadTargetY[this.mainSquadId] = cy;
                const cCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(cx / 20)));
                const cRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(cy / 20)));
                this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col: cCol, row: cRow}]);
            }
        }

        // 5. Outpost Contesting & Capture
        let outpostToCapture = -1;
        let minOutpostDistSq = Infinity;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) !== 0 && UnitType[i] === 106 && Combat.hp[i] > 0) {
                if (OutpostState.controllingFaction[i] !== this.myFactionId) {
                    const dSq = (Transform.x[i] - this.myBase.x) ** 2 + (Transform.y[i] - this.myBase.y) ** 2;
                    if (dSq < minOutpostDistSq) {
                        minOutpostDistSq = dSq;
                        outpostToCapture = i;
                    }
                }
            }
        }
        if (outpostToCapture !== -1 && this.aiState === 'Gathering' && simulationRandom() < 0.25) {
            const ox = Transform.x[outpostToCapture];
            const oy = Transform.y[outpostToCapture];
            SquadTargetX[this.flankSquadId] = ox;
            SquadTargetY[this.flankSquadId] = oy;
            const oCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(ox / 20)));
            const oRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(oy / 20)));
            this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col: oCol, row: oRow}]);
        }

        // 6. Subterranean Underdark Cavern Flanking & Cave Portal Usage
        if (this.aiState === 'Attacking' && simulationRandom() < 0.35) {
            let nearestPortal = -1;
            let minPortalDist = Infinity;
            for (const i of snapshotActiveEntities()) {
                if ((Masks[i] & ComponentMask.Transform) !== 0 && (UnitType[i] === 118 || UnitType[i] === 119) && UnitLayer[i] === 0) {
                    const dSq = (Transform.x[i] - this.myBase.x) ** 2 + (Transform.y[i] - this.myBase.y) ** 2;
                    if (dSq < minPortalDist) {
                        minPortalDist = dSq;
                        nearestPortal = i;
                    }
                }
            }

            if (nearestPortal !== -1) {
                const px = Transform.x[nearestPortal];
                const py = Transform.y[nearestPortal];
                SquadTargetX[this.flankSquadId] = px;
                SquadTargetY[this.flankSquadId] = py;
                const pCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(px / 20)));
                const pRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(py / 20)));
                this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{ col: pCol, row: pRow }]);
            }
        }

        // 7. AI Divine Pantheon & Faction Faith Strategy
        this.updateDivinePantheonStrategy();

        // 8. AI Destructible Terrain & Siege Demolition Tactics
        this.updateSiegeTerrainTactics();

        // 9. AI Faction Tech Doctrine Strategy
        this.updateFactionDoctrineStrategy();

        // 10. AI Aerial Warfare & Flak Anti-Air Defense Strategy
        this.updateAerialWarfareStrategy();

        // 11. AI Seasonal & Celestial Tactics
        this.updateSeasonalCelestialStrategy();

        // 12. AI Subterranean Excavation, Tunnel-Borers & Earth Shakers Strategy
        this.updateSubterraneanSiegeStrategy();

        // 13. AI Espionage, Shadow Guilds, Infiltrators & Satchel Defusal Strategy
        this.updateEspionageStrategy();

        // 14. AI Diplomacy, City-State Fealty, Tribute & Extortion Strategy
        this.updateDiplomacyAndCityStateStrategy();

        // 15. AI World Boss Raids & Mythic Relic Contesting Strategy
        this.updateWorldBossRaidStrategy();
    }

    private updateDivinePantheonStrategy(): void {
        const aiFavor = this.game.aiFavor;
        const targetFac = this.myFactionId === 0 ? 1 : 0;

        // 1. Maintain 2-3 Praying Workers
        let prayingCount = 0;
        let idleWorker = -1;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === this.myFactionId && UnitType[i] === 1 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                if (WorkerState[i] === 10) prayingCount++;
                else if (WorkerState[i] === 0 || WorkerState[i] === 1) idleWorker = i;
            }
        }
        if (prayingCount < 2 && idleWorker !== -1 && simulationRandom() < 0.2) {
            WorkerState[idleWorker] = 10;
        }

        // 2. Tier 3: Summon Mythic Divine Avatar (500 Favor)
        if (aiFavor >= 500) {
            let hasAvatar = false;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && UnitType[i] >= 124 && UnitType[i] <= 127 && Combat.hp[i] > 0) {
                    hasAvatar = true;
                    break;
                }
            }
            if (!hasAvatar && (this.aiState === 'Attacking' || simulationRandom() < 0.5)) {
                this.game.combatManager.summonDivineAvatar(this.myFactionId, this.myBase.x + 30, this.myBase.y + 30);
                return;
            }
        }

        // 3. Tier 2: Celestial Wrath Rite (250 Favor)
        if (aiFavor >= 250 && simulationRandom() < 0.15) {
            // Find dense cluster of enemy units
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === targetFac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    const tx = Transform.x[i];
                    const ty = Transform.y[i];
                    const nearbyEnemies = this.game.grid.query(tx, ty, 150);
                    let count = 0;
                    for (const n of nearbyEnemies) {
                        if (Faction[n] === targetFac && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) count++;
                    }
                    if (count >= 3) {
                        this.game.combatManager.invokeCelestialWrath(this.myFactionId, tx, ty);
                        return;
                    }
                }
            }
        }

        // 4. Tier 1: Divine Blessing (100 Favor)
        if (aiFavor >= 100 && this.aiState === 'Attacking' && simulationRandom() < 0.1) {
            this.game.combatManager.invokeDivineBlessing(this.myFactionId);
        }
    }

    private updateSiegeTerrainTactics(): void {
        const targetFac = this.myFactionId === 0 ? 1 : 0;

        // 1. Build Siege Tower if enemy has walls and AI has resources
        if (this.aiState === 'Gathering' && this.gold >= 200 && this.myWood >= 150) {
            let enemyHasWalls = false;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === targetFac && UnitType[i] === 11 && Combat.hp[i] > 0) {
                    enemyHasWalls = true;
                    break;
                }
            }
            let mySiegeTowerCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && UnitType[i] === 128 && Combat.hp[i] > 0) mySiegeTowerCount++;
            }
            if (enemyHasWalls && mySiegeTowerCount === 0 && simulationRandom() < 0.25) {
                this.gold -= 200;
                this.myWood -= 150;
                materialize(this.game.combatManager.spawnSiegeTower(this.myFactionId, this.myBase.x + 40, this.myBase.y + 40), 'eliteUnit');
            }
        }

        // 2. Target Destructible Cliff Crags (130) to open choke routes
        if (this.aiState === 'Attacking' && simulationRandom() < 0.2) {
            for (const i of snapshotActiveEntities()) {
                if (UnitType[i] === 130 && Combat.hp[i] > 0) {
                    const cx = Transform.x[i];
                    const cy = Transform.y[i];
                    SquadTargetX[this.flankSquadId] = cx;
                    SquadTargetY[this.flankSquadId] = cy;
                    const cCol = Math.max(0, Math.min(this.game.cols - 1, Math.floor(cx / 20)));
                    const cRow = Math.max(0, Math.min(this.game.rows - 1, Math.floor(cy / 20)));
                    this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{ col: cCol, row: cRow }]);
                    break;
                }
            }
        }
    }

    private updateFactionDoctrineStrategy(): void {
        const facName = this.myFactionName;
        const currentDoctrine = this.isPlayerSide ? this.game.playerDoctrine : this.game.aiDoctrine;
        const currentTier = this.game.getTownHallTier(this.myFactionId);

        // 1. Choose Doctrine upon reaching Tier 2
        if (currentTier >= 2 && !currentDoctrine) {
            let chosen = '';
            const targetFac = this.myFactionId === 0 ? 1 : 0;
            const enemyFacName = this.isPlayerSide ? this.game.aiFaction : this.game.playerFaction;

            if (facName === 'Humans') {
                chosen = (enemyFacName === 'Undead' || enemyFacName === 'Orcs') ? 'ScarletCrusade' : 'KirinTor';
            } else if (facName === 'Orcs') {
                let enemyHasWalls = false;
                for (const i of snapshotActiveEntities()) {
                    if (Faction[i] === targetFac && UnitType[i] === 11 && Combat.hp[i] > 0) { enemyHasWalls = true; break; }
                }
                chosen = enemyHasWalls ? 'IronHorde' : 'Shadowmoon';
            } else if (facName === 'Undead') {
                let enemyCount = 0;
                for (const i of snapshotActiveEntities()) {
                    if (Faction[i] === targetFac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) enemyCount++;
                }
                chosen = enemyCount >= 6 ? 'CultOfTheDamned' : 'DreadlordCovenant';
            } else if (facName === 'NightElves') {
                chosen = simulationRandom() < 0.5 ? 'DruidicConclave' : 'ShadowWardens';
            }

            if (chosen) {
                this.game.consecrateDoctrine(this.myFactionId, chosen);
            }
        }

        // 2. Train Doctrine Elite Units during Gathering phase
        if (currentDoctrine && this.aiState === 'Gathering' && this.gold >= 200 && this.myWood >= 60 && simulationRandom() < 0.3) {
            let eliteCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && UnitType[i] >= 131 && UnitType[i] <= 138 && Combat.hp[i] > 0) eliteCount++;
            }
            if (eliteCount < 3) {
                this.gold -= 180;
                this.myWood -= 50;
                const bx = this.myBase.x + (simulationRandom() - 0.5) * 50;
                const by = this.myBase.y + (simulationRandom() - 0.5) * 50;

                if (currentDoctrine === 'ScarletCrusade') materialize(this.game.combatManager.spawnScarletInquisitor(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'KirinTor') materialize(this.game.combatManager.spawnArcaneGolem(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'IronHorde') materialize(this.game.combatManager.spawnIronJuggernaut(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'Shadowmoon') materialize(this.game.combatManager.spawnVoidSoulEater(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'CultOfTheDamned') materialize(this.game.combatManager.spawnPlagueFleshhulk(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'DreadlordCovenant') materialize(this.game.combatManager.spawnDreadKnight(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'DruidicConclave') materialize(this.game.combatManager.spawnDruidOfTheWild(this.myFactionId, bx, by), 'eliteUnit');
                else if (currentDoctrine === 'ShadowWardens') materialize(this.game.combatManager.spawnShadowWarden(this.myFactionId, bx, by), 'eliteUnit');
            }
        }
    }

    private updateAerialWarfareStrategy(): void {
        const targetFac = this.enemyFactionId;
        const currentTier = this.game.getTownHallTier(this.myFactionId);

        // 1. Anti-Air Flak Countering: If enemy has >= 2 flyers or Sky Citadel, upgrade Watch Towers to Flak Cannons
        let enemyFlyerCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === targetFac && Flying[i] === 1 && Combat.hp[i] > 0) {
                enemyFlyerCount++;
            }
        }

        if (enemyFlyerCount >= 2 && this.gold >= 120 && this.myWood >= 80) {
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && (UnitType[i] === 4 || UnitType[i] === 45) && Combat.hp[i] > 0) {
                    this.gold -= 120;
                    this.myWood -= 80;
                    this.game.combatManager.upgradeTowerToFlak(i);
                    break;
                }
            }
        }

        // 2. Late-Game Sky Citadel Air Armada (Tier 3)
        if (currentTier >= 3 && this.gold >= 300 && this.myWood >= 250 && this.myStone >= 100) {
            let myCitadelCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && UnitType[i] === 139 && Combat.hp[i] > 0) {
                    myCitadelCount++;
                }
            }
            if (myCitadelCount === 0) {
                this.gold -= 300;
                this.myWood -= 250;
                this.myStone -= 100;
                materialize(this.game.combatManager.spawnSkyCitadel(this.myFactionId, this.myBase.x + 50, this.myBase.y + 50), 'eliteUnit');
            }
        }

        // 3. Gearling Carpet Bomber Production & Airstrikes
        if (currentTier >= 2 && this.gold >= 180 && this.myWood >= 140 && this.aiState === 'Gathering' && simulationRandom() < 0.25) {
            let bomberCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && UnitType[i] === 140 && Combat.hp[i] > 0) {
                    bomberCount++;
                }
            }
            if (bomberCount < 2) {
                this.gold -= 180;
                this.myWood -= 140;
                materialize(this.game.combatManager.spawnCarpetBomber(this.myFactionId, this.myBase.x + 30, this.myBase.y + 30), 'eliteUnit');
            }
        }

        // 4. Execute Bomber Runs & Sky Citadel Paratrooper Drops during Attacks
        if (this.aiState === 'Attacking') {
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && Combat.hp[i] > 0) {
                    if (UnitType[i] === 140 && AerialState.isBombingRun[i] === 0) {
                        const targetX = this.theirBase.x + (simulationRandom() - 0.5) * 100;
                        const targetY = this.theirBase.y + (simulationRandom() - 0.5) * 100;
                        this.game.combatManager.initiateBombingRun(i, targetX, targetY);
                    } else if (UnitType[i] === 139 && AerialState.paratrooperCooldown[i] <= 0) {
                        const dropX = this.theirBase.x + (simulationRandom() - 0.5) * 120;
                        const dropY = this.theirBase.y + (simulationRandom() - 0.5) * 120;
                        this.game.combatManager.launchParatrooperDrop(i, dropX, dropY);
                    }
                }
            }
        }
    }

    private updateSeasonalCelestialStrategy(): void {
        const isNight = !GlobalCelestialState.isDay;
        const curEvent = GlobalCelestialState.currentEvent;
        const curSeason = GlobalCelestialState.currentSeason;
        const isUndead = this.myFactionName === 'Undead';
        const isNightElves = this.myFactionName === 'NightElves';

        // 1. Undead & Blood Moon Offensive Timing
        if ((isUndead && isNight) || curEvent === 'BloodMoon') {
            if (this.aiState === 'Gathering' && this.waveTimer > 10) {
                // Accelerate attack wave to exploit nocturnal speed & Blood Moon lifesteal
                this.waveTimer = Math.min(this.waveTimer, 5);
            }
        }

        // 2. Winter & Blizzard Frozen River Crossings / Flanking Assaults
        if ((curSeason === 'Winter' || this.game.weatherManager?.currentWeather === 'Blizzard') && this.game.mapManager.isWaterFrozen) {
            // Direct flank squad across frozen river path bypassing standard bridge chokepoints
            const flankX = (this.theirBase.x + this.myBase.x) / 2;
            const flankY = this.theirBase.y < this.myBase.y ? this.theirBase.y + 120 : this.theirBase.y - 120;
            SquadTargetX[1] = flankX;
            SquadTargetY[1] = flankY;
        }

        // 3. Verdant Wardens Nocturnal Ambush Positioning
        if (isNightElves && isNight) {
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && Combat.hp[i] > 0 && Squad[i] === 1) {
                    UnitStance[i] = 1; // Defensive hold for Shade-veil stealth ambush
                }
            }
        }
    }

    private updateSubterraneanSiegeStrategy(): void {
        const targetFac = this.enemyFactionId;
        const currentTier = this.game.getTownHallTier(this.myFactionId);

        // 1. Detect if enemy base is fortified with walls or gates
        let enemyHasWalls = false;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === targetFac && (UnitType[i] === 11 || UnitType[i] === 32) && Combat.hp[i] > 0) {
                enemyHasWalls = true;
                break;
            }
        }

        // 2. Train Dwarven Tunnel-Borers (143) or Earth Shakers (144)
        if (enemyHasWalls && this.aiState === 'Gathering' && currentTier >= 2) {
            let borerCount = 0;
            let shakerCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && Combat.hp[i] > 0) {
                    if (UnitType[i] === 143) borerCount++;
                    if (UnitType[i] === 144) shakerCount++;
                }
            }

            if (borerCount < 1 && this.gold >= 220 && this.myWood >= 160 && this.myStone >= 80) {
                this.gold -= 220;
                this.myWood -= 160;
                this.myStone -= 80;
                materialize(this.game.combatManager.spawnTunnelBorer(this.myFactionId, this.myBase.x + 30, this.myBase.y + 30), 'eliteUnit');
            } else if (shakerCount < 1 && this.gold >= 300 && this.myStone >= 150) {
                this.gold -= 300;
                this.myStone -= 150;
                materialize(this.game.combatManager.spawnEarthShaker(this.myFactionId, this.myBase.x + 40, this.myBase.y + 40), 'eliteUnit');
            }
        }

        // 3. Subterranean Burrow Maneuvers & Transit Tube Excavation
        let homeTubeId = -1;
        let forwardTubeId = -1;

        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === this.myFactionId && Combat.hp[i] > 0) {
                // Tunnel-Borer AI
                if (UnitType[i] === 143) {
                    const distToEnemy = Math.hypot(Transform.x[i] - this.theirBase.x, Transform.y[i] - this.theirBase.y);
                    if (TunnelBorerState.isBurrowed[i] === 0 && distToEnemy > 350) {
                        this.game.combatManager.toggleBorerBurrow(i);
                    }
                    if (distToEnemy <= 320 && TunnelBorerState.tubeCooldown[i] <= 0 && this.gold >= 100 && this.myStone >= 50) {
                        this.game.combatManager.excavateTransitTube(i);
                    }
                }

                // Identify Transit Tube Nodes
                if (UnitType[i] === 145) {
                    const distHome = Math.hypot(Transform.x[i] - this.myBase.x, Transform.y[i] - this.myBase.y);
                    if (distHome < 300) homeTubeId = i;
                    else forwardTubeId = i;
                }

                // Earth Shaker Fissures
                if (UnitType[i] === 144 && EarthShakerState.fissureCooldown[i] <= 0) {
                    const nearbyEnemies = this.game.grid.query(Transform.x[i], Transform.y[i], 160);
                    const hasValidTarget = nearbyEnemies.some(e => Faction[e] === targetFac && Combat.hp[e] > 0);
                    if (hasValidTarget) {
                        this.game.combatManager.triggerSeismicFissure(i);
                    }
                }
            }
        }

        // 4. Subterranean Troop Transit Tube Logistics
        if (homeTubeId !== -1) {
            const passengers = TransitTubeGarrison[homeTubeId];
            if (passengers && passengers.length < 6) {
                const nearbyTroops = this.game.grid.query(Transform.x[homeTubeId], Transform.y[homeTubeId], 180);
                for (const t of nearbyTroops) {
                    if (Faction[t] === this.myFactionId && (Masks[t] & ComponentMask.Combat) !== 0 && Combat.hp[t] > 0 && UnitType[t] !== 1 && UnitType[t] !== 143 && UnitType[t] !== 144 && UnitType[t] !== 145) {
                        this.game.combatManager.garrisonIntoTube(homeTubeId, t);
                        if (TransitTubeGarrison[homeTubeId].length >= 6) break;
                    }
                }
            }
        }

        // Emerge surprise assault wave behind enemy lines
        if (forwardTubeId !== -1 && homeTubeId !== -1) {
            const pCount = TransitTubeGarrison[homeTubeId]?.length || 0;
            if (pCount >= 3 || this.aiState === 'Attacking') {
                this.game.combatManager.emergeFromTube(forwardTubeId);
            }
        }
    }

    private updateEspionageStrategy(): void {
        const targetFac = this.enemyFactionId;
        const currentTier = this.game.getTownHallTier(this.myFactionId);

        // 1. Build Shadow Guild / Thieves' Den (UnitType 148)
        let shadowGuildCount = 0;
        let shadowGuildId = -1;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === this.myFactionId && UnitType[i] === 148 && Combat.hp[i] > 0) {
                shadowGuildCount++;
                shadowGuildId = i;
            }
        }

        if (currentTier >= 2 && shadowGuildCount === 0 && this.gold >= 150 && this.myWood >= 100 && this.myStone >= 50) {
            this.gold -= 150;
            this.myWood -= 100;
            this.myStone -= 50;
            const gx = this.myBase.x + (simulationRandom() - 0.5) * 80;
            const gy = this.myBase.y + 40;
            beginConstruction(this.game.combatManager.spawnShadowGuild(this.myFactionId, gx, gy), buildTimeSeconds('ShadowGuild'), true); // AI has no builders: the site raises itself
        }

        // 2. Train Operatives & Research Upgrades from Shadow Guild
        if (shadowGuildCount > 0 && this.aiState === 'Gathering') {
            let infiltratorCount = 0;
            let saboteurCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && Combat.hp[i] > 0) {
                    if (UnitType[i] === 146) infiltratorCount++;
                    if (UnitType[i] === 147) saboteurCount++;
                }
            }

            // Train Infiltrator
            if (infiltratorCount < 2 && this.gold >= 150 && this.myWood >= 50) {
                this.gold -= 150;
                this.myWood -= 50;
                materialize(this.game.combatManager.spawnShadowInfiltrator(this.myFactionId, Transform.x[shadowGuildId] + 20, Transform.y[shadowGuildId] + 20), 'hiredUnit');
            }
            // Train Saboteur
            else if (saboteurCount < 1 && this.gold >= 180 && this.myWood >= 80 && this.myStone >= 40) {
                this.gold -= 180;
                this.myWood -= 80;
                this.myStone -= 40;
                materialize(this.game.combatManager.spawnMasterSaboteur(this.myFactionId, Transform.x[shadowGuildId] - 20, Transform.y[shadowGuildId] + 20), 'hiredUnit');
            }

            // Research Techs
            const aiTech = this.isPlayerSide ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
            if (!aiTech.deepCover && this.gold >= 150 && this.myWood >= 100) {
                this.game.combatManager.researchEspionageTech('deepCover', this.myFactionId);
            } else if (!aiTech.shrapnelSatchels && this.gold >= 200 && this.myStone >= 120) {
                this.game.combatManager.researchEspionageTech('shrapnelSatchels', this.myFactionId);
            } else if (!aiTech.nightshadeToxins && this.gold >= 180 && this.myWood >= 100) {
                this.game.combatManager.researchEspionageTech('nightshadeToxins', this.myFactionId);
            } else if (!aiTech.spyNetwork && this.gold >= 250 && this.myWood >= 150 && this.myStone >= 50) {
                this.game.combatManager.researchEspionageTech('spyNetwork', this.myFactionId);
            }
        }

        // 3. Infiltrator Covert Operations (Disguise, Siphon Gold, Poison Well)
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === this.myFactionId && UnitType[i] === 146 && Combat.hp[i] > 0) {
                // Auto-disguise if not disguised and not attacking
                if (EspionageState.isDisguised[i] === 0 && Combat.attackCooldown[i] <= 0) {
                    this.game.combatManager.toggleWorkerDisguise(i);
                }

                // Sneak towards enemy town hall / resource nodes
                const distToEnemy = Math.hypot(Transform.x[i] - this.theirBase.x, Transform.y[i] - this.theirBase.y);
                if (distToEnemy > 80) {
                    const step = 45 * 0.05;
                    const angle = Math.atan2(this.theirBase.y - Transform.y[i], this.theirBase.x - Transform.x[i]);
                    Transform.x[i] += Math.cos(angle) * step;
                    Transform.y[i] += Math.sin(angle) * step;
                }

                // Siphon Gold or Poison Well when nearby
                for (const e of snapshotActiveEntities()) {
                    if (Faction[e] === targetFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                        const ut = UnitType[e];
                        const dSq = (Transform.x[e] - Transform.x[i]) ** 2 + (Transform.y[e] - Transform.y[i]) ** 2;
                        if (dSq <= 90 * 90) {
                            if (isTownHall(ut)) {
                                if (EspionageState.goldSiphonCooldown[i] <= 0) {
                                    this.game.combatManager.siphonGoldVault(i, e);
                                } else if (EspionageState.poisonWellCooldown[i] <= 0) {
                                    this.game.combatManager.poisonWell(i, e);
                                }
                            }
                        }
                    }
                }
            }

            // 4. Saboteur Demolitions & Bribery Operations
            if (Faction[i] === this.myFactionId && UnitType[i] === 147 && Combat.hp[i] > 0) {
                for (const e of snapshotActiveEntities()) {
                    if (Faction[e] === targetFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                        const ut = UnitType[e];
                        const dSq = (Transform.x[e] - Transform.x[i]) ** 2 + (Transform.y[e] - Transform.y[i]) ** 2;
                        if (dSq <= 85 * 85) {
                            // Satchel charge on defense structures
                            const isDef = ut === 4 || ut === 11 || ut === 22 || ut === 23 || ut === 32 || ut === 45 || ut === 141;
                            if (isDef && EspionageState.satchelCooldown[i] <= 0) {
                                this.game.combatManager.plantSatchelCharge(i, e);
                            }
                            // Sabotage production queues
                            const isProd = ut === 7 || ut === 9 || ut === 29 || ut === 46 || ut === 68 || ut === 69 || ut === 70 || ut === 71 || ut === 72 || ut === 73 || ut === 74;
                            if (isProd && EspionageState.sabotageQueueCooldown[i] <= 0) {
                                this.game.combatManager.sabotageProductionQueue(i, e);
                            }
                        }
                        // Bribe strong non-hero combat units
                        const isHero = ut === 15 || ut === 21 || ut === 28 || ut === 34 || ut === 36 || ut === 37 || ut === 40 || ut === 53 || ut === 54;
                        if (!isHero && ut !== 1 && Combat.maxHp[e] <= 700 && dSq <= 90 * 90 && EspionageState.briberyCooldown[i] <= 0 && this.gold >= 100) {
                            this.game.combatManager.bribeEnemyUnit(i, e);
                        }
                    }
                }
            }
        }

        // 5. Counter-Espionage: Defuse ticking satchel charges on friendly structures
        for (const satchel of ActiveSatchelCharges) {
            const bId = satchel.targetEntity;
            if (bId !== -1 && Faction[bId] === this.myFactionId && Combat.hp[bId] > 0) {
                // Find nearest friendly worker to rush and defuse
                let closestWorker = -1;
                let minDist = Infinity;
                for (const w of snapshotActiveEntities()) {
                    if (Faction[w] === this.myFactionId && UnitType[w] === 1 && Combat.hp[w] > 0) {
                        const d = Math.hypot(Transform.x[w] - Transform.x[bId], Transform.y[w] - Transform.y[bId]);
                        if (d < minDist) {
                            minDist = d;
                            closestWorker = w;
                        }
                    }
                }
                if (closestWorker !== -1) {
                    // Direct worker towards the bomb location
                    const bx = Transform.x[bId];
                    const by = Transform.y[bId];
                    const angle = Math.atan2(by - Transform.y[closestWorker], bx - Transform.x[closestWorker]);
                    Transform.x[closestWorker] += Math.cos(angle) * 55 * 0.05;
                    Transform.y[closestWorker] += Math.sin(angle) * 55 * 0.05;
                }
            }
        }

        // 6. Minor City-State Diplomacy & Major Faction Treaties
        this.updateDiplomacyAndCityStateStrategy();

        // 7. World Boss Raid Strategy & Third-Party Steals
        this.updateWorldBossRaidStrategy();
    }

    private updateDiplomacyAndCityStateStrategy(): void {
        const targetFac = this.enemyFactionId;

        // 1. City-State Tribute & Bidding Wars
        if (this.aiState === 'Gathering' && this.gold >= 250 && simulationRandom() < 0.25) {
            for (const cs of CityStates) {
                if (cs.isRazed) continue;
                // If player is overtaking AI influence or AI wants Suzerainty
                if (cs.aiInfluence < 70 || cs.playerInfluence >= cs.aiInfluence) {
                    this.game.combatManager.sendCityStateGoldTribute(cs.id, this.myFactionId);
                    break;
                }
            }
        }

        // 2. Activate Call-to-Arms when launching Attack Waves
        if (this.aiState === 'Attacking') {
            for (const cs of CityStates) {
                if (cs.isRazed) continue;
                if (cs.suzerain === this.myFactionId && cs.callToArmsCooldown <= 0) {
                    this.game.combatManager.callCityStateToArms(cs.id, this.myFactionId);
                    break;
                }
            }
        }

        // 3. AI Extortion Demands (If AI army significantly outnumbers player)
        if (!this.isPlayerSide && MajorDiplomacy.tributeDemanded === 0 && MajorDiplomacy.napTimer <= 0 && this.currentWave >= 2 && simulationRandom() < 0.05) {
            let myArmy = 0;
            let playerArmy = 0;
            for (const i of snapshotActiveEntities()) {
                if ((Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0 && UnitType[i] !== 1 && UnitType[i] !== 3 && UnitType[i] !== 14) {
                    if (Faction[i] === this.myFactionId) myArmy++;
                    else if (Faction[i] === targetFac) playerArmy++;
                }
            }

            if (myArmy >= playerArmy * 2 && myArmy >= 8) {
                MajorDiplomacy.tributeDemanded = 150;
                MajorDiplomacy.tributeDemandTimer = 30; // 30s to pay
                this.game.renderManager.spawnDamageText((-this.game.camera.x + window.innerWidth / 2) / this.game.camera.scale, (-this.game.camera.y + window.innerHeight / 2) / this.game.camera.scale - 80, '⚠️ ENEMY DEMANDS 150 GOLD TRIBUTE OR WAR!', false, 0xef4444);
                this.game.audio.playSpatial('alert', 0, 0, 0, 0);
            }
        }
    }

    private updateWorldBossRaidStrategy(): void {
        const targetFac = this.enemyFactionId;

        // Scan for active World Bosses
        let targetBoss = -1;
        let isCriticalBoss = false;

        for (const b of snapshotActiveEntities()) {
            if (WorldBossState.isWorldBoss[b] === 1 && Combat.hp[b] > 0) {
                // Check if player is attacking this boss and it's low HP (< 50%) -> Third-party steal opportunity!
                if (Combat.hp[b] < Combat.maxHp[b] * 0.5) {
                    const nearby = this.game.grid.query(Transform.x[b], Transform.y[b], 200);
                    const playerFoes = nearby.some(u => Faction[u] === targetFac && Combat.hp[u] > 0);
                    if (playerFoes) {
                        targetBoss = b;
                        isCriticalBoss = true;
                        break;
                    }
                }

                if (targetBoss === -1 && simulationRandom() < 0.2) {
                    targetBoss = b;
                }
            }
        }

        if (targetBoss !== -1) {
            // Count army size
            const combatTroops: number[] = [];
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === this.myFactionId && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0 && UnitType[i] !== 1 && UnitType[i] !== 3 && UnitType[i] !== 14) {
                    combatTroops.push(i);
                }
            }

            // If we have an assembled raid party (>= 8 troops) or it's a steal chance
            if (combatTroops.length >= 8 || (isCriticalBoss && combatTroops.length >= 5)) {
                const bx = Transform.x[targetBoss];
                const by = Transform.y[targetBoss];

                for (const u of combatTroops) {
                    // Check if standing in telegraphed hazard or telegraph
                    let inDanger = false;
                    if (WorldBossState.telegraphTimer[targetBoss] > 0) {
                        const tx = WorldBossState.telegraphX[targetBoss];
                        const ty = WorldBossState.telegraphY[targetBoss];
                        const trad = WorldBossState.telegraphRadius[targetBoss];
                        const d = Math.hypot(Transform.x[u] - tx, Transform.y[u] - ty);
                        if (d <= trad) inDanger = true;
                    }

                    if (inDanger) {
                        // Dodge away from hazard center
                        const angle = Math.atan2(Transform.y[u] - WorldBossState.telegraphY[targetBoss], Transform.x[u] - WorldBossState.telegraphX[targetBoss]);
                        Transform.x[u] += Math.cos(angle) * 70 * 0.05;
                        Transform.y[u] += Math.sin(angle) * 70 * 0.05;
                    } else {
                        // Move towards boss to engage
                        const dToBoss = Math.hypot(Transform.x[u] - bx, Transform.y[u] - by);
                        if (dToBoss > 80) {
                            const angle = Math.atan2(by - Transform.y[u], bx - Transform.x[u]);
                            Transform.x[u] += Math.cos(angle) * 55 * 0.05;
                            Transform.y[u] += Math.sin(angle) * 55 * 0.05;
                        }
                    }
                }
            }
        }
    }
}



