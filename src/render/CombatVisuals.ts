import { isBuildingType } from '../ecs/structureTypes';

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
