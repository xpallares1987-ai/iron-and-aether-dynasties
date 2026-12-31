import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    CelestialManager,
    FAVOR_MIRACLE_COSTS,
    CELESTIAL_EVENT_INFO,
} from '../CelestialManager';
import { BoonManager } from '../../relics/BoonManager';
import { DoctrineEliteManager } from '../../combat/DoctrineEliteManager';
import {
    ActiveEntities,
    BuffTimer,
    BuffType,
    Combat,
    ComponentMask,
    Faction,
    GlobalCelestialState,
    Masks,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { BattlefieldAlertFeed } from '../../core/BattlefieldAlerts';
import { seedSimulationRandom } from '../../core/DeterministicRandom';

function clearEcs(): void {
    const dense = ActiveEntities.dense;
    const count = ActiveEntities.count;
    for (let k = 0; k < count; k++) {
        const id = dense[k];
        Masks[id] = 0;
        Faction[id] = 0;
        Combat.hp[id] = 0;
        Combat.maxHp[id] = 0;
        BuffType[id] = 0;
        BuffTimer[id] = 0;
    }
    ActiveEntities.count = 0;
}

function addTestEntity(id: number, faction: number, hp: number, maxHp: number, x = 200, y = 200, unitType = 1): void {
    const idx = ActiveEntities.count;
    ActiveEntities.dense[idx] = id;
    ActiveEntities.count = idx + 1;
    Masks[id] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
    Faction[id] = faction;
    UnitType[id] = unitType;
    Transform.x[id] = x;
    Transform.y[id] = y;
    Combat.hp[id] = hp;
    Combat.maxHp[id] = maxHp;
    BuffType[id] = 0;
    BuffTimer[id] = 0;
}

function createMockGame(overrides: Record<string, any> = {}): any {
    const alerts = new BattlefieldAlertFeed();
    const deltas: Array<{ faction: number; kind: string; amount: number }> = [];
    const pings: Array<{ x: number; y: number; color: number }> = [];
    const game: any = {
        gameTime: 10,
        localPlayerIndex: 0,
        favor: 300,
        aiFavor: 200,
        maxFavor: 500,
        resources: 200,
        aiResources: 200,
        playerFaction: 'Humans',
        aiFaction: 'Undead',
        isPlaying: true,
        isGameOver: false,
        camera: { x: 0, y: 0, scale: 1 },
        cameraShake: 0,
        alerts,
        mapManager: {
            playerBase: { x: 300, y: 300 },
            enemyBase: { x: 1800, y: 1800 },
            mapWidth: 2000,
            mapHeight: 2000,
        },
        renderManager: {
            addMinimapPing: vi.fn((x: number, y: number, color: number) => {
                pings.push({ x, y, color });
            }),
            spawnDamageText: vi.fn(),
        },
        effectManager: {
            addBeam: vi.fn(),
            addShockwave: vi.fn(),
            addFloatingText: vi.fn(),
        },
        audio: {
            playUIClick: vi.fn(),
            playSpatial: vi.fn(),
            playBattleEvent: vi.fn(),
        },
        grid: {
            query: vi.fn(() => []),
        },
        emitResourceDelta: vi.fn((faction: number, kind: string, amount: number) => {
            deltas.push({ faction, kind, amount });
        }),
        addFavor(amount: number) {
            this.favor = Math.min(this.maxFavor, this.favor + amount);
        },
        addFavorAI(amount: number) {
            this.aiFavor = Math.min(this.maxFavor, this.aiFavor + amount);
        },
        _deltas: deltas,
        _pings: pings,
        ...overrides,
    };
    return game;
}

describe('CelestialManager, BoonManager, and Favor Miracles', () => {
    beforeEach(() => {
        clearEcs();
        seedSimulationRandom(1337);
        GlobalCelestialState.timeOfDay = 0;
        GlobalCelestialState.dayCount = 1;
        GlobalCelestialState.isDay = true;
        GlobalCelestialState.currentEvent = 'None';
        GlobalCelestialState.eventTimer = 0;
        GlobalCelestialState.currentSeason = 'Spring';
        GlobalCelestialState.seasonTimer = 180.0;
        GlobalCelestialState.isRiverFrozen = false;
    });

    it('counts down deterministically to the forecasted omen and auto-triggers it with a battlefield alert', () => {
        const game = createMockGame();
        const mgr = new CelestialManager(game);

        const initialSummary = mgr.getCelestialSummary(0);
        expect(initialSummary.currentEvent).toBe('None');
        expect(initialSummary.upcomingEvent).not.toBe('None');
        const expectedEvent = initialSummary.upcomingEvent;

        mgr.nextOmenTimer = 1.5;
        mgr.update(2.0);

        expect(GlobalCelestialState.currentEvent).toBe(expectedEvent);
        expect(GlobalCelestialState.eventTimer).toBeGreaterThan(30);
        expect(mgr.nextOmenTimer).toBeGreaterThanOrEqual(120);
        expect(game.alerts.getActive(game.gameTime).some((a: any) => a.title.includes(CELESTIAL_EVENT_INFO[expectedEvent].label))).toBe(true);
    });

    it('invokes Astral Omen miracle with Favor deduction, cooldown enforcement, and active-omen guard', () => {
        const game = createMockGame({ favor: 200 });
        const mgr = new CelestialManager(game);
        const upcoming = mgr.upcomingEvent;

        expect(mgr.invokeAstralOmen(0)).toBe(true);
        expect(game.favor).toBe(200 - FAVOR_MIRACLE_COSTS.omen);
        expect(GlobalCelestialState.currentEvent).toBe(upcoming);
        expect(mgr.omenCooldown[0]).toBeGreaterThan(40);
        expect(game._deltas).toContainEqual({ faction: 0, kind: 'favor', amount: -FAVOR_MIRACLE_COSTS.omen });

        // Cannot summon while an omen is already active
        game.favor = 500;
        expect(mgr.invokeAstralOmen(0)).toBe(false);

        // Clear omen but cooldown still active -> blocked
        GlobalCelestialState.currentEvent = 'None';
        GlobalCelestialState.eventTimer = 0;
        expect(mgr.invokeAstralOmen(0)).toBe(false);

        // Expire cooldown -> succeeds
        mgr.omenCooldown[0] = 0;
        expect(mgr.invokeAstralOmen(0)).toBe(true);
    });

    it('invokes Relic Boon Offering miracle to open Boon Draft for local player and enforces cooldown', () => {
        const game = createMockGame({ favor: 220 });
        const boonManager = new BoonManager(game);
        game.boonManager = boonManager;
        const mgr = new CelestialManager(game);

        expect(mgr.invokeRelicBoonOffering(0)).toBe(true);
        expect(game.favor).toBe(220 - FAVOR_MIRACLE_COSTS.boonOffering);
        expect(boonManager.isDraftOpen).toBe(true);
        expect(boonManager.currentDraftChoices.length).toBeGreaterThan(0);
        expect(mgr.boonOfferingCooldown[0]).toBeGreaterThan(50);

        // Blocked on cooldown
        game.favor = 500;
        expect(mgr.invokeRelicBoonOffering(0)).toBe(false);

        // Non-local AI invocation grants fallback gold instead of hijacking local draft
        game.aiFavor = 300;
        mgr.boonOfferingCooldown[1] = 0;
        const aiGoldBefore = game.aiResources;
        expect(mgr.invokeRelicBoonOffering(1)).toBe(true);
        expect(game.aiResources).toBe(aiGoldBefore + 100);
    });

    it('grants Lunar Conjunction passive Favor surge and reports accurate faction astral passives', () => {
        const game = createMockGame({ favor: 100, aiFavor: 50, playerFaction: 'Humans', aiFaction: 'Undead' });
        const mgr = new CelestialManager(game);

        GlobalCelestialState.timeOfDay = 50; // Day
        GlobalCelestialState.isDay = true;
        expect(mgr.getDayPhase()).toBe('Day');
        expect(mgr.getFactionAstralPassive(0).active).toBe(true); // Humans daytime regen
        expect(mgr.getFactionAstralPassive(1).active).toBe(false); // Undead nocturnal surge

        GlobalCelestialState.timeOfDay = 185; // Night
        GlobalCelestialState.isDay = false;
        expect(mgr.getDayPhase()).toBe('Night');
        expect(mgr.getFactionAstralPassive(0).active).toBe(false);
        expect(mgr.getFactionAstralPassive(1).active).toBe(true);

        // Lunar Conjunction adds +2.5 Favor/s for both factions
        mgr.triggerCelestialEvent('LunarConjunction', 20);
        mgr.update(2.0);
        expect(game.favor).toBeCloseTo(105, 1);
        expect(game.aiFavor).toBeCloseTo(55, 1);
    });

    it('freezes rivers during Winter and emits a river-freeze alert', () => {
        const game = createMockGame();
        const mgr = new CelestialManager(game);

        mgr.setSeason('Winter');
        expect(GlobalCelestialState.currentSeason).toBe('Winter');
        expect(GlobalCelestialState.isRiverFrozen).toBe(true);
        expect(game.alerts.getActive(game.gameTime).some((a: any) => a.title.includes('Winter Freeze'))).toBe(true);
    });

    it('tracks BoonManager synergy tiers and generates passive Favor regen from claimed Relic Boons', () => {
        const game = createMockGame({ favor: 40 });
        const boonManager = new BoonManager(game);

        expect(boonManager.getBoonSummary().synergyTier).toBe('None');
        expect(boonManager.getBoonSummary().favorRegenPerSec).toBe(0);

        boonManager.pickBoon('swift_march');
        expect(boonManager.getBoonSummary().synergyTier).toBe('Resonant');
        expect(boonManager.getBoonSummary().favorRegenPerSec).toBeCloseTo(0.5);
        expect(game.alerts.getActive(game.gameTime).some((a: any) => a.title.includes('Swift March'))).toBe(true);

        boonManager.pickBoon('blood_frenzy');
        boonManager.pickBoon('swift_march');
        expect(boonManager.getBoonSummary().totalStacks).toBe(3);
        expect(boonManager.getBoonSummary().synergyTier).toBe('Ascendant');
        expect(boonManager.getBoonSummary().favorRegenPerSec).toBeCloseTo(1.5);

        boonManager.update(2.0);
        expect(game.favor).toBeCloseTo(43.0, 2);

        boonManager.pickBoon('midas_extraction');
        boonManager.pickBoon('holy_radiance');
        expect(boonManager.getBoonSummary().totalStacks).toBe(5);
        expect(boonManager.getBoonSummary().synergyTier).toBe('Mythic');
    });

    it('deducts Favor, buffs faction troops, and fires alerts on Divine Blessing and Celestial Wrath', () => {
        const game = createMockGame({ favor: 400 });
        const combatManagerMock: any = {
            initCombatTypes: vi.fn(),
        };
        const eliteMgr = new DoctrineEliteManager(game, combatManagerMock);

        addTestEntity(10, 0, 100, 100, 320, 320);
        expect(eliteMgr.invokeDivineBlessing(0)).toBe(true);
        expect(game.favor).toBe(300);
        expect(BuffType[10]).toBe(1);
        expect(BuffTimer[10]).toBe(30);
        expect(game._deltas).toContainEqual({ faction: 0, kind: 'favor', amount: -100 });

        game.gameTime += 10; // bypass alert dedup window
        addTestEntity(20, 1, 800, 800, 500, 500);
        game.grid.query.mockReturnValue([20]);
        expect(eliteMgr.invokeCelestialWrath(0, 500, 500)).toBe(true);
        expect(game.favor).toBe(50);
        expect(Combat.hp[20]).toBe(250);
        expect(game.renderManager.addMinimapPing).toHaveBeenCalled();
    });
});
