import { simulationRandom } from '../core/DeterministicRandom';
import { Masks, ComponentMask, Combat, Faction, UnitType, snapshotActiveEntities, Transform, HeroCooldowns, HitFlashTimer, Squad, UnitStance, SquadTargetX, SquadTargetY, FormationOffsetX, FormationOffsetY, HeroProgression, GroundItems, OutpostState, HeroRunes, PetCompanionState, ObeliskState, RelicVaultState, UnitLayer, WorkerState, AerialState, Flying, GlobalCelestialState, TunnelBorerState, TransitTubeGarrison, EarthShakerState, ActiveSatchelCharges, EspionageState, GlobalEspionageTech, CityStates, MajorDiplomacy, WorldBossState, StatusEffects, MoraleState } from '../ecs/Components';
import { GameConfig } from '../config/GameConfig';
import type { Game } from '../Game';
import { isTownHall, isBuildingType } from '../ecs/structureTypes';
import { beginConstruction } from '../economy/Construction';
import { materialize } from '../economy/Materialize';
import { buildTimeSeconds } from '../economy/ConstructionRules';
import { getAIDifficultyProfile, type AIDifficultyProfile } from './AIDifficulty';
import { getAIPersonalityProfile, type AIPersonalityProfile } from './AIPersonality';
import { findSafeBuildSpot, type BuildSpotPoint } from './AIBuildPlacement';
import { analyzeEnemyComposition, chooseAICounterFormation } from './AITacticalFormations';
import { computeFormationOffsets, getFormationInfo, type FormationType } from '../morale/Formations';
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

    
    private assessPlayerThreat() {
        // "Player" here means the *opposing* faction relative to this director.
        let enemyMelee = 0;
        let enemyRanged = 0;
        let enemyNearMyBase = false;
        
        let myBases: {x: number, y: number}[] = [];
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.myFactionId && isTownHall(UnitType[i])) {
                myBases.push({x: Transform.x[i], y: Transform.y[i]});
            }
        }

        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.enemyFactionId) {
                if (UnitType[i] === 0 || UnitType[i] === 8 || UnitType[i] === 12) enemyMelee++;
                else if (UnitType[i] === 2 || UnitType[i] === 28 || UnitType[i] === 13) enemyRanged++;

                for (const base of myBases) {
                    const dx = Transform.x[i] - base.x;
                    const dy = Transform.y[i] - base.y;
                    if (dx * dx + dy * dy < 1500 * 1500) {
                        enemyNearMyBase = true;
                        break;
                    }
                }
            }
        }
        return { playerMelee: enemyMelee, playerRanged: enemyRanged, playerNearAIBase: enemyNearMyBase };
    }

    private collectExistingStructurePositions(): BuildSpotPoint[] {
        const occupied: BuildSpotPoint[] = [];
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) !== 0 && isBuildingType(UnitType[i])) {
                occupied.push({ x: Transform.x[i], y: Transform.y[i] });
            }
        }
        const mm = this.game.mapManager;
        if (mm?.resourceNodes) {
            for (let r = 0; r < mm.resourceNodes.length; r++) {
                occupied.push(mm.resourceNodes[r]);
            }
        }
        return occupied;
    }

    private findSafeSpot(
        originX: number,
        originY: number,
        minRadius: number,
        maxRadius: number,
        occupied: BuildSpotPoint[],
        options?: {
            minClearance?: number;
            preferDirection?: { dx: number; dy: number };
            isWall?: boolean;
        }
    ): BuildSpotPoint | null {
        const spot = findSafeBuildSpot({
            originX,
            originY,
            minRadius,
            maxRadius,
            cols: this.game.cols,
            rows: this.game.rows,
            tileGrid: this.game.mapManager?.grid,
            globalCostField: this.game.pathfindingManager?.globalCostField,
            existingStructures: occupied,
            minClearance: options?.minClearance ?? 70,
            preferDirection: options?.preferDirection,
            isWall: options?.isWall,
            rnd: simulationRandom,
        });
        if (spot) occupied.push(spot);
        return spot;
    }

    private dispatchScout() {
        const mapW = this.game.cols * 20;
        const mapH = this.game.rows * 20;
        const waypoints: BuildSpotPoint[] = [
            { x: this.theirBase.x, y: this.theirBase.y },
            { x: mapW * 0.5, y: mapH * 0.5 },
            { x: mapW * 0.25, y: mapH * 0.5 },
            { x: mapW * 0.75, y: mapH * 0.5 },
        ];
        const nodes = this.game.mapManager?.resourceNodes;
        if (nodes && nodes.length > 0) {
            const node = nodes[this.scoutWaypointIndex % nodes.length];
            waypoints.push({ x: node.x, y: node.y });
        }
        const target = waypoints[this.scoutWaypointIndex % waypoints.length];
        this.scoutWaypointIndex++;

        // Pick a fast unit (Cavalry=8, Archer=2, or Fighter=0) from our faction to scout
        let scoutId = -1;
        for (const u of snapshotActiveEntities()) {
            if ((Masks[u] & ComponentMask.Combat) === 0 || Faction[u] !== this.myFactionId || Combat.hp[u] <= 0) continue;
            const ut = UnitType[u];
            if (ut === 8) {
                scoutId = u;
                break;
            }
            if (scoutId === -1 && (ut === 2 || ut === 0)) {
                scoutId = u;
            }
        }
        if (scoutId !== -1) {
            Squad[scoutId] = this.scoutSquadId;
            SquadTargetX[this.scoutSquadId] = target.x;
            SquadTargetY[this.scoutSquadId] = target.y;
        }
    }

    private updateExpansion() {
        let myBarracksCount = 0;
        let myTowerCount = 0;
        let mySiegeWorkshopCount = 0;
        let myBlacksmithCount = 0;
        let myAltarCount = 0;
        let myDockCount = 0;
        let myAirBuildingCount = 0;
        let hasVault = false;
        const myBases: {x: number, y: number, id: number, type: number}[] = [];
        const occupied = this.collectExistingStructurePositions();
        
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.myFactionId) {
                const ut = UnitType[i];
                if (ut === 7) myBarracksCount++; // Barracks
                if (ut === 4 || ut === 45) myTowerCount++; // Tower / Guard Tower
                if (ut === 29) mySiegeWorkshopCount++; // Siege Workshop
                if (ut === 9) myBlacksmithCount++; // Blacksmith
                if (ut === 51 || ut === 52) myAltarCount++; // Altar
                if (ut === 46 || ut === 72 || ut === 73 || ut === 74) myDockCount++;
                if (ut === 68 || ut === 69 || ut === 70 || ut === 71) myAirBuildingCount++;
                if (ut === 117 && Combat.hp[i] > 0) hasVault = true;
                if (isTownHall(ut)) {
                    myBases.push({x: Transform.x[i], y: Transform.y[i], id: i, type: ut});
                }
            }
        }

        const targetBarracks = Math.floor(this.currentWave / 2) + 1;
        const targetTowers = Math.max(0, this.currentWave + 1 + this.getPersonalityProfile().towerTargetBonus);
        
        const towerCostWood = 50;
        const towerCostStone = 50;
        const barracksCostWood = 100;
        const barracksCostStone = 50;
        
        const threat = this.assessPlayerThreat();

        const baseCostWood = 300;
        const baseCostStone = 300;

        // Upgrade AI Town Hall to Tier 2 (Wave 2+ and resources)
        const currentTier = this.game.getTownHallTier(this.myFactionId);
        if (currentTier === 1 && this.currentWave >= 2 && this.gold >= 220 && this.myWood >= 160 && myBases.length > 0) {
            const baseToUpgrade = myBases.find(b => b.type === 5);
            if (baseToUpgrade) {
                this.gold -= 220;
                this.myWood -= 160;
                this.game.combatManager.upgradeTownHall(baseToUpgrade.id);
            }
        }
        // Upgrade AI Town Hall to Tier 3 (Wave 4+ and resources)
        else if (currentTier === 2 && this.currentWave >= 4 && this.gold >= 350 && this.myWood >= 250 && this.myStone >= 100 && myBases.length > 0) {
            const baseToUpgrade = myBases.find(b => [75, 76, 78, 80].includes(b.type));
            if (baseToUpgrade) {
                this.gold -= 350;
                this.myWood -= 250;
                this.myStone -= 100;
                this.game.combatManager.upgradeTownHall(baseToUpgrade.id);
            }
        }

        // Build Secondary Bases if rich (max 3 bases)
        if (myBases.length < 3 && this.myWood >= baseCostWood && this.myStone >= baseCostStone) {
            const nodes = this.game.mapManager.resourceNodes;
            if (nodes.length > 0) {
                const targetNode = nodes[Math.floor(simulationRandom() * nodes.length)];
                let hasBaseNear = false;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Faction) !== 0 && isTownHall(UnitType[i])) {
                        const dx = Transform.x[i] - targetNode.x;
                        const dy = Transform.y[i] - targetNode.y;
                        if (dx * dx + dy * dy < 1000 * 1000) {
                            hasBaseNear = true;
                            break;
                        }
                    }
                }
                if (!hasBaseNear) {
                    const spot = this.findSafeSpot(targetNode.x, targetNode.y, 90, 200, occupied, { minClearance: 90 });
                    if (spot) {
                        this.myWood -= baseCostWood;
                        this.myStone -= baseCostStone;
                        beginConstruction(this.game.combatManager.spawnBase(this.myFactionId, spot.x, spot.y), buildTimeSeconds('Castle'), true);
                        for(let p=0; p<20; p++) {
                            this.game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
                        }
                    }
                }
            }
        }

        // Build Barracks (safe terrain around a base)
        if (myBases.length > 0 && myBarracksCount < targetBarracks && this.myWood >= barracksCostWood && this.myStone >= barracksCostStone) {
            const base = myBases[Math.floor(simulationRandom() * myBases.length)];
            const dir = { dx: this.theirBase.x - base.x, dy: this.theirBase.y - base.y };
            const spot = this.findSafeSpot(base.x, base.y, 130, 340, occupied, { minClearance: 76, preferDirection: dir });
            if (spot) {
                this.myWood -= barracksCostWood;
                this.myStone -= barracksCostStone;
                beginConstruction(this.game.combatManager.spawnBarracks(this.myFactionId, spot.x, spot.y), buildTimeSeconds('Barracks'), true);
                for(let p=0; p<20; p++) {
                    this.game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
                }
            }
        }
        
        // Build Blacksmith
        const bsCost = GameConfig.costs.buildings.blacksmith;
        if (myBases.length > 0 && myBlacksmithCount < 1 && this.currentWave >= 1 && this.gold >= bsCost.gold && this.myWood >= bsCost.wood) {
            const base = myBases[Math.floor(simulationRandom() * myBases.length)];
            const spot = this.findSafeSpot(base.x, base.y, 110, 260, occupied, { minClearance: 72 });
            if (spot) {
                this.gold -= bsCost.gold;
                this.myWood -= bsCost.wood;
                beginConstruction(this.game.combatManager.spawnBlacksmith(this.myFactionId, spot.x, spot.y), buildTimeSeconds('Blacksmith'), true);
                for(let p=0; p<20; p++) this.game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
            }
        }

        // Build Altar if missing
        if (myBases.length > 0 && myAltarCount === 0 && this.gold >= 180 && this.myWood >= 50) {
            const base = myBases[0];
            const spot = this.findSafeSpot(base.x, base.y, 90, 220, occupied, { minClearance: 72 });
            if (spot) {
                this.gold -= 180;
                this.myWood -= 50;
                beginConstruction(this.game.combatManager.spawnAltar(this.myFactionId, spot.x, spot.y), buildTimeSeconds('Altar'), true);
                for(let p=0; p<20; p++) this.game.combatManager.spawnParticle(spot.x, spot.y, 0xfbbf24, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
            }
        }

        // Build Siege Workshop
        const swCost = GameConfig.costs.buildings.siege_workshop;
        if (myBases.length > 0 && mySiegeWorkshopCount < 1 && this.currentWave >= 2 && this.gold >= swCost.gold && this.myWood >= swCost.wood && this.myStone >= swCost.stone) {
            const base = myBases[Math.floor(simulationRandom() * myBases.length)];
            const spot = this.findSafeSpot(base.x, base.y, 140, 320, occupied, { minClearance: 78 });
            if (spot) {
                this.gold -= swCost.gold;
                this.myWood -= swCost.wood;
                this.myStone -= swCost.stone;
                beginConstruction(this.game.combatManager.spawnSiegeWorkshop(this.myFactionId, spot.x, spot.y), buildTimeSeconds('SiegeWorkshop'), true);
                for(let p=0; p<20; p++) this.game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
            }
        }

        // Build Faction Dock (on naval maps)
        let isNavalMap = (this.game.currentScenario?.id?.startsWith('highseas') ?? false) || (this.game.currentScenario?.id?.includes('archipelago') ?? false);
        let dockX = -1, dockY = -1;
        if (myBases.length > 0 && this.game.mapManager.grid.length > 0) {
            const base = myBases[0];
            let closestDist = Infinity;
            for (let c = 0; c < this.game.cols; c += 2) {
                for (let r = 0; r < this.game.rows; r += 2) {
                    if (this.game.mapManager.grid[c] && this.game.mapManager.grid[c][r] === 1) { // TileType.Water = 1
                        isNavalMap = true;
                        const wx = c * 20 + 10;
                        const wy = r * 20 + 10;
                        const d = (wx - base.x) ** 2 + (wy - base.y) ** 2;
                        if (d < closestDist) {
                            closestDist = d;
                            dockX = wx;
                            dockY = wy;
                        }
                    }
                }
            }
        }
        if (myBases.length > 0 && isNavalMap && myDockCount === 0 && this.gold >= 160 && this.myWood >= 200) {
            const base = myBases[0];
            if (dockX === -1) { dockX = base.x - 120; dockY = base.y; }
            this.gold -= 160;
            this.myWood -= 200;
            beginConstruction(this.game.combatManager.spawnFactionDock(this.myFactionId, dockX, dockY), buildTimeSeconds('Shipyard'), true);
            for (let p = 0; p < 20; p++) this.game.combatManager.spawnParticle(dockX, dockY, 0x0284c7, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
        }

        // Build Faction Air Building (Aviary/Bestiary/Boneyard/Galewood Roost)
        if (myBases.length > 0 && myAirBuildingCount === 0 && this.currentWave >= 2 && this.gold >= 180 && this.myWood >= 200) {
            const base = myBases[Math.floor(simulationRandom() * myBases.length)];
            const spot = this.findSafeSpot(base.x, base.y, 130, 320, occupied, { minClearance: 76 });
            if (spot) {
                this.gold -= 180;
                this.myWood -= 200;
                beginConstruction(this.game.combatManager.spawnAirBuilding(this.myFactionId, spot.x, spot.y), buildTimeSeconds('AirBuilding'), true);
                for (let p = 0; p < 20; p++) this.game.combatManager.spawnParticle(spot.x, spot.y, 0x38bdf8, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
            }
        }

        // Build Towers (forward expansion OR defensive clustering around a base)
        if (myBases.length > 0 && myTowerCount < targetTowers && this.myWood >= towerCostWood && this.myStone >= towerCostStone) {
            const base = myBases[Math.floor(simulationRandom() * myBases.length)];
            const dir = { dx: this.theirBase.x - base.x, dy: this.theirBase.y - base.y };
            const minR = threat.playerNearAIBase ? 90 : 180;
            const maxR = threat.playerNearAIBase ? 280 : Math.min(1400, 320 + myTowerCount * 160);
            const spot = this.findSafeSpot(base.x, base.y, minR, maxR, occupied, {
                minClearance: 60,
                preferDirection: threat.playerNearAIBase ? undefined : dir,
            });
            if (spot) {
                this.myWood -= towerCostWood;
                this.myStone -= towerCostStone;
                beginConstruction(this.game.combatManager.spawnTower(this.myFactionId, spot.x, spot.y), buildTimeSeconds('Tower'), true);
                for(let p=0; p<20; p++) {
                    this.game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
                }
            }
        }
        
        // Upgrade Towers to Cannon/Magic
        if (myBases.length > 0 && this.myWood > 150 && this.myStone > 150 && simulationRandom() < 0.1) {
            for (const i of snapshotActiveEntities()) {
                if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.myFactionId && UnitType[i] === 4) {
                    const toType = simulationRandom() > 0.5 ? 'CannonTower' : 'MagicTower';
                    const cost = toType === 'CannonTower' ? GameConfig.costs.upgrades.cannonTower : GameConfig.costs.upgrades.magicTower;
                    if (this.myWood >= cost.wood && this.myStone >= cost.stone) {
                        this.myWood -= cost.wood;
                        this.myStone -= cost.stone;
                        UnitType[i] = toType === 'CannonTower' ? 22 : 23;
                        this.game.combatManager.initCombatTypes(i, UnitType[i]);
                        Combat.maxHp[i] += 500;
                        Combat.hp[i] += 500;
                        Combat.damage[i] = toType === 'CannonTower' ? 40 : 15;
                        Combat.attackRange[i] = toType === 'CannonTower' ? 120 : 150;
                        this.game.combatManager.spawnParticle(Transform.x[i], Transform.y[i], 0xffff00, 4, 1.0, 0, -50);
                        break;
                    }
                }
            }
        }

        // Build Relic Vault (UnitType 117)
        if (myBases.length > 0 && !hasVault && this.gold >= 175 && this.myWood >= 100 && this.myStone >= 50) {
            const base = myBases[0];
            const spot = this.findSafeSpot(base.x, base.y, 120, 240, occupied, { minClearance: 72 });
            if (spot) {
                this.gold -= 175;
                this.myWood -= 100;
                this.myStone -= 50;
                beginConstruction(this.game.combatManager.spawnRelicVault(this.myFactionId, spot.x, spot.y), buildTimeSeconds('RelicVault'), true);
            }
        }
        
        // Build Walls/Gates around bases safely (never blocking chokepoints or impassable tiles)
        if (myBases.length > 0 && this.myWood > 100 && this.myStone > 50 && simulationRandom() < 0.1) {
            const base = myBases[Math.floor(simulationRandom() * myBases.length)];
            const dir = { dx: this.theirBase.x - base.x, dy: this.theirBase.y - base.y };
            const spot = this.findSafeSpot(base.x, base.y, 240, 440, occupied, {
                minClearance: 48,
                preferDirection: dir,
                isWall: true,
            });
            if (spot) {
                if (simulationRandom() < 0.25) {
                    this.myWood -= GameConfig.costs.buildings.gate.wood;
                    this.myStone -= GameConfig.costs.buildings.gate.stone;
                    const id = this.game.combatManager.spawnGate(this.myFactionId, spot.x, spot.y);
                    beginConstruction(id, buildTimeSeconds('Gate'), true);
                    UnitStance[id] = 1; // Open gate by default for AI so it doesn't get stuck!
                    const col = Math.floor(spot.x / 20);
                    const row = Math.floor(spot.y / 20);
                    this.game.pathfindingManager.toggleObstacle(col, row, false); 
                } else {
                    this.myWood -= GameConfig.costs.buildings.wall.wood;
                    this.myStone -= GameConfig.costs.buildings.wall.stone;
                    beginConstruction(this.game.combatManager.spawnWall(this.myFactionId, spot.x, spot.y), buildTimeSeconds('Wall'), true);
                    const col = Math.floor(spot.x / 20);
                    const row = Math.floor(spot.y / 20);
                    this.game.pathfindingManager.toggleObstacle(col, row, true);
                }
            }
        }
    }


        
    private updateArmyProduction(
        myBarracks: {id: number, x: number, y: number}[],
        mySiegeWorkshops: {id: number, x: number, y: number}[],
        myDocks: {id: number, x: number, y: number}[],
        myAirBuildings: {id: number, x: number, y: number}[],
        currentArmySize: number,
        waveTargetSize: number
    ) {
        if (currentArmySize >= waveTargetSize) return; // Reached pop cap for this wave
        
        for (const b of myBarracks) {
            const queue = this.game.getBuildingQueue(b.id);
            if (queue.length >= 2) continue; // Keep queue short for responsive AI
            
            const r = simulationRandom();
            if (r < 0.35) {
                this.game.queueUnit(b.id, 'Fighter', this.myFactionId);
            } else if (r < 0.65) {
                this.game.queueUnit(b.id, 'Archer', this.myFactionId);
            } else if (r < 0.85) {
                this.game.queueUnit(b.id, 'Cavalry', this.myFactionId);
            } else {
                this.game.queueUnit(b.id, 'Healer', this.myFactionId);
            }
        }
        
        for (const s of mySiegeWorkshops) {
            const queue = this.game.getBuildingQueue(s.id);
            if (queue.length >= 2) continue;
            this.game.queueUnit(s.id, 'Catapult', this.myFactionId);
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
                                // Assign squad IDs based on unit type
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

        this.updateArmyProduction(myBarracks, mySiegeWorkshops, myDocks, myAirBuildings, currentArmySize, waveTargetSize);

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

        // Necromancer AI Ability Logic
        if (necroId !== -1) {
            // Dark Mending (Heal own base)
            if (myBaseId !== -1 && Combat.hp[myBaseId] < Combat.maxHp[myBaseId]) {
                if (HeroCooldowns.darkMending[necroId] <= 0) {
                    HeroCooldowns.darkMending[necroId] = 15; // 15s CD
                    const healAmount = 1000;
                    Combat.hp[myBaseId] = Math.min(Combat.maxHp[myBaseId], Combat.hp[myBaseId] + healAmount);
                    this.game.audio.playHeroSpellSound('DeathCoil', Transform.x[myBaseId], Transform.y[myBaseId], this.game.camera.x, this.game.camera.y);
                    this.game.renderManager.spawnDamageText(Transform.x[myBaseId], Transform.y[myBaseId], healAmount, false, 0x00ff00);
                    this.game.effectManager.addBeam(Transform.x[myBaseId], Transform.y[myBaseId] - 80, Transform.x[myBaseId], Transform.y[myBaseId], 0x22c55e, 0xffffff, 0.5, 20);
                    this.game.effectManager.addShockwave(Transform.x[myBaseId], Transform.y[myBaseId], 80, 0x22c55e, 0.4, 3, 0.2);
                    for(let p=0; p<20; p++) {
                        this.game.combatManager.spawnParticle(Transform.x[myBaseId], Transform.y[myBaseId], 0x00ff00, 4, 1.0, (simulationRandom()-0.5)*100, -simulationRandom()*150);
                    }
                }
            }
            // Death Coil
            if (HeroCooldowns.deathCoil[necroId] <= 0 && targetId !== -1) {
                const nx = Transform.x[necroId];
                const ny = Transform.y[necroId];
                const tx = Transform.x[targetId];
                const ty = Transform.y[targetId];
                const dx = tx - nx;
                const dy = ty - ny;
                if (dx * dx + dy * dy < 250 * 250) { // Range
                    HeroCooldowns.deathCoil[necroId] = 30; // 30s CD
                    this.game.audio.playHeroSpellSound('DeathCoil', nx, ny, this.game.camera.x, this.game.camera.y);
                    this.game.effectManager.addSpellProjectile(nx, ny, tx, ty, 450, 0x22c55e, 0x9333ea, 7, () => {
                        if (Masks[targetId] !== 0) {
                            Combat.hp[targetId] -= 200;
                            HitFlashTimer[targetId] = 0.2;
                            this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId], 200, true);
                            this.game.effectManager.addShockwave(Transform.x[targetId], Transform.y[targetId], 50, 0x22c55e, 0.4, 3, 0.2);
                            this.game.audio.playSpatial('hit', Transform.x[targetId], Transform.y[targetId], 0, 0);
                            for(let p=0; p<15; p++) {
                                this.game.combatManager.spawnParticle(Transform.x[targetId], Transform.y[targetId], 0x00ff00, 4, 0.8, (simulationRandom()-0.5)*150, (simulationRandom()-0.5)*150);
                            }
                            // A target at 0 hp is resolved by CombatSystem's death sweep on the
                            // next tick (game over for any hall tier, corpse, XP and bounty).
                            if (Combat.hp[targetId] < 0) Combat.hp[targetId] = 0;
                        }
                    });
                }
            }
            // Raise Giant Zombie
            if (HeroCooldowns.raiseGiantZombie[necroId] <= 0) {
                HeroCooldowns.raiseGiantZombie[necroId] = 60; // 60s CD
                const zx = Transform.x[necroId];
                const zy = Transform.y[necroId] + 30;
                materialize(this.game.combatManager.spawnGiantZombie(myFac, zx, zy), 'reinforcement');
                this.game.audio.playHeroSpellSound('AnimateDead', zx, zy, this.game.camera.x, this.game.camera.y);
                this.game.effectManager.addMagicRune(zx, zy, 45, 0x9333ea, 'skull', 1.5);
                this.game.effectManager.addShockwave(zx, zy, 60, 0x9333ea, 0.5, 4, 0.25);
                for(let p=0; p<20; p++) {
                    this.game.combatManager.spawnParticle(zx, zy, 0x8a2be2, 5, 1.2, (simulationRandom()-0.5)*100, -simulationRandom()*150);
                }
            }
        }

        // AI Hero RPG, Skill Leveling, Potion Consumption & Autonomous Creeping
        let myHeroId = -1;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Faction[i] === myFac && Combat.hp[i] > 0) {
                myHeroId = i;
                break;
            }
        }

        if (myHeroId !== -1) {
            // 1. Auto-level skill points
            if (HeroProgression.skillPoints[myHeroId] > 0) {
                if (this.game.heroManager.canLearnSkill(myHeroId, 4)) {
                    this.game.heroManager.learnSkill(myHeroId, 4); // Ultimate at Lv 6
                } else if (this.game.heroManager.canLearnSkill(myHeroId, 1)) {
                    this.game.heroManager.learnSkill(myHeroId, 1);
                } else if (this.game.heroManager.canLearnSkill(myHeroId, 2)) {
                    this.game.heroManager.learnSkill(myHeroId, 2);
                } else if (this.game.heroManager.canLearnSkill(myHeroId, 3)) {
                    this.game.heroManager.learnSkill(myHeroId, 3);
                }
            }

            // 2. Consume Health Potion when HP < 35%
            if (Combat.hp[myHeroId] < Combat.maxHp[myHeroId] * 0.35) {
                const inv = this.game.heroManager.getInventory(myHeroId);
                for (let sIdx = 0; sIdx < 6; sIdx++) {
                    if (inv[sIdx] && inv[sIdx]!.itemId === 'potion_health' && inv[sIdx]!.cooldownTimer <= 0) {
                        this.game.heroManager.useItem(myHeroId, sIdx);
                        break;
                    }
                }
            }

            // 3. Auto-enchant weapon rune if un-enchanted and level >= 3
            if (HeroProgression.level[myHeroId] >= 3 && HeroRunes.weaponRune[myHeroId] === 0 && this.gold >= 75 && this.myStone >= 50) {
                this.gold -= 75;
                this.myStone -= 50;
                const chosenRune = this.myFactionName === 'Orcs' ? 3 : (this.myFactionName === 'Humans' ? 1 : 4);
                this.game.combatManager.socketHeroRune(myHeroId, 'weapon', chosenRune);
            }

            // 4. Auto-tame pet companion if level >= 2 and unbonded
            let hasPet = false;
            for (const p of snapshotActiveEntities()) {
                if ((Masks[p] & ComponentMask.Combat) !== 0 && PetCompanionState.bondedHeroId[p] === myHeroId && Combat.hp[p] > 0) {
                    hasPet = true;
                    break;
                }
            }
            if (!hasPet && HeroProgression.level[myHeroId] >= 2 && this.gold >= 120 && this.myWood >= 40) {
                this.gold -= 120;
                this.myWood -= 40;
                const petType = this.myFactionName === 'Orcs' ? 1 : (this.myFactionName === 'Humans' ? 2 : 4);
                if (petType === 1) materialize(this.game.combatManager.spawnDireWolf(this.myFactionId, Transform.x[myHeroId] + 20, Transform.y[myHeroId], myHeroId), 'pet');
                else if (petType === 2) materialize(this.game.combatManager.spawnArmoredBear(this.myFactionId, Transform.x[myHeroId] + 20, Transform.y[myHeroId], myHeroId), 'pet');
                else materialize(this.game.combatManager.spawnShadowPanther(this.myFactionId, Transform.x[myHeroId] + 20, Transform.y[myHeroId], myHeroId), 'pet');
            }

            // 5. AI Sentry Ward Defensive Placement (cost 50g / 20w, safe spot near own base)
            let wardCount = 0;
            for (const w of snapshotActiveEntities()) {
                if ((Masks[w] & ComponentMask.Faction) !== 0 && Faction[w] === this.myFactionId && UnitType[w] === 115 && Combat.hp[w] > 0) {
                    wardCount++;
                }
            }
            if (wardCount < 2 && this.gold >= 50 && this.myWood >= 20) {
                const occupied = this.collectExistingStructurePositions();
                const wardSpot = this.findSafeSpot(this.myBase.x, this.myBase.y, 80, 220, occupied, { minClearance: 44 });
                if (wardSpot) {
                    this.gold -= 50;
                    this.myWood -= 20;
                    beginConstruction(this.game.combatManager.spawnSentryWard(this.myFactionId, wardSpot.x, wardSpot.y), buildTimeSeconds('SentryWard'), true);
                }
            }

            // 6. AI Ascendancy Specialization at Level 6
            if (HeroProgression.level[myHeroId] >= 6 && HeroProgression.ascendancyPath[myHeroId] === 0) {
                let armyCount = 0;
                for (const a of snapshotActiveEntities()) {
                    if ((Masks[a] & ComponentMask.Combat) !== 0 && Faction[a] === this.myFactionId && Combat.hp[a] > 0) armyCount++;
                }
                const uType = UnitType[myHeroId];
                let chosenPath: 1 | 2 = 1;
                if (uType === 34) { // Stormseer
                    chosenPath = armyCount > 12 ? 1 : 2;
                } else if (uType === 21) { // Paladin
                    chosenPath = armyCount > 10 ? 1 : 2;
                } else if (uType === 15 || uType === 36) { // Grave Knight / King
                    chosenPath = armyCount > 10 ? 1 : 2;
                } else if (uType === 40) { // Forest Avatar
                    chosenPath = simulationRandom() < 0.5 ? 1 : 2;
                }
                this.game.heroManager.chooseAscendancy(myHeroId, chosenPath);
            }

            // 7. AI Obelisk Contesting & Miracle Invocations
            for (const ob of snapshotActiveEntities()) {
                if (UnitType[ob] === 116 && Combat.hp[ob] > 0) {
                    const ctrl = ObeliskState.controllingFaction[ob];
                    const isReady = ObeliskState.isReady[ob] === 1;
                    const obX = Transform.x[ob];
                    const obY = Transform.y[ob];

                    if (ctrl === this.myFactionId) {
                        if (isReady) {
                            const pBase = this.theirBase;
                            this.game.combatManager.invokeDivineMiracle(ob, pBase.x + (simulationRandom() - 0.5) * 100, pBase.y + (simulationRandom() - 0.5) * 100);
                        } else if (ObeliskState.chargeTimer[ob] < 90 && this.gold >= 300 && this.myWood >= 200) {
                            this.game.combatManager.rushObeliskCharge(ob);
                        }
                    } else if (ctrl !== this.myFactionId) {
                        if (simulationRandom() < 0.05) {
                            for (const u of snapshotActiveEntities()) {
                                if (Faction[u] === this.myFactionId && (Masks[u] & ComponentMask.Combat) !== 0 && Combat.hp[u] > 0 && UnitType[u] !== 1 && UnitType[u] !== 116) {
                                    const dSq = (Transform.x[u] - obX) ** 2 + (Transform.y[u] - obY) ** 2;
                                    if (dSq < 600 * 600) {
                                        const obSquad = this.obeliskSquadId;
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
            }
        } else {
            // Check for fallen heroes to revive at Altar
            const fallenList = this.game.heroManager.getFallenHeroes(this.myFactionId);
            if (fallenList.length > 0) {
                let altarId = -1;
                for (const i of snapshotActiveEntities()) {
                    if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.myFactionId && UnitType[i] === 52 && Combat.hp[i] > 0) {
                        altarId = i;
                        break;
                    }
                }
                if (altarId !== -1) {
                    const fallen = fallenList[0];
                    if (!fallen.isReviving) {
                        // startRevive charges the cost itself; it refuses if the faction cannot pay.
                        const instant = this.game.heroManager.getReviveCost(fallen, true);
                        const isEmergency = enemyTotalHP > 400 && this.gold >= instant.gold && this.myWood >= instant.wood;
                        this.game.heroManager.startRevive(fallen, altarId, isEmergency);
                    }
                }
            }
        }

        // AI Hero Relic Deposit & Relic Vault Power Activations
        let aiVaultId = -1;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === this.myFactionId && UnitType[i] === 117 && Combat.hp[i] > 0) {
                aiVaultId = i;
                break;
            }
        }

        if (aiVaultId !== -1) {
            if (myHeroId !== -1) {
                this.game.combatManager.depositHeroRelicsIntoNearestVault(myHeroId);
            }

            if (enemyTotalHP > 300) {
                if (RelicVaultState.pedestal1[aiVaultId] > 0 && RelicVaultState.activeCd1[aiVaultId] <= 0) {
                    this.game.combatManager.activateRelicPower(aiVaultId, 1);
                } else if (RelicVaultState.pedestal2[aiVaultId] > 0 && RelicVaultState.activeCd2[aiVaultId] <= 0) {
                    this.game.combatManager.activateRelicPower(aiVaultId, 2);
                } else if (RelicVaultState.pedestal3[aiVaultId] > 0 && RelicVaultState.activeCd3[aiVaultId] <= 0) {
                    this.game.combatManager.activateRelicPower(aiVaultId, 3);
                }
            }
        }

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
            const threat = this.assessPlayerThreat();
            if (threat.playerNearAIBase) {
                const col = Math.max(0, Math.min(this.game.cols - 1, Math.floor(this.myBase.x / 20)));
                const row = Math.max(0, Math.min(this.game.rows - 1, Math.floor(this.myBase.y / 20)));
                this.game.pathfindingManager.generateFlowFieldWorker(this.mainFlowField, [{col, row}]);
                this.game.pathfindingManager.generateFlowFieldWorker(this.flankFlowField, [{col, row}]);
                this.applyAIDefensiveFormation(profile, this.myBase.x, this.myBase.y, enemyTotalHP > myTotalHP * 1.15);
            } else {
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



