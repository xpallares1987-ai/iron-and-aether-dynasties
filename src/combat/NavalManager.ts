import { materialize } from '../economy/Materialize';
import { simulationRandom } from '../core/DeterministicRandom';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import { 
    Masks, ComponentMask, Transform, Velocity, Render, Combat, Faction, UnitType, 
    NavalCombatState, Garrison, MAX_ENTITIES, HitFlashTimer, StatusEffects, Selected, ActiveEntities 
} from '../ecs/Components';
import { acquireEntityBuffer, releaseEntityBuffer, snapshotActiveEntitiesInto } from '../ecs/EntityPool';
import { initCombatTypes } from '../ecs/UnitStats';

export interface MaelstromHazard {
    x: number;
    y: number;
    radius: number;
    pullStrength: number;
    dps: number;
}

export interface NavalWorldPoint {
    x: number;
    y: number;
}

export interface NavalFleetSummary {
    totalShips: number;
    flagshipCount: number;
    flagshipReadyCount: number;
    primaryFlagshipId: number;
    primaryFlagshipPos: NavalWorldPoint | null;
    primaryFlagshipCd: number;
    warGalleonCount: number;
    bombardGalleassCount: number;
    readyBombardCount: number;
    transportCount: number;
    embarkedTroopsCount: number;
    pendingLandingsCount: number;
    loadedTransportId: number;
    loadedTransportPos: NavalWorldPoint | null;
    scoutSkiffCount: number;
    readyBroadsideCount: number;
    activeSonarCount: number;
    readySonarCount: number;
    seaMineCount: number;
    dockCount: number;
    avgSailIntegrityPct: number;
    salvageableWreckCount: number;
    nearestWreckPos: NavalWorldPoint | null;
    maelstromCount: number;
    primaryFleetId: number;
    primaryFleetPos: NavalWorldPoint | null;
}

export class NavalManager {
    public game: Game;
    public cm?: CombatManager;
    public maelstroms: MaelstromHazard[] = [];

    constructor(game: Game, cm?: CombatManager) {
        this.game = game;
        this.cm = cm;
    }

    // --- SHIP SPAWNING: 4-TIER ROSTER & FLAGSHIPS ---

    // Tier 1: Swift Scout Skiff (Fast, Bow Swivel, Sea-Mine Drop)
    public spawnScoutSkiff(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Transform.rotation[id] = faction === 0 ? 0 : Math.PI;

        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Render.radius[id] = 14;
        Render.color[id] = faction === 0 ? 0x38bdf8 : 0xf87171;

        Faction[id] = faction;
        UnitType[id] = 59; // RaiderSkiff

        Combat.hp[id] = 380;
        Combat.maxHp[id] = 380;
        Combat.damage[id] = 22;
        Combat.attackRange[id] = 160;
        Combat.attackCooldown[id] = 0;
        Combat.damageType[id] = 1; // Piercing
        Combat.armorType[id] = 1; // Medium / Wood

        NavalCombatState.isShip[id] = 1;
        NavalCombatState.shipTier[id] = 1; // Tier 1
        NavalCombatState.sailIntegrity[id] = 100.0;
        NavalCombatState.broadsidePortCd[id] = 0;
        NavalCombatState.broadsideStarboardCd[id] = 0;
        NavalCombatState.chainShotCd[id] = 0;
        NavalCombatState.mineCooldown[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 20, 'Swift Scout Skiff', false, faction === 0 ? 0x38bdf8 : 0xef4444);
        return id;
    }

    // Tier 2: War Galleon (Main Line of Battle, Dual Broadside Cannons)
    public spawnWarGalleon(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Transform.rotation[id] = faction === 0 ? 0 : Math.PI;

        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Render.radius[id] = 22;
        Render.color[id] = faction === 0 ? 0x2563eb : 0xdc2626;

        Faction[id] = faction;
        UnitType[id] = 47; // Battleship / WarGalleon

        Combat.hp[id] = 1100;
        Combat.maxHp[id] = 1100;
        Combat.damage[id] = 65;
        Combat.attackRange[id] = 240;
        Combat.attackCooldown[id] = 0;
        Combat.damageType[id] = 3; // Siege
        Combat.armorType[id] = 2; // Heavy / Armored

        NavalCombatState.isShip[id] = 1;
        NavalCombatState.shipTier[id] = 2; // Tier 2
        NavalCombatState.sailIntegrity[id] = 100.0;
        NavalCombatState.broadsidePortCd[id] = 0;
        NavalCombatState.broadsideStarboardCd[id] = 0;
        NavalCombatState.chainShotCd[id] = 0;
        NavalCombatState.grappleTimer[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 25, 'War Galleon', false, faction === 0 ? 0x60a5fa : 0xef4444);
        return id;
    }

    // Tier 2: Landing Galleon (Amphibious Transport, 10 Troop Capacity, Beach Ramp)
    public spawnLandingGalleon(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Transform.rotation[id] = faction === 0 ? 0 : Math.PI;

        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Render.radius[id] = 18;
        Render.color[id] = faction === 0 ? 0x0284c7 : 0x991b1b;

        Faction[id] = faction;
        UnitType[id] = 49; // TransportShip

        Combat.hp[id] = 750;
        Combat.maxHp[id] = 750;
        Combat.damage[id] = 15;
        Combat.attackRange[id] = 140;
        Combat.attackCooldown[id] = 0;
        Combat.damageType[id] = 0;
        Combat.armorType[id] = 2;

        NavalCombatState.isShip[id] = 1;
        NavalCombatState.shipTier[id] = 2;
        NavalCombatState.sailIntegrity[id] = 100.0;
        Garrison.set(id, []);

        this.game.renderManager.spawnDamageText(x, y - 20, 'Amphibious Landing Craft (0/10)', false, 0x38bdf8);
        return id;
    }

