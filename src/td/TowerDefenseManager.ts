import { beginConstruction } from '../economy/Construction';
import { buildTimeSeconds } from '../economy/ConstructionRules';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    TowerDefenseState, TowerElementalData, Masks, ComponentMask, Transform, Velocity, 
    Combat, Faction, UnitType, Render, StatusEffects, Flying 
} from '../ecs/Components';
import { acquireEntityBuffer, releaseEntityBuffer, snapshotActiveEntitiesInto } from '../ecs/EntityPool';

export interface TDTowerDef {
    unitType: number;
    name: string;
    element: string;
    tier: number;
    cost: number;
    damage: number;
    range: number;
    cooldown: number;
    color: number;
    description: string;
    perk: string;
    upgradeOptions?: number[];
}

export interface TDWaveDef {
    waveNumber: number;
    name: string;
    creepType: number;
    count: number;
    spawnInterval: number;
    hp: number;
    speed: number;
    isBoss?: boolean;
    isFlying?: boolean;
    isSwarm?: boolean;
    isStealth?: boolean;
    bounty: number;
    description: string;
}

export const TD_TOWER_DATABASE: Record<number, TDTowerDef> = {
    // --- TIER 1 BASE TOWERS ---
    200: {
        unitType: 200,
        name: 'Fire Spire',
        element: 'Fire',
        tier: 1,
        cost: 100,
        damage: 28,
        range: 160,
        cooldown: 0.8,
        color: 0xef4444,
        description: 'Launches blazing fireballs with burning DoT.',
        perk: '+15 Burn DoT over 3s',
        upgradeOptions: [204, 207, 209] // Inferno, Volcano, Plasma
    },
    201: {
        unitType: 201,
        name: 'Frost Spire',
        element: 'Frost',
        tier: 1,
        cost: 100,
        damage: 18,
        range: 150,
        cooldown: 1.0,
        color: 0x38bdf8,
        description: 'Chills creeps with freezing ice shards.',
        perk: '40% AoE Movement Slow for 2.5s',
        upgradeOptions: [205, 208] // Blizzard, Cryo-Venom
    },
    202: {
        unitType: 202,
        name: 'Shock Spire',
        element: 'Shock',
        tier: 1,
        cost: 100,
        damage: 22,
        range: 170,
        cooldown: 0.9,
        color: 0xfacc15,
        description: 'Discharges chain lightning across multiple creeps.',
        perk: 'Chains to 4 nearby creeps',
        upgradeOptions: [206, 209] // Tesla, Plasma
    },
    203: {
        unitType: 203,
        name: 'Earth Spire',
        element: 'Earth',
        tier: 1,
        cost: 100,
        damage: 35,
        range: 140,
        cooldown: 1.2,
        color: 0x22c55e,
        description: 'Hurls toxic boulders that shatter into poison sludge.',
        perk: '50% Splash Area & +20 Poison DoT',
        upgradeOptions: [207, 208] // Volcano, Cryo-Venom
    },

    // --- TIER 2 DUAL-ELEMENT FUSIONS ---
    204: {
        unitType: 204,
        name: 'Inferno Blast Spire',
        element: 'Fire + Fire',
        tier: 2,
        cost: 250,
        damage: 90,
        range: 180,
        cooldown: 1.1,
        color: 0xd97706,
        description: 'Catastrophic explosive fireballs with massive blast radius.',
        perk: '80px Blast AoE & 40 Burn DoT',
        upgradeOptions: [210]
    },
    205: {
        unitType: 205,
        name: 'Blizzard Tempester',
        element: 'Frost + Frost',
        tier: 2,
        cost: 250,
        damage: 45,
        range: 180,
        cooldown: 1.3,
        color: 0x67e8f9,
        description: 'Unleashes a permafrost blizzard that freezes creeps solid.',
        perk: '1.5s Permafrost Stun Freeze',
        upgradeOptions: [210]
    },
    206: {
        unitType: 206,
        name: 'Tesla Overcharger',
        element: 'Shock + Shock',
        tier: 2,
        cost: 250,
        damage: 65,
        range: 200,
        cooldown: 0.8,
        color: 0xeab308,
        description: 'High-voltage electric arcs jumping to 6 targets with critical stun.',
        perk: 'Chains to 6 targets + 25% Crit Stun',
        upgradeOptions: [210]
    },
    207: {
        unitType: 207,
        name: 'Volcano Mortar',
        element: 'Fire + Earth',
        tier: 2,
        cost: 250,
        damage: 120,
        range: 230,
        cooldown: 1.8,
        color: 0xb91c1c,
        description: 'Long-range siege mortar creating fiery lava terrain craters.',
        perk: 'Long-Range Mortar & Lava Pool Terrain',
        upgradeOptions: [210]
    },
    208: {
        unitType: 208,
        name: 'Cryo-Venom Spire',
        element: 'Frost + Earth',
        tier: 2,
        cost: 250,
        damage: 55,
        range: 170,
        cooldown: 1.0,
        color: 0x10b981,
        description: 'Corrosive toxic frost stripping creep armor and crippling movement.',
        perk: '-50% Armor Reduction & 60% Slow',
        upgradeOptions: [210]
    },
    209: {
        unitType: 209,
        name: 'Plasma Cannon',
        element: 'Fire + Shock',
        tier: 2,
        cost: 250,
        damage: 80,
        range: 210,
        cooldown: 0.7,
        color: 0xa855f7,
        description: 'High-frequency continuous laser beam piercing entire creep rows.',
        perk: 'Linear Piercing Beam Laser',
        upgradeOptions: [210]
    },

    // --- TIER 3 MYTHIC FUSION ---
    210: {
        unitType: 210,
        name: 'Arcane Singularity Nexus',
        element: 'Cosmic Singularity',
        tier: 3,
        cost: 600,
        damage: 260,
        range: 260,
        cooldown: 0.9,
        color: 0xec4899,
        description: 'Pulls creeps into a black hole vortex while disintegrating them with cosmic rays.',
        perk: 'Black Hole Vortex Pull + Disintegrate',
        upgradeOptions: []
    }
};

