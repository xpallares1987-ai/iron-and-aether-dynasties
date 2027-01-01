import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import { MAX_COMMANDER_MASTERY } from '../config/CommandAllowlists';
import type { Game } from '../Game';
import { 
    CommanderState, Masks, ComponentMask, Transform, Combat, Faction, 
    UnitType, Render, ActiveEntities 
} from '../ecs/Components';

export interface CommanderProfile {
    id: number;
    name: string;
    archetype: string;
    description: string;
    portrait: string;
    passiveName: string;
    passiveDesc: string;
    powers: [CommanderPowerDef, CommanderPowerDef, CommanderPowerDef, CommanderPowerDef];
}

export interface CommanderPowerDef {
    slot: 1 | 2 | 3 | 4;
    name: string;
    hotkey: string;
    energyCost: number;
    cooldown: number;
    description: string;
    icon: string;
    color: number;
    targetType: 'ground' | 'instant' | 'building';
    radius?: number;
}

export const COMMANDER_PROFILES: CommanderProfile[] = [
    {
        id: 0,
        name: 'Grand Marshal Steelheart',
        archetype: 'Bio Infantry & Orbital Drops',
        description: 'Command massive battlefield drops, orbital artillery bombardments, and tactical nuclear strikes.',
        portrait: '/assets/fighter.webp',
        passiveName: 'Emergency Logistics',
        passiveDesc: 'Barracks train +20% faster; Infantry units gain +20 Max HP and +10% movement speed.',
        powers: [
            {
                slot: 1,
                name: 'Combat Stun Flare',
                hotkey: 'F1',
                energyCost: 25,
                cooldown: 15,
                description: 'Blinds and slows enemy attacks by 40% in a 160px area for 6 seconds.',
                icon: 'sun',
                color: 0xfbbf24,
                targetType: 'ground',
                radius: 160
            },
            {
                slot: 2,
                name: 'Hyper-Drop Pods',
                hotkey: 'F2',
                energyCost: 50,
                cooldown: 30,
                description: 'Deploys 4 Veteran Marines directly from orbit to any target ground location.',
                icon: 'download',
                color: 0x38bdf8,
                targetType: 'ground',
                radius: 80
            },
            {
                slot: 3,
                name: 'Artillery Barrage',
                hotkey: 'F3',
                energyCost: 75,
                cooldown: 45,
                description: 'Calls down 5 heavy orbital artillery shells dealing 120 AoE damage each.',
                icon: 'crosshair',
                color: 0xf97316,
                targetType: 'ground',
                radius: 200
            },
            {
                slot: 4,
                name: 'Tactical Nuke',
                hotkey: 'F4',
                energyCost: 150,
                cooldown: 90,
                description: 'Deploys a strategic nuclear missile after 4s warning delay, dealing 900 massive damage.',
                icon: 'flame',
                color: 0xef4444,
                targetType: 'ground',
                radius: 260
            }
        ]
    },
    {
        id: 1,
        name: 'High Hierarch Valerius',
        archetype: 'Psionic Shields & Solar Lances',
        description: 'Wield psionic matrix shields, temporal stasis fields, and devastating orbital solar lances.',
        portrait: '/assets/mage.webp',
        passiveName: 'Psionic Matrix',
        passiveDesc: 'All friendly units gain a regenerating 150 HP energy shield while out of combat.',
        powers: [
            {
                slot: 1,
                name: 'Chrono Overcharge',
                hotkey: 'F1',
                energyCost: 25,
                cooldown: 15,
                description: 'Overcharges target building, accelerating production and research by +100% for 20s.',
                icon: 'clock',
                color: 0x38bdf8,
                targetType: 'building',
                radius: 50
            },
            {
                slot: 2,
                name: 'Guardian Shield',
                hotkey: 'F2',
                energyCost: 50,
                cooldown: 30,
                description: 'Projects a 200px protective dome reducing all incoming ranged damage by 50% for 12s.',
                icon: 'shield',
                color: 0x60a5fa,
                targetType: 'ground',
                radius: 200
            },
            {
                slot: 3,
                name: 'Solar Lance Beam',
                hotkey: 'F3',
                energyCost: 75,
                cooldown: 45,
                description: 'Sweeps an intense orbital laser across target ground, dealing 300 thermal damage.',
                icon: 'zap',
                color: 0xfef08a,
                targetType: 'ground',
                radius: 120
            },
            {
                slot: 4,
                name: 'Time Warp Stasis',
                hotkey: 'F4',
                energyCost: 150,
                cooldown: 90,
                description: 'Freezes all enemy units and projectiles in a 250px zone in temporal stasis for 8s.',
                icon: 'hourglass',
                color: 0xa855f7,
                targetType: 'ground',
                radius: 250
            }
        ]
    },
    {
        id: 2,
        name: 'Broodmother Zul\'gara',
        archetype: 'Swarm Frenzy & Bio-Toxins',
        description: 'Overwhelm enemies with volatile baneling broods, corrosive acid rain, and summoned leviathans.',
        portrait: '/portraits/lich.webp',
        passiveName: 'Creep Regeneration',
        passiveDesc: 'Units on friendly territory heal +5 HP/s and gain +25% attack speed.',
        powers: [
            {
                slot: 1,
                name: 'Toxic Spore Cloud',
                hotkey: 'F1',
                energyCost: 25,
                cooldown: 15,
                description: 'Enshrouds a 200px zone in corrosive spores, dealing 30 DPS and silencing spellcasters.',
                icon: 'cloud-fog',
                color: 0x22c55e,
                targetType: 'ground',
                radius: 200
            },
            {
                slot: 2,
                name: 'Swarm Frenzy',
                hotkey: 'F2',
                energyCost: 50,
                cooldown: 30,
                description: 'Spawns 8 explosive volatile banelings that charge relentlessly into enemy lines.',
                icon: 'bug',
                color: 0x84cc16,
                targetType: 'ground',
                radius: 90
            },
            {
                slot: 3,
                name: 'Corrosive Acid Rain',
                hotkey: 'F3',
                energyCost: 75,
                cooldown: 45,
                description: 'Deluges target area, reducing enemy armor by 8 and dealing 220 damage over 6s.',
                icon: 'cloud-rain',
                color: 0x15803d,
                targetType: 'ground',
                radius: 220
            },
            {
                slot: 4,
                name: 'Spawn Leviathan',
                hotkey: 'F4',
                energyCost: 150,
                cooldown: 90,
                description: 'Summons a colossal 3,500 HP flying bio-dreadnought to dominate the skies for 45s.',
                icon: 'skull',
                color: 0x4ade80,
                targetType: 'ground',
                radius: 100
            }
        ]
    },
    {
        id: 3,
        name: 'Chief Engineer Nixbolt',
        archetype: 'Mechanized Warfare & Turrets',
        description: 'Deploy automated heavy gatling turrets, EMP shockwaves, and colossal steam scrap golems.',
        portrait: '/assets/siege_workshop.webp',
        passiveName: 'Automated Repair Drones',
        passiveDesc: 'Mechanical units and structures automatically repair themselves continuously for 0 resource cost.',
        powers: [
            {
                slot: 1,
                name: 'Overclock Surge',
                hotkey: 'F1',
                energyCost: 25,
                cooldown: 15,
                description: 'Instantly completes the current building construction or unit training cycle in 1s.',
                icon: 'wrench',
                color: 0xf59e0b,
                targetType: 'building',
                radius: 50
            },
            {
                slot: 2,
                name: 'D.3.A.T.H. Turret',
                hotkey: 'F2',
                energyCost: 50,
                cooldown: 30,
                description: 'Calldowns an automated heavy repeating gatling turret with 650 HP and 35 DPS.',
                icon: 'shield-alert',
                color: 0xd97706,
                targetType: 'ground',
                radius: 60
            },
            {
                slot: 3,
                name: 'EMP Shockwave',
                hotkey: 'F3',
                energyCost: 75,
                cooldown: 45,
                description: 'Emits a magnetic pulse destroying enemy shields and disabling mechanical units for 6s.',
                icon: 'radio',
                color: 0x38bdf8,
                targetType: 'ground',
                radius: 220
            },
            {
                slot: 4,
                name: 'Megaton Scrap Golem',
                hotkey: 'F4',
                energyCost: 150,
                cooldown: 90,
                description: 'Deploys a massive 2,800 HP steam mech armed with heavy flamethrowers and mortar cannons.',
                icon: 'hammer',
                color: 0xb45309,
                targetType: 'ground',
                radius: 100
            }
        ]
    }
];

