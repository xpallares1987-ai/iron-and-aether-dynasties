import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ActiveEntities, Masks, ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, UnitLayer, TunnelBorerState, TransitTubeGarrison,
    EarthShakerState, ActiveSeismicFissures, StealthState, HitFlashTimer,
    StatusEffects
} from '../ecs/Components';

export interface SubterraneanSummary {
    borerCount: number;
    burrowedBorerCount: number;
    primaryBorerId: number;
    primaryBorerPos: { x: number; y: number } | null;
    earthShakerCount: number;
    readyFissureCount: number;
    primaryShakerId: number;
    primaryShakerPos: { x: number; y: number } | null;
    transitTubeCount: number;
    garrisonedTroopsCount: number;
    loadedTubeId: number;
    loadedTubePos: { x: number; y: number } | null;
}

export class SubterraneanManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnTunnelBorer(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 16; Render.color[id] = faction === 0 ? 0xd97706 : 0xb91c1c;
        Faction[id] = faction; UnitType[id] = 143; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1100; Combat.maxHp[id] = 1100; Combat.damage[id] = 40; Combat.attackRange[id] = 45; Combat.attackCooldown[id] = 0;
        TunnelBorerState.isBurrowed[id] = 0;
        TunnelBorerState.grinderTimer[id] = 0;
        TunnelBorerState.tubeCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '⚙️ DWARVEN TUNNEL-BORER COMMISSIONED', false, 0xf59e0b);
        return id;
    }

    public spawnEarthShaker(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 18; Render.color[id] = 0x78350f;
        Faction[id] = faction; UnitType[id] = 144; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 1350; Combat.maxHp[id] = 1350; Combat.damage[id] = 50; Combat.attackRange[id] = 55; Combat.attackCooldown[id] = 0;
        EarthShakerState.fissureCooldown[id] = 0;
        this.game.renderManager.spawnDamageText(x, y - 25, '🌋 EARTH SHAKER ELEMENTAL AWAKENED', false, 0xd97706);
        return id;
    }

    public spawnTransitTube(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 20; Render.color[id] = faction === 0 ? 0x0284c7 : 0x991b1b;
        Faction[id] = faction; UnitType[id] = 145; UnitLayer[id] = 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 800; Combat.maxHp[id] = 800; Combat.damage[id] = 0; Combat.attackRange[id] = 0; Combat.attackCooldown[id] = 0;
        TransitTubeGarrison[id] = [];
        this.game.renderManager.spawnDamageText(x, y - 30, '🚇 TRANSIT TUBE EXCAVATED', false, 0x38bdf8);
        return id;
    }

    public toggleBorerBurrow(borerId: number): void {
        if (UnitType[borerId] !== 143 || Combat.hp[borerId] <= 0) return;
        const wasBurrowed = TunnelBorerState.isBurrowed[borerId] === 1;
        TunnelBorerState.isBurrowed[borerId] = wasBurrowed ? 0 : 1;
        StealthState.isStealthed[borerId] = wasBurrowed ? 0 : 1;
        const bx = Transform.x[borerId]; const by = Transform.y[borerId];

        // Dirt excavation burst
        for (let p = 0; p < 15; p++) {
            this.game.effectManager.spawnParticle(bx, by, 0x78350f, 3, 0.4, (simulationRandom() - 0.5) * 60, (simulationRandom() - 0.5) * 60);
        }
        this.game.audio.playSpatial('build', bx, by, 0, 0);
        const msg = wasBurrowed ? '⬆️ Borer Surfaced' : '⬇️ Borer Subterranean Burrowed';
        this.game.renderManager.spawnDamageText(bx, by - 20, msg, false, 0xf59e0b);
    }

    public excavateTransitTube(borerId: number): number {
        if (UnitType[borerId] !== 143 || Combat.hp[borerId] <= 0) return -1;
        const fac = Faction[borerId];
        if (!this.game.spendFor(fac, { gold: 100, stone: 50 })) {
            if (fac === this.game.localPlayerIndex) this.game.renderManager.spawnDamageText(Transform.x[borerId], Transform.y[borerId] - 25, '❌ Need 100g, 50s for Tube', true, 0xef4444);
            return -1;
        }
        const bx = Transform.x[borerId]; const by = Transform.y[borerId];
        const tubeId = this.spawnTransitTube(fac, bx, by);
        this.game.effectManager.addShockwave(bx, by, 60, 0xd97706, 0.5, 4, 0.2);
        return tubeId;
    }

    public triggerSeismicFissure(shakerId: number): void {
        if (UnitType[shakerId] !== 144 || Combat.hp[shakerId] <= 0) return;
        if (EarthShakerState.fissureCooldown[shakerId] > 0) return;
        EarthShakerState.fissureCooldown[shakerId] = 30.0;
        const sx = Transform.x[shakerId]; const sy = Transform.y[shakerId]; const fac = Faction[shakerId];

        // Seismic shockwave affecting structures & units in 250px
        const targets = this.game.grid.query(sx, sy, 250);
        for (const t of targets) {
            if (Faction[t] !== fac && (Masks[t] & ComponentMask.Combat) !== 0 && Combat.hp[t] > 0) {
                const uType = UnitType[t];
                const isStructure = uType === 4 || uType === 5 || uType === 7 || uType === 9 || uType === 10 || uType === 11 || uType === 22 || uType === 23 || uType === 29 || uType === 30 || uType === 31 || uType === 32 || uType === 39 || uType === 45 || uType === 129 || uType === 130 || uType === 141 || uType === 145;
                if (isStructure) {
                    Combat.hp[t] -= 350; // Massive siege destruction
                    HitFlashTimer[t] = 0.4;
                    this.game.renderManager.spawnDamageText(Transform.x[t], Transform.y[t] - 20, '💥 SEISMIC COLLAPSE (-350)', true, 0xd97706);
                } else {
                    Combat.hp[t] -= 120;
                    StatusEffects.stunTimer[t] = 1.5;
                    StatusEffects.slowTimer[t] = 4.0;
                    HitFlashTimer[t] = 0.3;
                    this.game.renderManager.spawnDamageText(Transform.x[t], Transform.y[t] - 15, '🌋 EARTHQUAKE SHOCK (-120)', false, 0xd97706);
                }
            }
        }

        ActiveSeismicFissures.push({
            x: sx,
            y: sy,
            life: 6.0,
            maxLife: 6.0,
            radius: 250,
            angle: simulationRandom() * Math.PI
        });

        this.game.cameraShake = 22;
        this.game.effectManager.addShockwave(sx, sy, 250, 0xd97706, 0.7, 8, 0.4);
        this.game.audio.playSpatial('hit', sx, sy, 0, 0);
        this.game.renderManager.spawnDamageText(sx, sy - 40, '🌋 SEISMIC FISSURE EARTHQUAKE!', true, 0xf59e0b);
    }

    public isBorerBurrowed(id: number): boolean {
        return TunnelBorerState.isBurrowed[id] === 1;
    }

    public getBorerTubeCooldown(id: number): number {
        return TunnelBorerState.tubeCooldown[id] || 0;
    }

    public getEarthShakerFissureCooldown(id: number): number {
        return EarthShakerState.fissureCooldown[id] || 0;
    }

    public getTransitTubeGarrisonCount(id: number): number {
        return TransitTubeGarrison[id]?.length || 0;
    }

    public garrisonIntoTube(tubeId: number, unitId: number): void {
        if (UnitType[tubeId] !== 145 || Combat.hp[tubeId] <= 0) return;
        if (!TransitTubeGarrison[tubeId]) TransitTubeGarrison[tubeId] = [];
        if (TransitTubeGarrison[tubeId].length >= 12) {
            this.game.renderManager.spawnDamageText(Transform.x[tubeId], Transform.y[tubeId] - 20, 'Transit Tube Full (12/12)', false, 0xef4444);
            return;
        }
        TransitTubeGarrison[tubeId].push(unitId);
        Render.radius[unitId] = 0;
        Masks[unitId] &= ~ComponentMask.Combat;
        Selected[unitId] = 0;
        this.game.audio.playSpatial('build', Transform.x[tubeId], Transform.y[tubeId], 0, 0);
        this.game.renderManager.spawnDamageText(Transform.x[tubeId], Transform.y[tubeId] - 20, `🚇 Unit Entered (${TransitTubeGarrison[tubeId].length}/12)`, false, 0x38bdf8);
    }

    public emergeFromTube(sourceTubeId: number, targetTubeId?: number): void {
        if (UnitType[sourceTubeId] !== 145) return;
        const destTube = (targetTubeId !== undefined && Masks[targetTubeId] !== 0 && Combat.hp[targetTubeId] > 0) ? targetTubeId : sourceTubeId;
        const passengers = TransitTubeGarrison[sourceTubeId];
        if (!passengers || passengers.length === 0) return;

        const dx = Transform.x[destTube]; const dy = Transform.y[destTube];
        for (let i = 0; i < passengers.length; i++) {
            const uid = passengers[i];
            if (Masks[uid] !== 0) {
                const angle = (i / passengers.length) * Math.PI * 2;
                Transform.x[uid] = dx + Math.cos(angle) * 35;
                Transform.y[uid] = dy + Math.sin(angle) * 35;
                Transform.prevX[uid] = Transform.x[uid];
                Transform.prevY[uid] = Transform.y[uid];
                Render.radius[uid] = 12;
                Masks[uid] |= ComponentMask.Combat;
            }
        }
        TransitTubeGarrison[sourceTubeId] = [];
        this.game.effectManager.addShockwave(dx, dy, 70, 0x38bdf8, 0.4, 4, 0.2);
        this.game.audio.playSpatial('build', dx, dy, 0, 0);
        this.game.renderManager.spawnDamageText(dx, dy - 25, '🚇 Strike Squad Emerged!', false, 0x10b981);
    }

    /** Collects live subterranean force telemetry for a faction. */
    public getSubterraneanSummary(faction: number): SubterraneanSummary {
        let borerCount = 0;
        let burrowedBorerCount = 0;
        let primaryBorerId = -1;
        let primaryBorerPos: { x: number; y: number } | null = null;
        let earthShakerCount = 0;
        let readyFissureCount = 0;
        let primaryShakerId = -1;
        let primaryShakerPos: { x: number; y: number } | null = null;
        let transitTubeCount = 0;
        let garrisonedTroopsCount = 0;
        let loadedTubeId = -1;
        let loadedTubePos: { x: number; y: number } | null = null;

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            const uType = UnitType[i];
            if (uType === 143) {
                borerCount++;
                if (TunnelBorerState.isBurrowed[i] === 1) burrowedBorerCount++;
                if (primaryBorerId === -1) {
                    primaryBorerId = i;
                    primaryBorerPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 144) {
                earthShakerCount++;
                if ((EarthShakerState.fissureCooldown[i] || 0) <= 0) readyFissureCount++;
                if (primaryShakerId === -1) {
                    primaryShakerId = i;
                    primaryShakerPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 145) {
                transitTubeCount++;
                const load = TransitTubeGarrison[i]?.length || 0;
                garrisonedTroopsCount += load;
                if (load > 0 && loadedTubeId === -1) {
                    loadedTubeId = i;
                    loadedTubePos = { x: Transform.x[i], y: Transform.y[i] };
                }
            }
        }

        return {
            borerCount,
            burrowedBorerCount,
            primaryBorerId,
            primaryBorerPos,
            earthShakerCount,
            readyFissureCount,
            primaryShakerId,
            primaryShakerPos,
            transitTubeCount,
            garrisonedTroopsCount,
            loadedTubeId,
            loadedTubePos,
        };
    }

    /** Switches all living Tunnel Borers of `faction` to burrowed or surfaced stance. */
    public setAllBorersBurrowed(faction: number, burrowed: boolean): number {
        let changed = 0;
        const targetFlag = burrowed ? 1 : 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || UnitType[i] !== 143 || Combat.hp[i] <= 0) continue;
            if (TunnelBorerState.isBurrowed[i] !== targetFlag) {
                this.toggleBorerBurrow(i);
                changed++;
            }
        }
        return changed;
    }

    /** Triggers Seismic Fissure on every ready Earth Shaker of `faction`. */
    public triggerReadyFissures(faction: number): number {
        let triggered = 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || UnitType[i] !== 144 || Combat.hp[i] <= 0) continue;
            if ((EarthShakerState.fissureCooldown[i] || 0) <= 0) {
                this.triggerSeismicFissure(i);
                triggered++;
            }
        }
        return triggered;
    }

    /** Emerges all garrisoned strike squads across a faction's Transit Tube network. */
    public emergeAllTubes(faction: number): number {
        let emergedTubes = 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        const loadedIds: number[] = [];
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || UnitType[i] !== 145 || Combat.hp[i] <= 0) continue;
            if ((TransitTubeGarrison[i]?.length || 0) > 0) {
                loadedIds.push(i);
            }
        }
        for (const tid of loadedIds) {
            this.emergeFromTube(tid);
            emergedTubes++;
        }
        return emergedTubes;
    }
}
