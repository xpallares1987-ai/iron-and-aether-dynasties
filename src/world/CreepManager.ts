import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import { Transform, Velocity, Render, Combat, Faction, UnitType, Masks, ComponentMask, NeutralCreep, ActiveEntities } from '../ecs/Components';

export interface CreepCamp {
    id: number;
    tier: 1 | 2 | 3; // 1=Green, 2=Orange, 3=Red Boss
    x: number;
    y: number;
    radius: number;
    creepIds: number[];
    isCleared: boolean;
}

export class CreepManager {
    public game: Game;
    public camps: CreepCamp[] = [];
    public merchantId: number = -1;
    public merchantPos: { x: number; y: number } = { x: 1000, y: 1000 };
    public tavernId: number = -1;
    public tavernPos: { x: number; y: number } = { x: 1000, y: 1000 };

    private zzzTimer: number = 0;

    constructor(game: Game) {
        this.game = game;
    }

    public initCamps(customCamps?: { id: number; tier: 1 | 2 | 3; x: number; y: number }[], customShops?: { type: 'merchant' | 'tavern'; x: number; y: number }[]) {
        this.camps = [];

        if (customCamps && customCamps.length > 0) {
            // Spawn custom creep camps
            for (const c of customCamps) {
                this.createCamp(c.id, c.x, c.y, c.tier);
            }

            // Spawn custom shops if provided
            if (customShops && customShops.length > 0) {
                for (const sh of customShops) {
                    if (sh.type === 'merchant') {
                        this.merchantPos = { x: sh.x, y: sh.y };
                        this.spawnGearlingMerchant(sh.x, sh.y);
                    } else if (sh.type === 'tavern') {
                        this.tavernPos = { x: sh.x, y: sh.y };
                        this.tavernId = this.game.combatManager.spawnTavern(sh.x, sh.y);
                    }
                }
            } else {
                // Fallback default shops at mid if none placed
                const mapW = this.game.cols * 20;
                const mapH = this.game.rows * 20;
                this.merchantPos = { x: mapW / 2 - 60, y: mapH / 2 - 60 };
                this.spawnGearlingMerchant(this.merchantPos.x, this.merchantPos.y);
                this.tavernPos = { x: mapW / 2 + 60, y: mapH / 2 - 60 };
                this.tavernId = this.game.combatManager.spawnTavern(this.tavernPos.x, this.tavernPos.y);
            }
            return;
        }

        const mapW = this.game.cols * 20;
        const mapH = this.game.rows * 20;
        const midX = mapW / 2;
        const midY = mapH / 2;

        // 1. Gearling Merchant & Neutral Hero Tavern at crossroad center
        this.merchantPos = { x: midX - 60, y: midY - 60 };
        this.spawnGearlingMerchant(this.merchantPos.x, this.merchantPos.y);

        this.tavernPos = { x: midX + 60, y: midY - 60 };
        this.tavernId = this.game.combatManager.spawnTavern(this.tavernPos.x, this.tavernPos.y);

        // Neutral Mercenary Camp & Gearling Workshop
        this.game.combatManager.spawnMercenaryCamp(midX - 220, midY - 60);
        this.game.combatManager.spawnGearlingWorkshop(midX + 220, midY - 60);

        // Strategic Capturable Outposts (West and East wings)
        this.game.combatManager.spawnCapturableOutpost(midX - 420, midY);
        this.game.combatManager.spawnCapturableOutpost(midX + 420, midY);

        // 2. Tier 1 (Green) Camps - near outer quadrants
        this.createCamp(1, midX - 350, midY - 250, 1);
        this.createCamp(2, midX + 350, midY + 250, 1);

        // 3. Tier 2 (Orange) Camps - guarding expansion choke points
        this.createCamp(3, midX - 280, midY + 280, 2);
        this.createCamp(4, midX + 280, midY - 280, 2);

        // 4. Tier 3 (Red Boss) Camp - Center Boss guarding legendary shrine
        this.createCamp(5, midX, midY + 180, 3);
    }

