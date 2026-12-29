import type { Game } from '../../Game';
import type { UpgradeTechName } from '../../config/CommandAllowlists';
import { researchCost, techFor, type TechState } from '../../combat/TechState';
import { FACTION_IDENTITIES, getWarbandMomentum, type FactionName } from '../../combat/FactionAsymmetry';
import { DynasticAgeState } from '../../ecs/Components';
import { LANDMARK_DATABASE } from '../../dynastic/DynasticManager';
import { h } from '../dom';

export interface TechTreeNodeDef {
    id: UpgradeTechName;
    name: string;
    branch: 'military' | 'economy' | 'faction';
    tierRequired: 1 | 2 | 3;
    statDelta: string;
    description: string;
    prerequisiteLabel?: string;
    factionOnly?: FactionName;
    repeatable?: boolean;
}

export const TECH_TREE_NODES: readonly TechTreeNodeDef[] = [
    // Military & Arms Branch
    {
        id: 'Melee',
        name: 'Forged Steel Blades',
        branch: 'military',
        tierRequired: 1,
        statDelta: '+2 Melee Dmg / Rank',
        description: 'Upgrades infantry, cavalry, and melee assault weapons across all barracks.',
        repeatable: true,
    },
    {
        id: 'Ranged',
        name: 'Fletching & Bodkin Points',
        branch: 'military',
        tierRequired: 1,
        statDelta: '+2 Ranged Dmg / Rank',
        description: 'Improves arrow and bolt penetration for archers, crossbowmen, and towers.',
        repeatable: true,
    },
    {
        id: 'Armor',
        name: 'Riveted Plate Barding',
        branch: 'military',
        tierRequired: 1,
        statDelta: '+10 Max HP & Armor / Rank',
        description: 'Reinforces frontline unit armor plating and survivability in prolonged brawls.',
        repeatable: true,
    },
    {
        id: 'BurningArrows',
        name: 'Incendiary Arrows',
        branch: 'military',
        tierRequired: 2,
        statDelta: '+Fire DoT vs Units & Ships',
        description: 'Ranged volleys ignite targets with burning damage over time.',
        prerequisiteLabel: 'Requires Age II',
    },
    {
        id: 'Gunpowder',
        name: 'Blackpowder Chemistry',
        branch: 'military',
        tierRequired: 3,
        statDelta: '+25% Siege & Cannon Dmg',
        description: 'Unlocks high-explosive ordnance for catapults, bombard towers, and warships.',
        prerequisiteLabel: 'Requires Age III',
    },

    // Economy & Fortification Branch
    {
        id: 'ImprovedHarvesting',
        name: 'Deep Shaft & Sawmills',
        branch: 'economy',
        tierRequired: 1,
        statDelta: '+10 Carry & +1 Yield',
        description: 'Workers extract more gold, lumber, and stone per trip with larger satchels.',
    },
    {
        id: 'GuardTower',
        name: 'Watchtower Battlements',
        branch: 'economy',
        tierRequired: 1,
        statDelta: 'Unlocks Guard Tower Upgrade',
        description: 'Enables upgrading basic towers into long-range fortified Guard Towers.',
    },
    {
        id: 'ArrowSlits',
        name: 'Fortified Arrow Slits',
        branch: 'economy',
        tierRequired: 2,
        statDelta: '+30 Range & +30% Tower Speed',
        description: 'Expands firing arcs and reload tempo on all defensive towers and Keeps.',
        prerequisiteLabel: 'Requires Age II',
    },
    {
        id: 'ReinforcedMasonry',
        name: 'Reinforced Masonry',
        branch: 'economy',
        tierRequired: 2,
        statDelta: '+400 Max HP to Structures',
        description: 'Thickens stone walls, keeps, and production halls against siege bombardment.',
        prerequisiteLabel: 'Requires Age II',
    },
    {
        id: 'SpikedBarricades',
        name: 'Spiked Barricades',
        branch: 'economy',
        tierRequired: 2,
        statDelta: 'Reflects Melee Siege Dmg',
        description: 'Melee attackers striking your fortifications suffer retaliatory piercing damage.',
        prerequisiteLabel: 'Requires Age II',
    },

    // Faction Doctrines & Naval Branch
    {
        id: 'HumanDefend',
        name: 'Phalanx Defend',
        branch: 'faction',
        tierRequired: 1,
        statDelta: '-35% Piercing Taken',
        description: 'Trains Footmen to deflect incoming arrows and crossbow fire.',
        factionOnly: 'Humans',
    },
    {
        id: 'HumanLongbows',
        name: 'Yew Longbows',
        branch: 'faction',
        tierRequired: 2,
        statDelta: '180px Archer Range',
        description: 'Extends Human Archer range to dominate high-ground ridges.',
        prerequisiteLabel: 'Requires Age II',
        factionOnly: 'Humans',
    },
    {
        id: 'OrcCleave',
        name: 'Savage Cleave',
        branch: 'faction',
        tierRequired: 1,
        statDelta: 'AoE Melee Splash',
        description: 'Orc frontline swings cleave adjacent enemy infantry in tight chokepoints.',
        factionOnly: 'Orcs',
    },
    {
        id: 'OrcEnsnare',
        name: 'Iron Net Ensnare',
        branch: 'faction',
        tierRequired: 2,
        statDelta: 'Roots Air & Fast Targets',
        description: 'Raiders cast weighted nets that ground flying beasts and halt cavalry.',
        prerequisiteLabel: 'Requires Age II',
        factionOnly: 'Orcs',
    },
    {
        id: 'NavalArmor',
        name: 'Copper-Clad Hulls',
        branch: 'faction',
        tierRequired: 2,
        statDelta: '+200 Max HP to Warships',
        description: 'Armors Frigates, Transports, and Battleships for naval dominance.',
        prerequisiteLabel: 'Requires Age II',
    },
    {
        id: 'HeavyBroadsides',
        name: 'Heavy Broadsides',
        branch: 'faction',
        tierRequired: 3,
        statDelta: '+40 Ship Cannon Range',
        description: 'Extends warship cannon reach for decisive coastal bombardment.',
        prerequisiteLabel: 'Requires Age III',
    },
];

