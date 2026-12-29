import { describe, it, expect, beforeEach } from 'vitest';
import { TileType } from '../../map/MapGenerator';
import {
    carveRiverFords,
    computeHighGroundModifiers,
    ELEVATION_HIGH,
    ELEVATION_LOW,
    ELEVATION_PLAINS,
    generateElevationMap,
    getElevationAtWorld,
} from '../../map/TerrainTactics';
import {
    getCoreAbilityAttackCooldownScale,
    getCoreAbilityDamageMultiplier,
    getCoreAbilityDamageTakenScale,
    getCoreAbilityForUnitType,
    getCoreAbilityRingVisual,
    getCoreAbilitySpeedMultiplier,
    isCoreAbilityAutoCast,
    resetUnitAbilityState,
    toggleCoreAbilityAutoCast,
    triggerCoreAbility,
    updateCoreUnitAbilities,
} from '../../combat/UnitAbilities';
import { getFactionObjectiveBonuses, SKIRMISH_OBJECTIVES } from '../../world/SkirmishObjectives';
import {
    ensureNodeReserves,
    findNearestActiveNode,
    getNodeDepletionStage,
    harvestFromNode,
    planWorkerRebalance,
    type ResourceNode,
} from '../../economy/ResourceNodes';
import { computeUpkeepStatus, getHousingSupplyForUnitType } from '../../economy/SupplyUpkeep';
import { computeColumnToLineFanOut, computeDefensiveKiteVector } from '../../ecs/systems/SteeringHelpers';
import { computeSmartTargetScore } from '../../combat/TargetingSystem';
import {
    computeAsymmetricAttackMultiplier,
    computeAsymmetricDefenseMultiplier,
    computeAsymmetricSpeedMultiplier,
    computePassiveRegenPerSec,
    computePillageGold,
    decayWarbandMomentum,
    FACTION_IDENTITIES,
    recordOrcCombatMomentum,
    resetFactionAsymmetryState,
} from '../../combat/FactionAsymmetry';
import { getVisibleTechNodesForFaction, isTechResearched } from '../../ui/modals/TechTreeModal';
import { createTechState, recordResearch } from '../../combat/TechState';
import { Combat, ComponentMask, Faction, Masks, SacredSiteState, Transform, UnitType } from '../../ecs/Components';
import { calculateDamage } from '../../combat/DamageCalculator';

