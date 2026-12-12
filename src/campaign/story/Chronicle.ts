/**
 * Campaign presentation: the chronicle Ysolde Marrow keeps between turns, the dynasty
 * prologue, the omens of the Dimming and the final Hollow Throne decision.
 * Pure data and functions so the manager and the tests can share them.
 */
import { ACTS, DYNASTIES, FINAL_CHOICES, WORLD_PREMISE } from './Lore';
import type { DynastyFaction, FinalChoice, StoryAct } from './Lore';

/** One page of the chronicle, shown in the chronicle modal. */
export interface ChronicleEntry {
    title: string;
    paragraphs: string[];
}

/** Shape of an omen; structurally identical to GlobalOmen in WorldCampaignManager. */
export interface OmenTemplate {
    id: string;
    title: string;
    icon: string;
    description: string;
    durationTurns: number;
    goldMultiplier?: number;
    woodMultiplier?: number;
    combatBonusFaction?: number;
    combatBonusMultiplier?: number;
}

/** Omens of the Dimming. Ids are kept from the old omens so saves stay valid. */
export const DIMMING_OMENS: readonly OmenTemplate[] = [
    {
        id: 'omen_harvest', title: 'Aether Swell', icon: 'wheat', durationTurns: 3, goldMultiplier: 1.4, woodMultiplier: 1.4,
        description: 'A leyline swelled beneath the Vael and the fields answered. +40% Gold and Wood.',
    },
    {
        id: 'omen_bloodmoon', title: 'The Hollow Hunger', icon: 'moon', durationTurns: 2, combatBonusFaction: 1, combatBonusMultiplier: 1.25,
        description: 'The Hollow Throne drank deep, and the enemy marched with stolen strength. Enemy armies +25% combat power.',
    },
    {
        id: 'omen_solar', title: 'The Concord Remembered', icon: 'sun', durationTurns: 2, combatBonusFaction: 0, combatBonusMultiplier: 1.20,
        description: 'For a few nights the old Aether burned in our banners again. Our forces +20% combat power.',
    },
    {
        id: 'omen_blizzard', title: 'The Grey Frost', icon: 'snowflake', durationTurns: 3, woodMultiplier: 0.7,
        description: 'Where the Aether faded, the frost came early and the forests stood dead. -30% Wood.',
    },
];

/** A fresh copy of an omen: the manager counts its duration down in place. */
export function pickOmen(roll: number): OmenTemplate {
    const index = Math.min(DIMMING_OMENS.length - 1, Math.max(0, Math.floor(roll * DIMMING_OMENS.length)));
    return { ...DIMMING_OMENS[index] };
}

/** The opening chronicle for a new campaign. */
export function prologueFor(faction: DynastyFaction): ChronicleEntry {
    const dynasty = DYNASTIES[faction];
    return {
        title: `Prologue: ${dynasty.name}`,
        paragraphs: [WORLD_PREMISE, dynasty.prologue, dynasty.cause],
    };
}

export const HOLLOW_THRONE_PROVINCE = 'p_blighted_citadel';
export const FINAL_DILEMMA_ID = 'dilemma_hollow_throne';

export function isFinalChoiceId(id: unknown): id is FinalChoice['id'] {
    return FINAL_CHOICES.some(c => c.id === id);
}

/** The last decision of the campaign, as a dilemma the UI already knows how to show. */
export function finalThroneDilemma() {
    return {
        id: FINAL_DILEMMA_ID,
        title: 'The Hollow Throne',
        icon: 'crown',
        narrative:
            'The citadel had fallen. Beneath it the Hollow Throne still drank the Aether of the whole Vael, ' +
            'and it would answer to whoever sat upon it. Ysolde Marrow waited with her pen.',
        choices: FINAL_CHOICES.map(c => ({
            label: c.label,
            effectText: c.id === 'shatter_throne'
                ? 'The Aether returns to every land. +250 War Glory.'
                : 'Its power is yours alone. +600 Gold, but the Dimming goes on.',
            actionId: c.id,
        })),
    };
}

/** Acts whose provinces are all held by the player and whose closing has not been told yet. */
export function newlyClosedActs(alreadyClosed: ReadonlySet<number>, isOwnedByPlayer: (provinceId: string) => boolean): StoryAct[] {
    return ACTS.filter(act => !alreadyClosed.has(act.number) && act.provinceIds.every(isOwnedByPlayer));
}

export interface TurnChronicleInput {
    /** The turn that just ended. */
    turn: number;
    provincesHeld: number;
    provincesTotal: number;
    gold: number;
    wood: number;
    stone: number;
    glory: number;
    /** Omen in force for the coming turn, if any. */
    omen: OmenTemplate | null;
    /** Whether that omen appeared this turn (as opposed to lingering). */
    omenIsNew: boolean;
    actsClosed: readonly StoryAct[];
    actOpened: StoryAct | null;
    attackedProvinceName: string | null;
}

/** The page Ysolde writes at the end of a strategic turn, in the past tense. */
export function turnChronicle(input: TurnChronicleInput): ChronicleEntry {
    const paragraphs: string[] = [];

    paragraphs.push(
        `In the ${ordinal(input.turn)} season of the war the crown held ${input.provincesHeld} of the ${input.provincesTotal} provinces of the Vael. ` +
        `The tribute came in: ${input.gold} Gold, ${input.wood} Wood, ${input.stone} Stone and ${input.glory} War Glory.`,
    );

    for (const act of input.actsClosed) paragraphs.push(act.closingHook);

    if (input.actOpened) {
        paragraphs.push(`So began Act ${input.actOpened.number}, ${input.actOpened.title}. ${input.actOpened.opening}`);
    }

    if (input.omen) {
        paragraphs.push(input.omenIsNew
            ? `An omen was seen: ${input.omen.title}. ${input.omen.description}`
            : `${input.omen.title} lingered over the Vael.`);
    }

    if (input.attackedProvinceName) {
        paragraphs.push(`Scouts rode in at dusk. The enemy was marching on ${input.attackedProvinceName}.`);
    }

    const title = input.actOpened ? `Act ${input.actOpened.number}: ${input.actOpened.title}` : `The Chronicle, Season ${input.turn}`;
    return { title, paragraphs };
}

/** The closing page once the final decision has been made. */
export function epilogueFor(choiceId: FinalChoice['id']): ChronicleEntry {
    const choice = FINAL_CHOICES.find(c => c.id === choiceId) ?? FINAL_CHOICES[0];
    return {
        title: `Epilogue: ${choice.label}`,
        paragraphs: [choice.outcome, 'Here ends the chronicle of the Dimming, as set down by Ysolde Marrow, Last Keeper of the Concord.'],
    };
}

function ordinal(n: number): string {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    switch (n % 10) {
        case 1: return `${n}st`;
        case 2: return `${n}nd`;
        case 3: return `${n}rd`;
        default: return `${n}th`;
    }
}
