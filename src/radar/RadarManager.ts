import { cosmeticRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    RadarState, ActiveRadarBlips, ActiveSatelliteScans, Masks, ComponentMask, 
    Transform, Combat, Faction, UnitType, EspionageState, ActiveEntities 
} from '../ecs/Components';

export interface RadarNetworkSummary {
    radarCount: number;
    jammerCount: number;
    isOffline: boolean;
    isFlickering: boolean;
    activeBlips: number;
    cloakedContacts: number;
    readyRadarId: number;
    bestSatelliteCooldown: number;
    activeScanRemaining: number;
}

export class RadarManager {
    public game: Game;
    private scanTimer: number = 0;
    private lastInfiltratorAlertSec: number = -999;

    constructor(game: Game) {
        this.game = game;
    }

    public isSectorCoveredByJammer(x: number, y: number, enemyFaction: number): boolean {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && Faction[i] === enemyFaction && RadarState.isJammer[i] === 1 && Combat.hp[i] > 0) {
                const dist = Math.hypot(x - Transform.x[i], y - Transform.y[i]);
                if (dist <= 250) return true; // Jammer field 250px
            }
        }
        return false;
    }

    /** Finds the lowest-id operational radar tower for `faction` with satellite sweep off cooldown. */
    public findReadySatelliteRadar(faction: number): number {
        let bestId = -1;
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            if (RadarState.radarRadius[i] <= 0 || RadarState.isJammer[i] === 1) continue;
            if (RadarState.satelliteSweepTimer[i] <= 0) {
                if (bestId === -1 || i < bestId) bestId = i;
            }
        }
        return bestId;
    }

    /** Lockstep-safe Satellite Sweep dispatched from the faction's first ready Radar Tower. */
    public triggerFactionSatelliteScan(faction: number, targetX: number, targetY: number): boolean {
        if (this.game.powerManager?.isRadarOffline?.(faction)) return false;
        const radarId = this.findReadySatelliteRadar(faction);
        if (radarId === -1) return false;
        const ok = this.triggerSatelliteScan(radarId, targetX, targetY);
        if (ok && faction === (this.game.localPlayerIndex ?? 0)) {
            (this.game as any).alerts?.push?.({
                category: 'objective',
                priority: 'high',
                title: 'Omni-Satellite Sweep Active',
                detail: '500px orbital reconnaissance active for 12s',
                x: targetX,
                y: targetY,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(targetX, targetY, 0x38bdf8, 2.4);
        }
        return ok;
    }

    public triggerSatelliteScan(sourceUnitId: number, targetX: number, targetY: number): boolean {
        if (RadarState.satelliteSweepTimer[sourceUnitId] > 0) return false;
        RadarState.satelliteSweepTimer[sourceUnitId] = 45.0; // 45s cooldown

        ActiveSatelliteScans.scans.push({
            x: targetX,
            y: targetY,
            radius: 500,
            duration: 12.0
        });

        this.game.renderManager?.spawnDamageText?.(targetX, targetY - 40, '🛰️ OMNI-SATELLITE SWEEP ACTIVE!', false, 0x38bdf8);
        this.game.audio?.playSpatial?.('alert', targetX, targetY, 0, 0);
        return true;
    }

    public getRadarSummary(faction: number): RadarNetworkSummary {
        let radarCount = 0;
        let jammerCount = 0;
        let readyRadarId = -1;
        let bestSatelliteCooldown = Infinity;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            if (RadarState.isJammer[i] === 1) {
                jammerCount++;
            } else if (RadarState.radarRadius[i] > 0) {
                radarCount++;
                const cd = Math.max(0, RadarState.satelliteSweepTimer[i] || 0);
                if (cd < bestSatelliteCooldown) bestSatelliteCooldown = cd;
                if (cd <= 0 && (readyRadarId === -1 || i < readyRadarId)) {
                    readyRadarId = i;
                }
            }
        }

        let cloakedContacts = 0;
        for (let k = 0; k < count; k++) {
            const e = dense[k];
            if ((Masks[e] & ComponentMask.Transform) === 0 || Faction[e] === faction || Combat.hp[e] <= 0) continue;
            if (EspionageState.isDisguised[e] === 1) {
                if (ActiveRadarBlips.blips.some((b) => Math.hypot(b.x - Transform.x[e], b.y - Transform.y[e]) < 45)) {
                    cloakedContacts++;
                }
            }
        }

        let activeScanRemaining = 0;
        for (const scan of ActiveSatelliteScans.scans) {
            if (scan.duration > activeScanRemaining) activeScanRemaining = scan.duration;
        }

        return {
            radarCount,
            jammerCount,
            isOffline: this.game.powerManager?.isRadarOffline?.(faction) ?? false,
            isFlickering: this.game.powerManager?.isRadarFlickering?.(faction) ?? false,
            activeBlips: ActiveRadarBlips.blips.length,
            cloakedContacts,
            readyRadarId,
            bestSatelliteCooldown: Number.isFinite(bestSatelliteCooldown) ? bestSatelliteCooldown : 0,
            activeScanRemaining,
        };
    }

    public isPointInSatelliteScan(x: number, y: number): boolean {
        for (const scan of ActiveSatelliteScans.scans) {
            const dist = Math.hypot(x - scan.x, y - scan.y);
            if (dist <= scan.radius) return true;
        }
        return false;
    }

    public update(dt: number) {
        // 1. Update Satellite Scans
        for (let i = ActiveSatelliteScans.scans.length - 1; i >= 0; i--) {
            const scan = ActiveSatelliteScans.scans[i];
            scan.duration -= dt;
            if (scan.duration <= 0) {
                ActiveSatelliteScans.scans.splice(i, 1);
            }
        }

        // 2. Update Radar Blip Lifetimes
        for (let i = ActiveRadarBlips.blips.length - 1; i >= 0; i--) {
            const blip = ActiveRadarBlips.blips[i];
            blip.life -= dt;
            if (blip.life <= 0) {
                ActiveRadarBlips.blips.splice(i, 1);
            }
        }

        // 3. Update Sweep Beam Angles and Satellite Timers
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || Combat.hp[i] <= 0) continue;

            if (RadarState.radarRadius[i] > 0) {
                if (!this.game.powerManager?.isRadarOffline?.(Faction[i])) {
                    RadarState.sweepAngle[i] = (RadarState.sweepAngle[i] + 1.57 * dt) % (Math.PI * 2);
                }
            }
            if (RadarState.satelliteSweepTimer[i] > 0) {
                RadarState.satelliteSweepTimer[i] = Math.max(0, RadarState.satelliteSweepTimer[i] - dt);
            }
        }

        // 4. Throttled Radar Detection Scan (3.3 Hz / every 0.3s)
        this.scanTimer += dt;
        if (this.scanTimer >= 0.3) {
            this.scanTimer = 0;
            this.performRadarScan();
        }
    }

    private performRadarScan() {
        const localIdx = this.game.localPlayerIndex ?? 0;
        if (this.game.powerManager?.isRadarOffline?.(localIdx)) return;
        const isFlicker = this.game.powerManager?.isRadarFlickering?.(localIdx) ?? false;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        // For local player radar sources
        for (let k = 0; k < count; k++) {
            const rId = dense[k];
            if ((Masks[rId] & ComponentMask.Transform) === 0 || Faction[rId] !== localIdx || Combat.hp[rId] <= 0) continue;

            if (isFlicker && cosmeticRandom() < 0.45) continue; // Radar sonar blips sputter during brownout (local presentation: must not consume the lockstep PRNG stream)

            const radius = RadarState.radarRadius[rId];
            if (radius <= 0) continue;

            const rx = Transform.x[rId];
            const ry = Transform.y[rId];

            // Scan for enemy units within radar radius
            for (let j = 0; j < count; j++) {
                const eId = dense[j];
                if ((Masks[eId] & ComponentMask.Transform) === 0 || Faction[eId] === localIdx || Combat.hp[eId] <= 0) continue;

                const ex = Transform.x[eId];
                const ey = Transform.y[eId];
                const dist = Math.hypot(ex - rx, ey - ry);

                if (dist <= radius) {
                    // Check if jammed
                    if (this.isSectorCoveredByJammer(ex, ey, Faction[eId])) {
                        continue;
                    }

                    // Check if already active blip exists nearby
                    const exists = ActiveRadarBlips.blips.some(b => Math.hypot(b.x - ex, b.y - ey) < 30);
                    if (!exists) {
                        ActiveRadarBlips.blips.push({
                            x: ex,
                            y: ey,
                            faction: Faction[eId],
                            unitType: UnitType[eId],
                            life: 2.5,
                            maxLife: 2.5
                        });

                        // Cloaked infiltrator warning + clickable battlefield alert
                        if (EspionageState.isDisguised[eId] === 1) {
                            this.game.renderManager?.spawnDamageText?.(ex, ey - 30, '🚨 RADAR: CLOAKED INFILTRATOR!', false, 0xef4444);
                            const nowSec = this.game.gameTime || 0;
                            if (nowSec - this.lastInfiltratorAlertSec >= 8) {
                                this.lastInfiltratorAlertSec = nowSec;
                                (this.game as any).alerts?.push?.({
                                    category: 'attack',
                                    priority: 'critical',
                                    title: 'Radar: Cloaked Infiltrator!',
                                    detail: 'Disguised enemy operative detected inside sensor perimeter',
                                    x: ex,
                                    y: ey,
                                    gameTimeSec: nowSec,
                                });
                                this.game.renderManager?.addMinimapPing?.(ex, ey, 0xef4444, 2.4);
                            }
                        }
                    }
                }
            }
        }
    }
}
