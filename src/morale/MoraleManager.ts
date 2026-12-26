import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import {
    MoraleState, OfficerCooldowns, Masks, ComponentMask, Transform, Velocity,
    Combat, Faction, FormationOffsetX, FormationOffsetY, ActiveEntities,
    Squad, SquadTargetX, SquadTargetY, UnitType,
} from '../ecs/Components';
import { isStaticStructure } from '../ecs/structureTypes';
import {
    FORMATION_DEFS,
    computeFormationOffsets,
    getFormationInfo,
    type FormationInfo,
    type FormationType,
} from './Formations';

export { FORMATION_DEFS, type FormationInfo, type FormationType };

export class MoraleManager {
    public game: Game;

    constructor(game: Game) {
        this.game = game;
        this.initMoraleState();
    }

    public initMoraleState() {
        MoraleState.morale.fill(100);
        MoraleState.maxMorale.fill(100);
        MoraleState.isRouting.fill(0);
        MoraleState.isShattered.fill(0);
        MoraleState.routTimer.fill(0);
        MoraleState.facingAngle.fill(0);
        MoraleState.formationType.fill(0);
        MoraleState.unbreakableTimer.fill(0);

        for (let f = 0; f < 4; f++) {
            OfficerCooldowns.rallyHornCd[f] = 0;
            OfficerCooldowns.fearRoarCd[f] = 0;
            OfficerCooldowns.holdLineCd[f] = 0;
        }
    }

    public setSquadFormation(entityIds: number[], formation: FormationType) {
        if (entityIds.length === 0) return;

        // Filter to living mobile units so buildings never receive formation offsets
        const mobileIds: number[] = [];
        for (let i = 0; i < entityIds.length; i++) {
            const id = entityIds[i];
            const u = UnitType[id];
            if (Combat.hp[id] <= 0 || isStaticStructure(u) || u === 4 || u === 5 || u === 7 || u === 9 || u === 10 || u === 11) {
                continue;
            }
            mobileIds.push(id);
        }
        if (mobileIds.length === 0) return;

        // Compute centroid and facing heading (prefer active squad target direction)
        let cx = 0;
        let cy = 0;
        let cosSum = 0;
        let sinSum = 0;
        let existingSquad = -1;
        for (let i = 0; i < mobileIds.length; i++) {
            const id = mobileIds[i];
            cx += Transform.x[id];
            cy += Transform.y[id];
            const ang = MoraleState.facingAngle[id] || 0;
            cosSum += Math.cos(ang);
            sinSum += Math.sin(ang);
            if (existingSquad === -1 && Squad[id] >= 0 && Squad[id] < 10) {
                existingSquad = Squad[id];
            }
        }
        cx /= mobileIds.length;
        cy /= mobileIds.length;

        let facing = (cosSum * cosSum + sinSum * sinSum > 0.001) ? Math.atan2(sinSum, cosSum) : 0;
        if (existingSquad !== -1) {
            const dx = SquadTargetX[existingSquad] - cx;
            const dy = SquadTargetY[existingSquad] - cy;
            if (dx * dx + dy * dy > 400) {
                facing = Math.atan2(dy, dx);
            }
        }

        const offsets = computeFormationOffsets(mobileIds, formation, facing, (id) => UnitType[id]);
        for (let i = 0; i < offsets.length; i++) {
            const { entityId, offsetX, offsetY } = offsets[i];
            MoraleState.formationType[entityId] = formation;
            MoraleState.facingAngle[entityId] = facing;
            FormationOffsetX[entityId] = offsetX;
            FormationOffsetY[entityId] = offsetY;
        }

        // If units are currently idle without an active move/squad target, assign
        // a stationary squad at their centroid so they immediately maneuver into shape.
        if (existingSquad === -1 && this.game.inputManager?.orderCommandHandler) {
            const handler = this.game.inputManager.orderCommandHandler;
            const squadId = handler.nextSquadId;
            handler.nextSquadId = (handler.nextSquadId + 1) % 10;
            SquadTargetX[squadId] = cx;
            SquadTargetY[squadId] = cy;
            const fac = Faction[mobileIds[0]];
            for (let i = 0; i < mobileIds.length; i++) {
                const id = mobileIds[i];
                Squad[id] = squadId;
                this.game.waypoints?.setActiveOrder(id, 'move', cx, cy);
            }
            if (fac === 0 && this.game.pathfindingManager) {
                const col = Math.floor(cx / 20);
                const row = Math.floor(cy / 20);
                if (col >= 0 && col < this.game.cols && row >= 0 && row < this.game.rows) {
                    this.game.pathfindingManager.generateFlowFieldWorker(
                        this.game.pathfindingManager.playerSquadFlowFields[squadId],
                        [{ col, row }]
                    );
                }
            }
        }

        const info = getFormationInfo(formation);
        this.game.renderManager.spawnDamageText(
            cx, cy - 28,
            info.name.toUpperCase(), false, 0x38bdf8
        );
        const squadFaction = Faction[mobileIds[0]];
        if (this.game.replayManager?.isRecording) {
            this.game.replayManager.recordCombatEvent({
                timestampMs: this.game.gameTime * 1000,
                turn: Math.floor(this.game.simTick / 3),
                kind: 'formation',
                faction: squadFaction,
                x: cx,
                y: cy,
                formation,
                summary: `${squadFaction === 0 ? 'Player 1' : 'AI/P2'} formed ${info.name} (${mobileIds.length} units)`,
                detail: info.buffSummary,
            });
        }
        if (squadFaction === this.game.localPlayerIndex) {
            this.game.audio.playUIClick();
        }
    }

