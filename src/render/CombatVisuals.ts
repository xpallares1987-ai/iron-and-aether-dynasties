import { isBuildingType } from '../ecs/structureTypes';
import { getVeterancyProfile } from '../combat/Veterancy';

export interface RangePreviewSpec {
    radius: number;
    color: number;
    alpha: number;
    fillAlpha: number;
    secondaryRadius?: number;
    secondaryColor?: number;
}

export interface HitFlashVisual {
    active: boolean;
    intensity: number;
    scalePulse: number;
    useAdditive: boolean;
}

const SPELLCASTER_TYPES = new Set([6, 19, 28, 34, 37, 40]); // Healer, Necromancer, Mage, Stormseer, Rimecaller, ForestAvatar

/**
 * Computes attack & spell range preview rings for a selected entity.
 * Returns null for pure melee units without spell range so the battlefield stays uncluttered.
 */
export function computeRangePreview(
    unitType: number,
    attackRange: number,
    isHero: boolean,
    interactionMode?: string
): RangePreviewSpec | null {
    const isAttackMove = interactionMode === 'AttackMove';
    const isBld = isBuildingType(unitType);
    const isCaster = SPELLCASTER_TYPES.has(unitType);

    if (isBld && attackRange >= 90) {
        return {
            radius: attackRange,
            color: isAttackMove ? 0xf43f5e : 0xfbbf24,
            alpha: 0.55,
            fillAlpha: 0.05,
        };
    }

    if (isHero) {
        const primaryRadius = attackRange >= 75 ? attackRange : 0;
        const spellRadius = Math.max(200, attackRange + 45);
        if (primaryRadius > 0) {
            return {
                radius: primaryRadius,
                color: isAttackMove ? 0xf43f5e : 0x38bdf8,
                alpha: 0.5,
                fillAlpha: 0.03,
                secondaryRadius: spellRadius,
                secondaryColor: 0xc084fc,
            };
        }
        return {
            radius: spellRadius,
            color: 0xc084fc,
            alpha: 0.48,
            fillAlpha: 0.035,
        };
    }

    if (isCaster) {
        const radius = Math.max(attackRange, 150);
        return {
            radius,
            color: isAttackMove ? 0xf43f5e : 0x38bdf8,
            alpha: 0.46,
            fillAlpha: 0.03,
            secondaryRadius: radius + 45,
            secondaryColor: 0xa855f7,
        };
    }

    if (attackRange >= 75) {
        const isArtillery = attackRange >= 210;
        return {
            radius: attackRange,
            color: isAttackMove ? 0xf43f5e : (isArtillery ? 0xf59e0b : 0x38bdf8),
            alpha: isAttackMove ? 0.55 : 0.4,
            fillAlpha: isArtillery ? 0.04 : 0.02,
        };
    }

    return null;
}

/**
 * Pure visual parameters for a white-hot hit flash + impact punch when `HitFlashTimer[id] > 0`.
 */
export function computeHitFlashVisual(timer: number, maxDuration: number = 0.14): HitFlashVisual {
    if (timer <= 0) {
        return { active: false, intensity: 0, scalePulse: 1, useAdditive: false };
    }
    const intensity = Math.max(0, Math.min(1, timer / Math.max(0.01, maxDuration)));
    return {
        active: true,
        intensity,
        scalePulse: 1 + intensity * 0.08,
        useAdditive: intensity > 0.32,
    };
}

export interface VeterancyHudSpec {
    showXpBar: boolean;
    xpBarX: number;
    xpBarY: number;
    xpBarWidth: number;
    xpBarHeight: number;
    xpFillRatio: number;
    xpFillColor: number;
    xpHighlightColor: number;
    xpTrackColor: number;
    showChevronBadge: boolean;
    badgeCenterX: number;
    badgeCenterY: number;
    badgeWidth: number;
    badgeHeight: number;
    badgeBgColor: number;
    badgeBorderColor: number;
    chevronCount: number;
    chevronColor: number;
    hasCrownPip: boolean;
    hasLegendAura: boolean;
}

