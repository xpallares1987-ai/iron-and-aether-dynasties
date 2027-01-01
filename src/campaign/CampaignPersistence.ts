import { safeParseJson } from '../core/storage';
import { ACTS } from './story/Lore';
import { isFinalChoiceId } from './story/Chronicle';
import {
    MAX_DEPLOYED_RETINUE,
    TERRITORY_CHARTERS,
    VETERAN_TRAITS,
    WAR_COUNCIL_UPGRADES,
} from './RetinueAndCouncil';
import {
    CAMPAIGN_FACTIONS,
    type CampaignFaction,
    type CampaignSaveData,
    type CampaignStateContext,
    type ProvinceNode,
} from './CampaignTypes';

export const CAMPAIGN_STORAGE_KEY = 'rts_world_conquest_save_v1';

/** Save data comes from localStorage: only accept a known faction before it reaches the UI. */
export function isCampaignFaction(value: unknown): value is CampaignFaction {
    return typeof value === 'string' && (CAMPAIGN_FACTIONS as readonly string[]).includes(value);
}

/** Numbers from the localStorage save: anything that is not a finite number falls back to the new-game value. */
export function savedNumber(value: unknown, fallback: number): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

export function hasSavedCampaignState(): boolean {
    try {
        return !!localStorage.getItem(CAMPAIGN_STORAGE_KEY);
    } catch {
        return false;
    }
}

