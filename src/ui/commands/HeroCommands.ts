import type { Game } from '../../Game';
import type { CommandDef } from '../../core/Types';
import { refreshIcons } from '../IconHelper';
import { ITEM_DATABASE } from '../../items/ItemDatabase';
import {
    ActiveEntities, Masks, UnitType, ComponentMask, Combat, Faction, Selected,
    AutoCastAbility, HeroProgression, HeroRunes, PetCompanionState, StealthState
} from '../../ecs/Components';
import type { CommandBuilderOptions } from './CommandBuilder';

export interface HeroUIDomElements {
    heroInventoryPanel: HTMLElement;
    heroLevelBadge: HTMLElement;
    heroXpBar: HTMLElement;
    heroXpText: HTMLElement;
    heroInventorySlots: HTMLElement;
    selectionName: HTMLElement;
    selectionPortrait: HTMLImageElement;
}

const formatCd = (val: number) => val > 0 ? ' [' + Math.ceil(val) + 's]' : '';

export function isHeroType(primaryType: number): boolean {
    return primaryType === 15 || primaryType === 21 || primaryType === 28 ||
           primaryType === 34 || primaryType === 36 || primaryType === 37 ||
           primaryType === 40 || primaryType === 53 || primaryType === 54;
}

export class HeroCommands {
    public static buildHeroCommands(
        game: Game,
        primaryType: number,
        commandSlots: (CommandDef | null)[],
        dom: HeroUIDomElements,
        options: CommandBuilderOptions
    ) {
        let selectedHeroId = -1;
        const activeCount = ActiveEntities.count;
        const activeDense = ActiveEntities.dense;
        for (let k = 0; k < activeCount; k++) {
            const i = activeDense[k];
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === game.localPlayerIndex && (UnitType[i] === primaryType)) {
                selectedHeroId = i;
                break;
            }
        }

        if (selectedHeroId === -1) return;

        const {
            heroInventoryPanel, heroLevelBadge, heroXpBar, heroXpText,
            heroInventorySlots, selectionName, selectionPortrait
        } = dom;
        const { openHeroSheetModal } = options;
        const updateUI = options.updateUI || (() => {});

        // Show Hero Inventory & RPG Progression HUD
        heroInventoryPanel.classList.remove('hidden');
        const hLevel = HeroProgression.level[selectedHeroId] || 1;
        const hXp = HeroProgression.xp[selectedHeroId] || 0;
        const hMaxXp = HeroProgression.maxXp[selectedHeroId] || 200;
        const hPts = HeroProgression.skillPoints[selectedHeroId] || 0;

        const wRune = HeroRunes.weaponRune[selectedHeroId] || 0;
        const aRune = HeroRunes.armorRune[selectedHeroId] || 0;
        const runeNames = ['None', '🔥Fire', '❄️Frost', '⚡Storm', '🩸Void', '🛡️Earth'];

        let petBadge = '';
        for (let k = 0; k < activeCount; k++) {
            const p = activeDense[k];
            if ((Masks[p] & ComponentMask.Combat) !== 0 && PetCompanionState.bondedHeroId[p] === selectedHeroId && Combat.hp[p] > 0) {
                const pNames = ['', '🐺Wolf', '🐻Bear', '🦅Hawk', '🐆Panther'];
                const pType = PetCompanionState.petType[p];
                petBadge = ` | 🐾${pNames[pType] || 'Pet'} (${Math.round(Combat.hp[p])} HP)`;
                break;
            }
        }
        const isMounted = PetCompanionState.isMounted[selectedHeroId] === 1;
        const mountBadge = isMounted ? ' 🏇[MOUNTED]' : '';
        const isStealth = StealthState.isStealthed[selectedHeroId] === 1;
        const stealthBadge = isStealth ? ' 👁️[AMBUSH READY]' : '';
        const ascTitle = game.heroManager.getAscendancyTitle(selectedHeroId);
        const ascBadge = ascTitle ? ` ✨[${ascTitle.toUpperCase()}]` : (hLevel >= 6 ? ' 🌟[ASCENDANCY READY]' : '');