    public applyCombatHitMoraleShock(attackerId: number, targetId: number, damage: number) {
        if (MoraleState.unbreakableTimer[targetId] > 0) return;
        if (MoraleState.isShattered[targetId] === 1) return;

        // Facing direction relative to attacker
        const tx = Transform.x[targetId];
        const ty = Transform.y[targetId];
        const ax = Transform.x[attackerId];
        const ay = Transform.y[attackerId];

        const attackAngle = Math.atan2(ay - ty, ax - tx);
        const facing = MoraleState.facingAngle[targetId] || 0;
        let diff = Math.abs(attackAngle - facing);
        while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);

        const form = MoraleState.formationType[targetId];
        let moraleLoss = damage * 0.15; // Base morale loss from hit

        // Square formation has 100% immunity to flank/rear penalties
        if (form !== 5) {
            if (diff > (2 * Math.PI / 3)) { // Rear Attack (>120°)
                const rearLoss = 30;
                MoraleState.morale[targetId] = Math.max(0, MoraleState.morale[targetId] - rearLoss);
                this.game.renderManager.spawnDamageText(tx, ty - 20, '🚨 REAR ATTACK! -30 MORALE', false, 0xef4444);
            } else if (diff > (Math.PI / 3)) { // Flank Attack (>60°)
                const flankLoss = 15;
                MoraleState.morale[targetId] = Math.max(0, MoraleState.morale[targetId] - flankLoss);
                this.game.renderManager.spawnDamageText(tx, ty - 20, '⚠️ FLANKED! -15 MORALE', false, 0xf59e0b);
            }
        }