    // Tier 3: Bombard Galleass (Long-Range Mortar / Culverin Siege Vessel)
    public spawnBombardGalleass(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Transform.rotation[id] = faction === 0 ? 0 : Math.PI;

        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Render.radius[id] = 20;
        Render.color[id] = faction === 0 ? 0xd97706 : 0x7c2d12;

        Faction[id] = faction;
        UnitType[id] = 48; // Frigate / BombardGalleass

        Combat.hp[id] = 850;
        Combat.maxHp[id] = 850;
        Combat.damage[id] = 120;
        Combat.attackRange[id] = 420; // Massive siege range
        Combat.attackCooldown[id] = 0;
        Combat.damageType[id] = 3; // Siege
        Combat.armorType[id] = 1;

        NavalCombatState.isShip[id] = 1;
        NavalCombatState.shipTier[id] = 3;
        NavalCombatState.sailIntegrity[id] = 100.0;
        NavalCombatState.shoreBombardCooldown[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 20, 'Bombard Galleass (Mortar)', false, 0xfbbf24);
        return id;
    }

    // Tier 4: Legendary Faction Flagship Colossus
    public spawnFactionFlagship(faction: number, x: number, y: number, factionName: string = 'Humans'): number {
        const id = this.game.ecs.createEntity(
            ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
            ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
        );
        if (id === -1) return -1;

        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Transform.rotation[id] = faction === 0 ? 0 : Math.PI;

        Velocity.x[id] = 0;
        Velocity.y[id] = 0;

        Render.radius[id] = 30; // Colossal footprint
        Render.color[id] = faction === 0 ? 0xfacc15 : 0x9333ea;

        Faction[id] = faction;
        UnitType[id] = 160; // FactionFlagship

        let fClass = 0;
        let shipTitle = 'Ironclad Sovereign Citadel';
        let hp = 2200;
        let dmg = 110;

        if (factionName === 'Orcs') {
            fClass = 1;
            shipTitle = 'Blood-Catamaran Juggernaut';
            hp = 2100;
            dmg = 125;
        } else if (factionName === 'Undead') {
            fClass = 2;
            shipTitle = 'Queen Anne\'s Ghost Frigate';
            hp = 1850;
            dmg = 100;
        } else if (factionName === 'NightElves') {
            fClass = 3;
            shipTitle = 'Star-Barge of Aurelia';
            hp = 1950;
            dmg = 105;
        }

        Combat.hp[id] = hp;
        Combat.maxHp[id] = hp;
        Combat.damage[id] = dmg;
        Combat.attackRange[id] = 280;
        Combat.attackCooldown[id] = 0;
        Combat.damageType[id] = 3; // Siege
        Combat.armorType[id] = 2; // Armored

        NavalCombatState.isShip[id] = 1;
        NavalCombatState.shipTier[id] = 4;
        NavalCombatState.flagshipFaction[id] = fClass;
        NavalCombatState.sailIntegrity[id] = 100.0;
        NavalCombatState.broadsidePortCd[id] = 0;
        NavalCombatState.broadsideStarboardCd[id] = 0;
        NavalCombatState.flagshipAbilityCd[id] = 0;

        this.game.renderManager.spawnDamageText(x, y - 35, `👑 ${shipTitle}`, false, 0xfbbf24);
        if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 12;
        return id;
    }

    // --- BROADSIDE FIRING ARC PHYSICS ---

