import { MAX_ENTITIES, UnitType, Combat, Faction, Masks, ComponentMask } from '../ecs/Components';

export type CoreAbilityId = 'shield_wall' | 'volley' | 'charge';

export interface CoreAbilityDef {
    id: CoreAbilityId;
    name: string;
    shortLabel: string;
    icon: string;
    hotkey: string;
    cooldown: number;
    duration: number;
    color: number;
    description: string;
}

export const CORE_ABILITIES: Record<CoreAbilityId, CoreAbilityDef> = {
    shield_wall: {
        id: 'shield_wall',
        name: 'Shield Wall',
        shortLabel: 'SW',
        icon: 'shield',
        hotkey: 'E',
        cooldown: 16,
        duration: 5.5,
        color: 0x38bdf8,
        description: 'Braces shields to cut incoming damage by 35% for 5.5s (slightly slower movement). Right-click to toggle Auto-Cast.'
    },
    volley: {
        id: 'volley',
        name: 'Volley',
        shortLabel: 'VL',
        icon: 'crosshair',
        hotkey: 'E',
        cooldown: 14,
        duration: 4.5,
        color: 0xf59e0b,
        description: 'Unleashes rapid-fire arrows/bolts (+40% attack speed, +12% damage) for 4.5s. Right-click to toggle Auto-Cast.'
    },
    charge: {
        id: 'charge',
        name: 'Cavalry Charge',
        shortLabel: 'CH',
        icon: 'zap',
        hotkey: 'E',
        cooldown: 15,
        duration: 3.5,
        color: 0xf97316,
        description: 'Surges forward at +45% speed with +35% melee impact damage for 3.5s. Right-click to toggle Auto-Cast.'
    }
};

// Infantry: Footman(2), Orc Grunt(16), Skeleton/Ghoul(22, 29), Sentinel/Warden(37, 41), Pikeman(42)
const INFANTRY_TYPES = new Set<number>([2, 16, 22, 29, 37, 41, 42]);
// Ranged: Archer(4), Headhunter(17), Skeleton Archer(23), Dark Ranger(30), Huntress/Dryad(38), Crossbowman(43), Musketeer(52)
const RANGED_TYPES = new Set<number>([4, 17, 23, 30, 38, 43, 52]);
// Cavalry: Knight(8), Wolf Rider(24), Death Charger(31), Hippogryph/Stag(39), Hussar/Scout(152)
const CAVALRY_TYPES = new Set<number>([8, 24, 31, 39, 152]);

export const UnitAbilityState = {
    cooldown: new Float32Array(MAX_ENTITIES),
    activeTimer: new Float32Array(MAX_ENTITIES),
    maxCooldown: new Float32Array(MAX_ENTITIES),
    maxDuration: new Float32Array(MAX_ENTITIES),
    autoCast: new Uint8Array(MAX_ENTITIES), // 1 = enabled (default off for player unless toggled, AI uses auto)
    initialized: new Uint8Array(MAX_ENTITIES),
};

export function resetUnitAbilityState(entityId?: number): void {
    if (entityId !== undefined) {
        UnitAbilityState.cooldown[entityId] = 0;
        UnitAbilityState.activeTimer[entityId] = 0;
        UnitAbilityState.maxCooldown[entityId] = 0;
        UnitAbilityState.maxDuration[entityId] = 0;
        UnitAbilityState.autoCast[entityId] = 0;
        UnitAbilityState.initialized[entityId] = 0;
        return;
    }
    UnitAbilityState.cooldown.fill(0);
    UnitAbilityState.activeTimer.fill(0);
    UnitAbilityState.maxCooldown.fill(0);
    UnitAbilityState.maxDuration.fill(0);
    UnitAbilityState.autoCast.fill(0);
    UnitAbilityState.initialized.fill(0);
}

export function getCoreAbilityForUnitType(unitType: number): CoreAbilityDef | null {
    if (INFANTRY_TYPES.has(unitType)) return CORE_ABILITIES.shield_wall;
    if (RANGED_TYPES.has(unitType)) return CORE_ABILITIES.volley;
    if (CAVALRY_TYPES.has(unitType)) return CORE_ABILITIES.charge;
    return null;
}

export function isCoreAbilityAutoCast(entityId: number): boolean {
    if (UnitAbilityState.initialized[entityId] === 0) {
        // Default auto-cast ON for core unit tactical skills so battles feel reactive out-of-the-box,
        // and players can toggle OFF or cast manually whenever they want micro control.
        UnitAbilityState.initialized[entityId] = 1;
        UnitAbilityState.autoCast[entityId] = 1;
    }
    return UnitAbilityState.autoCast[entityId] === 1;
}

export function toggleCoreAbilityAutoCast(entityId: number): boolean {
    const next = isCoreAbilityAutoCast(entityId) ? 0 : 1;
    UnitAbilityState.autoCast[entityId] = next;
    return next === 1;
}

