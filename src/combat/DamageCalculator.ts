import { simulationRandom } from '../core/DeterministicRandom';
import {
    UnitType, Faction, Transform, GarrisonedIn, FortificationState,
    Flying, NavalCombatState, StatusEffects, GlobalCelestialState,
    MoraleState, PetCompanionState, SacredSiteState
} from '../ecs/Components';
import { UNIT_TYPE_FLAGS, UNIT_TYPE_TABLE_SIZE, UNIT_FLAG_BIOLOGICAL, isBuildingType, isRangedOrTowerType } from '../ecs/structureTypes';
import {
    computeAttackAngleDiff,
    getFormationCombatModifiers,
    getPhalanxAntiCavalryMultiplier,
} from '../morale/Formations';
import { computeHighGroundModifiers, computeTerrainTileModifiers } from '../map/TerrainTactics';
import { TileType } from '../map/MapGenerator';
import { WEATHER_BASE_MODIFIERS } from '../weather/WeatherModifiers';
import type { WeatherType } from '../weather/WeatherManager';
import { getCoreAbilityDamageMultiplier, getCoreAbilityDamageTakenScale } from './UnitAbilities';
import { getFactionObjectiveBonuses } from '../world/SkirmishObjectives';

// Damage types: 0=Normal, 1=Piercing, 2=Magic, 3=Siege, 4=Hero/Chaos
// Armor types:  0=Light,  1=Heavy,    2=Fortified
export const ARMOR_DAMAGE_MATRIX: number[][] = [
    [1.0, 1.0, 0.5], // Normal
    [1.5, 0.5, 0.5], // Piercing
    [0.5, 1.5, 1.0], // Magic
    [0.5, 0.5, 3.0], // Siege deals 300% to Fortified!
    [1.0, 1.0, 1.0]  // Hero/Chaos
];

// Flat Float32Array (5 damage types x 3 armor types) for cache-friendly O(1) lookup.
const ARMOR_DAMAGE_FLAT = new Float32Array([
    1.0, 1.0, 0.5,
    1.5, 0.5, 0.5,
    0.5, 1.5, 1.0,
    0.5, 0.5, 3.0,
    1.0, 1.0, 1.0
]);

export interface DamageContext {
    playerFaction?: string;
    aiFaction?: string;
    isAoE?: boolean;
    onHeatedShot?: (targetId: number, x: number, y: number) => void;
    getElevation?: (x: number, y: number) => number;
    getAsymmetricAttackMult?: (attackerId: number, targetId: number) => number;
    getAsymmetricDefenseMult?: (targetId: number) => number;
    globalDamageMult?: number;
    currentWeather?: WeatherType;
    targetTile?: TileType;
    targetElevation?: number;
    isWaterFrozen?: boolean;
}