    // Executes a broadside volley from Port (left) or Starboard (right) battery in a 60° arc
    public fireBroadside(shipId: number, side: 'port' | 'starboard' | 'auto'): boolean {
        if (Masks[shipId] === 0 || NavalCombatState.isShip[shipId] === 0) return false;

        const heading = Transform.rotation[shipId];
        const sx = Transform.x[shipId];
        const sy = Transform.y[shipId];

        // Determine battery angle
        let baseAngle = heading;
        if (side === 'port') {
            if (NavalCombatState.broadsidePortCd[shipId] > 0) {
                this.game.renderManager.spawnDamageText(sx, sy, `Port Battery Reloading (${Math.ceil(NavalCombatState.broadsidePortCd[shipId])}s)`, false, 0xef4444);
                return false;
            }
            baseAngle = heading - Math.PI / 2;
            NavalCombatState.broadsidePortCd[shipId] = 8.0; // 8s reload
        } else if (side === 'starboard') {
            if (NavalCombatState.broadsideStarboardCd[shipId] > 0) {
                this.game.renderManager.spawnDamageText(sx, sy, `Starboard Battery Reloading (${Math.ceil(NavalCombatState.broadsideStarboardCd[shipId])}s)`, false, 0xef4444);
                return false;
            }
            baseAngle = heading + Math.PI / 2;
            NavalCombatState.broadsideStarboardCd[shipId] = 8.0;
        } else {
            // Auto side picker based on available reload
            if (NavalCombatState.broadsidePortCd[shipId] <= 0) {
                return this.fireBroadside(shipId, 'port');
            } else if (NavalCombatState.broadsideStarboardCd[shipId] <= 0) {
                return this.fireBroadside(shipId, 'starboard');
            } else {
                this.game.renderManager.spawnDamageText(sx, sy, 'All Broadside Guns Reloading!', false, 0xef4444);
                return false;
            }
        }

        // Fire 4 staggered heavy cannonballs across a 60° arc
        const angles = [-0.25, -0.08, 0.08, 0.25];
        for (let i = 0; i < angles.length; i++) {
            setTimeout(() => {
                if (Masks[shipId] === 0) return;
                const fireAngle = baseAngle + angles[i];
                const vx = Math.cos(fireAngle) * 220;
                const vy = Math.sin(fireAngle) * 220;

                const projId = this.game.ecs.createEntity(
                    ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | 
                    ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType
                );
                if (projId === -1) return;

                Transform.x[projId] = sx + Math.cos(baseAngle) * 15;
                Transform.y[projId] = sy + Math.sin(baseAngle) * 15;
                Transform.prevX[projId] = Transform.x[projId];
                Transform.prevY[projId] = Transform.y[projId];
                Velocity.x[projId] = vx;
                Velocity.y[projId] = vy;
                Render.radius[projId] = 4;
                Render.color[projId] = 0xf59e0b;
                Faction[projId] = Faction[shipId];
                UnitType[projId] = 55; // NavalProjectile

                Combat.hp[projId] = 1;
                Combat.maxHp[projId] = 1;
                Combat.damage[projId] = NavalCombatState.shipTier[shipId] === 4 ? 90 : 55;
                Combat.attackRange[projId] = 18;
                Combat.damageType[projId] = 3; // Siege

                this.game.audio.playSpatial('hit', sx, sy, 0, 0);
            }, i * 120);
        }

        this.game.renderManager.spawnDamageText(sx, sy - 20, `${side.toUpperCase()} BROADSIDE SALVO!`, false, 0xf97316);
        if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 6;
        return true;
    }

    // Chain-Shot Barrage: Destroys sails & cripples movement
    public fireChainShot(shipId: number, targetShipId: number): boolean {
        if (Masks[shipId] === 0 || Masks[targetShipId] === 0) return false;
        if (NavalCombatState.chainShotCd[shipId] > 0) {
            this.game.renderManager.spawnDamageText(Transform.x[shipId], Transform.y[shipId], `Chain-Shot Reloading (${Math.ceil(NavalCombatState.chainShotCd[shipId])}s)`, false, 0xef4444);
            return false;
        }

        const sx = Transform.x[shipId];
        const sy = Transform.y[shipId];
        const tx = Transform.x[targetShipId];
        const ty = Transform.y[targetShipId];
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 280) {
            this.game.renderManager.spawnDamageText(sx, sy, 'Target out of Chain-Shot Range (280px)', false, 0xef4444);
            return false;
        }

        NavalCombatState.chainShotCd[shipId] = 14.0; // 14s cooldown

        // Apply sail damage & crippling speed penalty
        NavalCombatState.sailIntegrity[targetShipId] = Math.max(10, NavalCombatState.sailIntegrity[targetShipId] - 50);
        Velocity.x[targetShipId] *= 0.4;
        Velocity.y[targetShipId] *= 0.4;

