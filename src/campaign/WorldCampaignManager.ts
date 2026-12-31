import type { FinalChoice } from './story/Lore';
import {
    FINAL_DILEMMA_ID,
    HOLLOW_THRONE_PROVINCE,
    epilogueFor,
    finalThroneDilemma,
    type ChronicleEntry,
} from './story/Chronicle';
import {
    MAX_DEPLOYED_RETINUE,
    MAX_RETINUE_ROSTER,
    RECRUITABLE_RETINUE,
    VETERAN_TRAITS,
    computeCouncilModifiers,
    getVeteranPromotionCost,
    type CouncilModifierSummary,
    type TerritoryCharterId,
    type VeteranTraitId,
} from './RetinueAndCouncil';
import {
    type CampaignFaction,
    type CampaignStateContext,
    type GlobalOmen,
    type PersistentHeroState,
    type ProvinceBuildingType,
    type ProvinceNode,
    type StrategicDilemma,
    type VeteranUnit,
} from './CampaignTypes';
import {
    CAMPAIGN_STORAGE_KEY,
    hasSavedCampaignState,
    initDefaultWorldState,
    loadCampaignState,
    saveCampaignState,
} from './CampaignPersistence';
import {
    advanceCampaignStrategicTurn,
    buildProvinceInfrastructure,
    demolishProvinceBuilding,
    enactCampaignProvinceCharter,
    generateCampaignDilemma,
    recruitProvinceGarrison,
    resolveCampaignDilemma,
    unlockCampaignCouncilUpgrade,
    unlockCampaignDoctrine,
    type StrategicTurnResult,
} from './CampaignEconomyAndTurns';
import {
    applyCampaignBattleResult,
    autoResolveCampaignInvasion,
    calculateProvinceCombatPower,
    canInvadeProvince,
    computeCampaignBattleModifiers,
    isCampaignWorldLost,
    isCampaignWorldWon,
    type AutoResolveResult,
    type CampaignBattleModifiers,
    type CombatPowerProjection,
} from './CampaignBattleBridge';

export {
    BUILDING_CATALOG,
    CAMPAIGN_FACTIONS,
    type BiomeType,
    type CampaignFaction,
    type CampaignSaveData,
    type CampaignStateContext,
    type GlobalOmen,
    type PersistentHeroState,
    type ProvinceBuildingDef,
    type ProvinceBuildingType,
    type ProvinceGarrison,
    type ProvinceNode,
    type StrategicDilemma,
    type StrategicDilemmaChoice,
    type VeteranUnit,
} from './CampaignTypes';
export type { StrategicTurnResult } from './CampaignEconomyAndTurns';
export type {
    AutoResolveResult,
    CampaignBattleModifiers,
    CombatPowerProjection,
} from './CampaignBattleBridge';

export class WorldCampaignManager implements CampaignStateContext {
    public turnNumber: number = 1;
    public playerFaction: CampaignFaction = 'Humans';
    public aiFaction: CampaignFaction = 'Undead';
    public warGlory: number = 100;
    public treasuryGold: number = 400;
    public treasuryWood: number = 300;
    public treasuryStone: number = 100;

    public provinces: Map<string, ProvinceNode> = new Map();
    public unlockedDoctrines: Set<string> = new Set();
    public councilUpgrades: Set<string> = new Set();
    public veterans: VeteranUnit[] = [];
    public heroState: PersistentHeroState = {
        heroType: 15,
        heroName: 'Lord Halric',
        level: 1,
        xp: 0,
        maxXp: 200,
        skillPoints: 1,
        skill1Rank: 0,
        skill2Rank: 0,
        skill3Rank: 0,
        ultimateRank: 0,
        inventory: ['potion_health', null, null, null, null, null],
    };

    public activeInvasionProvinceId: string | null = null;
    public pendingCounterAttackProvinceId: string | null = null;
    public activeOmen: GlobalOmen | null = null;
    public activeDilemma: StrategicDilemma | null = null;
    /** Highest story act opened so far; provinces of later acts cannot be contested yet. */
    public actReached: number = 1;
    /** Dilemma choices taken so far (actionIds). */
    public decisions: Set<string> = new Set();
    /** Acts whose closing hook has already been told in the chronicle. */
    public actsClosed: Set<number> = new Set();
    /** Whether the dynasty prologue has been shown for this campaign. */
    public prologueSeen: boolean = false;
    /** The final Hollow Throne decision, once taken. */
    public finalChoice: FinalChoice['id'] | null = null;
    private nextVeteranId: number = 3;

