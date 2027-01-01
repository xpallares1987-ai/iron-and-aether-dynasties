import type { Game } from '../../Game';
import {
    Masks, UnitType, Combat,
    HeroProgression
} from '../../ecs/Components';
import { UNIT_PORTRAITS } from '../UIConstants';
import { refreshIcons } from '../IconHelper';
import { h, lucideIcon } from '../dom';
import { getHeroSkillStates } from '../../heroes/HeroSkillCatalog';

export class HeroSheetModal {
    private game: Game;
    private modal: HTMLElement | null;
    private contentBody: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private activeHeroSheetId: number = -1;
    private onStateChange?: () => void;

    constructor(game: Game, onStateChange?: () => void) {
        this.game = game;
        this.onStateChange = onStateChange;

        this.modal = document.getElementById('hero-character-modal');
        this.contentBody = document.getElementById('hero-character-content-body');
        this.closeBtn =
            document.getElementById('hero-character-modal-close-btn') ??
            document.getElementById('hero-character-modal-close');

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => {
                this.close();
            });
        }
    }

    public open(heroId?: number): void {
        if (!this.modal) return;
        if (heroId !== undefined) {
            this.activeHeroSheetId = heroId;
        }
        this.game.audio.playUIClick();
        this.modal.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.add('hidden');
    }

    public isOpen(): boolean {
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public getActiveHeroId(): number {
        if (
            this.activeHeroSheetId !== -1 &&
            Masks[this.activeHeroSheetId] !== 0 &&
            this.game.heroManager.isHero(this.activeHeroSheetId) &&
            Combat.hp[this.activeHeroSheetId] > 0
        ) {
            return this.activeHeroSheetId;
        }
        const playerHeroes = this.game.heroManager.getHeroesByFaction(this.game.localPlayerIndex);
        return playerHeroes.length > 0 ? playerHeroes[0] : -1;
    }

    public render(): void {
        if (!this.contentBody) return;

        const heroId = this.getActiveHeroId();
        if (heroId === -1) {
            this.contentBody.replaceChildren(
                h('div', { style: 'text-align: center; padding: 40px; color: #94a3b8;' },
                    lucideIcon('shield-alert', 'width: 48px; height: 48px; color: #f59e0b; margin-bottom: 12px;'),
                    h('h3', { style: 'color: #f8fafc; font-size: 1.3rem;' }, 'No Active Hero On Field'),
                    h('p', null, 'Train or summon a Hero from your Hero Altar (Level 1) or Tavern to unlock the RPG Skill Trees, Socket Forge, and Mythic Ascension.'),
                ),
            );
            refreshIcons(this.contentBody);
            return;
        }

        const uType = UnitType[heroId];
        const heroName = this.game.heroManager.getHeroName(uType);
        const lvl = HeroProgression.level[heroId];
        const sp = HeroProgression.skillPoints[heroId];
        const isAscended = HeroProgression.isMythicAscended[heroId] === 1;
        const title = this.game.heroManager.getAscendancyTitle(heroId);

        const b1 = HeroProgression.branch1Points[heroId];
        const b2 = HeroProgression.branch2Points[heroId];
        const b3 = HeroProgression.branch3Points[heroId];
        const bitmask = HeroProgression.talentBitmask[heroId];

        const tree = this.game.heroManager.getTalentTreeForHero(uType);

        const gemNames = ['Empty Socket', 'Ruby (Fire)', 'Sapphire (Ice)', 'Topaz (Storm)', 'Emerald (Life)', 'Amethyst (Void)'];
        const gemIcons = ['circle-dashed', 'flame', 'snowflake', 'zap', 'heart', 'sparkles'];
        const gemColors = ['#64748b', '#ef4444', '#38bdf8', '#fbbf24', '#22c55e', '#a855f7'];
        const gemChoices: Array<{ id: number; name: string; bg: string }> = [
            { id: 1, name: 'Ruby', bg: '#7f1d1d' },
            { id: 2, name: 'Sapphire', bg: '#0c4a6e' },
            { id: 3, name: 'Topaz', bg: '#78350f' },
            { id: 4, name: 'Emerald', bg: '#14532d' },
            { id: 5, name: 'Amethyst', bg: '#581c87' },
        ];

        const wGem = HeroProgression.weaponGem[heroId];
        const aGem = HeroProgression.armorGem[heroId];
        const accGem = HeroProgression.accessoryGem[heroId];

        const setBonus = HeroProgression.activeSetBonus[heroId];
        const setBonusNames: Record<number, string> = {
            0: 'No Active Set Synergy (Match 2 or 3 gems)',
            1: '🔥 Fire 2-Set: Infernal Combustion (+30% Burn, +20 Damage)',
            2: '☄️ Fire 3-Set: Meteor Stalker (+45 Damage, Mini-Meteors on Attack)',
            3: '❄️ Ice 2-Set: Permafrost Barrier (+250 HP, +4 Armor, Shield on Combat)',
            4: '🧊 Ice 3-Set: Glacial Stomp (+500 HP, Freezes Nearby Attackers for 1.5s)',
            5: '⚡ Storm 2-Set: Static Discharge (+35% Attack Speed, Chain Zap)',
            6: '🌩️ Storm 3-Set: Tempest Overdrive (+60% Attack Speed, 50 AoE Lightning Overload)',
            7: '🌿 Life 2-Set: Nature’s Surge (+400 HP, +10 HP/s Regeneration)',
            8: '🌸 Life 3-Set: Bloom of Immortality (+800 HP, 20% Physical Lifesteal)',
            9: '🔮 Void 2-Set: Soul Siphon (25 Mana Burn, +25 Damage)',
            10: '🌌 Void 3-Set: Void Rift (50 Pure Damage, Spell Vamp)',
            11: '⚡🔥 Hybrid Set: Plasma Arc (+30% Attack Speed & Fire Splash Procs)'
        };

        // 1. Hero Header Summary Card
        const headerCard = h('div', {
            style: 'background: rgba(30, 41, 59, 0.9); border: 1px solid #475569; border-radius: 8px; padding: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px;',
        },
            h('div', { style: 'display: flex; align-items: center; gap: 14px;' },
                h('div', { style: 'position: relative;' },
                    h('img', {
                        src: UNIT_PORTRAITS[uType] || '/assets/fighter.webp',
                        alt: heroName,
                        style: `width: 64px; height: 64px; border-radius: 8px; border: 2px solid ${isAscended ? '#ffd700' : '#fbbf24'}; object-fit: cover;`,
                    }),
                    h('span', {
                        style: 'position: absolute; bottom: -6px; right: -6px; background: #0f172a; color: #fbbf24; border: 1px solid #fbbf24; border-radius: 4px; padding: 1px 6px; font-size: 0.75rem; font-weight: bold;',
                    }, `Lv ${lvl}`),
                ),
                h('div', null,
                    h('h3', { style: 'margin: 0; font-size: 1.3rem; color: #f8fafc;' },
                        heroName,
                        title ? h('span', { style: 'color: #ffd700; font-size: 1.05rem;' }, ` • [${title}]`) : null,
                    ),
                    h('div', { style: 'font-size: 0.85rem; color: #94a3b8; margin-top: 3px;' },
                        isAscended
                            ? h('span', { style: 'color: #ffd700; font-weight: bold;' }, '✨ Ascended Demigod Form Active')
                            : 'Mortal Champion',
                        ' • Unspent Talent Points: ',
                        h('strong', { style: 'color: #4ade80; font-size: 1.05rem;' }, sp),
                    ),
                ),
            ),
            h('div', { style: 'display: flex; gap: 14px; align-items: center;' },
                h('div', { style: 'background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 6px; padding: 8px 12px; font-size: 0.85rem; font-variant-numeric: tabular-nums;' },
                    h('div', null, 'HP: ', h('strong', { style: 'color: #4ade80;' }, `${Math.round(Combat.hp[heroId])} / ${Combat.maxHp[heroId]}`)),
                    h('div', null, 'Armor: ', h('strong', { style: 'color: #38bdf8;' }, Combat.armorType[heroId] + HeroProgression.bonusArmor[heroId])),
                ),
                h('div', { style: 'background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 6px; padding: 8px 12px; font-size: 0.85rem; font-variant-numeric: tabular-nums;' },
                    h('div', null, 'Damage: ', h('strong', { style: 'color: #f87171;' }, Combat.damage[heroId] + HeroProgression.bonusDamage[heroId])),
                    h('div', null, 'Speed: ', h('strong', { style: 'color: #fbbf24;' }, `${100 + HeroProgression.bonusSpeed[heroId]} px/s`)),
                ),
                h('button', {
                    className: 'secondary-btn hero-respec-btn',
                    style: 'padding: 6px 12px; font-size: 0.8rem; background: #7c2d12; border-color: #f97316;',
                    onClick: () => {
                        this.game.audio.playUIClick();
                        this.game.requestUiAction('respecTalents', { actor: heroId });
                        this.render();
                        if (this.onStateChange) this.onStateChange();
                    },
                }, '🔄 Respec [150g]'),
            ),
        );

        // 2. 3-Branch Talent Tree Grid
        const buildBranch = (
            branchNum: 1 | 2 | 3,
            heading: string,
            points: number,
            nodes: typeof tree.branch1,
            bitOffset: number,
            theme: { border: string; headerBorder: string; title: string; badgeBg: string; unlockedBorder: string; unlockedGlow: string; unlockedText: string; btnBg: string },
        ) => h('div', {
            style: `background: rgba(30, 41, 59, 0.8); border: 1px solid ${theme.border}; border-radius: 8px; padding: 12px;`,
        },
            h('div', {
                style: `display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid ${theme.headerBorder}; padding-bottom: 6px; margin-bottom: 10px;`,
            },
                h('strong', { style: `color: ${theme.title}; font-size: 0.95rem;` }, heading),
                h('span', { style: `background: ${theme.badgeBg}; color: #fff; padding: 2px 6px; border-radius: 3px; font-size: 0.75rem;` }, `${points}/4 Points`),
            ),
            h('div', { style: 'display: flex; flex-direction: column; gap: 8px;' },
                ...nodes.map((node, idx) => {
                    const isUnlocked = (bitmask & (1 << (bitOffset + idx))) !== 0;
                    const canLearn = sp > 0 && lvl >= node.minLevel && !isUnlocked;
                    return h('div', {
                        style: `background: rgba(15, 23, 42, 0.85); border: 1px solid ${isUnlocked ? theme.unlockedBorder : '#475569'}; border-radius: 6px; padding: 8px; ${isUnlocked ? `box-shadow: 0 0 10px ${theme.unlockedGlow};` : ''}`,
                    },
                        h('div', { style: 'display: flex; justify-content: space-between; align-items: center;' },
                            h('strong', { style: `font-size: 0.85rem; color: ${isUnlocked ? theme.unlockedText : '#e2e8f0'};` }, node.name),
                            h('span', { style: 'font-size: 0.7rem; color: #94a3b8;' }, `Lv ${node.minLevel}`),
                        ),
                        h('div', { style: 'font-size: 0.75rem; color: #cbd5e1; margin: 4px 0;' }, node.description),
                        isUnlocked
                            ? h('span', { style: `color: ${theme.unlockedBorder}; font-size: 0.75rem; font-weight: bold;` }, '✓ Learned')
                            : (canLearn
                                ? h('button', {
                                    className: 'primary-btn learn-talent-btn',
                                    style: `padding: 3px 8px; font-size: 0.75rem; background: ${theme.btnBg}; width: 100%;`,
                                    onClick: () => {
                                        this.game.audio.playUIClick();
                                        const encoded = (branchNum - 1) * 4 + idx;
                                        if (typeof this.game.requestUiAction === 'function') {
                                            this.game.requestUiAction('allocateHeroTalent', { actor: heroId, value: encoded });
                                        } else {
                                            this.game.heroManager.allocateTalentPoint(heroId, branchNum, idx);
                                        }
                                        this.render();
                                        if (this.onStateChange) this.onStateChange();
                                    },
                                }, '+ Learn')
                                : h('span', { style: 'color: #64748b; font-size: 0.75rem;' }, `Requires Lv ${node.minLevel}`)),
                    );
                }),
            ),
        );

        const talentTitle = h('h3', { style: 'margin: 0 0 10px 0; font-size: 1.15rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;' },
            lucideIcon('git-branch'),
            ' 3-Branch Class Talent Trees (1 Point Per Level)',
        );
        const talentGrid = h('div', { style: 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 22px;' },
            buildBranch(1, '⚔️ Branch 1: Martial DPS', b1, tree.branch1, 0, {
                border: '#dc2626', headerBorder: 'rgba(220, 38, 38, 0.4)', title: '#f87171', badgeBg: '#991b1b',
                unlockedBorder: '#ef4444', unlockedGlow: 'rgba(239, 68, 68, 0.3)', unlockedText: '#fca5a5', btnBg: '#dc2626',
            }),
            buildBranch(2, '🛡️ Branch 2: Bastion Defense', b2, tree.branch2, 4, {
                border: '#2563eb', headerBorder: 'rgba(37, 99, 235, 0.4)', title: '#60a5fa', badgeBg: '#1e40af',
                unlockedBorder: '#38bdf8', unlockedGlow: 'rgba(56, 189, 248, 0.3)', unlockedText: '#bae6fd', btnBg: '#0284c7',
            }),
            buildBranch(3, '✨ Branch 3: Ascendant Magic', b3, tree.branch3, 8, {
                border: '#7c3aed', headerBorder: 'rgba(124, 58, 237, 0.4)', title: '#c084fc', badgeBg: '#5b21b6',
                unlockedBorder: '#a855f7', unlockedGlow: 'rgba(168, 85, 247, 0.3)', unlockedText: '#e9d5ff', btnBg: '#7c3aed',
            }),
        );

        // 3. 3-Socket Relic Gem Forge
        const buildSocketCard = (label: string, slot: 'weapon' | 'armor' | 'accessory', gemIdx: number) =>
            h('div', { style: 'background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 10px;' },
                h('strong', { style: 'color: #f8fafc; font-size: 0.85rem; display: block; margin-bottom: 4px;' }, label),
                h('div', { style: 'display: flex; align-items: center; gap: 6px; margin-bottom: 8px;' },
                    lucideIcon(gemIcons[gemIdx], `color: ${gemColors[gemIdx]};`),
                    h('span', { style: `color: ${gemColors[gemIdx]}; font-size: 0.85rem; font-weight: bold;` }, gemNames[gemIdx]),
                ),
                h('div', { style: 'display: flex; gap: 4px; flex-wrap: wrap;' },
                    ...gemChoices.map(g => h('button', {
                        className: 'secondary-btn socket-gem-btn',
                        style: `padding: 2px 6px; font-size: 0.7rem; background: ${g.bg};`,
                        onClick: () => {
                            this.game.audio.playUIClick();
                            if (typeof this.game.requestUiAction === 'function') {
                                this.game.requestUiAction('socketHeroGem', { actor: heroId, param: slot, value: g.id });
                            } else {
                                this.game.heroManager.socketGem(heroId, slot, g.id);
                            }
                            this.render();
                            if (this.onStateChange) this.onStateChange();
                        },
                    }, g.name)),
                ),
            );

        const forgeBox = h('div', {
            style: 'background: rgba(15, 23, 42, 0.85); border: 1px solid #334155; border-radius: 8px; padding: 14px; margin-bottom: 20px;',
        },
            h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;' },
                h('h3', { style: 'margin: 0; font-size: 1.1rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;' },
                    lucideIcon('gem'),
                    ' 3-Socket Relic Gem Forge & Set Synergies',
                ),
                h('span', { style: 'font-size: 0.8rem; color: #4ade80; font-weight: bold;' }, setBonusNames[setBonus]),
            ),
            h('div', { style: 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;' },
                buildSocketCard('⚔️ Weapon Socket:', 'weapon', wGem),
                buildSocketCard('🛡️ Armor Socket:', 'armor', aGem),
                buildSocketCard('💍 Accessory Socket:', 'accessory', accGem),
            ),
        );

        // 4. Mythic Ascension Banner
        const ascensionBox = h('div', {
            style: 'background: rgba(15, 23, 42, 0.85); border: 1px solid #ffd700; border-radius: 8px; padding: 14px; display: flex; justify-content: space-between; align-items: center;',
        },
            h('div', null,
                h('strong', { style: 'color: #ffd700; font-size: 1.05rem; display: block;' }, '✨ Celestial Ascension & Demigod Form'),
                h('span', { style: 'color: #cbd5e1; font-size: 0.85rem;' },
                    isAscended
                        ? 'Demigod Form Unlocked (+30% Max HP/Mana, +20 Damage, Radiant Celestial Halo)'
                        : 'Attain Level 6 and conquer the Celestial Shrine of Ascension to unlock Demigod Form.',
                ),
            ),
            !isAscended
                ? h('button', {
                    className: 'primary-btn hero-ascend-btn',
                    style: 'background: #ffd700; color: #000; font-weight: bold; padding: 8px 16px; font-size: 0.85rem;',
                    onClick: () => {
                        this.game.audio.playUIClick();
                        if (typeof this.game.requestUiAction === 'function') {
                            this.game.requestUiAction('completeHeroAscension', { actor: heroId });
                        } else {
                            this.game.heroManager.completeAscensionTrial(heroId);
                        }
                        this.render();
                        if (this.onStateChange) this.onStateChange();
                    },
                }, '⭐ Trigger Ascension Trial')
                : h('span', { style: 'color: #ffd700; font-weight: bold; font-size: 1.1rem;' }, '★ ASCENDED'),
        );

        // 1b. Active Abilities & Skill Ranks (synced with Hero Command Bar)
        const skillStates = getHeroSkillStates(heroId);
        const abilitiesSection = skillStates.length > 0
            ? h('div', {
                style: 'background: rgba(15, 23, 42, 0.85); border: 1px solid #334155; border-radius: 8px; padding: 12px 14px; margin-bottom: 18px;',
            },
                h('h3', { style: 'margin: 0 0 10px 0; font-size: 1.02rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;' },
                    lucideIcon('sparkles'),
                    ' Active Abilities & Skill Ranks',
                ),
                h('div', { style: 'display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px;' },
                    ...skillStates.map((sk) =>
                        h('div', {
                            style: `background: rgba(30, 41, 59, 0.82); border: 1px solid ${sk.canUpgrade ? '#22c55e' : '#475569'}; border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 4px;`,
                        },
                            h('div', { style: 'display: flex; align-items: center; justify-content: space-between; gap: 4px;' },
                                h('strong', { style: 'font-size: 0.82rem; color: #f8fafc; display: inline-flex; align-items: center; gap: 5px;' },
                                    lucideIcon(sk.def.icon, 'width: 14px; height: 14px; color: #fbbf24;'),
                                    sk.def.label,
                                ),
                                h('span', { style: 'font-size: 0.72rem; color: #fbbf24; font-weight: 700; font-variant-numeric: tabular-nums;' },
                                    `${sk.def.hotkey || 'P'} · ${sk.rank}/${sk.maxRank}`,
                                ),
                            ),
                            h('div', { style: 'font-size: 0.72rem; color: #94a3b8; line-height: 1.3;' }, sk.def.rankScalingText),
                            sk.canUpgrade
                                ? h('button', {
                                    className: 'primary-btn',
                                    style: 'margin-top: auto; padding: 3px 8px; font-size: 0.72rem; background: #16a34a; width: 100%;',
                                    onClick: () => {
                                        this.game.audio.playUIClick();
                                        if (typeof this.game.requestUiAction === 'function') {
                                            this.game.requestUiAction('learnHeroSkill', { actor: heroId, value: sk.def.skillIdx });
                                        } else {
                                            this.game.heroManager.learnSkill(heroId, sk.def.skillIdx);
                                        }
                                        this.render();
                                        if (this.onStateChange) this.onStateChange();
                                    },
                                }, `+ Upgrade (Rank ${sk.rank + 1})`)
                                : h('span', { style: 'margin-top: auto; font-size: 0.7rem; color: #64748b;' },
                                    sk.rank >= sk.maxRank ? 'Max Rank' : (sk.upgradeRequirement ?? 'Locked'),
                                ),
                        ),
                    ),
                ),
            )
            : null;

        this.contentBody.replaceChildren(
            headerCard,
            ...(abilitiesSection ? [abilitiesSection] : []),
            talentTitle,
            talentGrid,
            forgeBox,
            ascensionBox,
        );
        refreshIcons(this.contentBody);
    }
}