        heroLevelBadge.textContent = `Lv ${hLevel} [RPG]`;
        heroLevelBadge.style.cursor = 'pointer';
        heroLevelBadge.title = 'Click or Press [C]/[N] to Open Hero RPG Character Sheet & Talent Trees';
        heroLevelBadge.onclick = () => openHeroSheetModal(selectedHeroId);
        heroXpBar.style.width = `${Math.min(100, (hXp / Math.max(1, hMaxXp)) * 100)}%`;
        heroXpText.textContent = `${hXp}/${hMaxXp} XP (Pts:${hPts}) | ⚔️${runeNames[wRune]} 🛡️${runeNames[aRune]}${petBadge}${mountBadge}${stealthBadge}${ascBadge}`;
        heroXpText.style.cursor = 'pointer';
        heroXpText.onclick = () => openHeroSheetModal(selectedHeroId);
        selectionPortrait.style.cursor = 'pointer';
        selectionPortrait.title = 'Click or Press [C]/[N] to Open Hero RPG Character Sheet';
        selectionPortrait.onclick = () => openHeroSheetModal(selectedHeroId);

        // Render 6-slot inventory
        const inv = game.heroManager.getInventory(selectedHeroId);
        const invSig = JSON.stringify(inv.map(s => s ? { id: s.itemId, c: s.charges, cd: Math.ceil(s.cooldownTimer) } : null));
        if (heroInventorySlots.getAttribute('data-invsig') !== invSig) {
            heroInventorySlots.setAttribute('data-invsig', invSig);
            heroInventorySlots.innerHTML = '';
            const tooltip = document.getElementById('tooltip') as HTMLDivElement;
            const tooltipTitle = document.getElementById('tooltip-title') as HTMLHeadingElement;
            const tooltipDesc = document.getElementById('tooltip-desc') as HTMLParagraphElement;
            const tooltipCost = document.getElementById('tooltip-cost') as HTMLDivElement;

            for (let slotIdx = 0; slotIdx < 6; slotIdx++) {
                const slotData = inv[slotIdx];
                const slotEl = document.createElement('div');
                slotEl.className = 'inv-slot';
                
                if (slotData) {
                    const def = ITEM_DATABASE[slotData.itemId];
                    const iconName = def ? def.icon : 'sparkles';
                    slotEl.innerHTML = `<i data-lucide="${iconName}" style="color: ${def ? '#' + def.color.toString(16).padStart(6, '0') : '#fbbf24'}; width: 18px; height: 18px;"></i>`;
                    if (slotData.charges > 1) {
                        slotEl.innerHTML += `<div class="inv-charges">x${slotData.charges}</div>`;
                    }
                    if (slotData.cooldownTimer > 0) {
                        slotEl.innerHTML += `<div class="inv-cd-overlay">${Math.ceil(slotData.cooldownTimer)}s</div>`;
                    }
                    slotEl.onclick = () => {
                        game.audio.playUIClick();
                        game.requestUseItem(selectedHeroId, slotIdx);
                    };
                    slotEl.oncontextmenu = (e) => {
                        e.preventDefault();
                        game.audio.playUIClick();
                        game.requestUiAction('dropItem', { actor: selectedHeroId, value: slotIdx });
                    };
                    slotEl.onmouseenter = () => {
                        game.audio.playUIHover();
                        if (def) {
                            tooltip.classList.add('visible');
                            tooltipTitle.innerText = def.name;
                            tooltipDesc.innerHTML = `${def.description}<br/><br/><span style="color:#fbbf24; font-size:0.75rem;">Left-Click: Use | Right-Click: Drop</span>`;
                            tooltipCost.innerHTML = '';
                            if (def.bonusStats) {
                                const s = def.bonusStats;
                                if (s.damage) tooltipCost.innerHTML += `<div class="cost-item" style="color:#f87171;">+${s.damage} Dmg</div>`;
                                if (s.armor) tooltipCost.innerHTML += `<div class="cost-item" style="color:#93c5fd;">+${s.armor} Armor</div>`;
                                if (s.hp) tooltipCost.innerHTML += `<div class="cost-item" style="color:#4ade80;">+${s.hp} HP</div>`;
                                if (s.speed) tooltipCost.innerHTML += `<div class="cost-item" style="color:#60a5fa;">+${s.speed} Spd</div>`;
                            }
                        }
                    };
                    slotEl.onmouseleave = () => {
                        tooltip.classList.remove('visible');
                    };
                }
                heroInventorySlots.appendChild(slotEl);
            }
            if (heroInventorySlots) refreshIcons(heroInventorySlots);
        }

