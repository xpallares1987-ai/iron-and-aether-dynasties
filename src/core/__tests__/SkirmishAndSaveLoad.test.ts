import { describe, it, expect, beforeEach } from 'vitest';
import { buildCustomSkirmishScenario } from '../../ui/modals/SkirmishLobbyModal';
import {
    deleteMatchSave,
    formatSaveClock,
    isValidMatchSaveSnapshot,
    listMatchSaves,
    loadMatchSnapshot,
    MATCH_SAVE_STORAGE_KEY,
    MATCH_SAVE_VERSION,
    MAX_SAVE_SLOTS,
    QUICKSAVE_SLOT_ID,
    saveMatchSnapshot,
    type MatchSaveSnapshot,
} from '../MatchSaveManager';
import {
    DEFAULT_TIMED_LIMIT_SEC,
    ECONOMIC_GOLD_TARGET,
    evaluateSkirmishMatchOutcome,
    formatSkirmishHudObjective,
    getSkirmishDamageMultiplier,
    getSkirmishGatherMultiplier,
    SACRED_HOLD_TARGET_SEC,
    shouldEntityDeathTriggerImmediateLoss,
} from '../SkirmishRules';
import { createTechState } from '../../combat/TechState';

function createStorageMock() {
    const store = new Map<string, string>();
    return {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
    };
}

function makeSnapshot(slotId: string, label: string, savedAt: number): MatchSaveSnapshot {
    const scenario = buildCustomSkirmishScenario({
        playerFaction: 'Humans',
        enemyFaction: 'Orcs',
        biome: 'Snow',
        mapSize: 'medium',
        difficulty: 'Hard',
        aiPersonality: 'rusher',
        startResources: 'rich',
        fowEnabled: true,
        modifiers: { victoryMode: 'conquest', highResources: true, startAtNight: false, turboEconomy: false },
    });
    return {
        version: MATCH_SAVE_VERSION,
        meta: {
            slotId,
            label,
            savedAt,
            scenarioName: scenario.name,
            playerFaction: 'Humans',
            aiFaction: 'Orcs',
            biome: 'Snow',
            aiDifficulty: 'Hard',
            gameTime: 185,
            entityCount: 12,
        },
        scenario,
        seed: 4242,
        gameTime: 185,
        simTick: 3700,
        timeOfDay: 65,
        currentWeather: 'Clear',
        playerFaction: 'Humans',
        aiFaction: 'Orcs',
        aiDifficulty: 'Hard',
        aiPersonality: 'rusher',
        fowEnabled: true,
        cols: 100,
        rows: 100,
        camera: { x: -120, y: -80, scale: 1.1 },
        economy: {
            resources: 540,
            wood: 410,
            stone: 180,
            food: 220,
            aiResources: 600,
            aiWood: 450,
            aiStone: 150,
            aiFood: 200,
        },
        score: { killsBlue: 14, lossesBlue: 5, killsRed: 5, lossesRed: 14 },
        tech: [createTechState(), createTechState()],
        dynasticAges: [2, 2, 1, 1],
        sacredSites: {
            controllingFaction: [0, -1, 1],
            capturingFaction: [-1, 0, -1],
            captureProgress: [0, 6.5, 0],
            holdTimers: [42, 0],
        },
        nodeReserves: {
            gold: [{ x: 300, y: 150, remaining: 950, maxAmount: 1500 }],
            wood: [{ x: 400, y: 100, remaining: 700, maxAmount: 1000 }],
            stone: [{ x: 500, y: 500, remaining: 600, maxAmount: 900 }],
        },
        entities: [],
    };
}