/** Creates the 14-province world conquest strategic map topology. */
export function createDefaultWorldProvinces(): ProvinceNode[] {
    return [
        // Row 1 (West / Player Heartland)
        {
            id: 'p_sunstrider',
            name: 'Dawnmere Heartland',
            biome: 'Plains',
            owner: 0,
            x: 120,
            y: 300,
            neighbors: ['p_whispering_woods', 'p_silverstrand', 'p_ironcrag'],
            garrison: [{ unitType: 0, count: 4, rank: 1 }, { unitType: 2, count: 3, rank: 1 }],
            buildings: ['gold_mine', 'barracks'],
            income: { gold: 120, wood: 80, stone: 40, glory: 20 },
            landmark: { name: 'Grand Citadel of Dawn', description: '+20% global starting population supply and farm output.', icon: 'crown', bonusType: 'gold', bonusValue: 20 },
            isCapital: true,
        },
        {
            id: 'p_whispering_woods',
            name: 'Whispering Woods',
            biome: 'Forest',
            owner: 0,
            x: 240,
            y: 150,
            neighbors: ['p_sunstrider', 'p_ancient_grove', 'p_ironcrag'],
            garrison: [{ unitType: 2, count: 4, rank: 1 }],
            buildings: ['sawmill'],
            income: { gold: 60, wood: 140, stone: 20, glory: 15 },
            landmark: { name: 'Ancient Lumber Mills', description: '+50 Wood tribute per strategic turn.', icon: 'trees', bonusType: 'wood', bonusValue: 50 },
        },
        {
            id: 'p_silverstrand',
            name: 'Silverstrand Coast',
            biome: 'Coastal',
            owner: 0,
            x: 220,
            y: 460,
            neighbors: ['p_sunstrider', 'p_serpent_isle', 'p_shadowmire'],
            garrison: [{ unitType: 0, count: 3, rank: 1 }, { unitType: 49, count: 1, rank: 1 }],
            buildings: ['marketplace'],
            income: { gold: 140, wood: 60, stone: 30, glory: 15 },
            landmark: { name: 'Harbor of Tides', description: 'Unlocks Naval Transport & War Frigates in adjacent invasions.', icon: 'anchor', bonusType: 'gold', bonusValue: 40 },
        },

        // Row 2 (Central Frontiers)
        {
            id: 'p_ironcrag',
            name: 'Ironcrag Foothills',
            biome: 'Mountain',
            owner: 0,
            x: 360,
            y: 280,
            neighbors: ['p_sunstrider', 'p_whispering_woods', 'p_stormforge', 'p_bloodgorge'],
            garrison: [{ unitType: 0, count: 5, rank: 1 }, { unitType: 22, count: 1, rank: 1 }],
            buildings: ['quarry', 'fortress_walls'],
            income: { gold: 80, wood: 40, stone: 120, glory: 20 },
            landmark: { name: 'Dwarven Deep Quarry', description: '+20% Armor to all melee infantry.', icon: 'shield', bonusType: 'armor', bonusValue: 20 },
        },
        {
            id: 'p_ancient_grove',
            name: 'Ancient Moon-Grove',
            biome: 'Forest',
            owner: 1,
            x: 420,
            y: 110,
            neighbors: ['p_whispering_woods', 'p_frostpeak', 'p_stormforge'],
            garrison: [{ unitType: 84, count: 6, rank: 1 }, { unitType: 88, count: 3, rank: 1 }],
            buildings: ['archery_range'],
            income: { gold: 70, wood: 150, stone: 30, glory: 25 },
            landmark: { name: 'Font of Aurelia', description: 'Restores +15 HP/s to all friendly units within friendly borders.', icon: 'moon', bonusType: 'health', bonusValue: 15 },
        },
        {
            id: 'p_shadowmire',
            name: 'Shadowmire Marshes',
            biome: 'Swamp',
            owner: 1,
            x: 390,
            y: 480,
            neighbors: ['p_silverstrand', 'p_bloodgorge', 'p_serpent_isle'],
            garrison: [{ unitType: 83, count: 6, rank: 1 }, { unitType: 86, count: 2, rank: 1 }],
            buildings: ['sanctum'],
            income: { gold: 90, wood: 90, stone: 30, glory: 20 },
            landmark: { name: 'Witchweed Bog', description: 'Reduces enemy army invasion movement speed by 25%.', icon: 'zap', bonusType: 'mana', bonusValue: 25 },
        },

        // Row 3 (Mid-Empire Strategic Chokepoints)
        {
            id: 'p_stormforge',
            name: 'Stormforge Plateau',
            biome: 'Mountain',
            owner: 1,
            x: 550,
            y: 200,
            neighbors: ['p_ancient_grove', 'p_ironcrag', 'p_frostpeak', 'p_dragonreach'],
            garrison: [{ unitType: 87, count: 4, rank: 2 }, { unitType: 86, count: 3, rank: 2 }],
            buildings: ['quarry', 'ballista_bastion'],
            income: { gold: 100, wood: 60, stone: 140, glory: 35 },
            landmark: { name: 'Arcane Leyline Spire', description: '+30% Hero XP gain in all tactical encounters.', icon: 'sparkles', bonusType: 'xp', bonusValue: 30 },
        },
        {
            id: 'p_bloodgorge',
            name: 'Bloodgorge Canyon',
            biome: 'Corrupted',
            owner: 1,
            x: 530,
            y: 380,
            neighbors: ['p_ironcrag', 'p_shadowmire', 'p_dragonreach', 'p_grimhold'],
            garrison: [{ unitType: 0, count: 6, rank: 2 }, { unitType: 2, count: 4, rank: 2 }],
            buildings: ['barracks'],
            income: { gold: 110, wood: 70, stone: 80, glory: 30 },
            landmark: { name: 'War Drums of Slaughter', description: '+15% Attack Speed to all combat units.', icon: 'swords', bonusType: 'glory', bonusValue: 15 },
        },
        {
            id: 'p_serpent_isle',
            name: 'Serpent\'s Reef',
            biome: 'Coastal',
            owner: 1,
            x: 480,
            y: 540,
            neighbors: ['p_silverstrand', 'p_shadowmire', 'p_emerald_sanctuary'],
            garrison: [{ unitType: 91, count: 3, rank: 2 }, { unitType: 60, count: 2, rank: 2 }],
            buildings: ['gold_mine'],
            income: { gold: 160, wood: 50, stone: 40, glory: 25 },
            landmark: { name: 'Pearl of the Deep Kraken', description: '+50 Gold tribute per turn and water walking mobility.', icon: 'anchor', bonusType: 'gold', bonusValue: 50 },
        },

        // Row 4 (East / Enemy Strongholds)
        {
            id: 'p_frostpeak',
            name: 'Frostpeak Highlands',
            biome: 'Tundra',
            owner: 1,
            x: 700,
            y: 120,
            neighbors: ['p_ancient_grove', 'p_stormforge', 'p_blighted_citadel'],
            garrison: [{ unitType: 88, count: 8, rank: 2 }, { unitType: 87, count: 4, rank: 2 }],
            buildings: ['fortress_walls', 'archery_range'],
            income: { gold: 90, wood: 80, stone: 110, glory: 40 },
            landmark: { name: 'Glacial Vault', description: 'Slows attacker units by 20% when defending.', icon: 'snowflake', bonusType: 'health', bonusValue: 20 },
        },
        {
            id: 'p_dragonreach',
            name: 'Dragonreach Caldera',
            biome: 'Volcanic',
            owner: 1,
            x: 720,
            y: 280,
            neighbors: ['p_stormforge', 'p_bloodgorge', 'p_blighted_citadel', 'p_grimhold'],
            garrison: [{ unitType: 89, count: 4, rank: 3 }, { unitType: 0, count: 6, rank: 2 }],
            buildings: ['gold_mine', 'siege_foundry'],
            income: { gold: 120, wood: 60, stone: 90, glory: 50 },
            landmark: { name: 'Dragon Nether-Roost', description: 'Attacks deal +15 Fire Splash Damage.', icon: 'flame', bonusType: 'glory', bonusValue: 50 },
        },
        {
            id: 'p_grimhold',
            name: 'Grimhold Bastion',
            biome: 'Mountain',
            owner: 1,
            x: 690,
            y: 440,
            neighbors: ['p_bloodgorge', 'p_dragonreach', 'p_emerald_sanctuary', 'p_blighted_citadel'],
            garrison: [{ unitType: 90, count: 5, rank: 2 }, { unitType: 22, count: 2, rank: 2 }],
            buildings: ['fortress_walls', 'ballista_bastion'],
            income: { gold: 100, wood: 80, stone: 150, glory: 35 },
            landmark: { name: 'Blackstone Bastion', description: '+40% Tower HP and defensive armor.', icon: 'shield-alert', bonusType: 'towerHp', bonusValue: 40 },
        },
        {
            id: 'p_emerald_sanctuary',
            name: 'Emerald Sanctuary',
            biome: 'Forest',
            owner: 1,
            x: 650,
            y: 550,
            neighbors: ['p_serpent_isle', 'p_grimhold'],
            garrison: [{ unitType: 85, count: 8, rank: 2 }, { unitType: 40, count: 1, rank: 2 }],
            buildings: ['sanctum', 'sawmill'],
            income: { gold: 110, wood: 160, stone: 50, glory: 30 },
            landmark: { name: 'Sanctuary of Life', description: '+25 HP/s healing and +1 bonus hero consumable charge.', icon: 'heart', bonusType: 'health', bonusValue: 25 },
        },

        // Enemy Capital Citadel
        {
            id: 'p_blighted_citadel',
            name: 'Obsidian Necropolis',
            biome: 'Corrupted',
            owner: 1,
            x: 880,
            y: 280,
            neighbors: ['p_frostpeak', 'p_dragonreach', 'p_grimhold'],
            garrison: [{ unitType: 0, count: 10, rank: 3 }, { unitType: 2, count: 6, rank: 3 }, { unitType: 90, count: 4, rank: 3 }],
            buildings: ['fortress_walls', 'ballista_bastion', 'siege_foundry'],
            income: { gold: 200, wood: 150, stone: 150, glory: 80 },
            landmark: { name: 'Throne of the Damned', description: 'Enemy Citadel. Conquer to achieve total World Conquest!', icon: 'skull', bonusType: 'glory', bonusValue: 100 },
            isCapital: true,
        },
    ];
}

