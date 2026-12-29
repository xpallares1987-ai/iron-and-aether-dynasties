import { describe, it, expect, beforeEach } from 'vitest';
import {
    classifyUnitThreatRole,
    computeCounterStructurePlan,
    computeCounterUnitPlan,
    pickBarracksUnitFromPlan,
    type EnemyThreatProfile,
} from '../AICounterPlanner';
import {
    selectObjectiveRaidTarget,
    updateObjectiveRaidSquad,
    type ObjectiveSiteStatus,
} from '../AIObjectiveRaider';
import {
    evaluateHeroRetreatState,
    findNearestSafeAnchor,
} from '../AIHeroTactics';
import { AIDirector } from '../AIDirector';
import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    Masks,
    Squad,
    SquadTargetX,
    SquadTargetY,
    Transform,
    UnitType,
} from '../../ecs/Components';

function emptyThreat(overrides: Partial<EnemyThreatProfile> = {}): EnemyThreatProfile {
    return {
        melee: 0,
        ranged: 0,
        cavalry: 0,
        flyers: 0,
        siege: 0,
        casters: 0,
        towers: 0,
        walls: 0,
        heroes: 0,
        totalCombatUnits: 0,
        enemyNearBase: false,
        enemyNearBaseCount: 0,
        ...overrides,
    };
}

describe('AICounterPlanner reactive counter-units and counter-structures', () => {
    it('classifies cavalry, ranged, flyers, siege, towers, and walls accurately', () => {
        expect(classifyUnitThreatRole(8)).toBe('cavalry');
        expect(classifyUnitThreatRole(2)).toBe('ranged');
        expect(classifyUnitThreatRole(48)).toBe('flyer');
        expect(classifyUnitThreatRole(0, true)).toBe('flyer');
        expect(classifyUnitThreatRole(26)).toBe('siege');
        expect(classifyUnitThreatRole(4)).toBe('tower');
        expect(classifyUnitThreatRole(24)).toBe('wall');
    });

    it('pivots heavily to Pikemen against cavalry armies on Hard/Brutal while staying mild on Easy', () => {
        const cavThreat = emptyThreat({ cavalry: 6, melee: 2, totalCombatUnits: 8 });
        const hardPlan = computeCounterUnitPlan(cavThreat, 'Hard', 'balanced');
        const easyPlan = computeCounterUnitPlan(cavThreat, 'Easy', 'balanced');

        expect(hardPlan.focus).toBe('Anti-Cavalry');
        expect(hardPlan.weights.Pikeman).toBeGreaterThan(0.35);
        expect(hardPlan.weights.Pikeman).toBeGreaterThan(easyPlan.weights.Pikeman);
        expect(easyPlan.focus).toBe('Balanced');
    });

    it('pivots to Archers against flyers and Cavalry against ranged armies', () => {
        const airThreat = emptyThreat({ flyers: 4, melee: 2, totalCombatUnits: 6 });
        const airPlan = computeCounterUnitPlan(airThreat, 'Brutal', 'balanced');
        expect(airPlan.focus).toBe('Anti-Air');
        expect(airPlan.weights.Archer).toBeGreaterThan(0.45);

        const rangedThreat = emptyThreat({ ranged: 7, melee: 2, totalCombatUnits: 9 });
        const rangedPlan = computeCounterUnitPlan(rangedThreat, 'Hard', 'rusher');
        expect(rangedPlan.focus).toBe('Skirmish Counter');
        expect(rangedPlan.weights.Cavalry).toBeGreaterThan(0.33);
    });

    it('triggers early Siege Workshop and Battering Ram preference against fortified turtle bases', () => {
        const turtleThreat = emptyThreat({ towers: 3, walls: 4, melee: 3, totalCombatUnits: 3 });
        const unitPlan = computeCounterUnitPlan(turtleThreat, 'Hard', 'balanced');
        const structPlan = computeCounterStructurePlan(turtleThreat, 'Hard', 'balanced', 1);

        expect(unitPlan.focus).toBe('Siege Breaker');
        expect(unitPlan.preferSiegeRam).toBe(true);
        expect(structPlan.earlySiegeWorkshop).toBe(true);
        expect(structPlan.earlyAirBuilding).toBe(true);
        expect(structPlan.priorityBuilding).toBe('SiegeWorkshop');
    });

    it('picks valid barracks units deterministically across roll [0, 1)', () => {
        const plan = computeCounterUnitPlan(
            emptyThreat({ cavalry: 5, totalCombatUnits: 6 }),
            'Brutal',
            'balanced'
        );
        const picks = new Set([0.0, 0.25, 0.5, 0.75, 0.99].map(r => pickBarracksUnitFromPlan(plan, r)));
        expect(picks.size).toBeGreaterThanOrEqual(3);
    });
});