        this.game.renderManager.spawnDamageText(tx, ty, '⛓️ RIGGING CRIPPLED (-60% Speed)', false, 0x38bdf8);
        this.game.renderManager.spawnDamageText(sx, sy - 15, 'Chain-Shot Fired!', false, 0xf59e0b);
        this.game.audio.playSpatial('hit', tx, ty, 0, 0);
        return true;
    }

    // --- NAVAL MINES ---

    public spawnNavalMine(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 8;
        Faction[id] = faction;
        UnitType[id] = 98; // Naval Mine
        initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 20;
        Combat.maxHp[id] = 20;
        Combat.damage[id] = 300; // Heavy explosive damage
        Combat.attackRange[id] = 25; // Proximity trigger
        Combat.damageType[id] = 3; // Siege
        Combat.armorType[id] = 2; // Fortified
        StatusEffects.submerged[id] = 1; // Stealth submerged in water

        this.game.renderManager.spawnDamageText(x, y - 10, 'Sea Mine Deployed', false, 0xf59e0b);
        this.game.audio.playSpatial('build', x, y, 0, 0);
        return id;
    }

    public deploySeaMine(shipId: number): boolean {
        if (Masks[shipId] === 0) return false;
        const fac = Faction[shipId];
        const isPlayer = fac === 0;

        if (!this.game.spendFor(fac, { gold: 50, wood: 20 })) {
            if (isPlayer) this.game.renderManager.spawnDamageText(Transform.x[shipId], Transform.y[shipId], 'Need 50 Gold & 20 Wood', false, 0xef4444);
            return false;
        }

        const sx = Transform.x[shipId] + (simulationRandom() - 0.5) * 15;
        const sy = Transform.y[shipId] + (simulationRandom() - 0.5) * 15;
        this.spawnNavalMine(fac, sx, sy);
        NavalCombatState.mineCooldown[shipId] = 10.0;
        return true;
    }

    // --- GRAPPLING & BOARDING ACTIONS ---

    public grappleShip(attackerShipId: number, targetShipId: number): boolean {
        if (Masks[attackerShipId] === 0 || Masks[targetShipId] === 0) return false;
        if (Faction[attackerShipId] === Faction[targetShipId]) return false;

        const ax = Transform.x[attackerShipId];
        const ay = Transform.y[attackerShipId];
        const tx = Transform.x[targetShipId];
        const ty = Transform.y[targetShipId];
        const dSq = (ax - tx) ** 2 + (ay - ty) ** 2;

        if (dSq > 85 * 85) {
            this.game.renderManager.spawnDamageText(ax, ay, 'Target out of Grapple Range (85px)', false, 0xef4444);
            return false;
        }

        NavalCombatState.grappleTarget[attackerShipId] = targetShipId;
        NavalCombatState.grappleTarget[targetShipId] = attackerShipId;
        NavalCombatState.grappleTimer[attackerShipId] = 12.0;
        NavalCombatState.grappleTimer[targetShipId] = 12.0;

        // Halt motion during deck grapple
        Velocity.x[attackerShipId] = 0; Velocity.y[attackerShipId] = 0;
        Velocity.x[targetShipId] = 0; Velocity.y[targetShipId] = 0;

        this.game.renderManager.spawnDamageText(ax, ay, 'GRAPPLING HOOK ATTACHED!', false, 0xef4444);
        this.game.renderManager.spawnDamageText(tx, ty, 'BOARDED!', false, 0xef4444);
        this.game.audio.playSpatial('hit', ax, ay, 0, 0);
        if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 8;
        return true;
    }

    public releaseGrapple(shipId: number) {
        const targetId = NavalCombatState.grappleTarget[shipId];
        NavalCombatState.grappleTarget[shipId] = -1;
        NavalCombatState.grappleTimer[shipId] = 0;
        if (targetId !== -1 && targetId < MAX_ENTITIES) {
            NavalCombatState.grappleTarget[targetId] = -1;
            NavalCombatState.grappleTimer[targetId] = 0;
        }
    }

    public executeGrapplingBoarding(attackerId: number, targetId: number): boolean {
        return this.grappleShip(attackerId, targetId);
    }

    // --- AMPHIBIOUS LANDINGS ---

    public executeAmphibiousLanding(transportId: number, targetX: number, targetY: number): boolean {
        if (Masks[transportId] === 0) return false;
        const passengers = Garrison.get(transportId) || [];
        if (passengers.length === 0) {
            this.game.renderManager.spawnDamageText(Transform.x[transportId], Transform.y[transportId], 'No Troops to Land!', false, 0xef4444);
            return false;
        }

        NavalCombatState.landingPending[transportId] = 1;
        NavalCombatState.landingTargetX[transportId] = targetX;
        NavalCombatState.landingTargetY[transportId] = targetY;

        // Set movement towards shore
        const dx = targetX - Transform.x[transportId];
        const dy = targetY - Transform.y[transportId];
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0) {
            Velocity.x[transportId] = (dx / dist) * 70;
            Velocity.y[transportId] = (dy / dist) * 70;
        }

        this.game.renderManager.spawnDamageText(Transform.x[transportId], Transform.y[transportId], 'Assault Ramp Armed - Beach Landing!', false, 0x38bdf8);
        return true;
    }

    // --- SHORE BOMBARDMENT ---

    public fireShoreBombardment(shipId: number, targetX: number, targetY: number): boolean {
        if (Masks[shipId] === 0) return false;
        if (NavalCombatState.shoreBombardCooldown[shipId] > 0) {
            this.game.renderManager.spawnDamageText(Transform.x[shipId], Transform.y[shipId], `Bombard Cooldown: ${Math.ceil(NavalCombatState.shoreBombardCooldown[shipId])}s`, false, 0xef4444);
            return false;
        }

        const sx = Transform.x[shipId];
        const sy = Transform.y[shipId];
        const dx = targetX - sx;
        const dy = targetY - sy;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 450) {
            this.game.renderManager.spawnDamageText(sx, sy, 'Target beyond Bombard Range (450px)', false, 0xef4444);
            return false;
        }

        NavalCombatState.shoreBombardCooldown[shipId] = 16.0; // 16s cooldown

        // Fire 3-shell heavy broadside artillery barrage
        for (let s = 0; s < 3; s++) {
            setTimeout(() => {
                if (Masks[shipId] === 0) return;
                const spreadX = targetX + (simulationRandom() - 0.5) * 40;
                const spreadY = targetY + (simulationRandom() - 0.5) * 40;
                const ndx = spreadX - sx;
                const ndy = spreadY - sy;
                const ndist = Math.sqrt(ndx * ndx + ndy * ndy);
                const vx = (ndx / ndist) * 160;
                const vy = (ndy / ndist) * 160;

                const projId = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType);
                Transform.x[projId] = sx;
                Transform.y[projId] = sy;
                Transform.prevX[projId] = sx;
                Transform.prevY[projId] = sy;
                Velocity.x[projId] = vx;
                Velocity.y[projId] = vy;
                Render.radius[projId] = 5;
                Faction[projId] = Faction[shipId];
                UnitType[projId] = 14; // Explosive
                initCombatTypes(projId, UnitType[projId]);
                Combat.hp[projId] = 1;
                Combat.maxHp[projId] = 1;
                Combat.damage[projId] = 110;
                Combat.attackRange[projId] = 15;
                Combat.damageType[projId] = 3; // Siege
                this.game.audio.playSpatial('build', sx, sy, 0, 0);
            }, s * 300);
        }

        this.game.renderManager.spawnDamageText(sx, sy - 20, 'SHORE BOMBARDMENT!', false, 0xf97316);
        if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 10;
        return true;
    }

    // --- SONAR PING ---

    public triggerSonarPing(shipId: number): boolean {
        if (Masks[shipId] === 0) return false;
        NavalCombatState.sonarActive[shipId] = 1;
        NavalCombatState.sonarTimer[shipId] = 10.0; // 10s duration

        const sx = Transform.x[shipId];
        const sy = Transform.y[shipId];
        this.game.renderManager.spawnDamageText(sx, sy - 15, 'SONAR SCAN ACTIVE (350px)', false, 0x38bdf8);
        this.game.audio.playSpatial('heal', sx, sy, 0, 0);
        return true;
    }

    // --- RAMMING IMPACT ---

    public ramShip(rammerId: number, targetId: number): boolean {
        if (Masks[rammerId] === 0 || Masks[targetId] === 0) return false;
        if (Faction[rammerId] === Faction[targetId]) return false;

        const rx = Transform.x[rammerId];
        const ry = Transform.y[rammerId];
        const tx = Transform.x[targetId];
        const ty = Transform.y[targetId];
        const dx = tx - rx;
        const dy = ty - ry;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 120) {
            this.game.renderManager.spawnDamageText(rx, ry, 'Ram Target out of Range', false, 0xef4444);
            return false;
        }

        // Ram impact!
        const ramDmg = 280;
        Combat.hp[targetId] -= ramDmg;
        HitFlashTimer[targetId] = 0.2;
        StatusEffects.burnTimer[targetId] = 5.0; // Ignites target with burning pitch

        // Pushback
        if (dist > 0.1) {
            Transform.x[targetId] += (dx / dist) * 30;
            Transform.y[targetId] += (dy / dist) * 30;
        }

        this.game.renderManager.spawnDamageText(tx, ty, `RAMMED! -${ramDmg}`, false, 0xef4444);
        this.game.audio.playSpatial('hit', rx, ry, 0, 0);
        if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 14;
        return true;
    }

    // --- FACTION FLAGSHIP ULTIMATE POWERS ---
    public castFlagshipAbility(flagshipId: number, targetX: number = 0, targetY: number = 0): boolean {
        if (Masks[flagshipId] === 0 || NavalCombatState.shipTier[flagshipId] !== 4) return false;
        if (NavalCombatState.flagshipAbilityCd[flagshipId] > 0) {
            this.game.renderManager.spawnDamageText(
                Transform.x[flagshipId], Transform.y[flagshipId], 
                `Flagship Power Cooldown: ${Math.ceil(NavalCombatState.flagshipAbilityCd[flagshipId])}s`, 
                false, 0xef4444
            );
            return false;
        }

        const fClass = NavalCombatState.flagshipFaction[flagshipId];
        const sx = Transform.x[flagshipId];
        const sy = Transform.y[flagshipId];

        if (fClass === 0) {
            // Humans: Armored Steam Ram Surge & Shockwave
            NavalCombatState.flagshipAbilityCd[flagshipId] = 20.0;
            const heading = Transform.rotation[flagshipId];
            Velocity.x[flagshipId] = Math.cos(heading) * 180;
            Velocity.y[flagshipId] = Math.sin(heading) * 180;

            // Shockwave damage to all nearby enemy vessels
            const snap = acquireEntityBuffer();
            try {
                const count = snapshotActiveEntitiesInto(snap);
                for (let idx = 0; idx < count; idx++) {
                    const i = snap[idx];
                    if (Masks[i] !== 0 && Faction[i] !== Faction[flagshipId]) {
                        const dSq = (Transform.x[i] - sx) ** 2 + (Transform.y[i] - sy) ** 2;
                        if (dSq < 90 * 90) {
                            Combat.hp[i] -= 320;
                            this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], '-320 STEAM RAM!', false, 0xf97316);
                            if (Combat.hp[i] <= 0) {
                                Combat.hp[i] = 0;
                                this.game.ecs.destroyEntity(i);
                            }
                        }
                    }
                }
            } finally {
                releaseEntityBuffer();
            }
            this.game.renderManager.spawnDamageText(sx, sy - 25, '⚡ STEAM RAM CHARGE!', false, 0xfbbf24);
            if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 15;
            this.game.audio.playSpatial('build', sx, sy, 0, 0);

        } else if (fClass === 1) {
            // Orcs: Berserker Boarding Wave (Spawns 4 Orc Marines onto enemy ship or nearby water)
            NavalCombatState.flagshipAbilityCd[flagshipId] = 22.0;
            for (let b = 0; b < 4; b++) {
                const ox = sx + (simulationRandom() - 0.5) * 50;
                const oy = sy + (simulationRandom() - 0.5) * 50;
                const marineId = materialize(this.game.combatManager.spawnFighter(Faction[flagshipId], ox, oy), 'reinforcement');
                if (marineId !== -1) {
                    Combat.damage[marineId] = 35;
                    Combat.maxHp[marineId] = 340;
                    Combat.hp[marineId] = 340;
                }
            }
            this.game.renderManager.spawnDamageText(sx, sy - 25, '🩸 BERSERKER BOARDING WAVE!', false, 0xef4444);
            this.game.audio.playSpatial('hit', sx, sy, 0, 0);

        } else if (fClass === 2) {
            // Undead: Spectral Mist Cloaking & Phantom Pirates
            NavalCombatState.flagshipAbilityCd[flagshipId] = 24.0;
            for (let p = 0; p < 3; p++) {
                const px = sx + (simulationRandom() - 0.5) * 60;
                const py = sy + (simulationRandom() - 0.5) * 60;
                materialize(this.game.combatManager.spawnSkeleton(Faction[flagshipId], px, py), 'spellSummon');
            }
            this.game.renderManager.spawnDamageText(sx, sy - 25, '👻 SPECTRAL MIST & PHANTOM CREW!', false, 0xa855f7);
            this.game.audio.playSpatial('heal', sx, sy, 0, 0);

        } else if (fClass === 3) {
            // Verdant Wardens: Moonbeam Orbital Strike (Celestial Pillar)
            NavalCombatState.flagshipAbilityCd[flagshipId] = 22.0;
            const tx = targetX || sx + 150;
            const ty = targetY || sy;

            const snap = acquireEntityBuffer();
            try {
                const count = snapshotActiveEntitiesInto(snap);
                for (let idx = 0; idx < count; idx++) {
                    const i = snap[idx];
                    if (Masks[i] !== 0) {
                        const dSq = (Transform.x[i] - tx) ** 2 + (Transform.y[i] - ty) ** 2;
                        if (dSq < 120 * 120) {
                            if (Faction[i] !== Faction[flagshipId]) {
                                Combat.hp[i] -= 280;
                                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], '-280 MOONBEAM!', false, 0x38bdf8);
                                if (Combat.hp[i] <= 0) {
                                    Combat.hp[i] = 0;
                                    this.game.ecs.destroyEntity(i);
                                }
                            } else {
                                // Healing allies
                                Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 200);
                                this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], '+200 LUNAR HEAL', false, 0x4ade80);
                            }
                        }
                    }
                }
            } finally {
                releaseEntityBuffer();
            }
            this.game.renderManager.spawnDamageText(tx, ty - 30, '🌙 MOONBEAM ORBITAL STRIKE!', false, 0x38bdf8);
            if (this.game.renderManager) (this.game.renderManager as any).cameraShake = 10;
            this.game.audio.playSpatial('heal', tx, ty, 0, 0);
        }

        return true;
    }

    // --- MAELSTROM WHIRLPOOLS & WATER HAZARDS ---
    public addMaelstrom(x: number, y: number, radius: number = 180, pullStrength: number = 40, dps: number = 25) {
        this.maelstroms.push({ x, y, radius, pullStrength, dps });
    }

    public clearMaelstroms() {
        this.maelstroms = [];
    }

    // --- MAIN PERIODIC UPDATE TICK ---
    public update(dt: number) {
        // Collect active Docks/Shipyards for drydock repairs
        const docks: { id: number, faction: number, x: number, y: number }[] = [];
        const shipwrecks: { id: number, x: number, y: number }[] = [];

        const activeDense = ActiveEntities.dense;
        const activeCount = ActiveEntities.count;
        for (let idx = 0; idx < activeCount; idx++) {
            const i = activeDense[idx];
            if (Masks[i] === 0) continue;
            const uType = UnitType[i];
            if (uType === 46 || uType === 72 || uType === 73 || uType === 74) {
                docks.push({ id: i, faction: Faction[i], x: Transform.x[i], y: Transform.y[i] });
            } else if (uType === 169 && Combat.hp[i] > 0) {
                shipwrecks.push({ id: i, x: Transform.x[i], y: Transform.y[i] });
            }
        }

        // 1. Update Ship Cooldowns, Sail Integrity, Drydock Healing & Shipwreck Salvaging
        const snap = acquireEntityBuffer();
        try {
        const snapCount = snapshotActiveEntitiesInto(snap);
        for (let idx = 0; idx < snapCount; idx++) {
            const i = snap[idx];
            if (Masks[i] === 0) continue;

            const isShip = NavalCombatState.isShip[i] === 1;
            const isWorker = UnitType[i] === 1;

            // Check Shipwreck Salvage for ships and workers
            if ((isShip || isWorker) && shipwrecks.length > 0) {
                const ux = Transform.x[i];
                const uy = Transform.y[i];
                const uFac = Faction[i];

                for (let wIdx = shipwrecks.length - 1; wIdx >= 0; wIdx--) {
                    const wreck = shipwrecks[wIdx];
                    const distSq = (ux - wreck.x) ** 2 + (uy - wreck.y) ** 2;
                    if (distSq <= 65 * 65) {
                        // Salvage treasure!
                        if (uFac === 0) {
                            this.game.resources += 140;
                            this.game.wood += 90;
                            // Random shard or gem
                            const dropPool = ['item_iron_shard', 'item_dragon_scale', 'gem_sapphire', 'gem_topaz', 'gem_ruby'];
                            const reward = dropPool[Math.floor(simulationRandom() * dropPool.length)];
                            if ((this.game as any).itemManager?.addItem) {
                                (this.game as any).itemManager.addItem(reward);
                            }
                            this.game.renderManager.spawnDamageText(wreck.x, wreck.y - 20, '✨ SUNKEN TREASURE SALVAGED! (+140G, +90W, Relic)', false, 0xfbbf24);
                            (this.game as any).salvagedShipwreckCount = ((this.game as any).salvagedShipwreckCount || 0) + 1;
                        } else {
                            this.game.renderManager.spawnDamageText(wreck.x, wreck.y - 20, 'Enemy Salvaged Wreck!', false, 0xef4444);
                        }

                        this.game.audio.playSpatial('deposit', wreck.x, wreck.y, 0, 0);
                        Combat.hp[wreck.id] = 0;
                        this.game.ecs.destroyEntity(wreck.id);
                        shipwrecks.splice(wIdx, 1);
                    }
                }
            }

            if (!isShip) continue;

            const sx = Transform.x[i];
            const sy = Transform.y[i];
            const sFac = Faction[i];

            // Drydock auto-repair near friendly shipyards
            for (const d of docks) {
                if (d.faction === sFac) {
                    const dDistSq = (sx - d.x) ** 2 + (sy - d.y) ** 2;
                    if (dDistSq <= 150 * 150) {
                        if (Combat.hp[i] < Combat.maxHp[i]) {
                            Combat.hp[i] = Math.min(Combat.maxHp[i], Combat.hp[i] + 30 * dt);
                        }
                        if (NavalCombatState.sailIntegrity[i] < 100.0) {
                            NavalCombatState.sailIntegrity[i] = Math.min(100.0, NavalCombatState.sailIntegrity[i] + 15 * dt);
                        }

                        NavalCombatState.drydockHealTimer[i] += dt;
                        if (NavalCombatState.drydockHealTimer[i] >= 2.0) {
                            NavalCombatState.drydockHealTimer[i] = 0;
                            this.game.renderManager.spawnDamageText(sx, sy - 15, '⚓ Drydock Repair +60 HP', false, 0x4ade80);
                            this.game.audio.playSpatial('build', sx, sy, 0, 0);
                        }
                        break;
                    }
                }
            }

            if (NavalCombatState.broadsidePortCd[i] > 0) {
                NavalCombatState.broadsidePortCd[i] = Math.max(0, NavalCombatState.broadsidePortCd[i] - dt);
            }
            if (NavalCombatState.broadsideStarboardCd[i] > 0) {
                NavalCombatState.broadsideStarboardCd[i] = Math.max(0, NavalCombatState.broadsideStarboardCd[i] - dt);
            }
            if (NavalCombatState.chainShotCd[i] > 0) {
                NavalCombatState.chainShotCd[i] = Math.max(0, NavalCombatState.chainShotCd[i] - dt);
            }
            if (NavalCombatState.flagshipAbilityCd[i] > 0) {
                NavalCombatState.flagshipAbilityCd[i] = Math.max(0, NavalCombatState.flagshipAbilityCd[i] - dt);
            }

            // Slowly repair sails over time if out of combat
            if (NavalCombatState.sailIntegrity[i] < 100.0) {
                NavalCombatState.sailIntegrity[i] = Math.min(100.0, NavalCombatState.sailIntegrity[i] + dt * 4.0);
            }

            // Handle Boarding Actions & Deck Combat
            if (NavalCombatState.grappleTimer[i] > 0) {
                NavalCombatState.grappleTimer[i] -= dt;
                NavalCombatState.boardingDamageTimer[i] += dt;
                if (NavalCombatState.boardingDamageTimer[i] >= 1.0) {
                    NavalCombatState.boardingDamageTimer[i] = 0;
                    Combat.hp[i] -= 35; // 35 DPS during deck boarding
                    this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i], '-35 Crew Boarding', false, 0xef4444);
                    if (Combat.hp[i] <= 0) {
                        this.releaseGrapple(i);
                        Combat.hp[i] = 0;
                        this.game.ecs.destroyEntity(i);
                    }
                }
                if (NavalCombatState.grappleTimer[i] <= 0) {
                    this.releaseGrapple(i);
                }
            }

            // 2. Maelstrom Vortex Physics Interaction
            for (const m of this.maelstroms) {
                const dx = m.x - sx;
                const dy = m.y - sy;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < m.radius && dist > 10) {
                    const pullFactor = (1.0 - dist / m.radius) * m.pullStrength;
                    Velocity.x[i] += (dx / dist) * pullFactor * dt;
                    Velocity.y[i] += (dy / dist) * pullFactor * dt;
                    Combat.hp[i] -= m.dps * dt;
                    if (Combat.hp[i] <= 0) {
                        Combat.hp[i] = 0;
                        this.game.ecs.destroyEntity(i);
                    }
                }
            }
        }
        } finally {
            releaseEntityBuffer();
        }
    }

    /** Collects live naval fleet telemetry, amphibious transport loads, and salvage wrecks for a faction. */
    public getNavalSummary(faction: number): NavalFleetSummary {
        let totalShips = 0;
        let flagshipCount = 0;
        let flagshipReadyCount = 0;
        let primaryFlagshipId = -1;
        let primaryFlagshipPos: NavalWorldPoint | null = null;
        let primaryFlagshipCd = 0;
        let warGalleonCount = 0;
        let bombardGalleassCount = 0;
        let readyBombardCount = 0;
        let transportCount = 0;
        let embarkedTroopsCount = 0;
        let pendingLandingsCount = 0;
        let loadedTransportId = -1;
        let loadedTransportPos: NavalWorldPoint | null = null;
        let scoutSkiffCount = 0;
        let readyBroadsideCount = 0;
        let activeSonarCount = 0;
        let readySonarCount = 0;
        let seaMineCount = 0;
        let dockCount = 0;
        let sailSum = 0;
        let salvageableWreckCount = 0;
        let nearestWreckPos: NavalWorldPoint | null = null;
        let primaryFleetId = -1;
        let primaryFleetPos: NavalWorldPoint | null = null;

        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Combat.hp[i] <= 0) continue;
            const uType = UnitType[i];
            if (uType === 169) {
                salvageableWreckCount++;
                if (!nearestWreckPos) {
                    nearestWreckPos = { x: Transform.x[i], y: Transform.y[i] };
                }
                continue;
            }
            if (Faction[i] !== faction) continue;

            if (uType === 46 || uType === 72 || uType === 73 || uType === 74) {
                dockCount++;
                continue;
            }
            if (uType === 98) {
                seaMineCount++;
                continue;
            }
            if (NavalCombatState.isShip[i] !== 1) continue;

            totalShips++;
            sailSum += NavalCombatState.sailIntegrity[i] || 100;
            if (primaryFleetId === -1) {
                primaryFleetId = i;
                primaryFleetPos = { x: Transform.x[i], y: Transform.y[i] };
            }

            if (NavalCombatState.sonarActive[i] === 1 && NavalCombatState.sonarTimer[i] > 0) {
                activeSonarCount++;
            } else {
                readySonarCount++;
            }

            const tier = NavalCombatState.shipTier[i];
            if (tier === 4 || uType === 160) {
                flagshipCount++;
                const cd = NavalCombatState.flagshipAbilityCd[i] || 0;
                if (cd <= 0) flagshipReadyCount++;
                if (primaryFlagshipId === -1) {
                    primaryFlagshipId = i;
                    primaryFlagshipPos = { x: Transform.x[i], y: Transform.y[i] };
                    primaryFlagshipCd = cd;
                }
                if ((NavalCombatState.broadsidePortCd[i] || 0) <= 0 || (NavalCombatState.broadsideStarboardCd[i] || 0) <= 0) {
                    readyBroadsideCount++;
                }
            } else if (uType === 47) {
                warGalleonCount++;
                if ((NavalCombatState.broadsidePortCd[i] || 0) <= 0 || (NavalCombatState.broadsideStarboardCd[i] || 0) <= 0) {
                    readyBroadsideCount++;
                }
            } else if (uType === 48) {
                bombardGalleassCount++;
                if ((NavalCombatState.shoreBombardCooldown[i] || 0) <= 0) {
                    readyBombardCount++;
                }
            } else if (uType === 49) {
                transportCount++;
                const load = Garrison.get(i)?.length || 0;
                embarkedTroopsCount += load;
                if (NavalCombatState.landingPending[i] === 1) pendingLandingsCount++;
                if (load > 0 && loadedTransportId === -1) {
                    loadedTransportId = i;
                    loadedTransportPos = { x: Transform.x[i], y: Transform.y[i] };
                }
            } else if (uType === 59 || tier === 1) {
                scoutSkiffCount++;
            }
        }

        return {
            totalShips,
            flagshipCount,
            flagshipReadyCount,
            primaryFlagshipId,
            primaryFlagshipPos,
            primaryFlagshipCd,
            warGalleonCount,
            bombardGalleassCount,
            readyBombardCount,
            transportCount,
            embarkedTroopsCount,
            pendingLandingsCount,
            loadedTransportId,
            loadedTransportPos,
            scoutSkiffCount,
            readyBroadsideCount,
            activeSonarCount,
            readySonarCount,
            seaMineCount,
            dockCount,
            avgSailIntegrityPct: totalShips > 0 ? Math.round(sailSum / totalShips) : 100,
            salvageableWreckCount,
            nearestWreckPos,
            maelstromCount: this.maelstroms.length,
            primaryFleetId,
            primaryFleetPos,
        };
    }

    /** Orders all ready War Galleons and Flagships of `faction` to fire a synchronized broadside salvo. */
    public executeFleetBroadside(faction: number): number {
        let fired = 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        const candidates: number[] = [];
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            if (NavalCombatState.isShip[i] !== 1) continue;
            const uType = UnitType[i];
            if (uType !== 47 && uType !== 160 && NavalCombatState.shipTier[i] !== 4) continue;
            if ((NavalCombatState.broadsidePortCd[i] || 0) <= 0 || (NavalCombatState.broadsideStarboardCd[i] || 0) <= 0) {
                candidates.push(i);
            }
        }
        for (const shipId of candidates) {
            if (this.fireBroadside(shipId, 'auto')) {
                fired++;
            }
        }
        return fired;
    }

    /** Triggers Sonar Ping across all living ships of `faction` not currently pinging. */
    public executeFleetSonarSweep(faction: number): number {
        let pinged = 0;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const i = dense[idx];
            if (Masks[i] === 0 || Faction[i] !== faction || Combat.hp[i] <= 0) continue;
            if (NavalCombatState.isShip[i] !== 1) continue;
            if (NavalCombatState.sonarActive[i] === 1 && NavalCombatState.sonarTimer[i] > 0) continue;
            if (this.triggerSonarPing(i)) {
                pinged++;
            }
        }
        return pinged;
    }
}
