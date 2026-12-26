import type { Game } from '../Game';
import { 
    TacticalCoverState, ActiveCraters, ActiveSmokeScreens, Masks, ComponentMask, 
    Transform, Combat, Faction, UnitType, Render, ActiveEntities 
} from '../ecs/Components';
import { acquireQueryBuffer, releaseQueryBuffer, queryGridInto } from '../ecs/EntityPool';

export interface CrewWeaponDef {
    unitType: number;
    name: string;
    cost: { gold: number, wood: number, stone: number };
    crewSize: number;
    range: number;
    damage: number;
    cooldown: number;
    color: number;
    description: string;
}

export const CREW_WEAPONS: Record<number, CrewWeaponDef> = {
    230: {
        unitType: 230,
        name: 'Heavy Mortar Team',
        cost: { gold: 180, wood: 80, stone: 0 },
        crewSize: 2,
        range: 320,
        damage: 85,
        cooldown: 2.5,
        color: 0x64748b,
        description: '2-man high-angle indirect artillery firing explosive shells (creates craters) and Tactical Smoke Screens.'
    },
    231: {
        unitType: 231,
        name: 'Gatling HMG Team',
        cost: { gold: 200, wood: 100, stone: 0 },
        crewSize: 2,
        range: 220,
        damage: 18,
        cooldown: 0.15,
        color: 0xd97706,
        description: 'Rapid-firing suppressive heavy machine gun quickly pinning infantry in a 90° forward cone.'
    },
    232: {
        unitType: 232,
        name: 'Anti-Armor Cannon Team',
        cost: { gold: 220, wood: 0, stone: 120 },
        crewSize: 2,
        range: 260,
        damage: 140,
        cooldown: 2.0,
        color: 0x475569,
        description: 'Heavy direct-fire kinetic cannon dealing massive armor-piercing damage against vehicles and fortifications.'
    }
};

export class TacticalCoverManager {
    public game: Game;

    constructor(game: Game) {
        this.game = game;
    }

    public spawnBlastCrater(x: number, y: number, radius: number = 36, life: number = 90.0) {
        ActiveCraters.craters.push({ x, y, radius, life });
    }

    public spawnSmokeScreen(x: number, y: number, radius: number = 110, duration: number = 15.0) {
        ActiveSmokeScreens.smokeScreens.push({ x, y, radius, duration });
        this.game.renderManager.spawnDamageText(x, y - 30, '💨 SMOKE SCREEN DEPLOYED!', false, 0x94a3b8);
        this.game.audio.playSpatial('heal', x, y, 0, 0);
    }

    public isInsideSmoke(x: number, y: number): boolean {
        for (const smoke of ActiveSmokeScreens.smokeScreens) {
            const dist = Math.hypot(x - smoke.x, y - smoke.y);
            if (dist <= smoke.radius) return true;
        }
        return false;
    }

    public getCoverDamageMultiplier(defenderId: number, attackerId: number): number {
        const cType = TacticalCoverState.coverType[defenderId];
        if (cType === 0) return 1.0;
        if (cType === 4) return 1.25; // Exposed (Negative cover +25% damage)
        if (cType === 3) return 0.60; // Blast Crater (-40% omni-directional damage)

        // Directional check for Light (1) & Heavy (2) cover
        const dx = Transform.x[attackerId] - Transform.x[defenderId];
        const dy = Transform.y[attackerId] - Transform.y[defenderId];
        const attackAngle = Math.atan2(dy, dx);
        const coverAngle = TacticalCoverState.coverAngle[defenderId];

        let diff = Math.abs(attackAngle - coverAngle);
        while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);

        // Within 90° arc of obstacle -> Frontal cover protected!
        if (diff < Math.PI / 2) {
            if (cType === 2) return 0.50; // Heavy Cover (-50% damage)
            if (cType === 1) return 0.75; // Light Cover (-25% damage)
        }

