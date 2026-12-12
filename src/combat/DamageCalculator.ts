import { simulationRandom } from '../core/DeterministicRandom';
import {
    UnitType, Faction, Transform, GarrisonedIn, FortificationState,
    Flying, NavalCombatState, StatusEffects, GlobalCelestialState
} from '../ecs/Components';

// Damage types: 0=Normal, 1=Piercing, 2=Magic, 3=Siege, 4=Hero/Chaos
// Armor types:  0=Light,  1=Heavy,    2=Fortified
export const ARMOR_DAMAGE_MATRIX: number[][] = [
    [1.0, 1.0, 0.5], // Normal
    [1.5, 0.5, 0.5], // Piercing
    [0.5, 1.5, 1.0], // Magic
    [0.5, 0.5, 3.0], // Siege deals 300% to Fortified!
    [1.0, 1.0, 1.0]  // Hero/Chaos
];

export interface DamageContext {
    playerFaction?: string;
    aiFaction?: string;
    onHeatedShot?: (targetId: number, x: number, y: number) => void;
}

export function calculateDamage(
    dmg: number,
    dType: number,
    aType: number,
    targetId?: number,
    attackerId?: number,
    ctx?: DamageContext
): number {
    const row = ARMOR_DAMAGE_MATRIX[dType] || ARMOR_DAMAGE_MATRIX[0];
    let mult = row[aType] !== undefined ? row[aType] : 1.0;

    // Battering Ram specialty: 500% against walls & gates
    if (attackerId !== undefined && UnitType[attackerId] === 26) {
        if (targetId !== undefined && (UnitType[targetId] === 11 || UnitType[targetId] === 32)) {
            mult = 5.0;
        }
    }

    // Wall Garrison Cover: Mounted archers (z > 0) take 50% damage from non-siege ground attacks
    if (targetId !== undefined && Transform.z[targetId] > 0 && GarrisonedIn[targetId] !== -1) {
        if (dType !== 3) {
            mult *= 0.5;
        }
    }

    // Barred Gate defense: 33% damage reduction
    if (targetId !== undefined && UnitType[targetId] === 32 && FortificationState.gateState[targetId] === 2) {
        mult *= 0.67;
    }

    // Flak Cannon (141) dealing 200% damage to Flying targets
    if (attackerId !== undefined && UnitType[attackerId] === 141 && targetId !== undefined && Flying[targetId] === 1) {
        mult *= 2.0;
    }

    // Coastal Shore Cannon (168) Heated Shot vs Naval Ships: 2.5x damage + 4s burn
    if (attackerId !== undefined && UnitType[attackerId] === 168 && targetId !== undefined && NavalCombatState.isShip[targetId] === 1) {
        mult *= 2.5;
        StatusEffects.burnTimer[targetId] = 4.0;
        if (ctx?.onHeatedShot) {
            ctx.onHeatedShot(targetId, Transform.x[targetId], Transform.y[targetId]);
        }
    }

    // Flying units high-altitude range/elevation bonus vs ground units: +25% damage
    if (attackerId !== undefined && Flying[attackerId] === 1 && targetId !== undefined && Flying[targetId] !== 1) {
        mult *= 1.25;
    }

    // Aerial Dogfight Evasion: When a flying unit is attacked by a ground unit, 20% evasion chance
    if (targetId !== undefined && Flying[targetId] === 1 && attackerId !== undefined && Flying[attackerId] !== 1 && simulationRandom() < 0.2) {
        return 0; // Evaded!
    }

    // Blood Moon Celestial Event: +15% damage to all aggressive attackers
    if (GlobalCelestialState.currentEvent === 'BloodMoon') {
        mult *= 1.15;
    }

    // Solar Eclipse: +25% magic spell damage
    if (GlobalCelestialState.currentEvent === 'SolarEclipse' && dType === 2) {
        mult *= 1.25;
    }

    // Orc Solar & Blood Frenzy: +25% damage during Blood Moon or Midday Noon
    if (attackerId !== undefined && ctx) {
        const fac = Faction[attackerId];
        const facName = fac === 0 ? ctx.playerFaction : ctx.aiFaction;
        if (facName === 'Orcs') {
            if (GlobalCelestialState.currentEvent === 'BloodMoon' || (GlobalCelestialState.isDay && GlobalCelestialState.timeOfDay >= 45 && GlobalCelestialState.timeOfDay <= 75)) {
                mult *= 1.25;
            }
        }
    }

    // Human Sunlight Discipline: +15% armor (15% damage reduction) in daylight
    if (targetId !== undefined && GlobalCelestialState.isDay && ctx) {
        const tFac = Faction[targetId];
        const tFacName = tFac === 0 ? ctx.playerFaction : ctx.aiFaction;
        if (tFacName === 'Humans') {
            mult *= 0.85;
        }
    }

    return dmg * mult;
}

/** Determines if a unit is biological and leaves a corpse on death */
export function isBiologicalUnit(type: number): boolean {
    return type === 0 || type === 1 || type === 2 || type === 6 || type === 8 ||
           type === 12 || type === 15 || type === 21 || type === 34 || type === 24 ||
           type === 18 || (type >= 83 && type <= 91);
}
