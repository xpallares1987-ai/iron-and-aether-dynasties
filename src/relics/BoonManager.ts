import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { refreshIcons } from '../ui/IconHelper';
import { h, lucideIcon } from '../ui/dom';
import { Masks, ComponentMask, Faction, Combat, ActiveEntities, UnitType } from '../ecs/Components';
import { recordBoonDiscovery } from '../codex/CodexProgressStore';

export type BoonRarity = 'common' | 'rare' | 'legendary';
export type BoonSynergyTier = 'None' | 'Resonant' | 'Ascendant' | 'Mythic';

export interface BoonDefinition {
    id: string;
    name: string;
    description: string;
    rarity: BoonRarity;
    icon: string;
    applyImmediate?: (game: Game, stack: number) => void;
}

export interface ActiveBoonEntry {
    id: string;
    name: string;
    rarity: BoonRarity;
    icon: string;
    stacks: number;
    description: string;
}

export interface BoonSummary {
    totalStacks: number;
    uniqueCount: number;
    synergyTier: BoonSynergyTier;
    favorRegenPerSec: number;
    rerollsRemaining: number;
    isDraftOpen: boolean;
    activeList: ActiveBoonEntry[];
}

export const ALL_BOONS: BoonDefinition[] = [
    {
        id: 'chain_lightning',
        name: 'Chain Lightning',
        description: 'Attacks have a 25% (+15%/stack) chance to discharge electric arcs bouncing between up to 3 nearby enemies for 35 damage.',
        rarity: 'rare',
        icon: 'zap'
    },
    {
        id: 'holy_radiance',
        name: 'Holy Radiance',
        description: 'Melee attacks heal for 20% (+10%/stack) of damage dealt. Paladin aura also scorches nearby Undead with periodic holy pulses.',
        rarity: 'rare',
        icon: 'heart'
    },
    {
        id: 'corpse_combustion',
        name: 'Corpse Combustion',
        description: 'Slain undead detonate into fiery shrapnel, dealing 45 (+25/stack) damage to nearby enemies in an 80px radius.',
        rarity: 'rare',
        icon: 'flame'
    },
    {
        id: 'midas_extraction',
        name: 'Midas Extraction',
        description: 'Slain foes drop +8 (+6/stack) gold directly into the treasury. Workers gather gold & resources 25% faster.',
        rarity: 'common',
        icon: 'coins'
    },
    {
        id: 'siege_fortification',
        name: 'Siege Fortification',
        description: 'Watchtowers fire explosive rounds (+30 splash damage in 60px). Walls auto-repair 8 HP/sec out of combat.',
        rarity: 'common',
        icon: 'shield'
    },
    {
        id: 'heroic_mastery',
        name: 'Heroic Mastery',
        description: 'Reduces King & Paladin ability cooldowns by 35% (+15%/stack) and doubles their aura radius and buff potency.',
        rarity: 'legendary',
        icon: 'crown'
    },
    {
        id: 'swift_march',
        name: 'Swift March',
        description: 'All allied soldiers and heroes gain +25 (+15/stack) movement speed.',
        rarity: 'common',
        icon: 'footprints'
    },
    {
        id: 'blood_frenzy',
        name: 'Blood Frenzy',
        description: 'All allied units attack 20% (+15%/stack) faster.',
        rarity: 'rare',
        icon: 'swords'
    },
    {
        id: 'ironclad_bastion',
        name: 'Ironclad Bastion',
        description: 'All allied units and structures gain +4 (+3/stack) armor and +60 (+40/stack) max health.',
        rarity: 'common',
        icon: 'shield-alert',
        applyImmediate: (_game: Game, _stack: number) => {
            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 0) {
                    Combat.maxHp[i] += 60;
                    Combat.hp[i] += 60;
                }
            }
        }
    },
    {
        id: 'avatar_of_wrath',
        name: 'Avatar of Wrath',
        description: 'When an allied hero drops below 35% HP, they become immune to damage and deal +100% damage for 6 seconds (60s cooldown).',
        rarity: 'legendary',
        icon: 'sparkles'
    }
];

export class BoonManager {
    private game: Game;
    public activeBoons: Map<string, number> = new Map();
    public rerollsRemaining: number = 1;
    public currentDraftChoices: BoonDefinition[] = [];
    public isDraftOpen: boolean = false;
    private avatarWrathCooldown: number = 0;

