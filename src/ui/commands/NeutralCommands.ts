import { simulationRandom } from '../../core/DeterministicRandom';
import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import { MAX_ENTITIES } from '../../core/Constants';
import { ITEM_DATABASE } from '../../items/ItemDatabase';
import {
    Masks, UnitType, Combat, Transform, Faction,
    HeroProgression, OutpostState, RelicVaultState,
    UnderdarkPortalState, AvatarState, SiegeTowerState, DestructibleTerrainState
} from '../../ecs/Components';

export function isNeutralOrWorldStructure(primaryType: number): boolean {
    return (
        primaryType === 50 ||
        primaryType === 51 ||
        primaryType === 52 ||
        primaryType === 97 ||
        primaryType === 103 ||
        primaryType === 104 ||
        primaryType === 106 ||
        primaryType === 107 ||
        primaryType === 109 ||
        primaryType === 110 ||
        primaryType === 117 ||
        primaryType === 118 ||
        primaryType === 119 ||
        primaryType === 120 ||
        (primaryType >= 124 && primaryType <= 127) ||
        primaryType === 128 ||
        primaryType === 129 ||
        primaryType === 130
    );
}

export class NeutralCommands {
    public static buildNeutralCommands(
        game: Game,
        primaryType: number,
        selection: number[],
        commandSlots: (CommandDef | null)[],
        selectionName: HTMLElement,
        heroInventoryPanel: HTMLElement,
        updateUI: () => void,
        openExchangeModal: () => void,
        openRecipeBookModal: () => void
    ) {
        heroInventoryPanel.classList.add('hidden');

        if (primaryType === 52) { // Hero Altar
            const isOrc = game.playerFaction === 'Orcs';
            const isU = game.playerFaction === 'Undead';
            const isNE = game.playerFaction === 'NightElves';
            const altarTitle = isNE ? 'Altar of Elders' : (isU ? 'Altar of Darkness' : (isOrc ? 'Altar of Storms' : 'Altar of Kings'));
            const newName = `<i data-lucide="crown" style="margin-right: 5px;"></i> ${altarTitle}`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const selectedAltarId = selection[0] || -1;
            const fallenHeroes = game.heroManager.getFallenHeroes(0);

            // Check if player has an ascended hero eligible for respec
            let ascendedHeroId = -1;
            for (let h = 0; h < MAX_ENTITIES; h++) {
                if (Faction[h] === 0 && game.heroManager.isHero(h) && HeroProgression.ascendancyPath[h] > 0 && Combat.hp[h] > 0) {
                    ascendedHeroId = h;
                    break;
                }
            }

            if (ascendedHeroId !== -1) {
                const aTitle = game.heroManager.getAscendancyTitle(ascendedHeroId);
                commandSlots[8] = {
                    label: 'Respec Ascendancy [250g]',
                    icon: 'rotate-ccw',
                    hotkey: 'Y',
                    onClick: () => { game.heroManager.respecAscendancy(ascendedHeroId); updateUI(); },
                    tooltip: { title: `Respec Ascendancy (${aTitle})`, desc: 'Resets hero specialization back to unascended, allowing a new path choice at Level 6.', cost: { gold: 250, wood: 0 } }
                };
            }

            commandSlots[4] = {
                label: 'Earth Shaker [300g,150s,75 Fav]',
                icon: 'mountain',
                hotkey: 'E',
                onClick: () => { game.spawnMode = 'EarthShaker'; },
                isActive: game.spawnMode === 'EarthShaker',
                tooltip: { title: 'Summon Earth Shaker Elemental', desc: 'Colossal tectonic behemoth (1350 HP, 50 Dmg). Active Seismic Fissure earthquake stuns & deals 350 siege dmg. Passive Tectonic Aura rumbles structures.', cost: { gold: 300, stone: 150 } }
            };

            if (fallenHeroes.length === 0) {
                commandSlots[0] = { label: 'No Fallen Heroes', icon: 'shield', hotkey: '', disabled: true, onClick: () => {}, tooltip: { title: altarTitle, desc: 'When your Heroes fall in battle, they can be resurrected here with all stats and inventory preserved.' } };
            } else {
                const f0 = fallenHeroes[0];
                const cost0 = game.heroManager.getReviveCost(f0, false);
                const instantCost0 = game.heroManager.getReviveCost(f0, true);

                if (f0.isReviving) {
                    const pct = Math.round(f0.reviveProgress * 100);
                    commandSlots[0] = { 
                        label: `Reviving (${pct}%)`, 
                        icon: 'loader', 
                        hotkey: 'R', 
                        isActive: true, 
                        onClick: () => {},
                        tooltip: { title: `Resurrecting ${f0.heroName}`, desc: `Revival in progress... (${Math.max(0, (1 - f0.reviveProgress) * f0.reviveDuration).toFixed(1)}s remaining)` } 
                    };
                    commandSlots[1] = { 
                        label: `Cancel Refund`, 
                        icon: 'x-circle', 
                        hotkey: 'C', 
                        onClick: () => { game.heroManager.cancelRevive(f0); },
                        tooltip: { title: 'Cancel Revival', desc: 'Refunds resources and halts resurrection.' } 
                    };
                } else {
                    commandSlots[0] = { 
                        label: `Revive [${cost0.gold}g,${cost0.wood}w]`, 
                        icon: 'heart', 
                        hotkey: 'R', 
                        onClick: () => { game.heroManager.startRevive(f0, selectedAltarId, false); },
                        tooltip: { title: `Revive ${f0.heroName}`, desc: `Begins timed channeled resurrection at this Altar. (${game.heroManager.getReviveDuration(f0)}s duration)`, cost: { gold: cost0.gold, wood: cost0.wood } } 
                    };
                    commandSlots[1] = { 
                        label: `Buyback [${instantCost0.gold}g]`, 
                        icon: 'zap', 
                        hotkey: 'B', 
                        onClick: () => { game.heroManager.startRevive(f0, selectedAltarId, true); },
                        tooltip: { title: `Instant Buyback: ${f0.heroName}`, desc: `Instantly resurrects ${f0.heroName} with full health and inventory!`, cost: { gold: instantCost0.gold, wood: instantCost0.wood } } 
                    };
                }

                if (fallenHeroes.length > 1) {
                    const f1 = fallenHeroes[1];
                    const cost1 = game.heroManager.getReviveCost(f1, false);
                    const instantCost1 = game.heroManager.getReviveCost(f1, true);
                    if (f1.isReviving) {
                        const pct = Math.round(f1.reviveProgress * 100);
                        commandSlots[2] = { label: `Reviving (${pct}%)`, icon: 'loader', hotkey: 'T', isActive: true, onClick: () => {} };
                        commandSlots[3] = { label: `Cancel Refund`, icon: 'x-circle', hotkey: 'V', onClick: () => { game.heroManager.cancelRevive(f1); } };
                    } else {
                        commandSlots[2] = { label: `Revive ${f1.heroName.split(' ')[0]} [${cost1.gold}g]`, icon: 'heart', hotkey: 'T', onClick: () => { game.heroManager.startRevive(f1, selectedAltarId, false); }, tooltip: { title: `Revive ${f1.heroName}`, desc: `Timed revive (${game.heroManager.getReviveDuration(f1)}s)`, cost: { gold: cost1.gold, wood: cost1.wood } } };
                        commandSlots[3] = { label: `Buyback [${instantCost1.gold}g]`, icon: 'zap', hotkey: 'G', onClick: () => { game.heroManager.startRevive(f1, selectedAltarId, true); }, tooltip: { title: `Instant Buyback: ${f1.heroName}`, desc: 'Instant resurrection!', cost: { gold: instantCost1.gold, wood: instantCost1.wood } } };
                    }
                }
            }

            // Divine Pantheon & Faction Faith Rites
            const avatarName = isOrc ? 'Blood God' : (isU ? 'Frost Harbinger' : (isNE ? 'Avatar of Aurelia' : 'Archangel'));

            commandSlots[5] = { 
                label: 'Divine Blessing [100 Favor]', 
                icon: 'sparkles', 
                hotkey: 'Z', 
                disabled: game.favor < 100, 
                onClick: () => { game.combatManager.invokeDivineBlessing(0); updateUI(); }, 
                tooltip: { title: 'Tier 1 Rite: Divine Blessing', desc: 'Bestows celestial strength upon all friendly units: +20% Damage, +5 Armor, and +10 HP/s health regeneration for 30s.' } 
            };

            commandSlots[6] = { 
                label: 'Celestial Wrath [250 Favor]', 
                icon: 'zap', 
                hotkey: 'X', 
                disabled: game.favor < 250, 
                onClick: () => { game.interactionMode = 'InvokeCelestialWrath'; updateUI(); }, 
                isActive: game.interactionMode === 'InvokeCelestialWrath', 
                tooltip: { title: 'Tier 2 Rite: Celestial Wrath', desc: 'Channels destructive heaven\'s fury onto target area, dealing 550 AoE damage and shockwave knockback.' } 
            };

            commandSlots[7] = { 
                label: `Summon ${avatarName} [500 Favor]`, 
                icon: 'crown', 
                hotkey: 'C', 
                disabled: game.favor < 500, 
                onClick: () => { 
                    const aid = selection[0] || -1; 
                    const sx = aid !== -1 ? Transform.x[aid] + 40 : 500; 
                    const sy = aid !== -1 ? Transform.y[aid] + 40 : 500; 
                    game.combatManager.summonDivineAvatar(0, sx, sy); 
                    updateUI(); 
                }, 
                tooltip: { title: `Tier 3 Rite: Summon ${avatarName}`, desc: `Descends your faction's colossal 3500+ HP Mythic Divine Avatar (${avatarName}) onto the battlefield for 90 seconds.` } 
            };
        } else if (primaryType === 51) { // Neutral Tavern
            const newName = `<i data-lucide="beer" style="margin-right: 5px;"></i> Neutral Tavern (Hire Heroes)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const selTavernId = selection[0] || -1;
            const tx = selTavernId !== -1 ? Transform.x[selTavernId] : 1000;
            const ty = selTavernId !== -1 ? Transform.y[selTavernId] : 1000;

            const hireCaskwarden = () => {
                if (game.resources >= 500 && game.wood >= 100) {
                    game.resources -= 500;
                    game.wood -= 100;
                    game.combatManager.spawnCaskwarden(0, tx + 40, ty + 40);
                    game.audio.playSpatial('build', tx, ty, 0, 0);
                }
            };

            const hireDarkRanger = () => {
                if (game.resources >= 500 && game.wood >= 100) {
                    game.resources -= 500;
                    game.wood -= 100;
                    game.combatManager.spawnDarkRanger(0, tx + 40, ty + 40);
                    game.audio.playSpatial('build', tx, ty, 0, 0);
                }
            };

            commandSlots[0] = { 
                label: 'Caskwarden [500g,100w]', 
                icon: 'flame', 
                hotkey: 'Q', 
                onClick: hireCaskwarden, 
                tooltip: { title: 'Hire Ironpaw Caskwarden', desc: 'Melee warrior with Breath of Fire, Drunken Haze, and Storm Earth & Fire (Ult).', cost: { gold: 500, wood: 100 } } 
            };

            commandSlots[1] = { 
                label: 'Shadow Ranger [500g,100w]', 
                icon: 'skull', 
                hotkey: 'W', 
                onClick: hireDarkRanger, 
                tooltip: { title: 'Hire Shadow Ranger', desc: 'Ranged archer hero with Black Arrow (spawns skeletons), Silence, Life Drain, and Charm (Ult).', cost: { gold: 500, wood: 100 } } 
            };
        } else if (primaryType === 50) { // Air Transport Zeppelin
            const newName = `<i data-lucide="wind" style="margin-right: 5px;"></i> Gearling Airship (Air Transport)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const selZepId = selection[0] || -1;
            const hasPassengers = selZepId !== -1 && (game.combatManager as any).hasPassengers?.(selZepId);

            commandSlots[0] = { 
                label: 'Unload All', 
                icon: 'log-out', 
                hotkey: 'U', 
                disabled: !hasPassengers,
                onClick: () => { if (selZepId !== -1) game.combatManager.ungarrisonAll(selZepId); }, 
                tooltip: { title: 'Unload All Troops', desc: 'Ejects all boarded infantry to the ground location.' } 
            };
            commandSlots[7] = { label: 'Fly / Move', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };

        } else if (primaryType === 97) { // Neutral Gearling Merchant Shop
            const newName = `<i data-lucide="shopping-bag" style="margin-right: 5px;"></i> Gearling Merchant (Neutral Shop)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            // Find closest player hero to receive purchases
            let buyerHero = -1;
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (game.heroManager.isHero(i) && Faction[i] === 0 && Combat.hp[i] > 0) {
                    buyerHero = i;
                    break;
                }
            }

            const buyItem = (itemId: string) => {
                const def = ITEM_DATABASE[itemId];
                if (!def || buyerHero === -1) return;
                if (game.resources >= def.cost.gold && game.wood >= def.cost.wood) {
                    const added = game.heroManager.addItem(buyerHero, itemId);
                    if (added) {
                        game.resources -= def.cost.gold;
                        game.wood -= def.cost.wood;
                        game.audio.playSpatial('build', Transform.x[buyerHero], Transform.y[buyerHero], 0, 0);
                    }
                }
            };

            commandSlots[0] = { label: 'Health Potion [100g]', icon: 'heart', hotkey: 'Q', onClick: () => buyItem('potion_health'), tooltip: { title: 'Healing Potion', desc: 'Restores 250 HP.', cost: { gold: 100, wood: 0 } } };
            commandSlots[1] = { label: 'Mana Potion [120g]', icon: 'sparkles', hotkey: 'W', onClick: () => buyItem('potion_mana'), tooltip: { title: 'Mana Potion', desc: 'Refreshes 50% ability cooldowns.', cost: { gold: 120, wood: 0 } } };
            commandSlots[2] = { label: 'Scroll of TP [300g,50w]', icon: 'compass', hotkey: 'E', onClick: () => buyItem('scroll_tp'), tooltip: { title: 'Scroll of Town Portal', desc: 'Teleports hero and army back to base.', cost: { gold: 300, wood: 50 } } };
            commandSlots[3] = { label: 'Scroll Healing [200g]', icon: 'heart', hotkey: 'R', onClick: () => buyItem('scroll_healing'), tooltip: { title: 'Scroll of Healing', desc: 'Restores 150 HP to all nearby friendly units.', cost: { gold: 200, wood: 0 } } };
            commandSlots[4] = { label: 'Mask Vampirism [250g]', icon: 'skull', hotkey: 'A', onClick: () => buyItem('mask_vampirism'), tooltip: { title: 'Mask of Vampirism', desc: '+15% Lifesteal on attack. (Synthesis component for Mask of Death)', cost: { gold: 250, wood: 0 } } };
            commandSlots[5] = { label: 'Cloak Shadows [250g]', icon: 'wind', hotkey: 'S', onClick: () => buyItem('cloak_shadows'), tooltip: { title: 'Cloak of Shadows', desc: '+20 Move Speed. (Synthesis component for Boots of Elusion)', cost: { gold: 250, wood: 0 } } };
            commandSlots[6] = { label: 'Orb of Frost [280g,50w]', icon: 'snowflake', hotkey: 'D', onClick: () => buyItem('orb_frost'), tooltip: { title: 'Orb of Frost', desc: '+8 Damage & 30% slow on hit. (Synthesis component for Orb of Elements)', cost: { gold: 280, wood: 50 } } };
            commandSlots[7] = { label: 'Golem Scroll [350g,100w]', icon: 'mountain', hotkey: 'Z', onClick: () => buyItem('scroll_summon_golem'), tooltip: { title: 'Scroll of Stone Golem', desc: 'Summons an armored Rock Golem for 60 seconds.', cost: { gold: 350, wood: 100 } } };
            commandSlots[8] = { label: 'Recipe Book', icon: 'book-open', hotkey: 'B', onClick: openRecipeBookModal, tooltip: { title: 'Recipe Book & Synthesis', desc: 'View recipes and synthesis combinations.' } };
        } else if (primaryType === 103) { // Mercenary Camp
            const newName = `<i data-lucide="swords" style="margin-right: 5px;"></i> Mercenary Camp (Neutral)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const campId = selection[0];
            commandSlots[0] = {
                label: 'Hire Naga [250g,50w]',
                icon: 'sword',
                hotkey: 'Q',
                onClick: () => { game.combatManager.hireMercenary(campId, 99, 0); updateUI(); },
                tooltip: { title: 'Hire Naga Myrmidon', desc: 'Heavy armored aquatic warrior (650 HP, 35 Dmg) with Ensnare ability.', cost: { gold: 250, wood: 50 } }
            };
            commandSlots[1] = {
                label: 'Hire Ogre Mage [220g,40w]',
                icon: 'sparkles',
                hotkey: 'W',
                onClick: () => { game.combatManager.hireMercenary(campId, 100, 0); updateUI(); },
                tooltip: { title: 'Hire Ogre Mage', desc: 'Support spellcaster (550 HP, 24 Dmg) with Bloodlust buff (+40% attack speed).', cost: { gold: 220, wood: 40 } }
            };
            commandSlots[2] = {
                label: 'Hire Sapper [180g,80w]',
                icon: 'shield-alert',
                hotkey: 'E',
                onClick: () => { game.combatManager.hireMercenary(campId, 101, 0); updateUI(); },
                tooltip: { title: 'Hire Gearling Sapper', desc: 'Suicide demolition team with 600 Siege damage against fortified structures.', cost: { gold: 180, wood: 80 } }
            };
            commandSlots[3] = {
                label: 'Hire Shredder [250g,100w]',
                icon: 'axe',
                hotkey: 'R',
                onClick: () => { game.combatManager.hireMercenary(campId, 102, 0); updateUI(); },
                tooltip: { title: 'Hire Gearling Shredder', desc: 'Heavy mechanical brawler (500 HP, 28 Dmg) that harvests 200 wood/trip and clears forests.', cost: { gold: 250, wood: 100 } }
            };
        } else if (primaryType === 104) { // Gearling Workshop
            const newName = `<i data-lucide="zap" style="margin-right: 5px;"></i> Gearling Workshop (Tech Hub)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const labId = selection[0];
            commandSlots[0] = {
                label: 'Spy Flare Scan [50g]',
                icon: 'target',
                hotkey: 'Q',
                onClick: () => {
                    const tx = Transform.x[labId] + (simulationRandom() - 0.5) * 300;
                    const ty = Transform.y[labId] - 250;
                    game.combatManager.triggerGearlingMapReveal(0, tx, ty);
                    updateUI();
                },
                tooltip: { title: 'Spy Satellite Flare', desc: 'Launches an illuminated flare revealing a 400px radius of the map through Fog of War for 15s.', cost: { gold: 50 } }
            };
            commandSlots[1] = {
                label: 'Deploy Drone [75g]',
                icon: 'wind',
                hotkey: 'W',
                onClick: () => { game.combatManager.hireMercenary(labId, 105, 0); updateUI(); },
                tooltip: { title: 'Clockwork Recon Drone', desc: 'Deploys a high-speed (140 MS) mechanical scout bot for 45s of reconnaissance.', cost: { gold: 75 } }
            };
            commandSlots[2] = {
                label: 'Hire Sapper [180g,80w]',
                icon: 'shield-alert',
                hotkey: 'E',
                onClick: () => { game.combatManager.hireMercenary(labId, 101, 0); updateUI(); },
                tooltip: { title: 'Hire Gearling Sapper', desc: 'Suicide demolition team with 600 Siege damage against fortified structures.', cost: { gold: 180, wood: 80 } }
            };
            commandSlots[3] = {
                label: 'Hire Shredder [250g,100w]',
                icon: 'axe',
                hotkey: 'R',
                onClick: () => { game.combatManager.hireMercenary(labId, 102, 0); updateUI(); },
                tooltip: { title: 'Hire Gearling Shredder', desc: 'Heavy mechanical lumber harvester and brawler.', cost: { gold: 250, wood: 100 } }
            };
        } else if (primaryType === 106) { // Capturable Outpost
            const newName = `<i data-lucide="shield" style="margin-right: 5px;"></i> Strategic Outpost (Territory Node)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const outId = selection[0];
            const ctrl = (OutpostState as any).controllingFaction ? (OutpostState as any).controllingFaction[outId] : 3;
            const statusStr = ctrl === 0 ? 'CONTROLLED (+3g,+2s/s)' : (ctrl === 1 ? 'ENEMY OCCUPIED' : 'NEUTRAL OUTPOST');
            commandSlots[0] = {
                label: statusStr,
                icon: 'shield',
                hotkey: '',
                onClick: () => {},
                tooltip: { title: 'Strategic Outpost', desc: 'Stand ground units within 90px uncontested for 8s to claim. Grants continuous +3 Gold & +2 Stone per second and 350px vision.' }
            };
        } else if (primaryType === 107) { // Marketplace
            const newName = `<i data-lucide="coins" style="margin-right: 5px;"></i> Marketplace (Commodity Exchange)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const marketId = selection[0];
            const p = game.economyManager.prices;

            commandSlots[0] = {
                label: '📈 Open Stock Exchange',
                icon: 'trending-up',
                hotkey: 'Q',
                onClick: () => { openExchangeModal(); },
                tooltip: { title: 'Grand Merchant Exchange & Stock Market', desc: 'Opens interactive commodity spot markets, 45s speculative futures trading, and active trade route manager.' }
            };
            commandSlots[1] = {
                label: 'Pack Mule [60g,40w]',
                icon: 'shopping-bag',
                hotkey: 'W',
                onClick: () => {
                    const hubs = [];
                    for (let i = 0; i < MAX_ENTITIES; i++) {
                        if (Masks[i] !== 0 && (UnitType[i] === 107 || UnitType[i] === 5 || UnitType[i] === 10 || UnitType[i] === 106)) hubs.push(i);
                    }
                    const targetHub = hubs.find(h => h !== marketId) || marketId;
                    game.economyManager.spawnCaravan(0, marketId, targetHub, 1);
                    updateUI();
                },
                tooltip: { title: 'Dispatch Pack Mule (Tier 1)', desc: 'Fast, nimble trade mule ferrying 80 cargo with distance-scaled profit.', cost: { gold: 60, wood: 40 } }
            };
            commandSlots[2] = {
                label: 'Armored Carriage [120g,80w,30s]',
                icon: 'shield',
                hotkey: 'E',
                onClick: () => {
                    const hubs = [];
                    for (let i = 0; i < MAX_ENTITIES; i++) {
                        if (Masks[i] !== 0 && (UnitType[i] === 107 || UnitType[i] === 5 || UnitType[i] === 10 || UnitType[i] === 106)) hubs.push(i);
                    }
                    const targetHub = hubs.find(h => h !== marketId) || marketId;
                    game.economyManager.spawnCaravan(0, marketId, targetHub, 2);
                    updateUI();
                },
                tooltip: { title: 'Dispatch Armored Carriage (Tier 2)', desc: 'Reinforced 550 HP / 4 Armor merchant carriage carrying 220 cargo.', cost: { gold: 120, wood: 80, stone: 30 } }
            };
            commandSlots[3] = {
                label: 'Heavy Steam Wagon [200g,140w,80s]',
                icon: 'truck',
                hotkey: 'R',
                onClick: () => {
                    const hubs = [];
                    for (let i = 0; i < MAX_ENTITIES; i++) {
                        if (Masks[i] !== 0 && (UnitType[i] === 107 || UnitType[i] === 5 || UnitType[i] === 10 || UnitType[i] === 106)) hubs.push(i);
                    }
                    const targetHub = hubs.find(h => h !== marketId) || marketId;
                    game.economyManager.spawnCaravan(0, marketId, targetHub, 3);
                    updateUI();
                },
                tooltip: { title: 'Dispatch Heavy Steam Wagon (Tier 3)', desc: 'Colossal 1,100 HP steam wagon carrying 500 cargo with mounted auto-firing defense swivel gun.', cost: { gold: 200, wood: 140, stone: 80 } }
            };
            commandSlots[4] = {
                label: `Buy 100w [${p.wood.buy}g]`,
                icon: 'trees',
                hotkey: 'A',
                onClick: () => { game.economyManager.buyCommodity(0, 'wood', 100); updateUI(); },
                tooltip: { title: 'Buy 100 Wood', desc: `Buy 100 Wood from the spot market for ${p.wood.buy} Gold.`, cost: { gold: p.wood.buy } }
            };
            commandSlots[5] = {
                label: `Sell 100w [+${p.wood.sell}g]`,
                icon: 'trees',
                hotkey: 'S',
                onClick: () => { game.economyManager.sellCommodity(0, 'wood', 100); updateUI(); },
                tooltip: { title: 'Sell 100 Wood', desc: `Sell 100 Wood to the market for ${p.wood.sell} Gold.` }
            };
            commandSlots[6] = {
                label: `Buy 100s [${p.stone.buy}g]`,
                icon: 'mountain',
                hotkey: 'D',
                onClick: () => { game.economyManager.buyCommodity(0, 'stone', 100); updateUI(); },
                tooltip: { title: 'Buy 100 Stone', desc: `Buy 100 Stone from the spot market for ${p.stone.buy} Gold.`, cost: { gold: p.stone.buy } }
            };
            commandSlots[7] = {
                label: 'Tribute 100g',
                icon: 'coins',
                hotkey: 'Z',
                onClick: () => { game.economyManager.sendTribute(0, 1, 'gold', 100); updateUI(); },
                tooltip: { title: 'Send Gold Tribute', desc: 'Transfer 100 Gold (+10% coinage tax) to ally or opponent.' }
            };
        } else if (primaryType === 109) { // Mystic Runeforge
            const newName = `<i data-lucide="sparkles" style="margin-right: 5px;"></i> Mystic Runeforge (Elemental Sockets)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const forgeId = selection[0];
            commandSlots[0] = {
                label: 'Enchant Fire [75g,50s]',
                icon: 'flame',
                hotkey: 'Q',
                onClick: () => { game.combatManager.craftAndSocketNearestHero(forgeId, 'weapon', 1); updateUI(); },
                tooltip: { title: 'Forge Fire Rune (Weapon)', desc: 'Socket into nearest friendly Hero weapon. Attacks deal +15 Fire Splash damage and 3s Burn.', cost: { gold: 75, stone: 50 } }
            };
            commandSlots[1] = {
                label: 'Enchant Frost [75g,50s]',
                icon: 'snowflake',
                hotkey: 'W',
                onClick: () => { game.combatManager.craftAndSocketNearestHero(forgeId, 'weapon', 2); updateUI(); },
                tooltip: { title: 'Forge Frost Rune (Weapon)', desc: 'Socket into nearest friendly Hero weapon. Attacks apply 35% slow and have 20% chance to trigger Frost Nova.', cost: { gold: 75, stone: 50 } }
            };
            commandSlots[2] = {
                label: 'Enchant Storm [75g,50s]',
                icon: 'zap',
                hotkey: 'E',
                onClick: () => { game.combatManager.craftAndSocketNearestHero(forgeId, 'weapon', 3); updateUI(); },
                tooltip: { title: 'Forge Storm Rune (Weapon)', desc: 'Socket into nearest friendly Hero weapon. 25% chance on attack to arc Chain Lightning across 3 enemies (45 dmg).', cost: { gold: 75, stone: 50 } }
            };
            commandSlots[3] = {
                label: 'Enchant Void [75g,50s]',
                icon: 'skull',
                hotkey: 'R',
                onClick: () => { game.combatManager.craftAndSocketNearestHero(forgeId, 'weapon', 4); updateUI(); },
                tooltip: { title: 'Forge Void Rune (Weapon)', desc: 'Socket into nearest friendly Hero weapon. 25% Vampiric Lifesteal and reduces target armor by 3.', cost: { gold: 75, stone: 50 } }
            };
            commandSlots[4] = {
                label: 'Enchant Earth [75g,50s]',
                icon: 'shield',
                hotkey: 'A',
                onClick: () => { game.combatManager.craftAndSocketNearestHero(forgeId, 'armor', 5); updateUI(); },
                tooltip: { title: 'Forge Earth Rune (Armor)', desc: 'Socket into nearest friendly Hero armor. Grants +150 Max HP, +5 Armor, and 20% Retaliation Granite Shockwave stun.', cost: { gold: 75, stone: 50 } }
            };
        } else if (primaryType === 110) { // Beast Kennel
            const newName = `<i data-lucide="sparkles" style="margin-right: 5px;"></i> Beast Kennel (Pet Taming & Mounts)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const kennelId = selection[0];
            commandSlots[0] = {
                label: 'Tame Wolf [120g,40w]',
                icon: 'paw-print',
                hotkey: 'Q',
                onClick: () => { game.combatManager.tamePetForHero(kennelId, 1); updateUI(); },
                tooltip: { title: 'Tame Dire Wolf', desc: 'Bonds to nearest friendly Hero. High speed companion with Pounce & Hamstring root + Pack Ferocity aura (+15% ally attack speed).', cost: { gold: 120, wood: 40 } }
            };
            commandSlots[1] = {
                label: 'Tame Bear [160g,60w]',
                icon: 'shield',
                hotkey: 'W',
                onClick: () => { game.combatManager.tamePetForHero(kennelId, 2); updateUI(); },
                tooltip: { title: 'Tame Armored Bear', desc: 'Bonds to nearest friendly Hero. Heavy frontline tank (750 HP) with Intimidating Roar (-25% enemy dmg). Can be Mounted (+40% speed & shield).', cost: { gold: 160, wood: 60 } }
            };
            commandSlots[2] = {
                label: 'Tame Hawk [100g,30w]',
                icon: 'wind',
                hotkey: 'E',
                onClick: () => { game.combatManager.tamePetForHero(kennelId, 3); updateUI(); },
                tooltip: { title: 'Tame Frost Hawk', desc: 'Bonds to nearest friendly Hero. High speed flying scout with True Sight detection and Dive Bomb (1.5s stun).', cost: { gold: 100, wood: 30 } }
            };
            commandSlots[3] = {
                label: 'Tame Panther [150g,50w]',
                icon: 'skull',
                hotkey: 'R',
                onClick: () => { game.combatManager.tamePetForHero(kennelId, 4); updateUI(); },
                tooltip: { title: 'Tame Shadow Panther', desc: 'Bonds to nearest friendly Hero. Stealth predator with Ambush Strike (Double Crit). Can be Mounted (+40% speed & shield).', cost: { gold: 150, wood: 50 } }
            };
        } else if (primaryType === 117) { // Faction Relic Vault
            const newName = `<i data-lucide="crown" style="margin-right: 5px;"></i> Relic Vault (Mythic Pedestals)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            const vaultId = selection[0];
            const p1 = RelicVaultState.pedestal1[vaultId];
            const p2 = RelicVaultState.pedestal2[vaultId];
            const p3 = RelicVaultState.pedestal3[vaultId];
            const cd1 = RelicVaultState.activeCd1[vaultId];
            const cd2 = RelicVaultState.activeCd2[vaultId];
            const cd3 = RelicVaultState.activeCd3[vaultId];

            const rNames = ['', "Titan's Heart", "Broodmother's Eye", "Leviathan's Trident", "Phoenix Ash Core"];
            const rPassives = [
                'Empty Pedestal - Defeat World Boss to collect Mythic Relic.',
                'Passive: +15% Max HP & +3 HP/s health regen to all faction units/structures. Active: +10 armor & 50% melee reflection for 15s.',
                'Passive: +20% Attack Range & +15% Crit Chance to all faction units. Active: Dragonflame (+60 burn dmg over 4s) on attack for 12s.',
                'Passive: +25% Movement Speed & +30% Siege Damage. Active: Tidal Surge waves over all enemies (40% slow & knockback for 6s).',
                'Passive: 25% Ash Rebirth chance on non-hero death. Active: Instantly resets all friendly hero ability cooldowns.'
            ];
            const rActives = ['', "Titan's Fortitude", "Dragon's Scorn", "Tidal Surge", "Phoenix Rebirth Fanfare"];

            // Pedestal 1
            commandSlots[0] = {
                label: p1 > 0 ? (cd1 > 0 ? `${rActives[p1]} [${Math.ceil(cd1)}s]` : `Activate: ${rActives[p1]}`) : 'Pedestal 1 (Empty)',
                icon: p1 === 1 ? 'heart' : (p1 === 2 ? 'crosshair' : (p1 === 3 ? 'anchor' : (p1 === 4 ? 'flame' : 'shield'))),
                hotkey: 'Q',
                disabled: p1 === 0 || cd1 > 0,
                onClick: () => { game.combatManager.activateRelicPower(vaultId, 1); updateUI(); },
                tooltip: { title: p1 > 0 ? `Pedestal 1: ${rNames[p1]}` : 'Pedestal 1 (Empty)', desc: rPassives[p1] }
            };

            // Pedestal 2
            commandSlots[1] = {
                label: p2 > 0 ? (cd2 > 0 ? `${rActives[p2]} [${Math.ceil(cd2)}s]` : `Activate: ${rActives[p2]}`) : 'Pedestal 2 (Empty)',
                icon: p2 === 1 ? 'heart' : (p2 === 2 ? 'crosshair' : (p2 === 3 ? 'anchor' : (p2 === 4 ? 'flame' : 'shield'))),
                hotkey: 'W',
                disabled: p2 === 0 || cd2 > 0,
                onClick: () => { game.combatManager.activateRelicPower(vaultId, 2); updateUI(); },
                tooltip: { title: p2 > 0 ? `Pedestal 2: ${rNames[p2]}` : 'Pedestal 2 (Empty)', desc: rPassives[p2] }
            };

            // Pedestal 3
            commandSlots[2] = {
                label: p3 > 0 ? (cd3 > 0 ? `${rActives[p3]} [${Math.ceil(cd3)}s]` : `Activate: ${rActives[p3]}`) : 'Pedestal 3 (Empty)',
                icon: p3 === 1 ? 'heart' : (p3 === 2 ? 'crosshair' : (p3 === 3 ? 'anchor' : (p3 === 4 ? 'flame' : 'shield'))),
                hotkey: 'E',
                disabled: p3 === 0 || cd3 > 0,
                onClick: () => { game.combatManager.activateRelicPower(vaultId, 3); updateUI(); },
                tooltip: { title: p3 > 0 ? `Pedestal 3: ${rNames[p3]}` : 'Pedestal 3 (Empty)', desc: rPassives[p3] }
            };

            // Quick Unsocket
            if (p1 > 0 || p2 > 0 || p3 > 0) {
                commandSlots[3] = {
                    label: 'Unsocket All',
                    icon: 'log-out',
                    hotkey: 'U',
                    onClick: () => {
                        if (p1 > 0) game.combatManager.unsocketRelic(vaultId, 1);
                        if (p2 > 0) game.combatManager.unsocketRelic(vaultId, 2);
                        if (p3 > 0) game.combatManager.unsocketRelic(vaultId, 3);
                        updateUI();
                    },
                    tooltip: { title: 'Unsocket Relics', desc: 'Ejects all socketed relics onto the ground next to the vault.' }
                };
            }
        } else if (primaryType === 118) { // Cave Entrance
            const portalId = selection[0];
            const tLayer = UnderdarkPortalState.targetLayer[portalId];
            const destName = tLayer === 1 ? 'Underdark Caverns' : 'Surface Realm';
            const newName = `<i data-lucide="compass" style="margin-right: 5px;"></i> Cave Portal (To ${destName})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: `Switch View (${destName})`,
                icon: 'eye',
                hotkey: 'U',
                onClick: () => { game.toggleViewLayer(); updateUI(); },
                tooltip: { title: 'Toggle Layer View', desc: `Switches camera view between the Surface and Underdark Caverns.` }
            };
        } else if (primaryType === 119) { // Tunnel Shaft
            const newName = `<i data-lucide="pickaxe" style="margin-right: 5px;"></i> Subterranean Tunnel Shaft`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: 'Toggle View (Tab/U)',
                icon: 'eye',
                hotkey: 'U',
                onClick: () => { game.toggleViewLayer(); updateUI(); },
                tooltip: { title: 'Toggle Layer View', desc: 'Flips camera perspective between Surface and Underdark.' }
            };
        } else if (primaryType === 120) { // Glow-Crystal Mineral Node
            const newName = `<i data-lucide="sparkles" style="margin-right: 5px;"></i> Luminous Glow-Crystals`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: 'Rare Mineral Supply',
                icon: 'gem',
                hotkey: '',
                disabled: true,
                onClick: () => {},
                tooltip: { title: 'Glow-Crystals', desc: 'Rich subterranean crystalline formation. Workers harvest +5 Gold and +3 Stone per haul.' }
            };
        } else if (primaryType >= 124 && primaryType <= 127) { // Mythic Divine Avatars
            const avId = selection[0];
            const dur = Math.ceil(AvatarState.durationRemaining[avId] || 90);
            const aNames: Record<number, string> = { 124: '⚡ Archangel of Light', 125: '🩸 Avatar of the Blood God', 126: '❄️ Frost Harbinger', 127: '🌙 Avatar of Aurelia' };
            const aTitle = aNames[primaryType] || 'Divine Avatar';
            const newName = `<i data-lucide="crown" style="margin-right: 5px;"></i> ${aTitle} (${dur}s Remaining)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: `Manifestation (${dur}s)`,
                icon: 'hourglass',
                hotkey: '',
                disabled: true,
                onClick: () => {},
                tooltip: { title: aTitle, desc: `Colossal Mythic Manifestation with active mythic auras. Returns to the celestial realm in ${dur}s.` }
            };
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
        } else if (primaryType === 128) { // Siege Tower
            const towerId = selection[0];
            const isDocked = SiegeTowerState.isDocked[towerId] === 1;
            const passengerCount = SiegeTowerState.passengers[towerId]?.length || 0;
            const newName = `<i data-lucide="shield" style="margin-right: 5px;"></i> Siege Tower (${isDocked ? 'Docked on Wall' : `${passengerCount}/6 Troops`})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: isDocked ? 'Retract Ramp' : 'Dock on Wall (Near Wall)',
                icon: 'door-open',
                hotkey: 'R',
                onClick: () => {
                    if (isDocked) game.combatManager.undockSiegeTower(towerId);
                    else {
                        const wx = Transform.x[towerId];
                        const wy = Transform.y[towerId];
                        const walls = game.grid.query(wx, wy, 80);
                        for (const w of walls) {
                            if (UnitType[w] === 11 && Combat.hp[w] > 0) {
                                game.combatManager.dockSiegeTower(towerId, w);
                                break;
                            }
                        }
                    }
                    updateUI();
                },
                tooltip: { title: 'Assault Drawbridge Ramp', desc: 'Deploys an iron assault ramp atop enemy stone walls, allowing garrisoned troops to storm elevated ramparts.' }
            };
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
        } else if (primaryType === 129) { // River Bridge
            const bridgeId = selection[0];
            const isCol = DestructibleTerrainState.isCollapsed[bridgeId] === 1;
            const newName = `<i data-lucide="anchor" style="margin-right: 5px;"></i> River Bridge (${isCol ? 'Collapsed' : 'Intact'})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: isCol ? 'Repair Bridge [50w,30s]' : 'Bridge Intact (800 HP)',
                icon: isCol ? 'hammer' : 'shield',
                hotkey: 'R',
                disabled: !isCol,
                onClick: () => {
                    if (game.wood >= 50 && game.stone >= 30) {
                        game.wood -= 50;
                        game.stone -= 30;
                        game.combatManager.repairBridge(bridgeId);
                        updateUI();
                    }
                },
                tooltip: { title: isCol ? 'Reconstruct Bridge' : 'Crossable River Bridge', desc: isCol ? 'Restores dry crossing across river chasm.' : 'Provides smooth passage over waterways. Can be destroyed by siege artillery to trap crossing armies.', cost: isCol ? { wood: 50, stone: 30 } : undefined }
            };
        } else if (primaryType === 130) { // Cliff Crag
            const newName = `<i data-lucide="mountain" style="margin-right: 5px;"></i> Destructible Cliff Crag (600 HP)`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: 'Demolish Cliff (Siege Target)',
                icon: 'target',
                hotkey: '',
                disabled: true,
                onClick: () => {},
                tooltip: { title: 'Cliff Crag Chokepoint', desc: 'Natural mountain obstacle. Order Catapults or Sappers to demolish it, triggering a 300 AoE rockfall and opening a new bypass.' }
            };
        }
    }
}