export class CommanderManager {
    public game: Game;
    public activeTargetingSlot: { faction: number; slot: 1 | 2 | 3 | 4 } | null = null;

    // Active Field Effects
    public activeGuardianShields: { x: number; y: number; radius: number; faction: number; timer: number }[] = [];
    public activeTimeWarps: { x: number; y: number; radius: number; faction: number; timer: number }[] = [];
    public activeToxicClouds: { x: number; y: number; radius: number; faction: number; timer: number }[] = [];
    public activeNukes: { targetX: number; targetY: number; timer: number; faction: number }[] = [];

    constructor(game: Game) {
        this.game = game;
        this.initCommanders();
    }

    public initCommanders() {
        for (let f = 0; f < 4; f++) {
            CommanderState.archetype[f] = f; // 0=Player Steelheart, 1=AI Valerius, 2=Zul'gara, 3=Nixbolt
            CommanderState.level[f] = 5;
            CommanderState.xp[f] = 0;
            CommanderState.energy[f] = 60; // Start with 60 initial energy
            CommanderState.maxEnergy[f] = 200;
            CommanderState.energyRegen[f] = 0.75;
            CommanderState.mastery1[f] = 10;
            CommanderState.mastery2[f] = 10;
            CommanderState.mastery3[f] = 10;
            CommanderState.cd1[f] = 0;
            CommanderState.cd2[f] = 0;
            CommanderState.cd3[f] = 0;
            CommanderState.cd4[f] = 0;
        }
    }

