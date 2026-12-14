import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import { MAX_ENTITIES } from '../../core/Constants';
import { unitTypeNames } from '../UIConstants';
import {
    Masks, UnitType, ComponentMask, Combat, Transform, Faction,
    AerialState, FortificationTrapState, GlobalEspionageTech,
    NavalCombatState, ObeliskState, RadarState,
    TradeCaravanState, WorldBossState
} from '../../ecs/Components';

export function isSpecialUnitOrStructure(primaryType: number): boolean {
    return (
        (primaryType >= 131 && primaryType <= 148) ||
        (primaryType >= 149 && primaryType <= 159) ||
        primaryType === 168 || primaryType === 169 ||
        primaryType === 108 ||
        primaryType === 99 || primaryType === 100 || primaryType === 101 ||
        primaryType === 60 || primaryType === 62 ||
        primaryType === 160 ||
        primaryType === 47 || primaryType === 48 || primaryType === 49 ||
        primaryType === 56 || primaryType === 57 || primaryType === 58 || primaryType === 59 || primaryType === 61 ||
        (primaryType >= 111 && primaryType <= 114) ||
        primaryType === 116 ||
        (primaryType >= 230 && primaryType <= 233) ||
        primaryType === 241 ||
        primaryType === 252 || primaryType === 253 || primaryType === 254
    );
}

