import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    ActiveEntities, Masks, ComponentMask, UnitType, Faction, Combat, Transform,
    PowerGridState, GeneratorState, type PowerGridStatus 
} from '../ecs/Components';
import { acquireQueryBuffer, releaseQueryBuffer, queryGridInto } from '../ecs/EntityPool';


export interface PowerConsumerDef {
    drain: number;
    name: string;
}

export const POWER_CONSUMERS: Record<number, PowerConsumerDef> = {
    // Defense Spires
    205: { drain: 15, name: 'Fire Spire' },
    206: { drain: 15, name: 'Frost Spire' },
    207: { drain: 15, name: 'Shock Spire' },
    208: { drain: 15, name: 'Earth Spire' },
    215: { drain: 18, name: 'Inferno Spire' },
    216: { drain: 18, name: 'Blizzard Spire' },
    217: { drain: 20, name: 'Tesla Spire' },
    218: { drain: 18, name: 'Volcano Spire' },
    219: { drain: 18, name: 'Cryo-Venom Spire' },
    220: { drain: 22, name: 'Plasma Spire' },
    221: { drain: 25, name: 'Singularity Spire' },

    // Coastal & Guard Towers
    12:  { drain: 8,  name: 'Guard Tower' },
    151: { drain: 10, name: 'Reinforced Guard Tower' },
    152: { drain: 12, name: 'Coastal Cannon' },

    // Sensor & Electronic Warfare
    240: { drain: 25, name: 'Radar Sensor Tower' },
    241: { drain: 20, name: 'Mobile Radar Jammer' },

    // Superweapon Silos
    222: { drain: 60, name: 'Orbital Ion Cannon Silo' },
    223: { drain: 60, name: 'Iron Curtain Fortress' },
    224: { drain: 60, name: 'Chronosphere Device' },
    225: { drain: 60, name: 'Void Rift Temple' },

    // Production Facilities
    10:  { drain: 10, name: 'Barracks' },
    14:  { drain: 12, name: 'Siege Workshop' },
    16:  { drain: 12, name: 'Airfield' },
    153: { drain: 12, name: 'Shipyard' },

    // Tech & Economy Guilds
    17:  { drain: 8,  name: 'Marketplace' },
    18:  { drain: 10, name: 'Relic Vault' },
    19:  { drain: 10, name: 'Runeforge' },
    203: { drain: 12, name: 'Shadow Guild' },
    245: { drain: 5,  name: 'Granary' },
    247: { drain: 6,  name: 'Bakery' },
    250: { drain: 6,  name: 'Brewery' },
    251: { drain: 8,  name: 'Pitch Rig' }
};

export interface PowerGridSummary {
    production: number;
    consumption: number;
    net: number;
    status: PowerGridStatus;
    deficitRatio: number;
    batteryCharge: number;
    maxBatteryCapacity: number;
    batteryDischargeRate: number;
    overdriveRemaining: number;
    overdriveCooldown: number;
    disabledGenerators: number;
}

export class PowerManager {
    private game: Game;

    public readonly OVERDRIVE_COST_GOLD = 75;
    public readonly OVERDRIVE_DURATION_SEC = 15.0;
    public readonly OVERDRIVE_COOLDOWN_SEC = 45.0;
    public readonly OVERDRIVE_BONUS_MW = 45;

    public overdriveTimer: Float32Array = new Float32Array(4);
    public overdriveCooldown: Float32Array = new Float32Array(4);
    private disabledGeneratorCounts: Uint16Array = new Uint16Array(4);

    constructor(game: Game) {
        this.game = game;
    }

    public resetOverdrive(): void {
        this.overdriveTimer.fill(0);
        this.overdriveCooldown.fill(0);
        this.disabledGeneratorCounts.fill(0);
    }

    public isOverdriveActive(faction: number): boolean {
        return (this.overdriveTimer[faction] || 0) > 0;
    }