    constructor(game: Game) {
        this.game = game;
    }

    public reset(): void {
        this.activeBoons.clear();
        this.rerollsRemaining = 1;
        this.currentDraftChoices = [];
        this.isDraftOpen = false;
        this.avatarWrathCooldown = 0;
        this.refreshActiveBoonsTray();
        if (typeof document !== 'undefined') {
            const modal = document.getElementById('boon-draft-modal');
            if (modal) modal.classList.add('hidden');
        }
    }

    public getStack(boonId: string): number {
        return this.activeBoons.get(boonId) || 0;
    }

    public hasBoon(boonId: string): boolean {
        return (this.activeBoons.get(boonId) || 0) > 0;
    }

    public getBoonSummary(): BoonSummary {
        let totalStacks = 0;
        const activeList: ActiveBoonEntry[] = [];
        this.activeBoons.forEach((stacks, boonId) => {
            if (stacks <= 0) return;
            totalStacks += stacks;
            const def = ALL_BOONS.find((b) => b.id === boonId);
            if (def) {
                activeList.push({
                    id: def.id,
                    name: def.name,
                    rarity: def.rarity,
                    icon: def.icon,
                    stacks,
                    description: def.description,
                });
            }
        });

        const synergyTier: BoonSynergyTier =
            totalStacks >= 5
                ? 'Mythic'
                : totalStacks >= 3
                    ? 'Ascendant'
                    : totalStacks >= 1
                        ? 'Resonant'
                        : 'None';

        const favorRegenPerSec = Math.min(4.0, totalStacks * 0.5);

        return {
            totalStacks,
            uniqueCount: activeList.length,
            synergyTier,
            favorRegenPerSec,
            rerollsRemaining: this.rerollsRemaining,
            isDraftOpen: this.isDraftOpen,
            activeList,
        };
    }

    /** Rolls a weighted random rarity: Common 60%, Rare 30%, Legendary 10% */
    private rollRarity(): BoonRarity {
        const roll = simulationRandom();
        if (roll < 0.60) return 'common';
        if (roll < 0.90) return 'rare';
        return 'legendary';
    }

    public generateDraft(): BoonDefinition[] {
        const selected: BoonDefinition[] = [];
        const available = [...ALL_BOONS];

        for (let i = 0; i < 3; i++) {
            const targetRarity = this.rollRarity();
            let matching = available.filter(b => b.rarity === targetRarity && !selected.some(s => s.id === b.id));
            if (matching.length === 0) {
                matching = available.filter(b => !selected.some(s => s.id === b.id));
            }
            if (matching.length === 0) break;

            const picked = matching[Math.floor(simulationRandom() * matching.length)];
            selected.push(picked);
        }

        this.currentDraftChoices = selected;
        return selected;
    }

    public openDraft(): void {
        if (this.game.isGameOver) return;
        this.isDraftOpen = true;
        this.generateDraft();
        this.renderDraftModal();
        if (typeof document !== 'undefined') {
            const modal = document.getElementById('boon-draft-modal');
            if (modal) {
                modal.classList.remove('hidden');
            }
        }
        if (!this.game.isPaused) {
            this.game.isPaused = true;
        }
    }

    public closeDraft(): void {
        this.isDraftOpen = false;
        if (typeof document !== 'undefined') {
            const modal = document.getElementById('boon-draft-modal');
            if (modal) {
                modal.classList.add('hidden');
            }
        }
        if (this.game.isPaused) {
            this.game.isPaused = false;
        }
    }

    public pickBoon(boonId: string): void {
        const boon = ALL_BOONS.find(b => b.id === boonId);
        if (!boon) return;

        const currentStack = (this.activeBoons.get(boonId) || 0) + 1;
        this.activeBoons.set(boonId, currentStack);
        recordBoonDiscovery(boonId);

        if (boon.applyImmediate) {
            boon.applyImmediate(this.game, currentStack);
        }

        this.game.audio?.playUIClick?.();
        this.refreshActiveBoonsTray();
        this.closeDraft();

        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        const camX = -(this.game.camera?.x ?? 0) + vw / 2;
        const camY = -(this.game.camera?.y ?? 0) + vh / 2;
        this.game.audio?.playSpatial?.('alert', camX, camY, camX, camY);

        const basePos = this.game.mapManager?.playerBase ?? { x: 240, y: 240 };
        (this.game as any).alerts?.push?.({
            category: 'upgrade',
            priority: 'normal',
            title: `Relic Boon: ${boon.name} (Rank ${currentStack})`,
            detail: boon.description,
            x: basePos.x,
            y: basePos.y,
            gameTimeSec: this.game.gameTime || 0,
        });
    }

