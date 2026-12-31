import { cosmeticRandom } from '../core/DeterministicRandom';
import {
    aiAttackChance,
    eligibleFollowUps,
    nextActReached,
    provinceTurnIncome,
} from './CampaignPacing';
import { ACTS, type StoryAct } from './story/Lore';
import {
    epilogueFor,
    isFinalChoiceId,
    newlyClosedActs,
    pickOmen,
    turnChronicle,
    type ChronicleEntry,
} from './story/Chronicle';
import { DOCTRINES } from './Doctrines';
import {
    TERRITORY_CHARTERS,
    WAR_COUNCIL_UPGRADES,
    type TerritoryCharterId,
} from './RetinueAndCouncil';
import {
    BUILDING_CATALOG,
    type CampaignStateContext,
    type GlobalOmen,
    type ProvinceBuildingType,
    type ProvinceNode,
    type StrategicDilemma,
} from './CampaignTypes';

export interface StrategicTurnResult {
    goldGained: number;
    woodGained: number;
    stoneGained: number;
    gloryGained: number;
    aiAttackProvince: ProvinceNode | null;
    dilemma: StrategicDilemma | null;
    omen: GlobalOmen | null;
    /** The act that opened at the end of this turn, if any (for the chronicle screen). */
    actOpened: StoryAct | null;
    /** Acts whose last province fell, told for the first time this turn. */
    actsClosed: StoryAct[];
    /** Ysolde's page for this turn. */
    chronicle: ChronicleEntry;
}

/** Builds a provincial structure in one of the province's 3 slots and expands local garrison if military. */
export function buildProvinceInfrastructure(
    state: CampaignStateContext,
    provinceId: string,
    buildingType: ProvinceBuildingType,
): boolean {
    const prov = state.provinces.get(provinceId);
    if (!prov || prov.owner !== 0) return false;
    if (!prov.buildings) prov.buildings = [];
    if (prov.buildings.length >= 3) return false;

    const def = BUILDING_CATALOG[buildingType];
    if (!def) return false;

    if (
        state.treasuryGold < def.cost.gold ||
        state.treasuryWood < def.cost.wood ||
        state.treasuryStone < def.cost.stone
    ) {
        return false;
    }

    state.treasuryGold -= def.cost.gold;
    state.treasuryWood -= def.cost.wood;
    state.treasuryStone -= def.cost.stone;

    prov.buildings.push(buildingType);

    if (buildingType === 'barracks') {
        const existing = prov.garrison.find(g => g.unitType === 0);
        if (existing) existing.count += 3;
        else prov.garrison.push({ unitType: 0, count: 3, rank: 1 });
    } else if (buildingType === 'archery_range') {
        const existing = prov.garrison.find(g => g.unitType === 2);
        if (existing) existing.count += 3;
        else prov.garrison.push({ unitType: 2, count: 3, rank: 1 });
    } else if (buildingType === 'sanctum') {
        const existing = prov.garrison.find(g => g.unitType === 6);
        if (existing) existing.count += 1;
        else prov.garrison.push({ unitType: 6, count: 1, rank: 1 });
    } else if (buildingType === 'siege_foundry') {
        const existing = prov.garrison.find(g => g.unitType === 13);
        if (existing) existing.count += 1;
        else prov.garrison.push({ unitType: 13, count: 1, rank: 1 });
    }

    state.saveCampaign();
    return true;
}

/** Demolishes a provincial structure at `slotIndex` and refunds 50% salvage value. */
export function demolishProvinceBuilding(
    state: CampaignStateContext,
    provinceId: string,
    slotIndex: number,
): boolean {
    const prov = state.provinces.get(provinceId);
    if (!prov || prov.owner !== 0 || !prov.buildings || slotIndex < 0 || slotIndex >= prov.buildings.length) {
        return false;
    }

    const bType = prov.buildings[slotIndex];
    const def = BUILDING_CATALOG[bType];
    if (def) {
        state.treasuryGold += Math.round(def.cost.gold * 0.5);
        state.treasuryWood += Math.round(def.cost.wood * 0.5);
        state.treasuryStone += Math.round(def.cost.stone * 0.5);
    }

    prov.buildings.splice(slotIndex, 1);
    state.saveCampaign();
    return true;
}

