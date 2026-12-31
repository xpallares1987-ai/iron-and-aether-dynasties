import { materialize } from '../economy/Materialize';
import type { Game } from '../Game';
import type { CombatManager } from '../managers/CombatManager';
import {
    ActiveEntities, Masks, ComponentMask, Transform, Render, Combat, Faction,
    UnitType, Selected, UnitLayer, AvatarState, BuffType, BuffTimer,
    WorkerState, HitFlashTimer, StatusEffects
} from '../ecs/Components';

export class DoctrineEliteManager {
    private game: Game;
    private combatManager: CombatManager;

    constructor(game: Game, combatManager: CombatManager) {
        this.game = game;
        this.combatManager = combatManager;
    }

    public spawnArchangel(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 28;
        Render.color[id] = 0xfef08a; // Celestial gold
        Faction[id] = faction;
        UnitType[id] = 124; // Archangel of Light
        UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 3500;
        Combat.maxHp[id] = 3500;
        Combat.damage[id] = 75;
        Combat.attackRange[id] = 40;
        Combat.attackCooldown[id] = 0;
        AvatarState.durationRemaining[id] = 90.0;
        AvatarState.avatarType[id] = 1;

        this.game.effectManager.addBeam(x, y - 400, x, y, 0xfef08a, 0xffffff, 1.2, 40);
        this.game.effectManager.addShockwave(x, y, 120, 0xfef08a, 0.6, 5, 0.4);
        this.game.cameraShake = 15;
        this.game.audio.playSpatial('build', x, y, 0, 0);
        this.game.renderManager.spawnDamageText(x, y - 40, '⚡ ARCHANGEL OF LIGHT MANIFESTED!', false, 0xfef08a);
        return id;
    }

    public spawnBloodGodAvatar(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 32;
        Render.color[id] = 0xdc2626; // Blood red
        Faction[id] = faction;
        UnitType[id] = 125; // Avatar of the Blood God
        UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 3800;
        Combat.maxHp[id] = 3800;
        Combat.damage[id] = 90;
        Combat.attackRange[id] = 30;
        Combat.attackCooldown[id] = 0;
        AvatarState.durationRemaining[id] = 90.0;
        AvatarState.avatarType[id] = 2;

        this.game.effectManager.addBeam(x, y - 400, x, y, 0xdc2626, 0xffedd5, 1.2, 40);
        this.game.effectManager.addShockwave(x, y, 120, 0xdc2626, 0.6, 5, 0.4);
        this.game.cameraShake = 15;
        this.game.audio.playSpatial('build', x, y, 0, 0);
        this.game.renderManager.spawnDamageText(x, y - 40, '🩸 BLOOD GOD WAR-AVATAR DESCENDS!', false, 0xdc2626);
        return id;
    }

    public spawnFrostHarbinger(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 30;
        Render.color[id] = 0x38bdf8; // Frost azure
        Faction[id] = faction;
        UnitType[id] = 126; // Frost Harbinger
        UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 3400;
        Combat.maxHp[id] = 3400;
        Combat.damage[id] = 80;
        Combat.attackRange[id] = 120;
        Combat.attackCooldown[id] = 0;
        AvatarState.durationRemaining[id] = 90.0;
        AvatarState.avatarType[id] = 3;

        this.game.effectManager.addBeam(x, y - 400, x, y, 0x38bdf8, 0xffffff, 1.2, 40);
        this.game.effectManager.addShockwave(x, y, 120, 0x38bdf8, 0.6, 5, 0.4);
        this.game.cameraShake = 15;
        this.game.audio.playSpatial('build', x, y, 0, 0);
        this.game.renderManager.spawnDamageText(x, y - 40, '❄️ FROST HARBINGER AWAKENS!', false, 0x38bdf8);
        return id;
    }

