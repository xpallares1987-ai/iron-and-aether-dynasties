import { describe, it, expect, beforeEach } from 'vitest';
import {
    ActiveEntities,
    ActiveFlareReveals,
    ActiveObserverWards,
    Combat,
    ComponentMask,
    Faction,
    Flying,
    GarrisonedIn,
    Masks,
    MoraleState,
    Render,
    SacredSiteState,
    Selected,
    Transform,
    UnitLayer,
    UnitType,
} from '../../../Components';
import { SpatialHashGrid } from '../../../SpatialHashGrid';
import {
    computeMaxVisionRadiusForFaction,
    getEntityVisionRadius,
    isPointVisibleInFow,
    updateFowWardsAndFlares,
} from '../RenderFowVision';
import { drawDynamicShadows, drawNightLightPools } from '../RenderLightingAndShadows';
import {
    drawConstructionSite,
    drawDashedCircle,
    drawDashedSegment,
    drawGroundOrderPings,
    drawSelectedFormationGuides,
    drawStrategicNatoIcons,
} from '../RenderTacticalOverlays';
import { drawMinimapTacticalOverlays, drawWorldObjectivesAndResources } from '../RenderMapAndMinimap';
import {
    drawGroundItemDrops,
    drawWorldBossTelegraphsAndHazards,
} from '../RenderBossTelegraphsAndVfx';
import {
    drawBattlefieldHazardDecals,
    drawRadarAndFortificationOverlays,
    drawSelectionBoxAndWallPreview,
    drawWorldEntityAurasAndMechanics,
} from '../RenderWorldEntitiesAndStructures';
import {
    drawEntityStatusOverlays,
    drawMinimapEntityDot,
    updateGhostMemoryOverlay,
} from '../RenderEntityOverlays';
import { GroundOrderPingStore } from '../../../../render/GroundOrderPings';
import { computeDayNightLighting } from '../../../../render/DayNightLighting';
import { IDENTITY_RIG } from '../../../../core/CameraView';
import {
    ActiveHazardAuras,
    ActivePitchInfernos,
    ActiveSeismicFissures,
    GhostMemory,
    GroundItems,
    HeroProgression,
    RadarState,
    WorldBossState,
} from '../../../Components';

function createMockGraphics() {
    const calls: string[] = [];
    const gfx: any = {
        visible: true,
        clear: () => { calls.push('clear'); return gfx; },
        circle: () => { calls.push('circle'); return gfx; },
        ellipse: () => { calls.push('ellipse'); return gfx; },
        rect: () => { calls.push('rect'); return gfx; },
        roundRect: () => { calls.push('roundRect'); return gfx; },
        poly: () => { calls.push('poly'); return gfx; },
        arc: () => { calls.push('arc'); return gfx; },
        moveTo: () => { calls.push('moveTo'); return gfx; },
        lineTo: () => { calls.push('lineTo'); return gfx; },
        fill: () => { calls.push('fill'); return gfx; },
        stroke: () => { calls.push('stroke'); return gfx; },
        calls,
    };
    return gfx;
}