export class SpecialUnitCommands {
    public static buildSpecialUnitCommands(
        game: Game,
        primaryType: number,
        selection: number[],
        commandSlots: (CommandDef | null)[],
        selectionName: HTMLElement,
        heroInventoryPanel: HTMLElement,
        heroInventorySlots: HTMLElement,
        updateUI: () => void
    ) {
        heroInventoryPanel.classList.add('hidden');
        heroInventorySlots.removeAttribute('data-invsig');

        const uId = selection[0];

        // 1. Doctrine Elite Units
        if (primaryType >= 131 && primaryType <= 138) {
            const uName = unitTypeNames[primaryType] || 'Doctrine Elite';
            const newName = `<i data-lucide="crown" style="margin-right: 5px; color: #fbbf24;"></i> ${uName}`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            if (primaryType === 131) { // Scarlet Inquisitor
                commandSlots[0] = { label: 'Holy Pyre Cleave', icon: 'flame', hotkey: 'Q', onClick: () => { game.requestUiAction('castHolyPyreCleave', { actor: uId }); updateUI(); }, tooltip: { title: 'Holy Pyre Cleave', desc: 'Strikes all nearby enemies with blazing holy fire dealing 120 damage and burning them for 4s.' } };
            } else if (primaryType === 132) { // Arcane Golem
                commandSlots[0] = { label: 'Spell Reflection (10s)', icon: 'zap', hotkey: 'Q', onClick: () => { game.requestUiAction('castSpellReflection', { actor: uId }); updateUI(); }, tooltip: { title: 'Spell Reflection Shield', desc: 'Erects an arcane barrier reflecting 50% of incoming magic damage back at attackers for 10s.' } };
            } else if (primaryType === 133) { // Iron Juggernaut
                commandSlots[0] = { label: 'Flamethrower Barrage', icon: 'flame', hotkey: 'Q', onClick: () => { 
                    const tx = Transform.x[uId] + 40; const ty = Transform.y[uId];
                    game.requestUiAction('castFlamethrowerBarrage', { actor: uId, x: tx, y: ty }); updateUI(); 
                }, tooltip: { title: 'Flamethrower Barrage', desc: 'Unleashes a torrent of steam and napalm dealing 150 AoE damage.' } };
            } else if (primaryType === 134) { // Void Soul-Eater
                commandSlots[0] = { label: 'Soul Drain', icon: 'moon', hotkey: 'Q', onClick: () => {
                    const enemies = game.grid.query(Transform.x[uId], Transform.y[uId], 150);
                    for (const e of enemies) {
                        if (Faction[e] !== Faction[uId] && Combat.hp[e] > 0) { game.requestUiAction('castSoulDrain', { actor: uId, target: e }); break; }
                    }
                    updateUI();
                }, tooltip: { title: 'Soul Drain', desc: 'Drains 140 HP from target enemy and transfers it to the Void Soul-Eater.' } };
            } else if (primaryType === 135) { // Plague Fleshhulk
                commandSlots[0] = { label: 'Bile Barrel Toss', icon: 'skull', hotkey: 'Q', onClick: () => {
                    const enemies = game.grid.query(Transform.x[uId], Transform.y[uId], 160);
                    for (const e of enemies) {
                        if (Faction[e] !== Faction[uId] && Combat.hp[e] > 0) { game.requestUiAction('castBileBarrelToss', { actor: uId, x: Transform.x[e], y: Transform.y[e] }); break; }
                    }
                    updateUI();
                }, tooltip: { title: 'Bile Barrel Toss', desc: 'Hurls a toxic cask dealing 110 AoE damage and poisoning units for 6s.' } };
            } else if (primaryType === 136) { // Dread Knight
                commandSlots[0] = { label: 'Dark Slumber (4s)', icon: 'shield-alert', hotkey: 'Q', onClick: () => {
                    const enemies = game.grid.query(Transform.x[uId], Transform.y[uId], 140);
                    for (const e of enemies) {
                        if (Faction[e] !== Faction[uId] && Combat.hp[e] > 0) { game.requestUiAction('castDarkSlumber', { actor: uId, target: e }); break; }
                    }
                    updateUI();
                }, tooltip: { title: 'Dark Slumber', desc: 'Puts target enemy into a deep dark sleep for 4s, incapacitating them.' } };
            } else if (primaryType === 137) { // Druid of the Wild
                const isBear = Combat.maxHp[uId] > 600;
                commandSlots[0] = { label: isBear ? 'Druid Form (Caster)' : 'Bear Form (+500 HP)', icon: isBear ? 'trees' : 'shield', hotkey: 'Q', onClick: () => { game.requestUiAction('toggleDruidBearForm', { actor: uId }); updateUI(); }, tooltip: { title: 'Shapeshift Form', desc: isBear ? 'Return to elven caster form with ranged attacks.' : 'Transforms into a hulking armored Bear with +500 HP and 45 Melee Damage.' } };
            } else if (primaryType === 138) { // Shadow Warden
                commandSlots[0] = { label: 'Fan of Knives (180 AoE)', icon: 'swords', hotkey: 'Q', onClick: () => { game.requestUiAction('castFanOfKnives', { actor: uId }); updateUI(); }, tooltip: { title: 'Fan of Knives', desc: 'Flings a ring of deadly razor chakrams dealing 180 AoE damage.' } };
            }
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            return;
        }

        // 2. CoH Crew-Served Weapons
        if (primaryType >= 230 && primaryType <= 233) {
            if (primaryType === 230) { // Heavy Mortar Team
                commandSlots[0] = {
                    label: 'Deploy Smoke Screen',
                    icon: 'cloud',
                    hotkey: 'Q',
                    onClick: () => {
                        game.requestUiAction('spawnSmokeScreen', { actor: uId });
                        updateUI();
                    },
                    tooltip: { title: 'Deploy Smoke Screen', desc: 'Fires an opaque 110px smoke shell breaking line-of-sight and rapidly clearing squad suppression.' }
                };
            } else if (primaryType === 233) { // Abandoned Kit
                commandSlots[0] = {
                    label: 'Right-Click to Crew',
                    icon: 'wrench',
                    hotkey: '',
                    onClick: () => {},
                    tooltip: { title: 'Abandoned Weapon Kit', desc: 'Right-click with any friendly or enemy infantry unit to crew and assume control of this heavy weapon.' }
                };
            }
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            return;
        }

        // 3. Mobile Radar Jammer
        if (primaryType === 241) {
            const sweepCd = Math.ceil(RadarState.satelliteSweepTimer[uId] || 0);
            commandSlots[0] = {
                label: sweepCd > 0 ? `Satellite (${sweepCd}s)` : 'Omni-Satellite Sweep',
                icon: 'satellite',
                hotkey: 'Q',
                disabled: sweepCd > 0,
                onClick: () => {
                    game.interactionMode = 'SatelliteSweep';
                    updateUI();
                },
                isActive: game.interactionMode === 'SatelliteSweep',
                tooltip: { title: 'Omni-Satellite Sensor Sweep', desc: 'Calls an orbital spy satellite sweep revealing a 500px target zone through fog and stealth for 12 seconds.' }
            };
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            return;
        }

        // 4. Castle Traps & Fortifications
        if (primaryType === 253) { // Working Drawbridge
            const isRaised = FortificationTrapState.isDrawbridgeRaised[uId] === 1;
            commandSlots[0] = {
                label: isRaised ? 'Lower Bridge (Open)' : 'Raise Bridge (Lockdown)',
                icon: 'shield',
                hotkey: 'Q',
                onClick: () => {
                    game.requestUiAction('toggleDrawbridge', { actor: uId });
                    updateUI();
                },
                tooltip: { title: 'Toggle Castle Drawbridge', desc: isRaised ? 'Lowers the wooden drawbridge over the moat, restoring troop passage.' : 'Raises the fortified drawbridge, creating an impassable barrier against enemy ground assaults.' }
            };
            return;
        }
        if (primaryType === 252) { // Boiling Oil Pot
            const cd = Math.ceil(FortificationTrapState.boilingOilCd[uId] || 0);
            commandSlots[0] = {
                label: cd > 0 ? `Boiling Oil (${cd}s)` : 'Pour Boiling Oil [5 Pitch]',
                icon: 'flame',
                hotkey: 'Q',
                disabled: cd > 0,
                onClick: () => {
                    game.interactionMode = 'PourBoilingOil';
                    updateUI();
                },
                isActive: game.interactionMode === 'PourBoilingOil',
                tooltip: { title: 'Pour Boiling Pitch', desc: 'Dumps scalding molten tar dealing 350 AoE fire damage and searing burning damage to enemy besiegers below.' }
            };
            return;
        }
        if (primaryType === 254) { // Pitch Tar Trap
            commandSlots[0] = {
                label: 'Ignite Pitch Trap',
                icon: 'flame',
                hotkey: 'Q',
                onClick: () => {
                    game.requestUiAction('ignitePitchTrap', { actor: uId });
                    updateUI();
                },
                tooltip: { title: 'Manual Detonation', desc: 'Ignites this concealed tar puddle into a raging 18s pitch inferno dealing 45 fire dmg/s.' }
            };
            return;
        }

        // 5. Aerial Warfare Units & Defenses
        if (primaryType >= 139 && primaryType <= 142) {
            const uName = unitTypeNames[primaryType] || 'Aerial Unit';
            const newName = `<i data-lucide="${primaryType === 141 ? 'shield-alert' : 'wind'}" style="margin-right: 5px; color: #38bdf8;"></i> ${uName}`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            if (primaryType === 139) { // Floating Sky Citadel
                const pCd = Math.ceil(AerialState.paratrooperCooldown[uId] || 0);
                const bCd = Math.ceil(AerialState.broadsideCooldown[uId] || 0);
                commandSlots[0] = { 
                    label: pCd > 0 ? `Paratroopers (${pCd}s)` : 'Paratroopers Drop', 
                    icon: 'wind', 
                    hotkey: 'Q', 
                    disabled: pCd > 0,
                    onClick: () => { 
                        const tx = Transform.x[uId] + (Math.random() - 0.5) * 80;
                        const ty = Transform.y[uId] + 100;
                        game.requestUiAction('launchParatrooperDrop', { actor: uId, x: tx, y: ty }); 
                        updateUI(); 
                    }, 
                    tooltip: { title: 'Paratrooper Airborne Drop', desc: 'Airdrops 4 Paratrooper Commandos directly into combat via parachutes.' } 
                };
                commandSlots[1] = { 
                    label: bCd > 0 ? `Broadside (${bCd}s)` : 'Broadside Volley', 
                    icon: 'flame', 
                    hotkey: 'W', 
                    disabled: bCd > 0,
                    onClick: () => { 
                        game.requestUiAction('fireBroadsideVolley', { actor: uId }); 
                        updateUI(); 
                    }, 
                    tooltip: { title: 'Broadside Cannon Volley', desc: 'Fires heavy broadside artillery batteries dealing 220 AoE damage in 180px.' } 
                };
                commandSlots[2] = { 
                    label: 'Aero-Dock (+30 HP/s)', 
                    icon: 'shield', 
                    hotkey: '', 
                    disabled: true, 
                    onClick: () => {}, 
                    tooltip: { title: 'Onboard Aero-Dock Repair Station', desc: 'Passively restores +30 HP/sec to all nearby friendly flying aircraft in 200px.' } 
                };
                commandSlots[7] = { label: 'Fly / Move', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
                commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            } else if (primaryType === 140) { // Gearling Carpet Bomber
                const isRun = AerialState.isBombingRun[uId] === 1;
                commandSlots[0] = { 
                    label: isRun ? 'Bombing Run Active' : 'Carpet Bombing Run', 
                    icon: 'flame', 
                    hotkey: 'Q', 
                    isActive: isRun,
                    onClick: () => { 
                        const tx = Transform.x[uId] + (Math.random() - 0.5) * 60;
                        const ty = Transform.y[uId] + 250;
                        game.requestUiAction('initiateBombingRun', { actor: uId, x: tx, y: ty }); 
                        updateUI(); 
                    }, 
                    tooltip: { title: 'Linear Carpet Bombing Run', desc: 'Streaks forward at high speed dropping 5 high-explosive bombs dealing 120 AoE damage each.' } 
                };
                commandSlots[7] = { label: 'Fly / Move', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
                commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            } else if (primaryType === 141) { // Anti-Air Flak Cannon
                commandSlots[0] = { 
                    label: 'AA Shrapnel (2x Dmg)', 
                    icon: 'shield-alert', 
                    hotkey: '', 
                    disabled: true, 
                    onClick: () => {}, 
                    tooltip: { title: 'Anti-Aircraft Flak Turret', desc: 'Fires explosive flak shells dealing 200% damage to flying units and leaving lingering shrapnel smoke clouds that slow and shred aircraft.' } 
                };
                commandSlots[1] = { label: 'Unload All (U)', icon: 'log-out', hotkey: 'U', onClick: () => { game.requestUngarrison(uId); } };
            } else if (primaryType === 142) { // Paratrooper Commando
                commandSlots[0] = { 
                    label: 'Rapid Carbine (24 Dmg)', 
                    icon: 'crosshair', 
                    hotkey: '', 
                    disabled: true, 
                    onClick: () => {}, 
                    tooltip: { title: 'Airborne Commando Carbine', desc: 'Rapid-firing automatic rifle for aggressive airborne frontline assault.' } 
                };
                commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
                commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            }
            return;
        }

        // 6. Subterranean Siege & Earth Shakers (143–145)
        if (primaryType >= 143 && primaryType <= 145) {
            const uName = unitTypeNames[primaryType] || 'Excavation Unit';
            const newName = `<i data-lucide="${primaryType === 144 ? 'mountain' : (primaryType === 145 ? 'door-open' : 'pickaxe')}" style="margin-right: 5px; color: #d97706;"></i> ${uName}`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            if (primaryType === 143) { // Dwarven Tunnel-Borer
                const isBur = game.combatManager.isBorerBurrowed(uId);
                const tCd = Math.ceil(game.combatManager.getBorerTubeCooldown(uId));
                commandSlots[0] = {
                    label: isBur ? 'Surface Tank' : 'Burrow Underground',
                    icon: isBur ? 'mountain' : 'compass',
                    hotkey: 'Q',
                    isActive: isBur,
                    onClick: () => { game.requestUiAction('toggleBorerBurrow', { actor: uId }); updateUI(); },
                    tooltip: { title: isBur ? 'Surface Drill Tank' : 'Subterranean Burrow Dive', desc: isBur ? 'Surfaces the drill tank back into standard combat form.' : 'Burrows underground gaining untargetable stealth, +25% move speed, and dirt particle trails.' }
                };
                commandSlots[1] = {
                    label: tCd > 0 ? `Dig Tube (${tCd}s)` : 'Excavate Transit Tube [100g,50s]',
                    icon: 'door-open',
                    hotkey: 'W',
                    disabled: tCd > 0,
                    onClick: () => { game.requestUiAction('excavateTransitTube', { actor: uId }); updateUI(); },
                    tooltip: { title: 'Excavate Subterranean Transit Tube', desc: 'Digs a permanent 2-way Subterranean Transit Tube Node at this location. Troops can garrison inside and emerge at any connected tube node.', cost: { gold: 100, stone: 50 } }
                };
                commandSlots[2] = {
                    label: 'Rock-Grinder (180 DPS)',
                    icon: 'hammer',
                    hotkey: 'E',
                    disabled: true,
                    onClick: () => {},
                    tooltip: { title: 'Continuous Rock-Grinder Grater', desc: 'Front drill continuous siege weapon dealing 180 DPS directly to enemy walls and structures.' }
                };
                commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
                commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            } else if (primaryType === 144) { // Earth Shaker Elemental
                const fCd = Math.ceil(game.combatManager.getEarthShakerFissureCooldown(uId));
                commandSlots[0] = {
                    label: fCd > 0 ? `Seismic Fissure (${fCd}s)` : 'Seismic Fissure Earthquake',
                    icon: 'mountain',
                    hotkey: 'Q',
                    disabled: fCd > 0,
                    onClick: () => { game.requestUiAction('triggerSeismicFissure', { actor: uId }); updateUI(); },
                    tooltip: { title: 'Seismic Fissure Earthquake (30s CD)', desc: 'Strikes the earth triggering a 250px earthquake fissure that deals 350 siege damage to structures, stuns units for 1.5s, slows by -60%, and shakes the screen!' }
                };
                commandSlots[1] = {
                    label: 'Tectonic Rumble (+25 AoE)',
                    icon: 'zap',
                    hotkey: '',
                    disabled: true,
                    onClick: () => {},
                    tooltip: { title: 'Tectonic Aftershock Rumble (Passive)', desc: 'Melee attacks reverberate through the ground, dealing +25 bonus siege rumble damage to all structures within 100px.' }
                };
                commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
                commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            } else if (primaryType === 145) { // Subterranean Transit Tube Node
                const gCount = game.combatManager.getTransitTubeGarrisonCount(uId);
                commandSlots[0] = {
                    label: `Garrison (${gCount}/12)`,
                    icon: 'users',
                    hotkey: 'G',
                    disabled: true,
                    onClick: () => {},
                    tooltip: { title: 'Subterranean Garrison', desc: 'Select friendly ground units and right-click this tube or press G to garrison up to 12 troops.' }
                };
                commandSlots[1] = {
                    label: `Emerge Strike Squad (${gCount})`,
                    icon: 'log-out',
                    hotkey: 'E',
                    disabled: gCount === 0,
                    onClick: () => { game.requestUiAction('emergeFromTube', { actor: uId }); updateUI(); },
                    tooltip: { title: 'Emerge All Strike Units', desc: 'Transports and unloads all subterranean passengers at this tube node with a +20% surprise movement surge!' }
                };
            }
            return;
        }

        // 7. Shadow Infiltrator (146)
        if (primaryType === 146) {
            const isDis = game.combatManager.isDisguised(uId);
            const sCd = Math.ceil(game.combatManager.getInfiltratorSiphonCooldown(uId));
            const pCd = Math.ceil(game.combatManager.getInfiltratorPoisonCooldown(uId));
            commandSlots[0] = {
                label: isDis ? 'Drop Disguise' : 'Worker Disguise',
                icon: 'eye',
                hotkey: 'Q',
                isActive: isDis,
                onClick: () => { game.requestUiAction('toggleWorkerDisguise', { actor: uId }); updateUI(); },
                tooltip: { title: 'Worker Disguise (Active)', desc: 'Disguises this spy as an enemy worker, ignoring standard automated enemy turret targeting until unmasked or attacking.' }
            };
            commandSlots[1] = {
                label: sCd > 0 ? `Siphon (${sCd}s)` : 'Siphon Gold Vault [120g]',
                icon: 'coins',
                hotkey: 'W',
                disabled: sCd > 0,
                onClick: () => {
                    let targetBld = -1;
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[uId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const ut = UnitType[e];
                            if (ut === 5 || ut === 10 || ut === 75 || ut === 76 || ut === 77 || ut === 78 || ut === 79 || ut === 80 || ut === 81) {
                                const dSq = (Transform.x[e] - Transform.x[uId]) ** 2 + (Transform.y[e] - Transform.y[uId]) ** 2;
                                if (dSq <= 90 * 90) { targetBld = e; break; }
                            }
                        }
                    }
                    if (targetBld !== -1) game.requestUiAction('siphonGoldVault', { actor: uId, target: targetBld });
                    updateUI();
                },
                tooltip: { title: 'Siphon Gold Vault (15s CD)', desc: 'Infiltrates within 90px of an enemy Town Hall / Castle, siphoning 120 gold directly into your treasury!' }
            };
            commandSlots[2] = {
                label: pCd > 0 ? `Poison (${pCd}s)` : 'Poison Well / Granary',
                icon: 'skull',
                hotkey: 'E',
                disabled: pCd > 0,
                onClick: () => {
                    let targetBld = -1;
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[uId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const ut = UnitType[e];
                            if (ut === 5 || ut === 10 || ut === 30 || ut === 31 || ut === 75 || ut === 76 || ut === 77 || ut === 78 || ut === 79 || ut === 80 || ut === 81) {
                                const dSq = (Transform.x[e] - Transform.x[uId]) ** 2 + (Transform.y[e] - Transform.y[uId]) ** 2;
                                if (dSq <= 90 * 90) { targetBld = e; break; }
                            }
                        }
                    }
                    if (targetBld !== -1) game.requestUiAction('poisonWell', { actor: uId, target: targetBld });
                    updateUI();
                },
                tooltip: { title: 'Poison Well / Granary (25s CD)', desc: 'Poisons the target enemy town hall or mill for 25s, infecting workers who deliver resources with lethal poison & slow.' }
            };
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            return;
        }

        // 8. Master Saboteur (147)
        if (primaryType === 147) {
            const satCd = Math.ceil(game.combatManager.getSaboteurSatchelCooldown(uId));
            const sabCd = Math.ceil(game.combatManager.getSaboteurSabotageCooldown(uId));
            const brbCd = Math.ceil(game.combatManager.getSaboteurBriberyCooldown(uId));
            commandSlots[0] = {
                label: satCd > 0 ? `Satchel (${satCd}s)` : 'Plant Satchel Charge',
                icon: 'shield-alert',
                hotkey: 'Q',
                disabled: satCd > 0,
                onClick: () => {
                    let targetBld = -1;
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[uId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const ut = UnitType[e];
                            const isB = ut === 4 || ut === 5 || ut === 7 || ut === 9 || ut === 10 || ut === 11 || ut === 22 || ut === 23 || ut === 29 || ut === 30 || ut === 31 || ut === 32 || ut === 45 || ut === 46 || ut === 129 || ut === 130 || ut === 141 || ut === 145;
                            if (isB) {
                                const dSq = (Transform.x[e] - Transform.x[uId]) ** 2 + (Transform.y[e] - Transform.y[uId]) ** 2;
                                if (dSq <= 85 * 85) { targetBld = e; break; }
                            }
                        }
                    }
                    if (targetBld !== -1) game.requestUiAction('plantSatchelCharge', { actor: uId, target: targetBld });
                    updateUI();
                },
                tooltip: { title: 'Plant Satchel Charge (20s CD)', desc: 'Attaches a ticking dynamite charge dealing 550 (or 800 with Shrapnel upgrade) siege damage after 6s unless defused.' }
            };
            commandSlots[1] = {
                label: sabCd > 0 ? `Sabotage (${sabCd}s)` : 'Sabotage Production (20s)',
                icon: 'hammer',
                hotkey: 'W',
                disabled: sabCd > 0,
                onClick: () => {
                    let targetBld = -1;
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[uId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const ut = UnitType[e];
                            if (ut === 7 || ut === 9 || ut === 29 || ut === 46 || ut === 68 || ut === 69 || ut === 70 || ut === 71 || ut === 72 || ut === 73 || ut === 74) {
                                const dSq = (Transform.x[e] - Transform.x[uId]) ** 2 + (Transform.y[e] - Transform.y[uId]) ** 2;
                                if (dSq <= 85 * 85) { targetBld = e; break; }
                            }
                        }
                    }
                    if (targetBld !== -1) game.requestUiAction('sabotageProductionQueue', { actor: uId, target: targetBld });
                    updateUI();
                },
                tooltip: { title: 'Sabotage Production Queue (30s CD)', desc: 'Jams an enemy military structure for 20s, stopping unit production and dealing 150 damage.' }
            };
            commandSlots[2] = {
                label: brbCd > 0 ? `Bribe (${brbCd}s)` : 'Turncoat Bribery [100g]',
                icon: 'coins',
                hotkey: 'E',
                disabled: brbCd > 0,
                onClick: () => {
                    let targetUnit = -1;
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[uId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const ut = UnitType[e];
                            const isHero = ut === 15 || ut === 21 || ut === 28 || ut === 34 || ut === 36 || ut === 37 || ut === 40 || ut === 53 || ut === 54;
                            const isB = ut === 4 || ut === 5 || ut === 7 || ut === 9 || ut === 10 || ut === 11 || ut === 22 || ut === 23 || ut === 29 || ut === 30 || ut === 31 || ut === 32 || ut === 45 || ut === 129 || ut === 130 || ut === 145 || ut === 148;
                            if (!isHero && !isB && Combat.maxHp[e] <= 700) {
                                const dSq = (Transform.x[e] - Transform.x[uId]) ** 2 + (Transform.y[e] - Transform.y[uId]) ** 2;
                                if (dSq <= 90 * 90) { targetUnit = e; break; }
                            }
                        }
                    }
                    if (targetUnit !== -1) game.requestUiAction('bribeEnemyUnit', { actor: uId, target: targetUnit });
                    updateUI();
                },
                tooltip: { title: 'Turncoat Bribery (45s CD, 100 Gold)', desc: 'Bribes a target non-hero enemy ground combat unit (HP <= 700) to permanently defect and join your army!' }
            };
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            return;
        }

        // 9. Shadow Guild (148)
        if (primaryType === 148) {
            const pTech = GlobalEspionageTech.player;
            commandSlots[0] = { 
                label: 'Infiltrator [150g,50w]', 
                icon: 'user', 
                hotkey: 'Q', 
                onClick: () => { game.spawnMode = 'ShadowInfiltrator'; }, 
                isActive: game.spawnMode === 'ShadowInfiltrator', 
                tooltip: { title: 'Train Shadow Infiltrator', desc: 'Covert operative with Worker Disguise, Gold Vault Siphoning, and Well Poisoning.', cost: { gold: 150, wood: 50 } } 
            };
            commandSlots[1] = { 
                label: 'Saboteur [180g,80w,40s]', 
                icon: 'shield-alert', 
                hotkey: 'W', 
                onClick: () => { game.spawnMode = 'MasterSaboteur'; }, 
                isActive: game.spawnMode === 'MasterSaboteur', 
                tooltip: { title: 'Contract Master Saboteur', desc: 'Demolitions specialist with Timed Satchel Charges (550 siege dmg), Production Jamming, and Unit Bribery.', cost: { gold: 180, wood: 80, stone: 40 } } 
            };
            commandSlots[2] = { 
                label: pTech.deepCover ? 'Deep Cover (Researched)' : 'Deep Cover [150g,100w]', 
                icon: 'eye', 
                hotkey: 'E', 
                onClick: () => { if (!pTech.deepCover) game.requestUiAction('researchEspionageTech', { param: 'deepCover' }); updateUI(); }, 
                isActive: pTech.deepCover, 
                tooltip: { title: 'Deep Cover Disguises', desc: '+20% movement speed while disguised as worker and permanent disguise cover.' } 
            };
            commandSlots[3] = { 
                label: pTech.shrapnelSatchels ? 'Shrapnel Satchels (Researched)' : 'Shrapnel Satchels [200g,120s]', 
                icon: 'flame', 
                hotkey: 'R', 
                onClick: () => { if (!pTech.shrapnelSatchels) game.requestUiAction('researchEspionageTech', { param: 'shrapnelSatchels' }); updateUI(); }, 
                isActive: pTech.shrapnelSatchels, 
                tooltip: { title: 'Shrapnel Satchels', desc: 'Satchel Charges deal 800 damage (up from 550) with expanded 130px blast radius.' } 
            };
            commandSlots[4] = { 
                label: pTech.nightshadeToxins ? 'Nightshade Toxins (Researched)' : 'Nightshade Toxins [180g,100w]', 
                icon: 'skull', 
                hotkey: 'T', 
                onClick: () => { if (!pTech.nightshadeToxins) game.requestUiAction('researchEspionageTech', { param: 'nightshadeToxins' }); updateUI(); }, 
                isActive: pTech.nightshadeToxins, 
                tooltip: { title: 'Deadly Nightshade Toxins', desc: 'Poisoned Well DPS doubled to 24/s and slows enemy worker gathering speed.' } 
            };
            commandSlots[5] = { 
                label: pTech.spyNetwork ? 'Spy Network (Researched)' : 'Spy Network [250g,150w,50s]', 
                icon: 'target', 
                hotkey: 'Y', 
                onClick: () => { if (!pTech.spyNetwork) game.requestUiAction('researchEspionageTech', { param: 'spyNetwork' }); updateUI(); }, 
                isActive: pTech.spyNetwork, 
                tooltip: { title: 'Counter-Espionage Spy Network', desc: 'Automatically reveals enemy disguised spies near friendly bases with radar alerts.' } 
            };
            return;
        }

        // 10. Minor City-State Strongholds (149–151)
        if (primaryType >= 149 && primaryType <= 151) {
            const csId = selection[0];
            const cs = game.combatManager.getCityStateByEntityId(csId);
            const csName = cs?.name || 'Neutral City-State';
            const suzerainLabel = cs?.suzerain === game.localPlayerIndex ? '👑 YOU (Suzerain)' : (cs?.suzerain === 1 - game.localPlayerIndex ? '⚠️ ENEMY' : '🕊️ Autonomous');
            const newName = `<i data-lucide="crown" style="margin-right: 5px; color: #f59e0b;"></i> ${csName} (${suzerainLabel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            if (cs) {
                const isSuzerain = cs.suzerain === game.localPlayerIndex;
                const cd = Math.ceil(cs.callToArmsCooldown);

                commandSlots[0] = {
                    label: isSuzerain ? (cd > 0 ? `Call to Arms (${cd}s)` : 'Call to Arms (4 Troops)') : 'Call to Arms (Req. Suzerain)',
                    icon: 'swords',
                    hotkey: 'Q',
                    disabled: !isSuzerain || cd > 0,
                    onClick: () => { game.requestUiAction('cityStateCallToArms', { actor: csId }); updateUI(); },
                    tooltip: { title: 'Call to Arms (60s CD)', desc: 'Dispatches 4 elite auxiliary strike units from this city-state to march alongside your army and assault the enemy base!' }
                };

                commandSlots[1] = {
                    label: `Gold Tribute [100g] (+25 Inf: ${cs.playerInfluence}/100)`,
                    icon: 'coins',
                    hotkey: 'W',
                    disabled: cs.playerInfluence >= 100,
                    onClick: () => { game.requestUiAction('cityStateGoldTribute', { actor: csId }); updateUI(); },
                    tooltip: { title: 'Send Gold Tribute (+25 Influence)', desc: 'Gifts 100 Gold to improve relations. Reaching 70+ Influence grants Suzerainty and empire perks!', cost: { gold: 100 } }
                };

                commandSlots[2] = {
                    label: `Material Tribute [100w,50s]`,
                    icon: 'trees',
                    hotkey: 'E',
                    disabled: cs.playerInfluence >= 100,
                    onClick: () => { game.requestUiAction('cityStateMaterialTribute', { actor: csId }); updateUI(); },
                    tooltip: { title: 'Send Material Tribute (+25 Influence)', desc: 'Delivers building materials (100 Wood, 50 Stone) to increase diplomatic standing.', cost: { wood: 100, stone: 50 } }
                };

                const weakened = Combat.hp[csId] > 0 && Combat.hp[csId] <= Combat.maxHp[csId] * 0.25;
                commandSlots[3] = {
                    label: cs.isPuppet ? 'Subjugated (Puppet)' : (weakened ? 'Subjugate as Puppet' : 'Subjugate (Req. HP ≤25%)'),
                    icon: 'shield-alert',
                    hotkey: 'R',
                    disabled: cs.isPuppet || !weakened,
                    onClick: () => { game.requestUiAction('subjugateCityState', { actor: csId }); updateUI(); },
                    tooltip: { title: 'Subjugate as Puppet', desc: 'Enslaves this settlement by force as a permanent vassal granting 50 Influence and half tribute.' }
                };

                commandSlots[4] = {
                    label: weakened ? 'Raze & Plunder [+500g,+400w,+200s]' : 'Raze & Plunder (Req. HP ≤25%)',
                    icon: 'flame',
                    hotkey: 'T',
                    disabled: !weakened || (cs.isPuppet && cs.suzerain === game.localPlayerIndex),
                    onClick: () => { game.requestUiAction('razeCityState', { actor: csId }); updateUI(); },
                    tooltip: { title: 'Raze & Plunder Settlement', desc: 'Demolishes this neutral settlement permanently and loots a massive lump sum of 500 Gold, 400 Wood, and 200 Stone!' }
                };
            }
            return;
        }

        // 11. Auxiliary Units (152–154)
        if (primaryType >= 152 && primaryType <= 154) {
            const uName = unitTypeNames[primaryType] || 'Auxiliary Unit';
            const newName = `<i data-lucide="swords" style="margin-right: 5px; color: #f59e0b;"></i> ${uName}`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
            commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
            return;
        }

        // 12. Epic World Bosses & Minions (155–159)
        if (primaryType >= 155 && primaryType <= 159) {
            const bPhase = WorldBossState.phase[uId] || 1;
            const isEnraged = WorldBossState.isEnraged[uId] === 1;
            const bossNames: Record<number, string> = {
                155: `🔥 Pyre-Lord Ignis (Phase ${bPhase}${isEnraged ? ' - ENRAGED' : ''})`,
                156: `🌊 Abyssal Kraken (Phase ${bPhase}${isEnraged ? ' - ENRAGED' : ''})`,
                157: `👁️ Xal'Keth the Void Sovereign (Phase ${bPhase}${isEnraged ? ' - ENRAGED' : ''})`,
                158: `Crushing Tentacle`,
                159: `Voidling`
            };
            const bossDescs: Record<number, string> = {
                155: 'Mythic Fire Elemental Dragon. Deals cleaving Dragon Breath, rains Magma Pools, and enrages at 33% HP. Drops Heart of the Firelord.',
                156: 'Colossal Deep Sea Leviathan. Summons crushing tentacles, casts Whirlpool Vortexes, and shifts untargetable in deep trench water. Drops Eye of the Leviathan.',
                157: 'Underdark Void Sovereign. Channels Mind-Flay Beams, spawns cosmic Void Rifts, and warps spatial reality. Drops Tome of the Void.',
                158: 'Grasping tentacle summoned by the Abyssal Kraken.',
                159: 'Corrupted void entity spawned by Xal\'Keth.'
            };
            const newName = `<i data-lucide="crown" style="margin-right: 5px; color: #ef4444;"></i> ${bossNames[primaryType] || 'World Boss'}`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = {
                label: `Epic Encounter (Phase ${bPhase})`,
                icon: 'swords',
                hotkey: '',
                disabled: true,
                onClick: () => {},
                tooltip: { title: bossNames[primaryType] || 'Epic World Boss', desc: bossDescs[primaryType] || 'Defeat this encounter with a coordinated raid army to claim 600 Gold, 400 Wood/Stone, 100 Favor, Slayer Buff, and a Mythic Relic!' }
            };
            return;
        }

        // 13. Coastal Shore Cannon (168)
        if (primaryType === 168) {
            const newName = `<i data-lucide="shield" style="margin-right: 5px; color: #f59e0b;"></i> Coastal Shore Cannon`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
            commandSlots[0] = {
                label: 'Heated Shot Battery',
                icon: 'flame',
                hotkey: '',
                disabled: true,
                onClick: () => {},
                tooltip: { title: 'Coastal Shore Cannon', desc: 'Heavy fortified coastal battery firing red-hot heated shot dealing 2.5x damage against ships and inflicting 4s burning damage over time.' }
            };
            return;
        }

        // 14. Sunken Shipwreck (169)
        if (primaryType === 169) {
            const newName = `<i data-lucide="anchor" style="margin-right: 5px; color: #38bdf8;"></i> Sunken Shipwreck`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }
            commandSlots[0] = {
                label: 'Salvageable Wreck',
                icon: 'sparkles',
                hotkey: '',
                disabled: true,
                onClick: () => {},
                tooltip: { title: 'Sunken Shipwreck', desc: 'Move any ship or worker within 65px to salvage 140 Gold, 90 Wood, and an Artifact Shard / Gem.' }
            };
            return;
        }

        // 15. Trade Caravan (108)
        if (primaryType === 108) {
            const carId = selection[0];
            const hasR = TradeCaravanState.hasRoute[carId] === 1;
            const yieldVal = Math.round(TradeCaravanState.cargoValue[carId] || 150);
            commandSlots[0] = {
                label: hasR ? `Route Active (${yieldVal}g)` : 'Establish Route (Click)',
                icon: 'compass',
                hotkey: 'Q',
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (e !== carId && (Masks[e] & ComponentMask.Transform) !== 0 && (UnitType[e] === 5 || UnitType[e] === 10 || UnitType[e] === 107 || UnitType[e] === 106)) {
                            const dSq = (Transform.x[e] - Transform.x[carId]) ** 2 + (Transform.y[e] - Transform.y[carId]) ** 2;
                            if (dSq >= 250 * 250) {
                                game.requestUiAction('assignTradeRoute', { actor: carId, x: Transform.x[e], y: Transform.y[e] });
                                break;
                            }
                        }
                    }
                    updateUI();
                },
                tooltip: { title: 'Trade Route Navigation', desc: 'Establishes an automated bi-directional trade route to the nearest distant base or market outpost.' }
            };
            return;
        }

        // 16. Unique Units (99 Naga, 100 Ogre Mage, 101 Sapper, 62 Stoneshrike, 60 Turtle)
        if (primaryType === 99) { // Naga Myrmidon
            const nagaId = selection[0];
            commandSlots[0] = {
                label: 'Ensnare (4s)',
                icon: 'lasso',
                hotkey: 'Q',
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[nagaId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const dSq = (Transform.x[e] - Transform.x[nagaId]) ** 2 + (Transform.y[e] - Transform.y[nagaId]) ** 2;
                            if (dSq <= 150 * 150) {
                                game.requestUiAction('castNagaEnsnare', { actor: nagaId, target: e });
                                break;
                            }
                        }
                    }
                },
                tooltip: { title: 'Ensnare', desc: 'Throws heavy aquatic netting that roots an enemy in place for 4 seconds.' }
            };
            return;
        }
        if (primaryType === 100) { // Ogre Mage
            const ogreId = selection[0];
            commandSlots[0] = {
                label: 'Bloodlust (+40% Spd)',
                icon: 'flame',
                hotkey: 'Q',
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] === Faction[ogreId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const dSq = (Transform.x[e] - Transform.x[ogreId]) ** 2 + (Transform.y[e] - Transform.y[ogreId]) ** 2;
                            if (dSq <= 160 * 160) {
                                game.requestUiAction('castOgreBloodlust', { actor: ogreId, target: e });
                                break;
                            }
                        }
                    }
                },
                tooltip: { title: 'Bloodlust', desc: 'Infuses a nearby friendly warrior with blood rage, increasing attack speed by 40% for 12 seconds.' }
            };
            return;
        }
        if (primaryType === 101) { // Gearling Sapper
            const sapperId = selection[0];
            commandSlots[0] = {
                label: 'Demolish Target (600 Dmg)',
                icon: 'shield-alert',
                hotkey: 'Q',
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[sapperId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const dSq = (Transform.x[e] - Transform.x[sapperId]) ** 2 + (Transform.y[e] - Transform.y[sapperId]) ** 2;
                            if (dSq <= 80 * 80) {
                                game.requestUiAction('sapperDemolish', { actor: sapperId, target: e });
                                break;
                            }
                        }
                    }
                },
                tooltip: { title: 'Kaboom Demolition', desc: 'Suicide charges into the target, detonating high explosives for 600 Siege damage against structures.' }
            };
            return;
        }
        if (primaryType === 62) { // Stoneshrike
            commandSlots[0] = { 
                label: 'Stone Form', 
                icon: 'shield', 
                hotkey: 'Q', 
                onClick: () => { selection.forEach(id => { if (UnitType[id] === 62) game.requestUiAction('toggleStoneshrikeStoneForm', { actor: id }); }); }, 
                tooltip: { title: 'Stone Form', desc: 'Land as stone statue. Rapidly regenerates HP (+35/s) but cannot move or attack.' } 
            };
            return;
        }
        if (primaryType === 60) { // Dragon Turtle
            commandSlots[0] = { 
                label: 'Submerge', 
                icon: 'shield', 
                hotkey: 'Q', 
                onClick: () => { selection.forEach(id => { if (UnitType[id] === 60) game.requestUiAction('toggleTurtleSubmerge', { actor: id }); }); }, 
                tooltip: { title: 'Submerge', desc: 'Dive beneath waves. Takes 40% reduced damage.' } 
            };
            return;
        }

        // 17. Naval Vessels (160 Flagship, 47/58/56/61 Galleons, 48/59/57 Frigates, 49 Transport)
        if (primaryType === 160) { // Faction Flagship
            const shipId = selection[0];
            const fAbilityCd = NavalCombatState.flagshipAbilityCd[shipId] || 0;
            const fClass = NavalCombatState.flagshipFaction[shipId];
            const abilityTitles = ['⚡ Steam Ram Charge', '🩸 Berserker Boarding Wave', '👻 Spectral Mist & Crew', '🌙 Moonbeam Orbital Strike'];
            const abilityDescs = [
                'Surges forward with heavy steam propulsion, dealing 320 kinetic ram damage and shockwave.',
                'Launches 4 elite Orc Berserkers directly onto enemy vessel decks.',
                'Cloaks the flagship in spectral mist and summons 3 ghost pirates.',
                'Calls down a celestial lunar beam dealing 280 AoE damage and healing allies for 200 HP.'
            ];
            
            commandSlots[0] = {
                label: 'Broadside Salvo',
                icon: 'flame',
                hotkey: 'Q',
                onClick: () => {
                    game.requestUiAction('fireBroadside', { actor: shipId, param: 'auto' });
                    updateUI();
                },
                tooltip: { title: 'Full Broadside Salvo', desc: 'Unleashes a 4-cannon heavy broadside salvo from active battery flank.' }
            };
            commandSlots[1] = {
                label: fAbilityCd > 0 ? `Flagship [${Math.ceil(fAbilityCd)}s]` : (abilityTitles[fClass] || 'Flagship Power'),
                icon: 'crown',
                hotkey: 'W',
                disabled: fAbilityCd > 0,
                onClick: () => {
                    game.requestUiAction('castFlagshipAbility', { actor: shipId });
                    updateUI();
                },
                tooltip: { title: abilityTitles[fClass] || 'Flagship Power', desc: abilityDescs[fClass] || 'Colossal flagship special ability.' }
            };
            commandSlots[2] = {
                label: 'Grapple & Board',
                icon: 'anchor',
                hotkey: 'E',
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[shipId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const dSq = (Transform.x[e] - Transform.x[shipId]) ** 2 + (Transform.y[e] - Transform.y[shipId]) ** 2;
                            if (dSq <= 90 * 90) {
                                game.requestUiAction('grapplingBoarding', { actor: shipId, target: e });
                                break;
                            }
                        }
                    }
                },
                tooltip: { title: 'Grapple & Board Vessel', desc: 'Tethers an adjacent enemy ship (90px) and deploys boarding crew to inflict continuous deck DPS.' }
            };
            commandSlots[3] = {
                label: 'Shore Bombard (450px)',
                icon: 'target',
                hotkey: 'R',
                onClick: () => {
                    const tx = Transform.x[shipId] + (Math.random() - 0.5) * 150;
                    const ty = Transform.y[shipId] - 250;
                    game.requestUiAction('fireShoreBombardment', { actor: shipId, x: tx, y: ty });
                    updateUI();
                },
                tooltip: { title: 'Shore Bombardment', desc: 'Long-range 3-shell artillery barrage onto land fortifications.' }
            };
            return;
        }

        if (primaryType === 47 || primaryType === 58 || primaryType === 56 || primaryType === 61) {
            const shipId = selection[0];
            const portCd = NavalCombatState.broadsidePortCd[shipId] || 0;
            const stbdCd = NavalCombatState.broadsideStarboardCd[shipId] || 0;
            const cd = NavalCombatState.shoreBombardCooldown[shipId] || 0;

            commandSlots[0] = {
                label: portCd > 0 ? `Port Gun [${Math.ceil(portCd)}s]` : 'Port Broadside (Left)',
                icon: 'flame',
                hotkey: 'Q',
                disabled: portCd > 0,
                onClick: () => {
                    game.requestUiAction('fireBroadside', { actor: shipId, param: 'port' });
                    updateUI();
                },
                tooltip: { title: 'Port Broadside (Left Flank)', desc: 'Fires a 4-cannon volley in a 60° cone out of the left hull flank.' }
            };
            commandSlots[1] = {
                label: stbdCd > 0 ? `Stbd Gun [${Math.ceil(stbdCd)}s]` : 'Starboard Broadside (Right)',
                icon: 'flame',
                hotkey: 'W',
                disabled: stbdCd > 0,
                onClick: () => {
                    game.requestUiAction('fireBroadside', { actor: shipId, param: 'starboard' });
                    updateUI();
                },
                tooltip: { title: 'Starboard Broadside (Right Flank)', desc: 'Fires a 4-cannon volley in a 60° cone out of the right hull flank.' }
            };
            commandSlots[2] = {
                label: 'Grapple & Board',
                icon: 'anchor',
                hotkey: 'E',
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[shipId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const dSq = (Transform.x[e] - Transform.x[shipId]) ** 2 + (Transform.y[e] - Transform.y[shipId]) ** 2;
                            if (dSq <= 90 * 90) {
                                game.requestUiAction('grapplingBoarding', { actor: shipId, target: e });
                                break;
                            }
                        }
                    }
                },
                tooltip: { title: 'Grapple & Boarding Action', desc: 'Locks onto enemy vessel and inflicts 35 DPS until sunk.' }
            };
            commandSlots[3] = {
                label: cd > 0 ? `Bombard [${Math.ceil(cd)}s]` : 'Shore Bombard',
                icon: 'target',
                hotkey: 'R',
                disabled: cd > 0,
                onClick: () => {
                    const tx = Transform.x[shipId] + (Math.random() - 0.5) * 150;
                    const ty = Transform.y[shipId] - 250;
                    game.requestUiAction('fireShoreBombardment', { actor: shipId, x: tx, y: ty });
                    updateUI();
                },
                tooltip: { title: 'Shore Bombardment', desc: 'Heavy 3-shell long range artillery barrage onto land targets.' }
            };
            return;
        }

        if (primaryType === 48 || primaryType === 59 || primaryType === 57) {
            const shipId = selection[0];
            const mineCd = NavalCombatState.mineCooldown[shipId] || 0;
            const chainCd = NavalCombatState.chainShotCd[shipId] || 0;
            commandSlots[0] = {
                label: mineCd > 0 ? `Lay Mine [${Math.ceil(mineCd)}s]` : 'Lay Sea Mine [50g,20w]',
                icon: 'shield-alert',
                hotkey: 'Q',
                disabled: mineCd > 0,
                onClick: () => {
                    game.requestUiAction('deploySeaMine', { actor: shipId });
                    updateUI();
                },
                tooltip: { title: 'Deploy Sea Mine', desc: 'Lays a stealth floating naval mine. Explodes for 300 AoE damage upon enemy contact.', cost: { gold: 50, wood: 20 } }
            };
            commandSlots[1] = {
                label: chainCd > 0 ? `Chain-Shot [${Math.ceil(chainCd)}s]` : 'Chain-Shot (280px)',
                icon: 'target',
                hotkey: 'W',
                disabled: chainCd > 0,
                onClick: () => {
                    for (let e = 0; e < MAX_ENTITIES; e++) {
                        if (Faction[e] !== Faction[shipId] && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                            const dSq = (Transform.x[e] - Transform.x[shipId]) ** 2 + (Transform.y[e] - Transform.y[shipId]) ** 2;
                            if (dSq <= 280 * 280) {
                                game.requestUiAction('fireChainShot', { actor: shipId, target: e });
                                break;
                            }
                        }
                    }
                    updateUI();
                },
                tooltip: { title: 'Chain-Shot Barrage', desc: 'Fires chained shot damaging enemy sails and slowing speed by 60%.' }
            };
            commandSlots[2] = {
                label: 'Sonar Scan (350px)',
                icon: 'zap',
                hotkey: 'E',
                onClick: () => {
                    game.requestUiAction('triggerSonarPing', { actor: shipId });
                    updateUI();
                },
                tooltip: { title: 'Sonar Radar Ping', desc: 'Scans surrounding waters to detect stealth mines and submerged units for 10s.' }
            };
            return;
        }

        if (primaryType === 49) { // Transport Ship
            const shipId = selection[0];
            commandSlots[0] = {
                label: 'Beachhead Assault',
                icon: 'anchor',
                hotkey: 'Q',
                onClick: () => {
                    const tx = Transform.x[shipId] + 50;
                    const ty = Transform.y[shipId] - 50;
                    game.requestUiAction('amphibiousLanding', { actor: shipId, x: tx, y: ty });
                },
                tooltip: { title: 'Amphibious Beachhead Landing', desc: 'Assault ramp arms: deploys all carried troops onto the beach with +30% Speed and Cover Armor for 6s.' }
            };
            commandSlots[1] = {
                label: 'Unload All',
                icon: 'log-out',
                hotkey: 'U',
                onClick: () => {
                    game.requestUngarrison(shipId);
                },
                tooltip: { title: 'Unload All', desc: 'Disembark all carried units immediately.' }
            };
            return;
        }

        // 18. Beast Companions (111 Wolf, 112 Bear, 113 Hawk, 114 Panther)
        if (primaryType === 111) {
            const wolfId = selection[0];
            commandSlots[0] = {
                label: 'Pounce & Root (2s)',
                icon: 'paw-print',
                hotkey: 'Q',
                onClick: () => {
                    let tId = -1;
                    for (let i = 0; i < MAX_ENTITIES; i++) {
                        if (Faction[i] !== Faction[wolfId] && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                            const dSq = (Transform.x[i] - Transform.x[wolfId]) ** 2 + (Transform.y[i] - Transform.y[wolfId]) ** 2;
                            if (dSq <= 140 * 140) { tId = i; break; }
                        }
                    }
                    if (tId !== -1) game.requestUiAction('castWolfPounce', { actor: wolfId, target: tId });
                    updateUI();
                },
                tooltip: { title: 'Pounce & Hamstring', desc: 'Leaps at nearby enemy target, dealing 35 damage and rooting them for 2.0s.' }
            };
            return;
        }
        if (primaryType === 112) {
            const bearId = selection[0];
            commandSlots[0] = {
                label: 'Intimidating Roar',
                icon: 'shield-alert',
                hotkey: 'Q',
                onClick: () => { game.requestUiAction('castBearRoar', { actor: bearId }); updateUI(); },
                tooltip: { title: 'Intimidating Roar', desc: 'Unleashes a fearsome roar, reducing all nearby enemies attack damage by 25% for 4.0s.' }
            };
            return;
        }
        if (primaryType === 113) {
            const hawkId = selection[0];
            commandSlots[0] = {
                label: 'Dive Bomb Stun',
                icon: 'target',
                hotkey: 'Q',
                onClick: () => {
                    let tId = -1;
                    for (let i = 0; i < MAX_ENTITIES; i++) {
                        if (Faction[i] !== Faction[hawkId] && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                            const dSq = (Transform.x[i] - Transform.x[hawkId]) ** 2 + (Transform.y[i] - Transform.y[hawkId]) ** 2;
                            if (dSq <= 160 * 160) { tId = i; break; }
                        }
                    }
                    if (tId !== -1) game.requestUiAction('castHawkDive', { actor: hawkId, target: tId });
                    updateUI();
                },
                tooltip: { title: 'Dive Bomb Stun', desc: 'Swoops from the sky, stunning target enemy for 1.5s and dealing 25 damage.' }
            };
            return;
        }
        if (primaryType === 114) {
            const panId = selection[0];
            commandSlots[0] = {
                label: 'Ambush Strike',
                icon: 'swords',
                hotkey: 'Q',
                onClick: () => {
                    let tId = -1;
                    for (let i = 0; i < MAX_ENTITIES; i++) {
                        if (Faction[i] !== Faction[panId] && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                            const dSq = (Transform.x[i] - Transform.x[panId]) ** 2 + (Transform.y[i] - Transform.y[panId]) ** 2;
                            if (dSq <= 120 * 120) { tId = i; break; }
                        }
                    }
                    if (tId !== -1) game.requestUiAction('castPantherAmbush', { actor: panId, target: tId });
                    updateUI();
                },
                tooltip: { title: 'Ambush Strike', desc: 'Strikes from stealth, delivering 72 critical damage to the target.' }
            };
            return;
        }

        // 19. Ancient Obelisk (116)
        if (primaryType === 116) {
            const obId = selection[0];
            const oType = ObeliskState.obeliskType[obId];
            const ctrl = ObeliskState.controllingFaction[obId];
            const isReady = ObeliskState.isReady[obId] === 1;
            const cProgress = ObeliskState.channelProgress[obId];
            const chargeTimer = ObeliskState.chargeTimer[obId];

            const oNames = ['', '☀️ Solar Obelisk', '🌙 Lunar Obelisk', '⚡ Storm Obelisk', '🛡️ Aegis Obelisk'];
            const mNames = ['', 'Solar Meteor Shower', 'Total Eclipse', 'Thunder Tempest', 'Divine Aegis'];
            const mDescs = [
                '',
                'Calls down a 5-second barrage of solar meteors dealing 520 total AoE fire damage and burn in 220px.',
                'Plunges map into supernatural midnight darkness for 30s, giving all allies stealth and blinding enemies.',
                'Summons a thunder tempest dealing 40 dmg/s and silences enemy abilities in 250px for 10s.',
                'Bestows Divine Aegis granting 500 shield HP to all friendly units and structures across the map for 15s.'
            ];
            const statusStr = ctrl === game.localPlayerIndex ? 'ALIGNED TO PLAYER' : (ctrl === 1 - game.localPlayerIndex ? 'ENEMY CONTROLLED' : (cProgress > 0 ? `CAPTURING (${(cProgress * 10).toFixed(0)}%)` : 'SACRED MONUMENT (NEUTRAL)'));
            const newName = `<i data-lucide="sparkles" style="margin-right: 5px;"></i> ${oNames[oType]} (${statusStr})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            if (ctrl === game.localPlayerIndex) {
                commandSlots[0] = {
                    label: isReady ? `Invoke ${mNames[oType]}` : `Charging (${chargeTimer.toFixed(0)}/90s)`,
                    icon: 'sparkles',
                    hotkey: 'Q',
                    disabled: !isReady,
                    onClick: () => {
                        game.activeMiracleObeliskId = obId;
                        game.interactionMode = 'InvokeMiracle';
                        updateUI();
                    },
                    tooltip: { title: `Invoke ${mNames[oType]}`, desc: `${mDescs[oType]} Click to target anywhere on the map.` }
                };
                commandSlots[1] = {
                    label: 'Sacrifice Rush [150g,100w]',
                    icon: 'zap',
                    hotkey: 'W',
                    disabled: isReady,
                    onClick: () => {
                        game.requestUiAction('rushObeliskCharge', { actor: obId });
                        updateUI();
                    },
                    tooltip: { title: 'Sacrifice Divine Rush', desc: 'Instantly charge the Ancient Obelisk to 100% via resource offering.', cost: { gold: 150, wood: 100 } }
                };
            } else {
                commandSlots[0] = {
                    label: 'Stand Within 120px to Channel',
                    icon: 'shield',
                    hotkey: '',
                    disabled: true,
                    onClick: () => {},
                    tooltip: { title: oNames[oType], desc: 'Move friendly combat units inside the 120px sacred circle uncontested for 10 seconds to align this Obelisk with your faction.' }
                };
            }
            return;
        }
    }
}