export function initDefaultWorldState(
    state: CampaignStateContext,
    playerFaction: CampaignFaction = 'Humans',
    heroType: number = 15,
): void {
    state.turnNumber = 1;
    state.actReached = 1;
    state.decisions.clear();
    state.actsClosed.clear();
    state.prologueSeen = false;
    state.finalChoice = null;
    state.playerFaction = playerFaction;
    state.aiFaction = playerFaction === 'Undead' ? 'Humans' : 'Undead';
    state.warGlory = 100;
    state.treasuryGold = 500;
    state.treasuryWood = 400;
    state.treasuryStone = 150;
    state.unlockedDoctrines.clear();
    state.councilUpgrades.clear();
    state.veterans = [
        {
            id: 'vet_1',
            name: 'Royal Footman Veteran',
            unitType: 0,
            rank: 1,
            battlesSurvived: 1,
            kills: 4,
            deployed: true,
            traitId: 'vanguard_plate',
            originProvince: 'Dawnmere Heartland',
        },
        {
            id: 'vet_2',
            name: 'Sharpshooter Vanguard',
            unitType: 2,
            rank: 1,
            battlesSurvived: 1,
            kills: 6,
            deployed: true,
            traitId: 'keen_volley',
            originProvince: 'Whispering Woods',
        },
    ];
    state.syncNextVeteranId();

    state.heroState = {
        heroType,
        heroName: heroType === 15 ? 'King Halric' : (heroType === 21 ? 'Paladin Aldric' : (heroType === 28 ? 'Aethermage Vessaran' : (heroType === 34 ? 'Stormseer Korvath' : 'Commander'))),
        level: 1,
        xp: 0,
        maxXp: 200,
        skillPoints: 1,
        skill1Rank: 0,
        skill2Rank: 0,
        skill3Rank: 0,
        ultimateRank: 0,
        inventory: ['potion_health', 'boots_speed', null, null, null, null],
    };

    state.provinces.clear();
    for (const n of createDefaultWorldProvinces()) {
        state.provinces.set(n.id, n);
    }

    state.saveCampaign();
}

