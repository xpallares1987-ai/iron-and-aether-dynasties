import {
    Combat,
    ComponentMask,
    Faction,
    GarrisonedIn,
    Masks,
    Transform,
    UnitLayer,
    UnitType,
} from '../../Components';
import {
    ALL_FACTION_BITS,
    SPATIAL_FLAG_COMBAT,
    SPATIAL_FLAG_CORPSE,
    SPATIAL_FLAG_STRUCTURE,
    SpatialHashGrid,
    factionToBit,
} from '../../SpatialHashGrid';
import {
    acquireQueryBuffer,
    queryGridCircleInto,
    queryGridInto,
    releaseQueryBuffer,
    type SpatialGridLike,
} from '../../EntityPool';
import {
    isBuildingType,
    isCasterOrHealerType,
    isFlyingType,
    isHeroTargetType,
} from '../../structureTypes';
import { computeSmartTargetScore } from '../../../combat/TargetingSystem';

/** Reusable result record written by `findBestCombatTarget` (zero heap allocations). */
export interface CombatTargetQueryResult {
    targetEnemy: number;
    targetScore: number;
    closestThreatId: number;
    closestThreatDistSq: number;
}

/** Returns a faction bitmask of all factions hostile to `myFaction` (excluding neutral landmarks faction 3). */
export function getHostileCombatFactionMask(myFaction: number, napActive: boolean): number {
    let mask = ALL_FACTION_BITS & ~(1 << 3); // Never target neutral landmarks (faction 3)
    if (myFaction >= 0 && myFaction <= 3) {
        mask &= ~(1 << myFaction);
    }
    if (napActive) {
        if (myFaction === 0) mask &= ~(1 << 1);
        else if (myFaction === 1) mask &= ~(1 << 0);
    }
    return mask;
}

/** Returns a faction bitmask containing every faction except `myFaction`. */
export function getEnemyFactionMask(myFaction: number): number {
    if (myFaction >= 0 && myFaction <= 3) {
        return ALL_FACTION_BITS & ~(1 << myFaction);
    }
    return ALL_FACTION_BITS;
}

/** Returns a faction bitmask matching only `myFaction`. */
export function getAllyFactionMask(myFaction: number): number {
    return factionToBit(myFaction);
}

/** Returns a faction bitmask excluding creeps (2) and neutral landmarks (3). */
export const PLAYER_OR_AI_FACTION_MASK = ALL_FACTION_BITS & ~((1 << 2) | (1 << 3));

/** Returns a faction bitmask excluding neutral creeps (2). */
export const NON_CREEP_FACTION_MASK = ALL_FACTION_BITS & ~(1 << 2);

/**
 * Spatial-hash-partitioned target acquisition & defensive kite threat search.
 * Directly traverses only overlapping hash cells that contain at least one hostile combatant
 * (and, for siege weapons, at least one structure), avoiding intermediate buffer copies and
 * skipping pure-ally or empty buckets in O(1).
 */
