import { cosmeticRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    RadarState, ActiveRadarBlips, ActiveSatelliteScans, Masks, ComponentMask, 
    Transform, Combat, Faction, UnitType, EspionageState, ActiveEntities 
} from '../ecs/Components';

export class RadarManager {
    public game: Game;
    private scanTimer: number = 0;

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

    public triggerSatelliteScan(sourceUnitId: number, targetX: number, targetY: number): boolean {
        if (RadarState.satelliteSweepTimer[sourceUnitId] > 0) return false;
        RadarState.satelliteSweepTimer[sourceUnitId] = 45.0; // 45s cooldown

        ActiveSatelliteScans.scans.push({
            x: targetX,
            y: targetY,
            radius: 500,
            duration: 12.0
        });

        this.game.renderManager.spawnDamageText(targetX, targetY - 40, '🛰️ OMNI-SATELLITE SWEEP ACTIVE!', false, 0x38bdf8);
        this.game.audio.playSpatial('alert', targetX, targetY, 0, 0);
        return true;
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
                if (!this.game.powerManager.isRadarOffline(Faction[i])) {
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
        if (this.game.powerManager.isRadarOffline(0)) return;
        const isFlicker = this.game.powerManager.isRadarFlickering(0);

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        // For player radar sources (Faction 0)
        for (let k = 0; k < count; k++) {
            const rId = dense[k];
            if ((Masks[rId] & ComponentMask.Transform) === 0 || Faction[rId] !== 0 || Combat.hp[rId] <= 0) continue;

            if (isFlicker && cosmeticRandom() < 0.45) continue; // Radar sonar blips sputter during brownout (local presentation: must not consume the lockstep PRNG stream)

            const radius = RadarState.radarRadius[rId];
            if (radius <= 0) continue;

            const rx = Transform.x[rId];
            const ry = Transform.y[rId];

            // Scan for enemy units within radar radius
            for (let j = 0; j < count; j++) {
                const eId = dense[j];
                if ((Masks[eId] & ComponentMask.Transform) === 0 || Faction[eId] === 0 || Combat.hp[eId] <= 0) continue;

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

                        // Cloaked warning
                        if (EspionageState.isDisguised[eId] === 1) {
                            this.game.renderManager.spawnDamageText(ex, ey - 30, '🚨 RADAR: CLOAKED INFILTRATOR!', false, 0xef4444);
                        }
                    }
                }
            }
        }
    }
}
