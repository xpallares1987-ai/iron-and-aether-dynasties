import { cosmeticRandom } from '../core/DeterministicRandom';
import * as PIXI from 'pixi.js';
import type { Game } from '../Game';
import type { GameContext } from '../ecs/Systems';
import { renderSystem } from '../ecs/systems/RenderSystem';
import { Transform, Masks, ComponentMask, Combat } from '../ecs/Components';
import type { Renderer3D } from '../render3d/Renderer3D';
import { isIdentityRig, uprightMatrix, viewCenter, viewCorners, worldToScreenMatrix, type Affine2D } from '../core/CameraView';

export const RENDER3D_STORAGE_KEY = 'iad_render3d';

export class RenderManager {
    public pixiApp: PIXI.Application;
    public worldContainer: PIXI.Container;
    
    public entityGraphics: PIXI.Graphics[] = [];
    public mapGraphics: PIXI.Graphics;
    public blightGraphics: PIXI.Graphics;
    public selectionGraphics: PIXI.Graphics;
    
    public static readonly FOW_SCALE = 0.25;

    public fowRenderTexture: PIXI.RenderTexture;
    public exploredRenderTexture: PIXI.RenderTexture;
    public exploredSprite: PIXI.Sprite;
    public exploredStampContainer: PIXI.Container;
    public fowContainer: PIXI.Container;
    public fowVisionGraphics: PIXI.Graphics;
    public exploredGraphics: PIXI.Graphics;
    public unexploredContainer: PIXI.Container;
    public fowGreyBg: PIXI.Graphics;
    public unexploredBg: PIXI.Graphics;
    public exploredGrid: Uint8Array = new Uint8Array(0);
    public exploredGridCols: number = 0;
    public exploredGridRows: number = 0;
    public fowUpdateTimer: number = 1;
    public worldFowSprite!: PIXI.Sprite;
    /** WC3-style ghost outline canvas — persists last-seen enemy building positions in grey fog */
    public ghostMemoryGraphics: PIXI.Graphics = new PIXI.Graphics();
    /** Whether allied-player vision is merged into this player's FOW (multiplayer toggle) */
    public allyVisionEnabled: boolean = true;

    public radialMenu!: PIXI.Container;
    public entityLayer: PIXI.Container;
    public mapContainer: PIXI.Container;
    public mapSpriteContainer: PIXI.Container;
    public particleGraphics: PIXI.Graphics;
    /** Dynamic directional cast shadows rendered under entities in 2D mode. */
    public shadowGraphics: PIXI.Graphics = new PIXI.Graphics();
    /** Additive warm torch, hearth, tower, and hero light pools rendered above the night tint. */
    public nightLightGraphics: PIXI.Graphics = new PIXI.Graphics();
    public uiText: PIXI.Text;
    
    public nightIcon!: PIXI.Sprite;
    private tooltipContainer!: PIXI.Container;
    private tooltipText!: PIXI.Text;
    
    public mapNeedsRedraw: boolean = true;

    /** Three.js world renderer drawn underneath the (transparent) Pixi canvas. */
    public renderer3d: Renderer3D | null = null;
    private renderer3dLoading: Promise<boolean> | null = null;
    private render3dWanted = true;
    private render3dStaticDirty = true;
    /** Seconds until the static 3D layer may be rebuilt again (rebuilds cost ~15 ms). */
    private render3dStaticCooldown = 0;

    public minimapContainer!: PIXI.Container;
    public minimapBg!: PIXI.Graphics;
    public minimapGraphics!: PIXI.Graphics;
    public minimapFowSprite!: PIXI.Sprite;
    public cameraRect!: PIXI.Graphics;
    public minimapUpdateTimer: number = 0;
    public minimapFilter: 'all' | 'military' | 'economy' | 'objectives' | 'elevation' = 'all';
    public minimapPingArmed: boolean = false;
    public onMinimapPingDisarmed?: () => void;
    public minimapPings: Array<{ x: number; y: number; color: number; age: number; maxAge: number }> = [];
    public cameraShake: number = 0;
    /** Ground -> screen matrix applied to the world container this frame. */
    public readonly worldMatrix: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
    private readonly pixiWorldMatrix = new PIXI.Matrix();
    
    public weatherParticleGraphics!: PIXI.Graphics;
    public lightningFlashGraphics!: PIXI.Graphics;
    public maelstromGraphics: PIXI.Graphics = new PIXI.Graphics();
    private maelstromRotation: number = 0;
    private weatherParticles: { x: number; y: number; vx: number; vy: number; len: number; alpha: number; wobble: number }[] = [];

    public loadedTextures: { [key: string]: PIXI.Texture } = {};
    public damageTexts: { text: PIXI.Text, life: number, maxLife: number, wx: number, wy: number }[] = [];
    private readonly textUpright: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
    private readonly textMatrix = new PIXI.Matrix();
    public textPool: PIXI.Text[] = [];
    public speechBubbles: { container: PIXI.Container, life: number, maxLife: number, entityId: number, baseX: number, baseY: number }[] = [];

    public game: Game;
    public canvas: HTMLCanvasElement;

    constructor(game: Game, canvas: HTMLCanvasElement) {
        this.game = game;
        this.canvas = canvas;
        this.pixiApp = new PIXI.Application();
        this.worldContainer = new PIXI.Container();
        
        // FOW (1/4 resolution offscreen render targets to prevent full-res GPU blur bottlenecks)
        const mapW = game.cols * 20;
        const mapH = game.rows * 20;
        const fowW = Math.max(1, Math.ceil(mapW * RenderManager.FOW_SCALE));
        const fowH = Math.max(1, Math.ceil(mapH * RenderManager.FOW_SCALE));
        this.fowRenderTexture = PIXI.RenderTexture.create({ width: fowW, height: fowH });
        this.exploredRenderTexture = PIXI.RenderTexture.create({ width: fowW, height: fowH });

        this.fowContainer = new PIXI.Container();
        this.fowContainer.scale.set(RenderManager.FOW_SCALE);

        this.fowGreyBg = new PIXI.Graphics();
        this.fowGreyBg.rect(0, 0, mapW, mapH).fill({ color: 0x000000, alpha: 0.5 });
        this.fowContainer.addChild(this.fowGreyBg);

        this.unexploredBg = new PIXI.Graphics();
        this.unexploredBg.rect(0, 0, mapW, mapH).fill({ color: 0x000000, alpha: 1.0 });
        this.exploredGraphics = new PIXI.Graphics();
        this.exploredGraphics.blendMode = 'erase';

        this.exploredStampContainer = new PIXI.Container();
        this.exploredStampContainer.scale.set(RenderManager.FOW_SCALE);
        this.exploredStampContainer.addChild(this.exploredGraphics);

        this.unexploredContainer = new PIXI.Container();
        this.unexploredContainer.scale.set(RenderManager.FOW_SCALE);
        this.unexploredContainer.addChild(this.unexploredBg);

        this.exploredSprite = new PIXI.Sprite(this.exploredRenderTexture);
        this.exploredSprite.width = mapW;
        this.exploredSprite.height = mapH;
        this.fowContainer.addChild(this.exploredSprite);

        this.fowVisionGraphics = new PIXI.Graphics();
        this.fowVisionGraphics.blendMode = 'erase';
        this.fowContainer.filters = [new PIXI.AlphaFilter(), new PIXI.BlurFilter({ strength: 5, quality: 1 })];
        this.fowContainer.addChild(this.fowVisionGraphics);
        
        this.mapContainer = new PIXI.Container();
        this.mapGraphics = new PIXI.Graphics();
        this.mapSpriteContainer = new PIXI.Container();
        this.mapContainer.addChild(this.mapGraphics);
        this.mapContainer.addChild(this.mapSpriteContainer);

        this.selectionGraphics = new PIXI.Graphics();
        this.entityLayer = new PIXI.Container();
        this.particleGraphics = new PIXI.Graphics();
        
        // INSTANCIACIÓN EN CONSTRUCTOR PARA PREVENIR ERRORES DE LECTURA DE UNDEFINED EN GAME.TS
        this.blightGraphics = new PIXI.Graphics();
        this.blightGraphics.blendMode = 'multiply';
        this.blightGraphics.alpha = 0.5;

        this.weatherParticleGraphics = new PIXI.Graphics();
        this.lightningFlashGraphics = new PIXI.Graphics();

        this.uiText = new PIXI.Text({ text: 'Resources: 0', style: { fill: 0xffffff, fontSize: 20, fontWeight: 'bold' } });
        this.uiText.x = 20;
        this.uiText.y = 20;
    }