export function findBestCombatTarget(
    grid: SpatialGridLike,
    attackerId: number,
    myX: number,
    myY: number,
    searchRadius: number,
    myType: number,
    myFaction: number,
    myLayer: number,
    amIFlyer: boolean,
    amIRanged: boolean,
    isSiegeWeapon: boolean,
    napActive: boolean,
    wantsKiteCheck: boolean,
    out: CombatTargetQueryResult
): void {
    const searchRadiusSq = searchRadius * searchRadius;
    out.targetEnemy = -1;
    out.targetScore = -Infinity;
    out.closestThreatId = -1;
    out.closestThreatDistSq = searchRadiusSq;

    const hostileMask = getHostileCombatFactionMask(myFaction, napActive);
    const requiredFlags = isSiegeWeapon
        ? (SPATIAL_FLAG_COMBAT | SPATIAL_FLAG_STRUCTURE)
        : SPATIAL_FLAG_COMBAT;

    // Fast path: direct bucket traversal on real SpatialHashGrid with O(1) cell pruning
    if (grid instanceof SpatialHashGrid) {
        const invCell = grid.invCellSize;
        const minCol = Math.max(0, Math.floor((myX - searchRadius) * invCell));
        const maxCol = Math.min(grid.cols - 1, Math.floor((myX + searchRadius) * invCell));
        const minRow = Math.max(0, Math.floor((myY - searchRadius) * invCell));
        const maxRow = Math.min(grid.rows - 1, Math.floor((myY + searchRadius) * invCell));

        const head = grid.head;
        const next = grid.next;
        const posX = grid.posX;
        const posY = grid.posY;
        const cols = grid.cols;
        const useMeta = grid.hasTypedMetadata;
        const cellFlags = grid.cellFlags;
        const cellCombatFactionMask = grid.cellCombatFactionMask;
        const entityFlags = grid.entityFlags;
        const entityFaction = grid.entityFaction;

        let targetEnemy = -1;
        let targetScore = -Infinity;
        let closestThreatId = -1;
        let closestThreatDistSq = searchRadiusSq;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                const cellIdx = rowOffset + c;
                let neighborId = head[cellIdx];
                if (neighborId === -1) continue;

                if (useMeta) {
                    if ((cellFlags[cellIdx] & requiredFlags) !== requiredFlags) continue;
                    if ((cellCombatFactionMask[cellIdx] & hostileMask) === 0) continue;
                }

                while (neighborId !== -1) {
                    if (neighborId !== attackerId) {
                        if (useMeta) {
                            if ((entityFlags[neighborId] & requiredFlags) !== requiredFlags) {
                                neighborId = next[neighborId];
                                continue;
                            }
                            const ef = entityFaction[neighborId];
                            const fBit = (ef >= 0 && ef <= 3) ? (1 << ef) : (1 << 4);
                            if ((hostileMask & fBit) === 0) {
                                neighborId = next[neighborId];
                                continue;
                            }
                        }

                        const nFac = Faction[neighborId];
                        if (nFac !== myFaction && nFac !== 3 &&
                            !(napActive && ((myFaction === 0 && nFac === 1) || (myFaction === 1 && nFac === 0))) &&
                            Combat.hp[neighborId] > 0 &&
                            (Masks[neighborId] & ComponentMask.Combat) !== 0 &&
                            UnitLayer[neighborId] === myLayer &&
                            GarrisonedIn[neighborId] === -1) {
                            const nType = UnitType[neighborId];
                            if (nType !== 3 && nType !== 14 && nType !== 55) {
                                const dx = myX - posX[neighborId];
                                const dy = myY - posY[neighborId];
                                const distSq = dx * dx + dy * dy;

                                if (distSq <= searchRadiusSq &&
                                    !(myFaction === 2 && distSq > 62500) &&
                                    !(isFlyingType(nType) && !amIFlyer && !amIRanged) &&
                                    (!isSiegeWeapon || isBuildingType(nType))) {
                                    if (wantsKiteCheck) {
                                        if (distSq < closestThreatDistSq) {
                                            closestThreatDistSq = distSq;
                                            closestThreatId = neighborId;
                                        }
                                    } else {
                                        const score = computeSmartTargetScore(
                                            myType,
                                            nType,
                                            Combat.hp[neighborId],
                                            Combat.maxHp[neighborId] || 1,
                                            distSq,
                                            isHeroTargetType(nType),
                                            isCasterOrHealerType(nType)
                                        );
                                        if (score > targetScore) {
                                            targetScore = score;
                                            targetEnemy = neighborId;
                                        }
                                    }
                                }
                            }
                        }
                    }
                    neighborId = next[neighborId];
                }
            }
        }

        out.targetEnemy = targetEnemy;
        out.targetScore = targetScore;
        out.closestThreatId = closestThreatId;
        out.closestThreatDistSq = closestThreatDistSq;
        return;
    }

    // Fallback path for minimal unit-test mock grids
    const targetBuf = acquireQueryBuffer();
    try {
        const nCount = queryGridInto(grid, myX, myY, searchRadius, targetBuf);
        for (let ni = 0; ni < nCount; ni++) {
            const neighborId = targetBuf[ni];
            if (neighborId === attackerId) continue;
            const nFac = Faction[neighborId];
            if (nFac === myFaction || nFac === 3) continue;
            if (Combat.hp[neighborId] <= 0 || (Masks[neighborId] & ComponentMask.Combat) === 0) continue;
            if (UnitLayer[neighborId] !== myLayer) continue;
            const nType = UnitType[neighborId];
            if (nType === 3 || nType === 14 || nType === 55) continue;
            if (napActive && ((myFaction === 0 && nFac === 1) || (myFaction === 1 && nFac === 0))) continue;
            if (GarrisonedIn[neighborId] !== -1) continue;

            const dx = myX - Transform.x[neighborId];
            const dy = myY - Transform.y[neighborId];
            const distSq = dx * dx + dy * dy;
            if (distSq > searchRadiusSq) continue;

            if (myFaction === 2 && distSq > 62500) continue;
            if (isFlyingType(nType) && !amIFlyer && !amIRanged) continue;
            if (isSiegeWeapon && !isBuildingType(nType)) continue;

            if (wantsKiteCheck) {
                if (distSq < out.closestThreatDistSq) {
                    out.closestThreatDistSq = distSq;
                    out.closestThreatId = neighborId;
                }
                continue;
            }

            const score = computeSmartTargetScore(
                myType,
                nType,
                Combat.hp[neighborId],
                Combat.maxHp[neighborId] || 1,
                distSq,
                isHeroTargetType(nType),
                isCasterOrHealerType(nType)
            );
            if (score > out.targetScore) {
                out.targetScore = score;
                out.targetEnemy = neighborId;
            }
        }
    } finally {
        releaseQueryBuffer();
    }
}

/**
 * Spatial-hash-partitioned projectile-to-unit collision check.
 * Queries only the 1–4 cells overlapping the projectile's impact circle and skips empty or
 * same-faction buckets in O(1) without allocating arrays or closures.
 */