    public rerollDraft(): void {
        if (this.rerollsRemaining <= 0) return;
        this.rerollsRemaining--;
        this.game.audio?.playUIClick?.();
        this.generateDraft();
        this.renderDraftModal();
    }

    public skipDraft(): void {
        this.game.resources += 100;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        const camX = -(this.game.camera?.x ?? 0) + vw / 2;
        const camY = -(this.game.camera?.y ?? 0) + vh / 2;
        this.game.audio?.playSpatial?.('deposit', camX, camY, camX, camY);
        this.closeDraft();
    }

    private renderDraftModal(): void {
        if (typeof document === 'undefined') return;
        const grid = document.getElementById('boon-cards-grid');
        const rerollBtn = document.getElementById('boon-reroll-btn') as HTMLButtonElement | null;
        const rerollLabel = document.getElementById('boon-reroll-label');

        if (rerollBtn && rerollLabel) {
            rerollLabel.textContent = `Reroll (${this.rerollsRemaining} left)`;
            rerollBtn.disabled = this.rerollsRemaining <= 0;
            rerollBtn.style.opacity = this.rerollsRemaining <= 0 ? '0.5' : '1';
            rerollBtn.style.cursor = this.rerollsRemaining <= 0 ? 'not-allowed' : 'pointer';
        }

        if (!grid) return;

        const rarityStyles = {
            common: {
                border: '#3b82f6',
                bg: 'linear-gradient(180deg, rgba(30,58,138,0.4) 0%, rgba(15,23,42,0.95) 100%)',
                badgeBg: 'rgba(59,130,246,0.2)',
                badgeText: '#93c5fd',
                titleColor: '#60a5fa',
                label: 'COMMON RELIC'
            },
            rare: {
                border: '#a855f7',
                bg: 'linear-gradient(180deg, rgba(88,28,135,0.4) 0%, rgba(15,23,42,0.95) 100%)',
                badgeBg: 'rgba(168,85,247,0.2)',
                badgeText: '#d8b4fe',
                titleColor: '#c084fc',
                label: 'RARE RELIC'
            },
            legendary: {
                border: '#eab308',
                bg: 'linear-gradient(180deg, rgba(113,63,18,0.45) 0%, rgba(15,23,42,0.95) 100%)',
                badgeBg: 'rgba(234,179,8,0.25)',
                badgeText: '#fde047',
                titleColor: '#facc15',
                label: 'LEGENDARY RELIC'
            }
        };

        const cards = this.currentDraftChoices.map((boon) => {
            const style = rarityStyles[boon.rarity];
            const currentStacks = this.activeBoons.get(boon.id) || 0;

            const card = h(
                'div',
                {
                    className: 'boon-card',
                    style: `background: ${style.bg}; border: 2px solid ${style.border}; border-radius: 12px; padding: 20px; display: flex; flex-direction: column; justify-content: space-between; align-items: center; cursor: pointer; transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s; box-shadow: 0 4px 15px rgba(0,0,0,0.5); position: relative;`,
                    onClick: () => {
                        this.pickBoon(boon.id);
                    },
                },
                h(
                    'div',
                    { style: 'width: 100%; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;' },
                    h(
                        'span',
                        {
                            style: `font-size: 0.72rem; font-weight: bold; background: ${style.badgeBg}; color: ${style.badgeText}; padding: 3px 10px; border-radius: 4px; text-transform: uppercase;`,
                        },
                        style.label,
                    ),
                    currentStacks > 0 &&
                        h(
                            'span',
                            {
                                style: `background: #0f172a; color: #f8fafc; font-size: 0.75rem; padding: 2px 8px; border-radius: 4px; border: 1px solid ${style.border};`,
                            },
                            `Rank ${currentStacks + 1}`,
                        ),
                ),
                h(
                    'div',
                    {
                        style: `width: 64px; height: 64px; border-radius: 50%; background: rgba(0,0,0,0.4); border: 2px solid ${style.border}; display: flex; align-items: center; justify-content: center; margin-bottom: 14px; box-shadow: 0 0 15px ${style.border}44;`,
                    },
                    lucideIcon(boon.icon, `width: 32px; height: 32px; color: ${style.titleColor};`),
                ),
                h(
                    'h3',
                    { style: `margin: 0 0 8px 0; font-size: 1.25rem; color: ${style.titleColor}; text-shadow: 0 0 10px ${style.border}55;` },
                    boon.name,
                ),
                h(
                    'p',
                    { style: 'margin: 0 0 16px 0; color: #cbd5e1; font-size: 0.88rem; line-height: 1.4; flex-grow: 1;' },
                    boon.description,
                ),
                h(
                    'button',
                    {
                        className: 'primary-btn',
                        style: `width: 100%; padding: 10px 0; font-weight: bold; font-size: 0.95rem; border-radius: 6px; background: ${style.border}; color: #000; border: none; cursor: pointer;`,
                    },
                    'Claim Boon',
                ),
            );

            card.addEventListener('mouseenter', () => {
                card.style.transform = 'translateY(-6px) scale(1.02)';
                card.style.boxShadow = `0 10px 25px ${style.border}66`;
            });
            card.addEventListener('mouseleave', () => {
                card.style.transform = 'translateY(0) scale(1)';
                card.style.boxShadow = '0 4px 15px rgba(0,0,0,0.5)';
            });

            return card;
        });

        grid.replaceChildren(...cards);
        refreshIcons(grid);
    }