/** Drafts +2 garrison units into a player-held province. */
export function recruitProvinceGarrison(
    state: CampaignStateContext,
    provinceId: string,
    unitType: number,
    costGold: number,
    costWood: number,
): boolean {
    const prov = state.provinces.get(provinceId);
    if (!prov || prov.owner !== 0) return false;
    if (state.treasuryGold < costGold || state.treasuryWood < costWood) return false;

    state.treasuryGold -= costGold;
    state.treasuryWood -= costWood;

    const existing = prov.garrison.find(g => g.unitType === unitType);
    if (existing) existing.count += 2;
    else prov.garrison.push({ unitType, count: 2, rank: 1 });

    state.saveCampaign();
    return true;
}

/** Unlocks a campaign doctrine using War Glory. */
export function unlockCampaignDoctrine(state: CampaignStateContext, doctrineId: string): boolean {
    const doc = DOCTRINES[doctrineId];
    if (!doc) return false;
    if (state.unlockedDoctrines.has(doctrineId)) return false;
    if (state.warGlory < doc.cost) return false;
    if (doc.prerequisiteId && !state.unlockedDoctrines.has(doc.prerequisiteId)) return false;

    state.warGlory -= doc.cost;
    state.unlockedDoctrines.add(doctrineId);
    state.saveCampaign();
    return true;
}

/** Unlocks a Dynasty War Council chamber upgrade. */
export function unlockCampaignCouncilUpgrade(state: CampaignStateContext, upgradeId: string): boolean {
    const def = WAR_COUNCIL_UPGRADES[upgradeId];
    if (!def) return false;
    if (state.councilUpgrades.has(upgradeId)) return false;
    if (def.prerequisiteId && !state.councilUpgrades.has(def.prerequisiteId)) return false;
    if (state.treasuryGold < def.costGold || state.warGlory < def.costGlory) return false;

    state.treasuryGold -= def.costGold;
    state.warGlory -= def.costGlory;
    state.councilUpgrades.add(upgradeId);
    state.saveCampaign();
    return true;
}

/** Enacts a Territory Charter on a player-owned province. */
export function enactCampaignProvinceCharter(
    state: CampaignStateContext,
    provinceId: string,
    charterId: TerritoryCharterId,
): boolean {
    const prov = state.provinces.get(provinceId);
    const def = TERRITORY_CHARTERS[charterId];
    if (!prov || prov.owner !== 0 || !def) return false;
    if (prov.councilCharter === charterId) return false;
    if (
        state.treasuryGold < def.costGold ||
        state.treasuryStone < def.costStone ||
        state.warGlory < def.costGlory
    ) {
        return false;
    }

    state.treasuryGold -= def.costGold;
    state.treasuryStone -= def.costStone;
    state.warGlory -= def.costGlory;
    prov.councilCharter = charterId;
    state.saveCampaign();
    return true;
}

/** Generates either a narrative follow-up dilemma from earlier decisions or a core strategic dilemma. */
export function generateCampaignDilemma(state: CampaignStateContext): StrategicDilemma {
    const followUps = eligibleFollowUps(state.decisions);
    if (followUps.length > 0 && cosmeticRandom() < 0.5) {
        const f = followUps[Math.floor(cosmeticRandom() * followUps.length)];
        return { id: f.id, title: f.title, icon: f.icon, narrative: f.narrative, choices: f.choices.map(c => ({ ...c })) };
    }

    const pool: StrategicDilemma[] = [
        {
            id: 'dilemma_tax_revolt',
            title: 'The Peasant Tax Revolt',
            icon: 'users',
            narrative: 'Provincial farmers and artisans in the heartland threaten to strike over heavy wartime tithes.',
            choices: [
                { label: 'Enforce Order by Iron', costText: '-20 War Glory', effectText: '+180 Gold immediately into treasury.', actionId: 'tax_iron' },
                { label: 'Lower Provincial Levies', costText: '-60 Gold', effectText: '+40 War Glory and +100 Wood tribute.', actionId: 'tax_relief' },
                { label: 'Conscript the Agitators', costText: 'Free', effectText: 'Recruit +3 Militia Footmen into capital garrison.', actionId: 'tax_conscript' },
            ],
        },
        {
            id: 'dilemma_mercenary_corps',
            title: 'Rogue Mercenary Enclave',
            icon: 'shield',
            narrative: 'A seasoned mercenary warband offers their spears to your cause for a modest hiring fee.',
            choices: [
                { label: 'Sign Royal Contract', costText: '-120 Gold', effectText: 'Gain 2 Elite Cavalry Veterans into army roster.', actionId: 'merc_hire' },
                { label: 'Drive Out as Bandits', costText: 'Free', effectText: '+30 War Glory & 1 random Hero Weapon artifact.', actionId: 'merc_drive' },
            ],
        },
        {
            id: 'dilemma_crypt_excavation',
            title: 'Ancient Crypt Excavation',
            icon: 'skull',
            narrative: 'Miners uncovered a sealed subterranean tomb bearing forgotten runes and relics of power.',
            choices: [
                { label: 'Plunder the Reliquary', costText: 'Free', effectText: '+220 Gold & +1 Hero Equipment Relic.', actionId: 'crypt_plunder' },
                { label: 'Consecrate Holy Ground', costText: '-50 Gold', effectText: '+60 War Glory and +150 Hero XP.', actionId: 'crypt_consecrate' },
            ],
        },
        {
            id: 'dilemma_wandering_mage',
            title: 'Aethermage Spellblade Guild',
            icon: 'sparkles',
            narrative: 'High mages offer arcane tutelage to enhance your commander’s battle spells.',
            choices: [
                { label: 'Purchase Arcane Elixirs', costText: '-100 Gold, -50 Stone', effectText: 'Hero instantly gains +1 Level & +1 Skill Point.', actionId: 'mage_level' },
                { label: 'Commission Leyline Research', costText: '-50 Wood', effectText: '+35 War Glory and +100 Stone.', actionId: 'mage_glory' },
            ],
        },
    ];

    return pool[Math.floor(cosmeticRandom() * pool.length)];
}

