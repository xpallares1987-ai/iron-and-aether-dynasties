import type { Game } from '../Game';
import { h, lucideIcon } from '../ui/dom';
import { refreshIcons } from '../ui/IconHelper';

export interface DoctrineOptionDef {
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

export const FACTION_DOCTRINES: Record<string, [DoctrineOptionDef, DoctrineOptionDef]> = {
    Humans: [
        {
            id: 'ScarletCrusade',
            title: 'Dawnfire Crusade Zealots',
            icon: 'flame',
            color: '#dc2626',
            lore: 'Fanatical crusaders of pure holy zeal determined to purge all corruption and unholy fiends from the realm.',
            passiveTitle: 'Righteous Zeal',
            passiveDesc: '+20% Melee Attack Speed and +15% Holy Damage vs Undead and Orcs.',
            unitTitle: 'Dawnfire Inquisitor (160g, 40w)',
            unitDesc: 'High-damage melee paladin with Holy Pyre Cleave & Purge Heresy silence.',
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
            unitDesc: 'Heavy magical construct with Spell Reflection Shield & Arcane Pulsar AoE stun.',
        },
    ],
    Orcs: [
        {
            id: 'IronHorde',
            title: 'Ironclad Foundry Steam-Tech',
            icon: 'hammer',
            color: '#b45309',
            lore: 'Brutal Emberpeak industrial forge masters deploying heavy iron plating, siege drillers, and steam-powered war machines.',
            passiveTitle: 'Heavy Armor Plating',
            passiveDesc: '+4 Armor and +25% Siege Damage to all mechanical & melee shock troops.',
            unitTitle: 'Iron Juggernaut Commando (180g, 60w, 30s)',
            unitDesc: 'Armored steam shock trooper with Flamethrower Barrage & Overcharge Rocket Boost.',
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
            unitDesc: 'Dark ranged warlock with Soul Drain & Nether Nova fear pulse.',
        },
    ],
    Undead: [
        {
            id: 'CultOfTheDamned',
            title: 'Plaguebinders Guild',
            icon: 'skull',
            color: '#84cc16',
            lore: 'Plague alchemists and necromancers brewing lethal infectious cauldrons to spread the Pale Dominion blight.',
            passiveTitle: 'Virulent Pestilence',
            passiveDesc: 'All attacks apply 6s Poison (15 dmg/s) and slain units trigger toxic corpse explosions.',
            unitTitle: 'Plague Fleshhulk (190g, 70w)',
            unitDesc: 'Giant mutant throwing toxic bile barrels that create lingering poison sludge puddles.',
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
            unitDesc: 'Armored winged heavy cavalry with Chaos Cleave & Dark Slumber 4s stun.',
        },
    ],
    NightElves: [
        {
            id: 'DruidicConclave',
            title: 'Druidic Conclave of the Wild',
            icon: 'trees',
            color: '#16a34a',
            lore: 'Awakened guardians of the Verdant Dream harmonizing with nature and ancient forest beasts.',
            passiveTitle: "Nature's Harmony",
            passiveDesc: 'Friendly units regenerate +12 HP/s near trees & have a 15% chance to apply Entangling Roots.',
            unitTitle: 'Druid of the Wild (170g, 50w)',
            unitDesc: 'Shapeshifting caster with Rejuvenation Bloom and massive Bear Form transformation (+500 HP).',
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
            unitDesc: 'Dual-chakram assassin with Fan of Knives (180 AoE) & Shadow Blink teleport.',
        },
    ],
};

export function createDoctrineModalController(game: Game, onUpdateUI: () => void) {
    function openDoctrineModal() {
        const modal = document.getElementById('doctrine-modal');
        const container = document.getElementById('doc-cards-container');
        if (!modal || !container) return;

        const fac = game.localFaction;
        const pair = FACTION_DOCTRINES[fac] || FACTION_DOCTRINES.Humans;

        const docCards = pair.map((doc) => {
            const isSelected = game.playerDoctrine === doc.id;
            return h('div', {
                style: `background: rgba(15, 23, 42, 0.85); border: 2px solid ${isSelected ? doc.color : 'rgba(255,255,255,0.15)'}; border-radius: 10px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; gap: 14px; box-shadow: 0 0 15px ${isSelected ? doc.color + '66' : 'rgba(0,0,0,0.5)'};`,
            },
                h('div', null,
                    h('div', { style: 'display: flex; align-items: center; gap: 10px; margin-bottom: 8px;' },
                        h('div', { style: `width: 42px; height: 42px; border-radius: 8px; background: rgba(0,0,0,0.6); border: 2px solid ${doc.color}; display: flex; align-items: center; justify-content: center;` },
                            lucideIcon(doc.icon, `color: ${doc.color}; width: 24px; height: 24px;`),
                        ),
                        h('div', null,
                            h('h3', { style: `margin: 0; color: ${doc.color}; font-size: 1.15rem;` }, doc.title),
                            h('span', { style: 'font-size: 0.75rem; color: #94a3b8;' }, doc.passiveTitle),
                        ),
                    ),
                    h('p', { style: 'margin: 0 0 12px 0; font-size: 0.85rem; color: #cbd5e1; line-height: 1.4;' }, doc.lore),
                    h('div', { style: `background: rgba(0,0,0,0.4); border-left: 3px solid ${doc.color}; padding: 8px 12px; border-radius: 0 6px 6px 0; margin-bottom: 10px;` },
                        h('div', { style: `font-weight: bold; font-size: 0.8rem; color: ${doc.color}; margin-bottom: 2px;` }, `Passive Perk: ${doc.passiveTitle}`),
                        h('div', { style: 'font-size: 0.8rem; color: #e2e8f0;' }, doc.passiveDesc),
                    ),
                    h('div', { style: 'background: rgba(0,0,0,0.4); border-left: 3px solid #fbbf24; padding: 8px 12px; border-radius: 0 6px 6px 0;' },
                        h('div', { style: 'font-weight: bold; font-size: 0.8rem; color: #fbbf24; margin-bottom: 2px;' }, `Elite Unit: ${doc.unitTitle}`),
                        h('div', { style: 'font-size: 0.8rem; color: #e2e8f0;' }, doc.unitDesc),
                    ),
                ),
                h('button', {
                    className: 'primary-btn btn-consecrate-doc',
                    style: `background: ${isSelected ? '#15803d' : doc.color}; width: 100%; padding: 10px; font-weight: bold; font-size: 0.95rem; border: 1px solid rgba(255,255,255,0.3); cursor: pointer; border-radius: 6px; color: #fff;`,
                    onClick: isSelected ? undefined : () => {
                        game.audio.playUIClick();
                        game.consecrateDoctrine(0, doc.id);
                        modal.classList.add('hidden');
                        onUpdateUI();
                    },
                }, isSelected ? 'Active Consecration' : `Consecrate ${doc.title}`),
            );
        });
        container.replaceChildren(...docCards);

        modal.classList.remove('hidden');
        refreshIcons(modal);
    }

    return { openDoctrineModal };
}
