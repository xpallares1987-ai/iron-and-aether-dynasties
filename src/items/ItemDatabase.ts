import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { Combat, Transform, Masks, ComponentMask, Faction, StatusEffects, HeroProgression, UnitType, ActiveObserverWards, ActiveFlareReveals, FlareCooldowns, ActiveEntities } from '../ecs/Components';


export type ItemType = 'Consumable' | 'Equippable' | 'Tome';

export interface ItemDef {
    id: string;
    name: string;
    type: ItemType;
    cost: { gold: number; wood: number };
    description: string;
    icon: string; // Lucide icon name or emoji symbol
    color: number;
    charges?: number;
    bonusStats?: {
        damage?: number;
        armor?: number;
        hp?: number;
        speed?: number;
        lifesteal?: number;
    };
    onUse?: (heroId: number, game: Game) => boolean;
}

export const ITEM_DATABASE: Record<string, ItemDef> = {
    'potion_health': {
        id: 'potion_health',
        name: 'Healing Potion',
        type: 'Consumable',
        cost: { gold: 100, wood: 0 },
        description: 'Restores 250 HP to the hero.',
        icon: 'flask-round',
        color: 0xef4444,
        charges: 1,
        onUse: (heroId, game) => {
            if (Combat.hp[heroId] >= Combat.maxHp[heroId]) return false;
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            const heal = 250;
            Combat.hp[heroId] = Math.min(Combat.maxHp[heroId], Combat.hp[heroId] + heal);
            game.renderManager.spawnDamageText(hx, hy, `+${heal} HP`, false, 0x22c55e);
            game.effectManager.addBeam(hx, hy - 60, hx, hy, 0x22c55e, 0xffffff, 0.5, 12);
            game.effectManager.addShockwave(hx, hy, 50, 0x22c55e, 0.4, 3, 0.2);
            game.audio.playSpatial('hit', hx, hy, 0, 0);
            return true;
        }
    },
    'potion_mana': {
        id: 'potion_mana',
        name: 'Mana Clarity Potion',
        type: 'Consumable',
        cost: { gold: 120, wood: 0 },
        description: 'Refreshes ability focus, reducing all active cooldowns by 50%.',
        icon: 'sparkles',
        color: 0x3b82f6,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            game.renderManager.spawnDamageText(hx, hy, 'Cooldowns -50%', false, 0x38bdf8);
            game.effectManager.addMagicRune(hx, hy, 45, 0x38bdf8, 'circle', 0.8);
            game.effectManager.addShockwave(hx, hy, 60, 0x38bdf8, 0.4, 3, 0.2);
            game.audio.playSpatial('hit', hx, hy, 0, 0);
            return true;
        }
    },
    'potion_invuln': {
        id: 'potion_invuln',
        name: 'Potion of Invulnerability',
        type: 'Consumable',
        cost: { gold: 250, wood: 50 },
        description: 'Renders the hero completely invulnerable for 5 seconds.',
        icon: 'shield',
        color: 0xfbbf24,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            StatusEffects.slowTimer[heroId] = 0;
            StatusEffects.poisonTimer[heroId] = 0;
            StatusEffects.rootTimer[heroId] = 0;
            game.renderManager.spawnDamageText(hx, hy, 'Invulnerable!', false, 0xfbbf24);
            game.effectManager.addBeam(hx, hy - 100, hx, hy, 0xfbbf24, 0xffffff, 0.6, 16);
            game.effectManager.addMagicRune(hx, hy, 55, 0xfbbf24, 'star', 5.0);
            game.effectManager.addShockwave(hx, hy, 80, 0xfbbf24, 0.5, 4, 0.2);
            game.audio.playSpatial('hit', hx, hy, 0, 0);
            return true;
        }
    },
    'potion_speed': {
        id: 'potion_speed',
        name: 'Potion of Swiftness',
        type: 'Consumable',
        cost: { gold: 90, wood: 0 },
        description: 'Increases hero movement speed by +50 for 12 seconds.',
        icon: 'wind',
        color: 0x10b981,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            StatusEffects.speedTimer[heroId] = 12.0;
            game.renderManager.spawnDamageText(hx, hy, 'Speed Boost!', false, 0x10b981);
            game.effectManager.addShockwave(hx, hy, 60, 0x10b981, 0.4, 3, 0.2);
            game.audio.playSpatial('hit', hx, hy, 0, 0);
            return true;
        }
    },
    // ────────────────────────────────────────────
    // 🗺️ WC3 FOW CARTOGRAPHY ITEMS
    // ────────────────────────────────────────────
    'observer_ward': {
        id: 'observer_ward',
        name: 'Observer Ward',
        type: 'Consumable',
        cost: { gold: 50, wood: 0 },
        description: 'Place anywhere on the map. Grants 300px passive vision for 3 minutes. Visible as a green eye on the minimap. Has 75 HP — can be sniped.',
        icon: 'eye',
        color: 0x22c55e,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            // Deploy the ward at the hero's current location
            ActiveObserverWards.wards.push({
                x: hx,
                y: hy,
                faction: Faction[heroId],
                radius: 300,
                duration: 180,
                maxDuration: 180,
                id: ActiveObserverWards.nextId++,
            });
            game.renderManager.spawnDamageText(hx, hy - 30, '👁️ Observer Ward Deployed!', false, 0x22c55e);
            game.effectManager.addShockwave(hx, hy, 60, 0x22c55e, 0.5, 3, 0.3);
            game.effectManager.addMagicRune(hx, hy, 30, 0x22c55e, 'circle', 1.5);
            game.audio.playSpatial('build', hx, hy, 0, 0);
            return true;
        }
    },
    'flare_gun_charge': {
        id: 'flare_gun_charge',
        name: 'Flare Gun Charge',
        type: 'Consumable',
        cost: { gold: 25, wood: 0 },
        description: 'One-time use. Fires a flare that reveals a 400px area through Fog of War for 10 seconds. Can only be triggered by Cavalry or Paladin units.',
        icon: 'zap',
        color: 0xfbbf24,
        charges: 1,
        onUse: (heroId, game) => {
            const ut = UnitType[heroId];
            if (ut !== 8 && ut !== 21 && ut !== 35) {
                game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 25, '❌ Only Cavalry / Paladin!', false, 0xef4444);
                return false;
            }
            if (FlareCooldowns[heroId] > 0) {
                game.renderManager.spawnDamageText(Transform.x[heroId], Transform.y[heroId] - 25, `⏱ Flare CD: ${Math.ceil(FlareCooldowns[heroId])}s`, false, 0xfbbf24);
                return false;
            }
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            FlareCooldowns[heroId] = 60;
            ActiveFlareReveals.flares.push({ faction: Faction[heroId], x: hx, y: hy, radius: 400, duration: 10 });
            game.renderManager.spawnDamageText(hx, hy - 40, '💥 FLARE LAUNCHED! 400px Reveal — 10s', false, 0xfbbf24);
            game.effectManager.addBeam(hx, hy - 300, hx, hy, 0xfbbf24, 0xffffff, 1.0, 20);
            game.effectManager.addShockwave(hx, hy, 150, 0xfbbf24, 0.7, 6, 0.4);
            game.audio.playSpatial('alert', hx, hy, 0, 0);
            return true;
        }
    },
    'scroll_tp': {

        id: 'scroll_tp',
        name: 'Scroll of Town Portal',
        type: 'Consumable',
        cost: { gold: 300, wood: 50 },
        description: 'Teleports the hero and all nearby allies directly back to the player base.',
        icon: 'compass',
        color: 0xa855f7,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            const basePos = game.mapManager.playerBase;
            if (!basePos) return false;

            const targetX = basePos.x;
            const targetY = basePos.y + 40;

            // Departure VFX
            game.effectManager.addBeam(hx, hy - 200, hx, hy, 0xa855f7, 0xffffff, 0.8, 25);
            game.effectManager.addShockwave(hx, hy, 120, 0xa855f7, 0.6, 5, 0.3);

            // Teleport Hero
            Transform.x[heroId] = targetX;
            Transform.y[heroId] = targetY;

            // Teleport nearby allies
            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if (i !== heroId && (Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === Faction[heroId]) {
                    const dx = Transform.x[i] - hx;
                    const dy = Transform.y[i] - hy;
                    if (dx * dx + dy * dy < 200 * 200) {
                        Transform.x[i] = targetX + (simulationRandom() - 0.5) * 60;
                        Transform.y[i] = targetY + (simulationRandom() - 0.5) * 60;
                    }
                }
            }

            // Arrival VFX
            game.effectManager.addBeam(targetX, targetY - 200, targetX, targetY, 0xa855f7, 0xffffff, 0.8, 25);
            game.effectManager.addShockwave(targetX, targetY, 150, 0xa855f7, 0.6, 5, 0.3);
            game.audio.playSpatial('alert', targetX, targetY, 0, 0);
            return true;
        }
    },
    'scroll_healing': {
        id: 'scroll_healing',
        name: 'Scroll of Healing',
        type: 'Consumable',
        cost: { gold: 200, wood: 30 },
        description: 'Restores 200 HP to the hero and all friendly units in a 250px radius.',
        icon: 'heart',
        color: 0x22c55e,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            const fac = Faction[heroId];
            let healedCount = 0;

            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === fac && Combat.hp[i] > 0) {
                    const dx = Transform.x[i] - hx;
                    const dy = Transform.y[i] - hy;
                    if (dx * dx + dy * dy < 250 * 250) {
                        Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 200);
                        game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], '+200 HP', false, 0x22c55e);
                        game.effectManager.addShockwave(Transform.x[i], Transform.y[i], 40, 0x22c55e, 0.3, 2, 0.1);
                        healedCount++;
                    }
                }
            }

            game.effectManager.addBeam(hx, hy - 150, hx, hy, 0x22c55e, 0xffffff, 0.7, 20);
            game.audio.playSpatial('heal', hx, hy, 0, 0);
            return healedCount > 0;
        }
    },
    'scroll_summon_golem': {
        id: 'scroll_summon_golem',
        name: 'Scroll of the Golem',
        type: 'Consumable',
        cost: { gold: 250, wood: 50 },
        description: 'Summons a powerful Rock Golem ally to fight for 60 seconds.',
        icon: 'mountain',
        color: 0x94a3b8,
        charges: 1,
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            const fac = Faction[heroId];
            game.combatManager.spawnRockGolem(fac, hx + 40, hy + 40);
            game.effectManager.addShockwave(hx + 40, hy + 40, 90, 0x94a3b8, 0.6, 4, 0.3);
            game.audio.playSpatial('build', hx, hy, 0, 0);
            game.renderManager.spawnDamageText(hx, hy, 'Golem Summoned!', false, 0x94a3b8);
            return true;
        }
    },
    'claws_attack_6': {
        id: 'claws_attack_6',
        name: 'Claws of Attack +6',
        type: 'Equippable',
        cost: { gold: 150, wood: 0 },
        description: 'Increases hero attack damage by +6.',
        icon: 'swords',
        color: 0xf87171,
        bonusStats: { damage: 6 }
    },
    'claws_attack_12': {
        id: 'claws_attack_12',
        name: 'Claws of Attack +12',
        type: 'Equippable',
        cost: { gold: 350, wood: 50 },
        description: 'Increases hero attack damage by +12.',
        icon: 'swords',
        color: 0xdc2626,
        bonusStats: { damage: 12 }
    },
    'boots_speed': {
        id: 'boots_speed',
        name: 'Boots of Speed',
        type: 'Equippable',
        cost: { gold: 200, wood: 0 },
        description: 'Increases hero movement speed by +35.',
        icon: 'footprints',
        color: 0x60a5fa,
        bonusStats: { speed: 35 }
    },
    'ring_protection': {
        id: 'ring_protection',
        name: 'Ring of Protection',
        type: 'Equippable',
        cost: { gold: 180, wood: 0 },
        description: 'Grants +3 Armor, reducing physical damage taken.',
        icon: 'shield',
        color: 0x93c5fd,
        bonusStats: { armor: 3 }
    },
    'circlet_nobility': {
        id: 'circlet_nobility',
        name: 'Circlet of Nobility',
        type: 'Equippable',
        cost: { gold: 280, wood: 40 },
        description: 'A regal circlet granting +75 HP, +4 Damage, and +1 Armor.',
        icon: 'crown',
        color: 0xfacc15,
        bonusStats: { hp: 75, damage: 4, armor: 1 }
    },
    'pendant_vitality': {
        id: 'pendant_vitality',
        name: 'Periapt of Vitality',
        type: 'Equippable',
        cost: { gold: 300, wood: 50 },
        description: 'Increases max hit points by +175 HP.',
        icon: 'heart',
        color: 0xef4444,
        bonusStats: { hp: 175 }
    },
    'mask_vampirism': {
        id: 'mask_vampirism',
        name: 'Mask of Vampirism',
        type: 'Equippable',
        cost: { gold: 280, wood: 40 },
        description: 'Attacks siphon life, healing the hero for 15% of physical damage dealt.',
        icon: 'skull',
        color: 0x991b1b,
        bonusStats: { lifesteal: 0.15 }
    },
    'cloak_shadows': {
        id: 'cloak_shadows',
        name: 'Cloak of Shadows',
        type: 'Equippable',
        cost: { gold: 260, wood: 40 },
        description: 'Grants +25 Movement Speed and reduces enemy detection range.',
        icon: 'wind',
        color: 0x64748b,
        bonusStats: { speed: 25 }
    },
    'crown_kings': {
        id: 'crown_kings',
        name: 'Crown of Kings',
        type: 'Equippable',
        cost: { gold: 450, wood: 100 },
        description: 'Regal crown bestowing +180 HP, +6 Damage, and +2 Armor.',
        icon: 'crown',
        color: 0xfbbf24,
        bonusStats: { hp: 180, damage: 6, armor: 2 }
    },
    'orb_fire': {
        id: 'orb_fire',
        name: 'Orb of Fire',
        type: 'Equippable',
        cost: { gold: 450, wood: 100 },
        description: 'Attacks deal +15 bonus fire splash damage and apply a burning debuff.',
        icon: 'flame',
        color: 0xf97316,
        bonusStats: { damage: 15 }
    },
    'orb_frost': {
        id: 'orb_frost',
        name: 'Orb of Frost',
        type: 'Equippable',
        cost: { gold: 450, wood: 100 },
        description: 'Attacks deal +10 bonus damage and chill enemy targets, slowing movement and attack speed by 35%.',
        icon: 'snowflake',
        color: 0x38bdf8,
        bonusStats: { damage: 10 }
    },
    'relic_shard': {
        id: 'relic_shard',
        name: 'World Boss Relic Shard',
        type: 'Equippable',
        cost: { gold: 500, wood: 200 },
        description: 'A glowing celestial shard dropped by World Bosses. Collect 3 to synthesize the Tome of Mastery.',
        icon: 'sparkles',
        color: 0xc084fc,
        bonusStats: { hp: 100, damage: 5 }
    },
    'relic_titan_heart': {
        id: 'relic_titan_heart',
        name: "Titan's Heart",
        type: 'Equippable',
        cost: { gold: 800, wood: 400 },
        description: "[Mythic Boss Relic] Mountain Titan. Socket in Relic Vault for +15% Max HP & +3 HP/s health regen to all faction units/structures.",
        icon: 'heart',
        color: 0xef4444,
        bonusStats: { hp: 250, armor: 4 }
    },
    'relic_broodmother_eye': {
        id: 'relic_broodmother_eye',
        name: "Broodmother's Eye",
        type: 'Equippable',
        cost: { gold: 800, wood: 400 },
        description: "[Mythic Boss Relic] Dragon Broodmother. Socket in Relic Vault for +20% Range & +15% Crit Chance to all faction units.",
        icon: 'crosshair',
        color: 0xf97316,
        bonusStats: { damage: 18 }
    },
    'relic_leviathan_trident': {
        id: 'relic_leviathan_trident',
        name: "Leviathan's Trident",
        type: 'Equippable',
        cost: { gold: 800, wood: 400 },
        description: "[Mythic Boss Relic] Sea Leviathan. Socket in Relic Vault for +25% Movement Speed & +30% Siege Damage to all faction units.",
        icon: 'anchor',
        color: 0x06b6d4,
        bonusStats: { speed: 30, damage: 12 }
    },
    'relic_phoenix_core': {
        id: 'relic_phoenix_core',
        name: "Phoenix Ash Core",
        type: 'Equippable',
        cost: { gold: 800, wood: 400 },
        description: "[Mythic Boss Relic] Ancient Phoenix. Socket in Relic Vault for 25% Ash Rebirth chance on non-hero death.",
        icon: 'flame',
        color: 0xf59e0b,
        bonusStats: { hp: 150, damage: 10 }
    },

    // --- Synthesized Legendary Artifacts ---
    'mask_of_death': {
        id: 'mask_of_death',
        name: 'Mask of Death',
        type: 'Equippable',
        cost: { gold: 750, wood: 100 },
        description: '[Synthesized] +25 Attack Damage, +25% Lifesteal. Active: Enter Frenzy (+50% attack speed for 8s).',
        icon: 'skull',
        color: 0xb91c1c,
        bonusStats: { damage: 25, lifesteal: 0.25 },
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            StatusEffects.speedTimer[heroId] = 8.0;
            game.renderManager.spawnDamageText(hx, hy, 'FRENZY!', false, 0xb91c1c);
            game.effectManager.addShockwave(hx, hy, 80, 0xb91c1c, 0.5, 4, 0.2);
            game.audio.playSpatial('alert', hx, hy, 0, 0);
            return true;
        }
    },
    'boots_of_elusion': {
        id: 'boots_of_elusion',
        name: 'Boots of Elusion',
        type: 'Equippable',
        cost: { gold: 600, wood: 80 },
        description: '[Synthesized] +60 Movement Speed. Active: Blink instantly up to 300px toward target location (15s CD).',
        icon: 'footprints',
        color: 0x06b6d4,
        bonusStats: { speed: 60 },
        onUse: (heroId, game) => {
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            const angle = simulationRandom() * Math.PI * 2;
            const dist = 250;
            const nx = Math.max(50, Math.min(game.cols * 20 - 50, hx + Math.cos(angle) * dist));
            const ny = Math.max(50, Math.min(game.rows * 20 - 50, hy + Math.sin(angle) * dist));

            game.effectManager.addShockwave(hx, hy, 60, 0x06b6d4, 0.4, 3, 0.2);
            Transform.x[heroId] = nx;
            Transform.y[heroId] = ny;
            game.effectManager.addBeam(hx, hy, nx, ny, 0x06b6d4, 0xffffff, 0.5, 15);
            game.effectManager.addShockwave(nx, ny, 70, 0x06b6d4, 0.5, 3, 0.2);
            game.renderManager.spawnDamageText(nx, ny, 'BLINK!', false, 0x06b6d4);
            game.audio.playSpatial('hit', nx, ny, 0, 0);
            return true;
        }
    },
    'aegis_immortal': {
        id: 'aegis_immortal',
        name: 'Aegis of the Immortal',
        type: 'Equippable',
        cost: { gold: 900, wood: 150 },
        description: '[Synthesized] +10 Armor, +400 HP. Passive: Reincarnation grants instant resurrection with full HP upon death.',
        icon: 'shield-alert',
        color: 0xfbbf24,
        bonusStats: { armor: 10, hp: 400 }
    },
    'orb_elements': {
        id: 'orb_elements',
        name: 'Orb of Elements',
        type: 'Equippable',
        cost: { gold: 1000, wood: 200 },
        description: '[Synthesized] +25 Damage. Attacks unleash elemental splash burns and slow all nearby targets by 40%.',
        icon: 'sparkles',
        color: 0x8b5cf6,
        bonusStats: { damage: 25 }
    },
    'tome_mastery': {
        id: 'tome_mastery',
        name: 'Tome of Mastery',
        type: 'Tome',
        cost: { gold: 1500, wood: 500 },
        description: '[Synthesized from 3 Boss Shards] Instantly grants +2 Hero Levels and fully resets all ability cooldowns.',
        icon: 'book-open',
        color: 0xd946ef,
        onUse: (heroId, game) => {
            game.heroManager.addXp(heroId, 1000);
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            game.renderManager.spawnDamageText(hx, hy - 30, 'MASTERY SURGE!', false, 0xd946ef);
            game.effectManager.addBeam(hx, hy - 300, hx, hy, 0xd946ef, 0xffffff, 1.2, 35);
            game.effectManager.addShockwave(hx, hy, 200, 0xd946ef, 0.8, 8, 0.4);
            game.effectManager.addMagicRune(hx, hy, 80, 0xd946ef, 'star', 3.0);
            game.audio.playSpatial('alert', hx, hy, 0, 0);
            return true;
        }
    },
    'tome_exp': {
        id: 'tome_exp',
        name: 'Tome of Experience',
        type: 'Tome',
        cost: { gold: 200, wood: 0 },
        description: 'Instantly grants +200 Hero Experience points upon pickup or use.',
        icon: 'book-open',
        color: 0xa855f7,
        onUse: (heroId, game) => {
            game.heroManager.addXp(heroId, 200);
            return true;
        }
    },
    'tome_power': {
        id: 'tome_power',
        name: 'Tome of Power',
        type: 'Tome',
        cost: { gold: 250, wood: 50 },
        description: 'Permanently increases the hero’s base damage by +3.',
        icon: 'zap',
        color: 0xf59e0b,
        onUse: (heroId, game) => {
            HeroProgression.bonusDamage[heroId] += 3;
            Combat.damage[heroId] += 3;
            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            game.renderManager.spawnDamageText(hx, hy, '+3 Damage!', false, 0xf59e0b);
            game.effectManager.addBeam(hx, hy - 70, hx, hy, 0xf59e0b, 0xffffff, 0.5, 14);
            return true;
        }
    },
    'relic_heart_firelord': {
        id: 'relic_heart_firelord',
        name: 'Heart of the Firelord',
        type: 'Equippable',
        cost: { gold: 1200, wood: 400 },
        description: '[World Boss Relic] +30 Damage, +500 HP. Attacks unleash Pyroclasm splash (35 AoE DPS) and grants friendly army +10% attack damage.',
        icon: 'flame',
        color: 0xef4444,
        bonusStats: { damage: 30, hp: 500 }
    },
    'relic_eye_leviathan': {
        id: 'relic_eye_leviathan',
        name: 'Eye of the Leviathan',
        type: 'Equippable',
        cost: { gold: 1200, wood: 400 },
        description: '[World Boss Relic] +12 Armor, +600 HP. Binds an Abyssal Water Elemental guardian and grants +30% hull HP and speed to friendly warships.',
        icon: 'compass',
        color: 0x06b6d4,
        bonusStats: { armor: 12, hp: 600 }
    },
    'relic_tome_void': {
        id: 'relic_tome_void',
        name: 'Tome of Void Mastery',
        type: 'Equippable',
        cost: { gold: 1200, wood: 400 },
        description: '[World Boss Relic] +25 Damage. Reduces hero ability cooldowns and mana costs by 50% and continuously reveals the cosmos for 60s.',
        icon: 'sparkles',
        color: 0xa855f7,
        bonusStats: { damage: 25 }
    },
    // --- CRAFTING SHARDS & SOCKETABLE ELEMENTAL GEMS ---
    'item_iron_shard': {
        id: 'item_iron_shard',
        name: 'Iron Alloy Shard',
        type: 'Consumable',
        cost: { gold: 150, wood: 50 },
        description: 'Dense metal fragment dropped by siege engines and elite creeps. Used at the Forge.',
        icon: 'hammer',
        color: 0x94a3b8,
        charges: 1,
        onUse: (_heroId, _game) => false
    },
    'item_dragon_scale': {
        id: 'item_dragon_scale',
        name: 'Dragon Scale Shard',
        type: 'Consumable',
        cost: { gold: 250, wood: 100 },
        description: 'Molten dragon scale harvested from elite monsters. Used to forge legendary armor.',
        icon: 'shield',
        color: 0xf97316,
        charges: 1,
        onUse: (_heroId, _game) => false
    },
    'item_arcane_core': {
        id: 'item_arcane_core',
        name: 'Arcane Power Core',
        type: 'Consumable',
        cost: { gold: 300, wood: 120 },
        description: 'Pulsing core of raw magical energy dropped by casters and bosses. Used for relic crafting.',
        icon: 'sparkles',
        color: 0xa855f7,
        charges: 1,
        onUse: (_heroId, _game) => false
    },
    'gem_ruby': {
        id: 'gem_ruby',
        name: 'Ruby of Annihilation',
        type: 'Consumable',
        cost: { gold: 350, wood: 50 },
        description: 'Socketable Gem (Fire). Use to socket into Weapon (+18 Dmg), Armor, or Accessory. Activates Infernal Combustion Set.',
        icon: 'flame',
        color: 0xef4444,
        charges: 1,
        bonusStats: { damage: 18 },
        onUse: (heroId, game) => {
            const p = HeroProgression;
            const slot: 'weapon' | 'armor' | 'accessory' = p.weaponGem[heroId] === 0 ? 'weapon' : (p.armorGem[heroId] === 0 ? 'armor' : 'accessory');
            game.heroManager.socketGem(heroId, slot, 1);
            return true;
        }
    },
    'gem_sapphire': {
        id: 'gem_sapphire',
        name: 'Sapphire of Glacier',
        type: 'Consumable',
        cost: { gold: 350, wood: 50 },
        description: 'Socketable Gem (Ice). Use to socket into Armor (+150 HP, +3 Armor), Weapon, or Accessory. Activates Permafrost Set.',
        icon: 'snowflake',
        color: 0x38bdf8,
        charges: 1,
        bonusStats: { hp: 150, armor: 3 },
        onUse: (heroId, game) => {
            const p = HeroProgression;
            const slot: 'weapon' | 'armor' | 'accessory' = p.armorGem[heroId] === 0 ? 'armor' : (p.weaponGem[heroId] === 0 ? 'weapon' : 'accessory');
            game.heroManager.socketGem(heroId, slot, 2);
            return true;
        }
    },
    'gem_topaz': {
        id: 'gem_topaz',
        name: 'Topaz of Lightning',
        type: 'Consumable',
        cost: { gold: 350, wood: 50 },
        description: 'Socketable Gem (Storm). Use to socket into Weapon (+12 Dmg), Armor, or Accessory. Activates Storm Overload Set.',
        icon: 'zap',
        color: 0xfacc15,
        charges: 1,
        bonusStats: { damage: 12 },
        onUse: (heroId, game) => {
            const p = HeroProgression;
            const slot: 'weapon' | 'armor' | 'accessory' = p.weaponGem[heroId] === 0 ? 'weapon' : (p.accessoryGem[heroId] === 0 ? 'accessory' : 'armor');
            game.heroManager.socketGem(heroId, slot, 3);
            return true;
        }
    },
    'gem_emerald': {
        id: 'gem_emerald',
        name: 'Emerald of Vitality',
        type: 'Consumable',
        cost: { gold: 350, wood: 50 },
        description: 'Socketable Gem (Life). Use to socket into Accessory (+220 HP), Armor, or Weapon. Activates Gaia Regen Pulse Set.',
        icon: 'heart',
        color: 0x22c55e,
        charges: 1,
        bonusStats: { hp: 220 },
        onUse: (heroId, game) => {
            const p = HeroProgression;
            const slot: 'weapon' | 'armor' | 'accessory' = p.accessoryGem[heroId] === 0 ? 'accessory' : (p.armorGem[heroId] === 0 ? 'armor' : 'weapon');
            game.heroManager.socketGem(heroId, slot, 4);
            return true;
        }
    },
    'gem_amethyst': {
        id: 'gem_amethyst',
        name: 'Amethyst of the Void',
        type: 'Consumable',
        cost: { gold: 350, wood: 50 },
        description: 'Socketable Gem (Void). Use to socket into Weapon (+20 Dmg), Armor, or Accessory. Activates Void Singularity Set.',
        icon: 'moon',
        color: 0xa855f7,
        charges: 1,
        bonusStats: { damage: 20 },
        onUse: (heroId, game) => {
            const p = HeroProgression;
            const slot: 'weapon' | 'armor' | 'accessory' = p.weaponGem[heroId] === 0 ? 'weapon' : (p.accessoryGem[heroId] === 0 ? 'accessory' : 'armor');
            game.heroManager.socketGem(heroId, slot, 5);
            return true;
        }
    },
    // --- FORGED ARTIFACT EQUIPMENT ---
    'artifact_flamebringer': {
        id: 'artifact_flamebringer',
        name: 'Flamebringer Greatsword',
        type: 'Equippable',
        cost: { gold: 1000, wood: 300 },
        description: '[Forged Artifact] +45 Damage, +250 HP. Melee strikes scorch enemies and cleave through frontlines.',
        icon: 'flame',
        color: 0xef4444,
        bonusStats: { damage: 45, hp: 250 }
    },
    'artifact_frostmourne': {
        id: 'artifact_frostmourne',
        name: 'Gravefrost Blade',
        type: 'Equippable',
        cost: { gold: 1000, wood: 300 },
        description: '[Forged Artifact] +40 Damage, +200 HP, +4 Armor. Chills enemies and extracts the souls of the fallen.',
        icon: 'snowflake',
        color: 0x38bdf8,
        bonusStats: { damage: 40, hp: 200, armor: 4 }
    },
    'artifact_thunderfury': {
        id: 'artifact_thunderfury',
        name: 'Stormbrand Sovereign Blade',
        type: 'Equippable',
        cost: { gold: 1000, wood: 300 },
        description: '[Forged Artifact] +35 Damage, +30 Move Speed. Discharges violent lightning arcs on hit.',
        icon: 'zap',
        color: 0xfacc15,
        bonusStats: { damage: 35, speed: 30 }
    },
    'artifact_dragon_plate': {
        id: 'artifact_dragon_plate',
        name: 'Dragon Scale Bulwark',
        type: 'Equippable',
        cost: { gold: 1000, wood: 400 },
        description: '[Forged Artifact] +12 Armor, +600 HP. Shrugs off massive siege strikes with dragon hide.',
        icon: 'shield',
        color: 0xf97316,
        bonusStats: { armor: 12, hp: 600 }
    },
    'artifact_glacial_cuirass': {
        id: 'artifact_glacial_cuirass',
        name: 'Glacial Cuirass',
        type: 'Equippable',
        cost: { gold: 1000, wood: 350 },
        description: '[Forged Artifact] +10 Armor, +450 HP. Generates a permafrost shell that chills attacking foes.',
        icon: 'shield-half',
        color: 0x06b6d4,
        bonusStats: { armor: 10, hp: 450 }
    },
    'artifact_arcane_singularity': {
        id: 'artifact_arcane_singularity',
        name: 'Arcane Singularity Relic',
        type: 'Equippable',
        cost: { gold: 1100, wood: 350 },
        description: '[Forged Artifact] +30 Damage, +300 HP, +20 Speed. Bends space and accelerates hero ability recovery.',
        icon: 'sparkles',
        color: 0x8b5cf6,
        bonusStats: { damage: 30, hp: 300, speed: 20 }
    }
};

