import type { Game } from '../../Game';
import {
    Masks, UnitType, Combat,
    HeroProgression
} from '../../ecs/Components';
import { UNIT_PORTRAITS } from '../UIConstants';
import { refreshIcons } from '../IconHelper';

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
        this.closeBtn = document.getElementById('hero-character-modal-close');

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
        const playerHeroes = this.game.heroManager.getHeroesByFaction(0);
        return playerHeroes.length > 0 ? playerHeroes[0] : -1;
    }

    public render(): void {
        if (!this.contentBody) return;

        const heroId = this.getActiveHeroId();
        if (heroId === -1) {
            this.contentBody.innerHTML = `
                <div style="text-align: center; padding: 40px; color: #94a3b8;">
                    <i data-lucide="shield-alert" style="width: 48px; height: 48px; color: #f59e0b; margin-bottom: 12px;"></i>
                    <h3 style="color: #f8fafc; font-size: 1.3rem;">No Active Hero On Field</h3>
                    <p>Train or summon a Hero from your Hero Altar (Level 1) or Tavern to unlock the RPG Skill Trees, Socket Forge, and Mythic Ascension.</p>
                </div>
            `;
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

        const html = `
            <!-- Hero Header Summary Card -->
            <div style="background: rgba(30, 41, 59, 0.9); border: 1px solid #475569; border-radius: 8px; padding: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 15px;">
                <div style="display: flex; align-items: center; gap: 14px;">
                    <div style="position: relative;">
                        <img src="${UNIT_PORTRAITS[uType] || '/assets/fighter.webp'}" style="width: 64px; height: 64px; border-radius: 8px; border: 2px solid ${isAscended ? '#ffd700' : '#fbbf24'}; object-fit: cover;" />
                        <span style="position: absolute; bottom: -6px; right: -6px; background: #0f172a; color: #fbbf24; border: 1px solid #fbbf24; border-radius: 4px; padding: 1px 6px; font-size: 0.75rem; font-weight: bold;">
                            Lv ${lvl}
                        </span>
                    </div>
                    <div>
                        <h3 style="margin: 0; font-size: 1.3rem; color: #f8fafc;">
                            ${heroName} ${title ? `<span style="color: #ffd700; font-size: 1.05rem;">• [${title}]</span>` : ''}
                        </h3>
                        <div style="font-size: 0.85rem; color: #94a3b8; margin-top: 3px;">
                            ${isAscended ? '<span style="color: #ffd700; font-weight: bold;">✨ Ascended Demigod Form Active</span>' : 'Mortal Champion'} • Unspent Talent Points: <strong style="color: #4ade80; font-size: 1.05rem;">${sp}</strong>
                        </div>
                    </div>
                </div>

                <div style="display: flex; gap: 14px; align-items: center;">
                    <div style="background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 6px; padding: 8px 12px; font-size: 0.85rem;">
                        <div>HP: <strong style="color: #4ade80;">${Math.round(Combat.hp[heroId])} / ${Combat.maxHp[heroId]}</strong></div>
                        <div>Armor: <strong style="color: #38bdf8;">${Combat.armorType[heroId] + HeroProgression.bonusArmor[heroId]}</strong></div>
                    </div>
                    <div style="background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 6px; padding: 8px 12px; font-size: 0.85rem;">
                        <div>Damage: <strong style="color: #f87171;">${Combat.damage[heroId] + HeroProgression.bonusDamage[heroId]}</strong></div>
                        <div>Speed: <strong style="color: #fbbf24;">${100 + HeroProgression.bonusSpeed[heroId]} px/s</strong></div>
                    </div>
                    <button class="secondary-btn hero-respec-btn" style="padding: 6px 12px; font-size: 0.8rem; background: #7c2d12; border-color: #f97316;">
                        🔄 Respec [150g]
                    </button>
                </div>
            </div>

            <!-- 3-Branch Talent Tree Grid -->
            <h3 style="margin: 0 0 10px 0; font-size: 1.15rem; color: #fbbf24; display: flex; align-items: center; gap: 6px;">
                <i data-lucide="git-branch"></i> 3-Branch Class Talent Trees (1 Point Per Level)
            </h3>
            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 22px;">
                <!-- Branch 1: Martial DPS -->
                <div style="background: rgba(30, 41, 59, 0.8); border: 1px solid #dc2626; border-radius: 8px; padding: 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(220, 38, 38, 0.4); padding-bottom: 6px; margin-bottom: 10px;">
                        <strong style="color: #f87171; font-size: 0.95rem;">⚔️ Branch 1: Martial DPS</strong>
                        <span style="background: #991b1b; color: #fff; padding: 2px 6px; border-radius: 3px; font-size: 0.75rem;">${b1}/4 Points</span>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${tree.branch1.map((node, idx) => {
                            const bit = idx;
                            const isUnlocked = (bitmask & (1 << bit)) !== 0;
                            const canLearn = sp > 0 && lvl >= node.minLevel && !isUnlocked;
                            return `
                                <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid ${isUnlocked ? '#ef4444' : '#475569'}; border-radius: 6px; padding: 8px; ${isUnlocked ? 'box-shadow: 0 0 10px rgba(239, 68, 68, 0.3);' : ''}">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <strong style="font-size: 0.85rem; color: ${isUnlocked ? '#fca5a5' : '#e2e8f0'};">${node.name}</strong>
                                        <span style="font-size: 0.7rem; color: #94a3b8;">Lv ${node.minLevel}</span>
                                    </div>
                                    <div style="font-size: 0.75rem; color: #cbd5e1; margin: 4px 0;">${node.description}</div>
                                    ${isUnlocked ? '<span style="color: #ef4444; font-size: 0.75rem; font-weight: bold;">✓ Learned</span>' : (
                                        canLearn ? `<button class="primary-btn learn-talent-btn" data-branch="1" data-node="${idx}" style="padding: 3px 8px; font-size: 0.75rem; background: #dc2626; width: 100%;">+ Learn</button>` : `<span style="color: #64748b; font-size: 0.75rem;">Requires Lv ${node.minLevel}</span>`
                                    )}
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Branch 2: Bastion Defense -->
                <div style="background: rgba(30, 41, 59, 0.8); border: 1px solid #2563eb; border-radius: 8px; padding: 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(37, 99, 235, 0.4); padding-bottom: 6px; margin-bottom: 10px;">
                        <strong style="color: #60a5fa; font-size: 0.95rem;">🛡️ Branch 2: Bastion Defense</strong>
                        <span style="background: #1e40af; color: #fff; padding: 2px 6px; border-radius: 3px; font-size: 0.75rem;">${b2}/4 Points</span>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${tree.branch2.map((node, idx) => {
                            const bit = 4 + idx;
                            const isUnlocked = (bitmask & (1 << bit)) !== 0;
                            const canLearn = sp > 0 && lvl >= node.minLevel && !isUnlocked;
                            return `
                                <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid ${isUnlocked ? '#38bdf8' : '#475569'}; border-radius: 6px; padding: 8px; ${isUnlocked ? 'box-shadow: 0 0 10px rgba(56, 189, 248, 0.3);' : ''}">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <strong style="font-size: 0.85rem; color: ${isUnlocked ? '#bae6fd' : '#e2e8f0'};">${node.name}</strong>
                                        <span style="font-size: 0.7rem; color: #94a3b8;">Lv ${node.minLevel}</span>
                                    </div>
                                    <div style="font-size: 0.75rem; color: #cbd5e1; margin: 4px 0;">${node.description}</div>
                                    ${isUnlocked ? '<span style="color: #38bdf8; font-size: 0.75rem; font-weight: bold;">✓ Learned</span>' : (
                                        canLearn ? `<button class="primary-btn learn-talent-btn" data-branch="2" data-node="${idx}" style="padding: 3px 8px; font-size: 0.75rem; background: #0284c7; width: 100%;">+ Learn</button>` : `<span style="color: #64748b; font-size: 0.75rem;">Requires Lv ${node.minLevel}</span>`
                                    )}
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Branch 3: Ascendant Magic -->
                <div style="background: rgba(30, 41, 59, 0.8); border: 1px solid #7c3aed; border-radius: 8px; padding: 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(124, 58, 237, 0.4); padding-bottom: 6px; margin-bottom: 10px;">
                        <strong style="color: #c084fc; font-size: 0.95rem;">✨ Branch 3: Ascendant Magic</strong>
                        <span style="background: #5b21b6; color: #fff; padding: 2px 6px; border-radius: 3px; font-size: 0.75rem;">${b3}/4 Points</span>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${tree.branch3.map((node, idx) => {
                            const bit = 8 + idx;
                            const isUnlocked = (bitmask & (1 << bit)) !== 0;
                            const canLearn = sp > 0 && lvl >= node.minLevel && !isUnlocked;
                            return `
                                <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid ${isUnlocked ? '#a855f7' : '#475569'}; border-radius: 6px; padding: 8px; ${isUnlocked ? 'box-shadow: 0 0 10px rgba(168, 85, 247, 0.3);' : ''}">
                                    <div style="display: flex; justify-content: space-between; align-items: center;">
                                        <strong style="font-size: 0.85rem; color: ${isUnlocked ? '#e9d5ff' : '#e2e8f0'};">${node.name}</strong>
                                        <span style="font-size: 0.7rem; color: #94a3b8;">Lv ${node.minLevel}</span>
                                    </div>
                                    <div style="font-size: 0.75rem; color: #cbd5e1; margin: 4px 0;">${node.description}</div>
                                    ${isUnlocked ? '<span style="color: #a855f7; font-size: 0.75rem; font-weight: bold;">✓ Learned</span>' : (
                                        canLearn ? `<button class="primary-btn learn-talent-btn" data-branch="3" data-node="${idx}" style="padding: 3px 8px; font-size: 0.75rem; background: #7c3aed; width: 100%;">+ Learn</button>` : `<span style="color: #64748b; font-size: 0.75rem;">Requires Lv ${node.minLevel}</span>`
                                    )}
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>

            <!-- 3-Socket Relic Gem Forge & Set Synergies -->
            <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid #334155; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                    <h3 style="margin: 0; font-size: 1.1rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;">
                        <i data-lucide="gem"></i> 3-Socket Relic Gem Forge & Set Synergies
                    </h3>
                    <span style="font-size: 0.8rem; color: #4ade80; font-weight: bold;">${setBonusNames[setBonus]}</span>
                </div>

                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;">
                    <!-- Weapon Socket -->
                    <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 10px;">
                        <strong style="color: #f8fafc; font-size: 0.85rem; display: block; margin-bottom: 4px;">⚔️ Weapon Socket:</strong>
                        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px;">
                            <i data-lucide="${gemIcons[wGem]}" style="color: ${gemColors[wGem]};"></i>
                            <span style="color: ${gemColors[wGem]}; font-size: 0.85rem; font-weight: bold;">${gemNames[wGem]}</span>
                        </div>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                            <button class="secondary-btn socket-gem-btn" data-slot="weapon" data-gem="1" style="padding: 2px 6px; font-size: 0.7rem; background: #7f1d1d;">Ruby</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="weapon" data-gem="2" style="padding: 2px 6px; font-size: 0.7rem; background: #0c4a6e;">Sapphire</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="weapon" data-gem="3" style="padding: 2px 6px; font-size: 0.7rem; background: #78350f;">Topaz</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="weapon" data-gem="4" style="padding: 2px 6px; font-size: 0.7rem; background: #14532d;">Emerald</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="weapon" data-gem="5" style="padding: 2px 6px; font-size: 0.7rem; background: #581c87;">Amethyst</button>
                        </div>
                    </div>

                    <!-- Armor Socket -->
                    <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 10px;">
                        <strong style="color: #f8fafc; font-size: 0.85rem; display: block; margin-bottom: 4px;">🛡️ Armor Socket:</strong>
                        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px;">
                            <i data-lucide="${gemIcons[aGem]}" style="color: ${gemColors[aGem]};"></i>
                            <span style="color: ${gemColors[aGem]}; font-size: 0.85rem; font-weight: bold;">${gemNames[aGem]}</span>
                        </div>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                            <button class="secondary-btn socket-gem-btn" data-slot="armor" data-gem="1" style="padding: 2px 6px; font-size: 0.7rem; background: #7f1d1d;">Ruby</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="armor" data-gem="2" style="padding: 2px 6px; font-size: 0.7rem; background: #0c4a6e;">Sapphire</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="armor" data-gem="3" style="padding: 2px 6px; font-size: 0.7rem; background: #78350f;">Topaz</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="armor" data-gem="4" style="padding: 2px 6px; font-size: 0.7rem; background: #14532d;">Emerald</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="armor" data-gem="5" style="padding: 2px 6px; font-size: 0.7rem; background: #581c87;">Amethyst</button>
                        </div>
                    </div>

                    <!-- Accessory Socket -->
                    <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 10px;">
                        <strong style="color: #f8fafc; font-size: 0.85rem; display: block; margin-bottom: 4px;">💍 Accessory Socket:</strong>
                        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 8px;">
                            <i data-lucide="${gemIcons[accGem]}" style="color: ${gemColors[accGem]};"></i>
                            <span style="color: ${gemColors[accGem]}; font-size: 0.85rem; font-weight: bold;">${gemNames[accGem]}</span>
                        </div>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                            <button class="secondary-btn socket-gem-btn" data-slot="accessory" data-gem="1" style="padding: 2px 6px; font-size: 0.7rem; background: #7f1d1d;">Ruby</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="accessory" data-gem="2" style="padding: 2px 6px; font-size: 0.7rem; background: #0c4a6e;">Sapphire</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="accessory" data-gem="3" style="padding: 2px 6px; font-size: 0.7rem; background: #78350f;">Topaz</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="accessory" data-gem="4" style="padding: 2px 6px; font-size: 0.7rem; background: #14532d;">Emerald</button>
                            <button class="secondary-btn socket-gem-btn" data-slot="accessory" data-gem="5" style="padding: 2px 6px; font-size: 0.7rem; background: #581c87;">Amethyst</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Mythic Ascension & Demigod Trial Shrines -->
            <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid #ffd700; border-radius: 8px; padding: 14px; display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <strong style="color: #ffd700; font-size: 1.05rem; display: block;">✨ Celestial Ascension & Demigod Form</strong>
                    <span style="color: #cbd5e1; font-size: 0.85rem;">
                        ${isAscended ? 'Demigod Form Unlocked (+30% Max HP/Mana, +20 Damage, Radiant Celestial Halo)' : 'Attain Level 6 and conquer the Celestial Shrine of Ascension to unlock Demigod Form.'}
                    </span>
                </div>
                ${!isAscended ? `
                    <button class="primary-btn hero-ascend-btn" style="background: #ffd700; color: #000; font-weight: bold; padding: 8px 16px; font-size: 0.85rem;">
                        ⭐ Trigger Ascension Trial
                    </button>
                ` : '<span style="color: #ffd700; font-weight: bold; font-size: 1.1rem;">★ ASCENDED</span>'}
            </div>
        `;

        this.contentBody.innerHTML = html;

        // Attach Talent Learn Listeners
        this.contentBody.querySelectorAll('.learn-talent-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const branch = parseInt(btn.getAttribute('data-branch')!) as 1 | 2 | 3;
                const node = parseInt(btn.getAttribute('data-node')!);
                this.game.audio.playUIClick();
                this.game.heroManager.allocateTalentPoint(heroId, branch, node);
                this.render();
                if (this.onStateChange) this.onStateChange();
            });
        });

        // Attach Socket Gem Listeners
        this.contentBody.querySelectorAll('.socket-gem-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const slot = btn.getAttribute('data-slot') as 'weapon' | 'armor' | 'accessory';
                const gem = parseInt(btn.getAttribute('data-gem')!);
                this.game.audio.playUIClick();
                this.game.heroManager.socketGem(heroId, slot, gem);
                this.render();
                if (this.onStateChange) this.onStateChange();
            });
        });

        // Attach Respec Listener
        this.contentBody.querySelector('.hero-respec-btn')?.addEventListener('click', () => {
            this.game.audio.playUIClick();
            this.game.requestUiAction('respecTalents', { actor: heroId });
            this.render();
            if (this.onStateChange) this.onStateChange();
        });

        // Attach Ascension Trial Trigger Listener
        this.contentBody.querySelector('.hero-ascend-btn')?.addEventListener('click', () => {
            this.game.audio.playUIClick();
            this.game.heroManager.completeAscensionTrial(heroId);
            this.render();
            if (this.onStateChange) this.onStateChange();
        });

        refreshIcons(this.contentBody);
    }
}
