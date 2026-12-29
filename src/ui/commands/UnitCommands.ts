import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import { AutoCastAbility, FlareCooldowns, UnitType } from '../../ecs/Components';
import { TD_TOWER_DATABASE } from '../../td/TowerDefenseManager';
import {
    getCoreAbilityForUnitType,
    isCoreAbilityAutoCast,
    toggleCoreAbilityAutoCast,
    triggerCoreAbility,
    UnitAbilityState,
} from '../../combat/UnitAbilities';

export class UnitCommands {
    public static buildUnitCommands(
        game: Game,
        primaryType: number,
        selection: number[],
        commandSlots: (CommandDef | null)[],
        updateUI: () => void
    ) {
        // Cavalry & Scouts (UnitType 8, 21, 35, 152) — Flare Gun active ability
        if (primaryType === 8 || primaryType === 21 || primaryType === 35 || primaryType === 152) {
            const unitId = selection[0];
            const cd = FlareCooldowns[unitId] || 0;

            commandSlots[0] = {
                label: cd > 0 ? `Flare Gun [${Math.ceil(cd)}s]` : 'Flare Gun [F] [25g]',
                icon: 'zap',
                hotkey: 'F',
                disabled: cd > 0 || game.goldOf(game.localPlayerIndex) < 25,
                onClick: () => {
                    game.interactionMode = 'FlareTarget';
                },
                isActive: game.interactionMode === 'FlareTarget',
                tooltip: {
                    title: 'Flare Gun [F]',
                    desc: 'Fires an illuminating reconnaissance flare revealing a 400px radius of the map through Fog of War for 10 seconds. Costs 25 Gold (60s CD).',
                    cost: { gold: 25 }
                }
            };
        }

        // Custom Arcade Tower Defense Elemental Spire Upgrades & Fusions (UnitType 200-210)
        if (primaryType >= 200 && primaryType <= 210) {
            const def = TD_TOWER_DATABASE[primaryType];
            if (def && def.upgradeOptions) {
                def.upgradeOptions.forEach((upType, idx) => {
                    const upDef = TD_TOWER_DATABASE[upType];
                    if (upDef && idx < 9) {
                        commandSlots[idx] = {
                            label: `${upDef.name} [${upDef.cost}g]`,
                            icon: 'sparkles',
                            hotkey: (idx + 1).toString(),
                            onClick: () => {
                                selection.forEach(id => {
                                    if (UnitType[id] === primaryType) {
                                        game.requestUiAction('upgradeTdTower', { actor: id, value: upType });
                                    }
                                });
                                updateUI();
                            },
                            disabled: game.goldOf(game.localPlayerIndex) < upDef.cost,
                            tooltip: {
                                title: `Upgrade: ${upDef.name} (${upDef.element})`,
                                desc: `${upDef.description}\n⚡ Perk: ${upDef.perk}\n⚔️ Damage: ${upDef.damage} | 🎯 Range: ${upDef.range}px | ⏱️ Cooldown: ${upDef.cooldown}s`,
                                cost: { gold: upDef.cost }
                            }
                        };
                    }
                });
            }
        }

        // Specialized Caster Commands
        if (primaryType === 6) { // Healer
            const uId = selection[0];
            commandSlots[0] = {
                label: 'Heal',
                icon: 'heart',
                hotkey: 'Q',
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(uId, AutoCastAbility.Heal),
                onRightClick: () => {
                    selection.forEach(id => {
                        if (UnitType[id] === 6) game.requestUiAction('toggleAutoCast', { actor: id, value: AutoCastAbility.Heal });
                    });
                },
                onClick: () => {},
                tooltip: { title: 'Heal', desc: 'Restores 35 HP to a nearby wounded friendly unit within 160px.' }
            };
        } else if (primaryType === 19) { // Necromancer
            const uId = selection[0];
            commandSlots[0] = {
                label: 'Raise Dead',
                icon: 'skull',
                hotkey: 'Q',
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(uId, AutoCastAbility.RaiseDead),
                onRightClick: () => {
                    selection.forEach(id => {
                        if (UnitType[id] === 19) game.requestUiAction('toggleAutoCast', { actor: id, value: AutoCastAbility.RaiseDead });
                    });
                },
                onClick: () => {},
                tooltip: { title: 'Raise Dead', desc: 'Raises a Skeleton and Skeleton Archer from a nearby fresh corpse.' }
            };
        }

        // Core Unit Tactical Active Abilities (Infantry Shield Wall, Archer Volley, Cavalry Charge)
        const coreAbility = getCoreAbilityForUnitType(primaryType);
        if (coreAbility && selection.length > 0) {
            const leadId = selection[0];
            const cd = UnitAbilityState.cooldown[leadId] || 0;
            const act = UnitAbilityState.activeTimer[leadId] || 0;
            const slotIdx = commandSlots[1] ? 2 : 1;
            const autoOn = isCoreAbilityAutoCast(leadId);
            commandSlots[slotIdx] = {
                label: act > 0
                    ? `${coreAbility.name} (${Math.ceil(act)}s)`
                    : (cd > 0 ? `${coreAbility.name} [${Math.ceil(cd)}s]` : `${coreAbility.name} [${coreAbility.hotkey}]`),
                icon: coreAbility.icon,
                hotkey: coreAbility.hotkey,
                isAutoCast: true,
                autoCastActive: autoOn,
                isActive: act > 0,
                disabled: cd > 0 && act <= 0,
                onClick: () => {
                    let triggeredAny = false;
                    for (const id of selection) {
                        if (getCoreAbilityForUnitType(UnitType[id])?.id === coreAbility.id) {
                            const fired = triggerCoreAbility(id);
                            if (fired) triggeredAny = true;
                        }
                    }
                    if (triggeredAny) {
                        game.audio.playUIClick();
                        updateUI();
                    }
                },
                onRightClick: () => {
                    for (const id of selection) {
                        if (getCoreAbilityForUnitType(UnitType[id])?.id === coreAbility.id) {
                            toggleCoreAbilityAutoCast(id);
                        }
                    }
                    updateUI();
                },
                tooltip: {
                    title: `${coreAbility.name} [${coreAbility.hotkey}]`,
                    desc: `${coreAbility.description} (Cooldown: ${coreAbility.cooldown}s, Duration: ${coreAbility.duration}s).`
                }
            };
        }

        // General Unit Commands
        if (primaryType !== 1) {
            const currentStance = game.getMajorityStance();
            commandSlots[4] = { label: 'Aggressive', icon: 'swords', hotkey: 'A', onClick: () => { game.setSelectionStance(0); }, isActive: currentStance === 0 };
            commandSlots[5] = { label: 'Hold Position', icon: 'shield-half', hotkey: 'H', onClick: () => { game.setSelectionStance(1); }, isActive: currentStance === 1 };
            commandSlots[6] = { label: 'Passive', icon: 'eye-off', hotkey: 'P', onClick: () => { game.setSelectionStance(2); }, isActive: currentStance === 2 };
            commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
        }
    }
}
