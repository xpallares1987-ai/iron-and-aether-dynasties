import { TileType } from '../map/MapGenerator';

export type FactionName = 'Humans' | 'Orcs' | 'Undead' | 'NightElves';

export interface FactionIdentitySummary {
    faction: FactionName;
    title: string;
    mechanicName: string;
    summary: string;
    highlights: readonly string[];
    accentHex: string;
}

export const FACTION_IDENTITIES: Record<FactionName, FactionIdentitySummary> = {
    Humans: {
        faction: 'Humans',
        title: 'Kingdom of Iron & Sun',
        mechanicName: 'Fortified Roads & Bastion Aura',
        summary: 'Armies march faster along Dirt roads and gain defensive armor near friendly structures.',
        highlights: [
            '+14% movement speed on Dirt roads',
            '-12% damage taken within 160px of friendly buildings',
            'Town Hall Call to Arms & Tier III Castle battlements',
        ],
        accentHex: '#60a5fa',
    },
    Orcs: {
        faction: 'Orcs',
        title: 'Ironhide Warband',
        mechanicName: 'Pillage & Warband Momentum',
        summary: 'Sustained combat builds Warband Momentum (+25% damage) while raids pillage Gold from enemy structures.',
        highlights: [
            '+4 Gold pillaged per siege/structure strike',
            'Stacking Warband Momentum up to +25% combat damage',
            'Blood Moon & Noon frenzy surges',
        ],
        accentHex: '#f87171',
    },
    Undead: {
        faction: 'Undead',
        title: 'Blighted Dynasty',
        mechanicName: 'Blight Expansion & Necrotic Regen',
        summary: 'Structures corrupt surrounding ground into Blight, granting passive health regeneration and combat empowerment.',
        highlights: [
            '+4.5 HP/s passive regeneration while standing on Blight',
            '+8% bonus combat damage on Blighted earth',
            'Nocturnal movement surge & corpse raising',
        ],
        accentHex: '#c084fc',
    },
    NightElves: {
        faction: 'NightElves',
        title: 'Sylvan Mooncourt',
        mechanicName: 'Living Architecture & Shadowmeld',
        summary: 'Ancient trees uproot as mobile siege titans and mend under starlight; warriors ambush with nocturnal evasion.',
        highlights: [
            'Ancient structures self-repair +6 HP/s at night & can uproot',
            '+15% ambush attack damage & -14% incoming damage at night/in brush',
            'Wisps stream lumber passively without return trips',
        ],
        accentHex: '#34d399',
    },
};

// Lightweight per-faction Orc Warband Momentum tracker (0..1)
const warbandMomentum = new Float32Array(4);

export function resetFactionAsymmetryState(): void {
    warbandMomentum.fill(0);
}

export function getWarbandMomentum(faction: number): number {
    return (faction >= 0 && faction < 4) ? warbandMomentum[faction] : 0;
}

export function recordOrcCombatMomentum(faction: number, gain: number = 0.14): number {
    if (faction < 0 || faction >= 4) return 0;
    warbandMomentum[faction] = Math.min(1.0, warbandMomentum[faction] + gain);
    return warbandMomentum[faction];
}

export function decayWarbandMomentum(dt: number): void {
    for (let f = 0; f < 4; f++) {
        if (warbandMomentum[f] > 0) {
            warbandMomentum[f] = Math.max(0, warbandMomentum[f] - dt * 0.08);
        }
    }
}

export function computePillageGold(
    attackerFactionName: FactionName | string | undefined,
    targetIsBuilding: boolean,
    damageDealt: number
): number {
    if (attackerFactionName !== 'Orcs' || damageDealt <= 0) return 0;
    return targetIsBuilding ? 4 : 1;
}

export interface AsymmetricMovementContext {
    factionName: FactionName | string;
    tile: TileType;
    onBlight: boolean;
    isNight: boolean;
}

export function computeAsymmetricSpeedMultiplier(ctx: AsymmetricMovementContext): number {
    if (ctx.factionName === 'Humans' && ctx.tile === TileType.Dirt) {
        return 1.14;
    }
    if (ctx.factionName === 'Undead' && ctx.onBlight) {
        return 1.10;
    }
    if (ctx.factionName === 'NightElves' && ctx.isNight) {
        return 1.10;
    }
    return 1.0;
}

export interface AsymmetricCombatContext {
    factionName: FactionName | string | undefined;
    factionIndex: number;
    nearFriendlyBuilding: boolean;
    onBlight: boolean;
    inBrush: boolean;
    isNight: boolean;
}

export function computeAsymmetricAttackMultiplier(ctx: AsymmetricCombatContext): number {
    if (ctx.factionName === 'Orcs') {
        const mom = getWarbandMomentum(ctx.factionIndex);
        return 1.0 + mom * 0.25;
    }
    if (ctx.factionName === 'Undead' && ctx.onBlight) {
        return 1.08;
    }
    if (ctx.factionName === 'NightElves' && (ctx.isNight || ctx.inBrush)) {
        return 1.15;
    }
    return 1.0;
}

export function computeAsymmetricDefenseMultiplier(ctx: AsymmetricCombatContext): number {
    if (ctx.factionName === 'Humans' && ctx.nearFriendlyBuilding) {
        return 0.88; // +12% bastion armor aura near friendly structures
    }
    if (ctx.factionName === 'NightElves' && (ctx.isNight || ctx.inBrush)) {
        return 0.86; // Shadowmeld nocturnal / brush evasion
    }
    return 1.0;
}

export function computePassiveRegenPerSec(
    factionName: FactionName | string,
    isBuilding: boolean,
    onBlight: boolean,
    isNight: boolean
): number {
    if (factionName === 'Undead' && onBlight) {
        return isBuilding ? 3.5 : 4.5;
    }
    if (factionName === 'NightElves' && isBuilding && isNight) {
        return 6.0;
    }
    return 0;
}