/** Resolves a player choice on the active strategic dilemma or Hollow Throne ending. */
export function resolveCampaignDilemma(state: CampaignStateContext, actionId: string): string {
    let outcome = 'Dilemma resolved.';
    const firstTimeChosen = !state.decisions.has(actionId);
    state.decisions.add(actionId);
    const capital = state.provinces.get('p_sunstrider');

    if (isFinalChoiceId(actionId)) {
        if (!state.isFinalChoicePending()) {
            if (firstTimeChosen) state.decisions.delete(actionId);
            state.activeDilemma = null;
            state.saveCampaign();
            return 'The throne room is silent.';
        }
        state.finalChoice = actionId;
        if (actionId === 'shatter_throne') state.warGlory += 250;
        else state.treasuryGold += 600;
        outcome = epilogueFor(actionId).paragraphs[0];
    } else if (actionId === 'tavan_pay') {
        state.treasuryGold = Math.max(0, state.treasuryGold - 150);
        for (const v of state.veterans) if (v.name === 'Elite Mercenary Knight') v.rank = 3;
        state.warGlory += 40;
        outcome = 'Tavan Greaves took his pay. His knights will follow your banner to the end.';
    } else if (actionId === 'tavan_refuse') {
        state.veterans = state.veterans.filter(v => v.name !== 'Elite Mercenary Knight');
        outcome = 'Tavan Greaves rode away at dawn, and his company with him.';
    } else if (actionId === 'tavan_parley') {
        state.treasuryGold = Math.max(0, state.treasuryGold - 100);
        state.veterans.push({ id: `vet_tavan_${state.turnNumber}`, name: 'Elite Mercenary Knight', unitType: 8, rank: 2, battlesSurvived: 2, kills: 10 });
        outcome = 'Gold changed hands, and Tavan Greaves changed sides once more.';
    } else if (actionId === 'tavan_ambush') {
        const g = capital?.garrison[0];
        if (g) g.count = Math.max(0, g.count - 2);
        state.warGlory += 50;
        state.heroState.xp += 120;
        outcome = 'The ambush broke the exiled company, but the capital buried its own.';
    } else if (actionId === 'embers_garrison') {
        state.treasuryGold = Math.max(0, state.treasuryGold - 80);
        outcome = 'Soldiers stood watch over the granaries, and the fires stopped.';
    } else if (actionId === 'embers_ignore') {
        if (capital) capital.unrestTurns = Math.max(capital.unrestTurns ?? 0, 2);
        outcome = 'The heartland burned for two seasons. The capital sent no tribute.';
    } else if (actionId === 'grateful_volunteers') {
        capital?.garrison.push({ unitType: 0, count: 4, rank: 1 });
        outcome = 'Volunteers from the spared villages joined the capital garrison.';
    } else if (actionId === 'relics_ysolde') {
        state.warGlory += 60;
        state.heroState.xp += 100;
        outcome = 'Ysolde Marrow studied the hollow relics. Something had been drinking the Aether.';
    } else if (actionId === 'relics_sell') {
        state.warGlory = Math.max(0, state.warGlory - 30);
        state.treasuryGold += 150;
        outcome = 'The relics fetched 150 Gold in the southern markets.';
    } else if (actionId === 'tax_iron') {
        state.warGlory = Math.max(0, state.warGlory - 20);
        state.treasuryGold += 180;
        outcome = 'Royal enforcers crushed the strike, seizing 180 Gold.';
    } else if (actionId === 'tax_relief') {
        state.treasuryGold = Math.max(0, state.treasuryGold - 60);
        state.warGlory += 40;
        state.treasuryWood += 100;
        outcome = 'Peasants rejoiced at tax relief, offering supplies and 40 War Glory.';
    } else if (actionId === 'tax_conscript') {
        if (capital) capital.garrison.push({ unitType: 0, count: 3, rank: 1 });
        outcome = 'Rebels were drafted into the capital garrison.';
    } else if (actionId === 'merc_hire') {
        if (state.treasuryGold >= 120) {
            state.treasuryGold -= 120;
            state.veterans.push({ id: state.createVeteranId(), name: 'Elite Mercenary Knight', unitType: 8, rank: 2, battlesSurvived: 2, kills: 10 });
            outcome = 'Elite Mercenary Knights joined your campaign roster!';
        } else {
            if (firstTimeChosen) state.decisions.delete('merc_hire');
            outcome = 'The treasury could not cover the contract. The mercenaries rode on.';
        }
    } else if (actionId === 'merc_drive') {
        state.warGlory += 30;
        outcome = 'Mercenaries were repelled. Gained 30 War Glory.';
    } else if (actionId === 'crypt_plunder') {
        state.treasuryGold += 220;
        outcome = 'Plundered the crypt for 220 Gold and ancient treasures!';
    } else if (actionId === 'crypt_consecrate') {
        state.treasuryGold = Math.max(0, state.treasuryGold - 50);
        state.warGlory += 60;
        state.heroState.xp += 150;
        outcome = 'Consecrated grounds, gaining 60 Glory and 150 Hero XP.';
    } else if (actionId === 'mage_level') {
        if (state.treasuryGold >= 100 && state.treasuryStone >= 50) {
            state.treasuryGold -= 100;
            state.treasuryStone -= 50;
            state.heroState.level++;
            state.heroState.skillPoints++;
            outcome = 'Hero drank arcane elixir, gaining +1 Level and +1 Skill Point!';
        }
    } else if (actionId === 'mage_glory') {
        state.treasuryWood = Math.max(0, state.treasuryWood - 50);
        state.warGlory += 35;
        state.treasuryStone += 100;
        outcome = 'Completed Leyline study, gaining 35 Glory and 100 Stone.';
    }

    state.activeDilemma = null;
    state.saveCampaign();
    return outcome;
}

