import { cosmeticRandom } from '../core/DeterministicRandom';
import { CAMPAIGN_PACING, isProvinceInOpenAct } from './CampaignPacing';
import {
    MAX_DEPLOYED_RETINUE,
    MAX_RETINUE_ROSTER,
    TERRITORY_CHARTERS,
    getVeteranCombatRating,
} from './RetinueAndCouncil';
import type {
    CampaignStateContext,
    PersistentHeroState,
    ProvinceGarrison,
    ProvinceNode,
} from './CampaignTypes';

export interface CombatPowerProjection {
    attackerPower: number;
    defenderPower: number;
    winChance: number;
    attackerLossRatio: number;
    defenderLossRatio: number;
    description: string;
}

export interface AutoResolveResult {
    victory: boolean;
    summary: string;
    gloryGained: number;
    goldGained: number;
}

export interface CampaignBattleModifiers {
    bonusGold: number;
    bonusWood: number;
    bonusStone: number;
    extraTowers: number;
    extraGuardTowers: number;
    extraUnits: { unitType: number; count: number; rank: number }[];
    townHallHpBonus: number;
    retinueHpBonusPct: number;
    retinueDmgBonusPct: number;
    heroBonusLevels: number;
}

/** True when `targetProvinceId` is enemy-held, open in the current story act, and borders a player province. */
export function canInvadeProvince(state: CampaignStateContext, targetProvinceId: string): boolean {
    const target = state.provinces.get(targetProvinceId);
    if (!target || target.owner === 0) return false;
    if (!isProvinceInOpenAct(targetProvinceId, state.actReached)) return false;

    return target.neighbors.some(nId => {
        const n = state.provinces.get(nId);
        return n && n.owner === 0;
    });
}

