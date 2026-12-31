import { describe, it, expect, beforeEach } from 'vitest';
import { WorldCampaignManager, BUILDING_CATALOG } from '../WorldCampaignManager';
import {
    CAMPAIGN_STORAGE_KEY,
    createDefaultWorldProvinces,
    hasSavedCampaignState,
    loadCampaignState,
} from '../CampaignPersistence';
import {
    advanceCampaignStrategicTurn,
    buildProvinceInfrastructure,
    demolishProvinceBuilding,
    enactCampaignProvinceCharter,
    recruitProvinceGarrison,
    resolveCampaignDilemma,
} from '../CampaignEconomyAndTurns';
import {
    applyCampaignBattleResult,
    calculateProvinceCombatPower,
    canInvadeProvince,
    computeCampaignBattleModifiers,
    isCampaignWorldLost,
    isCampaignWorldWon,
} from '../CampaignBattleBridge';

function installMemoryLocalStorage() {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => { store.set(k, String(v)); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
    };
    return store;
}

describe('Decomposed Campaign Modules (Persistence, Economy/Turns, BattleBridge)', () => {
    beforeEach(() => {
        installMemoryLocalStorage();
    });

    it('CampaignPersistence initializes 14 provinces, persists saves, and recovers from corrupt JSON', () => {
        const topology = createDefaultWorldProvinces();
        expect(topology.length).toBe(14);
        expect(topology.filter((p) => p.owner === 0).length).toBe(4);
        expect(topology.filter((p) => p.isCapital).length).toBe(2);

        const mgr = new WorldCampaignManager();
        expect(hasSavedCampaignState()).toBe(true);
        mgr.treasuryGold = 999;
        mgr.saveCampaign();

        const restored = new WorldCampaignManager();
        expect(restored.treasuryGold).toBe(999);

        // Corrupt save falls back to default world & writes backup
        localStorage.setItem(CAMPAIGN_STORAGE_KEY, '{not-valid-json');
        expect(loadCampaignState(restored)).toBe(false);
        expect(localStorage.getItem(`${CAMPAIGN_STORAGE_KEY}_corrupt_backup`)).toBe('{not-valid-json');
        expect(restored.provinces.size).toBe(14);
    });

    it('CampaignEconomyAndTurns handles build/demolish salvage, garrison recruitment, charters, dilemmas, and strategic turns', () => {
        const mgr = new WorldCampaignManager();
        mgr.treasuryGold = 1000;
        mgr.treasuryWood = 1000;
        mgr.treasuryStone = 1000;
        mgr.warGlory = 300;

        const provId = 'p_whispering_woods'; // starts with 1 building ('sawmill')
        const prov = mgr.provinces.get(provId)!;
        const startCount = prov.buildings.length;

        // Build barracks -> deducts cost & adds +3 footmen
        const goldBefore = mgr.treasuryGold;
        expect(buildProvinceInfrastructure(mgr, provId, 'barracks')).toBe(true);
        expect(prov.buildings.length).toBe(startCount + 1);
        expect(mgr.treasuryGold).toBe(goldBefore - BUILDING_CATALOG.barracks.cost.gold);
        expect(prov.garrison.find((g) => g.unitType === 0)?.count).toBe(3);

        // Demolish last slot -> refunds 50% salvage
        const goldBeforeDemo = mgr.treasuryGold;
        expect(demolishProvinceBuilding(mgr, provId, prov.buildings.length - 1)).toBe(true);
        expect(mgr.treasuryGold).toBe(goldBeforeDemo + Math.round(BUILDING_CATALOG.barracks.cost.gold * 0.5));

        // Recruit garrison adds +2 units
        const archersBefore = prov.garrison.find((g) => g.unitType === 2)?.count ?? 0;
        expect(recruitProvinceGarrison(mgr, provId, 2, 50, 40)).toBe(true);
        expect(prov.garrison.find((g) => g.unitType === 2)?.count).toBe(archersBefore + 2);

        // Enact charter & resolve dilemma
        expect(enactCampaignProvinceCharter(mgr, provId, 'trade_charter')).toBe(true);
        expect(prov.councilCharter).toBe('trade_charter');

        const gloryBeforeDilemma = mgr.warGlory;
        const outcome = resolveCampaignDilemma(mgr, 'tax_relief');
        expect(outcome).toContain('40 War Glory');
        expect(mgr.warGlory).toBe(gloryBeforeDilemma + 40);

        // Advance strategic turn collects income, decrements unrest, and produces a chronicle entry
        prov.unrestTurns = 1;
        const turnResult = advanceCampaignStrategicTurn(mgr);
        expect(mgr.turnNumber).toBe(2);
        expect(prov.unrestTurns).toBe(0);
        expect(turnResult.goldGained).toBeGreaterThan(0);
        expect(turnResult.chronicle.title.length).toBeGreaterThan(0);
    });

    it('CampaignBattleBridge checks invasion adjacency, computes power & modifiers, and applies post-battle capture', () => {
        const mgr = new WorldCampaignManager();

        // Adjacent Act I province can be invaded; far enemy capital cannot yet
        expect(canInvadeProvince(mgr, 'p_ancient_grove')).toBe(true);
        expect(canInvadeProvince(mgr, 'p_blighted_citadel')).toBe(false);
        expect(canInvadeProvince(mgr, 'p_sunstrider')).toBe(false);

        const source = mgr.provinces.get('p_whispering_woods')!;
        const target = mgr.provinces.get('p_ancient_grove')!;
        const proj = calculateProvinceCombatPower(mgr, source, target, false);
        expect(proj.attackerPower).toBeGreaterThan(0);
        expect(proj.defenderPower).toBeGreaterThan(0);
        expect(proj.winChance).toBeGreaterThan(0);
        expect(proj.winChance).toBeLessThanOrEqual(1);

        // Battle modifiers reflect provincial buildings on player province
        const mods = computeCampaignBattleModifiers(mgr, 'p_ironcrag', true);
        expect(mods.bonusStone).toBeGreaterThanOrEqual(100); // quarry
        expect(mods.townHallHpBonus).toBeGreaterThanOrEqual(500); // fortress_walls
        expect(mods.extraGuardTowers).toBeGreaterThanOrEqual(1);

        // Victory captures province, sets unrest turns, awards loot, and levels veterans
        const gloryBefore = mgr.warGlory;
        applyCampaignBattleResult(mgr, true, 'p_ancient_grove', { level: 2, xp: 50 });
        expect(target.owner).toBe(0);
        expect(target.unrestTurns).toBeGreaterThan(0);
        expect(mgr.warGlory).toBeGreaterThan(gloryBefore);
        expect(mgr.heroState.level).toBe(2);
        expect(isCampaignWorldWon(mgr)).toBe(false);
        expect(isCampaignWorldLost(mgr)).toBe(false);

        // Flip all provinces to player -> world won
        for (const p of mgr.provinces.values()) p.owner = 0;
        expect(isCampaignWorldWon(mgr)).toBe(true);

        // Flip all provinces to AI -> world lost
        for (const p of mgr.provinces.values()) p.owner = 1;
        expect(isCampaignWorldLost(mgr)).toBe(true);
    });
});