describe('Custom Skirmish Lobby & Mid-Match Save/Load', () => {
    beforeEach(() => {
        (globalThis as any).localStorage = createStorageMock();
    });

    it('builds custom skirmish configs with biome, AI personality, and turbo economy modifiers', () => {
        const cfg = buildCustomSkirmishScenario({
            playerFaction: 'NightElves',
            enemyFaction: 'Undead',
            biome: 'Highlands',
            mapSize: 'large',
            difficulty: 'Brutal',
            aiPersonality: 'boomer',
            startResources: 'rich',
            fowEnabled: false,
            modifiers: {
                victoryMode: 'timed_supremacy',
                highResources: true,
                startAtNight: true,
                turboEconomy: true,
                customSeed: 987654,
            },
        });
        expect(cfg.campaign).toBe('Skirmish');
        expect(cfg.biome).toBe('Highlands');
        expect(cfg.mapSize).toEqual({ cols: 130, rows: 130 });
        expect(cfg.playerFaction).toBe('NightElves');
        expect(cfg.aiFaction).toBe('Undead');
        expect(cfg.aiPersonality).toBe('boomer');
        expect(cfg.fowEnabled).toBe(false);
        expect(cfg.startDarkness).toBe(true);
        expect(cfg.playerStart.gold).toBe(750); // 500 * 1.5 turbo
        expect(cfg.modifiers?.highResources).toBe(true);
        expect(cfg.modifiers?.victoryMode).toBe('timed_supremacy');
        expect(cfg.modifiers?.timeLimitSec).toBe(DEFAULT_TIMED_LIMIT_SEC);
        expect(cfg.modifiers?.customSeed).toBe(987654);
    });

    it('resolves Random enemy faction to one of the four playable dynasties', () => {
        const cfg = buildCustomSkirmishScenario({
            playerFaction: 'Humans',
            enemyFaction: 'Random',
            biome: 'Desert',
            mapSize: 'small',
            difficulty: 'Easy',
            aiPersonality: 'balanced',
            startResources: 'standard',
            fowEnabled: true,
            modifiers: {},
        });
        expect(['Humans', 'Orcs', 'Undead', 'NightElves']).toContain(cfg.aiFaction);
        expect(cfg.mapSize).toEqual({ cols: 80, rows: 80 });
        expect(cfg.modifiers?.victoryMode).toBe('conquest');
    });

    it('evaluates Regicide, Annihilation, Sacred Domination, Economic Supremacy, and Timed Supremacy win/loss rules', () => {
        const baseCounts = {
            gameTime: 60,
            playerTownHalls: 1,
            enemyTownHalls: 1,
            playerBuildings: 4,
            enemyBuildings: 4,
            playerHeroesAlive: 1,
            enemyHeroesAlive: 1,
            playerGold: 500,
            enemyGold: 500,
            playerScore: 400,
            enemyScore: 300,
            playerSacredHoldSec: 0,
            enemySacredHoldSec: 0,
        };

        const regicideScenario = buildCustomSkirmishScenario({
            playerFaction: 'Humans',
            enemyFaction: 'Orcs',
            biome: 'Desert',
            mapSize: 'medium',
            difficulty: 'Hard',
            aiPersonality: 'rusher',
            startResources: 'standard',
            fowEnabled: true,
            modifiers: { victoryMode: 'regicide' },
        });
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: regicideScenario, enemyHeroesAlive: 0 }))
            .toMatchObject({ status: 'ended', losingFaction: 1 });
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: regicideScenario, playerHeroesAlive: 0 }))
            .toMatchObject({ status: 'ended', losingFaction: 0 });

        const annihilationScenario = buildCustomSkirmishScenario({
            playerFaction: 'Humans',
            enemyFaction: 'Undead',
            biome: 'Blighted',
            mapSize: 'medium',
            difficulty: 'Medium',
            aiPersonality: 'balanced',
            startResources: 'standard',
            fowEnabled: true,
            modifiers: { victoryMode: 'annihilation' },
        });
        // Losing Town Hall while other buildings remain must NOT end Annihilation
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: annihilationScenario, enemyTownHalls: 0, enemyBuildings: 2 }))
            .toEqual({ status: 'ongoing' });
        expect(shouldEntityDeathTriggerImmediateLoss(annihilationScenario, 5, false, true, 0, 2).triggersLoss).toBe(false);
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: annihilationScenario, enemyTownHalls: 0, enemyBuildings: 0 }))
            .toMatchObject({ status: 'ended', losingFaction: 1 });

        const sacredScenario = buildCustomSkirmishScenario({
            playerFaction: 'NightElves',
            enemyFaction: 'Orcs',
            biome: 'Highlands',
            mapSize: 'medium',
            difficulty: 'Hard',
            aiPersonality: 'balanced',
            startResources: 'standard',
            fowEnabled: true,
            modifiers: { victoryMode: 'sacred_domination' },
        });
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: sacredScenario, playerSacredHoldSec: SACRED_HOLD_TARGET_SEC }))
            .toMatchObject({ status: 'ended', losingFaction: 1 });

        const econScenario = buildCustomSkirmishScenario({
            playerFaction: 'Humans',
            enemyFaction: 'Orcs',
            biome: 'Temperate',
            mapSize: 'medium',
            difficulty: 'Medium',
            aiPersonality: 'boomer',
            startResources: 'rich',
            fowEnabled: true,
            modifiers: { victoryMode: 'economic_boom' },
        });
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: econScenario, enemyGold: ECONOMIC_GOLD_TARGET }))
            .toMatchObject({ status: 'ended', losingFaction: 0 });

        const timedScenario = buildCustomSkirmishScenario({
            playerFaction: 'Humans',
            enemyFaction: 'Orcs',
            biome: 'Archipelago',
            mapSize: 'medium',
            difficulty: 'Medium',
            aiPersonality: 'balanced',
            startResources: 'standard',
            fowEnabled: true,
            modifiers: { victoryMode: 'timed_supremacy', timeLimitSec: 600 },
        });
        expect(evaluateSkirmishMatchOutcome({ ...baseCounts, scenario: timedScenario, gameTime: 605, playerScore: 820, enemyScore: 710 }))
            .toMatchObject({ status: 'ended', losingFaction: 1 });
    });

    it('enforces Sudden Death, Mortal Champion, lethality/gather multipliers, and live HUD objective strings', () => {
        const harshScenario = buildCustomSkirmishScenario({
            playerFaction: 'Humans',
            enemyFaction: 'Undead',
            biome: 'Snow',
            mapSize: 'medium',
            difficulty: 'Brutal',
            aiPersonality: 'rusher',
            startResources: 'standard',
            fowEnabled: true,
            modifiers: {
                victoryMode: 'conquest',
                suddenDeath: true,
                heroFallDefeat: true,
                glassCannon: true,
                turboEconomy: true,
                noQuicksave: true,
            },
        });

        // Sudden Death: losing 1 Town Hall ends the match even if another Town Hall exists
        expect(shouldEntityDeathTriggerImmediateLoss(harshScenario, 5, false, true, 1, 5).triggersLoss).toBe(true);
        // Mortal Champion: losing Dynasty Hero ends the match even in Conquest mode
        expect(shouldEntityDeathTriggerImmediateLoss(harshScenario, 21, true, false, 1, 5).triggersLoss).toBe(true);

        expect(getSkirmishDamageMultiplier(harshScenario.modifiers)).toBeCloseTo(1.65 * 1.35, 4);
        expect(getSkirmishGatherMultiplier(harshScenario.modifiers)).toBeCloseTo(1.35, 4);

        const hud = formatSkirmishHudObjective(harshScenario, {
            gameTime: 90,
            playerGold: 420,
            enemyGold: 300,
            playerScore: 200,
            enemyScore: 180,
            playerSacredCount: 1,
            enemySacredCount: 0,
            playerSacredHoldSec: 0,
            enemySacredHoldSec: 0,
            enemyBuildings: 4,
        });
        expect(hud).toContain('Sudden Death');
        expect(hud).toContain('Mortal Hero');
    });

    it('persists, lists in reverse-chronological order, loads, and deletes match save slots', () => {
        expect(saveMatchSnapshot(makeSnapshot('slot-1', 'Early Push', 1000))).toBe(true);
        expect(saveMatchSnapshot(makeSnapshot(QUICKSAVE_SLOT_ID, 'Quicksave', 2000))).toBe(true);

        const list = listMatchSaves();
        expect(list.map(s => s.slotId)).toEqual([QUICKSAVE_SLOT_ID, 'slot-1']);

        const loaded = loadMatchSnapshot('slot-1');
        expect(loaded?.meta.label).toBe('Early Push');
        expect(loaded?.economy.resources).toBe(540);
        expect(loaded?.sacredSites.controllingFaction).toEqual([0, -1, 1]);
        expect(loaded?.sacredSites.holdTimers).toEqual([42, 0]);

        expect(deleteMatchSave('slot-1')).toBe(true);
        expect(loadMatchSnapshot('slot-1')).toBeNull();
        expect(listMatchSaves().length).toBe(1);
    });

    it('enforces MAX_SAVE_SLOTS cap while preserving Quicksave and ignores corrupt storage', () => {
        saveMatchSnapshot(makeSnapshot(QUICKSAVE_SLOT_ID, 'Quicksave', 100));
        for (let i = 1; i <= MAX_SAVE_SLOTS + 2; i++) {
            saveMatchSnapshot(makeSnapshot(`slot-${i}`, `Save ${i}`, 200 + i * 10));
        }
        const list = listMatchSaves();
        expect(list.length).toBe(MAX_SAVE_SLOTS);
        expect(list.some(s => s.slotId === QUICKSAVE_SLOT_ID)).toBe(true);

        expect(isValidMatchSaveSnapshot({ version: 999 })).toBe(false);
        localStorage.setItem(MATCH_SAVE_STORAGE_KEY, '{not-valid-json');
        expect(listMatchSaves()).toEqual([]);
        expect(formatSaveClock(185)).toBe('03:05');
    });
});