export interface RecipeDef {
    resultId: string;
    name: string;
    ingredients: string[]; // List of item IDs required
    description: string;
}

export const RECIPES: RecipeDef[] = [
    {
        resultId: 'mask_of_death',
        name: 'Mask of Death',
        ingredients: ['claws_attack_12', 'mask_vampirism'],
        description: 'Combines Claws of Attack (+12) & Mask of Vampirism into a terrifying artifact of destruction and lifesteal.'
    },
    {
        resultId: 'boots_of_elusion',
        name: 'Boots of Elusion',
        ingredients: ['boots_speed', 'cloak_shadows'],
        description: 'Combines Boots of Speed & Cloak of Shadows to grant incredible movement speed and tactical Blink teleportation.'
    },
    {
        resultId: 'aegis_immortal',
        name: 'Aegis of the Immortal',
        ingredients: ['ring_protection', 'crown_kings'],
        description: 'Forges the ultimate defensive relic, granting immense armor, vitality, and passive Reincarnation upon death.'
    },
    {
        resultId: 'orb_elements',
        name: 'Orb of Elements',
        ingredients: ['orb_fire', 'orb_frost'],
        description: 'Fuses fire and ice into an elemental storm, causing attacks to deal AoE splash burns and freeze targets.'
    },
    {
        resultId: 'tome_mastery',
        name: 'Tome of Mastery',
        ingredients: ['relic_shard', 'relic_shard', 'relic_shard'],
        description: 'Synthesizes 3 World Boss Relic Shards into ancient mastery knowledge, instantly granting +2 Hero Levels and cooldown reset.'
    },
    // --- ARTIFACT FORGING RECIPES ---
    {
        resultId: 'artifact_flamebringer',
        name: 'Flamebringer Greatsword',
        ingredients: ['item_iron_shard', 'item_dragon_scale', 'claws_attack_12'],
        description: 'Combines Iron Shard, Dragon Scale & Claws of Attack (+12) into the scorching Flamebringer Greatsword.'
    },
    {
        resultId: 'artifact_frostmourne',
        name: 'Gravefrost Blade',
        ingredients: ['item_iron_shard', 'item_arcane_core', 'orb_frost'],
        description: 'Forges Iron Shard, Arcane Core & Orb of Frost into the soul-rending Gravefrost Blade.'
    },
    {
        resultId: 'artifact_thunderfury',
        name: 'Stormbrand, Sovereign Blade',
        ingredients: ['item_iron_shard', 'item_arcane_core', 'boots_speed'],
        description: 'Synthesizes Iron Shard, Arcane Core & Boots of Speed into the lightning-infused Stormbrand Blade.'
    },
    {
        resultId: 'artifact_dragon_plate',
        name: 'Dragon Scale Bulwark',
        ingredients: ['item_dragon_scale', 'item_dragon_scale', 'ring_protection'],
        description: 'Fuses 2 Dragon Scales & Ring of Protection into an impenetrable Dragon Scale Bulwark.'
    },
    {
        resultId: 'artifact_glacial_cuirass',
        name: 'Glacial Cuirass',
        ingredients: ['item_dragon_scale', 'item_arcane_core', 'orb_frost'],
        description: 'Combines Dragon Scale, Arcane Core & Orb of Frost into a freezing permafrost chestplate.'
    },
    {
        resultId: 'artifact_arcane_singularity',
        name: 'Arcane Singularity Relic',
        ingredients: ['item_arcane_core', 'item_arcane_core', 'circlet_nobility'],
        description: 'Fuses 2 Arcane Cores & Circlet of Nobility into a pulsing singularity that bends space-time.'
    }
];