        const cd = game.getSelectedHeroCooldowns();
        const r1 = Math.max(1, HeroProgression.skill1Rank[selectedHeroId]);
        const r2 = Math.max(1, HeroProgression.skill2Rank[selectedHeroId]);
        const r3 = Math.max(1, HeroProgression.skill3Rank[selectedHeroId]);
        const rUlt = HeroProgression.ultimateRank[selectedHeroId];

        // Hero Specific Command Cards
        if (primaryType === 15) { // King
            const newName = `<i data-lucide="crown" style="margin-right: 5px;"></i> King (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { label: `Battle Cry (${r1}/3)${formatCd(cd.battleCry)}`, icon: 'megaphone', hotkey: 'Q', onClick: () => { if(cd.battleCry <= 0) game.requestHeroAbility('BattleCry'); } };
            commandSlots[1] = { label: `Reinforce (${r2}/3)${formatCd(cd.reinforce)}`, icon: 'users', hotkey: 'W', onClick: () => { if(cd.reinforce <= 0) game.requestHeroAbility('Reinforce'); } };
            commandSlots[2] = { label: `Meteor (${r3}/3)${formatCd(cd.meteor)}`, icon: 'flame', hotkey: 'E', onClick: () => { if(cd.meteor <= 0) game.requestHeroAbility('Meteor'); } };
            commandSlots[3] = { label: rUlt > 0 ? `Meteor Swarm${formatCd(cd.meteorSwarm)}` : `Ult (Lv 6 Required)`, icon: 'flame', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.meteorSwarm <= 0) game.requestHeroAbility('MeteorSwarm'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Upgrade Cry', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Upgrade Reinforce', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 3)) commandSlots[6] = { label: '+ Upgrade Meteor', icon: 'plus', hotkey: 'I', onClick: () => game.heroManager.learnSkill(selectedHeroId, 3) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ LEARN ULTIMATE', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 21) { // Paladin
            const newName = `<i data-lucide="shield" style="margin-right: 5px;"></i> Paladin (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Holy Light (${r1}/3)${formatCd(cd.heal)}`, 
                icon: 'heart', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.HolyLight),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.HolyLight }); },
                onClick: () => { if(cd.heal <= 0) game.requestHeroAbility('Heal'); },
                tooltip: { title: 'Holy Light', desc: 'Heals friendly unit or damages enemy undead for 150/300/450 HP.' }
            };
            commandSlots[1] = { 
                label: `Smite (${r2}/3)${formatCd(cd.smite)}`, 
                icon: 'zap', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.Smite),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.Smite }); },
                onClick: () => { if(cd.smite <= 0) game.requestHeroAbility('Smite'); },
                tooltip: { title: 'Holy Smite', desc: 'Strikes target enemy with holy light for 140/280/420 damage.' }
            };
            commandSlots[2] = { label: `Devotion (${r3}/3)`, icon: 'shield', hotkey: '', disabled: true, onClick: () => {} };
            commandSlots[3] = { label: rUlt > 0 ? `Resurrection${formatCd(cd.resurrection)}` : `Ult (Lv 6 Required)`, icon: 'cross', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.resurrection <= 0) game.requestHeroAbility('Resurrection'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Holy Light', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Smite', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ RESURRECTION', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 28) { // Mage
            const newName = `<i data-lucide="zap" style="margin-right: 5px;"></i> Aethermage (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Fireball (${r1}/3)${formatCd(cd.fireball)}`, 
                icon: 'flame', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.Fireball),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.Fireball }); },
                onClick: () => { if(cd.fireball <= 0) game.requestHeroAbility('Fireball'); },
                tooltip: { title: 'Fireball', desc: 'Hurls a fiery blast for 120/240/360 direct magic damage.' }
            };
            commandSlots[1] = { 
                label: `Blizzard (${r2}/3)${formatCd(cd.blizzard)}`, 
                icon: 'snowflake', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.Blizzard),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.Blizzard }); },
                onClick: () => { if(cd.blizzard <= 0) game.requestHeroAbility('Blizzard'); },
                tooltip: { title: 'Blizzard', desc: 'Summons freezing ice shards on target area, slowing and dealing damage.' }
            };
            commandSlots[2] = { label: `Brilliance (${r3}/3)`, icon: 'sparkles', hotkey: '', disabled: true, onClick: () => {} };
            commandSlots[3] = { label: rUlt > 0 ? `Mass Teleport${formatCd(cd.massTeleport)}` : `Ult (Lv 6 Required)`, icon: 'compass', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.massTeleport <= 0) game.requestHeroAbility('MassTeleport'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Fireball', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Blizzard', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ MASS TELEPORT', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 34) { // Stormseer
            const newName = `<i data-lucide="zap" style="margin-right: 5px;"></i> Stormseer (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Chain Lght (${r1}/3)${formatCd(cd.chainLightning)}`, 
                icon: 'zap', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.ChainLightning),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.ChainLightning }); },
                onClick: () => { if(cd.chainLightning <= 0) game.requestHeroAbility('ChainLightning'); },
                tooltip: { title: 'Chain Lightning', desc: 'Discharges lightning leaping between up to 4 enemy units.' }
            };
            commandSlots[1] = { 
                label: `Feral Spirit (${r2}/3)${formatCd(cd.feralSpirit)}`, 
                icon: 'dog', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.FeralSpirit),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.FeralSpirit }); },
                onClick: () => { if(cd.feralSpirit <= 0) game.requestHeroAbility('FeralSpirit'); },
                tooltip: { title: 'Feral Spirits', desc: 'Summons two ethereal Totem Wolves with critical strike.' }
            };
            commandSlots[2] = { label: `Command Aura (${r3}/3)`, icon: 'swords', hotkey: '', disabled: true, onClick: () => {} };
            commandSlots[3] = { label: rUlt > 0 ? `Earthquake${formatCd(cd.earthquake)}` : `Ult (Lv 6 Required)`, icon: 'mountain', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.earthquake <= 0) game.requestHeroAbility('Earthquake'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Chain Lght', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Feral Spirit', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ EARTHQUAKE', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 36) { // Grave Knight
            const newName = `<i data-lucide="skull" style="margin-right: 5px;"></i> Grave Knight (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Death Coil (${r1}/3)${formatCd(cd.deathCoil)}`, 
                icon: 'skull', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.DeathCoil),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.DeathCoil }); },
                onClick: () => { if(cd.deathCoil <= 0) game.requestHeroAbility('DeathCoil'); },
                tooltip: { title: 'Death Coil', desc: 'Heals friendly undead for 200/400/600 HP or deals 100/200/300 damage to enemies.' }
            };
            commandSlots[1] = { 
                label: `Death Pact (${r2}/3)${formatCd(cd.deathPact)}`, 
                icon: 'bone', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.DeathPact),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.DeathPact }); },
                onClick: () => { if(cd.deathPact <= 0) game.requestHeroAbility('DeathPact'); },
                tooltip: { title: 'Death Pact', desc: 'Sacrifices a friendly undead minion to restore 100% of its max HP to the Grave Knight.' }
            };
            commandSlots[2] = { label: `Unholy Aura (${r3}/3)`, icon: 'activity', hotkey: '', disabled: true, onClick: () => {} };
            commandSlots[3] = { label: rUlt > 0 ? `Animate Dead${formatCd(cd.animateDead)}` : `Ult (Lv 6 Required)`, icon: 'ghost', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.animateDead <= 0) game.requestHeroAbility('AnimateDead'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Death Coil', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Death Pact', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ ANIMATE DEAD', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 37) { // Rimecaller
            const newName = `<i data-lucide="moon" style="margin-right: 5px;"></i> Rimecaller (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Frost Nova (${r1}/3)${formatCd(cd.frostNova)}`, 
                icon: 'snowflake', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.FrostNova),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.FrostNova }); },
                onClick: () => { if(cd.frostNova <= 0) game.requestHeroAbility('FrostNova'); },
                tooltip: { title: 'Frost Nova', desc: 'Explodes target with frost, dealing 100/180/260 AOE damage and freezing.' }
            };
            commandSlots[1] = { 
                label: `Frost Armor (${r2}/3)${formatCd(cd.frostArmor)}`, 
                icon: 'shield', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.FrostArmor),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.FrostArmor }); },
                onClick: () => { if(cd.frostArmor <= 0) game.requestHeroAbility('FrostArmor'); },
                tooltip: { title: 'Frost Armor', desc: 'Grants +5 armor to target friendly unit and slows melee attackers.' }
            };
            commandSlots[2] = { label: `Dark Ritual (${r3}/3)${formatCd(cd.darkRitual)}`, icon: 'zap', hotkey: 'E', onClick: () => { if(cd.darkRitual <= 0) game.requestHeroAbility('DarkRitual'); } };
            commandSlots[3] = { label: rUlt > 0 ? `Death & Decay${formatCd(cd.deathAndDecay)}` : `Ult (Lv 6 Required)`, icon: 'flame', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.deathAndDecay <= 0) game.requestHeroAbility('DeathAndDecay'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Frost Nova', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Frost Armor', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ DEATH & DECAY', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 40) { // Forest Avatar
            const newName = `<i data-lucide="tree-pine" style="margin-right: 5px;"></i> Forest Avatar (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Roots (${r1}/3)${formatCd(cd.entanglingRoots)}`, 
                icon: 'link', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.Roots),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.Roots }); },
                onClick: () => { if(cd.entanglingRoots <= 0) game.requestHeroAbility('EntanglingRoots'); },
                tooltip: { title: 'Entangling Roots', desc: 'Roots target enemy in place, immobilizing and dealing damage over time.' }
            };
            commandSlots[1] = { 
                label: `Overgrowth (${r2}/3)${formatCd(cd.overgrowth)}`, 
                icon: 'sprout', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.Overgrowth),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.Overgrowth }); },
                onClick: () => { if(cd.overgrowth <= 0) game.requestHeroAbility('Overgrowth'); },
                tooltip: { title: 'Overgrowth', desc: 'Entangles nature around area, healing friendly units and slowing enemies.' }
            };
            commandSlots[2] = { label: `Thorns Aura (${r3}/3)`, icon: 'shield', hotkey: '', disabled: true, onClick: () => {} };
            commandSlots[3] = { label: rUlt > 0 ? `Starfall${formatCd(cd.starfall)}` : `Ult (Lv 6 Required)`, icon: 'star', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.starfall <= 0) game.requestHeroAbility('Starfall'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Roots', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Overgrowth', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ STARFALL', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 53) { // Ironpaw Caskwarden
            const newName = `<i data-lucide="flame" style="margin-right: 5px;"></i> Caskwarden (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Breath Fire (${r1}/3)${formatCd(cd.breathOfFire)}`, 
                icon: 'flame', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.BreathOfFire),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.BreathOfFire }); },
                onClick: () => { if(cd.breathOfFire <= 0) game.requestHeroAbility('BreathOfFire'); },
                tooltip: { title: 'Breath of Fire', desc: 'Breathes a cone of fire causing direct damage and burning inflicted units.' }
            };
            commandSlots[1] = { 
                label: `Drunken Haze (${r2}/3)${formatCd(cd.drunkenHaze)}`, 
                icon: 'beer', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.DrunkenHaze),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.DrunkenHaze }); },
                onClick: () => { if(cd.drunkenHaze <= 0) game.requestHeroAbility('DrunkenHaze'); },
                tooltip: { title: 'Drunken Haze', desc: 'Douses enemies in alcohol, slowing movement and causing attacks to miss.' }
            };
            commandSlots[2] = { label: `Brawler (${r3}/3)`, icon: 'shield', hotkey: '', disabled: true, onClick: () => {} };
            commandSlots[3] = { label: rUlt > 0 ? `Storm/Earth/Fire${formatCd(cd.stormEarthFire)}` : `Ult (Lv 6 Required)`, icon: 'zap', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.stormEarthFire <= 0) game.requestHeroAbility('StormEarthFire'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Breath Fire', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Drunken Haze', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ STORM/EARTH/FIRE', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        } else if (primaryType === 54) { // Shadow Ranger
            const newName = `<i data-lucide="skull" style="margin-right: 5px;"></i> Shadow Ranger (Lv ${hLevel})`;
            if (selectionName.getAttribute('data-raw') !== newName) { selectionName.setAttribute('data-raw', newName); selectionName.innerHTML = newName; }

            commandSlots[0] = { 
                label: `Black Arrow (${r1}/3)${formatCd(cd.blackArrow)}`, 
                icon: 'crosshair', 
                hotkey: 'Q', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.BlackArrow),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.BlackArrow }); },
                onClick: () => { if(cd.blackArrow <= 0) game.requestHeroAbility('BlackArrow'); },
                tooltip: { title: 'Black Arrow', desc: 'Imbues arrows with dark energy, raising dark minions from slain enemies.' }
            };
            commandSlots[1] = { 
                label: `Silence (${r2}/3)${formatCd(cd.silence)}`, 
                icon: 'volume-x', 
                hotkey: 'W', 
                isAutoCast: true,
                autoCastActive: game.combatManager.isAutoCastEnabled(selectedHeroId, AutoCastAbility.Silence),
                onRightClick: () => { game.requestUiAction('toggleAutoCast', { actor: selectedHeroId, value: AutoCastAbility.Silence }); },
                onClick: () => { if(cd.silence <= 0) game.requestHeroAbility('Silence'); },
                tooltip: { title: 'Silence', desc: 'Silences all enemies in area, preventing ability casting for 4 seconds.' }
            };
            commandSlots[2] = { label: `Life Drain (${r3}/3)${formatCd(cd.lifeDrain)}`, icon: 'heart', hotkey: 'E', onClick: () => { if(cd.lifeDrain <= 0) game.requestHeroAbility('LifeDrain'); } };
            commandSlots[3] = { label: rUlt > 0 ? `Charm${formatCd(cd.charm)}` : `Ult (Lv 6 Required)`, icon: 'heart-handshake', hotkey: 'R', disabled: rUlt === 0, onClick: () => { if(rUlt > 0 && cd.charm <= 0) game.requestHeroAbility('Charm'); } };

            if (hPts > 0) {
                if (game.heroManager.canLearnSkill(selectedHeroId, 1)) commandSlots[4] = { label: '+ Black Arrow', icon: 'plus', hotkey: 'Z', onClick: () => game.heroManager.learnSkill(selectedHeroId, 1) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 2)) commandSlots[5] = { label: '+ Silence', icon: 'plus', hotkey: 'U', onClick: () => game.heroManager.learnSkill(selectedHeroId, 2) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 3)) commandSlots[6] = { label: '+ Life Drain', icon: 'plus', hotkey: 'I', onClick: () => game.heroManager.learnSkill(selectedHeroId, 3) };
                if (game.heroManager.canLearnSkill(selectedHeroId, 4)) commandSlots[6] = { label: '+ CHARM', icon: 'crown', hotkey: 'O', onClick: () => game.heroManager.learnSkill(selectedHeroId, 4) };
            }
        }

        // Hero Ascendancy Choice Options at Level 6
        if (hLevel >= 6 && HeroProgression.ascendancyPath[selectedHeroId] === 0) {
            if (primaryType === 21) { // Paladin
                commandSlots[3] = { label: '👑 Crusader', icon: 'crown', hotkey: 'C', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 1 }); updateUI(); }, tooltip: { title: 'Ascend to Crusader', desc: '+300 HP, +4 Armor, Holy Radiance Aura dealing 20 holy dmg/s to enemies & healing allies 15 HP/s.' } };
                commandSlots[4] = { label: '⚖️ Inquisitor', icon: 'zap', hotkey: 'V', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 2 }); updateUI(); }, tooltip: { title: 'Ascend to Inquisitor', desc: '+30 Damage, +20 Speed, +40% Holy Smite Damage & 1.5s Silence.' } };
            } else if (primaryType === 36 || primaryType === 15) { // Grave Knight / King
                commandSlots[3] = { label: '🩸 Blood Reaver', icon: 'skull', hotkey: 'C', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 1 }); updateUI(); }, tooltip: { title: 'Ascend to Blood Reaver', desc: '+300 HP, +30% Vampiric Army Lifesteal Aura.' } };
                commandSlots[4] = { label: '💀 Dread Overlord', icon: 'ghost', hotkey: 'V', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 2 }); updateUI(); }, tooltip: { title: 'Ascend to Dread Overlord', desc: '+30 Damage, +20 Speed, Animate Dead raises 6 elite frenzy ghouls.' } };
            } else if (primaryType === 34) { // Stormseer
                commandSlots[3] = { label: '⚡ Stormcaller', icon: 'zap', hotkey: 'C', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 1 }); updateUI(); }, tooltip: { title: 'Ascend to Stormcaller', desc: '+30 Damage, Chain Lightning strikes 8 targets with shock stun.' } };
                commandSlots[4] = { label: '🌿 Earthwarden', icon: 'shield', hotkey: 'V', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 2 }); updateUI(); }, tooltip: { title: 'Ascend to Earthwarden', desc: '+300 HP, Stoneform Earth Ward healing below 40% HP.' } };
            } else if (primaryType === 40) { // Forest Avatar
                commandSlots[3] = { label: '☀️ Solar Warden', icon: 'sun', hotkey: 'C', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 1 }); updateUI(); }, tooltip: { title: 'Ascend to Solar Warden', desc: '+300 HP, Sunfire Radiance heals allies for 20 HP/s.' } };
                commandSlots[4] = { label: '🌑 Void Stalker', icon: 'moon', hotkey: 'V', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 2 }); updateUI(); }, tooltip: { title: 'Ascend to Void Stalker', desc: '+30 Damage, +20 Speed, Void Chaos Splash Attacks.' } };
            } else {
                commandSlots[3] = { label: '✨ Paragon', icon: 'crown', hotkey: 'C', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 1 }); updateUI(); }, tooltip: { title: 'Ascend to Paragon', desc: '+300 HP, +4 Armor, +15 Damage.' } };
                commandSlots[4] = { label: '✨ Vanguard', icon: 'zap', hotkey: 'V', onClick: () => { game.requestUiAction('chooseAscendancy', { actor: selectedHeroId, value: 2 }); updateUI(); }, tooltip: { title: 'Ascend to Vanguard', desc: '+30 Damage, +20 Speed, +2 Armor.' } };
            }
        }

        if (hPts === 0 && HeroProgression.ascendancyPath[selectedHeroId] !== 0) {
            commandSlots[5] = {
                label: isMounted ? 'Dismount' : 'Mount Beast',
                icon: 'shield',
                hotkey: 'V',
                onClick: () => { game.requestUiAction('toggleMount', { actor: selectedHeroId }); updateUI(); },
                tooltip: { title: isMounted ? 'Dismount Hero' : 'Mount Beast Companion', desc: 'Rides bonded Armored Bear or Shadow Panther for +40% movement speed and protective health buffer shield.' }
            };
        }

        // Deposit Relic into Vault
        const hInv = game.heroManager.getInventory(selectedHeroId);
        const hasRelic = hInv.some(s => s && s.itemId.startsWith('relic_'));
        if (hasRelic) {
            commandSlots[6] = {
                label: 'Deposit Relics',
                icon: 'crown',
                hotkey: 'G',
                onClick: () => { game.requestUiAction('depositHeroRelics', { actor: selectedHeroId }); updateUI(); },
                tooltip: { title: 'Deposit Mythic Relics', desc: 'Deposits any carried World Boss Relics into empty pedestals of the nearest friendly Relic Vault.' }
            };
        }

        commandSlots[7] = { label: 'Move / Attack', icon: 'target', hotkey: 'X', onClick: () => { game.interactionMode = 'Command'; }, isActive: game.interactionMode === 'Command' };
        commandSlots[8] = { label: 'Patrol', icon: 'route', hotkey: 'F', onClick: () => { game.interactionMode = 'Patrol'; }, isActive: game.interactionMode === 'Patrol' };
    }
}
