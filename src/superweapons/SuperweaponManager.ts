import { simulationRandom } from '../core/DeterministicRandom';
import { Game } from '../Game';
import { raceOfFaction } from '../core/FactionSeats';
import { 
    SuperweaponState, AetheriumCrystalState, Masks, ComponentMask, Transform, 
    Combat, Faction, UnitType, StatusEffects, Selected, MAX_ENTITIES, Render 
} from '../ecs/Components';

export interface SuperweaponDef {
    unitType: number;
    faction: 'Humans' | 'Orcs' | 'NightElves' | 'Undead';
    name: string;
    strikeName: string;
    cost: { gold: number, wood: number, stone: number };
    chargeTime: number; // in seconds (300s = 5m)
    color: number;
    description: string;
    strikeEffectSummary: string;
}

export const SUPERWEAPON_DATABASE: Record<number, SuperweaponDef> = {
    222: {
        unitType: 222,
        faction: 'Humans',
        name: 'Orbital Ion Cannon Silo',
        strikeName: 'Orbital Ion Cannon Strike',
        cost: { gold: 1500, wood: 0, stone: 800 },
        chargeTime: 300,
        color: 0x38bdf8,
        description: 'Orbital particle weapon silo capable of firing pinpoint satellite particle beams.',
        strikeEffectSummary: '2,500 Damage in 180px AoE with blinding flash & shockwaves'
    },
    223: {
        unitType: 223,
        faction: 'Orcs',
        name: 'Iron Curtain Fortress',
        strikeName: 'Iron Curtain Invulnerability',
        cost: { gold: 1500, wood: 0, stone: 800 },
        chargeTime: 300,
        color: 0xf59e0b,
        description: 'Magnetic resonance fortress projecting absolute invulnerability domes.',
        strikeEffectSummary: '100% Invulnerability (0 damage) for up to 9 friendly units for 20s'
    },
    224: {
        unitType: 224,
        faction: 'NightElves',
        name: 'Chronosphere Nexus',
        strikeName: 'Chrono-Teleportation',
        cost: { gold: 1500, wood: 800, stone: 0 },
        chargeTime: 300,
        color: 0xa855f7,
        description: 'Ancient temporal spire manipulating space-time to warp entire armies anywhere.',
        strikeEffectSummary: 'Teleports up to 12 selected friendly units anywhere on the map'
    },
    225: {
        unitType: 225,
        faction: 'Undead',
        name: 'Void Rift Obliterator',
        strikeName: 'Cosmic Void Singularity',
        cost: { gold: 1500, wood: 0, stone: 800 },
        chargeTime: 300,
        color: 0xec4899,
        description: 'Necro-dimensional gate tearing reality open to summon devouring void rifts.',
        strikeEffectSummary: '1,800 Damage in 200px AoE + Persistent Nether Vortex pull'
    }
};

export class SuperweaponManager {
    public game: Game;
    public activeTargetingFaction: number = -1;

    constructor(game: Game) {
        this.game = game;
        this.initSuperweapons();
        this.initCrystalFields();
    }

    public initSuperweapons() {
        for (let f = 0; f < 4; f++) {
            SuperweaponState.structureEntityId[f] = -1;
            SuperweaponState.superweaponType[f] = 0;
            SuperweaponState.chargeTimer[f] = 300.0;
            SuperweaponState.maxChargeTime[f] = 300.0;
            SuperweaponState.isReady[f] = 0;
        }

        for (let i = 0; i < MAX_ENTITIES; i++) {
            SuperweaponState.ironCurtainTimer[i] = 0;
        }
    }

    public initCrystalFields() {
        AetheriumCrystalState.crystalPatches = [
            { x: 350, y: 350, amount: 2000, maxAmount: 2000, growthTimer: 45.0 },
            { x: 650, y: 350, amount: 2000, maxAmount: 2000, growthTimer: 45.0 },
            { x: 500, y: 650, amount: 2500, maxAmount: 2500, growthTimer: 45.0 }
        ];
    }