    public async init() {
        try {
            this.render3dWanted = localStorage.getItem(RENDER3D_STORAGE_KEY) !== '0';
        } catch { /* storage unavailable: keep default */ }
        await this.pixiApp.init({
            canvas: this.canvas, resizeTo: window, backgroundColor: 0x222222,
            backgroundAlpha: 1,
        });
        if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__iadGame = this.game;
        if (this.render3dWanted) {
            void this.loadRenderer3D();
        }

        const textureList = [
            '/assets/fighter.webp', '/assets/archer.webp', '/assets/healer.webp', '/assets/worker.webp',
            '/assets/base.webp', '/assets/tower.webp', '/assets/mine.webp', '/assets/gold.webp',
            '/assets/barracks.webp', '/assets/cavalry.webp', '/assets/tree.webp', '/assets/stone.webp',
            '/assets/castle.webp', '/assets/wall.webp', '/assets/skeleton.webp', '/assets/skeleton_archer.webp',
            '/assets/zombie.webp', '/assets/giant_zombie.webp', '/assets/necromancer.webp',
            '/assets/gryphon.webp', '/assets/bone_dragon.webp', '/assets/pikeman.webp',
            '/assets/catapult.webp', '/assets/battering_ram.webp', '/assets/blacksmith.webp',
            '/assets/cannon_tower.webp', '/assets/magic_tower.webp', '/assets/food.webp',
            '/assets/mage.webp', '/assets/siege_workshop.webp', '/assets/lumber_mill.webp',
            '/assets/gold_mine.webp', '/assets/moon.png'
        ];

        const assets: Record<string, PIXI.Texture> = {};
        const loadTextureWithRetry = async (url: string): Promise<PIXI.Texture> => {
            let lastErr: unknown;
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    return await PIXI.Assets.load(url);
                } catch (err) {
                    lastErr = err;
                    try { await PIXI.Assets.unload(url); } catch { /* cache may not have entry */ }
                    if (attempt < 2) {
                        await new Promise(resolve => setTimeout(resolve, 180 * (attempt + 1)));
                    }
                }
            }
            console.warn(`Failed to load texture ${url}, using fallback`, lastErr);
            return PIXI.Texture.WHITE;
        };
        await Promise.all(textureList.map(async (url) => {
            assets[url] = await loadTextureWithRetry(url);
        }));
        
        this.loadedTextures = {
            fighter: assets['/assets/fighter.webp'], archer: assets['/assets/archer.webp'], healer: assets['/assets/healer.webp'],
            worker: assets['/assets/worker.webp'], base: assets['/assets/base.webp'], tower: assets['/assets/tower.webp'],
            barracks: assets['/assets/barracks.webp'], mine: assets['/assets/mine.webp'], gold: assets['/assets/gold.webp'],
            cavalry: assets['/assets/cavalry.webp'], tree: assets['/assets/tree.webp'], stone: assets['/assets/stone.webp'],
            castle: assets['/assets/castle.webp'], wall: assets['/assets/wall.webp'], skeleton: assets['/assets/skeleton.webp'],
            skeleton_archer: assets['/assets/skeleton_archer.webp'], zombie: assets['/assets/zombie.webp'],
            giant_zombie: assets['/assets/giant_zombie.webp'], necromancer: assets['/assets/necromancer.webp'],
            gryphon: assets['/assets/gryphon.webp'], bone_dragon: assets['/assets/bone_dragon.webp'],
            pikeman: assets['/assets/pikeman.webp'], catapult: assets['/assets/catapult.webp'],
            battering_ram: assets['/assets/battering_ram.webp'], blacksmith: assets['/assets/blacksmith.webp'],
            cannon_tower: assets['/assets/cannon_tower.webp'], magic_tower: assets['/assets/magic_tower.webp'],
            mage: assets['/assets/mage.webp'], siege_workshop: assets['/assets/siege_workshop.webp'],
            lumber_mill: assets['/assets/lumber_mill.webp'], gold_mine: assets['/assets/gold_mine.webp']
        };

        this.pixiApp.stage.addChild(this.worldContainer);
        
        // CENTRALIZADO AÑADIDO DE CAPAS EN RENDER MANAGER, ELIMINADO DE GAME.TS
        this.worldContainer.addChild(this.blightGraphics);
        this.worldContainer.addChild(this.mapContainer);
        this.worldContainer.addChild(this.maelstromGraphics);
        this.worldContainer.addChild(this.shadowGraphics);
        this.worldContainer.addChild(this.entityLayer);
        this.worldContainer.addChild(this.particleGraphics);
        if (this.game.dayNightGraphics) {
            this.worldContainer.addChild(this.game.dayNightGraphics);
        }
        this.nightLightGraphics.blendMode = 'add';
        this.worldContainer.addChild(this.nightLightGraphics);
        this.worldContainer.addChild(this.ghostMemoryGraphics); // WC3 ghost memory layer (under FOW)
        this.worldFowSprite = new PIXI.Sprite(this.fowRenderTexture);
        this.worldFowSprite.width = this.game.cols * 20;
        this.worldFowSprite.height = this.game.rows * 20;
        this.worldContainer.addChild(this.worldFowSprite);
        this.worldContainer.addChild(this.selectionGraphics);

        
        this.createRadialMenu();
        this.pixiApp.stage.addChild(this.uiText);
        
        this.nightIcon = new PIXI.Sprite(assets['/assets/moon.png'] || PIXI.Texture.WHITE);
        this.nightIcon.alpha = 0;
        // Invisible hover zone for the night tooltip: keep it icon-sized, not the texture's size.
        this.nightIcon.width = 32;
        this.nightIcon.height = 32;
        this.nightIcon.interactive = true;
        this.nightIcon.eventMode = 'static';
        this.pixiApp.stage.addChild(this.nightIcon);
        this.createTooltip();
        
        this.nightIcon.on('pointerover', (e) => {
            const pos = e.data.global;
            this.showTooltip('Night phase: Undead gain +20 % damage and receive –20 % incoming damage. Humans/Orcs lose up to 40 % vision.', pos);
        });
        this.nightIcon.on('pointerout', () => this.hideTooltip());
        this.setupMinimap();
        
        this.pixiApp.stage.addChild(this.weatherParticleGraphics);
        this.pixiApp.stage.addChild(this.lightningFlashGraphics);

        // Pre-allocate 140 zero-GC weather particles
        const sw = window.innerWidth;
        const sh = window.innerHeight;
        for (let p = 0; p < 140; p++) {
            this.weatherParticles.push({
                x: cosmeticRandom() * sw,
                y: cosmeticRandom() * sh,
                vx: 0,
                vy: 0,
                len: cosmeticRandom() * 12 + 10,
                alpha: cosmeticRandom() * 0.5 + 0.3,
                wobble: cosmeticRandom() * Math.PI * 2
            });
        }

        window.addEventListener('resize', () => {
            this.resizeMinimap();
        });
    }

    private createTooltip() {
        this.tooltipContainer = new PIXI.Container();
        this.tooltipContainer.visible = false;
        this.tooltipContainer.zIndex = 1000;
        
        const bg = new PIXI.Graphics();
        bg.rect(0, 0, 260, 60);
        bg.fill({ color: 0x000000, alpha: 0.8 });
        bg.stroke({ color: 0x5d4037, width: 2 });
        this.tooltipContainer.addChild(bg);
        
        this.tooltipText = new PIXI.Text({
            text: '',
            style: {
                fontFamily: 'Courier New',
                fontSize: 12,
                fill: 0xf1e5c5,
                wordWrap: true,
                wordWrapWidth: 240,
            }
        });
        this.tooltipText.position.set(10, 10);
        this.tooltipContainer.addChild(this.tooltipText);
        
        this.pixiApp.stage.addChild(this.tooltipContainer);
    }

    public showTooltip(text: string, pos?: { x: number, y: number }) {
        if (!this.tooltipContainer) return;
        this.tooltipText.text = text;
        if (pos) {
            this.tooltipContainer.position.set(pos.x, pos.y);
        }
        this.tooltipContainer.visible = true;
    }

    public hideTooltip() {
        if (!this.tooltipContainer) return;
        this.tooltipContainer.visible = false;
    }

    public setupMinimap() {
        this.minimapContainer = new PIXI.Container();
        this.minimapGraphics = new PIXI.Graphics();
        this.cameraRect = new PIXI.Graphics();
        
        this.minimapBg = new PIXI.Graphics();
        const mapW = this.game.cols * 20;
        const mapH = this.game.rows * 20;
        this.minimapBg.rect(0, 0, mapW, mapH).fill({ color: 0x000000, alpha: 0.8 });
        for (const t of this.game.mapManager.treeNodes) this.minimapBg.rect(t.x - 10, t.y - 10, 20, 20).fill({ color: 0x228b22 });
        for (const g of this.game.mapManager.resourceNodes) this.minimapBg.rect(g.x - 10, g.y - 10, 20, 20).fill({ color: 0xffd700 });
        for (const s of this.game.mapManager.stoneNodes) this.minimapBg.rect(s.x - 10, s.y - 10, 20, 20).fill({ color: 0xa9a9a9 });
        
        this.minimapContainer.addChild(this.minimapBg);
        this.minimapContainer.addChild(this.minimapGraphics);
        this.minimapFowSprite = new PIXI.Sprite(this.fowRenderTexture);
        this.minimapContainer.addChild(this.minimapFowSprite);
        this.minimapContainer.addChild(this.cameraRect);

        this.minimapContainer.eventMode = 'static';
        this.minimapContainer.cursor = 'pointer';
        
        this.minimapContainer.on('pointerdown', (e) => {
            const localPos = e.getLocalPosition(this.minimapContainer);
            const mapW = this.game.cols * 20;
            const mapH = this.game.rows * 20;
            const wx = Math.max(0, Math.min(mapW, localPos.x));
            const wy = Math.max(0, Math.min(mapH, localPos.y));
            const shiftHeld = Boolean(e.shiftKey || this.game.inputManager?.isShiftDown);
            const hasSelection = this.game.getLocalSelectedIds().length > 0;

            if (!this.game.isAIVsAI && hasSelection) {
                // Right-click on minimap: Move / Rally (or Attack-Move with Alt held)
                if (e.button === 2) {
                    if (e.altKey) {
                        this.game.inputManager.issueAttackMoveCommand(wx, wy, shiftHeld);
                        this.addMinimapPing(wx, wy, 0xf43f5e);
                    } else {
                        this.game.inputManager.issueMoveCommand(wx, wy, shiftHeld);
                        this.addMinimapPing(wx, wy, 0x22c55e);
                    }
                    this.game.audio?.playUIClick();
                    e.stopPropagation();
                    return;
                }
                // Left-click while in AttackMove / Patrol / Command targeting mode
                if (e.button === 0 && this.game.interactionMode === 'AttackMove') {
                    this.game.inputManager.issueAttackMoveCommand(wx, wy, shiftHeld);
                    this.addMinimapPing(wx, wy, 0xf43f5e);
                    if (!shiftHeld) this.game.interactionMode = 'Select';
                    this.game.audio?.playUIClick();
                    e.stopPropagation();
                    return;
                }
                if (e.button === 0 && this.game.interactionMode === 'Patrol') {
                    this.game.inputManager.issuePatrolCommand(wx, wy, shiftHeld);
                    this.addMinimapPing(wx, wy, 0x22d3ee);
                    if (!shiftHeld) this.game.interactionMode = 'Select';
                    this.game.audio?.playUIClick();
                    e.stopPropagation();
                    return;
                }
                if (e.button === 0 && this.game.interactionMode === 'Command') {
                    this.game.inputManager.issueMoveCommand(wx, wy, shiftHeld);
                    this.addMinimapPing(wx, wy, 0x22c55e);
                    if (!shiftHeld) this.game.interactionMode = 'Select';
                    this.game.audio?.playUIClick();
                    e.stopPropagation();
                    return;
                }
            }

            if (e.button === 0 && this.minimapPingArmed) {
                this.addMinimapPing(wx, wy, 0x22d3ee, 1.8);
                this.game.groundOrderPings.spawn(wx, wy, 'patrol');
                this.game.alerts.push({
                    category: 'unit',
                    title: 'Tactical Map Ping',
                    detail: `Sector (${Math.round(wx / 20)}, ${Math.round(wy / 20)}) spotlighted`,
                    x: wx,
                    y: wy,
                    gameTimeSec: this.game.gameTime,
                });
                this.minimapPingArmed = false;
                this.onMinimapPingDisarmed?.();
                this.game.audio?.playUIClick();
                e.stopPropagation();
                return;
            }

            if (e.button === 0) {
                this.game.panCameraToWorld(wx, wy);
                this.worldContainer.position.set(this.game.camera.x, this.game.camera.y);
                this.mapNeedsRedraw = true;
            }
            e.stopPropagation();
        });
        
        this.minimapContainer.on('pointermove', (e) => {
            if (e.buttons === 1 && this.game.interactionMode === 'Select') { 
                const localPos = e.getLocalPosition(this.minimapContainer);
                const mapW = this.game.cols * 20;
                const mapH = this.game.rows * 20;
                const wx = Math.max(0, Math.min(mapW, localPos.x));
                const wy = Math.max(0, Math.min(mapH, localPos.y));
                this.game.panCameraToWorld(wx, wy);
                this.worldContainer.position.set(this.game.camera.x, this.game.camera.y);
                this.mapNeedsRedraw = true;
            }
        });

        this.pixiApp.stage.addChild(this.minimapContainer);
        this.resizeMinimap();
    }

    public addMinimapPing(x: number, y: number, color: number = 0x22c55e, maxAge: number = 1.1): void {
        this.minimapPings.push({ x, y, color, age: 0, maxAge });
        if (this.minimapPings.length > 12) this.minimapPings.shift();
    }

    public setMinimapFilter(mode: 'all' | 'military' | 'economy' | 'objectives' | 'elevation'): void {
        this.minimapFilter = mode;
        this.minimapUpdateTimer = 1;
    }
    
    public resizeMinimap() {
        if (!this.minimapContainer) return;
        const innerSize = 192;
        const mapW = this.game.cols * 20;
        const mapH = this.game.rows * 20;
        this.minimapContainer.scale.set(innerSize / mapW, innerSize / mapH);
        this.minimapContainer.position.set(4, window.innerHeight - 196);

        if (this.minimapBg) {
            this.minimapBg.clear();
            this.minimapBg.rect(0, 0, mapW, mapH).fill({ color: 0x000000, alpha: 0.8 });
            for (const t of this.game.mapManager.treeNodes) this.minimapBg.rect(t.x - 10, t.y - 10, 20, 20).fill({ color: 0x228b22 });
            for (const g of this.game.mapManager.resourceNodes) this.minimapBg.rect(g.x - 10, g.y - 10, 20, 20).fill({ color: 0xffd700 });
            for (const s of this.game.mapManager.stoneNodes) this.minimapBg.rect(s.x - 10, s.y - 10, 20, 20).fill({ color: 0xa9a9a9 });
        }
        if (this.minimapFowSprite && this.fowRenderTexture) {
            this.minimapFowSprite.texture = this.fowRenderTexture;
            this.minimapFowSprite.width = mapW;
            this.minimapFowSprite.height = mapH;
        }
    }

    public resizeMap(cols: number, rows: number) {
        const mapW = cols * 20;
        const mapH = rows * 20;
        const fowW = Math.max(1, Math.ceil(mapW * RenderManager.FOW_SCALE));
        const fowH = Math.max(1, Math.ceil(mapH * RenderManager.FOW_SCALE));

        if (this.fowRenderTexture) {
            this.fowRenderTexture.destroy(true);
        }
        this.fowRenderTexture = PIXI.RenderTexture.create({ width: fowW, height: fowH });
        if (this.worldFowSprite) {
            this.worldFowSprite.texture = this.fowRenderTexture;
            this.worldFowSprite.width = mapW;
            this.worldFowSprite.height = mapH;
        }

        if (this.exploredRenderTexture) {
            this.exploredRenderTexture.destroy(true);
        }
        this.exploredRenderTexture = PIXI.RenderTexture.create({ width: fowW, height: fowH });
        if (this.exploredSprite) {
            this.exploredSprite.texture = this.exploredRenderTexture;
            this.exploredSprite.width = mapW;
            this.exploredSprite.height = mapH;
        }

        this.fowGreyBg.clear();
        this.fowGreyBg.rect(0, 0, mapW, mapH).fill({ color: 0x000000, alpha: 0.5 });

        this.unexploredBg.clear();
        this.unexploredBg.rect(0, 0, mapW, mapH).fill({ color: 0x000000, alpha: 1.0 });

        if (this.pixiApp?.renderer && this.unexploredContainer) {
            this.pixiApp.renderer.render({
                container: this.unexploredContainer,
                target: this.exploredRenderTexture,
                clear: true
            });
        }

        this.exploredGridCols = Math.max(1, Math.ceil(mapW / 40));
        this.exploredGridRows = Math.max(1, Math.ceil(mapH / 40));
        this.exploredGrid = new Uint8Array(this.exploredGridCols * this.exploredGridRows);

        this.exploredGraphics.clear();
        this.fowVisionGraphics.clear();
        this.fowUpdateTimer = 1;

        if (this.game.dayNightGraphics) {
            this.game.dayNightGraphics.clear();
            this.game.dayNightGraphics.rect(0, 0, mapW, mapH).fill({ color: 0xffffff, alpha: 1.0 });
        }

        this.resizeMinimap();
    }

    public createRadialMenu() {
        this.radialMenu = new PIXI.Container();
        this.radialMenu.visible = false;
        this.worldContainer.addChild(this.radialMenu);

        const btnFighter = new PIXI.Graphics();
        btnFighter.circle(-40, 20, 20).fill({ color: 0x3b82f6 });
        const txtFighter = new PIXI.Text({ text: 'F', style: { fill: 0xffffff, fontSize: 16 } });
        txtFighter.anchor.set(0.5); txtFighter.position.set(-40, 20);
        
        const btnArcher = new PIXI.Graphics();
        btnArcher.circle(40, 20, 20).fill({ color: 0x1e3a8a });
        const txtArcher = new PIXI.Text({ text: 'A', style: { fill: 0xffffff, fontSize: 16 } });
        txtArcher.anchor.set(0.5); txtArcher.position.set(40, 20);

        const btnHealer = new PIXI.Graphics();
        btnHealer.circle(0, -40, 20).fill({ color: 0x22c55e });
        const txtHealer = new PIXI.Text({ text: 'H', style: { fill: 0xffffff, fontSize: 16 } });
        txtHealer.anchor.set(0.5); txtHealer.position.set(0, -40);

        const btnWorker = new PIXI.Graphics();
        btnWorker.circle(0, 50, 20).fill({ color: 0xeab308 });
        const txtWorker = new PIXI.Text({ text: 'W', style: { fill: 0xffffff, fontSize: 16 } });
        txtWorker.anchor.set(0.5); txtWorker.position.set(0, 50);

        this.radialMenu.addChild(btnFighter, txtFighter, btnArcher, txtArcher, btnHealer, txtHealer, btnWorker, txtWorker);
    }

    public spawnDamageText(x: number, y: number, amount: number | string, isPlayerTakingDamage: boolean = false, forceColor?: number) {
        let displayText = '';
        let defaultColor = isPlayerTakingDamage ? 0xff0000 : 0xffff00;

        if (typeof amount === 'string') {
            displayText = amount;
            if (forceColor !== undefined) defaultColor = forceColor;
        } else {
            if (amount === 0 && forceColor === undefined) return;
            // Float damage (armour/multipliers) produced texts like "-13.860000000000001".
            amount = Math.abs(amount) >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10;
            if (forceColor !== undefined) {
                defaultColor = forceColor;
                if (forceColor === 0x4ade80 || forceColor === 0x22c55e || forceColor === 0x00ff00) {
                    displayText = `+${amount}`;
                } else if (forceColor === 0xffd700 || forceColor === 0xf59e0b) {
                    displayText = `+${amount}`;
                } else {
                    displayText = `-${amount}`;
                }
            } else {
                displayText = `-${amount}`;
            }
        }

        const color = forceColor !== undefined ? forceColor : defaultColor;
        const fontSize = typeof amount === 'string' && amount.length > 5 ? 13 : 15;
        
        let text = this.textPool.pop();
        if (!text) {
            text = new PIXI.Text({
                text: displayText,
                style: { fill: color, fontSize, stroke: { color: 0x000000, width: 3 }, fontWeight: 'bold' }
            });
            text.anchor.set(0.5);
            this.worldContainer.addChild(text);
        } else {
            text.text = displayText;
            text.style.fill = color;
            text.style.fontSize = fontSize;
            text.visible = true;
            text.alpha = 1.0;
        }

        const wx = x + (cosmeticRandom() - 0.5) * 15;
        const wy = y - 10 + (cosmeticRandom() - 0.5) * 10;
        text.x = wx;
        text.y = wy;

        this.damageTexts.push({ text, life: 1.1, maxLife: 1.1, wx, wy });
    }

    public spawnSpeechBubble(x: number, y: number, message: string, strokeColor: number = 0xfbbf24, entityId: number = -1) {
        const container = new PIXI.Container();
        const text = new PIXI.Text({
            text: message,
            style: {
                fill: 0xffffff,
                fontSize: 11,
                fontWeight: 'bold',
                wordWrap: true,
                wordWrapWidth: 160,
                align: 'center'
            }
        });
        text.anchor.set(0.5);

        const padX = 14;
        const padY = 8;
        const bubbleW = text.width + padX;
        const bubbleH = text.height + padY;
        const bubbleOffsetY = -24;

        const bg = new PIXI.Graphics();
        // Bubble body
        bg.roundRect(-bubbleW / 2, bubbleOffsetY - bubbleH, bubbleW, bubbleH, 6)
          .fill({ color: 0x0f172a, alpha: 0.92 })
          .stroke({ width: 1.5, color: strokeColor });

        // Bubble pointer tail
        bg.poly([
            { x: -5, y: bubbleOffsetY },
            { x: 0, y: bubbleOffsetY + 6 },
            { x: 5, y: bubbleOffsetY }
        ]).fill({ color: 0x0f172a }).stroke({ width: 1.5, color: strokeColor });

        text.position.set(0, bubbleOffsetY - bubbleH / 2);

        container.addChild(bg);
        container.addChild(text);
        container.position.set(x, y);

        this.worldContainer.addChild(container);
        this.speechBubbles.push({
            container,
            life: 2.8,
            maxLife: 2.8,
            entityId,
            baseX: x,
            baseY: y
        });
    }

    /** Routes legacy 2D particles into the 3D GPU particle system while 3D is on. */
    private particleSink3D = (x: number, y: number, color: number, size: number, life: number, vx: number, vy: number): boolean => {
        const r3d = this.renderer3d;
        if (!r3d || !this.render3dWanted || !r3d.enabled) return false;
        r3d.effects.emitFrom2D(x, y, color, size, life, vx, vy);
        return true;
    };

    private loadRenderer3D(): Promise<boolean> {
        if (this.renderer3d) {
            this.renderer3d.setEnabled(this.render3dWanted);
            this.pixiApp.renderer.background.alpha = this.render3dWanted ? 0 : 1;
            this.apply2DLayerVisibility();
            return Promise.resolve(this.render3dWanted);
        }
        if (this.renderer3dLoading) return this.renderer3dLoading;
        const host = this.canvas.parentElement;
        if (!host) return Promise.resolve(false);

        this.renderer3dLoading = import('../render3d/Renderer3D')
            .then(({ Renderer3D }) => {
                // User may have toggled 3D off while the chunk was downloading.
                if (!this.render3dWanted) return false;
                const r3d = new Renderer3D(host, this.canvas);
                // Keep the Pixi canvas (UI, health bars, FOW) stacked above the 3D world.
                this.canvas.style.position = 'relative';
                this.canvas.style.zIndex = '1';
                r3d.setEnabled(true);
                // Melee swings have no sim-side sound (ranged shots and deaths do); the voice
                // limiter in AudioManager keeps big brawls from stacking into noise.
                r3d.attackListener = (i, x, y) => {
                    if ((Combat.attackRange[i] || 0) < 40) this.game.audio?.playSpatial('hit', x, y, 0, 0);
                };
                this.renderer3d = r3d;
                this.pixiApp.renderer.background.alpha = 0;
                this.render3dStaticDirty = true;
                this.render3dStaticCooldown = 0;
                this.apply2DLayerVisibility();
                return true;
            })
            .catch((err) => {
                console.warn('[Render3D] WebGL renderer unavailable, staying in 2D', err);
                this.renderer3d = null;
                this.render3dWanted = false;
                this.pixiApp.renderer.background.alpha = 1;
                this.apply2DLayerVisibility();
                return false;
            })
            .finally(() => {
                this.renderer3dLoading = null;
            });

        return this.renderer3dLoading;
    }

    public get is3DEnabled(): boolean {
        return this.renderer3d !== null && this.render3dWanted;
    }

    public get is3DWanted(): boolean {
        return this.render3dWanted;
    }

    /** Switch between the 3D world renderer and the classic 2D sprites. Disposes WebGL when turned off. */
    public set3DEnabled(on: boolean): Promise<boolean> {
        this.render3dWanted = on;
        try { localStorage.setItem(RENDER3D_STORAGE_KEY, on ? '1' : '0'); } catch { /* ignore */ }
        if (!on) {
            // The yaw/tilt rig only exists in 3D; going back to 2D restores the classic view.
            this.game.cameraRig.yaw = 0;
            this.game.cameraRig.tilt = 1;
            if (this.renderer3d) {
                this.renderer3d.dispose();
                this.renderer3d = null;
            }
            this.pixiApp.renderer.background.alpha = 1;
            this.render3dStaticDirty = true;
            this.render3dStaticCooldown = 0;
            this.apply2DLayerVisibility();
            return Promise.resolve(false);
        }
        return this.loadRenderer3D();
    }

    /** Hide the flat 2D ground/props while the 3D scene draws them. */
    private apply2DLayerVisibility() {
        const show2D = !this.is3DEnabled;
        const fx = this.game.effectManager;
        if (fx) fx.sink3D = show2D ? null : this.particleSink3D;
        this.mapContainer.visible = show2D;
        this.shadowGraphics.visible = show2D;
        const terrain = this.game.mapManager?.terrainSpriteRef;
        if (terrain) terrain.visible = show2D;
    }

    private render3DFrame(dt: number, alpha: number) {
        const r3d = this.renderer3d;
        if (!r3d || !this.render3dWanted) return;
        this.render3dStaticCooldown = Math.max(0, this.render3dStaticCooldown - dt);
        // Map edits (tree felling, construction) can arrive every frame in big games;
        // coalesce them so the terrain/props rebuild runs at most every 0.75 s.
        if (this.render3dStaticDirty && this.render3dStaticCooldown <= 0) {
            this.render3dStaticDirty = false;
            this.render3dStaticCooldown = 0.75;
            const mm = this.game.mapManager;
            r3d.buildStatic({
                cols: this.game.cols,
                rows: this.game.rows,
                grid: mm.grid,
                brushMap: mm.brushMap,
                forestCost: this.game.pathfindingManager.enemyFlowField?.costField,
                waterFrozen: mm.isWaterFrozen,
                resourceNodes: mm.resourceNodes,
                treeNodes: mm.treeNodes,
                stoneNodes: mm.stoneNodes,
            });
        }
        this.apply2DLayerVisibility();
        const rig = this.game.activeCameraRig;
        const center = viewCenter(this.game.camera, window.innerWidth, window.innerHeight);
        r3d.render(dt, alpha, this.entityGraphics, {
            matrix: this.worldMatrix,
            scale: this.game.camera.scale,
            yaw: rig.yaw,
            tilt: rig.tilt,
            centerX: center.x,
            centerY: center.y,
        }, this.game.lightingState);
    }

    /**
     * Sets the Pixi world container to the shared ground->screen matrix (camera + rig + shake).
     * The 3D camera reuses the same matrix, so 2D overlays stay glued to the 3D ground.
     */
    public applyWorldTransform(shakeX = 0, shakeY = 0) {
        worldToScreenMatrix(this.game.camera, this.game.activeCameraRig, window.innerWidth, window.innerHeight, shakeX, shakeY, this.worldMatrix);
        const m = this.worldMatrix;
        this.pixiWorldMatrix.set(m.a, m.b, m.c, m.d, m.tx, m.ty);
        this.worldContainer.setFromMatrix(this.pixiWorldMatrix);
    }

    public update(dt: number, alpha: number) {
        const isMatchActive = this.game.isPlaying && !this.game.isGameOver;
        if (this.minimapContainer) this.minimapContainer.visible = isMatchActive;
        if (this.uiText) this.uiText.visible = isMatchActive;
        if (this.renderer3d) this.renderer3d.canvas.style.visibility = this.game.isPlaying && this.render3dWanted ? 'visible' : 'hidden';
        if (!this.game.isPlaying) {
            return;
        }

        this.minimapUpdateTimer += dt;
        let updateMinimap = false;
        if (this.minimapUpdateTimer >= 0.2) {
            this.minimapUpdateTimer = 0;
            updateMinimap = true;

            this.cameraRect.clear();
            const mapW = this.game.cols * 20;
            const mapH = this.game.rows * 20;
            const rig = this.game.activeCameraRig;
            if (isIdentityRig(rig)) {
                const x1 = Math.max(0, -this.game.camera.x / this.game.camera.scale);
                const y1 = Math.max(0, -this.game.camera.y / this.game.camera.scale);
                const x2 = Math.min(mapW, (-this.game.camera.x + window.innerWidth) / this.game.camera.scale);
                const y2 = Math.min(mapH, (-this.game.camera.y + window.innerHeight) / this.game.camera.scale);
                if (x2 > x1 && y2 > y1) {
                    this.cameraRect.rect(x1, y1, x2 - x1, y2 - y1).stroke({ width: 20, color: 0xffffff });
                }
            } else {
                // Rotated/tilted view: the visible ground is a quad, not a rectangle.
                const pts = viewCorners(this.game.camera, rig, window.innerWidth, window.innerHeight)
                    .flatMap(p => [Math.max(0, Math.min(mapW, p.x)), Math.max(0, Math.min(mapH, p.y))]);
                this.cameraRect.poly(pts, true).stroke({ width: 20, color: 0xffffff });
            }
        }

        // Advance and draw dual-ring pulsing minimap order & alert pings smoothly at 60fps
        if (this.minimapPings.length > 0 && this.cameraRect) {
            for (let i = this.minimapPings.length - 1; i >= 0; i--) {
                const p = this.minimapPings[i];
                p.age += dt;
                if (p.age >= p.maxAge) {
                    this.minimapPings.splice(i, 1);
                    continue;
                }
                const progress = p.age / p.maxAge;
                const radius = 34 + progress * 150;
                const alpha = Math.max(0, 1 - progress);
                this.cameraRect.circle(p.x, p.y, radius).stroke({ width: 24, color: p.color, alpha });
                if (progress < 0.72) {
                    const innerRadius = 16 + progress * 70;
                    const innerAlpha = Math.max(0, 1 - progress / 0.72);
                    this.cameraRect.circle(p.x, p.y, innerRadius).stroke({ width: 16, color: 0xffffff, alpha: innerAlpha * 0.85 });
                }
                this.cameraRect.circle(p.x, p.y, 18).fill({ color: p.color, alpha: Math.min(0.95, alpha * 1.15) });
            }
        }

        this.game.groundOrderPings.update(dt);
        this.fowUpdateTimer += dt;
        let updateFow = false;
        if (this.fowUpdateTimer >= 0.08) {
            this.fowUpdateTimer = 0;
            updateFow = true;
        }

        const gameCtx: GameContext = {
            dt: 0,
            playerFaction: this.game.playerFaction,
            aiFaction: this.game.aiFaction,
            fowEnabled: this.game.fowEnabled,
            fowVisionFaction: this.game.fowVisionFaction,
            darkness: this.game.darkness,
            playerSquadFlowFields: this.game.pathfindingManager.playerSquadFlowFields,
            enemyFlowField: this.game.pathfindingManager.enemyFlowField,
            enemyFlankFlowField: this.game.pathfindingManager.enemyFlankFlowField,
            resourceFlowField: this.game.pathfindingManager.resourceFlowField,
            treeFlowField: this.game.pathfindingManager.treeFlowField,
            stoneFlowField: this.game.pathfindingManager.stoneFlowField,
            baseFlowField: this.game.pathfindingManager.baseFlowField,
            enemyBaseFlowField: this.game.pathfindingManager.enemyBaseFlowField,
            grid: this.game.grid,
            playerBase: this.game.mapManager.playerBase,
            enemyBase: this.game.mapManager.enemyBase,
            resourceNodes: this.game.mapManager.resourceNodes,
            treeNodes: this.game.mapManager.treeNodes,
            stoneNodes: this.game.mapManager.stoneNodes,
            addResource: (amount: number, type: number) => { if (type === 0) this.game.resources += amount; else if (type === 1) this.game.wood += amount; else this.game.stone += amount; },
            addResourceAI: (amount: number, type: number) => { if (type === 0) this.game.aiResources += amount; else if (type === 1) this.game.aiWood += amount; else this.game.aiStone += amount; },
            selectionBox: this.game.selectionBox,
            spawnProjectile: this.game.combatManager.spawnProjectile,
            spawnParticle: this.game.combatManager.spawnParticle,
            spawnDamageText: this.spawnDamageText.bind(this),
            toggleObstacle: this.game.pathfindingManager.toggleObstacle,
            onGameOver: this.game.onGameOver,
            destroyEntity: (id: number) => { 
                this.game.ecs.destroyEntity(id); 
                if (this.entityGraphics[id]) this.entityGraphics[id].visible = false; 
            }, 
            spawnSkeleton: (faction: number, x: number, y: number) => { this.game.combatManager.spawnSkeleton(faction, x, y); }, 
            spawnCorpse: (x: number, y: number) => { this.game.combatManager.spawnCorpse(x, y); },
            spawnSylvanUnit: () => {},
            hasBuilding: (typeId: number, faction: number) => this.game.hasBuilding(typeId, faction),
            tech: this.game.tech,
            upgradeMelee: this.game.upgradeMelee, upgradeRanged: this.game.upgradeRanged, aiUpgradeMelee: this.game.aiDirector.aiUpgradeMelee, aiUpgradeRanged: this.game.aiDirector.aiUpgradeRanged, upgradeOrcCleave: this.game.upgradeOrcCleave, upgradeOrcEnsnare: this.game.upgradeOrcEnsnare, upgradeHumanDefend: this.game.upgradeHumanDefend, upgradeHumanLongbows: this.game.upgradeHumanLongbows,
            alpha,
            camera: this.game.camera,
            cameraRig: this.game.activeCameraRig,
            
            fowVisionGraphics: this.fowVisionGraphics,
            exploredGraphics: this.exploredGraphics,
            fowContainer: this.fowContainer,
            fowRenderTexture: this.fowRenderTexture,
            exploredRenderTexture: this.exploredRenderTexture,
            exploredStampContainer: this.exploredStampContainer,
            exploredGrid: this.exploredGrid,
            exploredGridCols: this.exploredGridCols,
            exploredGridRows: this.exploredGridRows,
            fowNeedsUpdate: updateFow,
            worldFowSprite: this.worldFowSprite,
            ghostMemoryGraphics: this.ghostMemoryGraphics,
            allyVisionEnabled: this.allyVisionEnabled,
            
            pixiApp: this.pixiApp,
            worldContainer: this.worldContainer,
            entityLayer: this.entityLayer,
            entityGraphics: this.entityGraphics,
            mapGraphics: this.mapGraphics,
            mapSpriteContainer: this.mapSpriteContainer,
            blightGraphics: this.blightGraphics,
            blightMap: this.game.mapManager.blightMap,
            elevationMap: this.game.mapManager.elevationMap,
            riverFords: this.game.mapManager.riverFords,
            tileGrid: this.game.mapManager.grid,
            blightNeedsRedraw: false,
            selectionGraphics: this.selectionGraphics,
            minimapGraphics: this.minimapGraphics,
            minimapFilter: this.minimapFilter,
            minimapPings: this.game.minimapPings,
            particleGraphics: this.particleGraphics,
            shadowGraphics: this.shadowGraphics,
            nightLightGraphics: this.nightLightGraphics,
            lightingState: this.game.lightingState,
            minimapNeedsUpdate: updateMinimap,
            waypoints: this.game.waypoints,
            groundOrderPings: this.game.groundOrderPings,
            gameTime: this.game.gameTime,
            uiText: this.uiText,
            mapNeedsRedraw: this.mapNeedsRedraw,
            textures: this.loadedTextures,
            audio: this.game.audio,
            cameraShake: (val: number) => { this.cameraShake = val; },
            wallDragStart: this.game.inputManager.wallDragStart,
            wallDragCurrent: this.game.inputManager.wallDragCurrent,
            dragFormationPreview: this.game.inputManager.getDragFormationPreview(),
            commanderManager: this.game.commanderManager,
            moraleManager: this.game.moraleManager,
            tacticalCoverManager: this.game.tacticalCoverManager,
            radarManager: this.game.radarManager,
            castleManager: this.game.castleManager,
            powerManager: this.game.powerManager,
            interactionMode: this.game.interactionMode
        };

        this.uiText.text = `Gold: ${this.game.resources} | Wood: ${this.game.wood} | Stone: ${this.game.stone} | Wave: ${this.game.aiDirector.currentWave} | Next in: ${Math.ceil(this.game.aiDirector.waveTimer)}s`;
        (gameCtx as any).resources = this.game.resources;
        
        let shakeX = 0, shakeY = 0;
        if (this.cameraShake > 0) {
            shakeX = (cosmeticRandom() - 0.5) * this.cameraShake;
            shakeY = (cosmeticRandom() - 0.5) * this.cameraShake;
            this.cameraShake *= 0.9;
            if (this.cameraShake < 0.5) this.cameraShake = 0;
        }
        this.applyWorldTransform(shakeX, shakeY);
        if (this.mapNeedsRedraw) this.render3dStaticDirty = true;
        if (this.game.dayNightGraphics && this.game.lightingState) {
            this.game.dayNightGraphics.tint = this.game.lightingState.ambientOverlayColor;
            this.game.dayNightGraphics.alpha = this.is3DEnabled
                ? this.game.lightingState.ambientOverlayAlpha * 0.30
                : this.game.lightingState.ambientOverlayAlpha;
        }
        renderSystem(gameCtx);
        this.mapNeedsRedraw = gameCtx.mapNeedsRedraw;
        this.render3DFrame(dt, alpha);

        // Ambient Dynamic Weather Overlays & Lightning Flash
        this.updateWeatherVFX(dt);

        // Maelstrom Whirlpool Vortex Rendering
        this.updateMaelstromVFX(dt);

        // Damage floating texts (Zero-GC Recycled Text Pool). They counter the camera rig so
        // they read upright and drift towards the top of the screen whatever the yaw/tilt.
        const up = uprightMatrix(this.game.activeCameraRig, this.textUpright);
        for (let i = this.damageTexts.length - 1; i >= 0; i--) {
            const dtObj = this.damageTexts[i];
            dtObj.life -= dt;
            if (dtObj.life <= 0) {
                dtObj.text.visible = false;
                this.textPool.push(dtObj.text);
                this.damageTexts.splice(i, 1);
            } else {
                dtObj.wx -= up.c * 20 * dt;
                dtObj.wy -= up.d * 20 * dt;
                this.textMatrix.set(up.a, up.b, up.c, up.d, dtObj.wx, dtObj.wy);
                dtObj.text.setFromMatrix(this.textMatrix);
                dtObj.text.alpha = dtObj.life / dtObj.maxLife;
            }
        }

        // Floating Speech Bubbles
        for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
            const bubble = this.speechBubbles[i];
            bubble.life -= dt;
            if (bubble.life <= 0) {
                this.worldContainer.removeChild(bubble.container);
                bubble.container.destroy({ children: true });
                this.speechBubbles.splice(i, 1);
            } else {
                if (bubble.entityId !== -1 && (Masks[bubble.entityId] & ComponentMask.Transform) !== 0) {
                    bubble.container.x = Transform.x[bubble.entityId];
                    bubble.container.y = Transform.y[bubble.entityId] - (1 - bubble.life / bubble.maxLife) * 12;
                } else {
                    bubble.container.y -= 8 * dt;
                }
                if (bubble.life < 0.6) {
                    bubble.container.alpha = bubble.life / 0.6;
                } else {
                    bubble.container.alpha = 1.0;
                }
            }
        }
    }

    private updateWeatherVFX(dt: number) {
        if (!this.game.weatherManager) return;
        const curWeather = this.game.weatherManager.currentWeather;
        const flashAlpha = this.game.weatherManager.lightningFlashAlpha;
        const sw = window.innerWidth;
        const sh = window.innerHeight;

        // 1. Full-screen lightning flash
        this.lightningFlashGraphics.clear();
        if (flashAlpha > 0.01) {
            this.lightningFlashGraphics.rect(0, 0, sw, sh).fill({ color: 0xe0f2fe, alpha: Math.min(0.8, flashAlpha) });
        }

        // 2. Weather particles
        this.weatherParticleGraphics.clear();
        if (curWeather === 'Clear') return; // clear sky

        for (const p of this.weatherParticles) {
            p.wobble += dt * 3.0;

            if (curWeather === 'Rain') {
                p.vx = -120;
                p.vy = 750;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                if (p.y > sh) { p.y = -20; p.x = cosmeticRandom() * (sw + 200); }
                if (p.x < -50) { p.x = sw + 50; }
                this.weatherParticleGraphics
                    .moveTo(p.x, p.y)
                    .lineTo(p.x + p.vx * 0.02, p.y + p.len)
                    .stroke({ color: 0x38bdf8, width: 1.5, alpha: p.alpha });
            } else if (curWeather === 'Thunderstorm') {
                p.vx = -220;
                p.vy = 1000;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                if (p.y > sh) { p.y = -30; p.x = cosmeticRandom() * (sw + 300); }
                if (p.x < -100) { p.x = sw + 100; }
                this.weatherParticleGraphics
                    .moveTo(p.x, p.y)
                    .lineTo(p.x + p.vx * 0.025, p.y + p.len * 1.4)
                    .stroke({ color: (p.wobble % 2 > 1) ? 0x93c5fd : 0x60a5fa, width: 2, alpha: p.alpha * 1.2 });
            } else if (curWeather === 'Blizzard') {
                p.vx = -160 + Math.sin(p.wobble) * 60;
                p.vy = 220;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                if (p.y > sh) { p.y = -15; p.x = cosmeticRandom() * (sw + 200); }
                if (p.x < -50) { p.x = sw + 50; }
                const flakeRadius = (p.len > 15) ? 2.5 : 1.8;
                this.weatherParticleGraphics
                    .circle(p.x, p.y, flakeRadius)
                    .fill({ color: 0xffffff, alpha: p.alpha * 1.1 });
            } else if (curWeather === 'Sandstorm') {
                p.vx = 900;
                p.vy = 80 + Math.sin(p.wobble) * 40;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                if (p.x > sw + 50) { p.x = -50; p.y = cosmeticRandom() * sh; }
                if (p.y > sh) { p.y = 0; }
                this.weatherParticleGraphics
                    .moveTo(p.x, p.y)
                    .lineTo(p.x - p.len * 1.5, p.y - p.vy * 0.015)
                    .stroke({ color: 0xd97706, width: 1.5, alpha: p.alpha * 0.85 });
            }
        }
    }

    private updateMaelstromVFX(dt: number) {
        if (!this.game.navalManager || !this.game.navalManager.maelstroms || this.game.navalManager.maelstroms.length === 0) {
            this.maelstromGraphics.clear();
            return;
        }

        this.maelstromRotation += dt * 2.8;
        this.maelstromGraphics.clear();

        for (const m of this.game.navalManager.maelstroms) {
            const r = m.radius;
            // Dark abyssal vortex core
            this.maelstromGraphics.circle(m.x, m.y, r * 0.28).fill({ color: 0x082f49, alpha: 0.88 });

            // 3 dynamic swirling vortex spiral arms
            for (let arm = 0; arm < 3; arm++) {
                const baseAngle = this.maelstromRotation + (arm * Math.PI * 2) / 3;
                for (let step = 1; step <= 14; step++) {
                    const progress = step / 14;
                    const rad = progress * r;
                    const angle = baseAngle + progress * Math.PI * 2.2;
                    const px = m.x + Math.cos(angle) * rad;
                    const py = m.y + Math.sin(angle) * rad;
                    const armAlpha = 0.35 + (1 - progress) * 0.55;
                    const col = progress < 0.35 ? 0x0284c7 : (progress < 0.7 ? 0x38bdf8 : 0xe0f2fe);
                    const dotR = 2.5 + (1 - progress) * 3.5;
                    this.maelstromGraphics.circle(px, py, dotR).fill({ color: col, alpha: armAlpha });
                }
            }

            // Outer foam perimeter ring
            this.maelstromGraphics.ellipse(m.x, m.y, r, r * 0.92).stroke({ width: 2.5, color: 0x7dd3fc, alpha: 0.55 });
        }
    }
}