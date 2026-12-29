import { cosmeticRandom } from '../core/DeterministicRandom';
import { EditorTileType, TILE_DEFINITIONS, type CustomMapData, type PlacedEntityData, type PaletteItem } from '../config/CustomScenarioTypes';
import { createNoise2D } from 'simplex-noise';
import {
    getSymmetricTileCoordinates as computeSymmetricTiles,
    getSymmetricWorldPoints,
    getSymmetryAxisGuides,
    mirrorFactionForSymmetry,
    mirrorMapFromHalf,
    type SymmetryMode,
} from './MapSymmetry';

export type { SymmetryMode } from './MapSymmetry';
export type EditorTool = 'brush' | 'fill' | 'place' | 'select' | 'erase';

export interface EditorHistoryState {
    index: number;
    total: number;
    undoCount: number;
    redoCount: number;
    canUndo: boolean;
    canRedo: boolean;
    lastAction: string;
    nextRedoAction: string | null;
}

export interface EditorCanvasCallbacks {
    onSelectEntity?: (entity: PlacedEntityData | null) => void;
    onMapChange?: () => void;
    onCursorMove?: (tileX: number, tileY: number, worldX: number, worldY: number) => void;
    onHistoryChange?: (state: EditorHistoryState) => void;
}

/** Returns integer grid tiles along a Bresenham line from (x0, y0) to (x1, y1), inclusive. */
export function getBresenhamLine(x0: number, y0: number, x1: number, y1: number): { col: number; row: number }[] {
    const points: { col: number; row: number }[] = [];
    let cx = Math.trunc(x0);
    let cy = Math.trunc(y0);
    const tx = Math.trunc(x1);
    const ty = Math.trunc(y1);

    const dx = Math.abs(tx - cx);
    const dy = Math.abs(ty - cy);
    const sx = cx < tx ? 1 : -1;
    const sy = cy < ty ? 1 : -1;
    let err = dx - dy;

    while (true) {
        points.push({ col: cx, row: cy });
        if (cx === tx && cy === ty) break;
        const e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            cx += sx;
        }
        if (e2 < dx) {
            err += dx;
            cy += sy;
        }
    }
    return points;
}

export class MapEditorCanvas {
    public canvas: HTMLCanvasElement;
    public ctx: CanvasRenderingContext2D;
    public mapData!: CustomMapData;
    
    // Viewport
    public panX: number = 50;
    public panY: number = 50;
    public zoom: number = 1.0;
    public minZoom: number = 0.2;
    public maxZoom: number = 4.0;
    public showGrid: boolean = true;

    // Tool State
    public currentTool: EditorTool = 'brush';
    public currentTileType: EditorTileType = EditorTileType.Grass;
    public brushSize: number = 1; // 1, 2, 3, 5, 7
    public currentPaletteItem: PaletteItem | null = null;
    public symmetryMode: SymmetryMode = 'none';

    // Selection & Dragging
    public selectedEntity: PlacedEntityData | null = null;
    public selectedEntities: PlacedEntityData[] = [];
    public isDraggingEntity: boolean = false;
    public dragEntityOffset: { x: number; y: number } = { x: 0, y: 0 };
    
    // Selection Marquee
    public isBoxSelecting: boolean = false;
    public boxStart: { x: number; y: number } = { x: 0, y: 0 };
    public boxCurrent: { x: number; y: number } = { x: 0, y: 0 };

    // Mouse & Pan State
    public isPanning: boolean = false;
    public isPainting: boolean = false;
    private lastPaintTile: { col: number; row: number } | null = null;
    public lastMouseX: number = 0;
    public lastMouseY: number = 0;
    public hoverTileX: number = -1;
    public hoverTileY: number = -1;
    public hoverWorldX: number = 0;
    public hoverWorldY: number = 0;

    // Undo / Redo History
    private history: { label: string; snapshot: string }[] = [];
    private historyIndex: number = -1;
    private maxHistory: number = 60;

    public callbacks: EditorCanvasCallbacks = {};
    private isDestroyed: boolean = false;
    private animFrameId: number = 0;