export function saveCampaignState(state: CampaignStateContext): void {
    const data: CampaignSaveData = {
        turnNumber: state.turnNumber,
        playerFaction: state.playerFaction,
        aiFaction: state.aiFaction,
        warGlory: state.warGlory,
        treasuryGold: state.treasuryGold,
        treasuryWood: state.treasuryWood,
        treasuryStone: state.treasuryStone,
        provinces: Array.from(state.provinces.values()),
        unlockedDoctrines: Array.from(state.unlockedDoctrines),
        veterans: state.veterans,
        heroState: state.heroState,
        activeInvasionProvinceId: state.activeInvasionProvinceId,
        pendingCounterAttackProvinceId: state.pendingCounterAttackProvinceId,
        activeOmen: state.activeOmen,
        activeDilemma: state.activeDilemma,
        actReached: state.actReached,
        decisions: Array.from(state.decisions),
        actsClosed: Array.from(state.actsClosed),
        prologueSeen: state.prologueSeen,
        finalChoice: state.finalChoice,
        councilUpgrades: Array.from(state.councilUpgrades),
    };
    try {
        localStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(data));
    } catch {
        // Storage quota exceeded or blocked in restricted browser context
    }
}

export function loadCampaignState(state: CampaignStateContext): boolean {
    const raw = localStorage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!raw) return false;
    try {
        const parsed = safeParseJson(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
        const data = parsed as CampaignSaveData;
        state.turnNumber = savedNumber(data.turnNumber, 1);
        state.playerFaction = isCampaignFaction(data.playerFaction) ? data.playerFaction : 'Humans';
        state.aiFaction = isCampaignFaction(data.aiFaction) ? data.aiFaction : 'Undead';
        state.warGlory = savedNumber(data.warGlory, 100);
        state.treasuryGold = savedNumber(data.treasuryGold, 500);
        state.treasuryWood = savedNumber(data.treasuryWood, 400);
        state.treasuryStone = savedNumber(data.treasuryStone, 150);
        if (!Array.isArray(data.provinces)) return false;
        state.provinces.clear();
        for (const p of data.provinces) {
            if (!p || typeof p !== 'object' || typeof p.id !== 'string') continue;
            if (!Array.isArray(p.buildings)) p.buildings = [];
            if (p.councilCharter && !(p.councilCharter in TERRITORY_CHARTERS)) {
                p.councilCharter = null;
            }
            state.provinces.set(p.id, p);
        }
        if (state.provinces.size === 0) return false;
        state.unlockedDoctrines = new Set(data.unlockedDoctrines || []);
        state.councilUpgrades = new Set(
            Array.isArray(data.councilUpgrades)
                ? data.councilUpgrades.filter((id) => typeof id === 'string' && id in WAR_COUNCIL_UPGRADES)
                : [],
        );
        state.veterans = Array.isArray(data.veterans) ? data.veterans : [];
        let deployedSeen = 0;
        for (const v of state.veterans) {
            if (v.deployed === undefined) {
                v.deployed = deployedSeen < MAX_DEPLOYED_RETINUE;
            }
            if (v.deployed) deployedSeen++;
            if (v.traitId && !(v.traitId in VETERAN_TRAITS)) {
                v.traitId = null;
            }
        }
        state.syncNextVeteranId();
        if (data.heroState && typeof data.heroState === 'object' && !Array.isArray(data.heroState)) {
            state.heroState = data.heroState;
        }
        state.activeInvasionProvinceId = data.activeInvasionProvinceId;
        state.pendingCounterAttackProvinceId = data.pendingCounterAttackProvinceId;
        state.activeOmen = data.activeOmen || null;
        state.activeDilemma = data.activeDilemma || null;
        const savedAct = Math.trunc(savedNumber(data.actReached, 1));
        state.actReached = Math.min(ACTS.length, Math.max(1, savedAct));
        state.decisions = new Set(Array.isArray(data.decisions) ? data.decisions.filter(d => typeof d === 'string') : []);
        state.actsClosed = new Set(Array.isArray(data.actsClosed) ? data.actsClosed.filter(n => ACTS.some(a => a.number === n)) : []);
        state.prologueSeen = typeof data.prologueSeen === 'boolean' ? data.prologueSeen : state.turnNumber > 1;
        state.finalChoice = isFinalChoiceId(data.finalChoice) ? data.finalChoice : null;
        return true;
    } catch (e) {
        console.error('Failed to load campaign save:', e);
        try {
            localStorage.setItem(`${CAMPAIGN_STORAGE_KEY}_corrupt_backup`, raw);
        } catch {
            // Storage quota may be exceeded
        }
        initDefaultWorldState(state);
        return false;
    }
}