        // Flanked! Cover bypassed
        return 1.0;
    }

    public applySuppression(targetId: number, amount: number, attackerAngle?: number) {
        if (Combat.hp[targetId] <= 0) return;
        
        let finalAmount = amount;
        // Heavy cover reduces suppression buildup by 50%
        if (TacticalCoverState.coverType[targetId] === 2 && attackerAngle !== undefined) {
            let diff = Math.abs(attackerAngle - TacticalCoverState.coverAngle[targetId]);
            while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
            if (diff < Math.PI / 2) {
                finalAmount *= 0.5;
            }
        }

        TacticalCoverState.suppression[targetId] = Math.min(100, TacticalCoverState.suppression[targetId] + finalAmount);
        
        if (TacticalCoverState.suppression[targetId] >= 100) {
            if (TacticalCoverState.isPinned[targetId] === 0) {
                TacticalCoverState.isPinned[targetId] = 1;
                this.game.renderManager.spawnDamageText(
                    Transform.x[targetId], Transform.y[targetId] - 25, 
                    '🔴 PINNED DOWN! (Crawling)', false, 0xef4444
                );
            }
            TacticalCoverState.isSuppressed[targetId] = 1;
        } else if (TacticalCoverState.suppression[targetId] >= 50) {
            TacticalCoverState.isSuppressed[targetId] = 1;
            TacticalCoverState.isPinned[targetId] = 0;
        }
    }

    public dropWeaponKit(crewUnitType: number, x: number, y: number) {
        const kid = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (kid === -1) return;

        Transform.x[kid] = x;
        Transform.y[kid] = y;
        Faction[kid] = 3; // Neutral dropped kit
        Render.radius[kid] = 14;
        Render.color[kid] = 0x94a3b8;
        UnitType[kid] = 233; // Abandoned Weapon Kit
        TacticalCoverState.weaponKitType[kid] = crewUnitType;

        const wDef = CREW_WEAPONS[crewUnitType];
        const wName = wDef ? wDef.name : 'Weapon Kit';
        this.game.renderManager.spawnDamageText(x, y - 20, `📦 ABANDONED ${wName.toUpperCase()}`, false, 0xfbbf24);
    }

    public reCrewWeaponKit(unitId: number, kitEntityId: number): boolean {
        if (UnitType[kitEntityId] !== 233) return false;
        const targetWeaponType = TacticalCoverState.weaponKitType[kitEntityId];
        if (!targetWeaponType || !CREW_WEAPONS[targetWeaponType]) return false;

        const wDef = CREW_WEAPONS[targetWeaponType];
        UnitType[unitId] = targetWeaponType;
        Combat.damage[unitId] = wDef.damage;
        Combat.attackRange[unitId] = wDef.range;
        Combat.attackCooldown[unitId] = wDef.cooldown;
        Render.color[unitId] = wDef.color;

        this.game.renderManager.spawnDamageText(
            Transform.x[unitId], Transform.y[unitId] - 25, 
            `🛠️ MANNED ${wDef.name.toUpperCase()}!`, false, 0x22c55e
        );
        this.game.audio.playSpatial('build', Transform.x[unitId], Transform.y[unitId], 0, 0);

        // Destroy the dropped kit
        this.game.ecs.destroyEntity(kitEntityId);
        return true;
    }

    private coverScanTimer: number = 0;

    public update(dt: number) {
        // 1. Update Smoke Screens
        for (let i = ActiveSmokeScreens.smokeScreens.length - 1; i >= 0; i--) {
            const smoke = ActiveSmokeScreens.smokeScreens[i];
            smoke.duration -= dt;
            if (smoke.duration <= 0) {
                ActiveSmokeScreens.smokeScreens.splice(i, 1);
            }
        }

        // 2. Update Blast Craters
        for (let i = ActiveCraters.craters.length - 1; i >= 0; i--) {
            const crater = ActiveCraters.craters[i];
            crater.life -= dt;
            if (crater.life <= 0) {
                ActiveCraters.craters.splice(i, 1);
            }
        }

        this.coverScanTimer += dt;
        const doCoverScan = this.coverScanTimer >= 0.12; // 8 Hz Throttled Spatial Query
        if (doCoverScan) this.coverScanTimer = 0;

        // 3. Update Unit Cover & Suppression Decay over Dense Active Entities
        const activeCount = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        const queryBuf = doCoverScan ? acquireQueryBuffer() : null;

        try {
        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if ((Masks[i] & ComponentMask.Transform) === 0 || (Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) {
                TacticalCoverState.coverType[i] = 0;
                TacticalCoverState.suppression[i] = 0;
                TacticalCoverState.isSuppressed[i] = 0;
                TacticalCoverState.isPinned[i] = 0;
                continue;
            }

            const ux = Transform.x[i];
            const uy = Transform.y[i];

            if (queryBuf !== null) {
                let detectedCover = 0;
                let bestCoverAngle = 0;

                // A. Check Blast Craters (Crater Cover = 3)
                for (let ci = 0; ci < ActiveCraters.craters.length; ci++) {
                    const crater = ActiveCraters.craters[ci];
                    const dx = ux - crater.x;
                    const dy = uy - crater.y;
                    if (dx * dx + dy * dy <= crater.radius * crater.radius) {
                        detectedCover = 3;
                        break;
                    }
                }

                // B. Check Walls & Fortifications (Heavy Cover = 2)
                if (detectedCover === 0) {
                    const nCount = queryGridInto(this.game.grid, ux, uy, 40, queryBuf);
                    for (let ni = 0; ni < nCount; ni++) {
                        const n = queryBuf[ni];
                        const ut = UnitType[n];
                        if (ut === 10 || ut === 11 || ut === 194) { // Walls, Gates, Landmarks
                            detectedCover = 2;
                            bestCoverAngle = Math.atan2(Transform.y[n] - uy, Transform.x[n] - ux);
                            break;
                        } else if (ut === 4 || ut === 45) { // Watch towers / barricades
                            detectedCover = 1;
                            bestCoverAngle = Math.atan2(Transform.y[n] - uy, Transform.x[n] - ux);
                        }
                    }
                }

                TacticalCoverState.coverType[i] = detectedCover;
                TacticalCoverState.coverAngle[i] = bestCoverAngle;
            }

            // C. Suppression Decay (Accelerated in Smoke)
            const inSmoke = this.isInsideSmoke(ux, uy);
            const decayRate = inSmoke ? 40.0 : 10.0;

            if (TacticalCoverState.suppression[i] > 0) {
                TacticalCoverState.suppression[i] = Math.max(0, TacticalCoverState.suppression[i] - decayRate * dt);
                if (TacticalCoverState.suppression[i] < 50) {
                    TacticalCoverState.isSuppressed[i] = 0;
                    TacticalCoverState.isPinned[i] = 0;
                } else if (TacticalCoverState.suppression[i] < 100) {
                    TacticalCoverState.isPinned[i] = 0;
                }
            }
        }
        } finally {
            if (queryBuf !== null) releaseQueryBuffer();
        }
    }
}