    constructor(canvas: HTMLCanvasElement, mapData: CustomMapData, callbacks: EditorCanvasCallbacks = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false })!;
        this.callbacks = callbacks;
        this.setMapData(mapData);

        this.setupEventListeners();
        this.centerView();
        this.startRenderLoop();
    }

    public setMapData(mapData: CustomMapData) {
        this.mapData = mapData;
        if (!this.mapData.tileGrid || this.mapData.tileGrid.length !== this.mapData.cols) {
            this.initTileGrid();
        }
        if (!this.mapData.placedUnits) this.mapData.placedUnits = [];
        if (!this.mapData.placedBuildings) this.mapData.placedBuildings = [];
        if (!this.mapData.resourceNodes) this.mapData.resourceNodes = [];
        if (!this.mapData.treeNodes) this.mapData.treeNodes = [];
        if (!this.mapData.stoneNodes) this.mapData.stoneNodes = [];
        if (!this.mapData.camps) this.mapData.camps = [];
        if (!this.mapData.shops) this.mapData.shops = [];

        this.selectedEntity = null;
        this.selectedEntities = [];
        this.history = [];
        this.historyIndex = -1;
        this.saveHistoryState('Initial Map');
    }

    private initTileGrid() {
        this.mapData.tileGrid = [];
        for (let x = 0; x < this.mapData.cols; x++) {
            this.mapData.tileGrid[x] = [];
            for (let y = 0; y < this.mapData.rows; y++) {
                this.mapData.tileGrid[x][y] = EditorTileType.Grass;
            }
        }
    }

    public resize(width: number, height: number) {
        this.canvas.width = width;
        this.canvas.height = height;
    }

    public centerView() {
        const mapPixelW = this.mapData.cols * 20 * this.zoom;
        const mapPixelH = this.mapData.rows * 20 * this.zoom;
        this.panX = Math.max(20, (this.canvas.width - mapPixelW) / 2);
        this.panY = Math.max(20, (this.canvas.height - mapPixelH) / 2);
    }

    // --- COORDINATE TRANSFORMATIONS ---
    public screenToWorld(sx: number, sy: number): { x: number; y: number } {
        return {
            x: (sx - this.panX) / this.zoom,
            y: (sy - this.panY) / this.zoom
        };
    }

    public worldToScreen(wx: number, wy: number): { x: number; y: number } {
        return {
            x: wx * this.zoom + this.panX,
            y: wy * this.zoom + this.panY
        };
    }

    public worldToTile(wx: number, wy: number): { col: number; row: number } {
        return {
            col: Math.floor(wx / 20),
            row: Math.floor(wy / 20)
        };
    }

    // --- EVENT LISTENERS ---
    private setupEventListeners() {
        this.canvas.addEventListener('mousedown', this.onMouseDown);
        window.addEventListener('mousemove', this.onMouseMove);
        window.addEventListener('mouseup', this.onMouseUp);
        this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        window.addEventListener('keydown', this.onKeyDown);
    }

    public destroy() {
        this.isDestroyed = true;
        cancelAnimationFrame(this.animFrameId);
        this.canvas.removeEventListener('mousedown', this.onMouseDown);
        window.removeEventListener('mousemove', this.onMouseMove);
        window.removeEventListener('mouseup', this.onMouseUp);
        this.canvas.removeEventListener('wheel', this.onWheel);
        window.removeEventListener('keydown', this.onKeyDown);
    }

    private onMouseDown = (e: MouseEvent) => {
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        this.lastMouseX = mx;
        this.lastMouseY = my;

        // Middle Click or Space/Right click for Pan
        if (e.button === 1 || e.button === 2 || e.altKey) {
            this.isPanning = true;
            return;
        }

        if (e.button === 0) {
            const world = this.screenToWorld(mx, my);
            const tile = this.worldToTile(world.x, world.y);

            if (this.currentTool === 'brush') {
                this.isPainting = true;
                this.lastPaintTile = { col: tile.col, row: tile.row };
                this.paintTileBrush(tile.col, tile.row, this.currentTileType, this.brushSize);
            } else if (this.currentTool === 'fill') {
                this.floodFill(tile.col, tile.row, this.currentTileType);
                this.saveHistoryState('Flood Fill');
            } else if (this.currentTool === 'place') {
                const label = this.currentPaletteItem ? `Place ${this.currentPaletteItem.name}` : 'Place Item';
                this.placeCurrentItem(world.x, world.y);
                this.saveHistoryState(label);
            } else if (this.currentTool === 'select') {
                const clickedEntity = this.findEntityAt(world.x, world.y);
                if (clickedEntity) {
                    this.selectedEntity = clickedEntity;
                    this.selectedEntities = [clickedEntity];
                    this.isDraggingEntity = true;
                    this.dragEntityOffset = {
                        x: world.x - clickedEntity.x,
                        y: world.y - clickedEntity.y
                    };
                    if (this.callbacks.onSelectEntity) this.callbacks.onSelectEntity(clickedEntity);
                } else {
                    this.selectedEntity = null;
                    this.selectedEntities = [];
                    if (this.callbacks.onSelectEntity) this.callbacks.onSelectEntity(null);
                    this.isBoxSelecting = true;
                    this.boxStart = { x: world.x, y: world.y };
                    this.boxCurrent = { x: world.x, y: world.y };
                }
            } else if (this.currentTool === 'erase') {
                this.isPainting = true;
                this.lastPaintTile = { col: tile.col, row: tile.row };
                this.eraseAt(world.x, world.y, tile.col, tile.row);
            }
        }
    };

    private onMouseMove = (e: MouseEvent) => {
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const world = this.screenToWorld(mx, my);
        const tile = this.worldToTile(world.x, world.y);

        this.hoverTileX = tile.col;
        this.hoverTileY = tile.row;
        this.hoverWorldX = world.x;
        this.hoverWorldY = world.y;

        if (this.callbacks.onCursorMove) {
            this.callbacks.onCursorMove(tile.col, tile.row, Math.round(world.x), Math.round(world.y));
        }

        if (this.isPanning) {
            const dx = mx - this.lastMouseX;
            const dy = my - this.lastMouseY;
            this.panX += dx;
            this.panY += dy;
        } else if (this.isPainting) {
            const prev = this.lastPaintTile;
            const line = prev ? getBresenhamLine(prev.col, prev.row, tile.col, tile.row) : [{ col: tile.col, row: tile.row }];
            if (this.currentTool === 'brush') {
                for (const pt of line) {
                    this.paintTileBrush(pt.col, pt.row, this.currentTileType, this.brushSize, false);
                }
                if (this.callbacks.onMapChange) this.callbacks.onMapChange();
            } else if (this.currentTool === 'erase') {
                for (const pt of line) {
                    const isEnd = pt.col === tile.col && pt.row === tile.row;
                    this.eraseAt(isEnd ? world.x : pt.col * 20 + 10, isEnd ? world.y : pt.row * 20 + 10, pt.col, pt.row, false);
                }
                if (this.callbacks.onMapChange) this.callbacks.onMapChange();
            }
            this.lastPaintTile = { col: tile.col, row: tile.row };
        } else if (this.isDraggingEntity && this.selectedEntity) {
            this.selectedEntity.x = Math.max(10, Math.min(this.mapData.cols * 20 - 10, world.x - this.dragEntityOffset.x));
            this.selectedEntity.y = Math.max(10, Math.min(this.mapData.rows * 20 - 10, world.y - this.dragEntityOffset.y));
        } else if (this.isBoxSelecting) {
            this.boxCurrent = { x: world.x, y: world.y };
        }

        this.lastMouseX = mx;
        this.lastMouseY = my;
    };

    private onMouseUp = () => {
        if (this.isPainting) {
            this.saveHistoryState(this.currentTool === 'erase' ? 'Erase' : 'Paint Terrain');
        } else if (this.isDraggingEntity) {
            this.saveHistoryState('Move Entity');
        }
        if (this.isBoxSelecting) {
            this.finishBoxSelect();
        }
        this.isPanning = false;
        this.isPainting = false;
        this.lastPaintTile = null;
        this.isDraggingEntity = false;
        this.isBoxSelecting = false;
    };

    private onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const worldBefore = this.screenToWorld(mx, my);
        const zoomDelta = e.deltaY < 0 ? 1.15 : 0.85;
        const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * zoomDelta));

        this.zoom = newZoom;
        this.panX = mx - worldBefore.x * this.zoom;
        this.panY = my - worldBefore.y * this.zoom;
    };

    private onKeyDown = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (this.selectedEntity) {
                this.deleteEntity(this.selectedEntity);
                this.selectedEntity = null;
                this.selectedEntities = [];
                if (this.callbacks.onSelectEntity) this.callbacks.onSelectEntity(null);
                this.saveHistoryState('Delete Entity');
            }
        } else if (e.key === 'g' || e.key === 'G') {
            this.showGrid = !this.showGrid;
        } else if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            if (e.shiftKey) this.redo();
            else this.undo();
        } else if ((e.key === 'y' || e.key === 'Y') && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            this.redo();
        }
    };

    // --- TOOL ACTIONS ---
    public paintTileBrush(cx: number, cy: number, tileType: EditorTileType, size: number, notify: boolean = true) {
        const half = Math.floor(size / 2);
        const points = this.getSymmetricTileCoordinates(cx, cy);

        for (const [centerX, centerY] of points) {
            for (let dx = -half; dx <= half; dx++) {
                for (let dy = -half; dy <= half; dy++) {
                    const tx = centerX + dx;
                    const ty = centerY + dy;
                    if (tx >= 0 && tx < this.mapData.cols && ty >= 0 && ty < this.mapData.rows) {
                        this.mapData.tileGrid[tx][ty] = tileType;
                    }
                }
            }
        }
        if (notify && this.callbacks.onMapChange) this.callbacks.onMapChange();
    }

    public floodFill(startCol: number, startRow: number, newTile: EditorTileType) {
        if (startCol < 0 || startCol >= this.mapData.cols || startRow < 0 || startRow >= this.mapData.rows) return;
        const seeds = this.getSymmetricTileCoordinates(startCol, startRow);

        for (const [seedCol, seedRow] of seeds) {
            const targetTile = this.mapData.tileGrid[seedCol][seedRow];
            if (targetTile === newTile) continue;

            const queue: [number, number][] = [[seedCol, seedRow]];
            const visited = new Set<string>();

            while (queue.length > 0) {
                const [x, y] = queue.pop()!;
                const key = `${x},${y}`;
                if (visited.has(key)) continue;
                visited.add(key);

                if (x >= 0 && x < this.mapData.cols && y >= 0 && y < this.mapData.rows) {
                    if (this.mapData.tileGrid[x][y] === targetTile) {
                        this.mapData.tileGrid[x][y] = newTile;
                        queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
                    }
                }
            }
        }
        if (this.callbacks.onMapChange) this.callbacks.onMapChange();
    }

    public placeCurrentItem(wx: number, wy: number) {
        if (!this.currentPaletteItem) return;
        const item = this.currentPaletteItem;

        // Snap to grid for buildings/resources/spawns, free for units
        const snap = item.category === 'building' || item.category === 'resource' || item.category === 'spawn';
        const baseX = snap ? Math.round(wx / 20) * 20 : wx;
        const baseY = snap ? Math.round(wy / 20) * 20 : wy;

        const points = getSymmetricWorldPoints(baseX, baseY, this.mapData.cols, this.mapData.rows, this.symmetryMode, 20);
        const snappedPoints = points.map((pt) => ({
            x: snap ? Math.round(pt.x / 20) * 20 : pt.x,
            y: snap ? Math.round(pt.y / 20) * 20 : pt.y,
            isMirrored: pt.isMirrored,
        }));

        if (item.category === 'spawn') {
            const primary = snappedPoints[0];
            if (item.id === 'spawn_player') {
                this.mapData.playerBase = { x: primary.x, y: primary.y };
                if (snappedPoints.length > 1) {
                    const opp = snappedPoints[snappedPoints.length - 1];
                    this.mapData.enemyBase = { x: opp.x, y: opp.y };
                }
            } else {
                this.mapData.enemyBase = { x: primary.x, y: primary.y };
                if (snappedPoints.length > 1) {
                    const opp = snappedPoints[snappedPoints.length - 1];
                    this.mapData.playerBase = { x: opp.x, y: opp.y };
                }
            }
        } else if (item.category === 'resource') {
            for (const pt of snappedPoints) {
                if (item.id === 'res_gold') {
                    this.mapData.resourceNodes.push({ x: pt.x, y: pt.y });
                } else if (item.id === 'res_tree') {
                    this.mapData.treeNodes.push({ x: pt.x, y: pt.y });
                } else if (item.id === 'res_stone') {
                    this.mapData.stoneNodes.push({ x: pt.x, y: pt.y });
                }
            }
        } else if (item.category === 'creep') {
            for (const pt of snappedPoints) {
                const newId = this.mapData.camps.length + 1;
                this.mapData.camps.push({
                    id: newId,
                    tier: item.tier || 1,
                    x: pt.x,
                    y: pt.y,
                    name: item.name
                });
            }
        } else if (item.category === 'shop') {
            const shopType = item.id === 'shop_merchant' ? 'merchant' : 'tavern';
            for (const pt of snappedPoints) {
                this.mapData.shops.push({ type: shopType, x: pt.x, y: pt.y });
            }
        } else if (item.category === 'building') {
            let firstBld: PlacedEntityData | null = null;
            for (const pt of snappedPoints) {
                const newBld: PlacedEntityData = {
                    id: 'bld_' + Date.now() + '_' + cosmeticRandom().toString(36).substring(2, 6),
                    type: item.id,
                    name: item.name,
                    category: 'building',
                    faction: mirrorFactionForSymmetry(item.defaultFactionId, pt.isMirrored),
                    x: pt.x,
                    y: pt.y,
                    unitTypeNumber: item.unitTypeNumber
                };
                this.mapData.placedBuildings.push(newBld);
                if (!firstBld) firstBld = newBld;
            }
            if (firstBld) {
                this.selectedEntity = firstBld;
                if (this.callbacks.onSelectEntity) this.callbacks.onSelectEntity(firstBld);
            }
        } else if (item.category === 'unit' || item.category === 'hero') {
            let firstUnit: PlacedEntityData | null = null;
            for (const pt of snappedPoints) {
                const newUnit: PlacedEntityData = {
                    id: 'unit_' + Date.now() + '_' + cosmeticRandom().toString(36).substring(2, 6),
                    type: item.id,
                    name: item.name,
                    category: item.category,
                    faction: mirrorFactionForSymmetry(item.defaultFactionId, pt.isMirrored),
                    x: pt.x,
                    y: pt.y,
                    unitTypeNumber: item.unitTypeNumber
                };
                this.mapData.placedUnits.push(newUnit);
                if (!firstUnit) firstUnit = newUnit;
            }
            if (firstUnit) {
                this.selectedEntity = firstUnit;
                if (this.callbacks.onSelectEntity) this.callbacks.onSelectEntity(firstUnit);
            }
        }
        if (this.callbacks.onMapChange) this.callbacks.onMapChange();
    }

    public eraseAt(wx: number, wy: number, col: number, row: number, notify: boolean = true) {
        const worldPoints = getSymmetricWorldPoints(wx, wy, this.mapData.cols, this.mapData.rows, this.symmetryMode, 20);
        let removedAnyEntity = false;
        for (const pt of worldPoints) {
            const entity = this.findEntityAt(pt.x, pt.y, 25);
            if (entity) {
                this.deleteEntity(entity);
                removedAnyEntity = true;
            }
        }
        if (!removedAnyEntity) {
            const tilePoints = this.getSymmetricTileCoordinates(col, row);
            for (const [tx, ty] of tilePoints) {
                if (tx >= 0 && tx < this.mapData.cols && ty >= 0 && ty < this.mapData.rows) {
                    this.mapData.tileGrid[tx][ty] = EditorTileType.Grass;
                }
            }
        }
        if (notify && this.callbacks.onMapChange) this.callbacks.onMapChange();
    }

    public findEntityAt(wx: number, wy: number, radius: number = 18): PlacedEntityData | null {
        // Check placed units
        for (const u of this.mapData.placedUnits) {
            if (Math.hypot(u.x - wx, u.y - wy) < radius) return u;
        }
        // Check placed buildings
        for (const b of this.mapData.placedBuildings) {
            if (Math.hypot(b.x - wx, b.y - wy) < radius + 8) return b;
        }
        // Check resource nodes
        for (let i = 0; i < this.mapData.resourceNodes.length; i++) {
            const r = this.mapData.resourceNodes[i];
            if (Math.hypot(r.x - wx, r.y - wy) < radius) {
                return { id: `res_gold_${i}`, type: 'res_gold', name: 'Gold Mine', category: 'resource', faction: 3, x: r.x, y: r.y };
            }
        }
        for (let i = 0; i < this.mapData.treeNodes.length; i++) {
            const t = this.mapData.treeNodes[i];
            if (Math.hypot(t.x - wx, t.y - wy) < radius) {
                return { id: `res_tree_${i}`, type: 'res_tree', name: 'Tree Grove', category: 'resource', faction: 3, x: t.x, y: t.y };
            }
        }
        for (let i = 0; i < this.mapData.stoneNodes.length; i++) {
            const s = this.mapData.stoneNodes[i];
            if (Math.hypot(s.x - wx, s.y - wy) < radius) {
                return { id: `res_stone_${i}`, type: 'res_stone', name: 'Stone Quarry', category: 'resource', faction: 3, x: s.x, y: s.y };
            }
        }
        // Check camps
        for (const c of this.mapData.camps) {
            if (Math.hypot(c.x - wx, c.y - wy) < radius + 10) {
                return { id: `camp_${c.id}`, type: `creep_camp_t${c.tier}`, name: c.name || `Camp ${c.id}`, category: 'creep', faction: 2, x: c.x, y: c.y, tier: c.tier };
            }
        }
        // Check shops
        for (let i = 0; i < this.mapData.shops.length; i++) {
            const sh = this.mapData.shops[i];
            if (Math.hypot(sh.x - wx, sh.y - wy) < radius + 8) {
                return { id: `shop_${i}`, type: sh.type === 'merchant' ? 'shop_merchant' : 'shop_tavern', name: sh.type === 'merchant' ? 'Gearling Merchant' : 'Hero Tavern', category: 'shop', faction: 3, x: sh.x, y: sh.y };
            }
        }
        return null;
    }

    public deleteEntity(entity: PlacedEntityData) {
        if (entity.category === 'unit' || entity.category === 'hero') {
            this.mapData.placedUnits = this.mapData.placedUnits.filter(u => u.id !== entity.id);
        } else if (entity.category === 'building') {
            this.mapData.placedBuildings = this.mapData.placedBuildings.filter(b => b.id !== entity.id);
        } else if (entity.category === 'resource') {
            this.mapData.resourceNodes = this.mapData.resourceNodes.filter(r => Math.hypot(r.x - entity.x, r.y - entity.y) > 10);
            this.mapData.treeNodes = this.mapData.treeNodes.filter(t => Math.hypot(t.x - entity.x, t.y - entity.y) > 10);
            this.mapData.stoneNodes = this.mapData.stoneNodes.filter(s => Math.hypot(s.x - entity.x, s.y - entity.y) > 10);
        } else if (entity.category === 'creep') {
            this.mapData.camps = this.mapData.camps.filter(c => Math.hypot(c.x - entity.x, c.y - entity.y) > 10);
        } else if (entity.category === 'shop') {
            this.mapData.shops = this.mapData.shops.filter(sh => Math.hypot(sh.x - entity.x, sh.y - entity.y) > 10);
        }
    }

    private finishBoxSelect() {
        const minX = Math.min(this.boxStart.x, this.boxCurrent.x);
        const maxX = Math.max(this.boxStart.x, this.boxCurrent.x);
        const minY = Math.min(this.boxStart.y, this.boxCurrent.y);
        const maxY = Math.max(this.boxStart.y, this.boxCurrent.y);

        this.selectedEntities = [];
        for (const u of this.mapData.placedUnits) {
            if (u.x >= minX && u.x <= maxX && u.y >= minY && u.y <= maxY) {
                this.selectedEntities.push(u);
            }
        }
        for (const b of this.mapData.placedBuildings) {
            if (b.x >= minX && b.x <= maxX && b.y >= minY && b.y <= maxY) {
                this.selectedEntities.push(b);
            }
        }
        this.selectedEntity = this.selectedEntities[0] || null;
        if (this.callbacks.onSelectEntity) this.callbacks.onSelectEntity(this.selectedEntity);
    }

    private getSymmetricTileCoordinates(cx: number, cy: number): [number, number][] {
        return computeSymmetricTiles(cx, cy, this.mapData.cols, this.mapData.rows, this.symmetryMode);
    }

    /** Mirrors the primary half/quadrant of the map across the given (or active) symmetry mode, pushing an undo step. */
    public applyAutoMirrorBalance(mode?: SymmetryMode): SymmetryMode {
        const effective: SymmetryMode = (mode && mode !== 'none')
            ? mode
            : (this.symmetryMode !== 'none' ? this.symmetryMode : 'diagonal');
        mirrorMapFromHalf(this.mapData, effective, 20);
        this.saveHistoryState(`Mirror Map (${effective})`);
        if (this.callbacks.onMapChange) this.callbacks.onMapChange();
        return effective;
    }

    // --- PROCEDURAL GENERATION ---
    public generateNoiseTerrain(options: { seed?: number; waterLevel?: number; dirtScale?: number; symmetry?: SymmetryMode } = {}) {
        const noise2D = createNoise2D();
        const waterThresh = options.waterLevel ?? 0.35;
        const scale = 0.035;

        for (let x = 0; x < this.mapData.cols; x++) {
            for (let y = 0; y < this.mapData.rows; y++) {
                const nx = x * scale;
                const ny = y * scale;
                let val = noise2D(nx, ny) * 1.0 + noise2D(nx * 2, ny * 2) * 0.5;
                val = val / 1.5;

                if (val > waterThresh) {
                    this.mapData.tileGrid[x][y] = EditorTileType.Water;
                } else if (val < -0.2) {
                    this.mapData.tileGrid[x][y] = EditorTileType.Dirt;
                } else {
                    this.mapData.tileGrid[x][y] = EditorTileType.Grass;
                }
            }
        }

        // Apply requested symmetry mode across generated terrain
        const sym = options.symmetry ?? 'none';
        if (sym !== 'none') {
            const cols = this.mapData.cols;
            const rows = this.mapData.rows;
            for (let x = 0; x < cols; x++) {
                for (let y = 0; y < rows; y++) {
                    const primary =
                        sym === 'horizontal' ? x < cols / 2
                        : sym === 'vertical' ? y < rows / 2
                        : sym === 'diagonal' ? (x / cols) + (y / rows) <= 1.0
                        : (x < cols / 2 && y < rows / 2);
                    if (!primary) continue;
                    const tile = this.mapData.tileGrid[x][y];
                    for (const [tx, ty] of computeSymmetricTiles(x, y, cols, rows, sym)) {
                        this.mapData.tileGrid[tx][ty] = tile;
                    }
                }
            }
        }
        this.saveHistoryState('Generate Terrain');
        if (this.callbacks.onMapChange) this.callbacks.onMapChange();
    }

    // --- UNDO / REDO ---
    public canUndo(): boolean {
        return this.historyIndex > 0;
    }

    public canRedo(): boolean {
        return this.historyIndex < this.history.length - 1;
    }

    public getHistoryState(): EditorHistoryState {
        return {
            index: this.historyIndex,
            total: this.history.length,
            undoCount: Math.max(0, this.historyIndex),
            redoCount: Math.max(0, this.history.length - 1 - this.historyIndex),
            canUndo: this.canUndo(),
            canRedo: this.canRedo(),
            lastAction: this.history[this.historyIndex]?.label ?? 'Initial Map',
            nextRedoAction: this.history[this.historyIndex + 1]?.label ?? null,
        };
    }

    private notifyHistoryChange(): void {
        if (this.callbacks.onHistoryChange) {
            this.callbacks.onHistoryChange(this.getHistoryState());
        }
    }

    public saveHistoryState(label: string = 'Edit') {
        const snapshot = JSON.stringify({
            tileGrid: this.mapData.tileGrid,
            placedUnits: this.mapData.placedUnits,
            placedBuildings: this.mapData.placedBuildings,
            resourceNodes: this.mapData.resourceNodes,
            treeNodes: this.mapData.treeNodes,
            stoneNodes: this.mapData.stoneNodes,
            camps: this.mapData.camps,
            shops: this.mapData.shops,
            playerBase: this.mapData.playerBase,
            enemyBase: this.mapData.enemyBase
        });

        // Skip duplicate no-op snapshot
        if (this.historyIndex >= 0 && this.history[this.historyIndex]?.snapshot === snapshot) {
            return;
        }

        // Truncate history if branching
        if (this.historyIndex < this.history.length - 1) {
            this.history = this.history.slice(0, this.historyIndex + 1);
        }

        this.history.push({ label, snapshot });
        if (this.history.length > this.maxHistory) {
            this.history.shift();
            this.historyIndex = this.history.length - 1;
        } else {
            this.historyIndex++;
        }
        this.notifyHistoryChange();
    }

    public undo(): boolean {
        if (this.historyIndex > 0) {
            this.historyIndex--;
            this.applyHistorySnapshot(this.history[this.historyIndex].snapshot);
            this.notifyHistoryChange();
            return true;
        }
        return false;
    }

    public redo(): boolean {
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            this.applyHistorySnapshot(this.history[this.historyIndex].snapshot);
            this.notifyHistoryChange();
            return true;
        }
        return false;
    }

    private applyHistorySnapshot(jsonStr: string) {
        const state = JSON.parse(jsonStr);
        this.mapData.tileGrid = state.tileGrid;
        this.mapData.placedUnits = state.placedUnits;
        this.mapData.placedBuildings = state.placedBuildings;
        this.mapData.resourceNodes = state.resourceNodes;
        this.mapData.treeNodes = state.treeNodes;
        this.mapData.stoneNodes = state.stoneNodes;
        this.mapData.camps = state.camps;
        this.mapData.shops = state.shops;
        this.mapData.playerBase = state.playerBase;
        this.mapData.enemyBase = state.enemyBase;
        if (this.callbacks.onMapChange) this.callbacks.onMapChange();
    }

    // --- RENDER LOOP ---
    private startRenderLoop() {
        const loop = () => {
            if (this.isDestroyed) return;
            this.render();
            this.animFrameId = requestAnimationFrame(loop);
        };
        this.animFrameId = requestAnimationFrame(loop);
    }

    public render() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        // Clear Background
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(this.panX, this.panY);
        ctx.scale(this.zoom, this.zoom);

        const cols = this.mapData.cols;
        const rows = this.mapData.rows;
        const mapW = cols * 20;
        const mapH = rows * 20;

        // 1. Map Boundary Shadow
        ctx.fillStyle = '#000000';
        ctx.fillRect(-6, -6, mapW + 12, mapH + 12);

        // 2. Render Terrain Tiles
        for (let x = 0; x < cols; x++) {
            for (let y = 0; y < rows; y++) {
                const tileType = this.mapData.tileGrid[x]?.[y] ?? 0;
                const def = TILE_DEFINITIONS[tileType] || TILE_DEFINITIONS[0];
                ctx.fillStyle = def.hexColor;
                ctx.fillRect(x * 20, y * 20, 20, 20);
            }
        }

        // 3. Grid Lines
        if (this.showGrid && this.zoom >= 0.5) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.lineWidth = 1 / this.zoom;
            ctx.beginPath();
            for (let x = 0; x <= cols; x++) {
                ctx.moveTo(x * 20, 0);
                ctx.lineTo(x * 20, mapH);
            }
            for (let y = 0; y <= rows; y++) {
                ctx.moveTo(0, y * 20);
                ctx.lineTo(mapW, y * 20);
            }
            ctx.stroke();
        }

        // 4. Resource Nodes
        // Gold Mines
        for (const g of this.mapData.resourceNodes) {
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(g.x, g.y, 16, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#b45309';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#000';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('💰', g.x, g.y);
        }

        // Trees
        for (const t of this.mapData.treeNodes) {
            ctx.fillStyle = '#15803d';
            ctx.beginPath();
            ctx.arc(t.x, t.y, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#14532d';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🌲', t.x, t.y);
        }

        // Stones
        for (const s of this.mapData.stoneNodes) {
            ctx.fillStyle = '#94a3b8';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🪨', s.x, s.y);
        }

        // 5. Creep Camps
        for (const c of this.mapData.camps) {
            const tierColor = c.tier === 1 ? '#22c55e' : c.tier === 2 ? '#f59e0b' : '#ef4444';
            ctx.strokeStyle = tierColor;
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(c.x, c.y, 35, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = tierColor;
            ctx.beginPath();
            ctx.arc(c.x, c.y, 18, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(c.tier === 3 ? '👑' : '💀', c.x, c.y);

            // Tier Tag
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 10px sans-serif';
            ctx.fillText(`T${c.tier}`, c.x, c.y + 28);
        }

        // 6. Shops (Merchant & Tavern)
        for (const sh of this.mapData.shops) {
            const isTavern = sh.type === 'tavern';
            ctx.fillStyle = isTavern ? '#f59e0b' : '#10b981';
            ctx.beginPath();
            ctx.arc(sh.x, sh.y, 18, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = '14px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(isTavern ? '🍺' : '🛒', sh.x, sh.y);
        }

        // 7. Base Spawn Points
        // Player Base (Blue)
        const p = this.mapData.playerBase;
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#1d4ed8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('P1', p.x, p.y);

        // Enemy Base (Red)
        const e = this.mapData.enemyBase;
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(e.x, e.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('AI', e.x, e.y);

        // 8. Placed Buildings
        for (const b of this.mapData.placedBuildings) {
            const facColor = b.faction === 0 ? '#3b82f6' : '#ef4444';
            ctx.fillStyle = '#334155';
            ctx.fillRect(b.x - 16, b.y - 16, 32, 32);
            ctx.strokeStyle = facColor;
            ctx.lineWidth = 2;
            ctx.strokeRect(b.x - 16, b.y - 16, 32, 32);

            ctx.fillStyle = '#f8fafc';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(b.name.substring(0, 5), b.x, b.y);
        }

        // 9. Placed Units
        for (const u of this.mapData.placedUnits) {
            const facColor = u.faction === 0 ? '#3b82f6' : u.faction === 1 ? '#ef4444' : '#10b981';
            ctx.fillStyle = facColor;
            ctx.beginPath();
            ctx.arc(u.x, u.y, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            if (u.category === 'hero') {
                ctx.fillStyle = '#fbbf24';
                ctx.font = '10px sans-serif';
                ctx.fillText('👑', u.x, u.y - 12);
            }
        }

        // 10. Selected Entity Halo
        if (this.selectedEntity) {
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(this.selectedEntity.x, this.selectedEntity.y, 22, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // 11. Box Select Marquee
        if (this.isBoxSelecting) {
            const minX = Math.min(this.boxStart.x, this.boxCurrent.x);
            const minY = Math.min(this.boxStart.y, this.boxCurrent.y);
            const boxW = Math.abs(this.boxCurrent.x - this.boxStart.x);
            const boxH = Math.abs(this.boxCurrent.y - this.boxStart.y);

            ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
            ctx.fillRect(minX, minY, boxW, boxH);
            ctx.strokeStyle = '#60a5fa';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(minX, minY, boxW, boxH);
        }

        // 11.5 Symmetry Axis Guides
        if (this.symmetryMode !== 'none') {
            const guides = getSymmetryAxisGuides(cols, rows, this.symmetryMode, 20);
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
            ctx.lineWidth = Math.max(1.25, 2 / this.zoom);
            ctx.setLineDash([8 / this.zoom, 6 / this.zoom]);
            for (const g of guides) {
                ctx.beginPath();
                ctx.moveTo(g.x1, g.y1);
                ctx.lineTo(g.x2, g.y2);
                ctx.stroke();
            }
            ctx.restore();
        }

        // 12. Tool Hover Previews (with mirrored ghost highlights)
        if (this.hoverTileX >= 0 && this.hoverTileX < cols && this.hoverTileY >= 0 && this.hoverTileY < rows) {
            if (this.currentTool === 'brush' || this.currentTool === 'erase') {
                const sz = this.currentTool === 'erase' ? 1 : this.brushSize;
                const half = Math.floor(sz / 2);
                const points = this.getSymmetricTileCoordinates(this.hoverTileX, this.hoverTileY);
                points.forEach(([px, py], idx) => {
                    const isPrimary = idx === 0;
                    const strokeColor = this.currentTool === 'erase'
                        ? (isPrimary ? '#ef4444' : 'rgba(248, 113, 113, 0.72)')
                        : (isPrimary ? '#fbbf24' : '#38bdf8');
                    const fillColor = this.currentTool === 'erase'
                        ? 'rgba(239, 68, 68, 0.16)'
                        : (isPrimary ? 'rgba(251, 191, 36, 0.14)' : 'rgba(56, 189, 248, 0.14)');
                    ctx.fillStyle = fillColor;
                    ctx.fillRect((px - half) * 20, (py - half) * 20, sz * 20, sz * 20);
                    ctx.strokeStyle = strokeColor;
                    ctx.lineWidth = isPrimary ? 2 : 1.5;
                    ctx.strokeRect((px - half) * 20, (py - half) * 20, sz * 20, sz * 20);
                });
            } else if (this.currentTool === 'place' && this.currentPaletteItem) {
                const symPts = getSymmetricWorldPoints(this.hoverWorldX, this.hoverWorldY, cols, rows, this.symmetryMode, 20);
                for (const pt of symPts) {
                    const radius = this.currentPaletteItem.radius || 15;
                    ctx.fillStyle = pt.isMirrored ? 'rgba(56, 189, 248, 0.30)' : 'rgba(251, 191, 36, 0.40)';
                    ctx.beginPath();
                    ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = pt.isMirrored ? '#38bdf8' : '#fbbf24';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
            }
        }

        ctx.restore();
    }
}
