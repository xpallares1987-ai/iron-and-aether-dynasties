/**
 * Campaign pacing (redesign step 2): a slower conquest map.
 *  - Less income per turn: province base income is scaled down and fresh conquests pacify before they pay.
 *  - More turns: the story acts (story/Lore.ts) gate the map, each opening no earlier than a set turn.
 *  - Decisions carry over: resolved dilemma choices are remembered and unlock follow-up events.
 */
import { ACTS, actForProvince } from './story/Lore';
import type { StoryAct } from './story/Lore';

export const CAMPAIGN_PACING = {
    /** Share of a province's base income paid each turn (building bonuses are paid in full). */
    incomeScale: 0.6,
    /** Share of base War Glory income paid each turn. */
    gloryScale: 0.75,
    /** Captured provinces pay this many times their (unscaled) income as loot; was 2. */
    captureLootScale: 1,
    /** Turns a freshly captured province pays no income while it is pacified. */
    pacifyTurns: 2,
    /** Earliest strategic turn at which each act's provinces can be contested. */
    actOpensAtTurn: { 1: 1, 2: 8, 3: 16 } as Readonly<Record<StoryAct['number'], number>>,
    /** Enemy counter-invasion chance per turn: base + perTurn * turn, capped. Was 0.20 + 0.04t, cap 0.60. */
    aiAttackChance: { base: 0.15, perTurn: 0.02, max: 0.5 },
    /** Enemy attack power growth per turn when it attacks; was 0.04. */
    aiPowerPerTurn: 0.02,
} as const;

/** A province's income this turn, before doctrine and omen multipliers. */
export function provinceTurnIncome(income: { gold: number; wood: number; stone: number; glory: number }) {
    return {
        gold: Math.round(income.gold * CAMPAIGN_PACING.incomeScale),
        wood: Math.round(income.wood * CAMPAIGN_PACING.incomeScale),
        stone: Math.round(income.stone * CAMPAIGN_PACING.incomeScale),
        glory: Math.round(income.glory * CAMPAIGN_PACING.gloryScale),
    };
}

export function aiAttackChance(turnNumber: number): number {
    const { base, perTurn, max } = CAMPAIGN_PACING.aiAttackChance;
    return Math.min(max, base + turnNumber * perTurn);
}

/**
 * The act the campaign should be in: it moves past an act once the player holds all of that act's
 * provinces and the next act's opening turn has come. Never moves backwards.
 */
export function nextActReached(
    actReached: number,
    turnNumber: number,
    isPlayerOwned: (provinceId: string) => boolean,
): number {
    let reached = actReached;
    for (const act of ACTS) {
        if (act.number !== reached + 1) continue;
        const previous = ACTS.find(a => a.number === reached);
        const previousDone = !previous || previous.provinceIds.every(isPlayerOwned);
        if (previousDone && turnNumber >= CAMPAIGN_PACING.actOpensAtTurn[act.number]) reached = act.number;
    }
    return reached;
}

/** Whether the story lets the player contest this province yet. Lands outside the acts are always open. */
export function isProvinceInOpenAct(provinceId: string, actReached: number): boolean {
    const act = actForProvince(provinceId);
    return !act || act.number <= actReached;
}

// --- Decisions that come back ---

export interface FollowUpChoice {
    label: string;
    costText: string;
    effectText: string;
    actionId: string;
}

export interface FollowUpEvent {
    id: string;
    /** Dilemma choice (actionId) that must have been taken earlier. */
    requires: string;
    title: string;
    icon: string;
    narrative: string;
    choices: FollowUpChoice[];
}

export const FOLLOW_UP_EVENTS: readonly FollowUpEvent[] = [
    {
        id: 'followup_tavan_debt',
        requires: 'merc_hire',
        title: 'Tavan Greaves Calls in His Debt',
        icon: 'shield',
        narrative: 'The mercenary captain you hired stands at your war table. His company has bled for your banner, and he names his price for the next campaign season.',
        choices: [
            { label: 'Honour the Contract', costText: '-150 Gold', effectText: 'Mercenary veterans rise to Gold rank, +40 War Glory.', actionId: 'tavan_pay' },
            { label: 'Refuse Him', costText: 'Free', effectText: 'Tavan and his mercenaries leave your army.', actionId: 'tavan_refuse' },
        ],
    },
    {
        id: 'followup_tavan_return',
        requires: 'merc_drive',
        title: 'The Exiled Blades Return',
        icon: 'swords',
        narrative: 'The mercenaries you drove off have found a new paymaster. Scouts report Tavan Greaves riding under the enemy banner, close to your capital.',
        choices: [
            { label: 'Parley and Pay', costText: '-100 Gold', effectText: 'Tavan changes sides once more and joins your roster.', actionId: 'tavan_parley' },
            { label: 'Ambush Them', costText: '-2 capital defenders', effectText: '+50 War Glory and +120 Hero XP.', actionId: 'tavan_ambush' },
        ],
    },
    {
        id: 'followup_heartland_embers',
        requires: 'tax_iron',
        title: 'Embers of the Heartland',
        icon: 'flame',
        narrative: 'The strike you crushed did not end. It went quiet. Granaries burn at night, and no one in the heartland saw who lit them.',
        choices: [
            { label: 'Garrison the Villages', costText: '-80 Gold', effectText: 'Order holds; the capital keeps paying.', actionId: 'embers_garrison' },
            { label: 'Let It Burn Out', costText: 'Free', effectText: 'The capital pays no income for 2 turns.', actionId: 'embers_ignore' },
        ],
    },
    {
        id: 'followup_heartland_grateful',
        requires: 'tax_relief',
        title: 'The Heartland Remembers',
        icon: 'users',
        narrative: 'The villages you spared the tithe have not forgotten. Their sons and daughters arrive at the capital gates with spears and bread.',
        choices: [
            { label: 'Welcome the Volunteers', costText: 'Free', effectText: '+4 Militia in the capital garrison.', actionId: 'grateful_volunteers' },
        ],
    },
    {
        id: 'followup_drained_relics',
        requires: 'crypt_plunder',
        title: 'The Drained Reliquary',
        icon: 'skull',
        narrative: 'The relics you plundered are hollow: something drew every spark of Aether out of them. Ysolde Marrow asks to study them before they are sold.',
        choices: [
            { label: 'Give Them to Ysolde', costText: 'Free', effectText: '+60 War Glory and +100 Hero XP.', actionId: 'relics_ysolde' },
            { label: 'Sell Them in the South', costText: '-30 War Glory', effectText: '+150 Gold.', actionId: 'relics_sell' },
        ],
    },
];

/** Follow-up events unlocked by earlier choices and not yet answered. */
export function eligibleFollowUps(decisions: ReadonlySet<string>): FollowUpEvent[] {
    return FOLLOW_UP_EVENTS.filter(e =>
        decisions.has(e.requires) && !e.choices.some(c => decisions.has(c.actionId)),
    );
}
