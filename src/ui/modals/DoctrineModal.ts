import type { Game } from '../../Game';
import { refreshIcons } from '../IconHelper';

export interface DoctrineInfo {
    id: string;
    title: string;
    icon: string;
    color: string;
    lore: string;
    passiveTitle: string;
    passiveDesc: string;
    unitTitle: string;
    unitDesc: string;
}

export const FACTION_DOCTRINES: Record<string, DoctrineInfo[]> = {
    'Humans': [
        {
            id: 'ScarletCrusade',
            title: 'Dawnfire Crusade Zealots',
            icon: 'flame',
            color: '#dc2626',
            lore: 'Fanatical crusaders of pure holy zeal determined to purge all corruption and unholy fiends from the realm.',
            passiveTitle: 'Righteous Zeal',
            passiveDesc: '+20% Melee Attack Speed and +15% Holy Damage vs Undead and Orcs.',
            unitTitle: 'Dawnfire Inquisitor (160g, 40w)',
            unitDesc: 'High-damage melee paladin with Holy Pyre Cleave & Purge Heresy silence.'
        },
        {
            id: 'KirinTor',
            title: 'Aetherium Magisters',
            icon: 'zap',
            color: '#818cf8',
            lore: 'Master archmagi and scholars of the Amethyst Spire harnessing raw arcane ley-lines and enchanted constructs.',
            passiveTitle: 'Arcane Attunement',
            passiveDesc: '+25% Spell Damage and +2 Mana/sec to all friendly spellcasters.',
            unitTitle: 'Arcane Golem (200g, 60w, 40s)',
            unitDesc: 'Heavy magical construct with Spell Reflection Shield & Arcane Pulsar AoE stun.'
        }
    ],
    'Orcs': [
        {
            id: 'IronHorde',
            title: 'Ironclad Foundry Steam-Tech',
            icon: 'hammer',
            color: '#b45309',
            lore: 'Brutal Emberpeak industrial forge masters deploying heavy iron plating, siege drillers, and steam-powered war machines.',
            passiveTitle: 'Heavy Armor Plating',
            passiveDesc: '+4 Armor and +25% Siege Damage to all mechanical & melee shock troops.',
            unitTitle: 'Iron Juggernaut Commando (180g, 60w, 30s)',
            unitDesc: 'Armored steam shock trooper with Flamethrower Barrage & Overcharge Rocket Boost.'
        },
        {
            id: 'Shadowmoon',
            title: 'Eclipse Necromancy',
            icon: 'moon',
            color: '#7e22ce',
            lore: 'Ancient orcish dark shamans communing with the void to reanimate souls and drain life essence.',
            passiveTitle: 'Soul Harvest',
            passiveDesc: 'Slaying enemies grants +10% Vampiric Lifesteal and reanimates minor shadow wraiths.',
            unitTitle: 'Void Soul-Eater (150g, 50w)',
            unitDesc: 'Dark ranged warlock with Soul Drain & Nether Nova fear pulse.'
        }
    ],
    'Undead': [
        {
            id: 'CultOfTheDamned',
            title: 'Plaguebinders Guild',
            icon: 'skull',
            color: '#84cc16',
            lore: 'Plague alchemists and necromancers brewing lethal infectious cauldrons to spread the Pale Dominion blight.',
            passiveTitle: 'Virulent Pestilence',
            passiveDesc: 'All attacks apply 6s Poison (15 dmg/s) and slain units trigger toxic corpse explosions.',
            unitTitle: 'Plague Abomination (190g, 70w)',
            unitDesc: 'Giant mutant throwing toxic bile barrels that create lingering poison sludge puddles.'
        },
        {
            id: 'DreadlordCovenant',
            title: 'Dreadwraith Shadow-Covenant',
            icon: 'shield-alert',
            color: '#475569',
            lore: 'Shadowbound dreadwraiths commanding vampiric dread knights with dark hypnosis and nightmare mastery.',
            passiveTitle: 'Vampiric Dominance',
            passiveDesc: '+25% Vampiric Lifesteal aura to all friendly units in 160px & night vision range +50%.',
            unitTitle: 'Dread Knight (220g, 50w)',
            unitDesc: 'Armored winged heavy cavalry with Chaos Cleave & Dark Slumber 4s stun.'
        }
    ],
    'NightElves': [
        {
            id: 'DruidicConclave',
            title: 'Druidic Conclave of the Wild',
            icon: 'trees',
            color: '#16a34a',
            lore: 'Awakened guardians of the Verdant Dream harmonizing with nature and ancient forest beasts.',
            passiveTitle: 'Nature\'s Harmony',
            passiveDesc: 'Friendly units regenerate +12 HP/s near trees & have a 15% chance to apply Entangling Roots.',
            unitTitle: 'Druid of the Wild (170g, 50w)',
            unitDesc: 'Shapeshifting caster with Rejuvenation Bloom and massive Bear Form transformation (+500 HP).'
        },
        {
            id: 'ShadowWardens',
            title: 'Warden Shadow-Stalkers',
            icon: 'swords',
            color: '#065f46',
            lore: 'Ruthless vigilantes and shadow wardens of the Watchers who strike from the darkness with whirling chakrams.',
            passiveTitle: 'Veil of Shadows',
            passiveDesc: 'All units gain camouflage stealth when stationary & deal +30% Backstab Critical Damage.',
            unitTitle: 'Shadow Warden (180g, 40w)',
            unitDesc: 'Dual-chakram assassin with Fan of Knives (180 AoE) & Shadow Blink teleport.'
        }
    ]
};