describe('Decomposed RenderSystem Modules', () => {
    beforeEach(() => {
        while (ActiveEntities.count > 0) {
            const id = ActiveEntities.dense[ActiveEntities.count - 1];
            WorldBossState.isWorldBoss[id] = 0;
            WorldBossState.telegraphTimer[id] = 0;
            WorldBossState.transitionTimer[id] = 0;
            WorldBossState.isEnraged[id] = 0;
            RadarState.radarRadius[id] = 0;
            HeroProgression.skillPoints[id] = 0;
            GhostMemory.hasBeenSeen[id] = 0;
            ActiveEntities.remove(id);
        }
        ActiveObserverWards.wards.length = 0;
        ActiveFlareReveals.flares.length = 0;
        ActiveHazardAuras.length = 0;
        ActiveSeismicFissures.length = 0;
        ActivePitchInfernos.infernos.length = 0;
        GroundItems.length = 0;
        SacredSiteState.x.fill(0);
        SacredSiteState.y.fill(0);
        SacredSiteState.controllingFaction.fill(-1);
        SacredSiteState.captureProgress.fill(0);
        SacredSiteState.capturingFaction.fill(-1);
    });

    it('RenderFowVision computes vision bounds, spatial FOW visibility, and ward/flare expiration', () => {
        const eid = 10;
        const mask = ComponentMask.Transform | ComponentMask.Render;
        ActiveEntities.add(eid);
        Masks[eid] = mask;
        Faction[eid] = 0;
        UnitType[eid] = 240; // Radar Tower = 650px
        Flying[eid] = 0;
        Transform.x[eid] = 300;
        Transform.y[eid] = 300;

        expect(getEntityVisionRadius(eid)).toBe(650);
        expect(computeMaxVisionRadiusForFaction(0, false, mask, 1.0)).toBe(650);

        const grid = new SpatialHashGrid(32, 32, 128, 128);
        grid.insert(eid, 300, 300, 0, 0);
        const qBuf = new Int32Array(64);
        const dBuf = new Float32Array(64);

        expect(isPointVisibleInFow(grid, 500, 300, 0, false, 1.0, 650, mask, qBuf, dBuf)).toBe(true);
        expect(isPointVisibleInFow(grid, 1400, 1400, 0, false, 1.0, 650, mask, qBuf, dBuf)).toBe(false);

        // Observer ward reveals distant point, then expires when ticked
        ActiveObserverWards.wards.push({ id: 1, x: 1400, y: 1400, radius: 220, faction: 0, duration: 0.5, maxDuration: 60 });
        expect(isPointVisibleInFow(grid, 1420, 1410, 0, false, 1.0, 650, mask, qBuf, dBuf)).toBe(true);

        const fowGfx = createMockGraphics();
        let stamped = 0;
        updateFowWardsAndFlares({ fowEnabled: true, dt: 0.25, fowVisionGraphics: fowGfx } as any, true, 0, () => { stamped++; });
        expect(stamped).toBe(1);
        expect(ActiveObserverWards.wards).toHaveLength(1);

        updateFowWardsAndFlares({ fowEnabled: true, dt: 0.5, fowVisionGraphics: fowGfx } as any, true, 0, () => { stamped++; });
        expect(ActiveObserverWards.wards).toHaveLength(0);
    });

    it('RenderLightingAndShadows renders directional cast shadows by day and night light pools at night', () => {
        const eid = 15;
        ActiveEntities.add(eid);
        Masks[eid] = ComponentMask.Transform | ComponentMask.Render | ComponentMask.Combat | ComponentMask.Hero;
        UnitType[eid] = 15; // Hero
        Combat.hp[eid] = 200;
        GarrisonedIn[eid] = -1;
        UnitLayer[eid] = 0;
        Flying[eid] = 0;
        Render.radius[eid] = 14;
        Transform.x[eid] = 200;
        Transform.y[eid] = 200;
        Transform.prevX[eid] = 200;
        Transform.prevY[eid] = 200;
        Transform.z[eid] = 0;

        const shadowGfx = createMockGraphics();
        const lightGfx = createMockGraphics();
        const ctx: any = {
            currentViewLayer: 0,
            alpha: 1,
            gameTime: 10,
            treeNodes: [{ x: 150, y: 150 }],
            entityGraphics: {},
        };

        const dayLight = computeDayNightLighting(12, 'None', 'Clear');
        drawDynamicShadows(shadowGfx, ctx, dayLight, ActiveEntities.count, ActiveEntities.dense, 0, 600, 0, 600, 20);
        expect(shadowGfx.calls).toContain('poly');
        expect(shadowGfx.calls).toContain('ellipse');

        const nightLight = computeDayNightLighting(23, 'None', 'Clear');
        drawNightLightPools(lightGfx, ctx, nightLight, ActiveEntities.count, ActiveEntities.dense, 0, 600, 0, 600, 20);
        expect(lightGfx.calls).toContain('circle');
    });

    it('RenderTacticalOverlays draws dashed guides, pings, formations, NATO icons, and construction scaffolding', () => {
        const gfx = createMockGraphics();
        drawDashedSegment(gfx, 0, 0, 100, 0, 10, 5, 0x38bdf8, 2, 0.8);
        drawDashedCircle(gfx, 50, 50, 40, 0x38bdf8, 1.5, 0.8, 12);
        expect(gfx.calls).toContain('moveTo');
        expect(gfx.calls).toContain('stroke');

        const pings = new GroundOrderPingStore();
        pings.spawn(100, 100, 'attackMove');
        drawGroundOrderPings(gfx, { groundOrderPings: pings } as any);
        expect(gfx.calls).toContain('circle');

        // Formation guide + Strategic NATO icon when zoomed out
        const eid = 22;
        ActiveEntities.add(eid);
        Masks[eid] = ComponentMask.Transform | ComponentMask.Combat;
        Combat.hp[eid] = 100;
        Selected[eid] = 1;
        GarrisonedIn[eid] = -1;
        UnitLayer[eid] = 0;
        UnitType[eid] = 0;
        Faction[eid] = 0;
        Transform.x[eid] = 250;
        Transform.y[eid] = 250;
        MoraleState.formationType[eid] = 1; // Wedge
        MoraleState.facingAngle[eid] = 0;

        const formGfx = createMockGraphics();
        drawSelectedFormationGuides(formGfx, { currentViewLayer: 0 } as any, ActiveEntities.count, ActiveEntities.dense);
        expect(formGfx.calls).toContain('stroke');

        const natoGfx = createMockGraphics();
        drawStrategicNatoIcons(natoGfx, { camera: { scale: 0.3 }, currentViewLayer: 0 } as any, ActiveEntities.count, ActiveEntities.dense);
        expect(natoGfx.calls).toContain('poly');

        // Construction site scaffolding + restore on completion
        const sprite: any = { scale: { y: 1 }, y: 0, texture: { height: 64 } };
        const ui = createMockGraphics();
        const cgfx: any = { sprite, ui };
        drawConstructionSite(cgfx, eid, 0.35);
        expect(sprite.scale.y).toBeLessThan(1);
        expect(ui.calls).toContain('rect');
        drawConstructionSite(cgfx, eid, 0);
        expect(sprite.scale.y).toBe(1);
    });

    it('RenderMapAndMinimap draws minimap tactical filters and world skirmish objective crests', () => {
        SacredSiteState.x[0] = 400;
        SacredSiteState.y[0] = 400;
        SacredSiteState.controllingFaction[0] = 0;
        SacredSiteState.captureProgress[0] = 7.5;
        SacredSiteState.capturingFaction[0] = 1;

        const mmGfx = createMockGraphics();
        drawMinimapTacticalOverlays({
            minimapNeedsUpdate: true,
            minimapFilter: 'objectives',
            minimapGraphics: mmGfx,
            minimapPings: [{ x: 400, y: 400, life: 1, maxLife: 2, color: 0xef4444 }],
        } as any);
        expect(mmGfx.calls).toContain('poly');
        expect(mmGfx.calls).toContain('circle');

        const worldGfx = createMockGraphics();
        drawWorldObjectivesAndResources(
            worldGfx,
            { resourceNodes: [], treeNodes: [], stoneNodes: [], currentViewLayer: 0 } as any,
            0,
            800,
            0,
            800,
            1,
        );
        expect(worldGfx.calls).toContain('poly');
        expect(worldGfx.calls).toContain('arc');
    });

    it('RenderBossTelegraphsAndVfx draws ground drops, boss telegraphs, enraged auras, and hazard pools', () => {
        const bossId = 40;
        ActiveEntities.add(bossId);
        Masks[bossId] = ComponentMask.Transform | ComponentMask.Combat;
        UnitType[bossId] = 155;
        UnitLayer[bossId] = 0;
        Transform.x[bossId] = 300;
        Transform.y[bossId] = 300;
        Combat.hp[bossId] = 1200;
        WorldBossState.isWorldBoss[bossId] = 1;
        WorldBossState.isEnraged[bossId] = 1;
        WorldBossState.telegraphTimer[bossId] = 0.4;
        WorldBossState.telegraphX[bossId] = 360;
        WorldBossState.telegraphY[bossId] = 320;
        WorldBossState.telegraphRadius[bossId] = 138;

        GroundItems.push({ id: 1, itemId: 'potion_health', x: 200, y: 200, bounceOffset: -2, life: 30, maxLife: 60 });
        ActiveHazardAuras.push({ x: 360, y: 320, radius: 120, dps: 35, life: 6, maxLife: 10, type: 'magma' });

        const gfx = createMockGraphics();
        drawGroundItemDrops(gfx, 0, 600, 0, 600);
        drawWorldBossTelegraphsAndHazards(gfx, ActiveEntities.count, ActiveEntities.dense, 0, 600, 0, 600, 0, 1000);
        expect(gfx.calls).toContain('circle');
        expect(gfx.calls).toContain('moveTo');
        expect(gfx.calls).toContain('stroke');
    });

    it('RenderEntityOverlays draws hero unspent-SP crests, enemy ghost memory, and minimap dots', () => {
        const heroId = 45;
        ActiveEntities.add(heroId);
        Masks[heroId] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Hero;
        UnitType[heroId] = 21;
        Faction[heroId] = 0;
        Combat.hp[heroId] = 500;
        Combat.maxHp[heroId] = 600;
        HeroProgression.level[heroId] = 4;
        HeroProgression.xp[heroId] = 250;
        HeroProgression.maxXp[heroId] = 900;
        HeroProgression.skillPoints[heroId] = 1;

        const ui = createMockGraphics();
        const g: any = { sprite: { visible: true, alpha: 1, tint: 0xffffff, blendMode: 'normal' }, ui, displayedHp: 550 };
        drawEntityStatusOverlays(g, heroId, {
            curFac: 0,
            playerColor: 0x3b82f6,
            curHp: 500,
            curSel: 1,
            curType: 21,
            curBuff: 0,
            curDType: 0,
            curAType: 1,
            curConst: 0,
            curMat: 0,
            curHeroLevel: 4,
            curHeroXp: 250,
            isPoisoned: false,
            isBurned: false,
            isSlowed: false,
            isStunned: false,
            isRegen: false,
            isProjectile: false,
            isWorker: false,
            isBigRing: false,
            isMediumRing: false,
            isTier2Fortress: false,
            isTier3Fortress: false,
            dt: 0.016,
            nowMs: 1000,
        });
        expect(ui.calls).toContain('ellipse');
        expect(ui.calls).toContain('circle');
        expect(ui.calls).toContain('rect');

        // Ghost memory remembers and draws enemy barracks when hidden in fog
        const ghostGfx = createMockGraphics();
        const bldgId = 46;
        updateGhostMemoryOverlay({ fowEnabled: true, ghostMemoryGraphics: ghostGfx } as any, bldgId, 1, 7, 420, 420, true);
        expect(GhostMemory.hasBeenSeen[bldgId]).toBe(1);
        updateGhostMemoryOverlay({ fowEnabled: true, ghostMemoryGraphics: ghostGfx } as any, bldgId, 1, 7, 420, 420, false);
        expect(ghostGfx.calls).toContain('rect');

        // Minimap dot for hero adds gold highlight ring
        const mmGfx = createMockGraphics();
        drawMinimapEntityDot({ minimapFilter: 'all', minimapGraphics: mmGfx } as any, 0, 21, 0x3b82f6, 300, 300);
        expect(mmGfx.calls).toContain('rect');
        expect(mmGfx.calls).toContain('circle');
    });

    it('RenderWorldEntitiesAndStructures draws selection box, radar sweeps, fissures, and pitch infernos', () => {
        const radarId = 50;
        ActiveEntities.add(radarId);
        Masks[radarId] = ComponentMask.Transform | ComponentMask.Combat;
        UnitType[radarId] = 240;
        Combat.hp[radarId] = 400;
        Transform.x[radarId] = 250;
        Transform.y[radarId] = 250;
        RadarState.radarRadius[radarId] = 300;
        RadarState.sweepAngle[radarId] = 0.5;

        ActiveSeismicFissures.push({ x: 300, y: 300, radius: 100, angle: 0, life: 2, maxLife: 4 });
        ActivePitchInfernos.infernos.push({ x: 350, y: 350, radius: 60, duration: 4, maxDuration: 8, damagePerSec: 45 });

        const gfx = createMockGraphics();
        drawSelectionBoxAndWallPreview(gfx, { selectionBox: { active: true, startX: 10, startY: 10, endX: 80, endY: 80 } } as any, IDENTITY_RIG);
        drawWorldEntityAurasAndMechanics(gfx, { spawnParticle: () => {} } as any, ActiveEntities.count, ActiveEntities.dense, 1000);
        drawBattlefieldHazardDecals(gfx, {} as any, 1000);
        drawRadarAndFortificationOverlays(gfx, ActiveEntities.count, ActiveEntities.dense, 1000);

        expect(gfx.calls).toContain('rect');
        expect(gfx.calls).toContain('poly');
        expect(gfx.calls).toContain('arc');
        expect(gfx.calls).toContain('circle');
    });
});