describe('5-Pillar Upgrades: Gameplay, Resources, Movement, Factions & Tech', () => {
    beforeEach(() => {
        resetUnitAbilityState();
        resetFactionAsymmetryState();
        SacredSiteState.controllingFaction.fill(-1);
    });

    describe('Pillar 1: High-Ground Tactics, Core Unit Abilities & Skirmish Objectives', () => {
        it('generates deterministic high-ground ridges and carves passable river fords', () => {
            const cols = 60;
            const rows = 60;
            const grid: TileType[][] = Array.from({ length: cols }, (_, c) =>
                Array.from({ length: rows }, () => (c >= 28 && c <= 31 ? TileType.Water : TileType.Grass))
            );

            const fords = carveRiverFords(grid, cols, rows, 20);
            expect(fords.length).toBeGreaterThanOrEqual(3);
            expect(grid[29][fords[0].row]).toBe(TileType.Sand);

            const elev = generateElevationMap(grid, cols, rows, 42);
            expect(elev.length).toBe(cols * rows);
            // Spawn corners remain flat plains
            expect(getElevationAtWorld(elev, cols, rows, 20, 100, 100)).toBe(ELEVATION_PLAINS);
            // Unforded river water sits at lowland 0
            expect(getElevationAtWorld(elev, cols, rows, 20, 29 * 20 + 5, 5 * 20 + 5)).toBe(ELEVATION_LOW);
            // Mid-map ridges exist
            let highTiles = 0;
            for (let i = 0; i < elev.length; i++) if (elev[i] === ELEVATION_HIGH) highTiles++;
            expect(highTiles).toBeGreaterThan(20);
        });

        it('applies high-ground damage & vision advantage and uphill penalty', () => {
            const highRanged = computeHighGroundModifiers(ELEVATION_HIGH, ELEVATION_PLAINS, true);
            expect(highRanged.damageMultiplier).toBeCloseTo(1.18, 2);
            expect(highRanged.visionMultiplier).toBeCloseTo(1.25, 2);
            expect(highRanged.isHighGround).toBe(true);

            const uphillRanged = computeHighGroundModifiers(ELEVATION_PLAINS, ELEVATION_HIGH, true);
            expect(uphillRanged.damageMultiplier).toBeCloseTo(0.88, 2);
            expect(uphillRanged.isUphillPenalty).toBe(true);

            // Integration check through DamageCalculator
            UnitType[10] = 4; // Archer
            UnitType[11] = 2; // Footman
            Faction[10] = 0;
            Faction[11] = 1;
            Transform.x[10] = 200; Transform.y[10] = 200;
            Transform.x[11] = 300; Transform.y[11] = 200;
            const flatDmg = calculateDamage(20, 1, 0, 11, 10, { getElevation: () => ELEVATION_PLAINS });
            const ridgeDmg = calculateDamage(20, 1, 0, 11, 10, {
                getElevation: (x) => (x < 250 ? ELEVATION_HIGH : ELEVATION_PLAINS),
            });
            expect(ridgeDmg).toBeGreaterThan(flatDmg * 1.15);
        });

        it('triggers core unit active abilities (Shield Wall, Volley, Cavalry Charge) with auto-cast and cooldown rings', () => {
            // Infantry Shield Wall
            UnitType[1] = 2;
            expect(getCoreAbilityForUnitType(2)?.id).toBe('shield_wall');
            expect(isCoreAbilityAutoCast(1)).toBe(true);
            expect(toggleCoreAbilityAutoCast(1)).toBe(false);
            const sw = triggerCoreAbility(1);
            expect(sw?.id).toBe('shield_wall');
            expect(getCoreAbilityDamageTakenScale(1)).toBeCloseTo(0.65, 2);
            expect(getCoreAbilitySpeedMultiplier(1)).toBeLessThan(1.0);
            expect(getCoreAbilityRingVisual(1)?.activeRatio).toBeGreaterThan(0.9);

            // Archer Volley
            UnitType[2] = 4;
            expect(triggerCoreAbility(2)?.id).toBe('volley');
            expect(getCoreAbilityAttackCooldownScale(2)).toBeLessThan(0.75);
            expect(getCoreAbilityDamageMultiplier(2)).toBeGreaterThan(1.1);

            // Cavalry Charge auto-cast in combat
            UnitType[3] = 8;
            Masks[3] = ComponentMask.Combat;
            Faction[3] = 0;
            Combat.hp[3] = 100;
            Combat.maxHp[3] = 100;
            Combat.attackCooldown[3] = 0.5;
            let triggeredName = '';
            updateCoreUnitAbilities(0.1, [3], 1, (_id, def) => { triggeredName = def.name; });
            expect(triggeredName).toBe('Cavalry Charge');
            expect(getCoreAbilitySpeedMultiplier(3)).toBeCloseTo(1.45, 2);
            expect(getCoreAbilityDamageMultiplier(3)).toBeCloseTo(1.35, 2);
        });

        it('aggregates capturable skirmish objective buffs (Aether Shrine, Supply Depot, War Relic Tower)', () => {
            expect(SKIRMISH_OBJECTIVES).toHaveLength(3);
            SacredSiteState.controllingFaction[0] = 0; // Aether Shrine
            SacredSiteState.controllingFaction[1] = 0; // Supply Depot
            SacredSiteState.controllingFaction[2] = 1; // War Relic Tower

            const p0 = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 0);
            expect(p0.heldCount).toBe(2);
            expect(p0.favorPerSec).toBeCloseTo(3.0, 2);
            expect(p0.goldPerSec).toBeCloseTo(2.5, 2);
            expect(p0.popCapBonus).toBe(6);

            const p1 = getFactionObjectiveBonuses(SacredSiteState.controllingFaction, 1);
            expect(p1.heldCount).toBe(1);
            expect(p1.damageMultiplier).toBeCloseTo(1.12, 2);
        });
    });

    describe('Pillar 2: Depletable Resource Nodes, Worker Rebalance & Supply Upkeep', () => {
        it('depletes finite nodes with low-reserve alerts and finds nearest active expansion', () => {
            const nodes: ResourceNode[] = [
                { x: 100, y: 100, amount: 100, maxAmount: 400 },
                { x: 500, y: 100, amount: 400, maxAmount: 400 },
            ];
            ensureNodeReserves(nodes, 'gold');

            // Drop from 25% -> below 25% triggers low alert
            const lowRes = harvestFromNode({ x: 0, y: 0, amount: 105, maxAmount: 400 }, 'gold', 10);
            expect(lowRes.justCrossedLow).toBe(true);
            expect(lowRes.stage).toBe('low');

            // Fully deplete node 0
            const depRes = harvestFromNode(nodes[0], 'gold', 150);
            expect(depRes.harvested).toBe(100);
            expect(depRes.justDepleted).toBe(true);
            expect(getNodeDepletionStage(nodes[0], 'gold')).toBe('depleted');

            const next = findNearestActiveNode(nodes, nodes[0].x, nodes[0].y, nodes[0]);
            expect(next).toBe(nodes[1]);
        });

        it('redistributes idle and oversaturated workers cleanly across active nodes', () => {
            const goldNodes: ResourceNode[] = [{ x: 100, y: 100, amount: 1000, maxAmount: 1000 }];
            const treeNodes: ResourceNode[] = [{ x: 200, y: 100, amount: 1000, maxAmount: 1000 }];
            const stoneNodes: ResourceNode[] = [{ x: 300, y: 100, amount: 1000, maxAmount: 1000 }];

            // 8 workers stacked on Gold (oversaturated > 6) + 1 idle worker
            const workers = [
                ...Array.from({ length: 8 }, (_, idx) => ({ id: idx + 1, x: 105, y: 105, workerState: 0, isMoving: false })),
                { id: 9, x: 150, y: 120, workerState: 7, isMoving: false },
            ];

            const plan = planWorkerRebalance(workers, goldNodes, treeNodes, stoneNodes, 6);
            expect(plan.length).toBeGreaterThanOrEqual(3); // 2 overflow + 1 idle moved to Wood/Stone
            expect(plan.some(p => p.targetKind === 'wood')).toBe(true);
            expect(plan.some(p => p.targetKind === 'stone')).toBe(true);
        });

        it('computes housing supply bonuses and tiered upkeep status', () => {
            expect(getHousingSupplyForUnitType(5)).toBe(16);  // Town Hall T1
            expect(getHousingSupplyForUnitType(75)).toBe(24); // Keep T2
            expect(getHousingSupplyForUnitType(10)).toBe(34); // Castle T3
            expect(getHousingSupplyForUnitType(9)).toBe(10);  // Farm / Housing

            const none = computeUpkeepStatus(20, 50);
            expect(none.tier).toBe('none');
            expect(none.incomeMultiplier).toBe(1.0);
            expect(none.isSupplyBlocked).toBe(false);

            const low = computeUpkeepStatus(50, 50);
            expect(low.tier).toBe('low');
            expect(low.incomeMultiplier).toBe(0.85);
            expect(low.isSupplyBlocked).toBe(true);

            const high = computeUpkeepStatus(70, 90);
            expect(high.tier).toBe('high');
            expect(high.incomeMultiplier).toBe(0.70);
        });
    });

    describe('Pillar 3: Boids Fan-Out, Defensive Ranged Kiting & Smart Targeting', () => {
        it('fans crowded columns perpendicular to march direction and kites close threats on defensive stance', () => {
            const fanA = computeColumnToLineFanOut(100, 100, 60, 0, 100, 100, 4, 2, true, 70);
            const fanB = computeColumnToLineFanOut(100, 100, 60, 0, 100, 100, 4, 3, true, 70);
            expect(Math.abs(fanA.y)).toBeGreaterThan(10);
            expect(Math.sign(fanA.y)).toBe(-Math.sign(fanB.y));

            const kite = computeDefensiveKiteVector(100, 100, 140, 100, 150, 0.45, 1, 2);
            expect(kite).not.toBeNull();
            expect(kite!.x).toBeLessThan(0); // Steps backward away from enemy on the right

            // Ready to fire (cooldown 0) => hold and shoot rather than kiting
            expect(computeDefensiveKiteVector(100, 100, 140, 100, 150, 0, 1, 2)).toBeNull();
        });

        it('prioritizes low-HP combat threats over walls for standard units', () => {
            const wallScore = computeSmartTargetScore(2, 11, 200, 500, 2500, false, false);
            const lowHpArcher = computeSmartTargetScore(2, 4, 15, 100, 4000, false, false);
            const healthyEnemyHero = computeSmartTargetScore(2, 21, 300, 300, 4500, true, false);
            expect(lowHpArcher).toBeGreaterThan(wallScore);
            expect(healthyEnemyHero).toBeGreaterThan(wallScore);
        });
    });

    describe('Pillar 4: Asymmetric Factions & Interactive Tech Tree', () => {
        it('evaluates asymmetric bonuses across Humans, Orcs, Undead, and Night Elves', () => {
            expect(Object.keys(FACTION_IDENTITIES)).toEqual(['Humans', 'Orcs', 'Undead', 'NightElves']);

            // Humans: Dirt road speed & bastion armor near friendly buildings
            expect(computeAsymmetricSpeedMultiplier({ factionName: 'Humans', tile: TileType.Dirt, onBlight: false, isNight: false })).toBeGreaterThan(1.1);
            expect(computeAsymmetricDefenseMultiplier({ factionName: 'Humans', factionIndex: 0, nearFriendlyBuilding: true, onBlight: false, inBrush: false, isNight: false })).toBeLessThan(0.9);

            // Orcs: Pillage gold & stacking Warband Momentum
            expect(computePillageGold('Orcs', true, 12)).toBe(4);
            recordOrcCombatMomentum(0, 0.5);
            expect(computeAsymmetricAttackMultiplier({ factionName: 'Orcs', factionIndex: 0, nearFriendlyBuilding: false, onBlight: false, inBrush: false, isNight: false })).toBeGreaterThan(1.1);
            decayWarbandMomentum(10);
            expect(computeAsymmetricAttackMultiplier({ factionName: 'Orcs', factionIndex: 0, nearFriendlyBuilding: false, onBlight: false, inBrush: false, isNight: false })).toBeCloseTo(1.0, 2);

            // Undead: Blight passive regen & combat empowerment
            expect(computePassiveRegenPerSec('Undead', false, true, false)).toBeGreaterThan(4);
            expect(computeAsymmetricAttackMultiplier({ factionName: 'Undead', factionIndex: 1, nearFriendlyBuilding: false, onBlight: true, inBrush: false, isNight: false })).toBeGreaterThan(1.05);

            // Night Elves: Living structure night repair & Shadowmeld nocturnal ambush/evasion
            expect(computePassiveRegenPerSec('NightElves', true, false, true)).toBeGreaterThan(5);
            expect(computeAsymmetricAttackMultiplier({ factionName: 'NightElves', factionIndex: 0, nearFriendlyBuilding: false, onBlight: false, inBrush: false, isNight: true })).toBeGreaterThan(1.1);
            expect(computeAsymmetricDefenseMultiplier({ factionName: 'NightElves', factionIndex: 0, nearFriendlyBuilding: false, onBlight: false, inBrush: true, isNight: false })).toBeLessThan(0.9);
        });

        it('filters interactive Tech Tree nodes by faction and tracks researched state', () => {
            const humanNodes = getVisibleTechNodesForFaction('Humans');
            const orcNodes = getVisibleTechNodesForFaction('Orcs');
            expect(humanNodes.some(n => n.id === 'HumanLongbows')).toBe(true);
            expect(humanNodes.some(n => n.id === 'OrcCleave')).toBe(false);
            expect(orcNodes.some(n => n.id === 'OrcCleave')).toBe(true);

            const st = createTechState();
            expect(isTechResearched(st, 'ArrowSlits')).toBe(false);
            recordResearch(st, 'ArrowSlits');
            expect(isTechResearched(st, 'ArrowSlits')).toBe(true);
        });
    });
});