    constructor() {
        if (this.hasSavedCampaign()) {
            this.loadCampaign();
        } else {
            this.initDefaultWorld();
        }
    }

    public createVeteranId(): string {
        return `vet_${this.nextVeteranId++}`;
    }

    public syncNextVeteranId(): void {
        let maxNum = 2;
        for (const v of this.veterans) {
            const m = /^vet_(\d+)$/.exec(v.id);
            if (m) {
                const n = parseInt(m[1], 10);
                if (Number.isFinite(n) && n > maxNum) maxNum = n;
            }
        }
        this.nextVeteranId = maxNum + 1;
    }

    // --- PERSISTENCE & WORLD INITIALIZATION ---
    public hasSavedCampaign(): boolean {
        return hasSavedCampaignState();
    }

    public initDefaultWorld(playerFaction: CampaignFaction = 'Humans', heroType: number = 15): void {
        initDefaultWorldState(this, playerFaction, heroType);
    }

    public saveCampaign(): void {
        saveCampaignState(this);
    }

    public loadCampaign(): boolean {
        return loadCampaignState(this);
    }

    public resetCampaign(): void {
        localStorage.removeItem(CAMPAIGN_STORAGE_KEY);
        this.initDefaultWorld(this.playerFaction, this.heroState.heroType);
    }

    // --- PROVINCIAL INFRASTRUCTURE, GARRISONS & DOCTRINES ---
    public buildProvinceInfrastructure(provinceId: string, buildingType: ProvinceBuildingType): boolean {
        return buildProvinceInfrastructure(this, provinceId, buildingType);
    }

    public demolishProvinceBuilding(provinceId: string, slotIndex: number): boolean {
        return demolishProvinceBuilding(this, provinceId, slotIndex);
    }

    public recruitGarrison(provinceId: string, unitType: number, costGold: number, costWood: number): boolean {
        return recruitProvinceGarrison(this, provinceId, unitType, costGold, costWood);
    }

    public unlockDoctrine(doctrineId: string): boolean {
        return unlockCampaignDoctrine(this, doctrineId);
    }

    public unlockCouncilUpgrade(upgradeId: string): boolean {
        return unlockCampaignCouncilUpgrade(this, upgradeId);
    }

    public enactProvinceCharter(provinceId: string, charterId: TerritoryCharterId): boolean {
        return enactCampaignProvinceCharter(this, provinceId, charterId);
    }

    // --- STRATEGIC TURN, CHRONICLE & DILEMMAS ---
    public endStrategicTurn(): StrategicTurnResult {
        return advanceCampaignStrategicTurn(this);
    }

    /** True once the enemy citadel is ours and the throne has not been decided. */
    public isFinalChoicePending(): boolean {
        return this.finalChoice === null && this.provinces.get(HOLLOW_THRONE_PROVINCE)?.owner === 0;
    }

    /** Puts the Hollow Throne decision in front of the player when it is due. Returns whether it is pending. */
    public offerFinalChoiceIfDue(): boolean {
        if (!this.isFinalChoicePending()) return false;
        if (this.activeDilemma?.id !== FINAL_DILEMMA_ID) this.activeDilemma = finalThroneDilemma();
        return true;
    }

    /** The closing chronicle page, once the throne has been decided. */
    public getEpilogue(): ChronicleEntry | null {
        return this.finalChoice ? epilogueFor(this.finalChoice) : null;
    }

    public markPrologueSeen(): void {
        if (this.prologueSeen) return;
        this.prologueSeen = true;
        this.saveCampaign();
    }

    public generateRandomDilemma(): StrategicDilemma {
        return generateCampaignDilemma(this);
    }

    public resolveDilemma(actionId: string): string {
        return resolveCampaignDilemma(this, actionId);
    }

    // --- INVASION, AUTO-RESOLVE & RTS BATTLE BRIDGE ---
    public canInvade(targetProvinceId: string): boolean {
        return canInvadeProvince(this, targetProvinceId);
    }

    public calculateCombatPower(
        sourceProvince: ProvinceNode,
        targetProvince: ProvinceNode,
        isDefending: boolean = false,
    ): CombatPowerProjection {
        return calculateProvinceCombatPower(this, sourceProvince, targetProvince, isDefending);
    }

    public autoResolveInvasion(
        sourceProvinceId: string,
        targetProvinceId: string,
        isDefending: boolean = false,
    ): AutoResolveResult {
        return autoResolveCampaignInvasion(this, sourceProvinceId, targetProvinceId, isDefending);
    }

