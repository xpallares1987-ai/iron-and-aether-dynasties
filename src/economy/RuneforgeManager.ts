import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    Masks, ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, HitFlashTimer, StatusEffects, HeroRunes,
    ObeliskState, RelicVaultState, HeroCooldowns, snapshotActiveEntities
} from '../ecs/Components';

export class RuneforgeManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnRuneforge(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 25;
        Render.color[id] = 0x8b5cf6;
        Faction[id] = faction;
        UnitType[id] = 109; // Mystic Runeforge
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1400;
        Combat.maxHp[id] = 1400;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;
        return id;
    }

    public socketHeroRune(heroId: number, slot: 'weapon' | 'armor', runeType: number): boolean {
        if (Masks[heroId] === 0 || (Masks[heroId] & ComponentMask.Hero) === 0) return false;
        const runeNames = ['', 'Fire (Splash & Burn)', 'Frost (Slow & Nova)', 'Storm (Chain Lightning)', 'Void (Lifesteal & Shred)', 'Earth (Armor & Granite Shock)'];
        const runeColors = [0xffffff, 0xef4444, 0x38bdf8, 0xfacc15, 0xa855f7, 0x22c55e];

        if (slot === 'weapon') {
            HeroRunes.weaponRune[heroId] = runeType;
        } else {
            HeroRunes.armorRune[heroId] = runeType;
            if (runeType === 5) { // Earth Rune grants +200 max HP
                Combat.maxHp[heroId] += 200;
                Combat.hp[heroId] = Math.min(Combat.maxHp[heroId], Combat.hp[heroId] + 200);
            }
        }

        const hx = Transform.x[heroId];
        const hy = Transform.y[heroId];
        const name = runeNames[runeType] || 'Elemental Rune';
        const color = runeColors[runeType] || 0xffffff;

        this.game.renderManager.spawnDamageText(hx, hy - 25, `✨ Enchanted: ${name}!`, false, color);
        this.game.audio.playHeroSpellSound('HolyLight', hx, hy, this.game.camera.x, this.game.camera.y);
        this.game.effectManager.addMagicRune(hx, hy, 40, color, 'star', 1.5);
        this.game.effectManager.addShockwave(hx, hy, 60, color, 0.4, 4, 0.2);
        return true;
    }

    public craftAndSocketNearestHero(runeforgeId: number, slot: 'weapon' | 'armor', runeType: number): boolean {
        const fac = Faction[runeforgeId];
        const fx = Transform.x[runeforgeId];
        const fy = Transform.y[runeforgeId];

        // Cost: 75 Gold, 50 Stone
        if (fac === 0) {
            if (this.game.resources < 75 || this.game.stone < 50) {
                this.game.renderManager.spawnDamageText(fx, fy - 20, 'Need 75 Gold, 50 Stone', false, 0xef4444);
                return false;
            }
        } else {
            if (this.game.aiDirector.gold < 75 || this.game.aiDirector.myStone < 50) return false;
        }

        // Find nearest friendly hero
        let nearestHero = -1;
        let minDistSq = Infinity;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Hero) !== 0 && Faction[i] === fac && Combat.hp[i] > 0) {
                const dSq = (Transform.x[i] - fx) ** 2 + (Transform.y[i] - fy) ** 2;
                if (dSq < minDistSq) {
                    minDistSq = dSq;
                    nearestHero = i;
                }
            }
        }

        if (nearestHero === -1) {
            if (fac === 0) this.game.renderManager.spawnDamageText(fx, fy - 20, 'No Friendly Hero Nearby', false, 0xef4444);
            return false;
        }

        // Deduct cost
        if (fac === 0) {
            this.game.resources -= 75;
            this.game.stone -= 50;
        } else {
            this.game.aiDirector.gold -= 75;
            this.game.aiDirector.myStone -= 50;
        }

        return this.socketHeroRune(nearestHero, slot, runeType);
    }

    public spawnAncientObelisk(obeliskType: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 26;
        Render.color[id] = obeliskType === 1 ? 0xf59e0b : (obeliskType === 2 ? 0x818cf8 : (obeliskType === 3 ? 0x06b6d4 : 0x10b981));
        Faction[id] = 2; // Neutral
        UnitType[id] = 116; // Ancient Obelisk
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 2500;
        Combat.maxHp[id] = 2500;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        ObeliskState.obeliskType[id] = obeliskType;
        ObeliskState.controllingFaction[id] = 2; // Neutral
        ObeliskState.channelProgress[id] = 0;
        ObeliskState.channelingFaction[id] = 2;
        ObeliskState.chargeTimer[id] = 45.0; // Start halfway charged
        ObeliskState.isReady[id] = 0;
        ObeliskState.activeMiracleTimer[id] = 0;

        return id;
    }

    public invokeDivineMiracle(obeliskId: number, targetX: number, targetY: number, faction?: number): boolean {
        if (Masks[obeliskId] === 0 || UnitType[obeliskId] !== 116) return false;
        if (faction !== undefined && ObeliskState.controllingFaction[obeliskId] !== faction) return false;
        if (ObeliskState.isReady[obeliskId] === 0) return false;

        const oType = ObeliskState.obeliskType[obeliskId];
        const fac = ObeliskState.controllingFaction[obeliskId];

        ObeliskState.isReady[obeliskId] = 0;
        ObeliskState.chargeTimer[obeliskId] = 0;
        ObeliskState.miracleTargetX[obeliskId] = targetX;
        ObeliskState.miracleTargetY[obeliskId] = targetY;

        const names = ['', '☀️ SOLAR METEOR SHOWER', '🌙 TOTAL ECLIPSE', '⚡ THUNDER TEMPEST', '🛡️ DIVINE AEGIS'];
        const colors = [0xffffff, 0xf59e0b, 0x818cf8, 0x06b6d4, 0x10b981];

        this.game.renderManager.spawnDamageText(targetX, targetY - 40, `✨ ${names[oType]} INVOKED!`, false, colors[oType]);
        this.game.effectManager.addBeam(targetX, targetY - 400, targetX, targetY, colors[oType], 0xffffff, 2.0, 50);
        this.game.effectManager.addShockwave(targetX, targetY, 250, colors[oType], 1.2, 10, 0.5);
        this.game.effectManager.addMagicRune(targetX, targetY, 100, colors[oType], 'star', 4.0);

        if (oType === 1) { // Solar Meteor Shower: 5 seconds duration
            ObeliskState.activeMiracleTimer[obeliskId] = 5.0;
            this.game.cameraShake = 15;
            this.game.audio.playHeroSpellSound('Meteor', targetX, targetY, this.game.camera.x, this.game.camera.y);
        } else if (oType === 2) { // Total Eclipse: 30 seconds duration
            ObeliskState.activeMiracleTimer[obeliskId] = 30.0;
            this.game.audio.playHeroSpellSound('Silence', targetX, targetY, this.game.camera.x, this.game.camera.y);
        } else if (oType === 3) { // Thunder Tempest: 10 seconds duration
            ObeliskState.activeMiracleTimer[obeliskId] = 10.0;
            this.game.audio.playHeroSpellSound('ChainLightning', targetX, targetY, this.game.camera.x, this.game.camera.y);
        } else if (oType === 4) { // Divine Aegis: 15 seconds duration
            ObeliskState.activeMiracleTimer[obeliskId] = 15.0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === fac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    Combat.hp[i] = Math.min(Combat.maxHp[i] + 500, Combat.hp[i] + 500);
                }
            }
            this.game.audio.playHeroSpellSound('HolyLight', targetX, targetY, this.game.camera.x, this.game.camera.y);
        }

        return true;
    }

    public rushObeliskCharge(obeliskId: number): boolean {
        if (Masks[obeliskId] === 0 || UnitType[obeliskId] !== 116) return false;
        const fac = ObeliskState.controllingFaction[obeliskId];
        if (fac === 0) {
            if (this.game.resources < 150 || this.game.wood < 100) {
                this.game.renderManager.spawnDamageText(Transform.x[obeliskId], Transform.y[obeliskId] - 25, 'Need 150g, 100w for Sacrifice', false, 0xef4444);
                return false;
            }
            this.game.resources -= 150;
            this.game.wood -= 100;
        } else {
            if (this.game.aiDirector.gold < 150 || this.game.aiDirector.myWood < 100) return false;
            this.game.aiDirector.gold -= 150;
            this.game.aiDirector.myWood -= 100;
        }

        ObeliskState.chargeTimer[obeliskId] = 90.0;
        ObeliskState.isReady[obeliskId] = 1;
        const ox = Transform.x[obeliskId];
        const oy = Transform.y[obeliskId];
        this.game.renderManager.spawnDamageText(ox, oy - 30, '⚡ DIVINE CHARGE RUSHED (100%)!', false, 0xfbbf24);
        this.game.effectManager.addShockwave(ox, oy, 160, 0xfbbf24, 0.8, 6, 0.3);
        this.game.audio.playSpatial('heal', ox, oy, 0, 0);
        return true;
    }

    public spawnRelicVault(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat |
            ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected
        );
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 30;
        Render.color[id] = 0xfef08a; // Warm marble gold
        Faction[id] = faction;
        UnitType[id] = 117; // Relic Vault
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 1800;
        Combat.maxHp[id] = 1800;
        Combat.damage[id] = 0;
        Combat.attackRange[id] = 0;

        RelicVaultState.pedestal1[id] = 0;
        RelicVaultState.pedestal2[id] = 0;
        RelicVaultState.pedestal3[id] = 0;
        RelicVaultState.activeCd1[id] = 0;
        RelicVaultState.activeCd2[id] = 0;
        RelicVaultState.activeCd3[id] = 0;
        RelicVaultState.activeBuffTimer1[id] = 0;
        RelicVaultState.activeBuffTimer2[id] = 0;
        RelicVaultState.activeBuffTimer3[id] = 0;

        const col = Math.floor(x / 20);
        const row = Math.floor(y / 20);
        for (let c = col - 1; c <= col + 1; c++) {
            for (let r = row - 1; r <= row + 1; r++) {
                this.game.pathfindingManager.toggleObstacle(c, r, true);
            }
        }

        this.game.renderManager.spawnDamageText(x, y - 30, '🏛️ Relic Vault Constructed', false, 0xfef08a);
        this.game.audio.playSpatial('build', x, y, 0, 0);
        return id;
    }

    public socketRelic(vaultId: number, slot: 1 | 2 | 3, relicType: number): boolean {
        if (Masks[vaultId] === 0 || UnitType[vaultId] !== 117) return false;
        if (slot === 1) RelicVaultState.pedestal1[vaultId] = relicType;
        else if (slot === 2) RelicVaultState.pedestal2[vaultId] = relicType;
        else if (slot === 3) RelicVaultState.pedestal3[vaultId] = relicType;

        const vx = Transform.x[vaultId];
        const vy = Transform.y[vaultId];
        const names = ['', "Titan's Heart", "Broodmother's Eye", "Leviathan's Trident", "Phoenix Ash Core", "Heart of the Firelord", "Eye of the Leviathan", "Tome of Void Mastery"];
        const colors = [0xffffff, 0xef4444, 0xf97316, 0x06b6d4, 0xf59e0b, 0xef4444, 0x06b6d4, 0xa855f7];
        this.game.renderManager.spawnDamageText(vx, vy - 35, `✨ SOCKETED: ${names[relicType]}!`, false, colors[relicType]);
        this.game.effectManager.addBeam(vx, vy - 250, vx, vy, colors[relicType], 0xffffff, 1.2, 35);
        this.game.effectManager.addShockwave(vx, vy, 180, colors[relicType], 0.8, 6, 0.35);
        this.game.audio.playSpatial('alert', vx, vy, 0, 0);
        return true;
    }

    public unsocketRelic(vaultId: number, slot: 1 | 2 | 3): boolean {
        if (Masks[vaultId] === 0 || UnitType[vaultId] !== 117) return false;
        let rType = 0;
        if (slot === 1) { rType = RelicVaultState.pedestal1[vaultId]; RelicVaultState.pedestal1[vaultId] = 0; }
        else if (slot === 2) { rType = RelicVaultState.pedestal2[vaultId]; RelicVaultState.pedestal2[vaultId] = 0; }
        else if (slot === 3) { rType = RelicVaultState.pedestal3[vaultId]; RelicVaultState.pedestal3[vaultId] = 0; }

        if (rType === 0) return false;
        const itemKeys = ['', 'relic_titan_heart', 'relic_broodmother_eye', 'relic_leviathan_trident', 'relic_phoenix_core', 'relic_heart_firelord', 'relic_eye_leviathan', 'relic_tome_void'];
        this.game.heroManager.spawnGroundItem(itemKeys[rType], Transform.x[vaultId] + 40, Transform.y[vaultId] + 40);
        return true;
    }

    public activateRelicPower(vaultId: number, slot: 1 | 2 | 3): boolean {
        if (Masks[vaultId] === 0 || UnitType[vaultId] !== 117) return false;
        let rType = 0;
        let cd = 0;
        if (slot === 1) { rType = RelicVaultState.pedestal1[vaultId]; cd = RelicVaultState.activeCd1[vaultId]; }
        else if (slot === 2) { rType = RelicVaultState.pedestal2[vaultId]; cd = RelicVaultState.activeCd2[vaultId]; }
        else if (slot === 3) { rType = RelicVaultState.pedestal3[vaultId]; cd = RelicVaultState.activeCd3[vaultId]; }

        if (rType === 0 || cd > 0) return false;

        const fac = Faction[vaultId];
        const vx = Transform.x[vaultId];
        const vy = Transform.y[vaultId];

        if (slot === 1) { RelicVaultState.activeCd1[vaultId] = 60.0; RelicVaultState.activeBuffTimer1[vaultId] = 15.0; }
        else if (slot === 2) { RelicVaultState.activeCd2[vaultId] = 60.0; RelicVaultState.activeBuffTimer2[vaultId] = 12.0; }
        else if (slot === 3) { RelicVaultState.activeCd3[vaultId] = 60.0; RelicVaultState.activeBuffTimer3[vaultId] = 6.0; }

        if (rType === 1) { // Titan's Fortitude: +10 armor & 50% melee reflection to all structures
            this.game.renderManager.spawnDamageText(vx, vy - 40, "🏛️ TITAN'S FORTITUDE ACTIVATED!", false, 0xef4444);
            this.game.effectManager.addShockwave(vx, vy, 300, 0xef4444, 1.2, 8, 0.4);
            this.game.audio.playSpatial('alert', vx, vy, 0, 0);
        } else if (rType === 2) { // Dragon's Scorn: Dragonflame burn on all attacks for 12s
            this.game.renderManager.spawnDamageText(vx, vy - 40, "🔥 DRAGON'S SCORN ACTIVATED!", false, 0xf97316);
            this.game.effectManager.addShockwave(vx, vy, 300, 0xf97316, 1.2, 8, 0.4);
            this.game.audio.playHeroSpellSound('Meteor', vx, vy, this.game.camera.x, this.game.camera.y);
        } else if (rType === 3) { // Tidal Surge: Giant tidal wave slowing enemies by 40%
            this.game.renderManager.spawnDamageText(vx, vy - 40, "🌊 TIDAL SURGE RELEASED!", false, 0x06b6d4);
            this.game.effectManager.addShockwave(vx, vy, 400, 0x06b6d4, 1.5, 10, 0.5);
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] !== fac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    StatusEffects.slowTimer[i] = 6.0;
                    Transform.x[i] += (simulationRandom() - 0.5) * 30;
                    Transform.y[i] += (simulationRandom() - 0.5) * 30;
                }
            }
            this.game.audio.playSpatial('hit', vx, vy, 0, 0);
        } else if (rType === 4) { // Rebirth Fanfare: Instantly resets all friendly hero ability cooldowns
            this.game.renderManager.spawnDamageText(vx, vy - 40, "🔥 PHOENIX REBIRTH FANFARE!", false, 0xf59e0b);
            this.game.effectManager.addBeam(vx, vy - 400, vx, vy, 0xf59e0b, 0xffffff, 1.5, 45);
            for (const h of snapshotActiveEntities()) {
                if (Faction[h] === fac && (Masks[h] & ComponentMask.Hero) !== 0 && Combat.hp[h] > 0) {
                    HeroCooldowns.battleCry[h] = 0;
                    HeroCooldowns.meteor[h] = 0;
                    HeroCooldowns.reinforce[h] = 0;
                    HeroCooldowns.meteorSwarm[h] = 0;
                    HeroCooldowns.heal[h] = 0;
                    HeroCooldowns.smite[h] = 0;
                    HeroCooldowns.resurrection[h] = 0;
                    HeroCooldowns.fireball[h] = 0;
                    HeroCooldowns.blizzard[h] = 0;
                    HeroCooldowns.massTeleport[h] = 0;
                    HeroCooldowns.chainLightning[h] = 0;
                    HeroCooldowns.feralSpirit[h] = 0;
                    HeroCooldowns.earthquake[h] = 0;
                    HeroCooldowns.deathCoil[h] = 0;
                    HeroCooldowns.deathPact[h] = 0;
                    HeroCooldowns.animateDead[h] = 0;
                    HeroCooldowns.frostNova[h] = 0;
                    HeroCooldowns.frostArmor[h] = 0;
                    HeroCooldowns.darkRitual[h] = 0;
                    HeroCooldowns.deathAndDecay[h] = 0;
                    HeroCooldowns.entanglingRoots[h] = 0;
                    HeroCooldowns.overgrowth[h] = 0;
                    HeroCooldowns.starfall[h] = 0;
                    this.game.renderManager.spawnDamageText(Transform.x[h], Transform.y[h] - 30, '⚡ ALL COOLDOWNS RESET!', false, 0xf59e0b);
                }
            }
            this.game.audio.playHeroSpellSound('HolyLight', vx, vy, this.game.camera.x, this.game.camera.y);
        } else if (rType === 5) { // Heart of the Firelord: Pyroclasm Cataclysm (150 AoE fire dmg to all foes)
            this.game.renderManager.spawnDamageText(vx, vy - 40, "🔥 PYROCLASM CATACLYSM UNLEASHED!", false, 0xef4444);
            this.game.effectManager.addShockwave(vx, vy, 500, 0xef4444, 1.5, 12, 0.5);
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] !== fac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    Combat.hp[i] -= 150;
                    HitFlashTimer[i] = 0.4;
                }
            }
            this.game.audio.playHeroSpellSound('Meteor', vx, vy, this.game.camera.x, this.game.camera.y);
        } else if (rType === 6) { // Eye of the Leviathan: Abyssal Deluge (Spawns 2 Water Elementals & empowers fleet)
            this.game.renderManager.spawnDamageText(vx, vy - 40, "🌊 ABYSSAL DELUGE INVOKED!", false, 0x06b6d4);
            this.combatManager.spawnTotemWolf(fac, vx - 40, vy);
            this.combatManager.spawnTotemWolf(fac, vx + 40, vy);
            this.game.effectManager.addShockwave(vx, vy, 350, 0x06b6d4, 1.2, 8, 0.4);
            this.game.audio.playSpatial('alert', vx, vy, 0, 0);
        } else if (rType === 7) { // Tome of Void Mastery: Void Singularity & Cosmic Reveal
            this.game.renderManager.spawnDamageText(vx, vy - 40, "👁️ VOID SINGULARITY OPENED!", false, 0xa855f7);
            this.game.effectManager.addBeam(vx, vy - 500, vx, vy, 0xa855f7, 0xffffff, 2.0, 60);
            this.game.effectManager.addMagicRune(vx, vy, 120, 0xa855f7, 'star', 5.0);
            this.game.audio.playSpatial('alert', vx, vy, 0, 0);
        }

        return true;
    }

    public depositHeroRelicsIntoNearestVault(heroId: number): boolean {
        if (!this.game.heroManager.isHero(heroId)) return false;
        const fac = Faction[heroId];
        let vaultId = -1;
        let minD = Infinity;

        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === fac && UnitType[i] === 117 && Combat.hp[i] > 0) {
                const d = (Transform.x[i] - Transform.x[heroId]) ** 2 + (Transform.y[i] - Transform.y[heroId]) ** 2;
                if (d < minD) { minD = d; vaultId = i; }
            }
        }

        if (vaultId === -1) return false;

        const inv = this.game.heroManager.getInventory(heroId);
        let deposited = false;
        const relicMap: Record<string, number> = {
            'relic_titan_heart': 1,
            'relic_broodmother_eye': 2,
            'relic_leviathan_trident': 3,
            'relic_phoenix_core': 4,
            'relic_heart_firelord': 5,
            'relic_eye_leviathan': 6,
            'relic_tome_void': 7
        };

        for (let s = 0; s < inv.length; s++) {
            const itm = inv[s];
            if (itm && relicMap[itm.itemId]) {
                const rType = relicMap[itm.itemId];
                let targetSlot: 1 | 2 | 3 | null = null;
                if (RelicVaultState.pedestal1[vaultId] === 0) targetSlot = 1;
                else if (RelicVaultState.pedestal2[vaultId] === 0) targetSlot = 2;
                else if (RelicVaultState.pedestal3[vaultId] === 0) targetSlot = 3;

                if (targetSlot) {
                    this.socketRelic(vaultId, targetSlot, rType);
                    inv[s] = null;
                    deposited = true;
                }
            }
        }

        if (deposited) this.game.heroManager.recalculateHeroStats(heroId);
        return deposited;
    }
}
