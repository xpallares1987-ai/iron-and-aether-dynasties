/**
 * Per-faction resource pools. Faction 0 pays from resources/wood/stone/food;
 * any other faction pays from the ai* pools (the guest in multiplayer, the AI otherwise).
 * Pure functions so the rules can be tested without a Game instance.
 */

/** A resource cost; missing fields count as 0. */
export interface ResourceCost { gold?: number; wood?: number; stone?: number; food?: number; }

/** The fields of Game that hold both factions' pools. */
export interface ResourcePoolHolder {
    resources: number; wood: number; stone: number; food: number;
    aiResources: number; aiWood: number; aiStone: number; aiFood: number;
}

function amounts(cost: ResourceCost): [number, number, number, number] {
    return [cost.gold ?? 0, cost.wood ?? 0, cost.stone ?? 0, cost.food ?? 0];
}

export function canAffordFor(p: ResourcePoolHolder, faction: number, cost: ResourceCost): boolean {
    const [g, w, s, f] = amounts(cost);
    if (faction === 0) return p.resources >= g && p.wood >= w && p.stone >= s && p.food >= f;
    return p.aiResources >= g && p.aiWood >= w && p.aiStone >= s && p.aiFood >= f;
}

/** Charges the faction's pool if it can pay the whole cost; otherwise charges nothing. */
export function spendFor(p: ResourcePoolHolder, faction: number, cost: ResourceCost): boolean {
    if (!canAffordFor(p, faction, cost)) return false;
    const [g, w, s, f] = amounts(cost);
    if (faction === 0) { p.resources -= g; p.wood -= w; p.stone -= s; p.food -= f; }
    else { p.aiResources -= g; p.aiWood -= w; p.aiStone -= s; p.aiFood -= f; }
    return true;
}

/** Credits the faction's pool. */
export function refundFor(p: ResourcePoolHolder, faction: number, cost: ResourceCost): void {
    const [g, w, s, f] = amounts(cost);
    if (faction === 0) { p.resources += g; p.wood += w; p.stone += s; p.food += f; }
    else { p.aiResources += g; p.aiWood += w; p.aiStone += s; p.aiFood += f; }
}