export function triggerCoreAbility(entityId: number): CoreAbilityDef | null {
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    if (!def) return null;
    if (UnitAbilityState.cooldown[entityId] > 0) return null;
    UnitAbilityState.cooldown[entityId] = def.cooldown;
    UnitAbilityState.maxCooldown[entityId] = def.cooldown;
    UnitAbilityState.activeTimer[entityId] = def.duration;
    UnitAbilityState.maxDuration[entityId] = def.duration;
    return def;
}

export function isCoreAbilityActive(entityId: number, abilityId?: CoreAbilityId): boolean {
    if (UnitAbilityState.activeTimer[entityId] <= 0) return false;
    if (!abilityId) return true;
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    return def?.id === abilityId;
}

export function getCoreAbilityDamageMultiplier(entityId: number): number {
    if (UnitAbilityState.activeTimer[entityId] <= 0) return 1.0;
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    if (!def) return 1.0;
    if (def.id === 'charge') return 1.35;
    if (def.id === 'volley') return 1.12;
    return 1.0;
}

export function getCoreAbilityDamageTakenScale(entityId: number): number {
    if (UnitAbilityState.activeTimer[entityId] <= 0) return 1.0;
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    if (def?.id === 'shield_wall') return 0.65;
    return 1.0;
}

export function getCoreAbilityAttackCooldownScale(entityId: number): number {
    if (UnitAbilityState.activeTimer[entityId] <= 0) return 1.0;
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    if (def?.id === 'volley') return 0.71; // ~+40% attack speed
    return 1.0;
}

export function getCoreAbilitySpeedMultiplier(entityId: number): number {
    if (UnitAbilityState.activeTimer[entityId] <= 0) return 1.0;
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    if (def?.id === 'charge') return 1.45;
    if (def?.id === 'shield_wall') return 0.82;
    return 1.0;
}

export interface AbilityRingVisual {
    color: number;
    activeRatio: number;    // >0 while active (1 -> 0)
    cooldownRatio: number;  // >0 while recharging (1 -> 0)
    shortLabel: string;
}

export function getCoreAbilityRingVisual(entityId: number): AbilityRingVisual | null {
    const cd = UnitAbilityState.cooldown[entityId];
    const act = UnitAbilityState.activeTimer[entityId];
    if (cd <= 0 && act <= 0) return null;
    const def = getCoreAbilityForUnitType(UnitType[entityId]);
    if (!def) return null;
    const maxCd = UnitAbilityState.maxCooldown[entityId] || def.cooldown;
    const maxDur = UnitAbilityState.maxDuration[entityId] || def.duration;
    return {
        color: def.color,
        activeRatio: act > 0 ? Math.min(1, act / maxDur) : 0,
        cooldownRatio: cd > 0 ? Math.min(1, cd / maxCd) : 0,
        shortLabel: def.shortLabel,
    };
}

/**
 * Ticks active timers & cooldowns and triggers auto-cast abilities when units engage.
 */
export function updateCoreUnitAbilities(
    dt: number,
    activeIds: Int32Array | number[],
    activeCount: number,
    onTriggered?: (entityId: number, def: CoreAbilityDef) => void
): void {
    for (let k = 0; k < activeCount; k++) {
        const i = activeIds[k];
        if ((Masks[i] & ComponentMask.Combat) === 0 || Combat.hp[i] <= 0) {
            if (UnitAbilityState.activeTimer[i] > 0) UnitAbilityState.activeTimer[i] = 0;
            continue;
        }

        if (UnitAbilityState.cooldown[i] > 0) {
            UnitAbilityState.cooldown[i] = Math.max(0, UnitAbilityState.cooldown[i] - dt);
        }
        if (UnitAbilityState.activeTimer[i] > 0) {
            UnitAbilityState.activeTimer[i] = Math.max(0, UnitAbilityState.activeTimer[i] - dt);
        }

        // Only evaluate auto-cast if off cooldown and actively engaging (attackCooldown ticking or wounded)
        if (UnitAbilityState.cooldown[i] > 0) continue;
        const def = getCoreAbilityForUnitType(UnitType[i]);
        if (!def) continue;

        const isAI = Faction[i] === 1;
        const autoEnabled = isAI || isCoreAbilityAutoCast(i);
        if (!autoEnabled) continue;

        const engaging = Combat.attackCooldown[i] > 0.05;
        const wounded = Combat.maxHp[i] > 0 && (Combat.hp[i] / Combat.maxHp[i]) < 0.78;

        const shouldFire =
            (def.id === 'shield_wall' && (wounded || engaging)) ||
            (def.id === 'volley' && engaging) ||
            (def.id === 'charge' && engaging);

        if (shouldFire) {
            const fired = triggerCoreAbility(i);
            if (fired && onTriggered) onTriggered(i, fired);
        }
    }
}
