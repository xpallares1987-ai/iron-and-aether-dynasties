import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { 
    MoraleState, OfficerCooldowns, Masks, ComponentMask, Transform, Velocity, 
    Combat, Faction, FormationOffsetX, FormationOffsetY, ActiveEntities 
} from '../ecs/Components';

export type FormationType = 0 | 1 | 2 | 3 | 4 | 5;

export interface FormationInfo {
    id: FormationType;
    name: string;
    description: string;
    icon: string;
    buffSummary: string;
}

export const FORMATION_DEFS: FormationInfo[] = [
    {
        id: 0,
        name: 'Standard Line',
        description: 'Standard balanced military line formation.',
        icon: 'menu',
        buffSummary: 'Balanced combat attributes'
    },
    {
        id: 1,
        name: 'Wedge Formation',
        description: 'Arrowhead triangle formation designed to pierce enemy lines.',
        icon: 'move',
        buffSummary: '+35% Charge Speed & +40% Charge Impact Dmg (-15% Flank Armor)'
    },
    {
        id: 2,
        name: 'Shield Wall',
        description: 'Dense interlocking shield front granting high missile deflection.',
        icon: 'shield',
        buffSummary: '+50% Missile Resistance & +30% Armor (-30% Move Speed)'
    },
    {
        id: 3,
        name: 'Phalanx (Spear Wall)',
        description: 'Bristling pike wall devastating against frontal cavalry charges.',
        icon: 'sword',
        buffSummary: '+100% Anti-Cavalry Damage & Knockback (-30% Rear Defense)'
    },
    {
        id: 4,
        name: 'Loose Skirmish Line',
        description: 'Dispersed open formation designed to dodge artillery and spells.',
        icon: 'target',
        buffSummary: '+60% AoE Spell/Catapult Reduction & +15% Speed (-40% vs Cavalry)'
    },
    {
        id: 5,
        name: 'Square Box',
        description: 'Impenetrable 360-degree defensive box protecting vulnerable cores.',
        icon: 'lock',
        buffSummary: '100% Flank/Rear Attack Immunity & +20% Armor (Immobilized)'
    }
];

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

        const count = entityIds.length;
        for (let i = 0; i < count; i++) {
            const id = entityIds[i];
            MoraleState.formationType[id] = formation;

            // Compute geometric formation offsets
            let ox = 0;
            let oy = 0;

            if (formation === 1) { // Wedge (Arrowhead Triangle)
                const row = Math.floor(Math.sqrt(i));
                const posInRow = i - row * row;
                ox = (posInRow - row / 2) * 24;
                oy = row * 22;
            } else if (formation === 2) { // Shield Wall (Dense 2-Rank Line)
                const cols = Math.ceil(count / 2);
                const col = i % cols;
                const row = Math.floor(i / cols);
                ox = (col - cols / 2) * 16;
                oy = row * 14;
            } else if (formation === 3) { // Phalanx (Wide Frontal Line)
                const cols = Math.max(4, Math.ceil(count / 2));
                const col = i % cols;
                const row = Math.floor(i / cols);
                ox = (col - cols / 2) * 20;
                oy = row * 18;
            } else if (formation === 4) { // Loose Skirmish (Dispersed Grid)
                const cols = Math.ceil(Math.sqrt(count));
                const col = i % cols;
                const row = Math.floor(i / cols);
                ox = (col - cols / 2) * 36;
                oy = row * 32;
            } else if (formation === 5) { // Square Box (Hollow 360 Perimeter)
                const perim = Math.max(1, count);
                const ang = (i / perim) * Math.PI * 2;
                ox = Math.cos(ang) * 30;
                oy = Math.sin(ang) * 30;
            } else { // Standard Line
                const cols = Math.ceil(Math.sqrt(count));
                const col = i % cols;
                const row = Math.floor(i / cols);
                ox = (col - cols / 2) * 22;
                oy = row * 22;
            }

            FormationOffsetX[id] = ox;
            FormationOffsetY[id] = oy;
        }

        const fName = FORMATION_DEFS[formation].name;
        this.game.renderManager.spawnDamageText(
            Transform.x[entityIds[0]], Transform.y[entityIds[0]] - 25, 
            `🛡️ ${fName.toUpperCase()}`, false, 0x38bdf8
        );
        this.game.audio.playUIClick();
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
