export interface Vec2 {
    x: number;
    y: number;
}

/**
 * Computes a perpendicular column-to-line arrival/flanking spread vector so
 * bunched armies fan out into clean firing arcs instead of piling up at chokepoints.
 */
export function computeColumnToLineFanOut(
    myX: number,
    myY: number,
    desiredVx: number,
    desiredVy: number,
    cohX: number,
    cohY: number,
    neighborCount: number,
    entityId: number,
    isRanged: boolean,
    unitSpeed: number,
    out?: Vec2
): Vec2 {
    const res = out ?? { x: 0, y: 0 };
    if (neighborCount < 2) {
        res.x = 0;
        res.y = 0;
        return res;
    }
    const dLen = Math.hypot(desiredVx, desiredVy);
    if (dLen < 1) {
        res.x = 0;
        res.y = 0;
        return res;
    }

    // Unit forward direction and perpendicular lateral axis
    const fx = desiredVx / dLen;
    const fy = desiredVy / dLen;
    const px = -fy;
    const py = fx;

    // Project offset from local ally center-of-mass onto perpendicular axis
    const relX = myX - cohX;
    const relY = myY - cohY;
    let lateral = relX * px + relY * py;

    // Deterministic tie-breaker when stacked dead-center on the column axis
    if (Math.abs(lateral) < 3) {
        lateral = (entityId & 1) === 0 ? 1 : -1;
    } else {
        lateral = lateral > 0 ? 1 : -1;
    }

    // Ranged squads fan slightly wider to maximize clean firing arcs
    const crowdFactor = Math.min(1.0, (neighborCount - 1) / 4);
    const strength = unitSpeed * (isRanged ? 0.42 : 0.30) * crowdFactor;
    res.x = px * lateral * strength;
    res.y = py * lateral * strength;
    return res;
}

/**
 * Computes a smooth stutter-step kite vector for ranged units when a threat closes in.
 * Active on both Aggressive (0) and Defensive/Hold-distance (1) stances during attack cooldown.
 */
export function computeDefensiveKiteVector(
    myX: number,
    myY: number,
    enemyX: number,
    enemyY: number,
    attackRange: number,
    attackCooldown: number,
    stance: number,
    entityId: number,
    out?: Vec2
): Vec2 | null {
    if (attackRange <= 65) return null; // Melee units do not kite
    if (stance === 2) return null;      // Passive stance does not engage/kite
    if (attackCooldown <= 0.15) return null; // Ready to fire — stand and shoot!

    const dx = myX - enemyX;
    const dy = myY - enemyY;
    const kiteThreshold = stance === 1 ? attackRange * 0.72 : attackRange * 0.56;
    const distSq = dx * dx + dy * dy;
    if (distSq <= 0.000001 || distSq >= kiteThreshold * kiteThreshold) return null;

    const dist = Math.sqrt(distSq);
    // Blend direct retreat away from threat with slight perpendicular weave
    const rx = dx / dist;
    const ry = dy / dist;
    const weaveSign = (entityId & 1) === 0 ? 0.22 : -0.22;
    const wx = rx - ry * weaveSign;
    const wy = ry + rx * weaveSign;
    const wLen = Math.hypot(wx, wy) || 1;
    const res = out ?? { x: 0, y: 0 };
    res.x = wx / wLen;
    res.y = wy / wLen;
    return res;
}