    public refreshActiveBoonsTray(): void {
        if (typeof document === 'undefined') return;
        const tray = document.getElementById('active-boons-tray');
        if (!tray) return;

        if (this.activeBoons.size === 0) {
            tray.replaceChildren();
            return;
        }

        const rarityColors = {
            common: '#3b82f6',
            rare: '#a855f7',
            legendary: '#eab308'
        };

        const badges: HTMLElement[] = [];
        this.activeBoons.forEach((stacks, boonId) => {
            const boon = ALL_BOONS.find(b => b.id === boonId);
            if (!boon) return;

            const color = rarityColors[boon.rarity];
            badges.push(
                h(
                    'div',
                    {
                        style: `position: relative; width: 30px; height: 30px; border-radius: 6px; background: #0f172a; border: 1.5px solid ${color}; display: flex; align-items: center; justify-content: center; cursor: help; box-shadow: 0 0 8px ${color}44;`,
                        title: `${boon.name} (x${stacks})\n${boon.description}`,
                    },
                    lucideIcon(boon.icon, `width: 16px; height: 16px; color: ${color};`),
                    stacks > 1 &&
                        h(
                            'span',
                            {
                                style: `position: absolute; bottom: -4px; right: -4px; background: ${color}; color: #000; font-size: 0.65rem; font-weight: bold; width: 14px; height: 14px; border-radius: 50%; display: flex; align-items: center; justify-content: center;`,
                            },
                            stacks,
                        ),
                ),
            );
        });

        tray.replaceChildren(...badges);
        refreshIcons(tray);
    }

    public update(dt: number): void {
        if (this.avatarWrathCooldown > 0) {
            this.avatarWrathCooldown -= dt;
        }

        // Relic Synergy: each claimed boon stack channels +0.5 Favor/s (up to +4.0/s)
        let totalStacks = 0;
        this.activeBoons.forEach((stacks) => {
            totalStacks += stacks;
        });
        if (totalStacks > 0) {
            const favorGain = Math.min(4.0, totalStacks * 0.5) * dt;
            this.game.addFavor?.(favorGain);
        }

        // Periodic Wall & Gate Auto-Repair (Siege Fortification Boon)
        const siegeStack = this.getStack('siege_fortification');
        if (siegeStack > 0) {
            const healAmount = 8 * siegeStack * dt;
            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 0) {
                    const u = UnitType[i];
                    if ((u === 11 || u === 32 || u === 7) && Combat.hp[i] < Combat.maxHp[i] && Combat.hp[i] > 0) {
                        Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + healAmount);
                    }
                }
            }
        }
    }
}