    /**
     * Builds the faction's racial superweapon at a point: 1500 gold plus 800
     * wood (Night Elves) or 800 stone (everyone else), from the faction's pool.
     * Runs on every peer from lockstep (UI_ACTION 'buildSuperweapon').
     */
    public buildSuperweaponFor(faction: number, x: number, y: number): boolean {
        const race = raceOfFaction(faction, this.game.playerFaction, this.game.aiFaction);
        const ut = race === 'Humans' ? 222 : (race === 'Orcs' ? 223 : (race === 'NightElves' ? 224 : 225));
        const cost = race === 'NightElves' ? { gold: 1500, wood: 800 } : { gold: 1500, stone: 800 };
        if (!this.game.canAffordFor(faction, cost)) return false;

        const sid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (sid === -1) return false;
        this.game.spendFor(faction, cost);
        Transform.x[sid] = x;
        Transform.y[sid] = y;
        Faction[sid] = faction;
        Render.radius[sid] = 38;
        Render.color[sid] = ut === 222 ? 0x38bdf8 : (ut === 223 ? 0xf59e0b : (ut === 224 ? 0xa855f7 : 0xec4899));
        UnitType[sid] = ut;
        Combat.hp[sid] = 4000;
        Combat.maxHp[sid] = 4000;
        this.registerSuperweaponBuilt(faction, sid, ut);
        if (faction === this.game.localPlayerIndex) this.game.audio.playSpatial('build', x, y, 0, 0);
        return true;
    }

    public registerSuperweaponBuilt(faction: number, entityId: number, unitType: number) {
        SuperweaponState.structureEntityId[faction] = entityId;
        SuperweaponState.superweaponType[faction] = unitType;
        SuperweaponState.chargeTimer[faction] = 300.0;
        SuperweaponState.isReady[faction] = 0;

        const def = SUPERWEAPON_DATABASE[unitType];
        const sName = def ? def.name : 'Superweapon';
        this.game.renderManager.spawnDamageText(
            Transform.x[entityId], Transform.y[entityId] - 40,
            `☢️ ${sName.toUpperCase()} ONLINE! (5:00)`, false, 0xef4444
        );
        this.game.audio.playSpatial('alert', Transform.x[entityId], Transform.y[entityId], 0, 0);
    }

    public startTargeting(faction: number) {
        if (SuperweaponState.isReady[faction] !== 1) return;
        this.activeTargetingFaction = faction;
        this.game.audio.playUIClick();
    }

    public cancelTargeting() {
        this.activeTargetingFaction = -1;
    }

    public executeStrike(faction: number, targetX: number, targetY: number): boolean {
        if (SuperweaponState.isReady[faction] !== 1) return false;

        const sType = SuperweaponState.superweaponType[faction];
        if (sType === 222) {
            this.launchIonCannon(faction, targetX, targetY);
        } else if (sType === 223) {
            this.launchIronCurtain(faction, targetX, targetY);
        } else if (sType === 224) {
            this.launchChronosphere(faction, targetX, targetY);
        } else if (sType === 225) {
            this.launchVoidRift(faction, targetX, targetY);
        }

        // Reset Charge Timer
        SuperweaponState.chargeTimer[faction] = SuperweaponState.maxChargeTime[faction];
        SuperweaponState.isReady[faction] = 0;
        if (this.activeTargetingFaction === faction) this.activeTargetingFaction = -1;
        return true;
    }