describe('AIObjectiveRaider skirmish objective selection and squad dispatch', () => {
    const sampleSites: ObjectiveSiteStatus[] = [
        { index: 0, x: 900, y: 900, controllingFaction: -1, capturingFaction: -1, captureProgress: 0 },
        { index: 1, x: 2048, y: 1536, controllingFaction: -1, capturingFaction: -1, captureProgress: 0 },
        { index: 2, x: 3100, y: 2200, controllingFaction: -1, capturingFaction: -1, captureProgress: 0 },
    ];

    beforeEach(() => {
        while (ActiveEntities.count > 0) {
            ActiveEntities.remove(ActiveEntities.dense[0]);
        }
        Masks.fill(0);
    });

    it('suppresses objective raids when home base is under attack or army is too small', () => {
        const underAttack = selectObjectiveRaidTarget({
            sites: sampleSites,
            myFactionId: 1,
            enemyFactionId: 0,
            myBaseX: 3500,
            myBaseY: 2600,
            difficulty: 'Hard',
            personality: 'rusher',
            baseUnderAttack: true,
            availableArmyCount: 12,
        });
        expect(underAttack).toBeNull();

        const tinyArmy = selectObjectiveRaidTarget({
            sites: sampleSites,
            myFactionId: 1,
            enemyFactionId: 0,
            myBaseX: 3500,
            myBaseY: 2600,
            difficulty: 'Medium',
            personality: 'balanced',
            baseUnderAttack: false,
            availableArmyCount: 2,
        });
        expect(tinyArmy).toBeNull();
    });

    it('applies personality affinity (Boomer prefers Depot, Rusher prefers Relic) when equidistant', () => {
        const equidistant: ObjectiveSiteStatus[] = [
            { index: 0, x: 1500, y: 1000, controllingFaction: -1, capturingFaction: -1, captureProgress: 0 },
            { index: 1, x: 1500, y: 1000, controllingFaction: -1, capturingFaction: -1, captureProgress: 0 },
            { index: 2, x: 1500, y: 1000, controllingFaction: -1, capturingFaction: -1, captureProgress: 0 },
        ];

        const boomerTarget = selectObjectiveRaidTarget({
            sites: equidistant,
            myFactionId: 1,
            enemyFactionId: 0,
            myBaseX: 2000,
            myBaseY: 1000,
            difficulty: 'Hard',
            personality: 'boomer',
            baseUnderAttack: false,
            availableArmyCount: 8,
        });
        const rusherTarget = selectObjectiveRaidTarget({
            sites: equidistant,
            myFactionId: 1,
            enemyFactionId: 0,
            myBaseX: 2000,
            myBaseY: 1000,
            difficulty: 'Hard',
            personality: 'rusher',
            baseUnderAttack: false,
            availableArmyCount: 8,
        });

        expect(boomerTarget?.siteIndex).toBe(1); // Supply Depot
        expect(rusherTarget?.siteIndex).toBe(2); // War Relic Tower
    });

    it('assigns nearest eligible combat units to objectiveSquadId and releases them when base is threatened', () => {
        const unitIds: number[] = [];
        for (let i = 0; i < 6; i++) {
            const id = i + 1;
            ActiveEntities.add(id);
            Masks[id] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
            Faction[id] = 1;
            UnitType[id] = 0; // Fighter
            Combat.hp[id] = 100;
            Combat.maxHp[id] = 100;
            Transform.x[id] = 2800 + i * 20;
            Transform.y[id] = 2100;
            Squad[id] = 10;
            unitIds.push(id);
        }

        const raid = updateObjectiveRaidSquad({
            myFactionId: 1,
            enemyFactionId: 0,
            objectiveSquadId: 18,
            mainSquadId: 10,
            myBaseX: 3500,
            myBaseY: 2600,
            difficulty: 'Hard',
            personality: 'rusher',
            baseUnderAttack: false,
            availableArmyCount: 6,
            sites: sampleSites,
        });

        expect(raid.active).toBe(true);
        expect(raid.siteIndex).toBe(2);
        expect(raid.raiderCount).toBeGreaterThanOrEqual(2);
        expect(SquadTargetX[18]).toBe(3100);
        expect(SquadTargetY[18]).toBe(2200);
        expect(unitIds.filter(id => Squad[id] === 18).length).toBe(raid.raiderCount);

        // Now base comes under attack -> raiders should be released back to mainSquadId (10)
        const recalled = updateObjectiveRaidSquad({
            myFactionId: 1,
            enemyFactionId: 0,
            objectiveSquadId: 18,
            mainSquadId: 10,
            myBaseX: 3500,
            myBaseY: 2600,
            difficulty: 'Hard',
            personality: 'rusher',
            baseUnderAttack: true,
            availableArmyCount: 6,
            sites: sampleSites,
        });
        expect(recalled.active).toBe(false);
        expect(unitIds.every(id => Squad[id] === 10)).toBe(true);
    });
});