/** Ends the current strategic turn: collects provincial income, updates omens, runs AI moves, and updates chronicle. */
export function advanceCampaignStrategicTurn(state: CampaignStateContext): StrategicTurnResult {
    const endedTurn = state.turnNumber;
    let omenIsNew = false;
    let goldGained = 0;
    let woodGained = 0;
    let stoneGained = 0;
    let gloryGained = 0;

    const council = state.getCouncilSummary();
    const incomeMult = (state.unlockedDoctrines.has('fort_imperial_tribute') ? 1.35 : 1.0) + council.tributeBonusPct;

    for (const prov of state.provinces.values()) {
        if (prov.owner === 0) {
            if (prov.unrestTurns && prov.unrestTurns > 0) {
                prov.unrestTurns--;
                continue;
            }
            const base = provinceTurnIncome(prov.income);
            let pGold = base.gold;
            let pWood = base.wood;
            let pStone = base.stone;
            let pGlory = base.glory;

            if (prov.buildings) {
                for (const b of prov.buildings) {
                    const bDef = BUILDING_CATALOG[b];
                    if (bDef && bDef.turnBonus) {
                        if (bDef.turnBonus.gold) pGold += bDef.turnBonus.gold;
                        if (bDef.turnBonus.wood) pWood += bDef.turnBonus.wood;
                        if (bDef.turnBonus.stone) pStone += bDef.turnBonus.stone;
                        if (bDef.turnBonus.glory) pGlory += bDef.turnBonus.glory;
                    }
                }
            }

            if (prov.councilCharter) {
                const charter = TERRITORY_CHARTERS[prov.councilCharter];
                if (charter) {
                    pGold += charter.turnGoldBonus;
                    pWood += charter.turnWoodBonus;
                    pStone += charter.turnStoneBonus;
                    pGlory += charter.turnGloryBonus;
                }
            }

            goldGained += Math.round(pGold * incomeMult);
            woodGained += Math.round(pWood * incomeMult);
            stoneGained += Math.round(pStone * incomeMult);
            gloryGained += Math.round(pGlory * incomeMult);
        }
    }
    gloryGained += council.gloryPerTurn;

    if (state.activeOmen) {
        if (state.activeOmen.goldMultiplier) goldGained = Math.round(goldGained * state.activeOmen.goldMultiplier);
        if (state.activeOmen.woodMultiplier) woodGained = Math.round(woodGained * state.activeOmen.woodMultiplier);
        state.activeOmen.durationTurns--;
        if (state.activeOmen.durationTurns <= 0) state.activeOmen = null;
    } else if (cosmeticRandom() < 0.35) {
        state.activeOmen = pickOmen(cosmeticRandom());
        omenIsNew = true;
    }

    state.treasuryGold += goldGained;
    state.treasuryWood += woodGained;
    state.treasuryStone += stoneGained;
    state.warGlory += gloryGained;
    state.turnNumber++;

    // AI Strategic Routine: Builds infrastructure in its own territories
    for (const prov of state.provinces.values()) {
        if (prov.owner === 1 && (!prov.buildings || prov.buildings.length < 3) && cosmeticRandom() < 0.4) {
            if (!prov.buildings) prov.buildings = [];
            const aiChoices: ProvinceBuildingType[] = ['fortress_walls', 'ballista_bastion', 'barracks', 'archery_range', 'gold_mine'];
            const b = aiChoices[Math.floor(cosmeticRandom() * aiChoices.length)];
            if (!prov.buildings.includes(b)) prov.buildings.push(b);
        }
    }

    // AI Counter-Invasion Assessment
    let aiAttackProvince: ProvinceNode | null = null;
    const vulnerablePlayerProvinces: ProvinceNode[] = [];

    for (const prov of state.provinces.values()) {
        if (prov.owner === 0) {
            const hasEnemyNeighbor = prov.neighbors.some(nId => {
                const n = state.provinces.get(nId);
                return n && n.owner === 1;
            });
            if (hasEnemyNeighbor) vulnerablePlayerProvinces.push(prov);
        }
    }

    const attackChance = aiAttackChance(state.turnNumber);
    if (vulnerablePlayerProvinces.length > 0 && cosmeticRandom() < attackChance) {
        aiAttackProvince = vulnerablePlayerProvinces[Math.floor(cosmeticRandom() * vulnerablePlayerProvinces.length)];
        state.pendingCounterAttackProvinceId = aiAttackProvince.id;
    } else {
        state.pendingCounterAttackProvinceId = null;
    }

    // Story acts
    const previousAct = state.actReached;
    state.actReached = nextActReached(state.actReached, state.turnNumber, id => state.provinces.get(id)?.owner === 0);
    const actOpened = state.actReached > previousAct ? ACTS.find(a => a.number === state.actReached) ?? null : null;

    const actsClosed = newlyClosedActs(state.actsClosed, id => state.provinces.get(id)?.owner === 0);
    for (const act of actsClosed) state.actsClosed.add(act.number);

    if (!state.offerFinalChoiceIfDue()) state.activeDilemma = generateCampaignDilemma(state);

    let provincesHeld = 0;
    for (const prov of state.provinces.values()) if (prov.owner === 0) provincesHeld++;
    const chronicle = turnChronicle({
        turn: endedTurn,
        provincesHeld,
        provincesTotal: state.provinces.size,
        gold: goldGained,
        wood: woodGained,
        stone: stoneGained,
        glory: gloryGained,
        omen: state.activeOmen,
        omenIsNew,
        actsClosed,
        actOpened,
        attackedProvinceName: aiAttackProvince?.name ?? null,
    });

    state.saveCampaign();

    return {
        goldGained,
        woodGained,
        stoneGained,
        gloryGained,
        aiAttackProvince,
        dilemma: state.activeDilemma,
        omen: state.activeOmen,
        actOpened,
        actsClosed,
        chronicle,
    };
}