export interface HeroXpBarSpec {
    showXpBar: boolean;
    xpBarX: number;
    xpBarY: number;
    xpBarWidth: number;
    xpBarHeight: number;
    xpFillRatio: number;
    xpFillColor: number;
    xpHighlightColor: number;
    badgeCenterY: number;
    badgeColor: number;
}

/**
 * Centered local offsets for 1, 2, or 3 Veterancy chevrons above a unit's health bar.
 */
export function getChevronOffsets(rank: number, baseY: number = -27): { x: number; y: number }[] {
    const count = Math.max(0, Math.min(3, rank | 0));
    if (count === 0) return [];
    const spacing = 6.5;
    const startX = -((count - 1) * spacing) / 2;
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < count; i++) {
        out.push({ x: startX + i * spacing, y: baseY });
    }
    return out;
}

/**
 * Computes overhead XP progression bar and heraldic chevron badge geometry for combat units
 * that have survived combat or achieved a Veterancy rank.
 */
export function computeVeterancyHudSpec(
    rank: number,
    xpProgress: number,
    hasCombatXp: boolean,
    hasHealthBar: boolean,
): VeterancyHudSpec | null {
    const clampedRank = Math.max(0, Math.min(3, rank | 0));
    if (clampedRank === 0 && !hasCombatXp) return null;

    const profile = getVeterancyProfile(clampedRank);
    const fillRatio = clampedRank >= 3 ? 1 : Math.max(0.06, Math.min(1, xpProgress));
    const xpBarY = hasHealthBar ? -26 : -22.5;
    const xpBarHeight = hasHealthBar ? 2.6 : 2.2;
    const showChevronBadge = clampedRank > 0;
    const badgeWidth = clampedRank === 1 ? 12 : (clampedRank === 2 ? 18 : 24);
    const badgeHeight = 8.5;
    const badgeCenterY = xpBarY - 6.8;

    return {
        showXpBar: true,
        xpBarX: -12,
        xpBarY,
        xpBarWidth: 24,
        xpBarHeight,
        xpFillRatio: fillRatio,
        xpFillColor: profile.color,
        xpHighlightColor: profile.accentColor,
        xpTrackColor: 0x0f172a,
        showChevronBadge,
        badgeCenterX: 0,
        badgeCenterY,
        badgeWidth,
        badgeHeight,
        badgeBgColor: 0x0f172a,
        badgeBorderColor: profile.color,
        chevronCount: clampedRank,
        chevronColor: profile.color,
        hasCrownPip: clampedRank >= 3,
        hasLegendAura: clampedRank >= 3,
    };
}

/**
 * Computes overhead Hero XP progression bar & level medallion placement above the health bar.
 */
export function computeHeroXpBarSpec(
    level: number,
    xp: number,
    maxXp: number,
    hasHealthBar: boolean,
): HeroXpBarSpec {
    const safeMax = Math.max(1, maxXp);
    const isMaxLevel = level >= 10;
    const ratio = isMaxLevel ? 1 : Math.max(0, Math.min(1, xp / safeMax));
    const xpBarY = hasHealthBar ? -26 : -22.5;
    const badgeColor = level >= 6 ? 0xf59e0b : 0x3b82f6;
    return {
        showXpBar: hasHealthBar || xp > 0 || level > 1,
        xpBarX: -12,
        xpBarY,
        xpBarWidth: 24,
        xpBarHeight: 2.6,
        xpFillRatio: ratio,
        xpFillColor: isMaxLevel ? 0xfde047 : 0xa855f7,
        xpHighlightColor: isMaxLevel ? 0xfef9c3 : 0xe9d5ff,
        badgeCenterY: xpBarY - 6.5,
        badgeColor,
    };
}