export const TD_WAVES: TDWaveDef[] = [
    { waveNumber: 1, name: 'Gearling Scouts', creepType: 15, count: 12, spawnInterval: 1.0, hp: 120, speed: 65, bounty: 10, description: 'Basic introductory runners' },
    { waveNumber: 2, name: 'Forest Spiders', creepType: 16, count: 14, spawnInterval: 0.9, hp: 160, speed: 75, bounty: 10, description: 'Agile woodland spiders' },
    { waveNumber: 3, name: 'Wild Boars', creepType: 17, count: 15, spawnInterval: 0.8, hp: 220, speed: 60, bounty: 12, description: 'Sturdy armored beasts' },
    { waveNumber: 4, name: 'Skeletal Footmen', creepType: 18, count: 16, spawnInterval: 0.8, hp: 280, speed: 55, bounty: 12, description: 'Resilient undead infantry' },
    { waveNumber: 5, name: 'Jackalkin Ravagers', creepType: 19, count: 18, spawnInterval: 0.7, hp: 350, speed: 70, bounty: 14, description: 'Ferocious fast pack' },
    { waveNumber: 6, name: 'Gorgon Behemoth (Boss 1)', creepType: 50, count: 1, spawnInterval: 2.0, hp: 3500, speed: 45, isBoss: true, bounty: 150, description: 'Colossal regenerative boss' },
    { waveNumber: 7, name: 'Swift Direwolves', creepType: 15, count: 20, spawnInterval: 0.5, hp: 320, speed: 110, bounty: 15, description: 'Speed runners (2x velocity!)' },
    { waveNumber: 8, name: 'Armored Dwarven Guard', creepType: 17, count: 18, spawnInterval: 0.8, hp: 600, speed: 50, bounty: 15, description: 'Heavy armor resistance' },
    { waveNumber: 9, name: 'Plague Swarm Rats', creepType: 16, count: 30, spawnInterval: 0.4, hp: 220, speed: 85, isSwarm: true, bounty: 8, description: 'Massive swarm brood' },
    { waveNumber: 10, name: 'Cave Trolls', creepType: 19, count: 16, spawnInterval: 1.0, hp: 850, speed: 55, bounty: 18, description: 'High health regeneration' },
    { waveNumber: 11, name: 'Shadow Assassins', creepType: 18, count: 20, spawnInterval: 0.6, hp: 550, speed: 90, isStealth: true, bounty: 18, description: 'Stealth infiltrators' },
    { waveNumber: 12, name: 'Frost Titan Wyrm (Boss 2)', creepType: 51, count: 1, spawnInterval: 2.0, hp: 6500, speed: 60, isBoss: true, isFlying: true, bounty: 250, description: 'Flying boss ignoring maze walls!' },
    { waveNumber: 13, name: 'Harpy Skystrikers', creepType: 15, count: 22, spawnInterval: 0.6, hp: 650, speed: 80, isFlying: true, bounty: 20, description: 'Aerial flock over the maze' },
    { waveNumber: 14, name: 'Iron Golems', creepType: 17, count: 18, spawnInterval: 0.9, hp: 1200, speed: 40, bounty: 20, description: 'Fortified steel armor' },
    { waveNumber: 15, name: 'Centaur Outriders', creepType: 19, count: 24, spawnInterval: 0.5, hp: 850, speed: 100, bounty: 22, description: 'High speed cavalry raiders' },
    { waveNumber: 16, name: 'Stoneshrike Brood', creepType: 16, count: 26, spawnInterval: 0.5, hp: 750, speed: 85, isFlying: true, bounty: 22, description: 'Stone gargoyles taking flight' },
    { waveNumber: 17, name: 'Obsidian Destroyers', creepType: 18, count: 20, spawnInterval: 0.8, hp: 1500, speed: 55, bounty: 25, description: 'Magic immune behemoths' },
    { waveNumber: 18, name: 'Infernal Dreadwraith (Boss 3)', creepType: 52, count: 1, spawnInterval: 2.0, hp: 11000, speed: 50, isBoss: true, bounty: 350, description: 'Emits periodic Tower Stun Roars' },
    { waveNumber: 19, name: 'Fleshhulks', creepType: 17, count: 22, spawnInterval: 0.7, hp: 2200, speed: 50, bounty: 26, description: 'Rotting meat giants' },
    { waveNumber: 20, name: 'Ashwing Raiders', creepType: 15, count: 28, spawnInterval: 0.4, hp: 1100, speed: 105, isFlying: true, bounty: 26, description: 'Fast aerial bombers' },
    { waveNumber: 21, name: 'Eldritch Voidwalkers', creepType: 19, count: 24, spawnInterval: 0.6, hp: 2400, speed: 65, isStealth: true, bounty: 28, description: 'Stealthed cosmic horrors' },
    { waveNumber: 22, name: 'Crypt Fiend Swarm', creepType: 16, count: 35, spawnInterval: 0.3, hp: 1300, speed: 90, isSwarm: true, bounty: 20, description: 'Relentless spider brood' },
    { waveNumber: 23, name: 'Magma Giants', creepType: 18, count: 20, spawnInterval: 0.8, hp: 3500, speed: 45, bounty: 30, description: 'Immense molten armor' },
    { waveNumber: 24, name: 'Void Herald Archon (Boss 4)', creepType: 53, count: 1, spawnInterval: 2.0, hp: 18000, speed: 55, isBoss: true, bounty: 500, description: 'Invulnerability Shield Barriers' },
    { waveNumber: 25, name: 'Doomguard Champions', creepType: 17, count: 25, spawnInterval: 0.6, hp: 4200, speed: 65, bounty: 35, description: 'Demonic heavy legion' },
    { waveNumber: 26, name: 'Thunder Stormwings', creepType: 15, count: 30, spawnInterval: 0.4, hp: 2200, speed: 115, isFlying: true, bounty: 35, description: 'Lightning fast flying wave' },
    { waveNumber: 27, name: 'Ancient Corrupted Treants', creepType: 19, count: 25, spawnInterval: 0.7, hp: 5500, speed: 40, bounty: 40, description: 'Colossal forest titans' },
    { waveNumber: 28, name: 'Chaos Nightmares', creepType: 18, count: 32, spawnInterval: 0.4, hp: 3200, speed: 100, isStealth: true, bounty: 40, description: 'Fast stealth horrors' },
    { waveNumber: 29, name: 'Death Revenant Vanguard', creepType: 16, count: 35, spawnInterval: 0.4, hp: 6000, speed: 70, isSwarm: true, bounty: 45, description: 'Final elite vanguard' },
    { waveNumber: 30, name: 'Apocalyptic World Ender (Final Titan)', creepType: 54, count: 1, spawnInterval: 2.0, hp: 35000, speed: 40, isBoss: true, bounty: 1000, description: 'Final Titan of absolute annihilation!' }
];