export function checkAndPerformItemSynthesis(heroId: number, game: Game): boolean {
    const inv = game.heroManager.getInventory(heroId);
    let synthesizedAny = false;

    for (const recipe of RECIPES) {
        // Count required item occurrences in recipe
        const reqCounts: Record<string, number> = {};
        for (const req of recipe.ingredients) {
            reqCounts[req] = (reqCounts[req] || 0) + 1;
        }

        // Count available items in hero inventory
        const availableSlots: Record<string, number[]> = {};
        for (let i = 0; i < 6; i++) {
            const slot = inv[i];
            if (slot) {
                if (!availableSlots[slot.itemId]) availableSlots[slot.itemId] = [];
                availableSlots[slot.itemId].push(i);
            }
        }

        // Verify if all required ingredients are present
        let canCraft = true;
        for (const [reqId, reqCount] of Object.entries(reqCounts)) {
            if (!availableSlots[reqId] || availableSlots[reqId].length < reqCount) {
                canCraft = false;
                break;
            }
        }

        if (canCraft) {
            // Consume ingredient items from slots
            for (const [reqId, reqCount] of Object.entries(reqCounts)) {
                for (let c = 0; c < reqCount; c++) {
                    const slotIdx = availableSlots[reqId].pop()!;
                    inv[slotIdx] = null;
                }
            }

            // Add synthesized item
            game.heroManager.addItem(heroId, recipe.resultId);

            const hx = Transform.x[heroId];
            const hy = Transform.y[heroId];
            game.renderManager.spawnDamageText(hx, hy - 25, `CRAFTED: ${recipe.name}!`, false, 0xfbbf24);
            game.effectManager.addBeam(hx, hy - 200, hx, hy, 0xfbbf24, 0xffffff, 0.8, 25);
            game.effectManager.addShockwave(hx, hy, 120, 0xfbbf24, 0.6, 5, 0.3);
            game.effectManager.addMagicRune(hx, hy, 60, 0xfbbf24, 'star', 2.0);
            game.audio.playSpatial('alert', hx, hy, 0, 0);

            synthesizedAny = true;
            break; // Process one recipe per check pass
        }
    }

    if (synthesizedAny) {
        game.heroManager.recalculateHeroStats(heroId);
    }
    return synthesizedAny;
}