    private launchIonCannon(_faction: number, targetX: number, targetY: number) {
        // Visual Orbital Particle Beam & Shockwave
        this.game.renderManager.cameraShake = 18;
        this.game.renderManager.spawnDamageText(targetX, targetY - 50, '⚡ ORBITAL ION CANNON STRIKE! (2,500 DMG)', false, 0x38bdf8);
        this.game.audio.playSuperweaponSound('ion_cannon', targetX, targetY);

        // Apply 2,500 AoE Damage in 180px
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (SuperweaponState.ironCurtainTimer[i] > 0) continue; // Immune under Iron Curtain

            const dist = Math.hypot(Transform.x[i] - targetX, Transform.y[i] - targetY);
            if (dist <= 180) {
                const dmg = 2500 * (1 - dist / 220);
                Combat.hp[i] -= dmg;
                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], `-${Math.round(dmg)}`, Faction[i] === 0, 0x38bdf8);
            }
        }
    }

    private launchIronCurtain(faction: number, targetX: number, targetY: number) {
        this.game.renderManager.spawnDamageText(targetX, targetY - 40, '🛡️ IRON CURTAIN INVULNERABILITY (20s)!', false, 0xf59e0b);
        this.game.audio.playSuperweaponSound('iron_curtain', targetX, targetY);

        let shielded = 0;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (Faction[i] !== faction) continue;

            const dist = Math.hypot(Transform.x[i] - targetX, Transform.y[i] - targetY);
            if (dist <= 140 && shielded < 9) {
                SuperweaponState.ironCurtainTimer[i] = 20.0; // 20s Invulnerable
                shielded++;
                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 20, '✨ INVULNERABLE', false, 0xf59e0b);
            }
        }
    }

    private launchChronosphere(faction: number, targetX: number, targetY: number) {
        this.game.renderManager.spawnDamageText(targetX, targetY - 40, '🌀 CHRONO-TELEPORTATION!', false, 0xa855f7);
        this.game.audio.playSuperweaponSound('chronosphere', targetX, targetY);

        let warped = 0;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === faction && Combat.hp[i] > 0) {
                if (warped < 12) {
                    const ox = (simulationRandom() - 0.5) * 60;
                    const oy = (simulationRandom() - 0.5) * 60;
                    Transform.x[i] = targetX + ox;
                    Transform.y[i] = targetY + oy;
                    this.game.renderManager.spawnDamageText(targetX + ox, targetY + oy, '⚡ WARPED', false, 0xa855f7);
                    warped++;
                }
            }
        }
    }

    private launchVoidRift(_faction: number, targetX: number, targetY: number) {
        this.game.renderManager.cameraShake = 12;
        this.game.renderManager.spawnDamageText(targetX, targetY - 50, '🌌 COSMIC VOID SINGULARITY! (1,800 DMG)', false, 0xec4899);
        this.game.audio.playSuperweaponSound('void_rift', targetX, targetY);

        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (SuperweaponState.ironCurtainTimer[i] > 0) continue;

            const dist = Math.hypot(Transform.x[i] - targetX, Transform.y[i] - targetY);
            if (dist <= 200) {
                const dmg = 1800 * (1 - dist / 240);
                Combat.hp[i] -= dmg;
                StatusEffects.slowTimer[i] = 4.0;
                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], `-${Math.round(dmg)} Void!`, Faction[i] === 0, 0xec4899);
            }
        }
    }

    public update(dt: number) {
        // 1. Superweapon Charging Timers
        for (let f = 0; f < 4; f++) {
            if (SuperweaponState.structureEntityId[f] !== -1) {
                const sid = SuperweaponState.structureEntityId[f];
                if (Masks[sid] === 0 || Combat.hp[sid] <= 0) {
                    SuperweaponState.structureEntityId[f] = -1;
                    SuperweaponState.chargeTimer[f] = 300.0;
                    SuperweaponState.isReady[f] = 0;
                    continue;
                }

                if (SuperweaponState.chargeTimer[f] > 0) {
                    if (!this.game.powerManager.isSuperweaponFrozen(f)) {
                        SuperweaponState.chargeTimer[f] -= dt;
                    }
                    if (SuperweaponState.chargeTimer[f] <= 0) {
                        SuperweaponState.chargeTimer[f] = 0;
                        SuperweaponState.isReady[f] = 1;
                        this.game.audio.playSuperweaponSound('siren', this.game.mapManager.playerBase.x, this.game.mapManager.playerBase.y);
                        this.game.renderManager.spawnDamageText(
                            Transform.x[sid], Transform.y[sid] - 40,
                            '🚨 SUPERWEAPON LAUNCH READY!', false, 0xef4444
                        );
                    }
                }
            }
        }

        // 2. Iron Curtain Invulnerability Buff Decay
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (SuperweaponState.ironCurtainTimer[i] > 0) {
                SuperweaponState.ironCurtainTimer[i] -= dt;
            }
        }

        // 3. Aetherium Crystal Growth & Hazards
        for (const patch of AetheriumCrystalState.crystalPatches) {
            patch.growthTimer -= dt;
            if (patch.growthTimer <= 0) {
                patch.growthTimer = 45.0;
                patch.amount = Math.min(patch.maxAmount, patch.amount + 150);
            }

            // Radiation hazard to organic infantry
            if (patch.amount > 0) {
                for (let i = 0; i < MAX_ENTITIES; i++) {
                    if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
                    if (UnitType[i] === 221) continue; // Harvesters are immune

                    const dist = Math.hypot(Transform.x[i] - patch.x, Transform.y[i] - patch.y);
                    if (dist <= 35) {
                        Combat.hp[i] -= 10.0 * dt;
                        StatusEffects.poisonTimer[i] = 2.0;
                    }
                }
            }
        }
    }
}