export class TowerDefenseManager {
    public game: Game;
    private spawnTimer: number = 0;
    private creepsSpawnedThisWave: number = 0;
    private currentWaveDef: TDWaveDef | null = null;

    constructor(game: Game) {
        this.game = game;
    }

    public startTDGame(spawnX = 150, spawnY = 150, targetX = 850, targetY = 850) {
        TowerDefenseState.isTDMode = true;
        TowerDefenseState.lives = 20;
        TowerDefenseState.maxLives = 20;
        TowerDefenseState.currentWave = 0;
        TowerDefenseState.maxWaves = 30;
        TowerDefenseState.waveTimer = 25.0;
        TowerDefenseState.waveState = 'waiting';
        TowerDefenseState.creepsRemainingInWave = 0;
        TowerDefenseState.totalCreepsSpawned = 0;
        TowerDefenseState.score = 0;
        TowerDefenseState.spawnPointX = spawnX;
        TowerDefenseState.spawnPointY = spawnY;
        TowerDefenseState.targetPointX = targetX;
        TowerDefenseState.targetPointY = targetY;

        this.game.resources = 500; // Starting Gold
        this.game.wood = 0;
        this.game.stone = 0;

        // Spawn Castle Heart target structure
        const hid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (hid !== -1) {
            Transform.x[hid] = targetX;
            Transform.y[hid] = targetY;
            Faction[hid] = 0;
            Render.radius[hid] = 32;
            Render.color[hid] = 0xef4444;
            UnitType[hid] = 5; // Town Hall as Castle Heart
            Combat.hp[hid] = 5000;
            Combat.maxHp[hid] = 5000;
        }

        this.game.audio.playSpatial('build', targetX, targetY, 0, 0);
    }