    /**
     * Lockstep-safe Emergency Power Overdrive surge: spends 75 Gold to inject
     * +45 MW emergency capacity, +15% production speed, and +25% superweapon charge rate for 15s.
     */
    public activateOverdrive(faction: number): boolean {
        if (faction < 0 || faction >= 4) return false;
        if (this.overdriveTimer[faction] > 0 || this.overdriveCooldown[faction] > 0) return false;
        if (!this.game.spendFor(faction, { gold: this.OVERDRIVE_COST_GOLD })) return false;

        this.overdriveTimer[faction] = this.OVERDRIVE_DURATION_SEC;
        this.overdriveCooldown[faction] = this.OVERDRIVE_COOLDOWN_SEC;

        const basePos = faction === 0
            ? this.game.mapManager?.playerBase ?? { x: 240, y: 240 }
            : this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };

        this.game.renderManager?.spawnDamageText?.(
            basePos.x,
            basePos.y - 40,
            `⚡ GRID OVERDRIVE ACTIVE (+${this.OVERDRIVE_BONUS_MW} MW, 15s)!`,
            false,
            0x38bdf8,
        );
        this.game.audio?.playSpatial?.('heal', basePos.x, basePos.y, 0, 0);

        if (faction === (this.game.localPlayerIndex ?? 0) && (this.game as any).alerts?.push) {
            (this.game as any).alerts.push({
                category: 'economy',
                priority: 'high',
                title: 'Power Grid Overdrive Active',
                detail: `+${this.OVERDRIVE_BONUS_MW} MW surge & +25% Superweapon charge speed for 15s`,
                x: basePos.x,
                y: basePos.y,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(basePos.x, basePos.y, 0x38bdf8, 2.0);
        }
        return true;
    }

    public update(dt: number) {
        const prod = [0, 0, 0, 0];
        const cons = [0, 0, 0, 0];
        const batteryCapacity = [0, 0, 0, 0];
        const batteryMaxDischarge = [0, 0, 0, 0];
        this.disabledGeneratorCounts.fill(0);

        for (let f = 0; f < 4; f++) {
            if (this.overdriveTimer[f] > 0) {
                this.overdriveTimer[f] = Math.max(0, this.overdriveTimer[f] - dt);
                prod[f] += this.OVERDRIVE_BONUS_MW;
            }
            if (this.overdriveCooldown[f] > 0) {
                this.overdriveCooldown[f] = Math.max(0, this.overdriveCooldown[f] - dt);
            }
        }

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        // 1. Calculate generation and consumption across all active structures
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) continue;

            const fac = Faction[i];
            if (fac < 0 || fac >= 4) continue;
            const uType = UnitType[i];

            // Decrement generator disable timer (EMP or Sabotage)
            if (GeneratorState.disabledTimer[i] > 0) {
                GeneratorState.disabledTimer[i] = Math.max(0, GeneratorState.disabledTimer[i] - dt);
                // Electrical sparking during disable
                GeneratorState.sparkTimer[i] -= dt;
                if (GeneratorState.sparkTimer[i] <= 0) {
                    GeneratorState.sparkTimer[i] = 0.4 + simulationRandom() * 0.4;
                    this.game.renderManager?.spawnDamageText?.(Transform.x[i], Transform.y[i] - 25, '⚡ EMP SHORT', false, 0x38bdf8);
                }
            }

            const isOperational = GeneratorState.disabledTimer[i] <= 0;
            if (!isOperational && (uType === 260 || uType === 261 || uType === 262 || uType === 263)) {
                this.disabledGeneratorCounts[fac]++;
            }

            // Power Producers:
            // Town Halls (Baseline emergency power)
            if (uType === 11 || uType === 170 || uType === 171) {
                prod[fac] += 15;
            }
            // Tier 1 Generator
            else if (uType === 260 && isOperational) {
                prod[fac] += 35;
            }
            // Tier 2 Advanced Plant
            else if (uType === 261 && isOperational) {
                prod[fac] += 85;
            }
            // Tier 3 Fusion Core
            else if (uType === 262 && isOperational) {
                prod[fac] += 220;
            }
            // Emergency Battery Bank
            else if (uType === 263 && isOperational) {
                batteryCapacity[fac] += 300; // 300 MW·s storage capacity per bank
                batteryMaxDischarge[fac] += 60; // Max +60 MW discharge buffer per bank
            }

            // Power Consumers:
            const consumer = POWER_CONSUMERS[uType];
            if (consumer) {
                cons[fac] += consumer.drain;
            }
        }