/** Projects attacker vs defender combat power, win chance, and expected casualty ratios. */
export function calculateProvinceCombatPower(
    state: CampaignStateContext,
    sourceProvince: ProvinceNode,
    targetProvince: ProvinceNode,
    isDefending: boolean = false,
): CombatPowerProjection {
    const getUnitValue = (unitType: number, rank: number) => {
        let base = 25;
        if (unitType === 0 || unitType === 3) base = 20;
        else if (unitType === 2 || unitType === 84) base = 24;
        else if (unitType === 8 || unitType === 88) base = 42;
        else if (unitType === 6 || unitType === 86) base = 38;
        else if (unitType === 13 || unitType === 90) base = 55;
        else if (unitType === 21 || unitType === 28 || unitType === 34 || unitType === 36 || unitType === 40) base = 85;
        const rankMultiplier = rank === 3 ? 1.75 : (rank === 2 ? 1.35 : 1.0);
        return base * rankMultiplier;
    };

    let attackerPower = 0;
    const attackerGarrison = isDefending ? targetProvince.garrison : sourceProvince.garrison;
    for (const g of attackerGarrison) {
        attackerPower += getUnitValue(g.unitType, g.rank) * g.count;
    }

    const council = state.getCouncilSummary();
    if (!isDefending) {
        attackerPower += 80 + ((state.heroState.level + council.heroBonusLevels) * 25);
        for (const v of state.getDeployedVeterans()) {
            attackerPower += getVeteranCombatRating(v.unitType, v.rank, v.traitId);
        }
        attackerPower += council.autoResolvePowerBonus;
        if (state.unlockedDoctrines.has('log_veteran_drill')) attackerPower *= 1.2;
    } else {
        attackerPower *= (1 + state.turnNumber * CAMPAIGN_PACING.aiPowerPerTurn);
    }

    let defenderPower = 0;
    const defenderGarrison = isDefending ? sourceProvince.garrison : targetProvince.garrison;
    const defenderProv = isDefending ? sourceProvince : targetProvince;

    for (const g of defenderGarrison) {
        defenderPower += getUnitValue(g.unitType, g.rank) * g.count;
    }

    if (defenderProv.buildings) {
        for (const b of defenderProv.buildings) {
            if (b === 'fortress_walls') defenderPower += 130;
            if (b === 'ballista_bastion') defenderPower += 160;
        }
    }
    if (defenderProv.owner === 0 && defenderProv.councilCharter) {
        const charter = TERRITORY_CHARTERS[defenderProv.councilCharter];
        if (charter) defenderPower += charter.defensePowerBonus;
    }
    if (isDefending) {
        for (const v of state.getDeployedVeterans()) {
            defenderPower += Math.round(getVeteranCombatRating(v.unitType, v.rank, v.traitId) * 0.75);
        }
        defenderPower += Math.round(council.autoResolvePowerBonus * 0.75);
    }

    if (defenderProv.landmark) defenderPower += 50;
    if (defenderProv.biome === 'Mountain' || defenderProv.biome === 'Forest') defenderPower *= 1.15;
    if (defenderProv.isCapital) defenderPower += 200;

    if (state.activeOmen && state.activeOmen.combatBonusMultiplier) {
        if (state.activeOmen.combatBonusFaction === 0 && !isDefending) attackerPower *= state.activeOmen.combatBonusMultiplier;
        else if (state.activeOmen.combatBonusFaction === 1 && isDefending) attackerPower *= state.activeOmen.combatBonusMultiplier;
    }

    const totalPower = attackerPower + defenderPower;
    const winChance = totalPower > 0 ? attackerPower / totalPower : 0.5;

    let attackerLossRatio: number;
    let defenderLossRatio: number;
    let description: string;

    if (winChance >= 0.78) {
        description = 'Decisive Victory';
        attackerLossRatio = 0.08;
        defenderLossRatio = 0.85;
    } else if (winChance >= 0.60) {
        description = 'Favorable Advantage';
        attackerLossRatio = 0.20;
        defenderLossRatio = 0.65;
    } else if (winChance >= 0.45) {
        description = 'Contested Battle';
        attackerLossRatio = 0.40;
        defenderLossRatio = 0.40;
    } else if (winChance >= 0.25) {
        description = 'Pyrrhic / Hazardous';
        attackerLossRatio = 0.65;
        defenderLossRatio = 0.25;
    } else {
        description = 'Crushing Defeat';
        attackerLossRatio = 0.85;
        defenderLossRatio = 0.10;
    }

    return {
        attackerPower: Math.round(attackerPower),
        defenderPower: Math.round(defenderPower),
        winChance: Math.round(winChance * 100) / 100,
        attackerLossRatio,
        defenderLossRatio,
        description,
    };
}