    public sendNextWaveEarly(): boolean {
        if (!TowerDefenseState.isTDMode) return false;
        if (TowerDefenseState.waveState !== 'waiting') return false;

        const bonusGold = Math.max(10, Math.floor(TowerDefenseState.waveTimer * 2.5));
        this.game.resources += bonusGold;
        TowerDefenseState.score += 50 + bonusGold * 2;
        this.game.renderManager.spawnDamageText(
            TowerDefenseState.spawnPointX, TowerDefenseState.spawnPointY - 30, 
            `⏩ EARLY WAVE! +${bonusGold} GOLD`, false, 0xfbbf24
        );
        this.game.audio.playSpatial('mine', TowerDefenseState.spawnPointX, TowerDefenseState.spawnPointY, 0, 0);

        this.startNextWave();
        return true;
    }

    public startNextWave() {
        if (TowerDefenseState.currentWave >= TD_WAVES.length) {
            TowerDefenseState.waveState = 'victory';
            this.game.isGameOver = true;
            return;
        }

        TowerDefenseState.currentWave++;
        this.currentWaveDef = TD_WAVES[TowerDefenseState.currentWave - 1];
        TowerDefenseState.waveState = 'spawning';
        TowerDefenseState.creepsRemainingInWave = this.currentWaveDef.count;
        this.creepsSpawnedThisWave = 0;
        this.spawnTimer = 0;

        const w = this.currentWaveDef;
        this.game.renderManager.spawnDamageText(
            TowerDefenseState.spawnPointX, TowerDefenseState.spawnPointY - 40,
            `🌊 WAVE ${w.waveNumber}: ${w.name.toUpperCase()}!`, false, w.isBoss ? 0xef4444 : 0x38bdf8
        );
        this.game.audio.playSpatial(w.isBoss ? 'alert' : 'hit', TowerDefenseState.spawnPointX, TowerDefenseState.spawnPointY, 0, 0);
    }