export function calculateDamage(
    dmg: number,
    dType: number,
    aType: number,
    targetId?: number,
    attackerId?: number,
    ctx?: DamageContext
): number {
    const clampedD = (dType >>> 0) < 5 ? dType : 0;
    let mult = (aType >>> 0) < 3 ? ARMOR_DAMAGE_FLAT[clampedD * 3 + aType] : 1.0;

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

    // Dynamic Weather Combat Modifiers (Rain -25% ranged, Blizzard -20% ranged, Thunderstorm +20% magic)
    if (ctx?.currentWeather) {
        const wMod = WEATHER_BASE_MODIFIERS[ctx.currentWeather];
        if (wMod) {
            if (clampedD === 1 && wMod.rangedDamageMultiplier !== 1.0) {
                mult *= wMod.rangedDamageMultiplier;
            } else if (clampedD === 2 && wMod.magicDamageMultiplier !== 1.0) {
                mult *= wMod.magicDamageMultiplier;
            }
        }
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

    // Tactical Formation Combat Modifiers (Wedge, Line, Shield Wall, Phalanx, Skirmish, Square)
    if (targetId !== undefined && attackerId !== undefined && !isBuildingType(UnitType[targetId])) {
        const atkType = UnitType[attackerId];
        const isProj = atkType === 3 || atkType === 14 || atkType === 55;
        const atkForm = isProj ? 0 : MoraleState.formationType[attackerId];
        const defForm = MoraleState.formationType[targetId];
        const angleDiff = computeAttackAngleDiff(
            Transform.x[targetId],
            Transform.y[targetId],
            MoraleState.facingAngle[targetId],
            Transform.x[attackerId],
            Transform.y[attackerId],
        );
        const mod = getFormationCombatModifiers({
            attackerFormation: atkForm,
            defenderFormation: defForm,
            attackerUnitType: atkType,
            damageType: clampedD,
            attackAngleDiff: angleDiff,
            isAoE: Boolean(ctx?.isAoE || atkType === 14),
            attackerIsMounted: PetCompanionState.isMounted[attackerId] === 1,
        });
        mult *= mod.damageMultiplier;
        if (!isProj) {
            const phalanx = getPhalanxAntiCavalryMultiplier(
                atkForm,
                UnitType[targetId],
                PetCompanionState.isMounted[targetId] === 1,
            );
            mult *= phalanx.damageMultiplier;
        }
    }

    // High-ground & ridge elevation advantage (+18% ranged/artillery downhill, -12% uphill)
    if (ctx?.getElevation && attackerId !== undefined && targetId !== undefined) {
        const atkElev = ctx.getElevation(Transform.x[attackerId], Transform.y[attackerId]);
        const defElev = ctx.getElevation(Transform.x[targetId], Transform.y[targetId]);
        const atkType = UnitType[attackerId];
        const rangedOrArtillery = isRangedOrTowerType(atkType) || clampedD === 1 || clampedD === 3;
        const elevMod = computeHighGroundModifiers(atkElev, defElev, rangedOrArtillery);
        mult *= elevMod.damageMultiplier;
    }

    // Terrain Footing defense modifiers (Frozen Ice Bridge +12% vulnerability, Sand/Ford +8%, Ridge -8%, Undead Blight -8%)
    if (ctx?.targetTile !== undefined && targetId !== undefined && !isBuildingType(UnitType[targetId])) {
        const tFac = Faction[targetId];
        const tFacName = tFac === 0 ? ctx.playerFaction : (tFac === 1 ? ctx.aiFaction : undefined);
        const terrainMod = computeTerrainTileModifiers(
            ctx.targetTile,
            ctx.targetElevation ?? 1,
            Boolean(ctx.isWaterFrozen),
            tFacName,
        );
        if (terrainMod.damageTakenMultiplier !== 1.0) {
            mult *= terrainMod.damageTakenMultiplier;
        }
    }

    // Core unit tactical active abilities (Shield Wall, Volley, Cavalry Charge)
    if (attackerId !== undefined) {
        mult *= getCoreAbilityDamageMultiplier(attackerId);
    }
    if (targetId !== undefined) {
        mult *= getCoreAbilityDamageTakenScale(targetId);
    }

    // Capturable Skirmish Objective bonus (War Relic Tower +12% army damage)
    if (attackerId !== undefined) {
        const atkFac = Faction[attackerId];
        if (atkFac >= 0 && atkFac < 4) {
            const objBonus = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, atkFac);
            mult *= objBonus.damageMultiplier;
        }
    }

    // Asymmetric faction combat hooks (Orc Warband Momentum, Human Fortified Aura, Night Elf Shadowmeld)
    if (ctx?.getAsymmetricAttackMult && attackerId !== undefined && targetId !== undefined) {
        mult *= ctx.getAsymmetricAttackMult(attackerId, targetId);
    }
    if (ctx?.getAsymmetricDefenseMult && targetId !== undefined) {
        mult *= ctx.getAsymmetricDefenseMult(targetId);
    }

    // Skirmish combat/loss lethality modifiers (Double Lethality, Sudden Death)
    if (ctx?.globalDamageMult && ctx.globalDamageMult !== 1) {
        mult *= ctx.globalDamageMult;
    }

    return dmg * mult;
}

/** Determines if a unit is biological and leaves a corpse on death */
export function isBiologicalUnit(type: number): boolean {
    return (type >>> 0) < UNIT_TYPE_TABLE_SIZE && (UNIT_TYPE_FLAGS[type] & UNIT_FLAG_BIOLOGICAL) !== 0;
}
