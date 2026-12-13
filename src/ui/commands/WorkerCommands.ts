import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import { UnitType, TowerDefenseState } from '../../ecs/Components';

export class WorkerCommands {
    public static buildWorkerCommands(
        game: Game,
        selection: number[],
        commandSlots: (CommandDef | null)[],
        updateUI: () => void
    ) {
        commandSlots[0] = { 
            label: 'Build Wall [20s,10w]', 
            icon: 'shield', 
            hotkey: 'Q', 
            onClick: () => { game.interactionMode = 'BuildWall'; }, 
            isActive: game.interactionMode === 'BuildWall', 
            tooltip: { title: 'Construct Stone Wall', desc: 'Drag-to-build connected fortification line. Parapets support up to 2 garrisoned archers (+50% range & cover).', cost: { stone: 20, wood: 10 } } 
        };
        commandSlots[1] = { 
            label: 'Build Gate [50s,30w]', 
            icon: 'door-open', 
            hotkey: 'W', 
            onClick: () => { game.interactionMode = 'BuildGate'; }, 
            isActive: game.interactionMode === 'BuildGate', 
            tooltip: { title: 'Construct Iron Gate', desc: 'Heavy portcullis gate with Auto-Open and Barred Lock defense.', cost: { stone: 50, wood: 30 } } 
        };
        commandSlots[2] = { 
            label: 'Build Tower [100g,50w,20s]', 
            icon: 'shield', 
            hotkey: 'E', 
            onClick: () => { game.interactionMode = 'BuildTower'; }, 
            isActive: game.interactionMode === 'BuildTower', 
            tooltip: { title: 'Construct Tower', desc: 'Defensive watch tower.', cost: { gold: 100, wood: 50, stone: 20 } } 
        };
        commandSlots[3] = { 
            label: 'Build Barracks [150g,100w]', 
            icon: 'home', 
            hotkey: 'R', 
            onClick: () => { game.interactionMode = 'BuildBarracks'; }, 
            isActive: game.interactionMode === 'BuildBarracks', 
            tooltip: { title: 'Construct Barracks', desc: 'Military training grounds.', cost: { gold: 150, wood: 100 } } 
        };
        commandSlots[4] = {
            label: 'Build Market [150g,100w]',
            icon: 'coins',
            hotkey: 'T',
            onClick: () => { game.interactionMode = 'BuildMarketplace'; },
            isActive: game.interactionMode === 'BuildMarketplace',
            tooltip: { title: 'Construct Marketplace', desc: 'Commodity exchange and Trade Caravan depot.', cost: { gold: 150, wood: 100 } }
        };
        commandSlots[5] = {
            label: 'Build Runeforge [175g,100w,50s]',
            icon: 'sparkles',
            hotkey: 'Y',
            onClick: () => { game.interactionMode = 'BuildRuneforge'; },
            isActive: game.interactionMode === 'BuildRuneforge',
            tooltip: { title: 'Construct Mystic Runeforge', desc: 'Craft elemental weapon & armor runes to enchant heroes with splash, chain lightning, slow, and granite retaliation.', cost: { gold: 175, wood: 100, stone: 50 } }
        };
        commandSlots[6] = {
            label: 'Build Kennel [160g,120w,40s]',
            icon: 'paw-print',
            hotkey: 'U',
            onClick: () => { game.interactionMode = 'BuildBeastKennel'; },
            isActive: game.interactionMode === 'BuildBeastKennel',
            tooltip: { title: 'Construct Beast Kennel', desc: 'Tame Wolf, Bear, Hawk, and Panther companions with Pounce, Roar, Dive Stun, and Rideable Mounts.', cost: { gold: 160, wood: 120, stone: 40 } }
        };
        commandSlots[7] = {
            label: 'Build Vault [175g,100w,50s]',
            icon: 'crown',
            hotkey: 'I',
            onClick: () => { game.interactionMode = 'BuildRelicVault'; },
            isActive: game.interactionMode === 'BuildRelicVault',
            tooltip: { title: 'Construct Faction Relic Vault', desc: 'Sanctum to house and socket World Boss Mythic Relics (Titan Heart, Broodmother Eye, Leviathan Trident, Phoenix Core) for empire-wide boons and active powers.', cost: { gold: 175, wood: 100, stone: 50 } }
        };
        commandSlots[8] = {
            label: 'Build Ward [50g,20w]',
            icon: 'target',
            hotkey: 'G',
            onClick: () => { game.interactionMode = 'BuildSentryWard'; },
            isActive: game.interactionMode === 'BuildSentryWard',
            tooltip: { title: 'Deploy Sentry Ward', desc: 'Places an invisible detection ward lasting 120s with 250px True Sight revealing hidden units, brush lurkers, and sea mines.', cost: { gold: 50, wood: 20 } }
        };
        commandSlots[9] = {
            label: 'Build Tunnel [150g,100w,50s]',
            icon: 'pickaxe',
            hotkey: 'K',
            onClick: () => { game.interactionMode = 'BuildTunnelShaft'; },
            isActive: game.interactionMode === 'BuildTunnelShaft',
            tooltip: { title: 'Construct Tunnel Shaft', desc: 'Builds a subterranean transit shaft connecting the Surface and Underdark layers for tactical flanks beneath fortified walls.', cost: { gold: 150, wood: 100, stone: 50 } }
        };
        commandSlots[10] = {
            label: 'Pray for Favor',
            icon: 'sparkles',
            hotkey: 'P',
            onClick: () => {
                selection.forEach(id => {
                    if (UnitType[id] === 1) game.requestUiAction('assignWorkerToPray', { actor: id });
                });
                updateUI();
            },
            tooltip: { title: 'Pray at Altar / Temple', desc: 'Workers kneel in devout worship, generating +2 Divine Favor per second to unlock Celestial Rites and summon the Faction Avatar.' }
        };
        commandSlots[11] = {
            label: 'Build Shadow Guild [150g,100w,50s]',
            icon: 'user',
            hotkey: 'V',
            onClick: () => { game.interactionMode = 'BuildShadowGuild'; },
            isActive: game.interactionMode === 'BuildShadowGuild',
            tooltip: { title: 'Construct Shadow Guild / Thieves Den', desc: 'Covert espionage guild to train Shadow Infiltrators, Master Saboteurs, and research Black Market tech.', cost: { gold: 150, wood: 100, stone: 50 } }
        };
        const fac = game.playerFaction;
        const swName = fac === 'Humans' ? 'Orbital Ion Cannon' : (fac === 'Orcs' ? 'Iron Curtain Fortress' : (fac === 'NightElves' ? 'Chronosphere Nexus' : 'Void Rift Obliterator'));
        commandSlots[12] = {
            label: `Build ${swName.split(' ')[0]} [1500g,800m]`,
            icon: 'zap',
            hotkey: 'Z',
            onClick: () => { game.interactionMode = 'BuildSuperweapon'; },
            isActive: game.interactionMode === 'BuildSuperweapon',
            tooltip: { title: `Construct ${swName}`, desc: 'Construct a devastating faction superweapon with a 5-minute global charge timer and catastrophic tactical strike.', cost: { gold: 1500, stone: fac === 'NightElves' ? 0 : 800, wood: fac === 'NightElves' ? 800 : 0 } }
        };
        commandSlots[13] = {
            label: 'Build Refinery [300g,150w]',
            icon: 'factory',
            hotkey: 'Y',
            onClick: () => { game.interactionMode = 'BuildRefinery'; },
            isActive: game.interactionMode === 'BuildRefinery',
            tooltip: { title: 'Construct Aetherium Refinery', desc: 'Processing plant that deploys a Heavy Aether Harvester to gather from nearby crystal fields for +350 Gold per trip.', cost: { gold: 300, wood: 150 } }
        };
        commandSlots[14] = {
            label: 'Build Radar Tower [160g,100w,40s]',
            icon: 'radio',
            hotkey: 'U',
            onClick: () => { game.interactionMode = 'BuildRadarTower'; },
            isActive: game.interactionMode === 'BuildRadarTower',
            tooltip: { title: 'Construct Radar Sensor Tower', desc: 'Emits a sweeping 650px sensor field detecting enemy units and cloaked infiltrators through Fog of War as glowing radar blips.', cost: { gold: 160, wood: 100, stone: 40 } }
        };
        commandSlots[15] = {
            label: 'Build Radar Jammer [220g,120w,60s]',
            icon: 'shield-alert',
            hotkey: 'J',
            onClick: () => { game.interactionMode = 'BuildRadarJammer'; },
            isActive: game.interactionMode === 'BuildRadarJammer',
            tooltip: { title: 'Deploy Mobile Radar Jammer', desc: 'Armored electronic warfare vehicle with a 250px radar jamming aura and orbital Omni-Satellite Sweep ability.', cost: { gold: 220, wood: 120, stone: 60 } }
        };
        commandSlots[16] = {
            label: 'Build Granary [100w,40s]',
            icon: 'wheat',
            hotkey: 'G',
            onClick: () => { game.interactionMode = 'BuildGranary'; },
            isActive: game.interactionMode === 'BuildGranary',
            tooltip: { title: 'Construct Granary', desc: 'Food stockpile depository managing rations, meat, bread, and apples to boost castle popularity.', cost: { wood: 100, stone: 40 } }
        };
        commandSlots[17] = {
            label: 'Build Bakery [80w]',
            icon: 'flame',
            hotkey: 'K',
            onClick: () => { game.interactionMode = 'BuildBakery'; },
            isActive: game.interactionMode === 'BuildBakery',
            tooltip: { title: 'Construct Bakery & Windmill', desc: 'Milled flour baked into fresh bread (+22 Bread/min) for peasant rations.', cost: { wood: 80 } }
        };
        commandSlots[18] = {
            label: 'Build Apple Orchard [50w]',
            icon: 'trees',
            hotkey: 'O',
            onClick: () => { game.interactionMode = 'BuildAppleOrchard'; },
            isActive: game.interactionMode === 'BuildAppleOrchard',
            tooltip: { title: 'Plant Apple Orchard', desc: 'Fruit orchards producing apples (+16 Apples/min) for high food diversity.', cost: { wood: 50 } }
        };
        commandSlots[19] = {
            label: 'Build Brewery [100w]',
            icon: 'sparkles',
            hotkey: 'W',
            onClick: () => { game.interactionMode = 'BuildBrewery'; },
            isActive: game.interactionMode === 'BuildBrewery',
            tooltip: { title: 'Construct Hop Farm & Brewery', desc: 'Brews rich frothy ale (+14 Ale/min) served in castle taverns to skyrocket popularity.', cost: { wood: 100 } }
        };
        commandSlots[20] = {
            label: 'Build Pitch Rig [80w,40s]',
            icon: 'wrench',
            hotkey: 'R',
            onClick: () => { game.interactionMode = 'BuildPitchRig'; },
            isActive: game.interactionMode === 'BuildPitchRig',
            tooltip: { title: 'Construct Pitch Rig', desc: 'Swamp extraction pump extracting raw combustible pitch tar (+12 Pitch/min).', cost: { wood: 80, stone: 40 } }
        };
        commandSlots[21] = {
            label: 'Mount Boiling Oil [80g,40s]',
            icon: 'flame',
            hotkey: 'L',
            onClick: () => { game.interactionMode = 'BuildBoilingOil'; },
            isActive: game.interactionMode === 'BuildBoilingOil',
            tooltip: { title: 'Mount Boiling Oil Cauldron', desc: 'Defensive battlement cauldron pouring searing pitch for 350 fire AoE damage onto besiegers.', cost: { gold: 80, stone: 40 } }
        };
        commandSlots[22] = {
            label: 'Build Drawbridge [100w,50s]',
            icon: 'shield',
            hotkey: 'D',
            onClick: () => { game.interactionMode = 'BuildDrawbridge'; },
            isActive: game.interactionMode === 'BuildDrawbridge',
            tooltip: { title: 'Construct Working Drawbridge', desc: 'Heavy wooden drawbridge spanning water moats that can be raised for lockdown.', cost: { wood: 100, stone: 50 } }
        };
        commandSlots[23] = {
            label: 'Conceal Pitch Trap [40w]',
            icon: 'target',
            hotkey: 'T',
            onClick: () => { game.interactionMode = 'BuildPitchTrap'; },
            isActive: game.interactionMode === 'BuildPitchTrap',
            tooltip: { title: 'Conceal Pitch Tar Trap', desc: 'Hidden tar puddle that explodes into an 18s raging inferno when ignited by fire arrows.', cost: { wood: 40 } }
        };
        commandSlots[24] = {
            label: 'Dig Water Moat [10g]',
            icon: 'droplet',
            hotkey: 'M',
            onClick: () => { game.interactionMode = 'DigMoat'; },
            isActive: game.interactionMode === 'DigMoat',
            tooltip: { title: 'Dig Water Moat Channel', desc: 'Deep water moat trench impassable to ground units and heavy siege engines.', cost: { gold: 10 } }
        };
        commandSlots[25] = {
            label: 'Build Shipyard [250g,150w]',
            icon: 'anchor',
            hotkey: 'B',
            onClick: () => { game.interactionMode = 'BuildShipyard'; },
            isActive: game.interactionMode === 'BuildShipyard',
            tooltip: { title: 'Construct Coastal Shipyard', desc: 'Coastal naval harbor constructed on shorelines. Builds Scout Skiffs, War Galleons, Turtle Ships, Bombardment Cruisers, and provides +30 HP/s Drydock auto-repair aura.', cost: { gold: 250, wood: 150 } }
        };
        commandSlots[26] = {
            label: 'Build Shore Cannon [180g,100w,120s]',
            icon: 'shield',
            hotkey: 'N',
            onClick: () => { game.interactionMode = 'BuildCoastalCannon'; },
            isActive: game.interactionMode === 'BuildCoastalCannon',
            tooltip: { title: 'Construct Coastal Shore Cannon', desc: 'Heavy fortified coastal battery firing Heated Shot (2.5x damage against ships + 4s burn DoT). Anti-ship defensive emplacement.', cost: { gold: 180, wood: 100, stone: 120 } }
        };
        commandSlots[27] = {
            label: 'Build Observer Ward [50g]',
            icon: 'eye',
            hotkey: 'O',
            onClick: () => { game.interactionMode = 'BuildObserverWard'; },
            isActive: game.interactionMode === 'BuildObserverWard',
            tooltip: { title: 'Deploy Observer Ward', desc: 'Places an Observer Ward that grants a 300px passive vision radius for 3 minutes. Displays as a green eye on the minimap and permanently explores discovered terrain.', cost: { gold: 50 } }
        };

        // In TD Mode: 4 Elemental Spire Build Buttons
        if (TowerDefenseState.isTDMode) {
            commandSlots[0] = {
                label: 'Build Fire Spire [100g]',
                icon: 'flame',
                hotkey: '1',
                onClick: () => { game.interactionMode = 'BuildFireSpire'; },
                isActive: game.interactionMode === 'BuildFireSpire',
                disabled: game.goldOf(game.localPlayerIndex) < 100,
                tooltip: { title: 'Build Fire Spire', desc: 'Tier 1 Fire Tower with rapid fireballs and burning DoT.', cost: { gold: 100 } }
            };
            commandSlots[1] = {
                label: 'Build Frost Spire [100g]',
                icon: 'snowflake',
                hotkey: '2',
                onClick: () => { game.interactionMode = 'BuildFrostSpire'; },
                isActive: game.interactionMode === 'BuildFrostSpire',
                disabled: game.goldOf(game.localPlayerIndex) < 100,
                tooltip: { title: 'Build Frost Spire', desc: 'Tier 1 Frost Tower chilling creeps with 40% AoE slow.', cost: { gold: 100 } }
            };
            commandSlots[2] = {
                label: 'Build Shock Spire [100g]',
                icon: 'zap',
                hotkey: '3',
                onClick: () => { game.interactionMode = 'BuildShockSpire'; },
                isActive: game.interactionMode === 'BuildShockSpire',
                disabled: game.goldOf(game.localPlayerIndex) < 100,
                tooltip: { title: 'Build Shock Spire', desc: 'Tier 1 Shock Tower with chain lightning jumping to 4 creeps.', cost: { gold: 100 } }
            };
            commandSlots[3] = {
                label: 'Build Earth Spire [100g]',
                icon: 'trees',
                hotkey: '4',
                onClick: () => { game.interactionMode = 'BuildEarthSpire'; },
                isActive: game.interactionMode === 'BuildEarthSpire',
                disabled: game.goldOf(game.localPlayerIndex) < 100,
                tooltip: { title: 'Build Earth Spire', desc: 'Tier 1 Earth Tower with ballistic poison sludge impact.', cost: { gold: 100 } }
            };
        }
    }
}