export class DoctrineModal {
    private game: Game;
    private modal: HTMLElement | null;
    private container: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private onUpdateCallback?: () => void;

    constructor(game: Game, onUpdateCallback?: () => void) {
        this.game = game;
        this.onUpdateCallback = onUpdateCallback;

        this.modal = document.getElementById('doctrine-modal');
        this.container = document.getElementById('doc-cards-container');
        this.closeBtn = document.getElementById('doctrine-modal-close-btn');

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => this.close());
        }

        const badge = document.getElementById('doctrine-badge');
        if (badge) {
            badge.addEventListener('click', () => this.open());
        }
    }

    public open(): void {
        if (!this.modal || !this.container) return;
        this.game.audio.playUIClick();

        const fac = this.game.playerFaction || 'Humans';
        const pair = FACTION_DOCTRINES[fac] || FACTION_DOCTRINES['Humans'];

        this.container.innerHTML = '';
        for (const doc of pair) {
            const isSelected = this.game.playerDoctrine === doc.id;
            const card = document.createElement('div');
            card.style.cssText = `background: rgba(15, 23, 42, 0.85); border: 2px solid ${isSelected ? doc.color : 'rgba(255,255,255,0.15)'}; border-radius: 10px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; gap: 14px; box-shadow: 0 0 15px ${isSelected ? doc.color + '66' : 'rgba(0,0,0,0.5)'};`;
            card.innerHTML = `
                <div>
                    <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 8px;">
                        <div style="width: 42px; height: 42px; border-radius: 8px; background: rgba(0,0,0,0.6); border: 2px solid ${doc.color}; display: flex; align-items: center; justify-content: center;">
                            <i data-lucide="${doc.icon}" style="color: ${doc.color}; width: 24px; height: 24px;"></i>
                        </div>
                        <div>
                            <h3 style="margin: 0; color: ${doc.color}; font-size: 1.15rem;">${doc.title}</h3>
                            <span style="font-size: 0.75rem; color: #94a3b8;">${doc.passiveTitle}</span>
                        </div>
                    </div>
                    <p style="margin: 0 0 12px 0; font-size: 0.85rem; color: #cbd5e1; line-height: 1.4;">${doc.lore}</p>
                    
                    <div style="background: rgba(0,0,0,0.4); border-left: 3px solid ${doc.color}; padding: 8px 12px; border-radius: 0 6px 6px 0; margin-bottom: 10px;">
                        <div style="font-weight: bold; font-size: 0.8rem; color: ${doc.color}; margin-bottom: 2px;">⚡ Passive Perk: ${doc.passiveTitle}</div>
                        <div style="font-size: 0.8rem; color: #e2e8f0;">${doc.passiveDesc}</div>
                    </div>

                    <div style="background: rgba(0,0,0,0.4); border-left: 3px solid #fbbf24; padding: 8px 12px; border-radius: 0 6px 6px 0;">
                        <div style="font-weight: bold; font-size: 0.8rem; color: #fbbf24; margin-bottom: 2px;">👑 Elite Unit: ${doc.unitTitle}</div>
                        <div style="font-size: 0.8rem; color: #e2e8f0;">${doc.unitDesc}</div>
                    </div>
                </div>

                <button class="primary-btn btn-consecrate-doc" style="background: ${isSelected ? '#15803d' : doc.color}; width: 100%; padding: 10px; font-weight: bold; font-size: 0.95rem; border: 1px solid rgba(255,255,255,0.3); cursor: pointer; border-radius: 6px; color: #fff;">
                    ${isSelected ? '✓ ACTIVE CONSECRATION' : `Consecrate ${doc.title}`}
                </button>
            `;

            const btn = card.querySelector('.btn-consecrate-doc') as HTMLElement;
            if (btn && !isSelected) {
                btn.onclick = () => {
                    this.game.audio.playUIClick();
                    this.game.consecrateDoctrine(0, doc.id);
                    this.close();
                    if (this.onUpdateCallback) this.onUpdateCallback();
                };
            }
            this.container.appendChild(card);
        }

        this.modal.classList.remove('hidden');
        refreshIcons(this.container);
    }

    public close(): void {
        this.game.audio.playUIClick();
        if (this.modal) this.modal.classList.add('hidden');
    }
}