        MoraleState.morale[targetId] = Math.max(0, MoraleState.morale[targetId] - moraleLoss);
    }

    public triggerRallyHorn(faction: number): boolean {
        if (OfficerCooldowns.rallyHornCd[faction] > 0) return false;
        OfficerCooldowns.rallyHornCd[faction] = 30.0; // 30s Cooldown

        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === faction && Combat.hp[i] > 0) {
                MoraleState.morale[i] = Math.min(100, MoraleState.morale[i] + 35);
                MoraleState.isRouting[i] = 0;
                MoraleState.routTimer[i] = 0;
                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 25, '🎺 RALLIED! +35 MORALE', false, 0x22c55e);
            }
        }

        if (this.game.replayManager?.isRecording) {
            this.game.replayManager.recordCombatEvent({
                timestampMs: this.game.gameTime * 1000,
                turn: Math.floor(this.game.simTick / 3),
                kind: 'ability',
                faction,
                x: px,
                y: py,
                summary: `${faction === 0 ? 'Player 1' : 'AI/P2'} sounded Rally Horn (+35 morale)`,
            });
        }

        this.game.audio.playMoraleSound('rally_horn', px, py);
        return true;
    }

    public triggerFearRoar(faction: number): boolean {
        if (OfficerCooldowns.fearRoarCd[faction] > 0) return false;
        OfficerCooldowns.fearRoarCd[faction] = 45.0; // 45s Cooldown

        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] !== faction && Combat.hp[i] > 0) {
                if (MoraleState.unbreakableTimer[i] <= 0) {
                    MoraleState.morale[i] = Math.max(0, MoraleState.morale[i] - 30);
                    this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 25, '😱 TERROR ROAR! -30 MORALE', false, 0xa855f7);
                }
            }
        }

        if (this.game.replayManager?.isRecording) {
            this.game.replayManager.recordCombatEvent({
                timestampMs: this.game.gameTime * 1000,
                turn: Math.floor(this.game.simTick / 3),
                kind: 'ability',
                faction,
                x: px,
                y: py,
                summary: `${faction === 0 ? 'Player 1' : 'AI/P2'} unleashed Fear Roar (-30 enemy morale)`,
            });
        }

        this.game.audio.playMoraleSound('war_roar', px, py);
        return true;
    }

    public triggerHoldLine(faction: number): boolean {
        if (OfficerCooldowns.holdLineCd[faction] > 0) return false;
        OfficerCooldowns.holdLineCd[faction] = 40.0; // 40s Cooldown

        const px = this.game.mapManager.playerBase.x;
        const py = this.game.mapManager.playerBase.y;

        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === faction && Combat.hp[i] > 0) {
                MoraleState.unbreakableTimer[i] = 8.0; // 8s Unbreakable
                MoraleState.morale[i] = 100;
                MoraleState.isRouting[i] = 0;
                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 25, '🛡️ HOLD THE LINE! UNBREAKABLE (8s)', false, 0xfbbf24);
            }
        }

        if (this.game.replayManager?.isRecording) {
            this.game.replayManager.recordCombatEvent({
                timestampMs: this.game.gameTime * 1000,
                turn: Math.floor(this.game.simTick / 3),
                kind: 'ability',
                faction,
                x: px,
                y: py,
                summary: `${faction === 0 ? 'Player 1' : 'AI/P2'} ordered Hold the Line (8s Unbreakable)`,
            });
        }

        this.game.audio.playMoraleSound('shield_wall', px, py);
        return true;
    }

    public update(dt: number) {
        // 1. Tick Officer Cooldowns
        for (let f = 0; f < 4; f++) {
            if (OfficerCooldowns.rallyHornCd[f] > 0) OfficerCooldowns.rallyHornCd[f] = Math.max(0, OfficerCooldowns.rallyHornCd[f] - dt);
            if (OfficerCooldowns.fearRoarCd[f] > 0) OfficerCooldowns.fearRoarCd[f] = Math.max(0, OfficerCooldowns.fearRoarCd[f] - dt);
            if (OfficerCooldowns.holdLineCd[f] > 0) OfficerCooldowns.holdLineCd[f] = Math.max(0, OfficerCooldowns.holdLineCd[f] - dt);
        }

        // 2. Update Unit Morale Dynamics & Rout Logic (Dense Active Entities)
        const activeCount = ActiveEntities.count;
        const dense = ActiveEntities.dense;

        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) {
                continue;
            }

            // Unbreakable duration timer
            if (MoraleState.unbreakableTimer[i] > 0) {
                MoraleState.unbreakableTimer[i] -= dt;
                MoraleState.morale[i] = 100;
                continue;
            }

            // Update facing angle from velocity if moving
            if ((Masks[i] & ComponentMask.Velocity) !== 0) {
                const vx = Velocity.x[i];
                const vy = Velocity.y[i];
                if (vx * vx + vy * vy > 1) {
                    MoraleState.facingAngle[i] = Math.atan2(vy, vx);
                }
            }

            // Passive Morale Recovery when out of danger
            if (MoraleState.morale[i] < 100 && MoraleState.isRouting[i] === 0) {
                MoraleState.morale[i] = Math.min(100, MoraleState.morale[i] + 3.0 * dt);
            }

            // Undead Faction Unstable Crumble (Takes damage when morale is 0 instead of running)
            if (Faction[i] === 2 && MoraleState.morale[i] <= 0) {
                Combat.hp[i] -= 15.0 * dt;
                if (simulationRandom() < 0.1) {
                    this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], '💀 UNSTABLE CRUMBLE', false, 0x7e22ce);
                }
                continue;
            }

            // Rout Trigger (Morale <= 14)
            if (MoraleState.morale[i] <= 14 && MoraleState.isRouting[i] === 0) {
                MoraleState.isRouting[i] = 1;
                MoraleState.routTimer[i] = 8.0;
                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 30, '🏳️ BROKEN & ROUTING!', false, 0xffffff);
                if (this.game.replayManager?.isRecording) {
                    const fac = Faction[i];
                    this.game.replayManager.recordCombatEvent({
                        timestampMs: this.game.gameTime * 1000,
                        turn: Math.floor(this.game.simTick / 3),
                        kind: 'morale_rout',
                        faction: fac,
                        x: Transform.x[i],
                        y: Transform.y[i],
                        unitType: UnitType[i],
                        summary: `${fac === 0 ? 'Player 1' : 'AI/P2'} unit broke morale and routed`,
                    });
                }
            }

            // Routing Behavior: Flees toward Base
            if (MoraleState.isRouting[i] === 1) {
                MoraleState.routTimer[i] -= dt;

                const bx = Faction[i] === 0 ? this.game.mapManager.playerBase.x : this.game.mapManager.enemyBase.x;
                const by = Faction[i] === 0 ? this.game.mapManager.playerBase.y : this.game.mapManager.enemyBase.y;
                const dx = bx - Transform.x[i];
                const dy = by - Transform.y[i];
                const dist = Math.hypot(dx, dy);

                if (dist > 20 && (Masks[i] & ComponentMask.Velocity) !== 0) {
                    Velocity.x[i] = (dx / dist) * 90;
                    Velocity.y[i] = (dy / dist) * 90;
                }

                if (MoraleState.routTimer[i] <= 0) {
                    MoraleState.isRouting[i] = 0;
                    MoraleState.morale[i] = 40; // Recover to steady on rout completion
                    this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 25, '✨ REGROUPED!', false, 0x22c55e);
                }
            }
        }
    }
}