    public spawnCreep() {
        if (!this.currentWaveDef) return;
        const w = this.currentWaveDef;

        const cid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (cid === -1) return;

        Transform.x[cid] = TowerDefenseState.spawnPointX + (simulationRandom() - 0.5) * 16;
        Transform.y[cid] = TowerDefenseState.spawnPointY + (simulationRandom() - 0.5) * 16;
        Faction[cid] = 1; // Enemy creep faction
        Render.radius[cid] = w.isBoss ? 28 : (w.isSwarm ? 9 : 14);
        Render.color[cid] = w.isBoss ? 0xdc2626 : (w.isFlying ? 0x9333ea : 0xef4444);
        UnitType[cid] = w.creepType;
        Combat.hp[cid] = w.hp;
        Combat.maxHp[cid] = w.hp;
        Combat.damage[cid] = 10;
        Combat.attackRange[cid] = 30;
        Combat.attackCooldown[cid] = 1.0;

        if (w.isFlying) {
            Flying[cid] = 1;
        }

        // Set initial movement towards target point
        const dx = TowerDefenseState.targetPointX - Transform.x[cid];
        const dy = TowerDefenseState.targetPointY - Transform.y[cid];
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
            Velocity.x[cid] = (dx / dist) * w.speed;
            Velocity.y[cid] = (dy / dist) * w.speed;
        }

        this.creepsSpawnedThisWave++;
        TowerDefenseState.totalCreepsSpawned++;