    public getBattleModifiers(provinceId: string, isDefending: boolean): CampaignBattleModifiers {
        return computeCampaignBattleModifiers(this, provinceId, isDefending);
    }

    public onBattleResolved(won: boolean, provinceId: string, heroUpdate?: Partial<PersistentHeroState>): void {
        applyCampaignBattleResult(this, won, provinceId, heroUpdate);
    }

    public isCampaignWon(): boolean {
        return isCampaignWorldWon(this);
    }

    public isCampaignLost(): boolean {
        return isCampaignWorldLost(this);
    }

    // --- PERSISTENT VETERAN RETINUE & WAR COUNCIL MANAGEMENT ---
    public getCouncilSummary(): CouncilModifierSummary {
        return computeCouncilModifiers(this.councilUpgrades);
    }

    public getDeployedVeterans(): VeteranUnit[] {
        return this.veterans.filter((v) => v.deployed !== false).slice(0, MAX_DEPLOYED_RETINUE);
    }

    public toggleVeteranDeployment(vetId: string): boolean {
        const vet = this.veterans.find((v) => v.id === vetId);
        if (!vet) return false;
        const currentlyDeployed = vet.deployed !== false;
        if (currentlyDeployed) {
            vet.deployed = false;
            this.saveCampaign();
            return true;
        }
        const deployedCount = this.veterans.filter((v) => v.deployed !== false).length;
        if (deployedCount >= MAX_DEPLOYED_RETINUE) return false;
        vet.deployed = true;
        this.saveCampaign();
        return true;
    }

    public recruitVeteran(templateId: string): VeteranUnit | null {
        if (this.veterans.length >= MAX_RETINUE_ROSTER) return null;
        const tpl = RECRUITABLE_RETINUE.find((t) => t.id === templateId);
        if (!tpl) return null;
        if (
            this.treasuryGold < tpl.costGold ||
            this.treasuryWood < tpl.costWood ||
            this.warGlory < tpl.costGlory
        ) {
            return null;
        }

        this.treasuryGold -= tpl.costGold;
        this.treasuryWood -= tpl.costWood;
        this.warGlory -= tpl.costGlory;

        const deployedCount = this.veterans.filter((v) => v.deployed !== false).length;
        const unit: VeteranUnit = {
            id: this.createVeteranId(),
            name: tpl.name,
            unitType: tpl.unitType,
            rank: tpl.startingRank,
            battlesSurvived: 0,
            kills: 0,
            deployed: deployedCount < MAX_DEPLOYED_RETINUE,
            traitId: tpl.defaultTrait ?? null,
            originProvince: 'Imperial Muster',
        };
        this.veterans.push(unit);
        this.saveCampaign();
        return unit;
    }

    public promoteVeteran(vetId: string): boolean {
        const vet = this.veterans.find((v) => v.id === vetId);
        if (!vet || vet.rank >= 3) return false;
        const cost = getVeteranPromotionCost(vet.rank);
        if (!cost) return false;
        if (this.treasuryGold < cost.gold || this.warGlory < cost.glory) return false;

        this.treasuryGold -= cost.gold;
        this.warGlory -= cost.glory;
        vet.rank = Math.min(3, vet.rank + 1);
        this.saveCampaign();
        return true;
    }

    public assignVeteranTrait(vetId: string, traitId: VeteranTraitId): boolean {
        const vet = this.veterans.find((v) => v.id === vetId);
        const trait = VETERAN_TRAITS[traitId];
        if (!vet || !trait) return false;
        if (vet.traitId === traitId) return false;
        if (this.treasuryGold < trait.costGold || this.warGlory < trait.costGlory) return false;

        this.treasuryGold -= trait.costGold;
        this.warGlory -= trait.costGlory;
        vet.traitId = traitId;
        this.saveCampaign();
        return true;
    }

    public spendHeroSkillPoint(slot: 1 | 2 | 3 | 4): boolean {
        if (this.heroState.skillPoints <= 0) return false;
        if (slot === 4) {
            if (this.heroState.level < 4 || this.heroState.ultimateRank >= 1) return false;
            this.heroState.ultimateRank++;
        } else if (slot === 1) {
            if (this.heroState.skill1Rank >= 3) return false;
            this.heroState.skill1Rank++;
        } else if (slot === 2) {
            if (this.heroState.skill2Rank >= 3) return false;
            this.heroState.skill2Rank++;
        } else {
            if (this.heroState.skill3Rank >= 3) return false;
            this.heroState.skill3Rank++;
        }
        this.heroState.skillPoints--;
        this.saveCampaign();
        return true;
    }
}
