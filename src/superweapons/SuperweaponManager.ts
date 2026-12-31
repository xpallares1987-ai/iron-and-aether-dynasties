import { ConstructionProgress } from '../ecs/Components';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    SuperweaponState, AetheriumCrystalState, Masks, ComponentMask, Transform, 
    Combat, Faction, UnitType, StatusEffects, Selected, snapshotActiveEntities 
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

        for (const i of snapshotActiveEntities()) {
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

    public getSuperweaponSummary(faction: number): {
        entityId: number;
        unitType: number;
        def: SuperweaponDef | null;
        chargeRemaining: number;
        maxChargeTime: number;
        chargePct: number;
        isReady: boolean;
        isUnderConstruction: boolean;
        isFrozenByPower: boolean;
        isAcceleratedByOverdrive: boolean;
        x: number;
        y: number;
    } | null {
        const sid = SuperweaponState.structureEntityId[faction];
        if (sid === -1 || Masks[sid] === 0 || Combat.hp[sid] <= 0) return null;
        const unitType = SuperweaponState.superweaponType[faction];
        const maxChargeTime = Math.max(1, SuperweaponState.maxChargeTime[faction] || 300);
        const chargeRemaining = Math.max(0, SuperweaponState.chargeTimer[faction] || 0);
        const isReady = SuperweaponState.isReady[faction] === 1;
        const isUnderConstruction = (ConstructionProgress[sid] || 0) > 0;
        const isFrozenByPower = this.game.powerManager?.isSuperweaponFrozen?.(faction) ?? false;
        const isAcceleratedByOverdrive = !isFrozenByPower && (this.game.powerManager?.isOverdriveActive?.(faction) ?? false);
        const chargePct = isReady ? 100 : Math.max(0, Math.min(100, ((maxChargeTime - chargeRemaining) / maxChargeTime) * 100));

        return {
            entityId: sid,
            unitType,
            def: SUPERWEAPON_DATABASE[unitType] || null,
            chargeRemaining,
            maxChargeTime,
            chargePct,
            isReady,
            isUnderConstruction,
            isFrozenByPower,
            isAcceleratedByOverdrive,
            x: Transform.x[sid] || 0,
            y: Transform.y[sid] || 0,
        };
    }

    public registerSuperweaponBuilt(faction: number, entityId: number, unitType: number) {
        SuperweaponState.structureEntityId[faction] = entityId;
        SuperweaponState.superweaponType[faction] = unitType;
        SuperweaponState.chargeTimer[faction] = 300.0;
        SuperweaponState.isReady[faction] = 0;

        const def = SUPERWEAPON_DATABASE[unitType];
        const sName = def ? def.name : 'Superweapon';
        const sx = Transform.x[entityId];
        const sy = Transform.y[entityId];
        this.game.renderManager?.spawnDamageText?.(
            sx, sy - 40,
            `☢️ ${sName.toUpperCase()} ONLINE! (5:00)`, false, 0xef4444
        );
        this.game.audio?.playSpatial?.('alert', sx, sy, 0, 0);

        const isLocal = faction === (this.game.localPlayerIndex ?? 0);
        (this.game as any).alerts?.push?.({
            category: 'objective',
            priority: isLocal ? 'high' : 'critical',
            title: isLocal ? `${sName} Online` : `Enemy ${sName} Detected!`,
            detail: isLocal
                ? '5:00 strategic charge sequence initiated — protect power grid'
                : 'Destroy enemy silo before the 5:00 countdown finishes',
            x: sx,
            y: sy,
            gameTimeSec: this.game.gameTime || 0,
        });
        this.game.renderManager?.addMinimapPing?.(sx, sy, isLocal ? (def?.color ?? 0x38bdf8) : 0xef4444, 2.8);
    }

    public startTargeting(faction: number) {
        if (SuperweaponState.isReady[faction] !== 1) return;
        this.activeTargetingFaction = faction;
        this.game.audio?.playUIClick?.();
    }

    public cancelTargeting() {
        this.activeTargetingFaction = -1;
    }

    public executeStrike(faction: number, targetX: number, targetY: number): boolean {
        if (SuperweaponState.isReady[faction] !== 1) return false;

        const sType = SuperweaponState.superweaponType[faction];
        const def = SUPERWEAPON_DATABASE[sType];
        if (sType === 222) {
            this.launchIonCannon(faction, targetX, targetY);
        } else if (sType === 223) {
            this.launchIronCurtain(faction, targetX, targetY);
        } else if (sType === 224) {
            this.launchChronosphere(faction, targetX, targetY);
        } else if (sType === 225) {
            this.launchVoidRift(faction, targetX, targetY);
        }

        const isLocal = faction === (this.game.localPlayerIndex ?? 0);
        const strikeName = def?.strikeName ?? 'Superweapon Strike';
        (this.game as any).alerts?.push?.({
            category: isLocal ? 'objective' : 'attack',
            priority: 'critical',
            title: isLocal ? `${strikeName} Deployed!` : `Enemy ${strikeName}!`,
            detail: def?.strikeEffectSummary ?? 'Strategic weapon impact detected',
            x: targetX,
            y: targetY,
            gameTimeSec: this.game.gameTime || 0,
        });
        this.game.renderManager?.addMinimapPing?.(targetX, targetY, def?.color ?? 0xef4444, 3.2);
        this.game.replayManager?.recordCombatEvent?.({
            timestampMs: Math.round((this.game.gameTime || 0) * 1000),
            turn: this.game.lockstepController?.currentTurn ?? 0,
            kind: 'objective',
            faction,
            x: targetX,
            y: targetY,
            summary: `${faction === 0 ? 'Player' : 'Enemy'} fired ${strikeName}`,
            detail: def?.strikeEffectSummary ?? 'Strategic weapon impact',
        });

        // Reset Charge Timer
        SuperweaponState.chargeTimer[faction] = SuperweaponState.maxChargeTime[faction];
        SuperweaponState.isReady[faction] = 0;
        if (this.activeTargetingFaction === faction) this.activeTargetingFaction = -1;
        return true;
    }

    private launchIonCannon(_faction: number, targetX: number, targetY: number) {
        // Visual Orbital Particle Beam & Shockwave
        if (this.game.renderManager) this.game.renderManager.cameraShake = 18;
        this.game.renderManager?.spawnDamageText?.(targetX, targetY - 50, '⚡ ORBITAL ION CANNON STRIKE! (2,500 DMG)', false, 0x38bdf8);
        this.game.audio?.playSuperweaponSound?.('ion_cannon', targetX, targetY);

        // Apply 2,500 AoE Damage in 180px
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (SuperweaponState.ironCurtainTimer[i] > 0) continue; // Immune under Iron Curtain

            const dist = Math.hypot(Transform.x[i] - targetX, Transform.y[i] - targetY);
            if (dist <= 180) {
                const dmg = 2500 * (1 - dist / 220);
                Combat.hp[i] -= dmg;
                this.game.renderManager?.spawnDamageText?.(Transform.x[i], Transform.y[i], `-${Math.round(dmg)}`, Faction[i] === 0, 0x38bdf8);
            }
        }
    }

    private launchIronCurtain(faction: number, targetX: number, targetY: number) {
        this.game.renderManager?.spawnDamageText?.(targetX, targetY - 40, '🛡️ IRON CURTAIN INVULNERABILITY (20s)!', false, 0xf59e0b);
        this.game.audio?.playSuperweaponSound?.('iron_curtain', targetX, targetY);

        let shielded = 0;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (Faction[i] !== faction) continue;

            const dist = Math.hypot(Transform.x[i] - targetX, Transform.y[i] - targetY);
            if (dist <= 140 && shielded < 9) {
                SuperweaponState.ironCurtainTimer[i] = 20.0; // 20s Invulnerable
                shielded++;
                this.game.renderManager?.spawnDamageText?.(Transform.x[i], Transform.y[i] - 20, '✨ INVULNERABLE', false, 0xf59e0b);
            }
        }
    }

    private launchChronosphere(faction: number, targetX: number, targetY: number) {
        this.game.renderManager?.spawnDamageText?.(targetX, targetY - 40, '🌀 CHRONO-TELEPORTATION!', false, 0xa855f7);
        this.game.audio?.playSuperweaponSound?.('chronosphere', targetX, targetY);

        let warped = 0;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === faction && Combat.hp[i] > 0) {
                if (warped < 12) {
                    const ox = (simulationRandom() - 0.5) * 60;
                    const oy = (simulationRandom() - 0.5) * 60;
                    Transform.x[i] = targetX + ox;
                    Transform.y[i] = targetY + oy;
                    this.game.renderManager?.spawnDamageText?.(targetX + ox, targetY + oy, '⚡ WARPED', false, 0xa855f7);
                    warped++;
                }
            }
        }
    }

    private launchVoidRift(_faction: number, targetX: number, targetY: number) {
        if (this.game.renderManager) this.game.renderManager.cameraShake = 12;
        this.game.renderManager?.spawnDamageText?.(targetX, targetY - 50, '🌌 COSMIC VOID SINGULARITY! (1,800 DMG)', false, 0xec4899);
        this.game.audio?.playSuperweaponSound?.('void_rift', targetX, targetY);

        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;
            if (SuperweaponState.ironCurtainTimer[i] > 0) continue;

            const dist = Math.hypot(Transform.x[i] - targetX, Transform.y[i] - targetY);
            if (dist <= 200) {
                const dmg = 1800 * (1 - dist / 240);
                Combat.hp[i] -= dmg;
                StatusEffects.slowTimer[i] = 4.0;
                this.game.renderManager?.spawnDamageText?.(Transform.x[i], Transform.y[i], `-${Math.round(dmg)} Void!`, Faction[i] === 0, 0xec4899);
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
                // No charging while the superweapon is still being built.
                if (ConstructionProgress[sid] > 0) continue;

                if (SuperweaponState.chargeTimer[f] > 0) {
                    const chargeRate = this.game.powerManager?.getSuperweaponChargeRate
                        ? this.game.powerManager.getSuperweaponChargeRate(f)
                        : (this.game.powerManager?.isSuperweaponFrozen?.(f) ? 0 : 1.0);
                    if (chargeRate > 0) {
                        SuperweaponState.chargeTimer[f] -= dt * chargeRate;
                    }
                    if (SuperweaponState.chargeTimer[f] <= 0) {
                        SuperweaponState.chargeTimer[f] = 0;
                        SuperweaponState.isReady[f] = 1;
                        const def = SUPERWEAPON_DATABASE[SuperweaponState.superweaponType[f]];
                        const sName = def?.name ?? 'Superweapon';
                        const sx = Transform.x[sid];
                        const sy = Transform.y[sid];
                        const basePos = this.game.mapManager?.playerBase ?? { x: sx, y: sy };
                        this.game.audio?.playSuperweaponSound?.('siren', basePos.x, basePos.y);
                        this.game.renderManager?.spawnDamageText?.(
                            sx, sy - 40,
                            '🚨 SUPERWEAPON LAUNCH READY!', false, 0xef4444
                        );
                        const isLocal = f === (this.game.localPlayerIndex ?? 0);
                        (this.game as any).alerts?.push?.({
                            category: 'objective',
                            priority: 'critical',
                            title: isLocal ? `${sName} Launch Ready!` : `Enemy ${sName} Armed!`,
                            detail: isLocal
                                ? 'Click ARM STRIKE in Strategic Ops HUD to fire'
                                : 'Imminent enemy superweapon strike warning',
                            x: sx,
                            y: sy,
                            gameTimeSec: this.game.gameTime || 0,
                        });
                        this.game.renderManager?.addMinimapPing?.(sx, sy, isLocal ? (def?.color ?? 0x38bdf8) : 0xef4444, 3.0);
                    }
                }
            }
        }

        // 2. Iron Curtain Invulnerability Buff Decay
        for (const i of snapshotActiveEntities()) {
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
                for (const i of snapshotActiveEntities()) {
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