/** Auto-resolves a strategic invasion or defense between two connected provinces. */
export function autoResolveCampaignInvasion(
    state: CampaignStateContext,
    sourceProvinceId: string,
    targetProvinceId: string,
    isDefending: boolean = false,
): AutoResolveResult {
    const source = state.provinces.get(sourceProvinceId);
    const target = state.provinces.get(targetProvinceId);
    if (!source || !target) return { victory: false, summary: 'Invalid provinces', gloryGained: 0, goldGained: 0 };

    const matrix = calculateProvinceCombatPower(state, source, target, isDefending);
    const roll = cosmeticRandom();
    const won = roll < matrix.winChance;

    let gloryGained = 0;
    let goldGained = 0;

    const applyGarrisonLosses = (garrison: ProvinceGarrison[], lossRatio: number): ProvinceGarrison[] => {
        const surviveRatio = Math.max(0.15, 1 - Math.max(0, Math.min(0.9, lossRatio)));
        return garrison
            .map(g => ({ ...g, count: Math.max(0, Math.round(g.count * surviveRatio)) }))
            .filter(g => g.count > 0);
    };

    if (won) {
        if (!isDefending) {
            target.owner = 0;
            gloryGained = target.isCapital ? 150 : 60;
            goldGained = target.income.gold * CAMPAIGN_PACING.captureLootScale;
            state.warGlory += gloryGained;
            state.treasuryGold += goldGained;
            state.treasuryWood += target.income.wood * CAMPAIGN_PACING.captureLootScale;
            target.unrestTurns = CAMPAIGN_PACING.pacifyTurns;
            state.offerFinalChoiceIfDue();

            source.garrison = applyGarrisonLosses(source.garrison, matrix.attackerLossRatio * 0.5);
            if (source.garrison.length === 0) {
                source.garrison = [{ unitType: 0, count: 2, rank: 1 }];
            }
            const survivingFoot = Math.max(1, Math.round(4 * (1 - matrix.attackerLossRatio * 0.6)));
            const survivingArch = Math.max(1, Math.round(2 * (1 - matrix.attackerLossRatio * 0.6)));
            target.garrison = [
                { unitType: 0, count: survivingFoot, rank: 1 },
                { unitType: 2, count: survivingArch, rank: 1 },
            ];

            state.heroState.xp += 120;
            if (state.heroState.xp >= state.heroState.maxXp && state.heroState.level < 10) {
                state.heroState.level++;
                state.heroState.skillPoints++;
                state.heroState.xp -= state.heroState.maxXp;
                state.heroState.maxXp = Math.round(state.heroState.maxXp * 1.5);
            }

            for (const v of state.getDeployedVeterans()) {
                v.battlesSurvived++;
                v.kills += 4;
                if (v.battlesSurvived >= 3 && v.rank < 2) v.rank = 2;
                if (v.battlesSurvived >= 6 && v.rank < 3) v.rank = 3;
                if (v.traitId === 'royal_banner') {
                    gloryGained += 15;
                    state.warGlory += 15;
                }
            }
        } else {
            gloryGained = 40;
            goldGained = 100;
            state.warGlory += gloryGained;
            state.treasuryGold += goldGained;
            source.garrison = applyGarrisonLosses(source.garrison, matrix.defenderLossRatio);
            if (source.garrison.length === 0) {
                source.garrison = [{ unitType: 0, count: 2, rank: 1 }];
            }
        }
    } else {
        if (isDefending) {
            source.owner = 1;
            source.garrison = [{ unitType: 0, count: 6, rank: 2 }];
        } else {
            source.garrison = applyGarrisonLosses(source.garrison, matrix.attackerLossRatio);
            if (source.garrison.length === 0) {
                source.garrison = [{ unitType: 0, count: 1, rank: 1 }];
            }
            target.garrison = applyGarrisonLosses(target.garrison, matrix.defenderLossRatio);
        }
    }

    state.activeInvasionProvinceId = null;
    state.pendingCounterAttackProvinceId = null;
    state.saveCampaign();

    const summary = won
        ? `⚔️ Auto-Resolve VICTORY! Our forces captured ${target.name} (${matrix.description}). Awarded +${gloryGained} Glory & +${goldGained} Gold.`
        : `💀 Auto-Resolve DEFEAT! Assault on ${target.name} was repelled by fortified enemy lines.`;

    return { victory: won, summary, gloryGained, goldGained };
}