        if (this.creepsSpawnedThisWave >= w.count) {
            TowerDefenseState.waveState = 'active';
        }
    }

    /** True when targetType is one of the upgrade branches of the tower's current type. */
    public isUpgradeOption(towerId: number, targetType: number): boolean {
        return TD_TOWER_DATABASE[UnitType[towerId]]?.upgradeOptions?.includes(targetType) === true;
    }

    public upgradeTower(towerId: number, targetType: number): boolean {
        const def = TD_TOWER_DATABASE[targetType];
        if (!def) return false;

        if (!this.game.spendFor(Faction[towerId], { gold: def.cost })) {
            return false;
        }
        UnitType[towerId] = targetType;
        Combat.damage[towerId] = def.damage;
        Combat.attackRange[towerId] = def.range;
        Combat.attackCooldown[towerId] = def.cooldown;
        Render.color[towerId] = def.color;
        TowerElementalData.tier[towerId] = def.tier;

        this.game.renderManager.spawnDamageText(
            Transform.x[towerId], Transform.y[towerId] - 25, 
            `✨ ${def.name.toUpperCase()}!`, false, def.color
        );
        this.game.audio.playSpatial('build', Transform.x[towerId], Transform.y[towerId], 0, 0);
        return true;
    }

    public buildElementalTower(unitType: number, x: number, y: number, faction: number = 0): boolean {
        const def = TD_TOWER_DATABASE[unitType];
        if (!def) return false;

        const tid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (tid === -1) return false;
        if (!this.game.spendFor(faction, { gold: def.cost })) {
            this.game.ecs.destroyEntity(tid);
            return false;
        }

        Transform.x[tid] = x;
        Transform.y[tid] = y;
        Faction[tid] = faction;
        Render.radius[tid] = 20;
        Render.color[tid] = def.color;
        UnitType[tid] = unitType;
        Combat.hp[tid] = 1000;
        Combat.maxHp[tid] = 1000;
        Combat.damage[tid] = def.damage;
        Combat.attackRange[tid] = def.range;
        Combat.attackCooldown[tid] = def.cooldown;
        TowerElementalData.tier[tid] = def.tier;
        // Spires rise on their own and cannot fire until finished.
        beginConstruction(tid, buildTimeSeconds('FireSpire'), true);

        this.game.audio.playSpatial('build', x, y, 0, 0);
        return true;
    }

    public update(dt: number) {
        if (!TowerDefenseState.isTDMode || this.game.isGameOver) return;

        // 1. Wave State Machine
        if (TowerDefenseState.waveState === 'waiting') {
            TowerDefenseState.waveTimer -= dt;
            if (TowerDefenseState.waveTimer <= 0) {
                this.startNextWave();
            }
        } else if (TowerDefenseState.waveState === 'spawning') {
            this.spawnTimer += dt;
            const interval = this.currentWaveDef ? this.currentWaveDef.spawnInterval : 1.0;
            if (this.spawnTimer >= interval) {
                this.spawnTimer = 0;
                this.spawnCreep();
            }
        }

        // 2. Check Creeps Reaching Target Heart or Dying
        let activeCreeps = 0;
        const tx = TowerDefenseState.targetPointX;
        const ty = TowerDefenseState.targetPointY;

        const snap = acquireEntityBuffer();
        try {
            const count = snapshotActiveEntitiesInto(snap);
            for (let idx = 0; idx < count; idx++) {
                const i = snap[idx];
                if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0) continue;
                if (Faction[i] !== 1 || Combat.hp[i] <= 0) continue;

                activeCreeps++;

                // Move towards target heart
                const dx = tx - Transform.x[i];
                const dy = ty - Transform.y[i];
                const dist = Math.hypot(dx, dy);

                if ((Masks[i] & ComponentMask.Velocity) !== 0 && dist > 15) {
                    const spd = (this.currentWaveDef?.speed || 60) * (StatusEffects.slowTimer[i] > 0 ? 0.5 : 1.0);
                    Velocity.x[i] = (dx / dist) * spd;
                    Velocity.y[i] = (dy / dist) * spd;
                }

                // Creep reached target Castle Heart
                if (dist <= 25) {
                    const isBoss = this.currentWaveDef?.isBoss || false;
                    const livesLost = isBoss ? 5 : 1;
                    TowerDefenseState.lives = Math.max(0, TowerDefenseState.lives - livesLost);

                    this.game.renderManager.spawnDamageText(tx, ty - 20, `💔 -${livesLost} LIVES!`, false, 0xef4444);
                    this.game.audio.playSpatial('alert', tx, ty, 0, 0);

                    // Destroy leaked creep
                    Combat.hp[i] = 0;
                    this.game.ecs.destroyEntity(i);

                    if (TowerDefenseState.lives <= 0) {
                        TowerDefenseState.waveState = 'defeat';
                        this.game.isGameOver = true;
                        return;
                    }
                }
            }
        } finally {
            releaseEntityBuffer();
        }

        TowerDefenseState.creepsRemainingInWave = activeCreeps;

        // 3. Wave Completion Check
        if (TowerDefenseState.waveState === 'active' && activeCreeps === 0) {
            TowerDefenseState.score += 200 + TowerDefenseState.currentWave * 50;

            if (TowerDefenseState.currentWave >= TowerDefenseState.maxWaves) {
                TowerDefenseState.waveState = 'victory';
                this.game.isGameOver = true;
                this.game.renderManager.spawnDamageText(tx, ty - 50, '🏆 ARCANE TD VICTORY ACHIEVED!', false, 0xfbbf24);
            } else {
                TowerDefenseState.waveState = 'waiting';
                TowerDefenseState.waveTimer = 20.0; // 20s between waves
                this.game.resources += 50 + TowerDefenseState.currentWave * 10; // Wave completion bonus
            }
        }
    }
}