describe('AIHeroTactics smart low-HP retreat hysteresis', () => {
    it('disables retreat micro on Easy difficulty and enforces hysteresis on Hard', () => {
        const easyLow = evaluateHeroRetreatState({
            hp: 150,
            maxHp: 1000,
            currentlyRetreating: false,
            difficulty: 'Easy',
            personality: 'balanced',
        });
        expect(easyLow.shouldRetreat).toBe(false);
        expect(easyLow.shouldUsePotion).toBe(true);

        // On Hard, hero triggers retreat below 38% HP
        const hardTrigger = evaluateHeroRetreatState({
            hp: 320,
            maxHp: 1000,
            currentlyRetreating: false,
            difficulty: 'Hard',
            personality: 'balanced',
        });
        expect(hardTrigger.shouldRetreat).toBe(true);

        // At 55% HP, hero stays retreating until reaching recovery threshold (~74%)
        const hardMidHeal = evaluateHeroRetreatState({
            hp: 550,
            maxHp: 1000,
            currentlyRetreating: true,
            difficulty: 'Hard',
            personality: 'balanced',
        });
        expect(hardMidHeal.shouldRetreat).toBe(true);

        // At 80% HP, hero exits retreat and rejoins battle
        const hardRecovered = evaluateHeroRetreatState({
            hp: 800,
            maxHp: 1000,
            currentlyRetreating: true,
            difficulty: 'Hard',
            personality: 'balanced',
        });
        expect(hardRecovered.shouldRetreat).toBe(false);
    });

    it('finds the closest allied tower or base anchor for hero regrouping', () => {
        const safe = findNearestSafeAnchor(
            1200,
            1200,
            [
                { x: 3000, y: 2400 },
                { x: 1550, y: 1300 },
            ],
            { x: 3500, y: 2600 }
        );
        expect(safe).toEqual({ x: 1550, y: 1300 });
    });

    it('exposes structured tactical telemetry from AIDirector facade', () => {
        const director = new AIDirector(
            {
                aiDifficulty: 'Hard',
                aiPersonality: 'rusher',
                currentScenario: { aiDifficulty: 'Hard' },
            } as any,
            false
        );
        director.resetForScenario();
        const telemetry = director.getTacticalTelemetry();
        expect(telemetry.difficulty).toBe('Hard');
        expect(telemetry.personalityName).toBe('Rusher');
        expect(telemetry.posture).toBe('Gathering');
        expect(telemetry.counterFocus).toBe('Balanced');
        expect(telemetry.heroRetreating).toBe(false);
    });
});
