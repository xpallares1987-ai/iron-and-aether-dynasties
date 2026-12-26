import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import {
    ActiveEntities, Masks, UnitType, ComponentMask, Selected,
    FortificationState, Garrison, StatusEffects
} from '../../ecs/Components';

export function isBaseStructureType(primaryType: number): boolean {
    return (
        primaryType === 5 || primaryType === 75 || primaryType === 76 ||
        primaryType === 77 || primaryType === 78 || primaryType === 79 ||
        primaryType === 80 || primaryType === 81 || primaryType === 10 ||
        primaryType === 7 || primaryType === 4 || primaryType === 22 ||
        primaryType === 23 || primaryType === 45 || primaryType === 46 ||
        primaryType === 72 || primaryType === 73 || primaryType === 74 ||
        primaryType === 68 || primaryType === 69 || primaryType === 70 ||
        primaryType === 71 || primaryType === 29 || primaryType === 32 ||
        primaryType === 11 || primaryType === 30 || primaryType === 31 ||
        primaryType === 9
    );
}

export class BuildingCommands {
    public static buildBaseStructureCommands(
        game: Game,
        primaryType: number,
        selection: number[],
        commandSlots: (CommandDef | null)[],
        selectionName: HTMLElement,
        updateUI: () => void,
        openDoctrineModal: () => void
    ) {
        if (primaryType === 5 || primaryType === 75 || primaryType === 76 || primaryType === 77 || primaryType === 78 || primaryType === 79 || primaryType === 80 || primaryType === 81 || primaryType === 10) { // Town Hall / Keep / Castle / Fortress / Citadel / Ancients
                    const isOrc = game.localFaction === 'Orcs';
                    const isU = game.localFaction === 'Undead';
                    const isNE = game.localFaction === 'NightElves';
                    const isT3 = primaryType === 10 || primaryType === 77 || primaryType === 79 || primaryType === 81;
                    const isT2 = primaryType === 75 || primaryType === 76 || primaryType === 78 || primaryType === 80;
                    const isT1 = primaryType === 5;
                    const tierNum = isT3 ? 3 : (isT2 ? 2 : 1);
        
                    let title: string;
                    if (isNE) title = isT3 ? 'Evergrove Crown' : (isT2 ? 'Elder Bough' : 'Tree of Life');
                    else if (isU) title = isT3 ? 'Ebon Sepulchre' : (isT2 ? 'Ossuary Halls' : 'Necropolis');
                    else if (isOrc) title = isT3 ? 'Fortress' : (isT2 ? 'Stronghold' : 'Great Hall');
                    else title = isT3 ? 'Castle' : (isT2 ? 'Keep' : 'Town Hall');
        
                    const newName = `<i data-lucide="${isT3 ? 'shield-alert' : (isT2 ? 'shield' : 'home')}" style="margin-right: 5px;"></i> ${title} (Tier ${tierNum})`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
        
                    // Slot 0: Train Worker
                    commandSlots[0] = { 
                        label: isNE ? 'Wisp [60g]' : (isU ? 'Ritualist [75g]' : (isOrc ? 'Laborer [75g]' : 'Worker [75g]')), 
                        icon: 'pickaxe', 
                        hotkey: 'Q', 
                        onClick: () => { game.spawnMode = 'Worker'; }, 
                        isActive: game.spawnMode === 'Worker', 
                        tooltip: { title: isNE ? 'Wisp' : (isU ? 'Ritualist' : (isOrc ? 'Laborer' : 'Worker')), desc: 'Gathers resources and constructs structures.', cost: { gold: 75, food: 20 } } 
                    };
        
                    // Slot 1: Town Hall Upgrade / Tier 3 Mastered
                    if (isT1) {
                        const nextName = isNE ? 'Elder Bough' : (isU ? 'Ossuary Halls' : (isOrc ? 'Stronghold' : 'Keep'));
                        commandSlots[1] = { 
                            label: `Upgrade: ${nextName} [220g,160w]`, 
                            icon: 'hammer', 
                            hotkey: 'U', 
                            onClick: () => { game.spawnMode = 'TownHallTier2'; }, 
                            isActive: game.spawnMode === 'TownHallTier2',
                            tooltip: { title: `Upgrade to ${nextName} (Tier 2)`, desc: 'Upgrades Town Hall to Tier 2, unlocking Spellcasters, Heavy Cavalry, Siege Workshops, Air Wings, and Tier 2 Tech.', cost: { gold: 220, wood: 160 } } 
                        };
                    } else if (isT2) {
                        const nextName = isNE ? 'Evergrove Crown' : (isU ? 'Ebon Sepulchre' : (isOrc ? 'Fortress' : 'Castle'));
                        commandSlots[1] = { 
                            label: `Upgrade: ${nextName} [350g,250w,100s]`, 
                            icon: 'crown', 
                            hotkey: 'U', 
                            onClick: () => { game.spawnMode = 'TownHallTier3'; }, 
                            isActive: game.spawnMode === 'TownHallTier3',
                            tooltip: { title: `Upgrade to ${nextName} (Tier 3)`, desc: 'Upgrades Town Hall to Tier 3 (Max), unlocking Capital Warships, Rime Drakes/Twinmaws/Stormwings, Magic Towers, and Ultimate Faction Auras.', cost: { gold: 350, wood: 250, stone: 100 } } 
                        };
                    } else {
                        const perkName = isNE ? 'Wellspring Aura (+12 HP/s)' : (isU ? 'Blight Surge (+15 HP/s)' : (isOrc ? 'War Drums (+15% Atk Spd)' : 'Fortified Walls (+10% HP)'));
                        commandSlots[1] = { 
                            label: `Tier 3 Mastered`, 
                            icon: 'shield-alert', 
                            hotkey: '', 
                            disabled: true, 
                            onClick: () => {}, 
                            tooltip: { title: `${title} (Tier 3 Max)`, desc: `Active Faction Perk: ${perkName} emanates in a wide radius around your citadel.` } 
                        };
                    }
        
                    // Slot 2 / 3: Faction Unique Abilities
                    if (isNE) {
                        const selId = selection[0] || -1;
                        const isUprooted = selId !== -1 && StatusEffects.uprooted[selId] === 1;
                        commandSlots[2] = { 
                            label: isUprooted ? 'Root Tree' : 'Uproot (Melee Behemoth)', 
                            icon: 'trees', 
                            hotkey: 'R', 
                            onClick: () => { if (selId !== -1) game.requestUiAction('toggleTreeRoot', { actor: selId }); }, 
                            isActive: isUprooted,
                            tooltip: { title: isUprooted ? 'Root Tree' : 'Uproot Ancient Tree', desc: isUprooted ? 'Anchor roots back into the ground.' : 'Uproots the Ancient Tree to walk and crush enemy units with massive melee damage.' } 
                        };
                    } else if (!isOrc && !isU) { // Humans
                        commandSlots[2] = { 
                            label: 'Call to Arms (Militia)', 
                            icon: 'swords', 
                            hotkey: 'C', 
                            onClick: () => { game.requestUiAction('callToArms', { actor: selection[0] }); }, 
                            tooltip: { title: 'Call to Arms', desc: 'Arms all nearby Workers with swords & shields, temporarily transforming them into combat Militia for 45s.' } 
                        };
                        commandSlots[3] = { 
                            label: 'Return to Work', 
                            icon: 'pickaxe', 
                            hotkey: 'W', 
                            onClick: () => { game.requestUiAction('returnToWork', { actor: selection[0] }); }, 
                            tooltip: { title: 'Return to Work', desc: 'Disbands Militia back into productive resource-gathering Workers.' } 
                        };
                    }
        
                    if ((isT2 || game.getTownHallTier(game.localPlayerIndex) >= 2) && !game.playerDoctrine) {
                        commandSlots[4] = { 
                            label: 'Consecrate Doctrine', 
                            icon: 'crown', 
                            hotkey: 'D', 
                            onClick: () => { openDoctrineModal(); }, 
                            tooltip: { title: 'Consecrate Faction Tech Doctrine', desc: 'Select your Tier 2 strategic sub-branch specialization to unlock exclusive elite units and global combat passives.' } 
                        };
                    }
                } else if (primaryType === 7) { // Barracks
                    const isOrc = game.localFaction === 'Orcs';
                    const isU = game.localFaction === 'Undead';
                    const newName = `<i data-lucide="home" style="margin-right: 5px;"></i> ${isU ? 'Crypt' : (isOrc ? 'War Mill' : 'Barracks')}`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    commandSlots[0] = { label: isU ? 'Skeleton' : (isOrc ? 'Grunt' : 'Fighter'), icon: 'sword', hotkey: 'Q', onClick: () => { game.spawnMode = 'Fighter'; }, isActive: game.spawnMode === 'Fighter', tooltip: { title: isU ? 'Skeleton' : (isOrc ? 'Grunt' : 'Fighter'), desc: isU ? 'Fragile but cheap melee unit.' : (isOrc ? 'Brutal Orc melee fighter.' : 'Basic melee combat unit.'), cost: { food: isU ? 10 : (isOrc ? 25 : 15) } } };
                    commandSlots[1] = { label: isU ? 'Skel Archer' : (isOrc ? 'Troll Spear' : 'Archer'), icon: 'target', hotkey: 'W', onClick: () => { game.spawnMode = 'Archer'; }, isActive: game.spawnMode === 'Archer', tooltip: { title: isU ? 'Skeleton Archer' : (isOrc ? 'Troll Spear' : 'Archer'), desc: isU ? 'Undead ranged skeleton.' : (isOrc ? 'Hurls deadly spears.' : 'Basic ranged unit.'), cost: { food: isU ? 20 : (isOrc ? 35 : 25) } } };
                    const currentTier = game.getTownHallTier(game.localPlayerIndex);
                    const reqT2 = currentTier < 2;
                    commandSlots[2] = { label: reqT2 ? 'Req Tier 2' : (isU ? 'Bone Dragon' : (isOrc ? 'Wolf Rider' : 'Cavalry')), icon: 'target', hotkey: 'E', onClick: () => { game.spawnMode = 'Cavalry'; }, isActive: game.spawnMode === 'Cavalry', disabled: reqT2, tooltip: { title: isU ? 'Bone Dragon' : (isOrc ? 'Wolf Rider' : 'Cavalry'), desc: reqT2 ? 'Requires Tier 2 Town Hall (Keep / Stronghold / Halls of the Dead / Tree of Ages)' : 'Fast mounted/flying unit.', cost: { food: isU ? 50 : (isOrc ? 60 : 40) } } };
                    commandSlots[3] = { label: isU ? 'Necromancer' : (isOrc ? 'Shaman' : 'Healer'), icon: 'shield', hotkey: 'A', onClick: () => { game.spawnMode = 'Healer'; }, isActive: game.spawnMode === 'Healer', tooltip: { title: isU ? 'Necromancer' : (isOrc ? 'Shaman' : 'Healer'), desc: 'Support/magic unit.', cost: { food: isU ? 50 : (isOrc ? 50 : 40), gold: isU ? 30 : (isOrc ? 15 : 10) } } };
                    const reqBs = !game.hasBuilding(9, game.localPlayerIndex);
                    commandSlots[4] = { label: reqBs ? 'Req Blacksmith' : (isU ? 'Zombie' : (isOrc ? 'Ogre Bruiser' : 'Pikeman')), icon: 'sword', hotkey: 'S', onClick: () => { game.spawnMode = 'Pikeman'; }, isActive: game.spawnMode === 'Pikeman', disabled: reqBs, tooltip: { title: isU ? 'Zombie' : (isOrc ? 'Ogre Bruiser' : 'Pikeman'), desc: isU ? 'Slow, durable tank.' : (isOrc ? 'Massive tank unit.' : 'Anti-melee unit.'), cost: { food: isU ? 25 : (isOrc ? 30 : 15), wood: isU ? 0 : (isOrc ? 20 : 10) } } };
        
                    if (game.playerDoctrine === 'ScarletCrusade') {
                        commandSlots[5] = { label: 'Dawnfire Inquisitor [160g,40w]', icon: 'flame', hotkey: 'Z', onClick: () => { game.spawnMode = 'ScarletInquisitor'; }, isActive: game.spawnMode === 'ScarletInquisitor', tooltip: { title: 'Dawnfire Inquisitor', desc: 'Zealous holy paladin with Holy Pyre Cleave & Purge Heresy silence.', cost: { gold: 160, wood: 40 } } };
                    } else if (game.playerDoctrine === 'KirinTor') {
                        commandSlots[5] = { label: 'Arcane Golem [200g,60w,40s]', icon: 'zap', hotkey: 'Z', onClick: () => { game.spawnMode = 'ArcaneGolem'; }, isActive: game.spawnMode === 'ArcaneGolem', tooltip: { title: 'Arcane Golem', desc: 'Magical construct with Spell Reflection Shield & Arcane Pulsar stun.', cost: { gold: 200, wood: 60, stone: 40 } } };
                    } else if (game.playerDoctrine === 'IronHorde') {
                        commandSlots[5] = { label: 'Iron Juggernaut [180g,60w]', icon: 'hammer', hotkey: 'Z', onClick: () => { game.spawnMode = 'IronJuggernaut'; }, isActive: game.spawnMode === 'IronJuggernaut', tooltip: { title: 'Iron Juggernaut Commando', desc: 'Armored steam shock trooper with Flamethrower Barrage.', cost: { gold: 180, wood: 60, stone: 30 } } };
                    } else if (game.playerDoctrine === 'Shadowmoon') {
                        commandSlots[5] = { label: 'Void Soul-Eater [150g,50w]', icon: 'moon', hotkey: 'Z', onClick: () => { game.spawnMode = 'VoidSoulEater'; }, isActive: game.spawnMode === 'VoidSoulEater', tooltip: { title: 'Void Soul-Eater', desc: 'Dark warlock with Soul Drain & Nether Nova fear.', cost: { gold: 150, wood: 50 } } };
                    } else if (game.playerDoctrine === 'CultOfTheDamned') {
                        commandSlots[5] = { label: 'Plague Fleshhulk [190g,70w]', icon: 'skull', hotkey: 'Z', onClick: () => { game.spawnMode = 'PlagueFleshhulk'; }, isActive: game.spawnMode === 'PlagueFleshhulk', tooltip: { title: 'Plague Fleshhulk', desc: 'Toxic mutant throwing bile barrels.', cost: { gold: 190, wood: 70 } } };
                    } else if (game.playerDoctrine === 'DreadlordCovenant') {
                        commandSlots[5] = { label: 'Dread Knight [220g,50w]', icon: 'shield-alert', hotkey: 'Z', onClick: () => { game.spawnMode = 'DreadKnight'; }, isActive: game.spawnMode === 'DreadKnight', tooltip: { title: 'Dread Knight', desc: 'Armored winged heavy cavalry with Chaos Cleave & Dark Slumber.', cost: { gold: 220, wood: 50 } } };
                    } else if (game.playerDoctrine === 'DruidicConclave') {
                        commandSlots[5] = { label: 'Druid of the Wild [170g,50w]', icon: 'trees', hotkey: 'Z', onClick: () => { game.spawnMode = 'DruidOfTheWild'; }, isActive: game.spawnMode === 'DruidOfTheWild', tooltip: { title: 'Druid of the Wild', desc: 'Shapeshifting druid with Rejuvenation & Bear Form.', cost: { gold: 170, wood: 50 } } };
                    } else if (game.playerDoctrine === 'ShadowWardens') {
                        commandSlots[5] = { label: 'Shadow Warden [180g,40w]', icon: 'swords', hotkey: 'Z', onClick: () => { game.spawnMode = 'ShadowWarden'; }, isActive: game.spawnMode === 'ShadowWarden', tooltip: { title: 'Shadow Warden', desc: 'Dual-chakram assassin with Fan of Knives & Shadow Blink.', cost: { gold: 180, wood: 40 } } };
                    }
        
                    // Company of Heroes-Style 2-Man Crew-Served Heavy Weapons
                    commandSlots[6] = { label: 'Heavy Mortar [180g,80w]', icon: 'target', hotkey: 'V', onClick: () => { game.spawnMode = 'HeavyMortarTeam'; }, isActive: game.spawnMode === 'HeavyMortarTeam', tooltip: { title: 'Heavy Mortar Team', desc: '2-man indirect artillery creating blast craters and smoke screens.', cost: { gold: 180, wood: 80 } } };
                    commandSlots[7] = { label: 'Gatling HMG [200g,100w]', icon: 'crosshair', hotkey: 'B', onClick: () => { game.spawnMode = 'GatlingHMGTeam'; }, isActive: game.spawnMode === 'GatlingHMGTeam', tooltip: { title: 'Gatling HMG Team', desc: 'High-rate-of-fire heavy machine gun rapidly suppressing and pinning squads.', cost: { gold: 200, wood: 100 } } };
                    commandSlots[8] = { label: 'Anti-Armor [220g,120s]', icon: 'shield-alert', hotkey: 'N', onClick: () => { game.spawnMode = 'AntiArmorCannonTeam'; }, isActive: game.spawnMode === 'AntiArmorCannonTeam', tooltip: { title: 'Anti-Armor Cannon Team', desc: 'High-velocity direct kinetic armor-shredding artillery.', cost: { gold: 220, stone: 120 } } };
                } else if (primaryType === 4 || primaryType === 22 || primaryType === 23 || primaryType === 45) { // Tower
                    let name = game.localFaction === 'Orcs' ? "Watch Tower" : "Tower";
                    let icon = "shield";
                    if (primaryType === 22) { name = "Cannon Tower"; icon = "target"; }
                    else if (primaryType === 23) { name = "Magic Tower"; icon = "zap"; }
                    else if (primaryType === 45) { name = "Guard Tower"; icon = "shield"; }
                    
                    const newName = `<i data-lucide="${icon}" style="margin-right: 5px;"></i> ${name}`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
        
                    let towerId = -1;
                    const activeCount = ActiveEntities.count;
                    const activeDense = ActiveEntities.dense;
                    for (let k = 0; k < activeCount; k++) {
                        const i = activeDense[k];
                        if ((Masks[i] & ComponentMask.Selected) !== 0 && (Masks[i] & ComponentMask.UnitType) !== 0) {
                            if (Selected[i] === 1 && (UnitType[i] === 4 || UnitType[i] === 22 || UnitType[i] === 23 || UnitType[i] === 45)) towerId = i;
                        }
                    }
                    if (primaryType === 4) {
                        const reqBs = !game.hasBuilding(9, game.localPlayerIndex);
                        commandSlots[0] = { label: reqBs ? 'Req Blacksmith' : 'Upgrade Cannon (100g,50w,50s)', icon: 'target', hotkey: 'Q', onClick: () => { game.requestTowerUpgrade(towerId, 'CannonTower'); }, disabled: reqBs };
                        const currentTier = game.getTownHallTier(game.localPlayerIndex);
                        const reqT3 = currentTier < 3;
                        commandSlots[1] = { label: reqT3 ? 'Req Tier 3' : 'Upgrade Magic (150g,100s)', icon: 'zap', hotkey: 'W', onClick: () => { game.requestTowerUpgrade(towerId, 'MagicTower'); }, disabled: reqT3, tooltip: { title: 'Magic Tower', desc: reqT3 ? 'Requires Tier 3 Town Hall' : 'Fires piercing magical rays.' } };
                        commandSlots[2] = { label: 'Upgrade Guard (100g,120w)', icon: 'shield', hotkey: 'E', onClick: () => { game.requestTowerUpgrade(towerId, 'GuardTower'); } };
                        commandSlots[3] = { label: 'Upgrade Flak (120g,80w,40s)', icon: 'shield-alert', hotkey: 'R', onClick: () => { game.requestTowerUpgrade(towerId, 'Flak'); updateUI(); }, tooltip: { title: 'Anti-Air Flak Cannon', desc: 'Heavy anti-aircraft turret firing high-velocity shrapnel shells (+100% vs flyers) and leaving lingering black smoke clouds.' } };
                        commandSlots[4] = { label: 'Unload All (U)', icon: 'log-out', hotkey: 'U', onClick: () => { game.requestUngarrison(towerId); } };
                    } else {
                        commandSlots[0] = { label: 'Unload All (U)', icon: 'log-out', hotkey: 'U', onClick: () => { game.requestUngarrison(towerId); } };
                    }
                } else if (primaryType === 46 || primaryType === 72 || primaryType === 73 || primaryType === 74) { // Shipyard / Faction Dock
                    const dockNames: Record<number, string> = { 46: 'Shipyard', 72: 'Cursed Dock', 73: 'Orc Shipyard', 74: 'Elven Anchorage' };
                    const newName = `<i data-lucide="anchor" style="margin-right: 5px;"></i> ${dockNames[primaryType] || 'Naval Dock'}`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    
                    const currentTier = game.getTownHallTier(game.localPlayerIndex);
                    const reqT3 = currentTier < 3;
        
                    commandSlots[0] = { 
                        label: 'Scout Skiff [100g,100w]', 
                        icon: 'anchor', 
                        hotkey: 'Q', 
                        onClick: () => { game.spawnMode = 'ScoutSkiff'; }, 
                        isActive: game.spawnMode === 'ScoutSkiff', 
                        tooltip: { title: 'Swift Scout Skiff (Tier 1)', desc: 'Fast light raider equipped with bow swivel gun & sea-mine dispenser.', cost: { gold: 100, wood: 100 } } 
                    };
                    commandSlots[1] = { 
                        label: 'War Galleon [240g,240w,60s]', 
                        icon: 'shield', 
                        hotkey: 'W', 
                        onClick: () => { game.spawnMode = 'WarGalleon'; }, 
                        isActive: game.spawnMode === 'WarGalleon', 
                        tooltip: { title: 'War Galleon (Tier 2)', desc: 'Main battle line warship with port & starboard broadside cannons.', cost: { gold: 240, wood: 240, stone: 60 } } 
                    };
                    commandSlots[2] = { 
                        label: 'Landing Galleon [120g,160w]', 
                        icon: 'wind', 
                        hotkey: 'E', 
                        onClick: () => { game.spawnMode = 'LandingGalleon'; }, 
                        isActive: game.spawnMode === 'LandingGalleon', 
                        tooltip: { title: 'Amphibious Landing Craft (Tier 2)', desc: 'Carries up to 10 ground units with assault beach ramp.', cost: { gold: 120, wood: 160, stone: 20 } } 
                    };
                    commandSlots[3] = { 
                        label: 'Bombard Galleass [280g,200w,100s]', 
                        icon: 'target', 
                        hotkey: 'R', 
                        onClick: () => { game.spawnMode = 'BombardGalleass'; }, 
                        isActive: game.spawnMode === 'BombardGalleass', 
                        tooltip: { title: 'Bombard Galleass (Tier 3)', desc: 'Long-range mortar siege vessel for heavy coastal bombardment (420px).', cost: { gold: 280, wood: 200, stone: 100 } } 
                    };
                    commandSlots[4] = { 
                        label: reqT3 ? 'Req Tier 3' : 'Faction Flagship [500g,450w,200s]', 
                        icon: 'crown', 
                        hotkey: 'T', 
                        disabled: reqT3,
                        onClick: () => { game.spawnMode = 'FactionFlagship'; }, 
                        isActive: game.spawnMode === 'FactionFlagship', 
                        tooltip: { title: '👑 Legendary Faction Flagship (Tier 4)', desc: reqT3 ? 'Requires Tier 3 Capital Fortress' : 'Colossal armada flagship with active flagship ultimate abilities & heavy broadsides.', cost: { gold: 500, wood: 450, stone: 200 } } 
                    };
                } else if (primaryType === 68 || primaryType === 69 || primaryType === 70 || primaryType === 71) { // Aviary / Bestiary / Boneyard / AncientOfWind
                    const airNames: Record<number, string> = { 68: 'Stormwing Eyrie', 69: 'Bestiary', 70: 'Boneyard', 71: 'Galewood Roost' };
                    const newName = `<i data-lucide="wind" style="margin-right: 5px;"></i> ${airNames[primaryType] || 'Aviary'}`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
        
                    const currentTier = game.getTownHallTier(game.localPlayerIndex);
                    const reqT3 = currentTier < 3;
        
                    if (primaryType === 68) { // Aviary (Iron Concord)
                        commandSlots[0] = { label: reqT3 ? 'Req Tier 3' : 'Stormwing Rider [280g,100w]', icon: 'target', hotkey: 'Q', onClick: () => { game.spawnMode = 'Stormwing'; }, isActive: game.spawnMode === 'Stormwing', disabled: reqT3, tooltip: { title: 'Stormwing Rider', desc: reqT3 ? 'Requires Castle (Tier 3)' : 'Elite aerial knight with Stormhammer chain lightning.', cost: { gold: 280, wood: 100 } } };
                        commandSlots[1] = { label: 'Aether Skiff [100g,60w]', icon: 'crosshair', hotkey: 'W', onClick: () => { game.spawnMode = 'AetherSkiff'; }, isActive: game.spawnMode === 'AetherSkiff', tooltip: { title: 'Aether Skiff', desc: 'Anti-air Gyrocopter with Flak Cannons & True Sight.', cost: { gold: 100, wood: 60 } } };
                    } else if (primaryType === 69) { // Bestiary (Ashen Clans)
                        commandSlots[0] = { label: 'Ashwing Rider [260g,80w]', icon: 'target', hotkey: 'Q', onClick: () => { game.spawnMode = 'AshwingRider'; }, isActive: game.spawnMode === 'AshwingRider', tooltip: { title: 'Ashwing Rider', desc: 'Orc flying raider with Envenomed Poison Spears (DOT + slow).', cost: { gold: 260, wood: 80 } } };
                    } else if (primaryType === 70) { // Boneyard (Pale Dominion)
                        commandSlots[0] = { label: 'Stoneshrike [180g,50w]', icon: 'crosshair', hotkey: 'Q', onClick: () => { game.spawnMode = 'Stoneshrike'; }, isActive: game.spawnMode === 'Stoneshrike', tooltip: { title: 'Stoneshrike', desc: 'Fast air-to-air shredder. Stone Form: land & regen HP.', cost: { gold: 180, wood: 50 } } };
                        commandSlots[1] = { label: reqT3 ? 'Req Tier 3' : 'Rime Drake [400g,150w]', icon: 'target', hotkey: 'W', onClick: () => { game.spawnMode = 'RimeDrake'; }, isActive: game.spawnMode === 'RimeDrake', disabled: reqT3, tooltip: { title: 'Rime Drake', desc: reqT3 ? 'Requires Black Citadel (Tier 3)' : 'Undead flying siege. Freezing Breath freezes buildings.', cost: { gold: 400, wood: 150 } } };
                    } else if (primaryType === 71) { // Galewood Roost (Verdant Wardens)
                        commandSlots[0] = { label: 'Thornwing Rider [240g,80w]', icon: 'crosshair', hotkey: 'Q', onClick: () => { game.spawnMode = 'ThornwingRider'; }, isActive: game.spawnMode === 'ThornwingRider', tooltip: { title: 'Thornwing Rider', desc: 'Verdant Wardens flying interceptor with Air Superiority.', cost: { gold: 240, wood: 80 } } };
                        commandSlots[1] = { label: reqT3 ? 'Req Tier 3' : 'Twinmaw [380g,120w]', icon: 'target', hotkey: 'W', onClick: () => { game.spawnMode = 'Twinmaw'; }, isActive: game.spawnMode === 'Twinmaw', disabled: reqT3, tooltip: { title: 'Twinmaw', desc: reqT3 ? 'Requires Tree of Eternity (Tier 3)' : 'Flying siege beast with Corrosive Acid Breath (2x vs buildings).', cost: { gold: 380, wood: 120 } } };
                    }
        
                    commandSlots[2] = { 
                        label: reqT3 ? 'Req Tier 3' : 'Sky Citadel [300g,250w,100s]', 
                        icon: 'crown', 
                        hotkey: 'C', 
                        onClick: () => { game.spawnMode = 'SkyCitadel'; }, 
                        isActive: game.spawnMode === 'SkyCitadel', 
                        disabled: reqT3, 
                        tooltip: { title: 'Floating Sky Citadel', desc: reqT3 ? 'Requires Tier 3 Town Hall' : 'Colossal 2500 HP flying dreadnought with onboard aero-repair dock and paratrooper drops.', cost: { gold: 300, wood: 250, stone: 100 } } 
                    };
                } else if (primaryType === 29) { // Siege Workshop
                    const isOrc = game.localFaction === 'Orcs';
                    const isU = game.localFaction === 'Undead';
                    const newName = `<i data-lucide="hammer" style="margin-right: 5px;"></i> ${isU ? 'Slaughterhouse' : 'Siege Workshop'}`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    
                    let wsId = -1;
                    const activeCount = ActiveEntities.count;
                    const activeDense = ActiveEntities.dense;
                    for (let k = 0; k < activeCount; k++) {
                        const i = activeDense[k];
                        if (Selected[i] === 1 && UnitType[i] === 29) wsId = i;
                    }
        
                    commandSlots[0] = { label: isU ? 'Carrion Cart' : (isOrc ? 'Demolisher' : 'Catapult'), icon: 'target', hotkey: 'Q', onClick: () => { game.spawnMode = 'Catapult'; }, isActive: game.spawnMode === 'Catapult', tooltip: { title: isU ? 'Carrion Cart' : (isOrc ? 'Demolisher' : 'Catapult'), desc: 'Long range siege weapon.', cost: { gold: isOrc ? 150 : (isU ? 120 : 100), wood: isOrc ? 200 : (isU ? 200 : 150), stone: 50 } } };
                    commandSlots[1] = { label: 'Battering Ram', icon: 'target', hotkey: 'W', onClick: () => { game.spawnMode = 'BatteringRam'; }, isActive: game.spawnMode === 'BatteringRam', tooltip: { title: 'Battering Ram', desc: 'Heavy siege weapon for destroying buildings.', cost: { gold: 150, wood: 300 } } };
                    commandSlots[2] = { label: 'Air Transport [180g,120w]', icon: 'wind', hotkey: 'E', onClick: () => { game.spawnMode = 'AirTransport'; }, isActive: game.spawnMode === 'AirTransport', tooltip: { title: 'Air Transport (Zeppelin)', desc: 'Flying dropship that carries up to 6 units over any terrain.', cost: { gold: 180, wood: 120 } } };
                    commandSlots[3] = { label: game.techOf(game.localPlayerIndex).Gunpowder ? 'Gunpowder (Researched)' : 'Gunpowder [200g,150w]', icon: 'flame', hotkey: 'R', onClick: () => { if (!game.techOf(game.localPlayerIndex).Gunpowder) game.requestResearch('Gunpowder', wsId); }, isActive: game.techOf(game.localPlayerIndex).Gunpowder, tooltip: { title: 'Gunpowder Mastery', desc: '+35% damage and expanded blast radius for Catapults, Cannon Towers, and Battleships.' } };
                    commandSlots[4] = { label: 'Siege Tower [200g,150w]', icon: 'shield', hotkey: 'T', onClick: () => { game.spawnMode = 'SiegeTower'; }, isActive: game.spawnMode === 'SiegeTower', tooltip: { title: 'Construct Siege Tower', desc: 'Heavy mobile fortification that carries 6 troops and docks an assault ramp atop enemy walls.', cost: { gold: 200, wood: 150 } } };
                    commandSlots[5] = { label: 'Carpet Bomber [180g,140w]', icon: 'flame', hotkey: 'B', onClick: () => { game.spawnMode = 'CarpetBomber'; }, isActive: game.spawnMode === 'CarpetBomber', tooltip: { title: 'Gearling Carpet Bomber', desc: 'Heavy twin-rotor airship that performs devastating linear 5-bomb airstrikes.', cost: { gold: 180, wood: 140 } } };
                    commandSlots[6] = { label: 'Tunnel Borer [220g,160w,80s]', icon: 'pickaxe', hotkey: 'D', onClick: () => { game.spawnMode = 'TunnelBorer'; }, isActive: game.spawnMode === 'TunnelBorer', tooltip: { title: 'Dwarven Tunnel-Borer', desc: 'Heavy subterranean drill unit. Can burrow underground, excavate 2-way Transit Tubes, and grind structures with 180 siege DPS.', cost: { gold: 220, wood: 160, stone: 80 } } };
                } else if (primaryType === 32) { // Gate
                    const gId = selection[0];
                    const gState = FortificationState.gateState[gId];
                    const stateLabel = gState === 2 ? 'Barred / Locked (+50% Armor)' : (gState === 1 ? 'Force Open' : 'Auto (Smart)');
                    const newName = `<i data-lucide="door-open" style="margin-right: 5px;"></i> Gate [${stateLabel}]`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    
                    commandSlots[0] = { 
                        label: 'Auto (Smart)', 
                        icon: 'door-open', 
                        hotkey: 'Q', 
                        onClick: () => { 
                            game.requestUiAction('setGateState', { actor: gId, value: 0 }); 
                            updateUI();
                        }, 
                        isActive: gState === 0, 
                        tooltip: { title: 'Smart Auto-Gate', desc: 'Automatically opens for approaching allies and locks against enemies.' } 
                    };
                    commandSlots[1] = { 
                        label: 'Force Open', 
                        icon: 'door-open', 
                        hotkey: 'W', 
                        onClick: () => { 
                            game.requestUiAction('setGateState', { actor: gId, value: 1 }); 
                            updateUI();
                        }, 
                        isActive: gState === 1, 
                        tooltip: { title: 'Force Open', desc: 'Locks gate open for rapid uninterrupted troop flow.' } 
                    };
                    commandSlots[2] = { 
                        label: 'Bar / Lock Gate', 
                        icon: 'lock', 
                        hotkey: 'E', 
                        onClick: () => { 
                            game.requestUiAction('setGateState', { actor: gId, value: 2 }); 
                            updateUI();
                        }, 
                        isActive: gState === 2, 
                        tooltip: { title: 'Barred Iron Gate', desc: 'Lock the heavy iron portcullis. Grants +50% armor resistance against enemy assaults.' } 
                    };
                } else if (primaryType === 11) { // Wall
                    const wId = selection[0];
                    const garrison = Garrison.get(wId) || [];
                    const newName = `<i data-lucide="shield" style="margin-right: 5px;"></i> Stone Wall [Parapet: ${garrison.length}/2]`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    
                    commandSlots[0] = {
                        label: `Dismount Archers (${garrison.length})`,
                        icon: 'log-out',
                        hotkey: 'U',
                        disabled: garrison.length === 0,
                        onClick: () => {
                            game.requestUiAction('dismountWall', { actor: wId });
                            updateUI();
                        },
                        tooltip: { title: 'Dismount Wall Parapets', desc: 'Unload garrisoned archers back to ground level.' }
                    };
                } else if (primaryType === 30) { // Lumber Mill
                    const newName = `<i data-lucide="trees" style="margin-right: 5px;"></i> Lumber Mill`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    
                    let lmId = -1;
                    const activeCount = ActiveEntities.count;
                    const activeDense = ActiveEntities.dense;
                    for (let k = 0; k < activeCount; k++) {
                        const i = activeDense[k];
                        if (Selected[i] === 1 && UnitType[i] === 30) lmId = i;
                    }
        
                    commandSlots[0] = { label: game.techOf(game.localPlayerIndex).ImprovedHarvesting ? 'Harvesting (Researched)' : 'Imp. Harvesting [150g,80w]', icon: 'trees', hotkey: 'Q', onClick: () => { if (!game.techOf(game.localPlayerIndex).ImprovedHarvesting) game.requestResearch('ImprovedHarvesting', lmId); }, isActive: game.techOf(game.localPlayerIndex).ImprovedHarvesting, tooltip: { title: 'Improved Harvesting', desc: 'Workers gather +5 wood/gold per trip and carry +5 capacity.' } };
                    commandSlots[1] = { label: game.techOf(game.localPlayerIndex).ReinforcedMasonry ? 'Masonry (Researched)' : 'Reinforced Masonry [180g,140w]', icon: 'hammer', hotkey: 'W', onClick: () => { if (!game.techOf(game.localPlayerIndex).ReinforcedMasonry) game.requestResearch('ReinforcedMasonry', lmId); }, isActive: game.techOf(game.localPlayerIndex).ReinforcedMasonry, tooltip: { title: 'Reinforced Masonry', desc: '+400 HP to all buildings, walls, and towers.' } };
                    commandSlots[2] = { label: game.techOf(game.localPlayerIndex).SpikedBarricades ? 'Spikes (Researched)' : 'Spiked Barricades [120g,100w]', icon: 'shield-alert', hotkey: 'E', onClick: () => { if (!game.techOf(game.localPlayerIndex).SpikedBarricades) game.requestResearch('SpikedBarricades', lmId); }, isActive: game.techOf(game.localPlayerIndex).SpikedBarricades, tooltip: { title: 'Spiked Barricades', desc: 'Walls and Gates reflect 35% melee damage back to attackers.' } };
                } else if (primaryType === 31) { // Gold Mine
                    const newName = `<i data-lucide="coins" style="margin-right: 5px;"></i> Gold Mine`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                } else if (primaryType === 9) { // Blacksmith
                    const isOrc = game.localFaction === 'Orcs';
                    const isU = game.localFaction === 'Undead';
                    const newName = `<i data-lucide="hammer" style="margin-right: 5px;"></i> ${isU ? 'Graveyard' : (isOrc ? 'War Mill' : 'Blacksmith')}`;
                    if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
                    
                    // Find the selected blacksmith ID to play particle effect
                    let bsId = -1;
                    const activeCount = ActiveEntities.count;
                    const activeDense = ActiveEntities.dense;
                    for (let k = 0; k < activeCount; k++) {
                        const i = activeDense[k];
                        if ((Masks[i] & ComponentMask.Selected) !== 0 && (Masks[i] & ComponentMask.UnitType) !== 0) {
                            if (Selected[i] === 1 && UnitType[i] === 9) bsId = i;
                        }
                    }
                    
                    // Universal Upgrades
                    const meleeCost = game.getUpgradeCost('Melee', game.localPlayerIndex);
                    commandSlots[0] = { 
                        label: `Melee Lv${game.techOf(game.localPlayerIndex).Melee+1} [${meleeCost.gold}g,${meleeCost.wood}w]`, 
                        icon: 'sword', 
                        hotkey: 'Q', 
                        onClick: () => { game.requestResearch('Melee', bsId); },
                        tooltip: { title: 'Upgrade Melee Weapons', desc: 'Increases damage of all melee units.' }
                    };
                    
                    const rangedCost = game.getUpgradeCost('Ranged', game.localPlayerIndex);
                    commandSlots[1] = { 
                        label: `Ranged Lv${game.techOf(game.localPlayerIndex).Ranged+1} [${rangedCost.gold}g,${rangedCost.wood}w]`, 
                        icon: 'crosshair', 
                        hotkey: 'W', 
                        onClick: () => { game.requestResearch('Ranged', bsId); },
                        tooltip: { title: 'Upgrade Ranged Weapons', desc: 'Increases damage of all ranged units.' }
                    };
                    
                    const armorCost = game.getUpgradeCost('Armor', game.localPlayerIndex);
                    commandSlots[2] = { 
                        label: `Armor Lv${(game.techOf(game.localPlayerIndex).Armor/10)+1} [${armorCost.gold}g,${armorCost.wood}w]`, 
                        icon: 'shield', 
                        hotkey: 'E', 
                        onClick: () => { game.requestResearch('Armor', bsId); },
                        tooltip: { title: 'Upgrade Armor', desc: 'Increases health/armor of all units.' }
                    };
        
                    // Burning Arrows & Arrow Slits
                    commandSlots[3] = {
                        label: game.techOf(game.localPlayerIndex).BurningArrows ? 'Burning Arrows (Researched)' : 'Burning Arrows [175g,125w]',
                        icon: 'flame',
                        hotkey: 'R',
                        onClick: () => { if (!game.techOf(game.localPlayerIndex).BurningArrows) game.requestResearch('BurningArrows', bsId); },
                        isActive: game.techOf(game.localPlayerIndex).BurningArrows,
                        tooltip: { title: 'Burning Arrows', desc: 'Archers ignite targets, dealing burn damage over 3.5 seconds.' }
                    };
                    commandSlots[4] = {
                        label: game.techOf(game.localPlayerIndex).ArrowSlits ? 'Arrow Slits (Researched)' : 'Arrow Slits [140g,100w]',
                        icon: 'target',
                        hotkey: 'T',
                        onClick: () => { if (!game.techOf(game.localPlayerIndex).ArrowSlits) game.requestResearch('ArrowSlits', bsId); },
                        isActive: game.techOf(game.localPlayerIndex).ArrowSlits,
                        tooltip: { title: 'Reinforced Arrow Slits', desc: '+30 attack range and +30% attack speed for all Watch Towers, Guard Towers, and Keeps.' }
                    };
                    
                    // Faction Specific Upgrades
                    if (game.localFaction === 'Orcs') {
                        const cleaveCost = { gold: 150, wood: 100 };
                        const ensnareCost = { gold: 200, wood: 150 };
                        
                        commandSlots[5] = { 
                            label: game.techOf(game.localPlayerIndex).OrcCleave ? 'Cleave (Researched)' : `Cleave [${cleaveCost.gold}g,${cleaveCost.wood}w]`, 
                            icon: 'axe', 
                            hotkey: 'Y', 
                            onClick: () => { if (!game.techOf(game.localPlayerIndex).OrcCleave) game.requestResearch('OrcCleave', bsId); },
                            isActive: game.techOf(game.localPlayerIndex).OrcCleave
                        };
                        commandSlots[6] = { 
                            label: game.techOf(game.localPlayerIndex).OrcEnsnare ? 'Ensnare (Researched)' : `Ensnare [${ensnareCost.gold}g,${ensnareCost.wood}w]`, 
                            icon: 'lasso', 
                            hotkey: 'U', 
                            onClick: () => { if (!game.techOf(game.localPlayerIndex).OrcEnsnare) game.requestResearch('OrcEnsnare', bsId); },
                            isActive: game.techOf(game.localPlayerIndex).OrcEnsnare
                        };
                    } else if (game.localFaction === 'Humans') {
                        const defendCost = { gold: 150, wood: 100 };
                        const longbowsCost = { gold: 200, wood: 150 };
                        
                        commandSlots[5] = { 
                            label: game.techOf(game.localPlayerIndex).HumanDefend ? 'Defend (Researched)' : `Defend [${defendCost.gold}g,${defendCost.wood}w]`, 
                            icon: 'shield-half', 
                            hotkey: 'Y', 
                            onClick: () => { if (!game.techOf(game.localPlayerIndex).HumanDefend) game.requestResearch('HumanDefend', bsId); },
                            isActive: game.techOf(game.localPlayerIndex).HumanDefend
                        };
                        commandSlots[6] = { 
                            label: game.techOf(game.localPlayerIndex).HumanLongbows ? 'Longbows (Researched)' : `Longbows [${longbowsCost.gold}g,${longbowsCost.wood}w]`, 
                            icon: 'crosshair', 
                            hotkey: 'U', 
                            onClick: () => { if (!game.techOf(game.localPlayerIndex).HumanLongbows) game.requestResearch('HumanLongbows', bsId); },
                            isActive: game.techOf(game.localPlayerIndex).HumanLongbows
                        };
                    }
                }
    }
}