    public spawnAvatarOfElune(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x;
        Transform.y[id] = y;
        Transform.prevX[id] = x;
        Transform.prevY[id] = y;
        Render.radius[id] = 28;
        Render.color[id] = 0xc084fc; // Moonlit violet
        Faction[id] = faction;
        UnitType[id] = 127; // Avatar of Elune
        UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]);
        Selected[id] = 0;
        Combat.hp[id] = 3600;
        Combat.maxHp[id] = 3600;
        Combat.damage[id] = 85;
        Combat.attackRange[id] = 140;
        Combat.attackCooldown[id] = 0;
        AvatarState.durationRemaining[id] = 90.0;
        AvatarState.avatarType[id] = 4;

        this.game.effectManager.addBeam(x, y - 400, x, y, 0xc084fc, 0xffffff, 1.2, 40);
        this.game.effectManager.addShockwave(x, y, 120, 0xc084fc, 0.6, 5, 0.4);
        this.game.cameraShake = 15;
        this.game.audio.playSpatial('build', x, y, 0, 0);
        this.game.renderManager.spawnDamageText(x, y - 40, '🌙 AVATAR OF AURELIA DESCENDS!', false, 0xc084fc);
        return id;
    }

    public invokeDivineBlessing(faction: number): boolean {
        const favorPool = faction === 0 ? this.game.favor : this.game.aiFavor;
        if (favorPool < 100) return false;

        if (faction === 0) this.game.favor -= 100;
        else this.game.aiFavor -= 100;
        this.game.emitResourceDelta?.(faction, 'favor', -100);

        // Apply +20% damage, +5 armor, +10 HP/s to all faction units for 30s
        const dense = ActiveEntities.dense;
        const activeCount = ActiveEntities.count;
        for (let k = 0; k < activeCount; k++) {
            const i = dense[k];
            if (Faction[i] === faction && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                BuffType[i] = 1;
                BuffTimer[i] = 30.0;
            }
        }

        const bMsg = '✨ DIVINE BLESSING INVOKED (+20% Dmg, +5 Armor, +10 HP/s for 30s)';
        const bCol = faction === 0 ? 0xfbbf24 : 0xef4444;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        const scale = this.game.camera?.scale || 1;
        this.game.renderManager?.spawnDamageText?.(
            (-(this.game.camera?.x ?? 0) + vw / 2) / scale,
            (-(this.game.camera?.y ?? 0) + vh / 2) / scale - 80,
            bMsg,
            false,
            bCol,
        );
        this.game.audio?.playSpatial?.('heal', 0, 0, 0, 0);
        if (faction === (this.game.localPlayerIndex ?? 0)) {
            const basePos = this.game.mapManager?.playerBase ?? { x: 240, y: 240 };
            (this.game as any).alerts?.push?.({
                category: 'upgrade',
                priority: 'high',
                title: 'Divine Blessing Active',
                detail: '+20% damage, +5 armor, +10 HP/s across your army for 30s',
                x: basePos.x,
                y: basePos.y,
                gameTimeSec: this.game.gameTime || 0,
            });
        }
        return true;
    }

    public invokeCelestialWrath(faction: number, x: number, y: number): boolean {
        const favorPool = faction === 0 ? this.game.favor : this.game.aiFavor;
        if (favorPool < 250) return false;

        if (faction === 0) this.game.favor -= 250;
        else this.game.aiFavor -= 250;
        this.game.emitResourceDelta?.(faction, 'favor', -250);

        const facName = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        const col = facName === 'Orcs' ? 0xdc2626 : (facName === 'Undead' ? 0x38bdf8 : (facName === 'NightElves' ? 0xc084fc : 0xfbbf24));

        this.game.effectManager?.addBeam?.(x, y - 500, x, y, col, 0xffffff, 1.2, 50);
        this.game.effectManager?.addShockwave?.(x, y, 160, col, 0.6, 6, 0.4);
        this.game.cameraShake = 20;

        // AoE damage 550
        const victims = this.game.grid?.query?.(x, y, 160) ?? [];
        for (const v of victims) {
            if (Faction[v] !== faction && (Masks[v] & ComponentMask.Combat) !== 0 && Combat.hp[v] > 0) {
                Combat.hp[v] -= 550;
                HitFlashTimer[v] = 0.2;
                this.game.renderManager?.spawnDamageText?.(Transform.x[v], Transform.y[v], '-550 CELESTIAL WRATH', false, col);
            }
        }
        this.game.audio?.playSpatial?.('hit', x, y, 0, 0);
        if (faction === (this.game.localPlayerIndex ?? 0)) {
            (this.game as any).alerts?.push?.({
                category: 'attack',
                priority: 'high',
                title: 'Celestial Wrath Impact',
                detail: 'Orbital beam dealt 550 AoE damage at target sector',
                x,
                y,
                gameTimeSec: this.game.gameTime || 0,
            });
            this.game.renderManager?.addMinimapPing?.(x, y, col, 2.4);
        }
        return true;
    }

    public summonDivineAvatar(faction: number, x: number, y: number): number {
        const favorPool = faction === 0 ? this.game.favor : this.game.aiFavor;
        if (favorPool < 500) return -1;

        if (faction === 0) this.game.favor -= 500;
        else this.game.aiFavor -= 500;

        const facName = faction === 0 ? this.game.playerFaction : this.game.aiFaction;
        let avatar: number;
        if (facName === 'Orcs') avatar = this.spawnBloodGodAvatar(faction, x, y);
        else if (facName === 'Undead') avatar = this.spawnFrostHarbinger(faction, x, y);
        else if (facName === 'NightElves') avatar = this.spawnAvatarOfElune(faction, x, y);
        else avatar = this.spawnArchangel(faction, x, y);
        return materialize(avatar, 'hero');
    }

    public assignWorkerToPray(workerId: number): void {
        if (UnitType[workerId] !== 1) return;
        WorkerState[workerId] = 10; // State 10 = Praying
        this.game.renderManager.spawnDamageText(Transform.x[workerId], Transform.y[workerId] - 20, '🙏 Praying for Favor', false, 0xfbbf24);
    }

    public spawnScarletInquisitor(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 16; Render.color[id] = 0xdc2626;
        Faction[id] = faction; UnitType[id] = 131; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 650; Combat.maxHp[id] = 650; Combat.damage[id] = 32; Combat.attackRange[id] = 22; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnArcaneGolem(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 18; Render.color[id] = 0x818cf8;
        Faction[id] = faction; UnitType[id] = 132; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 900; Combat.maxHp[id] = 900; Combat.damage[id] = 26; Combat.attackRange[id] = 24; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnIronJuggernaut(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 18; Render.color[id] = 0xb45309;
        Faction[id] = faction; UnitType[id] = 133; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 850; Combat.maxHp[id] = 850; Combat.damage[id] = 35; Combat.attackRange[id] = 24; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnVoidSoulEater(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 15; Render.color[id] = 0x7e22ce;
        Faction[id] = faction; UnitType[id] = 134; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 550; Combat.maxHp[id] = 550; Combat.damage[id] = 30; Combat.attackRange[id] = 140; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnPlagueFleshhulk(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 19; Render.color[id] = 0x84cc16;
        Faction[id] = faction; UnitType[id] = 135; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 950; Combat.maxHp[id] = 950; Combat.damage[id] = 28; Combat.attackRange[id] = 25; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnDreadKnight(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 17; Render.color[id] = 0x475569;
        Faction[id] = faction; UnitType[id] = 136; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 800; Combat.maxHp[id] = 800; Combat.damage[id] = 38; Combat.attackRange[id] = 24; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnDruidOfTheWild(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 15; Render.color[id] = 0x16a34a;
        Faction[id] = faction; UnitType[id] = 137; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 600; Combat.maxHp[id] = 600; Combat.damage[id] = 25; Combat.attackRange[id] = 110; Combat.attackCooldown[id] = 0;
        return id;
    }

    public spawnShadowWarden(faction: number, x: number, y: number): number {
        const id = this.game.ecs.createEntity(ComponentMask.Transform | ComponentMask.Velocity | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Selected);
        Transform.x[id] = x; Transform.y[id] = y; Transform.prevX[id] = x; Transform.prevY[id] = y;
        Render.radius[id] = 15; Render.color[id] = 0x065f46;
        Faction[id] = faction; UnitType[id] = 138; UnitLayer[id] = this.game.currentViewLayer || 0;
        this.combatManager.initCombatTypes(id, UnitType[id]); Selected[id] = 0;
        Combat.hp[id] = 620; Combat.maxHp[id] = 620; Combat.damage[id] = 36; Combat.attackRange[id] = 20; Combat.attackCooldown[id] = 0;
        return id;
    }

    public castHolyPyreCleave(casterId: number): void {
        const cx = Transform.x[casterId]; const cy = Transform.y[casterId]; const cFac = Faction[casterId];
        const enemies = this.game.grid.query(cx, cy, 90);
        for (const e of enemies) {
            if (Faction[e] !== cFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                Combat.hp[e] -= 120;
                HitFlashTimer[e] = 0.2;
                this.game.renderManager.spawnDamageText(Transform.x[e], Transform.y[e] - 15, '🔥 HOLY PYRE (-120)', false, 0xdc2626);
            }
        }
        this.game.effectManager.addShockwave(cx, cy, 90, 0xdc2626, 0.4, 4, 0.2);
    }

    public castSpellReflection(casterId: number): void {
        BuffType[casterId] = 2;
        BuffTimer[casterId] = 10.0;
        this.game.renderManager.spawnDamageText(Transform.x[casterId], Transform.y[casterId] - 20, '🛡️ REFLECTION SHIELD (10s)', false, 0x818cf8);
    }

    public castFlamethrowerBarrage(casterId: number, tx: number, ty: number): void {
        const cFac = Faction[casterId];
        const enemies = this.game.grid.query(tx, ty, 80);
        for (const e of enemies) {
            if (Faction[e] !== cFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                Combat.hp[e] -= 150;
                HitFlashTimer[e] = 0.2;
                StatusEffects.burnTimer[e] = 5.0;
                this.game.renderManager.spawnDamageText(Transform.x[e], Transform.y[e] - 15, '🔥 FLAMETHROWER (-150)', false, 0xf97316);
            }
        }
        this.game.effectManager.addShockwave(tx, ty, 80, 0xf97316, 0.4, 4, 0.2);
    }

    public castSoulDrain(casterId: number, targetId: number): void {
        if (Masks[targetId] === 0 || Combat.hp[targetId] <= 0) return;
        Combat.hp[targetId] -= 140;
        Combat.hp[casterId] = Math.min(Combat.maxHp[casterId], Combat.hp[casterId] + 140);
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId] - 15, '🌑 SOUL DRAIN (-140)', false, 0x7e22ce);
        this.game.renderManager.spawnDamageText(Transform.x[casterId], Transform.y[casterId] - 15, '+140 HP', false, 0x22c55e);
    }

    public castBileBarrelToss(casterId: number, tx: number, ty: number): void {
        const cFac = Faction[casterId];
        const enemies = this.game.grid.query(tx, ty, 85);
        for (const e of enemies) {
            if (Faction[e] !== cFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                Combat.hp[e] -= 110;
                StatusEffects.poisonTimer[e] = 6.0;
                StatusEffects.slowTimer[e] = 3.0;
                this.game.renderManager.spawnDamageText(Transform.x[e], Transform.y[e] - 15, '☣️ BILE BARREL (-110, Poisoned)', false, 0x84cc16);
            }
        }
        this.game.effectManager.addShockwave(tx, ty, 85, 0x84cc16, 0.4, 4, 0.2);
    }

    public castDarkSlumber(_casterId: number, targetId: number): void {
        if (Masks[targetId] === 0 || Combat.hp[targetId] <= 0) return;
        StatusEffects.stunTimer[targetId] = 4.0;
        this.game.renderManager.spawnDamageText(Transform.x[targetId], Transform.y[targetId] - 20, '💤 DARK SLUMBER (4s Sleep)', false, 0x38bdf8);
    }

    public toggleDruidBearForm(casterId: number): void {
        if (UnitType[casterId] !== 137) return;
        const isBear = Combat.maxHp[casterId] > 600;
        if (isBear) {
            Combat.maxHp[casterId] = 600;
            Combat.hp[casterId] = Math.min(600, Combat.hp[casterId]);
            Combat.damage[casterId] = 25;
            Combat.attackRange[casterId] = 110;
            Render.radius[casterId] = 15;
            this.game.renderManager.spawnDamageText(Transform.x[casterId], Transform.y[casterId] - 20, '🌿 Druid Form', false, 0x16a34a);
        } else {
            Combat.maxHp[casterId] = 1100;
            Combat.hp[casterId] += 500;
            Combat.damage[casterId] = 45;
            Combat.attackRange[casterId] = 25;
            Render.radius[casterId] = 20;
            this.game.renderManager.spawnDamageText(Transform.x[casterId], Transform.y[casterId] - 20, '🐻 BEAR FORM (+500 HP, 45 Dmg)', false, 0xb45309);
        }
        this.game.effectManager.addShockwave(Transform.x[casterId], Transform.y[casterId], 50, 0x16a34a, 0.4, 3, 0.2);
    }

    public castFanOfKnives(casterId: number): void {
        const cx = Transform.x[casterId]; const cy = Transform.y[casterId]; const cFac = Faction[casterId];
        const enemies = this.game.grid.query(cx, cy, 110);
        for (const e of enemies) {
            if (Faction[e] !== cFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                Combat.hp[e] -= 180;
                HitFlashTimer[e] = 0.2;
                this.game.renderManager.spawnDamageText(Transform.x[e], Transform.y[e] - 15, '🗡️ FAN OF KNIVES (-180)', false, 0x065f46);
            }
        }
        this.game.effectManager.addShockwave(cx, cy, 110, 0x065f46, 0.4, 4, 0.2);
    }

    public castShadowBlink(casterId: number, tx: number, ty: number): void {
        Transform.x[casterId] = tx;
        Transform.y[casterId] = ty;
        this.game.effectManager.addShockwave(tx, ty, 60, 0x065f46, 0.4, 4, 0.2);
        this.game.renderManager.spawnDamageText(tx, ty - 20, '✨ SHADOW BLINK', false, 0x065f46);
    }
}