export function findProjectileImpactTarget(
    grid: SpatialGridLike,
    projId: number,
    px: number,
    py: number,
    projFaction: number,
    hitRadius: number = 6
): number {
    const hitRadiusSq = hitRadius * hitRadius;
    const enemyMask = getEnemyFactionMask(projFaction);

    if (grid instanceof SpatialHashGrid) {
        const invCell = grid.invCellSize;
        const minCol = Math.max(0, Math.floor((px - hitRadius) * invCell));
        const maxCol = Math.min(grid.cols - 1, Math.floor((px + hitRadius) * invCell));
        const minRow = Math.max(0, Math.floor((py - hitRadius) * invCell));
        const maxRow = Math.min(grid.rows - 1, Math.floor((py + hitRadius) * invCell));

        const head = grid.head;
        const next = grid.next;
        const posX = grid.posX;
        const posY = grid.posY;
        const cols = grid.cols;
        const useMeta = grid.hasTypedMetadata;
        const cellFlags = grid.cellFlags;
        const cellCombatFactionMask = grid.cellCombatFactionMask;
        const entityFlags = grid.entityFlags;
        const entityFaction = grid.entityFaction;

        for (let r = minRow; r <= maxRow; r++) {
            const rowOffset = r * cols;
            for (let c = minCol; c <= maxCol; c++) {
                const cellIdx = rowOffset + c;
                let neighborId = head[cellIdx];
                if (neighborId === -1) continue;

                if (useMeta) {
                    if ((cellFlags[cellIdx] & SPATIAL_FLAG_COMBAT) === 0) continue;
                    if ((cellCombatFactionMask[cellIdx] & enemyMask) === 0) continue;
                }

                while (neighborId !== -1) {
                    if (neighborId !== projId) {
                        if (useMeta) {
                            if ((entityFlags[neighborId] & SPATIAL_FLAG_COMBAT) === 0) {
                                neighborId = next[neighborId];
                                continue;
                            }
                            const ef = entityFaction[neighborId];
                            const fBit = (ef >= 0 && ef <= 3) ? (1 << ef) : (1 << 4);
                            if ((enemyMask & fBit) === 0) {
                                neighborId = next[neighborId];
                                continue;
                            }
                        }

                        if ((Masks[neighborId] & ComponentMask.Combat) !== 0 &&
                            Faction[neighborId] !== projFaction &&
                            Combat.hp[neighborId] > 0 &&
                            UnitType[neighborId] !== 3 &&
                            UnitType[neighborId] !== 14) {
                            const dx = px - posX[neighborId];
                            const dy = py - posY[neighborId];
                            if (dx * dx + dy * dy < hitRadiusSq) {
                                return neighborId;
                            }
                        }
                    }
                    neighborId = next[neighborId];
                }
            }
        }
        return -1;
    }

    // Fallback for minimal mock grids
    const buf = acquireQueryBuffer();
    try {
        const count = queryGridInto(grid, px, py, hitRadius, buf);
        for (let k = 0; k < count; k++) {
            const neighborId = buf[k];
            if (neighborId !== projId &&
                (Masks[neighborId] & ComponentMask.Combat) !== 0 &&
                Faction[neighborId] !== projFaction &&
                Combat.hp[neighborId] > 0 &&
                UnitType[neighborId] !== 3 &&
                UnitType[neighborId] !== 14) {
                const dx = px - Transform.x[neighborId];
                const dy = py - Transform.y[neighborId];
                if (dx * dx + dy * dy < hitRadiusSq) {
                    return neighborId;
                }
            }
        }
    } finally {
        releaseQueryBuffer();
    }
    return -1;
}

/** Exact circular spatial query for alive combat enemies (all factions except `myFaction`). */
export function queryCombatEnemiesInRadius(
    grid: SpatialGridLike,
    x: number,
    y: number,
    radius: number,
    myFaction: number,
    out: Int32Array
): number {
    return queryGridCircleInto(grid, x, y, radius, out, SPATIAL_FLAG_COMBAT, getEnemyFactionMask(myFaction));
}

/** Exact circular spatial query for alive combat allies of `myFaction`. */
export function queryCombatAlliesInRadius(
    grid: SpatialGridLike,
    x: number,
    y: number,
    radius: number,
    myFaction: number,
    out: Int32Array
): number {
    return queryGridCircleInto(grid, x, y, radius, out, SPATIAL_FLAG_COMBAT, getAllyFactionMask(myFaction));
}

/** Exact circular spatial query for alive combat entities matching `factionMask` (0 = any faction). */
export function queryCombatUnitsInRadius(
    grid: SpatialGridLike,
    x: number,
    y: number,
    radius: number,
    out: Int32Array,
    factionMask: number = 0
): number {
    return queryGridCircleInto(grid, x, y, radius, out, SPATIAL_FLAG_COMBAT, factionMask);
}

/** Exact circular spatial query for corpses (UnitType 38), skipping non-corpse cells in O(1). */
export function queryCorpsesInRadius(
    grid: SpatialGridLike,
    x: number,
    y: number,
    radius: number,
    out: Int32Array
): number {
    return queryGridCircleInto(grid, x, y, radius, out, SPATIAL_FLAG_CORPSE, 0);
}