    public createCamp(id: number, x: number, y: number, tier: 1 | 2 | 3) {
        const camp: CreepCamp = {
            id,
            tier,
            x,
            y,
            radius: 200,
            creepIds: [],
            isCleared: false
        };

        if (tier === 1) { // 3x Kobold Foragers
            camp.creepIds.push(this.spawnCreep(45, x - 20, y, tier, id));
            camp.creepIds.push(this.spawnCreep(45, x + 20, y, tier, id));
            camp.creepIds.push(this.spawnCreep(45, x, y + 25, tier, id));
        } else if (tier === 2) { // 2x Forest Trolls + 1x Ogre Warrior
            camp.creepIds.push(this.spawnCreep(46, x - 25, y - 15, tier, id)); // Forest Troll (Ranged)
            camp.creepIds.push(this.spawnCreep(46, x + 25, y - 15, tier, id));
            camp.creepIds.push(this.spawnCreep(47, x, y + 20, tier, id));       // Ogre Warrior (Melee)
        } else if (tier === 3) { // 1x Granite Golem Boss + 2x Ogres
            camp.creepIds.push(this.spawnCreep(48, x, y, tier, id));            // Granite Golem
            camp.creepIds.push(this.spawnCreep(47, x - 35, y + 25, tier, id));
            camp.creepIds.push(this.spawnCreep(47, x + 35, y + 25, tier, id));
        }

        this.camps.push(camp);
    }

    public spawnCreep(type: number, x: number, y: number, tier: number, campId: number): number {
        const mask = ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Creep;
        const id = this.game.ecs.createEntity(mask);

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Faction[id] = 2; // Neutral Hostile Faction (attacks both 0 and 1 if aggroed)
        UnitType[id] = type;

        NeutralCreep.isCreep[id] = 1;
        NeutralCreep.campId[id] = campId;
        NeutralCreep.spawnX[id] = x;
        NeutralCreep.spawnY[id] = y;
        NeutralCreep.campTier[id] = tier;
        NeutralCreep.isSleeping[id] = 0;
        NeutralCreep.leashTimer[id] = 0;

        if (type === 45) { // Kobold (Tier 1)
            Render.radius[id] = 7;
            Render.color[id] = 0xa16207; // Earthy brown
            Combat.hp[id] = 140;
            Combat.maxHp[id] = 140;
            Combat.damage[id] = 9;
            Combat.attackRange[id] = 16;
            Combat.attackCooldown[id] = 0;
        } else if (type === 46) { // Forest Troll Ranged (Tier 2)
            Render.radius[id] = 8;
            Render.color[id] = 0x15803d; // Forest green
            Combat.hp[id] = 240;
            Combat.maxHp[id] = 240;
            Combat.damage[id] = 16;
            Combat.attackRange[id] = 140;
            Combat.attackCooldown[id] = 0;
        } else if (type === 47) { // Ogre Warrior (Tier 2)
            Render.radius[id] = 11;
            Render.color[id] = 0xd97706; // Ogre amber
            Combat.hp[id] = 450;
            Combat.maxHp[id] = 450;
            Combat.damage[id] = 24;
            Combat.attackRange[id] = 20;
            Combat.attackCooldown[id] = 0;
        } else if (type === 48) { // Granite Golem Boss (Tier 3)
            Render.radius[id] = 15;
            Render.color[id] = 0x64748b; // Stone slate
            Combat.hp[id] = 950;
            Combat.maxHp[id] = 950;
            Combat.damage[id] = 45;
            Combat.attackRange[id] = 24;
            Combat.attackCooldown[id] = 0;
        }

        return id;
    }

    public spawnGearlingMerchant(x: number, y: number): number {
        const mask = ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType;
        const id = this.game.ecs.createEntity(mask);

        Transform.x[id] = x;
        Transform.y[id] = y;
        Render.radius[id] = 20;
        Render.color[id] = 0x10b981; // Emerald merchant tent
        Faction[id] = 3; // Neutral passive
        UnitType[id] = 50; // Gearling Merchant

        Combat.hp[id] = 2500;
        Combat.maxHp[id] = 2500;
        Combat.damage[id] = 0;

        this.merchantId = id;
        return id;
    }