export function isTechResearched(state: Readonly<TechState>, id: UpgradeTechName): boolean {
    if (id === 'Melee' || id === 'Ranged' || id === 'Armor') return false;
    return Boolean(state[id]);
}

export function getTechRankLabel(state: Readonly<TechState>, id: UpgradeTechName): string | null {
    if (id === 'Melee') return `Rank ${state.Melee}`;
    if (id === 'Ranged') return `Rank ${state.Ranged}`;
    if (id === 'Armor') return `Rank ${Math.floor(state.Armor / 10)}`;
    return null;
}

export function getVisibleTechNodesForFaction(faction: FactionName): TechTreeNodeDef[] {
    return TECH_TREE_NODES.filter(n => !n.factionOnly || n.factionOnly === faction);
}

/**
 * Interactive quick-peek Tech Tree modal (zero innerHTML).
 * Displays asymmetric faction identity, Dynastic Age / Tier progression,
 * and clickable research nodes with prerequisites and stat deltas.
 */
export class TechTreeModal {
    private readonly game: Game;
    private readonly onOpenAgeModal?: () => void;
    private overlayEl: HTMLDivElement | null = null;
    private contentEl: HTMLDivElement | null = null;
    private openState = false;

    constructor(game: Game, onOpenAgeModal?: () => void) {
        this.game = game;
        this.onOpenAgeModal = onOpenAgeModal;
        this.ensureDom();
    }

    private ensureDom(): void {
        if (typeof document === 'undefined') return;
        let existing = document.getElementById('tech-tree-modal') as HTMLDivElement | null;
        if (!existing) {
            existing = h('div', {
                id: 'tech-tree-modal',
                className: 'hidden',
                style: [
                    'position:fixed', 'inset:0', 'z-index:1150', 'background:rgba(5,9,17,0.82)',
                    'backdrop-filter:blur(6px)', 'display:none', 'align-items:center',
                    'justify-content:center', 'padding:20px',
                ].join(';'),
            });
            const panel = h('div', {
                className: 'retro-border',
                style: [
                    'width:min(960px, 95vw)', 'max-height:88vh', 'overflow-y:auto',
                    'background:#0f172a', 'border:1px solid #334155', 'border-radius:10px',
                    'padding:20px 24px', 'color:#f1f5f9', 'box-shadow:0 24px 60px rgba(0,0,0,0.65)',
                ].join(';'),
            });
            existing.appendChild(panel);
            existing.addEventListener('click', (e) => {
                if (e.target === existing) this.close();
            });
            document.body.appendChild(existing);
            this.contentEl = panel;
        } else {
            this.contentEl = existing.firstElementChild as HTMLDivElement | null;
        }
        this.overlayEl = existing;
    }

    public open(): void {
        this.ensureDom();
        if (!this.overlayEl) return;
        this.openState = true;
        this.overlayEl.classList.remove('hidden');
        this.overlayEl.style.display = 'flex';
        this.render();
    }

    public close(): void {
        if (!this.overlayEl) return;
        this.openState = false;
        this.overlayEl.classList.add('hidden');
        this.overlayEl.style.display = 'none';
    }