/** Computes starting resources, fortifications, units, and War Council bonuses bridged into an RTS match. */
export function computeCampaignBattleModifiers(
    state: CampaignStateContext,
    provinceId: string,
    isDefending: boolean,
): CampaignBattleModifiers {
    const prov = state.provinces.get(provinceId);
    const council = state.getCouncilSummary();
    let bonusGold = council.startingGoldBonus;
    let bonusWood = council.startingWoodBonus;
    let bonusStone = council.startingStoneBonus;
    let extraTowers = 0;
    let extraGuardTowers = council.extraGuardTowers;
    let townHallHpBonus = 0;
    const extraUnits: { unitType: number; count: number; rank: number }[] = [];

    if (prov && prov.buildings) {
        for (const b of prov.buildings) {
            if (b === 'gold_mine') bonusGold += 200;
            else if (b === 'sawmill') bonusWood += 200;
            else if (b === 'quarry') bonusStone += 100;
            else if (b === 'fortress_walls') { townHallHpBonus += 500; extraGuardTowers += 1; }
            else if (b === 'ballista_bastion') extraTowers += 2;
            else if (b === 'barracks') extraUnits.push({ unitType: 0, count: 2, rank: 2 });
            else if (b === 'archery_range') extraUnits.push({ unitType: 2, count: 2, rank: 2 });
            else if (b === 'sanctum') extraUnits.push({ unitType: 6, count: 1, rank: 2 });
            else if (b === 'siege_foundry') extraUnits.push({ unitType: 13, count: 1, rank: 1 });
        }
    }

    if (prov && prov.owner === 0 && prov.councilCharter) {
        const charter = TERRITORY_CHARTERS[prov.councilCharter];
        if (charter) {
            bonusGold += charter.battleGoldBonus;
            townHallHpBonus += charter.battleTownHallHp;
            if (charter.battleExtraUnits) {
                extraUnits.push({ ...charter.battleExtraUnits });
            }
        }
    }

    void isDefending;

    return {
        bonusGold,
        bonusWood,
        bonusStone,
        extraTowers,
        extraGuardTowers,
        extraUnits,
        townHallHpBonus,
        retinueHpBonusPct: council.retinueHpBonusPct,
        retinueDmgBonusPct: council.retinueDmgBonusPct,
        heroBonusLevels: council.heroBonusLevels,
    };
}

/** Applies the aftermath of an RTS campaign battle back onto the strategic map, retinue, and hero state. */
export function applyCampaignBattleResult(
    state: CampaignStateContext,
    won: boolean,
    provinceId: string,
    heroUpdate?: Partial<PersistentHeroState>,
): void {
    const prov = state.provinces.get(provinceId);
    if (!prov) return;

    if (won) {
        prov.owner = 0;
        const gloryReward = prov.isCapital ? 150 : 60;
        const goldReward = prov.income.gold * CAMPAIGN_PACING.captureLootScale;
        const woodReward = prov.income.wood * CAMPAIGN_PACING.captureLootScale;
        prov.unrestTurns = CAMPAIGN_PACING.pacifyTurns;

        state.warGlory += gloryReward;
        state.treasuryGold += goldReward;
        state.treasuryWood += woodReward;

        prov.garrison = [
            { unitType: 0, count: 4, rank: 1 },
            { unitType: 2, count: 2, rank: 1 },
        ];

        for (const vet of state.getDeployedVeterans()) {
            vet.battlesSurvived++;
            vet.kills += 3;
            if (vet.battlesSurvived >= 3 && vet.rank < 2) vet.rank = 2;
            if (vet.battlesSurvived >= 6 && vet.rank < 3) vet.rank = 3;
            if (vet.traitId === 'royal_banner') {
                state.warGlory += 15;
            }
        }

        if (state.veterans.length < MAX_RETINUE_ROSTER) {
            const deployedCount = state.veterans.filter((v) => v.deployed !== false).length;
            const earnedType = prov.biome === 'Forest' ? 2 : (prov.biome === 'Mountain' ? 8 : 0);
            state.veterans.push({
                id: state.createVeteranId(),
                name: `${prov.name} Vanguard Veteran`,
                unitType: earnedType,
                rank: 1,
                battlesSurvived: 1,
                kills: 5,
                deployed: deployedCount < MAX_DEPLOYED_RETINUE,
                traitId: null,
                originProvince: prov.name,
            });
        }
        state.offerFinalChoiceIfDue();
    } else if (prov.owner === 0) {
        prov.owner = 1;
        prov.garrison = [{ unitType: 0, count: 5, rank: 2 }];
    }

    if (heroUpdate) {
        Object.assign(state.heroState, heroUpdate);
    }

    state.activeInvasionProvinceId = null;
    state.pendingCounterAttackProvinceId = null;
    state.saveCampaign();
}

export function isCampaignWorldWon(state: CampaignStateContext): boolean {
    for (const prov of state.provinces.values()) {
        if (prov.owner !== 0) return false;
    }
    return true;
}

export function isCampaignWorldLost(state: CampaignStateContext): boolean {
    for (const prov of state.provinces.values()) {
        if (prov.owner === 0) return false;
    }
    return true;
}