    public getProfile(faction: number): CommanderProfile {
        const arch = CommanderState.archetype[faction];
        return COMMANDER_PROFILES[arch] || COMMANDER_PROFILES[0];
    }

    public setArchetype(faction: number, archId: number) {
        CommanderState.archetype[faction] = Math.max(0, Math.min(3, archId));
    }

    /**
     * Sets a commander mastery (1-3) to a 0-30 % bonus. Mastery 2 also sets
     * the energy regeneration it boosts.
     */
    public setMastery(faction: number, mastery: 1 | 2 | 3, value: number) {
        const v = Math.max(0, Math.min(MAX_COMMANDER_MASTERY, Math.trunc(value)));
        if (mastery === 1) CommanderState.mastery1[faction] = v;
        else if (mastery === 2) {
            CommanderState.mastery2[faction] = v;
            CommanderState.energyRegen[faction] = 0.75 * (1 + v / 100);
        } else CommanderState.mastery3[faction] = v;
    }

    public startTargeting(faction: number, slot: 1 | 2 | 3 | 4) {
        const profile = this.getProfile(faction);
        const power = profile.powers[slot - 1];

        // Check energy & cooldown
        const curEnergy = CommanderState.energy[faction];
        const curCd = this.getCd(faction, slot);

        if (curCd > 0) {
            this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y - 20, `${power.name} is on Cooldown! (${Math.ceil(curCd)}s)`, false, 0xef4444);
            return;
        }

        if (curEnergy < power.energyCost) {
            this.game.renderManager.spawnDamageText(this.game.camera.x, this.game.camera.y - 20, `Need ${power.energyCost} Energy! (${Math.floor(curEnergy)}/200)`, false, 0xef4444);
            return;
        }