        // 2. Battery buffer charge/discharge & grid status resolution
        for (let f = 0; f < 4; f++) {
            PowerGridState.production[f] = prod[f];
            PowerGridState.consumption[f] = cons[f];
            PowerGridState.maxBatteryCapacity[f] = batteryCapacity[f];

            let net = prod[f] - cons[f];
            let discharged = 0;

            if (net > 0) {
                // Surplus: Charge battery banks at up to +30 MW/s
                if (batteryCapacity[f] > 0 && PowerGridState.batteryCharge[f] < batteryCapacity[f]) {
                    const chargeRate = Math.min(net, 30);
                    PowerGridState.batteryCharge[f] = Math.min(
                        batteryCapacity[f],
                        PowerGridState.batteryCharge[f] + chargeRate * dt
                    );
                }
                PowerGridState.batteryDischargeRate[f] = 0;
            } else if (net < 0) {
                // Deficit: Discharge battery banks to buffer the grid
                const needed = -net;
                if (PowerGridState.batteryCharge[f] > 0) {
                    discharged = Math.min(needed, batteryMaxDischarge[f]);
                    const energyDrawn = discharged * dt;

                    if (PowerGridState.batteryCharge[f] >= energyDrawn) {
                        PowerGridState.batteryCharge[f] -= energyDrawn;
                    } else {
                        discharged = PowerGridState.batteryCharge[f] / dt;
                        PowerGridState.batteryCharge[f] = 0;
                    }
                    net += discharged;
                }
                PowerGridState.batteryDischargeRate[f] = discharged;
            }

            // Decrement alert cooldown
            if (PowerGridState.blackoutAlertTimer[f] > 0) {
                PowerGridState.blackoutAlertTimer[f] -= dt;
            }

            // Calculate deficit ratio and grid status
            const demand = Math.max(1, cons[f]);
            const prevStatus = PowerGridState.status[f];
            if (net >= 0) {
                PowerGridState.status[f] = 'Normal';
                PowerGridState.deficitRatio[f] = 0;
            } else {
                const deficit = -net;
                const ratio = Math.min(1.0, deficit / demand);
                PowerGridState.deficitRatio[f] = ratio;

                if (ratio < 0.25) {
                    PowerGridState.status[f] = 'Brownout';
                    if (f === (this.game.localPlayerIndex ?? 0) && prevStatus === 'Normal' && PowerGridState.blackoutAlertTimer[f] <= 0) {
                        PowerGridState.blackoutAlertTimer[f] = 16.0;
                        const basePos = f === 0
                            ? this.game.mapManager?.playerBase ?? { x: 240, y: 240 }
                            : this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };
                        (this.game as any).alerts?.push?.({
                            category: 'economy',
                            priority: 'high',
                            title: 'Power Grid Brownout',
                            detail: `Deficit ${Math.round(deficit)} MW — Production -35% & Radar sputtering`,
                            x: basePos.x,
                            y: basePos.y,
                            gameTimeSec: this.game.gameTime || 0,
                        });
                    }
                } else {
                    PowerGridState.status[f] = 'Blackout';

                    // Trigger Voice, Siren & Battlefield Alert for local player entering Blackout
                    if (f === (this.game.localPlayerIndex ?? 0) && prevStatus !== 'Blackout' && PowerGridState.blackoutAlertTimer[f] <= 0) {
                        PowerGridState.blackoutAlertTimer[f] = 16.0; // 16s repeat cooldown
                        const camX = this.game.camera?.x ?? 0;
                        const camY = this.game.camera?.y ?? 0;
                        const camScale = this.game.camera?.scale || 1;
                        const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
                        const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
                        const basePos = f === 0
                            ? this.game.mapManager?.playerBase ?? { x: 240, y: 240 }
                            : this.game.mapManager?.enemyBase ?? { x: 1800, y: 1200 };

                        this.game.audio?.playSpatial?.('siren_red_alert', camX, camY, camX, camY);
                        this.game.renderManager?.spawnDamageText?.(
                            (-camX + winW / 2) / camScale,
                            (-camY + winH / 2) / camScale - 110,
                            '🚨 LOW POWER! BASE DEFENSES & RADAR SHUT DOWN!',
                            false,
                            0xef4444
                        );
                        (this.game as any).alerts?.push?.({
                            category: 'economy',
                            priority: 'critical',
                            title: 'Power Grid Blackout!',
                            detail: `Deficit ${Math.round(deficit)} MW — Defenses, Radar & Superweapon offline`,
                            x: basePos.x,
                            y: basePos.y,
                            gameTimeSec: this.game.gameTime || 0,
                        });
                        this.game.renderManager?.addMinimapPing?.(basePos.x, basePos.y, 0xef4444, 2.8);
                    }
                }
            }
        }
    }

    // ==========================================
    // 🔍 GRID QUERIES & PENALTIES
    // ==========================================
    public getProductionSpeedMultiplier(faction: number): number {
        const status = PowerGridState.status[faction];
        if (status === 'Blackout') return 0.40; // 2.5x slower (40% speed)
        if (status === 'Brownout') return 0.65; // -35% speed
        return this.isOverdriveActive(faction) ? 1.15 : 1.0;
    }

    public getSuperweaponChargeRate(faction: number): number {
        const status = PowerGridState.status[faction];
        if (status === 'Blackout') return 0;
        if (status === 'Brownout') return 0.75;
        return this.isOverdriveActive(faction) ? 1.25 : 1.0;
    }

    public isDefenseOffline(faction: number): boolean {
        return PowerGridState.status[faction] === 'Blackout';
    }

    public isRadarOffline(faction: number): boolean {
        return PowerGridState.status[faction] === 'Blackout';
    }

    public isRadarFlickering(faction: number): boolean {
        return PowerGridState.status[faction] === 'Brownout';
    }

    public isSuperweaponFrozen(faction: number): boolean {
        return PowerGridState.status[faction] === 'Blackout';
    }

    public getGridStatus(faction: number): PowerGridStatus {
        return PowerGridState.status[faction] || 'Normal';
    }

    public getPowerSummary(faction: number): PowerGridSummary {
        const production = PowerGridState.production[faction] || 0;
        const consumption = PowerGridState.consumption[faction] || 0;
        return {
            production,
            consumption,
            net: production - consumption,
            status: this.getGridStatus(faction),
            deficitRatio: PowerGridState.deficitRatio[faction] || 0,
            batteryCharge: PowerGridState.batteryCharge[faction] || 0,
            maxBatteryCapacity: PowerGridState.maxBatteryCapacity[faction] || 0,
            batteryDischargeRate: PowerGridState.batteryDischargeRate[faction] || 0,
            overdriveRemaining: this.overdriveTimer[faction] || 0,
            overdriveCooldown: this.overdriveCooldown[faction] || 0,
            disabledGenerators: this.disabledGeneratorCounts[faction] || 0,
        };
    }

    // ==========================================
    // ⚡ SABOTAGE, EMP & EXPLOSION HANDLING
    // ==========================================
    public sabotageGenerator(generatorId: number, duration: number = 25.0): boolean {
        const uType = UnitType[generatorId];
        if (uType !== 260 && uType !== 261 && uType !== 262 && uType !== 263) return false;

        GeneratorState.disabledTimer[generatorId] = duration;
        const gx = Transform.x[generatorId];
        const gy = Transform.y[generatorId];

        this.game.renderManager?.spawnDamageText?.(gx, gy - 35, '⚡ GENERATOR OVERLOADED (25s Blackout)!', false, 0xef4444);
        this.game.audio?.playSpatial?.('siren_red_alert', gx, gy, 0, 0);
        if (Faction[generatorId] === (this.game.localPlayerIndex ?? 0)) {
            (this.game as any).alerts?.push?.({
                category: 'attack',
                priority: 'critical',
                title: 'Power Generator Sabotaged!',
                detail: `Generator disabled for ${Math.round(duration)}s — defend power infrastructure`,
                x: gx,
                y: gy,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(gx, gy, 0xef4444, 2.6);
        }
        return true;
    }

    public empDisable(generatorId: number, duration: number = 15.0): void {
        const uType = UnitType[generatorId];
        if (uType === 260 || uType === 261 || uType === 262 || uType === 263) {
            GeneratorState.disabledTimer[generatorId] = Math.max(GeneratorState.disabledTimer[generatorId], duration);
            const gx = Transform.x[generatorId];
            const gy = Transform.y[generatorId];
            this.game.renderManager?.spawnDamageText?.(gx, gy - 25, '⚡ EMP SHOCK (15s)', false, 0x38bdf8);
            if (Faction[generatorId] === (this.game.localPlayerIndex ?? 0)) {
                (this.game as any).alerts?.push?.({
                    category: 'attack',
                    priority: 'high',
                    title: 'Generator Hit by EMP!',
                    detail: `Power plant offline for ${Math.round(duration)}s`,
                    x: gx,
                    y: gy,
                    gameTimeSec: this.game.gameTime || 0,
                });
            }
        }
    }

    public onGeneratorDestroyed(generatorId: number): void {
        const uType = UnitType[generatorId];
        if (uType !== 260 && uType !== 261 && uType !== 262 && uType !== 263) return;

        const gx = Transform.x[generatorId];
        const gy = Transform.y[generatorId];

        let dmg = 200;
        let radius = 110;
        if (uType === 261) { dmg = 350; radius = 130; }
        else if (uType === 262) { dmg = 500; radius = 160; }
        else if (uType === 263) { dmg = 280; radius = 120; }

        // Volatile electrical shockwave damage to nearby units
        if (this.game.grid) {
            const qBuf = acquireQueryBuffer();
            try {
                const qCount = queryGridInto(this.game.grid, gx, gy, radius, qBuf);
                for (let qi = 0; qi < qCount; qi++) {
                    const n = qBuf[qi];
                    if (Combat.hp[n] > 0) {
                        Combat.hp[n] -= dmg;
                        this.game.renderManager?.spawnDamageText?.(Transform.x[n], Transform.y[n], `-${dmg} ⚡ ARC!`, false, 0x38bdf8);
                    }
                }
            } finally {
                releaseQueryBuffer();
            }
        }

        this.game.renderManager?.spawnDamageText?.(gx, gy - 40, '💥 GENERATOR VOLATILE DETONATION!', false, 0xf59e0b);
        this.game.audio?.playSpatial?.('spire_tesla', gx, gy, 0, 0);
        if (Faction[generatorId] === (this.game.localPlayerIndex ?? 0)) {
            (this.game as any).alerts?.push?.({
                category: 'attack',
                priority: 'critical',
                title: 'Power Plant Destroyed!',
                detail: 'Volatile core detonation — check grid balance immediately',
                x: gx,
                y: gy,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(gx, gy, 0xf59e0b, 2.6);
        }
    }
}