    public onCreepDeath(id: number, killerFaction: number) {
        const cx = Transform.x[id];
        const cy = Transform.y[id];
        const tier = NeutralCreep.campTier[id];

        // Award Gold
        const goldReward = tier === 1 ? 25 : tier === 2 ? 55 : 120;
        if (killerFaction === 0) {
            this.game.resources += goldReward;
            this.game.renderManager.spawnDamageText(cx, cy, `+${goldReward}g`, false, 0xffd700);
        } else if (killerFaction === 1) {
            this.game.aiResources += goldReward;
        }

        // Award Hero XP
        this.game.heroManager.distributeKillXp(id, killerFaction);

        // Loot Drop Table
        const dropRoll = simulationRandom();
        let droppedItem: string | null = null;

        if (tier === 1) {
            if (dropRoll < 0.65) {
                const pool = ['potion_health', 'potion_speed', 'claws_attack_6', 'boots_speed', 'item_iron_shard'];
                droppedItem = pool[Math.floor(simulationRandom() * pool.length)];
            }
        } else if (tier === 2) {
            if (dropRoll < 0.85) {
                const pool = ['potion_health', 'potion_mana', 'ring_protection', 'circlet_nobility', 'potion_invuln', 'item_iron_shard', 'item_dragon_scale', 'gem_ruby', 'gem_sapphire', 'gem_topaz'];
                droppedItem = pool[Math.floor(simulationRandom() * pool.length)];
            }
        } else if (tier === 3) {
            // Boss 100% drop
            const pool = ['scroll_tp', 'claws_attack_12', 'pendant_vitality', 'orb_fire', 'tome_exp', 'tome_power', 'item_dragon_scale', 'item_arcane_core', 'gem_emerald', 'gem_amethyst'];
            droppedItem = pool[Math.floor(simulationRandom() * pool.length)];
            // Boss bonus material drop (60% chance for extra gem/shard)
            if (simulationRandom() < 0.6) {
                const matPool = ['item_iron_shard', 'item_dragon_scale', 'item_arcane_core', 'gem_ruby', 'gem_sapphire', 'gem_topaz', 'gem_emerald', 'gem_amethyst'];
                const bonusMat = matPool[Math.floor(simulationRandom() * matPool.length)];
                this.game.heroManager.spawnGroundItem(bonusMat, cx + (simulationRandom() - 0.5) * 30, cy + (simulationRandom() - 0.5) * 30);
            }
        }

        if (droppedItem) {
            this.game.heroManager.spawnGroundItem(droppedItem, cx + (simulationRandom() - 0.5) * 15, cy + (simulationRandom() - 0.5) * 15);
        }

        // Check if camp is cleared
        const campId = NeutralCreep.campId[id];
        const camp = this.camps.find(c => c.id === campId);
        if (camp) {
            const aliveCreeps = camp.creepIds.filter(cid => Masks[cid] !== 0 && Combat.hp[cid] > 0 && cid !== id);
            if (aliveCreeps.length === 0) {
                camp.isCleared = true;
            }
        }
    }

    public update(dt: number) {
        const isNight = this.game.darkness > 0.35;
        this.zzzTimer += dt;

        // Periodic floating zZz for sleeping creeps at night
        const showZzz = isNight && this.zzzTimer >= 1.5;
        if (showZzz) this.zzzTimer = 0;

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if ((Masks[i] & ComponentMask.Creep) !== 0 && Combat.hp[i] > 0) {
                const spawnX = NeutralCreep.spawnX[i];
                const spawnY = NeutralCreep.spawnY[i];
                const curX = Transform.x[i];
                const curY = Transform.y[i];

                // Day/Night Sleep State
                if (isNight && Combat.attackCooldown[i] <= 0) {
                    NeutralCreep.isSleeping[i] = 1;
                    if (showZzz) {
                        this.game.renderManager.spawnDamageText(curX, curY - 12, 'zZz', false, 0x93c5fd);
                    }
                } else if (!isNight) {
                    NeutralCreep.isSleeping[i] = 0;
                }

                // Leash AI: If pulled > 250px away from camp spawn point, tether back
                const distFromSpawnSq = (curX - spawnX) * (curX - spawnX) + (curY - spawnY) * (curY - spawnY);
                if (distFromSpawnSq > 240 * 240) {
                    // Return to camp
                    const angle = Math.atan2(spawnY - curY, spawnX - curX);
                    Velocity.x[i] = Math.cos(angle) * 70;
                    Velocity.y[i] = Math.sin(angle) * 70;
                    // Regenerate HP on retreat
                    Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 30 * dt);
                }
            }
        }
    }
}