        this.activeTargetingSlot = { faction, slot };
        this.game.audio.playUIClick();
    }

    public cancelTargeting() {
        this.activeTargetingSlot = null;
    }

    public getCd(faction: number, slot: 1 | 2 | 3 | 4): number {
        if (slot === 1) return CommanderState.cd1[faction];
        if (slot === 2) return CommanderState.cd2[faction];
        if (slot === 3) return CommanderState.cd3[faction];
        return CommanderState.cd4[faction];
    }

    public setCd(faction: number, slot: 1 | 2 | 3 | 4, val: number) {
        if (slot === 1) CommanderState.cd1[faction] = val;
        else if (slot === 2) CommanderState.cd2[faction] = val;
        else if (slot === 3) CommanderState.cd3[faction] = val;
        else CommanderState.cd4[faction] = val;
    }

    public executePower(faction: number, slot: 1 | 2 | 3 | 4, targetX: number, targetY: number): boolean {
        const profile = this.getProfile(faction);
        const power = profile.powers[slot - 1];

        if (CommanderState.energy[faction] < power.energyCost) return false;
        if (this.getCd(faction, slot) > 0) return false;

        // Deduct energy and set cooldown
        CommanderState.energy[faction] -= power.energyCost;
        this.setCd(faction, slot, power.cooldown);

        const arch = profile.id;

        // --- 0: GRAND MARSHAL STEELHEART ---
        if (arch === 0) {
            if (slot === 1) { // Combat Stun Flare
                this.game.effectManager.addShockwave(targetX, targetY, 160, 0xfbbf24, 1.0, 6, 0.4);
                this.game.renderManager.spawnDamageText(targetX, targetY - 20, '✨ STUN FLARE BLIND (-40% Atk Spd)', false, 0xfbbf24);
                this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
            } else if (slot === 2) { // Hyper-Drop Pods
                this.game.effectManager.addBeam(targetX, targetY - 400, targetX, targetY, 0x38bdf8, 0xffffff, 0.8, 30);
                this.game.effectManager.addShockwave(targetX, targetY, 120, 0x38bdf8, 0.6, 5, 0.3);
                for (let i = 0; i < 4; i++) {
                    const ox = (i % 2 === 0 ? -1 : 1) * 20;
                    const oy = (i < 2 ? -1 : 1) * 20;
                    materialize(this.game.combatManager.spawnFighter(faction, targetX + ox, targetY + oy), 'reinforcement');
                }
                this.game.renderManager.spawnDamageText(targetX, targetY - 25, '🚀 DROP PODS DEPLOYED!', false, 0x38bdf8);
                this.game.audio.playSpatial('build', targetX, targetY, 0, 0);
            } else if (slot === 3) { // Artillery Barrage
                for (let s = 0; s < 5; s++) {
                    setTimeout(() => {
                        const sx = targetX + (simulationRandom() - 0.5) * 160;
                        const sy = targetY + (simulationRandom() - 0.5) * 160;
                        this.game.effectManager.addBeam(sx, sy - 350, sx, sy, 0xf97316, 0xffffff, 0.6, 25);
                        this.game.effectManager.addShockwave(sx, sy, 100, 0xf97316, 0.6, 6, 0.3);
                        this.damageEnemiesInRadius(faction, sx, sy, 90, 120);
                    }, s * 300);
                }
                this.game.audio.playSpatial('hit', targetX, targetY, 0, 0);
                this.game.renderManager.spawnDamageText(targetX, targetY - 30, '💥 ORBITAL BOMBARDMENT!', false, 0xf97316);
            } else if (slot === 4) { // Tactical Nuke
                this.activeNukes.push({ targetX, targetY, timer: 4.0, faction });
                this.game.renderManager.spawnDamageText(targetX, targetY - 30, '⚠️ NUCLEAR LAUNCH DETECTED!', false, 0xef4444);
                this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
            }
        }
        // --- 1: HIGH HIERARCH VALERIUS ---
        else if (arch === 1) {
            if (slot === 1) { // Chrono Overcharge
                this.game.effectManager.addMagicRune(targetX, targetY, 60, 0x38bdf8, 'star', 20.0);
                this.game.renderManager.spawnDamageText(targetX, targetY - 20, '⚡ CHRONO OVERCHARGE (+100% Speed)', false, 0x38bdf8);
                this.game.audio.playSpatial('heal', targetX, targetY, 0, 0);
            } else if (slot === 2) { // Guardian Shield
                this.activeGuardianShields.push({ x: targetX, y: targetY, radius: 200, faction, timer: 12.0 });
                this.game.effectManager.addShockwave(targetX, targetY, 200, 0x60a5fa, 1.0, 8, 0.5);
                this.game.renderManager.spawnDamageText(targetX, targetY - 25, '🛡️ GUARDIAN SHIELD (50% Dmg Reduc)', false, 0x60a5fa);
                this.game.audio.playSpatial('heal', targetX, targetY, 0, 0);
            } else if (slot === 3) { // Solar Lance
                this.game.effectManager.addBeam(targetX, targetY - 450, targetX, targetY, 0xfef08a, 0xffffff, 1.5, 45);
                this.game.effectManager.addShockwave(targetX, targetY, 140, 0xfef08a, 0.8, 8, 0.4);
                this.damageEnemiesInRadius(faction, targetX, targetY, 130, 300);
                this.game.renderManager.spawnDamageText(targetX, targetY - 30, '☀️ SOLAR LANCE (300 Dmg)', false, 0xfef08a);
                this.game.audio.playSpatial('spell_fire', targetX, targetY, 0, 0);
            } else if (slot === 4) { // Time Warp Stasis
                this.activeTimeWarps.push({ x: targetX, y: targetY, radius: 250, faction, timer: 8.0 });
                this.game.effectManager.addMagicRune(targetX, targetY, 120, 0xa855f7, 'star', 8.0);
                this.game.renderManager.spawnDamageText(targetX, targetY - 30, '⏳ TIME WARP STASIS (8s Freeze)', false, 0xa855f7);
                this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
            }
        }
        // --- 2: BROODMOTHER ZUL'GARA ---
        else if (arch === 2) {
            if (slot === 1) { // Toxic Spore Cloud
                this.activeToxicClouds.push({ x: targetX, y: targetY, radius: 200, faction, timer: 8.0 });
                this.game.effectManager.addShockwave(targetX, targetY, 200, 0x22c55e, 0.8, 6, 0.4);
                this.game.renderManager.spawnDamageText(targetX, targetY - 20, '☣️ TOXIC SPORE CLOUD (30 DPS + Silence)', false, 0x22c55e);
                this.game.audio.playSpatial('hit', targetX, targetY, 0, 0);
            } else if (slot === 2) { // Swarm Frenzy (8 Banelings)
                this.game.effectManager.addShockwave(targetX, targetY, 90, 0x84cc16, 0.6, 4, 0.3);
                for (let i = 0; i < 8; i++) {
                    const ang = (i / 8) * Math.PI * 2;
                    const bx = targetX + Math.cos(ang) * 30;
                    const by = targetY + Math.sin(ang) * 30;
                    materialize(this.game.combatManager.spawnFighter(faction, bx, by), 'reinforcement');
                }
                this.game.renderManager.spawnDamageText(targetX, targetY - 25, '🐛 SWARM FRENZY (8 Banelings)', false, 0x84cc16);
                this.game.audio.playSpatial('hit', targetX, targetY, 0, 0);
            } else if (slot === 3) { // Corrosive Acid Rain
                for (let s = 0; s < 4; s++) {
                    setTimeout(() => {
                        const rx = targetX + (simulationRandom() - 0.5) * 180;
                        const ry = targetY + (simulationRandom() - 0.5) * 180;
                        this.game.effectManager.addShockwave(rx, ry, 110, 0x15803d, 0.6, 5, 0.3);
                        this.damageEnemiesInRadius(faction, rx, ry, 100, 55);
                    }, s * 400);
                }
                this.game.renderManager.spawnDamageText(targetX, targetY - 30, '🌧️ ACID RAIN (-8 Armor, 220 Dmg)', false, 0x15803d);
                this.game.audio.playSpatial('hit', targetX, targetY, 0, 0);
            } else if (slot === 4) { // Spawn Leviathan
                const id = this.game.ecs.createEntity(
                    ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                );
                if (id !== -1) {
                    Transform.x[id] = targetX;
                    Transform.y[id] = targetY;
                    Faction[id] = faction;
                    Render.radius[id] = 32;
                    Render.color[id] = 0x4ade80;
                    UnitType[id] = 166; // BioLeviathan
                    Combat.hp[id] = 3500;
                    Combat.maxHp[id] = 3500;
                    Combat.damage[id] = 85;
                    Combat.attackRange[id] = 220;
                    Combat.armorType[id] = 6;
                }
                this.game.effectManager.addBeam(targetX, targetY - 400, targetX, targetY, 0x4ade80, 0xffffff, 1.8, 40);
                this.game.renderManager.spawnDamageText(targetX, targetY - 35, '🐉 BIO-LEVIATHAN SUMMONED (3,500 HP)!', false, 0x4ade80);
                this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
            }
        }
        // --- 3: CHIEF ENGINEER NIXBOLT ---
        else if (arch === 3) {
            if (slot === 1) { // Overclock Surge
                this.game.effectManager.addMagicRune(targetX, targetY, 50, 0xf59e0b, 'star', 2.0);
                this.game.renderManager.spawnDamageText(targetX, targetY - 20, '⚙️ OVERCLOCK SURGE!', false, 0xf59e0b);
                this.game.audio.playSpatial('build', targetX, targetY, 0, 0);
            } else if (slot === 2) { // D.3.A.T.H. Turret
                const id = this.game.ecs.createEntity(
                    ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                );
                if (id !== -1) {
                    Transform.x[id] = targetX;
                    Transform.y[id] = targetY;
                    Faction[id] = faction;
                    Render.radius[id] = 18;
                    Render.color[id] = 0xd97706;
                    UnitType[id] = 164; // DeathTurret
                    Combat.hp[id] = 650;
                    Combat.maxHp[id] = 650;
                    Combat.damage[id] = 35;
                    Combat.attackRange[id] = 200;
                    Combat.armorType[id] = 4;
                }
                this.game.effectManager.addBeam(targetX, targetY - 300, targetX, targetY, 0xd97706, 0xffffff, 0.8, 25);
                this.game.renderManager.spawnDamageText(targetX, targetY - 25, '🤖 D.3.A.T.H. TURRET DROPPED!', false, 0xd97706);
                this.game.audio.playSpatial('build', targetX, targetY, 0, 0);
            } else if (slot === 3) { // EMP Shockwave
                this.game.effectManager.addShockwave(targetX, targetY, 220, 0x38bdf8, 0.8, 8, 0.4);
                this.damageEnemiesInRadius(faction, targetX, targetY, 220, 90);
                this.game.renderManager.spawnDamageText(targetX, targetY - 30, '⚡ EMP SHOCKWAVE (Shields Wiped)', false, 0x38bdf8);
                this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
            } else if (slot === 4) { // Megaton Scrap Golem
                const id = this.game.ecs.createEntity(
                    ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                );
                if (id !== -1) {
                    Transform.x[id] = targetX;
                    Transform.y[id] = targetY;
                    Faction[id] = faction;
                    Render.radius[id] = 28;
                    Render.color[id] = 0xb45309;
                    UnitType[id] = 165; // ScrapGolem
                    Combat.hp[id] = 2800;
                    Combat.maxHp[id] = 2800;
                    Combat.damage[id] = 75;
                    Combat.attackRange[id] = 160;
                    Combat.armorType[id] = 8;
                }
                this.game.effectManager.addBeam(targetX, targetY - 400, targetX, targetY, 0xb45309, 0xffffff, 1.6, 35);
                this.game.renderManager.spawnDamageText(targetX, targetY - 35, '🤖 MEGATON SCRAP GOLEM (2,800 HP)!', false, 0xb45309);
                this.game.audio.playSpatial('build', targetX, targetY, 0, 0);
            }
        }

        // Only end the targeting mode of the faction that fired: a remote
        // player's power must not cancel the local player's aiming.
        if (this.activeTargetingSlot?.faction === faction) this.cancelTargeting();
        return true;
    }

    private damageEnemiesInRadius(attackerFaction: number, cx: number, cy: number, radius: number, damage: number) {
        const r2 = radius * radius;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] !== attackerFaction && Combat.hp[i] > 0) {
                const dx = Transform.x[i] - cx;
                const dy = Transform.y[i] - cy;
                if (dx * dx + dy * dy <= r2) {
                    Combat.hp[i] -= damage;
                    this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], `-${damage}`, false, 0xef4444);
                }
            }
        }
    }

    public update(dt: number) {
        // 1. Update Energy Regeneration & Cooldowns
        for (let f = 0; f < 4; f++) {
            const regen = CommanderState.energyRegen[f] || 0.75;
            CommanderState.energy[f] = Math.min(CommanderState.maxEnergy[f] || 200, CommanderState.energy[f] + regen * dt);

            if (CommanderState.cd1[f] > 0) CommanderState.cd1[f] = Math.max(0, CommanderState.cd1[f] - dt);
            if (CommanderState.cd2[f] > 0) CommanderState.cd2[f] = Math.max(0, CommanderState.cd2[f] - dt);
            if (CommanderState.cd3[f] > 0) CommanderState.cd3[f] = Math.max(0, CommanderState.cd3[f] - dt);
            if (CommanderState.cd4[f] > 0) CommanderState.cd4[f] = Math.max(0, CommanderState.cd4[f] - dt);
        }

        // 2. Update Active Field Effects
        // Guardian Shields
        for (let i = this.activeGuardianShields.length - 1; i >= 0; i--) {
            const g = this.activeGuardianShields[i];
            g.timer -= dt;
            if (g.timer <= 0) this.activeGuardianShields.splice(i, 1);
        }

        // Time Warps
        for (let i = this.activeTimeWarps.length - 1; i >= 0; i--) {
            const t = this.activeTimeWarps[i];
            t.timer -= dt;
            if (t.timer <= 0) this.activeTimeWarps.splice(i, 1);
        }

        // Toxic Clouds
        for (let i = this.activeToxicClouds.length - 1; i >= 0; i--) {
            const tc = this.activeToxicClouds[i];
            tc.timer -= dt;
            if (simulationRandom() < 0.2) {
                this.damageEnemiesInRadius(tc.faction, tc.x, tc.y, tc.radius, 15);
            }
            if (tc.timer <= 0) this.activeToxicClouds.splice(i, 1);
        }

        // Tactical Nukes
        for (let i = this.activeNukes.length - 1; i >= 0; i--) {
            const n = this.activeNukes[i];
            n.timer -= dt;
            if (n.timer <= 0) {
                // DETONATION!
                const nx = n.targetX;
                const ny = n.targetY;
                this.game.effectManager.addBeam(nx, ny - 500, nx, ny, 0xef4444, 0xffffff, 2.5, 60);
                this.game.effectManager.addShockwave(nx, ny, 260, 0xef4444, 1.5, 12, 0.6);
                this.damageEnemiesInRadius(n.faction, nx, ny, 260, 900);
                this.game.renderManager.spawnDamageText(nx, ny - 45, '☢️ NUCLEAR IMPACT: 900 DAMAGE!', false, 0xff0000);
                if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 20;
                this.game.audio.playSpatial('spell_fire', nx, ny, 0, 0);
                this.activeNukes.splice(i, 1);
            }
        }
    }
}
