import type { ECS } from '../ecs/ECS';
import {
    ComponentMask, Transform, Velocity, Render, Combat, Faction, UnitType, StatusEffects, ProjectileOwner
} from '../ecs/Components';

export interface ProjectileSpawnOptions {
    x: number;
    y: number;
    targetX?: number;
    targetY?: number;
    vx: number;
    vy: number;
    damage: number;
    faction: number;
    isExplosive?: boolean;
    damageType?: number;
    targetDist?: number;
    gravity?: number;
    radius?: number;
    color?: number;
    ownerId?: number;
}

export class ProjectileManager {
    private ecs: ECS;
    private initCombatTypesCallback?: (id: number, type: number) => void;

    constructor(ecs: ECS, initCombatTypes?: (id: number, type: number) => void) {
        this.ecs = ecs;
        this.initCombatTypesCallback = initCombatTypes;
    }

    /** Spawns a standard or ballistic projectile entity into the ECS */
    public spawn(opts: ProjectileSpawnOptions): number {
        const id = this.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render |
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        // Entity pool exhausted: drop the shot instead of writing to index -1.
        if (id === -1) return -1;

        Transform.x[id] = opts.x;
        Transform.y[id] = opts.y;
        Transform.z[id] = 10; // Start slightly off the ground
        Transform.prevX[id] = opts.x;
        Transform.prevY[id] = opts.y;
        Velocity.x[id] = opts.vx;
        Velocity.y[id] = opts.vy;

        // Calculate parabolic vertical arc
        const gravity = opts.gravity ?? 400;
        if (opts.targetDist && opts.targetDist > 0) {
            const speed = Math.sqrt(opts.vx * opts.vx + opts.vy * opts.vy);
            if (speed > 0) {
                const timeToTarget = opts.targetDist / speed;
                // z = vz*t - 0.5*g*t^2. To land at z=0 at timeToTarget: vz = 0.5 * g * timeToTarget
                Velocity.z[id] = 0.5 * gravity * timeToTarget;
            } else {
                Velocity.z[id] = 0;
            }
        } else {
            Velocity.z[id] = 0;
        }

        Render.radius[id] = opts.radius ?? 2;
        Render.color[id] = opts.color ?? (opts.isExplosive ? 0xf59e0b : 0xffffff);
        Faction[id] = opts.faction;
        UnitType[id] = opts.isExplosive ? 14 : 3;

        if (this.initCombatTypesCallback) {
            this.initCombatTypesCallback(id, UnitType[id]);
        }

        if (opts.damageType !== undefined) {
            Combat.damageType[id] = opts.damageType;
        }

        Combat.hp[id] = 1;
        Combat.maxHp[id] = 1;
        Combat.damage[id] = opts.damage;
        Combat.attackRange[id] = 0;
        ProjectileOwner[id] = opts.ownerId ?? -1;

        return id;
    }

    /** Spawns a heavy catapult siege rock dealing AoE splash damage */
    public spawnSiegeRock(x: number, y: number, targetX: number, targetY: number, damage: number, faction: number): number {
        const dx = targetX - x;
        const dy = targetY - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const speed = 260;
        const vx = dist > 0 ? (dx / dist) * speed : 0;
        const vy = dist > 0 ? (dy / dist) * speed : 0;

        return this.spawn({
            x, y, vx, vy,
            damage, faction,
            isExplosive: true,
            damageType: 3, // Siege damage
            targetDist: dist,
            gravity: 450,
            radius: 4,
            color: 0x78716c
        });
    }

    /** Spawns a broadside naval cannonade salvo */
    public spawnNavalBroadside(x: number, y: number, targetX: number, targetY: number, damage: number, faction: number): number {
        const dx = targetX - x;
        const dy = targetY - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const speed = 350;
        const vx = dist > 0 ? (dx / dist) * speed : 0;
        const vy = dist > 0 ? (dy / dist) * speed : 0;

        return this.spawn({
            x, y, vx, vy,
            damage, faction,
            isExplosive: true,
            damageType: 1, // Heavy Piercing/Ballistic
            targetDist: dist,
            gravity: 380,
            radius: 3,
            color: 0x0f172a
        });
    }

    /** Applies impact effects when an explosive projectile detonates */
    public onImpact(projectileId: number, targetId?: number): void {
        const isExplosive = UnitType[projectileId] === 14;
        if (isExplosive && targetId !== undefined) {
            StatusEffects.burnTimer[targetId] = 3.0; // Explosive -> 3s burn DoT
        }
        // Destroy projectile entity
        this.ecs.destroyEntity(projectileId);
    }
}
