/**
 * Campaign story bible as data. The design document (Spanish) is docs/lore/historia.md;
 * the strings here are the in-game (English) text. Tone: serious epic, chronicle style.
 */

export type DynastyFaction = 'Humans' | 'Orcs' | 'Undead' | 'NightElves';

export interface Dynasty {
    faction: DynastyFaction;
    name: string;
    seat: string;
    /** Why this dynasty goes to war, one line. */
    cause: string;
    /** Opening chronicle shown when the player starts a campaign with this dynasty. */
    prologue: string;
}

export interface StoryCharacter {
    id: string;
    name: string;
    title: string;
    role: 'narrator' | 'sovereign' | 'wildcard';
    description: string;
}

export interface StoryAct {
    number: 1 | 2 | 3;
    title: string;
    /** Enemy provinces whose capture belongs to this act, in the order the story expects. */
    provinceIds: readonly string[];
    opening: string;
    /** Revelation that closes the act once all its provinces are taken. */
    closingHook: string;
}

export interface FinalChoice {
    id: 'shatter_throne' | 'claim_throne';
    label: string;
    outcome: string;
}

export const WORLD_PREMISE =
    'Four centuries ago the Four Crowns signed the Concord and raised the Concord Engine on the Stormforge Plateau, ' +
    'sharing the Aether that runs beneath the Vael. Three winters ago the Aether began to fade. The chroniclers call it the Dimming. ' +
    'Each crown blames the others, and the Concord broke in a single night.';

export const DYNASTIES: Readonly<Record<DynastyFaction, Dynasty>> = {
    Humans: {
        faction: 'Humans',
        name: 'The Iron Concord',
        seat: 'Grand Citadel of Dawn',
        cause: 'Their walls are Aether-tempered iron. Without the Aether, the realm falls.',
        prologue:
            'That winter the forges of the Iron Concord burned cold for the first time in four hundred years. ' +
            'The granaries emptied, and the banners were raised not for glory but for bread.',
    },
    Orcs: {
        faction: 'Orcs',
        name: 'The Ashen Clans',
        seat: 'Bloodgorge Canyon',
        cause: 'Shut out of the Concord and driven into the ash lands, they march to right an old wrong.',
        prologue:
            'The Ashen Clans were never offered a seat at the Concord. For four centuries they waited in the ash. ' +
            'When the Aether failed the crowns that had exiled them, the war drums answered.',
    },
    Undead: {
        faction: 'Undead',
        name: 'The Pale Dominion',
        seat: 'Obsidian Necropolis',
        cause: 'The Aether holds their ancestors together. If it fades, the Dominion turns to dust.',
        prologue:
            'In the halls of the Pale Dominion the honoured dead began to crumble. ' +
            'The Dominion had cheated death once. It would not be made to die again.',
    },
    NightElves: {
        faction: 'NightElves',
        name: 'The Verdant Wardens',
        seat: 'Font of Aurelia',
        cause: 'They believe the Engine is a wound in the world and must be silenced so the Aether can heal.',
        prologue:
            'The Verdant Wardens had warned the Four Crowns that the Engine drank too deep. No one listened. ' +
            'Now the groves were dying, and the wardens took up the bow.',
    },
};

export const CHARACTERS: readonly StoryCharacter[] = [
    {
        id: 'ysolde',
        name: 'Ysolde Marrow',
        title: 'Last Keeper of the Concord',
        role: 'narrator',
        description: 'Archivist of the Engine and narrator of the chronicle. Neutral, unheeded, and the first to suspect the Aether is being taken.',
    },
    {
        id: 'morvane',
        name: 'Morvane',
        title: 'Hierarch of the Pale Dominion',
        role: 'sovereign',
        description: 'The last living signatory of the Concord. He refuses to die a second time.',
    },
    {
        id: 'ilsabet',
        name: 'Ilsabet',
        title: 'Queen Regent of the Iron Concord',
        role: 'sovereign',
        description: 'She decided that to save her people, the rest of the world may wither.',
    },
    {
        id: 'tavan',
        name: 'Tavan Greaves',
        title: 'Mercenary Captain',
        role: 'wildcard',
        description: 'Sells his sword to the highest bidder. The player\'s choices make him an ally or a traitor.',
    },
];

/** Enemy sovereign for each faction the AI can play (WorldCampaignManager.initDefaultWorld). */
export const ENEMY_SOVEREIGN: Readonly<Partial<Record<DynastyFaction, string>>> = {
    Undead: 'morvane',
    Humans: 'ilsabet',
};

export const ACTS: readonly StoryAct[] = [
    {
        number: 1,
        title: 'The Dimming',
        provinceIds: ['p_ancient_grove', 'p_shadowmire'],
        opening:
            'The war began at the borders. A grey-robed archivist named Ysolde Marrow asked for an audience, ' +
            'carrying a map of the leylines that no one wished to read.',
        closingHook:
            'In the marshes the scouts found the dead drained of every spark of Aether. The wound was not natural.',
    },
    {
        number: 2,
        title: 'The Leyline War',
        provinceIds: ['p_stormforge', 'p_bloodgorge', 'p_serpent_isle', 'p_frostpeak'],
        opening:
            'Every army now marched on the Engine. Whoever held the Stormforge Plateau held the heart of the Vael.',
        closingHook:
            'The Engine was not dying. Its flow ran east, and Ysolde traced it to a throne beneath the enemy citadel.',
    },
    {
        number: 3,
        title: 'The Hollow Throne',
        provinceIds: ['p_dragonreach', 'p_grimhold', 'p_emerald_sanctuary', 'p_blighted_citadel'],
        opening:
            'Beneath the last citadel sat the Hollow Throne, drinking the Aether of the whole world. ' +
            'Its master spoke at last, and offered to share it.',
        closingHook: 'The throne room stood open. One decision remained.',
    },
];

export const FINAL_CHOICES: readonly FinalChoice[] = [
    {
        id: 'shatter_throne',
        label: 'Shatter the Hollow Throne',
        outcome: 'The Aether flowed back into the Vael. A new Concord could be forged, and this time every crown had a seat.',
    },
    {
        id: 'claim_throne',
        label: 'Claim the Hollow Throne',
        outcome: 'The victor ruled the whole Vael, and the Dimming went on. Ysolde recorded it without judgement.',
    },
];

/** The act a province belongs to, or undefined for the player's starting lands. */
export function actForProvince(provinceId: string): StoryAct | undefined {
    return ACTS.find(act => act.provinceIds.includes(provinceId));
}