    public toggle(): void {
        if (this.openState) this.close();
        else this.open();
    }

    public isOpen(): boolean {
        return this.openState;
    }

    public isVisible(): boolean {
        return this.openState;
    }

    public render(): void {
        if (!this.contentEl) return;
        const me = this.game.localPlayerIndex;
        const faction = this.game.localFaction as FactionName;
        const identity = FACTION_IDENTITIES[faction] ?? FACTION_IDENTITIES.Humans;
        const techState = techFor(this.game.tech, me);
        const currentAge = Math.max(1, DynasticAgeState.currentAge[me] || 1);
        const gold = Math.floor(this.game.goldOf(me));
        const wood = Math.floor(this.game.woodOf(me));
        const upkeep = this.game.getUpkeepStatus(me);

        // Header bar
        const closeBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: 'padding:6px 12px;font-size:0.85rem;white-space:nowrap;',
            attrs: { 'aria-label': 'Close Tech Tree' },
        }, 'Close [Esc]');
        closeBtn.addEventListener('click', () => this.close());

        const ageBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: 'padding:6px 12px;font-size:0.85rem;background:#0369a1;border-color:#38bdf8;color:#fff;white-space:nowrap;',
        }, currentAge >= 4 ? 'Age IV Reached' : `Advance to Age ${currentAge + 1}`);
        ageBtn.disabled = currentAge >= 4;
        ageBtn.addEventListener('click', () => {
            this.close();
            this.onOpenAgeModal?.();
        });

        const header = h('div', {
            style: 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid #1e293b;margin-bottom:16px;flex-wrap:wrap;',
        },
            h('div', null,
                h('h2', { style: 'margin:0;font-size:1.3rem;letter-spacing:0.03em;color:#f8fafc;' }, `${identity.title} — Tech Tree`),
                h('div', { style: 'margin-top:4px;font-size:0.84rem;color:#94a3b8;font-variant-numeric:tabular-nums;' },
                    `Gold: ${gold}  •  Wood: ${wood}  •  Age ${currentAge}/4  •  ${upkeep.label}`
                ),
            ),
            h('div', { style: 'display:flex;align-items:center;gap:8px;' }, ageBtn, closeBtn),
        );

        // Asymmetric Dynasty Trait Card
        const extraStatus = faction === 'Orcs'
            ? ` (Current Momentum: ${Math.round(getWarbandMomentum(me) * 100)}%)`
            : '';
        const traitCard = h('div', {
            style: `background:#111c33;border:1px solid #1e3a5f;border-radius:8px;padding:12px 14px;margin-bottom:16px;`,
        },
            h('div', { style: 'display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;' },
                h('strong', { style: `color:${identity.accentHex};font-size:0.95rem;` }, `${identity.mechanicName}${extraStatus}`),
                h('span', { style: 'font-size:0.78rem;color:#cbd5e1;' }, this.game.playerDoctrine ? `Doctrine: ${this.game.playerDoctrine}` : 'No Doctrine Selected'),
            ),
            h('p', { style: 'margin:6px 0 8px;font-size:0.84rem;color:#cbd5e1;line-height:1.45;' }, identity.summary),
            h('div', { style: 'display:flex;gap:16px;flex-wrap:wrap;font-size:0.78rem;color:#94a3b8;' },
                ...identity.highlights.map(item => h('span', null, `• ${item}`))
            ),
        );

        // Dynastic Age Milestones Strip (Tier I -> II -> III -> IV)
        const landmarkIds = [
            0,
            DynasticAgeState.landmarkChoice1[me] || 0,
            DynasticAgeState.landmarkChoice2[me] || 0,
            DynasticAgeState.landmarkChoice3[me] || 0,
        ];
        const ageNames = ['Age I: Discovery', 'Age II: Feudal', 'Age III: Castle', 'Age IV: Imperial'];
        const ageRow = h('div', {
            style: 'display:grid;grid-template-columns:repeat(auto-fit, minmax(190px, 1fr));gap:10px;margin-bottom:18px;',
        },
            ...ageNames.map((ageTitle, idx) => {
                const ageNum = idx + 1;
                const unlocked = currentAge >= ageNum;
                const lmId = landmarkIds[idx];
                const lmDef = lmId ? LANDMARK_DATABASE[lmId] : null;
                const subtitle = ageNum === 1
                    ? 'Base Town Hall, Workers, Core Infantry & Archers'
                    : (lmDef ? `${lmDef.name}: ${lmDef.perkSummary}` : (unlocked ? 'Tier Unlocked' : 'Locked — Advance at Town Hall'));
                return h('div', {
                    style: [
                        'padding:10px 12px', 'border-radius:6px',
                        unlocked ? 'background:#162238;border:1px solid #38bdf8;' : 'background:#0b1220;border:1px solid #1e293b;opacity:0.72;',
                    ].join(';'),
                },
                    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;font-weight:700;color:#f8fafc;' },
                        h('span', null, ageTitle),
                        h('span', { style: `font-size:0.72rem;color:${unlocked ? '#4ade80' : '#64748b'};` }, unlocked ? 'ACTIVE' : 'LOCKED'),
                    ),
                    h('div', { style: 'margin-top:4px;font-size:0.76rem;color:#94a3b8;line-height:1.35;' }, subtitle),
                );
            })
        );

        // Branch Columns
        const visibleNodes = getVisibleTechNodesForFaction(faction);
        const branches: { key: 'military' | 'economy' | 'faction'; title: string }[] = [
            { key: 'military', title: 'Arms & Ordnance' },
            { key: 'economy', title: 'Economy & Fortifications' },
            { key: 'faction', title: `${faction} & Naval Mastery` },
        ];

        const grid = h('div', {
            style: 'display:grid;grid-template-columns:repeat(auto-fit, minmax(270px, 1fr));gap:14px;',
        },
            ...branches.map(br => {
                const nodes = visibleNodes.filter(n => n.branch === br.key);
                return h('div', {
                    style: 'background:#0b1324;border:1px solid #1e293b;border-radius:8px;padding:12px;',
                },
                    h('h3', { style: 'margin:0 0 10px;font-size:0.9rem;color:#e2e8f0;letter-spacing:0.03em;text-transform:uppercase;' }, br.title),
                    h('div', { style: 'display:flex;flex-direction:column;gap:10px;' },
                        ...nodes.map(node => this.buildNodeCard(node, techState, currentAge, gold, wood))
                    ),
                );
            })
        );

        this.contentEl.replaceChildren(header, traitCard, ageRow, grid);
    }

    private buildNodeCard(
        node: TechTreeNodeDef,
        techState: Readonly<TechState>,
        currentAge: number,
        gold: number,
        wood: number
    ): HTMLElement {
        const researched = isTechResearched(techState, node.id);
        const rankLabel = getTechRankLabel(techState, node.id);
        const cost = researchCost(techState, node.id);
        const ageLocked = currentAge < node.tierRequired;
        const canAfford = gold >= cost.gold && wood >= cost.wood;
        const canResearch = !researched && !ageLocked && canAfford;

        const actionBtn = h('button', {
            type: 'button',
            className: 'secondary-btn',
            style: [
                'padding:4px 10px', 'font-size:0.76rem', 'white-space:nowrap',
                researched
                    ? 'background:#14532d;border-color:#22c55e;color:#bbf7d0;'
                    : (canResearch ? 'background:#1d4ed8;border-color:#60a5fa;color:#fff;' : 'background:#1e293b;border-color:#334155;color:#94a3b8;'),
            ].join(';'),
        }, researched ? 'Researched' : (ageLocked ? `Age ${node.tierRequired}` : 'Research'));
        actionBtn.disabled = !canResearch;
        if (canResearch) {
            actionBtn.addEventListener('click', () => {
                this.game.requestResearch(node.id);
                this.game.audio.playUIClick();
                setTimeout(() => { if (this.isOpen()) this.render(); }, 60);
            });
        }

        return h('div', {
            style: [
                'padding:10px', 'border-radius:6px',
                researched ? 'background:#0f241c;border:1px solid #166534;' : 'background:#111c33;border:1px solid #1e293b;',
            ].join(';'),
        },
            h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;' },
                h('strong', { style: 'font-size:0.84rem;color:#f8fafc;' }, rankLabel ? `${node.name} (${rankLabel})` : node.name),
                actionBtn,
            ),
            h('div', { style: 'margin-top:4px;font-size:0.77rem;color:#38bdf8;font-weight:600;' }, node.statDelta),
            h('div', { style: 'margin-top:3px;font-size:0.75rem;color:#94a3b8;line-height:1.35;' }, node.description),
            !researched
                ? h('div', { style: 'margin-top:6px;display:flex;justify-content:space-between;font-size:0.74rem;color:#cbd5e1;font-variant-numeric:tabular-nums;' },
                    h('span', null, `Cost: ${cost.gold}g / ${cost.wood}w`),
                    node.prerequisiteLabel ? h('span', { style: `color:${ageLocked ? '#f59e0b' : '#4ade80'};` }, node.prerequisiteLabel) : h('span', null, `Age ${node.tierRequired}`),
                )
                : null,
        );
    }
}
