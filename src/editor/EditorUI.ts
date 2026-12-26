import { EditorTileType, TILE_DEFINITIONS, PALETTE_CATALOG, type CustomMapData, type PaletteItem } from '../config/CustomScenarioTypes';
import { MapEditorCanvas, type EditorTool, type SymmetryMode } from './MapEditorCanvas';
import { CustomMapStorage } from './CustomMapStorage';
import { validateMapPathability } from './MapPathability';
import { escapeHtml } from '../network/sanitize';

export interface EditorUICallbacks {
    onTestPlay: (mapData: CustomMapData) => void;
    onExit: () => void;
    onSave: (mapData: CustomMapData) => void;
    onLoadMap: (mapId: string) => void;
}

export class EditorUI {
    private container: HTMLElement;
    private canvasEngine: MapEditorCanvas;
    private mapData: CustomMapData;
    private callbacks: EditorUICallbacks;

    private activeTab: 'terrain' | 'units' | 'buildings' | 'creeps' | 'resources' | 'inspector' = 'terrain';
    private activeFactionFilter: 'All' | 'Humans' | 'Orcs' | 'Undead' | 'NightElves' | 'Neutral' = 'All';

    // UI Elements
    private topBarElem!: HTMLElement;
    private leftToolbarElem!: HTMLElement;
    private rightPanelElem!: HTMLElement;
    private statusElem!: HTMLElement;
    private settingsModalElem!: HTMLElement;
    private libraryModalElem!: HTMLElement;
    private generatorModalElem!: HTMLElement;
    private boundResize: (() => void) | null = null;
    private initialResizeTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(container: HTMLElement, canvasEngine: MapEditorCanvas, mapData: CustomMapData, callbacks: EditorUICallbacks) {
        this.container = container;
        this.canvasEngine = canvasEngine;
        this.mapData = mapData;
        this.callbacks = callbacks;

        this.initUI();
    }

    public updateMapData(newMapData: CustomMapData) {
        this.mapData = newMapData;
        this.canvasEngine.setMapData(newMapData);
        this.updateTopBarInfo();
        this.renderPalette();
    }

    private initUI() {
        this.container.innerHTML = '';
        this.container.className = 'map-editor-overlay';

        // 1. Top Bar
        this.topBarElem = document.createElement('div');
        this.topBarElem.className = 'editor-top-bar retro-border';
        this.container.appendChild(this.topBarElem);
        this.renderTopBar();

        // 2. Main Workspace Layout
        const workspace = document.createElement('div');
        workspace.className = 'editor-workspace';
        this.container.appendChild(workspace);

        // Left Toolbar
        this.leftToolbarElem = document.createElement('div');
        this.leftToolbarElem.className = 'editor-left-toolbar retro-border';
        workspace.appendChild(this.leftToolbarElem);
        this.renderLeftToolbar();

        // Canvas Viewport Area
        const viewportContainer = document.createElement('div');
        viewportContainer.className = 'editor-canvas-container';
        viewportContainer.appendChild(this.canvasEngine.canvas);
        workspace.appendChild(viewportContainer);

        // Right Palette & Inspector Panel
        this.rightPanelElem = document.createElement('div');
        this.rightPanelElem.className = 'editor-right-panel retro-border';
        workspace.appendChild(this.rightPanelElem);
        this.renderRightPanel();

        // 3. Modals
        this.initModals();

        // Wire canvas engine callbacks
        this.canvasEngine.callbacks.onSelectEntity = (entity) => {
            if (entity) {
                this.activeTab = 'inspector';
                this.renderRightPanel();
            } else if (this.activeTab === 'inspector') {
                this.renderInspector();
            }
        };

        this.canvasEngine.callbacks.onCursorMove = (tileX, tileY, wx, wy) => {
            if (this.statusElem) {
                const cols = this.mapData.cols;
                const rows = this.mapData.rows;
                const inBounds = tileX >= 0 && tileX < cols && tileY >= 0 && tileY < rows;
                const tileDef = inBounds ? TILE_DEFINITIONS[this.mapData.tileGrid[tileX]?.[tileY] ?? 0] : null;
                this.statusElem.textContent = inBounds
                    ? `Tile: (${tileX}, ${tileY}) [${tileDef?.name || 'Void'}] | World: (${wx}, ${wy}) | Zoom: ${Math.round(this.canvasEngine.zoom * 100)}%`
                    : `Outside Map | Zoom: ${Math.round(this.canvasEngine.zoom * 100)}%`;
            }
        };

        // Initial resize
        this.detachWindowListeners();
        this.initialResizeTimer = setTimeout(() => {
            this.initialResizeTimer = null;
            const rect = viewportContainer.getBoundingClientRect();
            this.canvasEngine.resize(rect.width, rect.height);
            this.canvasEngine.centerView();
        }, 50);

        this.boundResize = () => {
            const rect = viewportContainer.getBoundingClientRect();
            this.canvasEngine.resize(rect.width, rect.height);
        };
        window.addEventListener('resize', this.boundResize);
    }

    private detachWindowListeners(): void {
        if (this.initialResizeTimer !== null) {
            clearTimeout(this.initialResizeTimer);
            this.initialResizeTimer = null;
        }
        if (this.boundResize) {
            window.removeEventListener('resize', this.boundResize);
            this.boundResize = null;
        }
    }

    public destroy(): void {
        this.detachWindowListeners();
    }

    private renderTopBar() {
        this.topBarElem.innerHTML = `
            <div class="editor-top-left" style="min-width: 0; flex: 1 1 auto; overflow: hidden;">
                <span class="editor-badge" style="flex-shrink: 0;">🛠️ WORLD EDITOR</span>
                <h3 id="editor-map-name" class="editor-map-title" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px;">${escapeHtml(this.mapData.name)}</h3>
                <span id="editor-map-size" class="editor-map-dims" style="flex-shrink: 0;">${this.mapData.cols}x${this.mapData.rows}</span>
                <span id="editor-status" class="editor-status-text" style="display: inline-block; width: 320px; max-width: 320px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 1;">Ready</span>
            </div>
            <div class="editor-top-right" style="flex-shrink: 0; flex-wrap: nowrap;">
                <button id="btn-editor-play" class="editor-btn primary-glow" title="Test play this map in RTS engine"><i class="icon-play"></i> 🚀 Test Map</button>
                <button id="btn-editor-validate" class="editor-btn" title="Check ground path connectivity between bases">🧭 Validate</button>
                <button id="btn-editor-save" class="editor-btn" title="Save map to local storage">💾 Save</button>
                <button id="btn-editor-library" class="editor-btn" title="Browse saved and preset custom maps">📂 Maps</button>
                <button id="btn-editor-generate" class="editor-btn" title="Generate procedural terrain with simplex noise">🎲 Generate</button>
                <button id="btn-editor-settings" class="editor-btn" title="Configure scenario objectives, factions, and rules">⚙️ Scenario</button>
                <button id="btn-editor-export" class="editor-btn" title="Download .rtsmap.json">📤 Export</button>
                <button id="btn-editor-import" class="editor-btn" title="Import .rtsmap.json">📥 Import</button>
                <button id="btn-editor-undo" class="editor-btn icon-only" title="Undo (Ctrl+Z)" aria-label="Undo">↩️</button>
                <button id="btn-editor-redo" class="editor-btn icon-only" title="Redo (Ctrl+Y)" aria-label="Redo">↪️</button>
                <button id="btn-editor-exit" class="editor-btn danger" title="Exit to Main Menu">❌ Exit</button>
            </div>
        `;

        this.statusElem = this.topBarElem.querySelector('#editor-status') as HTMLElement;

        // Button events
        this.topBarElem.querySelector('#btn-editor-play')?.addEventListener('click', () => {
            const check = validateMapPathability(this.mapData);
            if (!check.reachable) {
                this.showToast(`Warning: ${check.warnings[0] ?? 'Bases are not connected by ground.'}`);
            }
            this.callbacks.onTestPlay(this.mapData);
        });
        this.topBarElem.querySelector('#btn-editor-validate')?.addEventListener('click', () => {
            const check = validateMapPathability(this.mapData);
            if (check.valid) {
                this.showToast(`Map valid! Ground path: ${check.shortestPathTiles} tiles.`);
            } else {
                this.showToast(`Validation warning: ${check.warnings[0]}`);
            }
        });
        this.topBarElem.querySelector('#btn-editor-save')?.addEventListener('click', () => {
            CustomMapStorage.saveMap(this.mapData);
            this.callbacks.onSave(this.mapData);
            const check = validateMapPathability(this.mapData);
            if (check.valid) {
                this.showToast(`Map saved! Ground route verified (${check.shortestPathTiles} tiles).`);
            } else {
                this.showToast(`Map saved with warning: ${check.warnings[0]}`);
            }
        });
        this.topBarElem.querySelector('#btn-editor-library')?.addEventListener('click', () => {
            this.openLibraryModal();
        });
        this.topBarElem.querySelector('#btn-editor-generate')?.addEventListener('click', () => {
            this.generatorModalElem.classList.remove('hidden');
        });
        this.topBarElem.querySelector('#btn-editor-settings')?.addEventListener('click', () => {
            this.openSettingsModal();
        });
        this.topBarElem.querySelector('#btn-editor-export')?.addEventListener('click', () => {
            CustomMapStorage.downloadMapFile(this.mapData);
        });
        this.topBarElem.querySelector('#btn-editor-import')?.addEventListener('click', () => {
            this.triggerImportDialog();
        });
        this.topBarElem.querySelector('#btn-editor-undo')?.addEventListener('click', () => {
            this.canvasEngine.undo();
        });
        this.topBarElem.querySelector('#btn-editor-redo')?.addEventListener('click', () => {
            this.canvasEngine.redo();
        });
        this.topBarElem.querySelector('#btn-editor-exit')?.addEventListener('click', () => {
            this.callbacks.onExit();
        });
    }

    private updateTopBarInfo() {
        const titleElem = this.topBarElem.querySelector('#editor-map-name');
        const sizeElem = this.topBarElem.querySelector('#editor-map-size');
        if (titleElem) titleElem.textContent = this.mapData.name;
        if (sizeElem) sizeElem.textContent = `${this.mapData.cols}x${this.mapData.rows}`;
    }

    private renderLeftToolbar() {
        this.leftToolbarElem.innerHTML = `
            <div class="tool-section">
                <label class="tool-section-label">Tools</label>
                <button class="tool-btn ${this.canvasEngine.currentTool === 'brush' ? 'active' : ''}" data-tool="brush" title="Terrain Brush">🖌️<span class="tool-text">Brush</span></button>
                <button class="tool-btn ${this.canvasEngine.currentTool === 'fill' ? 'active' : ''}" data-tool="fill" title="Bucket Fill (Flood Fill)">🪣<span class="tool-text">Fill</span></button>
                <button class="tool-btn ${this.canvasEngine.currentTool === 'place' ? 'active' : ''}" data-tool="place" title="Place Object / Unit">🎯<span class="tool-text">Place</span></button>
                <button class="tool-btn ${this.canvasEngine.currentTool === 'select' ? 'active' : ''}" data-tool="select" title="Select & Move (V)">✋<span class="tool-text">Select</span></button>
                <button class="tool-btn ${this.canvasEngine.currentTool === 'erase' ? 'active' : ''}" data-tool="erase" title="Eraser Tool (E)">🧹<span class="tool-text">Erase</span></button>
            </div>

            <div class="tool-section">
                <label class="tool-section-label">Brush Size</label>
                <div class="brush-size-group">
                    <button class="size-btn ${this.canvasEngine.brushSize === 1 ? 'active' : ''}" data-size="1">1</button>
                    <button class="size-btn ${this.canvasEngine.brushSize === 2 ? 'active' : ''}" data-size="2">2</button>
                    <button class="size-btn ${this.canvasEngine.brushSize === 3 ? 'active' : ''}" data-size="3">3</button>
                    <button class="size-btn ${this.canvasEngine.brushSize === 5 ? 'active' : ''}" data-size="5">5</button>
                    <button class="size-btn ${this.canvasEngine.brushSize === 7 ? 'active' : ''}" data-size="7">7</button>
                </div>
            </div>

            <div class="tool-section">
                <label class="tool-section-label">Symmetry</label>
                <select id="editor-symmetry-select" class="editor-select" title="Mirror drawing across axis">
                    <option value="none" ${this.canvasEngine.symmetryMode === 'none' ? 'selected' : ''}>None</option>
                    <option value="diagonal" ${this.canvasEngine.symmetryMode === 'diagonal' ? 'selected' : ''}>Diagonal</option>
                    <option value="horizontal" ${this.canvasEngine.symmetryMode === 'horizontal' ? 'selected' : ''}>Horizontal</option>
                    <option value="quad" ${this.canvasEngine.symmetryMode === 'quad' ? 'selected' : ''}>4-Way Quad</option>
                </select>
            </div>

            <div class="tool-section">
                <label class="tool-section-label">View</label>
                <button id="btn-toggle-grid" class="tool-btn ${this.canvasEngine.showGrid ? 'active' : ''}" title="Toggle Grid (G)">🌐<span class="tool-text">Grid</span></button>
                <button id="btn-center-view" class="tool-btn" title="Center Camera on Map">🎯<span class="tool-text">Center</span></button>
            </div>
        `;

        // Tool buttons
        this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const tool = (e.currentTarget as HTMLElement).dataset.tool as EditorTool;
                this.canvasEngine.currentTool = tool;
                this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });

        // Brush sizes
        this.leftToolbarElem.querySelectorAll('.size-btn[data-size]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const size = parseInt((e.currentTarget as HTMLElement).dataset.size || '1', 10);
                this.canvasEngine.brushSize = size;
                this.leftToolbarElem.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });

        // Symmetry
        const symSelect = this.leftToolbarElem.querySelector('#editor-symmetry-select') as HTMLSelectElement;
        symSelect?.addEventListener('change', () => {
            this.canvasEngine.symmetryMode = symSelect.value as SymmetryMode;
        });

        // View controls
        this.leftToolbarElem.querySelector('#btn-toggle-grid')?.addEventListener('click', (e) => {
            this.canvasEngine.showGrid = !this.canvasEngine.showGrid;
            (e.currentTarget as HTMLElement).classList.toggle('active', this.canvasEngine.showGrid);
        });
        this.leftToolbarElem.querySelector('#btn-center-view')?.addEventListener('click', () => {
            this.canvasEngine.centerView();
        });
    }

    private renderRightPanel() {
        this.rightPanelElem.innerHTML = `
            <div class="palette-tabs">
                <button class="palette-tab ${this.activeTab === 'terrain' ? 'active' : ''}" data-tab="terrain">🌿 Tiles</button>
                <button class="palette-tab ${this.activeTab === 'units' ? 'active' : ''}" data-tab="units">⚔️ Units</button>
                <button class="palette-tab ${this.activeTab === 'buildings' ? 'active' : ''}" data-tab="buildings">🏰 Bldgs</button>
                <button class="palette-tab ${this.activeTab === 'creeps' ? 'active' : ''}" data-tab="creeps">💀 Creeps</button>
                <button class="palette-tab ${this.activeTab === 'resources' ? 'active' : ''}" data-tab="resources">💎 Mines</button>
                <button class="palette-tab ${this.activeTab === 'inspector' ? 'active' : ''}" data-tab="inspector">🔍 Select</button>
            </div>
            <div id="palette-content" class="palette-scroll-content"></div>
        `;

        this.rightPanelElem.querySelectorAll('.palette-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const target = (e.currentTarget as HTMLElement).dataset.tab as any;
                this.activeTab = target;
                this.rightPanelElem.querySelectorAll('.palette-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.renderPalette();
            });
        });

        this.renderPalette();
    }

    private renderPalette() {
        const content = this.rightPanelElem.querySelector('#palette-content') as HTMLElement | null;
        if (!content) return;
        content.innerHTML = '';

        if (this.activeTab === 'terrain') {
            this.renderTerrainPalette(content);
        } else if (this.activeTab === 'units') {
            this.renderUnitsPalette(content);
        } else if (this.activeTab === 'buildings') {
            this.renderBuildingsPalette(content);
        } else if (this.activeTab === 'creeps') {
            this.renderCreepsPalette(content);
        } else if (this.activeTab === 'resources') {
            this.renderResourcesPalette(content);
        } else if (this.activeTab === 'inspector') {
            this.renderInspector();
        }
    }

    private renderTerrainPalette(container: HTMLElement) {
        const grid = document.createElement('div');
        grid.className = 'terrain-grid';

        for (const key of Object.keys(TILE_DEFINITIONS)) {
            const tile = TILE_DEFINITIONS[Number(key)];
            const isSelected = this.canvasEngine.currentTileType === tile.id;

            const card = document.createElement('div');
            card.className = `terrain-card ${isSelected ? 'selected' : ''}`;
            card.innerHTML = `
                <div class="terrain-color-preview" style="background-color: ${tile.hexColor};"></div>
                <div class="terrain-info">
                    <div class="terrain-name">${tile.name}</div>
                    <div class="terrain-desc">${tile.isPassable ? `Passable (Cost ${tile.cost})` : '🚫 Impassable'}</div>
                </div>
            `;
            card.addEventListener('click', () => {
                this.canvasEngine.currentTileType = tile.id as EditorTileType;
                this.canvasEngine.currentTool = 'brush';
                this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
                this.leftToolbarElem.querySelector('.tool-btn[data-tool="brush"]')?.classList.add('active');
                container.querySelectorAll('.terrain-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
            });
            grid.appendChild(card);
        }
        container.appendChild(grid);
    }

    private renderUnitsPalette(container: HTMLElement) {
        // Faction Filter Row
        const filterRow = document.createElement('div');
        filterRow.className = 'faction-filter-row';
        const factions: ('All' | 'Humans' | 'Orcs' | 'Undead' | 'NightElves' | 'Neutral')[] = ['All', 'Humans', 'Orcs', 'Undead', 'NightElves', 'Neutral'];
        for (const f of factions) {
            const btn = document.createElement('button');
            btn.className = `filter-pill ${this.activeFactionFilter === f ? 'active' : ''}`;
            btn.textContent = f;
            btn.addEventListener('click', () => {
                this.activeFactionFilter = f;
                this.renderPalette();
            });
            filterRow.appendChild(btn);
        }
        container.appendChild(filterRow);

        const items = PALETTE_CATALOG.filter(p => (p.category === 'unit' || p.category === 'hero') && (this.activeFactionFilter === 'All' || p.faction === this.activeFactionFilter || p.faction === 'All'));
        this.renderPaletteCards(container, items);
    }

    private renderBuildingsPalette(container: HTMLElement) {
        const items = PALETTE_CATALOG.filter(p => p.category === 'building');
        this.renderPaletteCards(container, items);
    }

    private renderCreepsPalette(container: HTMLElement) {
        const items = PALETTE_CATALOG.filter(p => p.category === 'creep' || p.category === 'shop');
        this.renderPaletteCards(container, items);
    }

    private renderResourcesPalette(container: HTMLElement) {
        const items = PALETTE_CATALOG.filter(p => p.category === 'resource' || p.category === 'spawn');
        this.renderPaletteCards(container, items);
    }

    private renderPaletteCards(container: HTMLElement, items: PaletteItem[]) {
        const grid = document.createElement('div');
        grid.className = 'palette-cards-grid';

        for (const item of items) {
            const isSelected = this.canvasEngine.currentPaletteItem?.id === item.id;
            const card = document.createElement('div');
            card.className = `palette-item-card ${isSelected ? 'selected' : ''}`;
            card.innerHTML = `
                <div class="palette-item-header">
                    <span class="palette-item-icon" style="color: #${item.color.toString(16).padStart(6, '0')};">●</span>
                    <strong class="palette-item-name">${item.name}</strong>
                </div>
                <div class="palette-item-desc">${item.description}</div>
                <div class="palette-item-footer">
                    <span class="palette-item-faction badge-${item.faction.toLowerCase()}">${item.faction}</span>
                    <span class="palette-item-cat">${item.category}</span>
                </div>
            `;
            card.addEventListener('click', () => {
                this.canvasEngine.currentPaletteItem = item;
                this.canvasEngine.currentTool = 'place';
                this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
                this.leftToolbarElem.querySelector('.tool-btn[data-tool="place"]')?.classList.add('active');
                container.querySelectorAll('.palette-item-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
            });
            grid.appendChild(card);
        }
        container.appendChild(grid);
    }

    private renderInspector() {
        const content = this.rightPanelElem.querySelector('#palette-content');
        if (!content) return;
        content.innerHTML = '';

        const entity = this.canvasEngine.selectedEntity;
        if (!entity) {
            content.innerHTML = `
                <div class="empty-inspector">
                    <p>No entity selected.</p>
                    <p style="font-size: 0.8rem; color: #9ca3af;">Click on any placed unit, building, resource node, or creep camp to inspect or reposition.</p>
                </div>
            `;
            return;
        }

        const panel = document.createElement('div');
        panel.className = 'inspector-form';
        panel.innerHTML = `
            <div class="inspector-header">
                <h4>${escapeHtml(entity.name)}</h4>
                <span class="inspector-id">ID: ${escapeHtml(entity.id)}</span>
            </div>

            <div class="form-group">
                <label>Category</label>
                <input type="text" class="editor-input" value="${entity.category}" disabled />
            </div>

            <div class="form-group">
                <label>Faction Alignment</label>
                <select id="insp-faction" class="editor-select">
                    <option value="0" ${entity.faction === 0 ? 'selected' : ''}>Player 1 (Blue)</option>
                    <option value="1" ${entity.faction === 1 ? 'selected' : ''}>Enemy AI (Red)</option>
                    <option value="2" ${entity.faction === 2 ? 'selected' : ''}>Neutral Creep Hostile</option>
                    <option value="3" ${entity.faction === 3 ? 'selected' : ''}>Neutral Passive Shop</option>
                </select>
            </div>

            <div class="form-row">
                <div class="form-group half">
                    <label>Position X (px)</label>
                    <input type="number" id="insp-x" class="editor-input" value="${Math.round(entity.x)}" />
                </div>
                <div class="form-group half">
                    <label>Position Y (px)</label>
                    <input type="number" id="insp-y" class="editor-input" value="${Math.round(entity.y)}" />
                </div>
            </div>

            <div style="margin-top: 15px; display: flex; gap: 8px;">
                <button id="btn-insp-delete" class="editor-btn danger" style="flex-grow: 1;">🗑️ Delete Entity</button>
            </div>
        `;

        panel.querySelector('#insp-faction')?.addEventListener('change', (e) => {
            entity.faction = parseInt((e.target as HTMLSelectElement).value, 10);
            if (this.canvasEngine.callbacks.onMapChange) this.canvasEngine.callbacks.onMapChange();
        });
        panel.querySelector('#insp-x')?.addEventListener('change', (e) => {
            entity.x = parseInt((e.target as HTMLInputElement).value, 10);
            if (this.canvasEngine.callbacks.onMapChange) this.canvasEngine.callbacks.onMapChange();
        });
        panel.querySelector('#insp-y')?.addEventListener('change', (e) => {
            entity.y = parseInt((e.target as HTMLInputElement).value, 10);
            if (this.canvasEngine.callbacks.onMapChange) this.canvasEngine.callbacks.onMapChange();
        });
        panel.querySelector('#btn-insp-delete')?.addEventListener('click', () => {
            this.canvasEngine.deleteEntity(entity);
            this.canvasEngine.selectedEntity = null;
            this.renderInspector();
        });

        content.appendChild(panel);
    }

    // --- MODALS ---
    private initModals() {
        // Settings Modal
        this.settingsModalElem = document.createElement('div');
        this.settingsModalElem.className = 'editor-modal-overlay hidden';
        this.container.appendChild(this.settingsModalElem);

        // Library Modal
        this.libraryModalElem = document.createElement('div');
        this.libraryModalElem.className = 'editor-modal-overlay hidden';
        this.container.appendChild(this.libraryModalElem);

        // Generator Modal
        this.generatorModalElem = document.createElement('div');
        this.generatorModalElem.className = 'editor-modal-overlay hidden';
        this.generatorModalElem.innerHTML = `
            <div class="editor-modal-box">
                <div class="editor-modal-header">
                    <h3>🎲 Procedural Terrain Generator</h3>
                    <button class="modal-close-btn">&times;</button>
                </div>
                <div class="editor-modal-body">
                    <div class="form-group">
                        <label>Water Coverage (0% - 70%)</label>
                        <input type="range" id="gen-water" min="10" max="70" value="35" class="editor-slider" />
                        <span id="gen-water-val">35%</span>
                    </div>
                    <div class="form-group">
                        <label>Symmetry Pattern</label>
                        <select id="gen-symmetry" class="editor-select">
                            <option value="diagonal">Diagonal Symmetry (Competitive)</option>
                            <option value="none">Asymmetric Natural</option>
                        </select>
                    </div>
                </div>
                <div class="editor-modal-footer">
                    <button class="editor-btn modal-cancel">Cancel</button>
                    <button id="btn-confirm-generate" class="editor-btn primary-glow">Generate Terrain</button>
                </div>
            </div>
        `;
        this.container.appendChild(this.generatorModalElem);

        const waterSlider = this.generatorModalElem.querySelector('#gen-water') as HTMLInputElement;
        const waterVal = this.generatorModalElem.querySelector('#gen-water-val') as HTMLElement;
        waterSlider?.addEventListener('input', () => {
            if (waterVal) waterVal.textContent = `${waterSlider.value}%`;
        });

        this.generatorModalElem.querySelector('.modal-close-btn')?.addEventListener('click', () => {
            this.generatorModalElem.classList.add('hidden');
        });
        this.generatorModalElem.querySelector('.modal-cancel')?.addEventListener('click', () => {
            this.generatorModalElem.classList.add('hidden');
        });
        this.generatorModalElem.querySelector('#btn-confirm-generate')?.addEventListener('click', () => {
            const waterLevel = 1.0 - (parseInt(waterSlider.value, 10) / 100);
            const sym = (this.generatorModalElem.querySelector('#gen-symmetry') as HTMLSelectElement).value as SymmetryMode;
            this.canvasEngine.generateNoiseTerrain({ waterLevel, symmetry: sym });
            this.generatorModalElem.classList.add('hidden');
            this.showToast('Procedural terrain generated!');
        });
    }

    private openSettingsModal() {
        this.settingsModalElem.innerHTML = `
            <div class="editor-modal-box wide">
                <div class="editor-modal-header">
                    <h3>⚙️ Scenario Settings & Objectives Builder</h3>
                    <button class="modal-close-btn">&times;</button>
                </div>
                <div class="editor-modal-body modal-scroll">
                    <!-- General Intel -->
                    <h4 class="settings-subheading">Scenario Lore & Intel</h4>
                    <div class="form-row">
                        <div class="form-group half">
                            <label>Scenario Name</label>
                            <input type="text" id="set-name" class="editor-input" value="${escapeHtml(this.mapData.name)}" />
                        </div>
                        <div class="form-group half">
                            <label>Subtitle / Chapter</label>
                            <input type="text" id="set-subtitle" class="editor-input" value="${escapeHtml(this.mapData.subtitle || '')}" />
                        </div>
                    </div>

                    <div class="form-group">
                        <label>Story Briefing (Lore dialogue displayed on launch)</label>
                        <textarea id="set-briefing" class="editor-textarea" rows="3">${escapeHtml(this.mapData.storyBriefing || '')}</textarea>
                    </div>

                    <!-- Map Dimensions & Factions -->
                    <h4 class="settings-subheading">Dimensions & Factions</h4>
                    <div class="form-row">
                        <div class="form-group third">
                            <label>Map Size (Cols x Rows)</label>
                            <select id="set-size" class="editor-select">
                                <option value="60" ${this.mapData.cols === 60 ? 'selected' : ''}>60 x 60 (Small)</option>
                                <option value="80" ${this.mapData.cols === 80 ? 'selected' : ''}>80 x 80 (Medium)</option>
                                <option value="100" ${this.mapData.cols === 100 ? 'selected' : ''}>100 x 100 (Large Standard)</option>
                                <option value="120" ${this.mapData.cols === 120 ? 'selected' : ''}>120 x 120 (Huge)</option>
                                <option value="140" ${this.mapData.cols === 140 ? 'selected' : ''}>140 x 140 (Epic)</option>
                            </select>
                        </div>
                        <div class="form-group third">
                            <label>Player Faction</label>
                            <select id="set-p-faction" class="editor-select">
                                <option value="Humans" ${this.mapData.playerFaction === 'Humans' ? 'selected' : ''}>Iron Concord (Humans)</option>
                                <option value="Orcs" ${this.mapData.playerFaction === 'Orcs' ? 'selected' : ''}>Ashen Clans (Orcs)</option>
                                <option value="Undead" ${this.mapData.playerFaction === 'Undead' ? 'selected' : ''}>Pale Dominion (Undead)</option>
                                <option value="NightElves" ${this.mapData.playerFaction === 'NightElves' ? 'selected' : ''}>Verdant Wardens</option>
                            </select>
                        </div>
                        <div class="form-group third">
                            <label>AI Opponent Faction</label>
                            <select id="set-ai-faction" class="editor-select">
                                <option value="Humans" ${this.mapData.aiFaction === 'Humans' ? 'selected' : ''}>Iron Concord (Humans)</option>
                                <option value="Orcs" ${this.mapData.aiFaction === 'Orcs' ? 'selected' : ''}>Ashen Clans (Orcs)</option>
                                <option value="Undead" ${this.mapData.aiFaction === 'Undead' ? 'selected' : ''}>Pale Dominion (Undead)</option>
                                <option value="NightElves" ${this.mapData.aiFaction === 'NightElves' ? 'selected' : ''}>Verdant Wardens</option>
                            </select>
                        </div>
                    </div>

                    <div class="form-row">
                        <div class="form-group half">
                            <label>AI Difficulty</label>
                            <select id="set-difficulty" class="editor-select">
                                <option value="Easy" ${this.mapData.aiDifficulty === 'Easy' ? 'selected' : ''}>Easy (Relaxed waves)</option>
                                <option value="Medium" ${this.mapData.aiDifficulty === 'Medium' ? 'selected' : ''}>Medium (Standard tactics)</option>
                                <option value="Hard" ${this.mapData.aiDifficulty === 'Hard' ? 'selected' : ''}>Hard (Aggressive armies)</option>
                                <option value="Brutal" ${this.mapData.aiDifficulty === 'Brutal' ? 'selected' : ''}>Brutal (Relentless micro &amp; economy)</option>
                                <option value="Endless" ${this.mapData.aiDifficulty === 'Endless' ? 'selected' : ''}>Endless (Survival Swarms)</option>
                            </select>
                        </div>
                        <div class="form-group half">
                            <label>Fog of War</label>
                            <select id="set-fow" class="editor-select">
                                <option value="true" ${this.mapData.fowEnabled ? 'selected' : ''}>Enabled (Exploration Required)</option>
                                <option value="false" ${!this.mapData.fowEnabled ? 'selected' : ''}>Disabled (Full Map Visibility)</option>
                            </select>
                        </div>
                    </div>

                    <!-- Starting Resources -->
                    <h4 class="settings-subheading">Starting Resources</h4>
                    <div class="form-row">
                        <div class="form-group quarter">
                            <label>Starting Gold</label>
                            <input type="number" id="set-gold" class="editor-input" value="${this.mapData.playerStart.gold}" />
                        </div>
                        <div class="form-group quarter">
                            <label>Starting Wood</label>
                            <input type="number" id="set-wood" class="editor-input" value="${this.mapData.playerStart.wood}" />
                        </div>
                        <div class="form-group quarter">
                            <label>Starting Stone</label>
                            <input type="number" id="set-stone" class="editor-input" value="${this.mapData.playerStart.stone}" />
                        </div>
                        <div class="form-group quarter">
                            <label>Starting Food</label>
                            <input type="number" id="set-food" class="editor-input" value="${this.mapData.playerStart.food}" />
                        </div>
                    </div>

                    <!-- Objectives Builder -->
                    <h4 class="settings-subheading" style="display: flex; justify-content: space-between; align-items: center;">
                        <span>🎯 Mission Objectives</span>
                        <button id="btn-add-objective" class="editor-btn" style="padding: 3px 10px; font-size: 0.8rem;">+ Add Objective</button>
                    </h4>
                    <div id="objectives-list-container" class="objectives-builder-list"></div>
                </div>
                <div class="editor-modal-footer">
                    <button class="editor-btn modal-cancel">Cancel</button>
                    <button id="btn-save-settings" class="editor-btn primary-glow">Apply & Save Settings</button>
                </div>
            </div>
        `;

        this.settingsModalElem.classList.remove('hidden');

        // Render objectives list
        this.renderObjectivesBuilder();

        this.settingsModalElem.querySelector('.modal-close-btn')?.addEventListener('click', () => {
            this.settingsModalElem.classList.add('hidden');
        });
        this.settingsModalElem.querySelector('.modal-cancel')?.addEventListener('click', () => {
            this.settingsModalElem.classList.add('hidden');
        });

        this.settingsModalElem.querySelector('#btn-add-objective')?.addEventListener('click', () => {
            if (!this.mapData.objectives) this.mapData.objectives = [];
            this.mapData.objectives.push({
                type: 'DestroyEnemy',
                description: 'Destroy the enemy headquarters'
            });
            this.renderObjectivesBuilder();
        });

        this.settingsModalElem.querySelector('#btn-save-settings')?.addEventListener('click', () => {
            this.mapData.name = (this.settingsModalElem.querySelector('#set-name') as HTMLInputElement).value;
            this.mapData.subtitle = (this.settingsModalElem.querySelector('#set-subtitle') as HTMLInputElement).value;
            this.mapData.storyBriefing = (this.settingsModalElem.querySelector('#set-briefing') as HTMLTextAreaElement).value;

            const newCols = parseInt((this.settingsModalElem.querySelector('#set-size') as HTMLSelectElement).value, 10);
            if (newCols !== this.mapData.cols) {
                this.resizeMapDimensions(newCols, newCols);
            }

            this.mapData.playerFaction = (this.settingsModalElem.querySelector('#set-p-faction') as HTMLSelectElement).value as any;
            this.mapData.aiFaction = (this.settingsModalElem.querySelector('#set-ai-faction') as HTMLSelectElement).value as any;
            this.mapData.aiDifficulty = (this.settingsModalElem.querySelector('#set-difficulty') as HTMLSelectElement).value as any;
            this.mapData.fowEnabled = (this.settingsModalElem.querySelector('#set-fow') as HTMLSelectElement).value === 'true';

            this.mapData.playerStart.gold = parseInt((this.settingsModalElem.querySelector('#set-gold') as HTMLInputElement).value, 10) || 200;
            this.mapData.playerStart.wood = parseInt((this.settingsModalElem.querySelector('#set-wood') as HTMLInputElement).value, 10) || 200;
            this.mapData.playerStart.stone = parseInt((this.settingsModalElem.querySelector('#set-stone') as HTMLInputElement).value, 10) || 50;
            this.mapData.playerStart.food = parseInt((this.settingsModalElem.querySelector('#set-food') as HTMLInputElement).value, 10) || 200;

            CustomMapStorage.saveMap(this.mapData);
            this.updateTopBarInfo();
            this.settingsModalElem.classList.add('hidden');
            this.showToast('Scenario settings applied!');
        });
    }

    private resizeMapDimensions(newCols: number, newRows: number) {
        const oldCols = this.mapData.cols;
        const oldRows = this.mapData.rows;
        const oldGrid = this.mapData.tileGrid;

        const newGrid: number[][] = [];
        for (let x = 0; x < newCols; x++) {
            newGrid[x] = [];
            for (let y = 0; y < newRows; y++) {
                if (x < oldCols && y < oldRows && oldGrid[x] && oldGrid[x][y] !== undefined) {
                    newGrid[x][y] = oldGrid[x][y];
                } else {
                    newGrid[x][y] = EditorTileType.Grass;
                }
            }
        }
        this.mapData.cols = newCols;
        this.mapData.rows = newRows;
        this.mapData.tileGrid = newGrid;
        this.canvasEngine.setMapData(this.mapData);
        this.canvasEngine.centerView();
    }

    private renderObjectivesBuilder() {
        const container = this.settingsModalElem.querySelector('#objectives-list-container');
        if (!container) return;
        container.innerHTML = '';

        const objs = this.mapData.objectives || [];
        if (objs.length === 0) {
            container.innerHTML = '<p style="color:#9ca3af; font-size:0.85rem; font-style:italic;">No objectives configured. Click "+ Add Objective" above.</p>';
            return;
        }

        objs.forEach((obj, idx) => {
            const row = document.createElement('div');
            row.className = 'objective-row-card';
            row.innerHTML = `
                <div class="obj-header">
                    <strong>Objective #${idx + 1}</strong>
                    <button class="obj-del-btn" data-index="${idx}">&times;</button>
                </div>
                <div class="form-row">
                    <div class="form-group half">
                        <label>Condition Type</label>
                        <select class="editor-select obj-type" data-index="${idx}">
                            <option value="DestroyEnemy" ${obj.type === 'DestroyEnemy' ? 'selected' : ''}>Destroy Enemy Headquarters</option>
                            <option value="SlayBoss" ${obj.type === 'SlayBoss' ? 'selected' : ''}>Slay Boss Creep</option>
                            <option value="Survive" ${obj.type === 'Survive' ? 'selected' : ''}>Survive Time Limit</option>
                            <option value="Gather" ${obj.type === 'Gather' ? 'selected' : ''}>Gather Target Resource</option>
                            <option value="ClearCreeps" ${obj.type === 'ClearCreeps' ? 'selected' : ''}>Clear All Creep Camps</option>
                            <option value="Escort" ${obj.type === 'Escort' ? 'selected' : ''}>Escort King Across Valley</option>
                        </select>
                    </div>
                    <div class="form-group half">
                        <label>Target Value (e.g. 800 Gold / 300s)</label>
                        <input type="number" class="editor-input obj-amount" data-index="${idx}" value="${obj.targetAmount || obj.targetTime || 0}" />
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group half">
                        <label>Description Text</label>
                        <input type="text" class="editor-input obj-desc" data-index="${idx}" value="${escapeHtml(obj.description || '')}" />
                    </div>
                    <div class="form-group half" style="display:flex; align-items:center; gap:8px; margin-top:20px;">
                        <input type="checkbox" class="obj-optional" data-index="${idx}" ${obj.isOptional ? 'checked' : ''} id="opt-${idx}" />
                        <label for="opt-${idx}" style="margin:0; cursor:pointer;">Optional (Bonus ⭐)</label>
                    </div>
                </div>
            `;

            row.querySelector('.obj-del-btn')?.addEventListener('click', () => {
                this.mapData.objectives.splice(idx, 1);
                this.renderObjectivesBuilder();
            });

            row.querySelector('.obj-type')?.addEventListener('change', (e) => {
                obj.type = (e.target as HTMLSelectElement).value as any;
            });
            row.querySelector('.obj-amount')?.addEventListener('change', (e) => {
                const val = parseInt((e.target as HTMLInputElement).value, 10) || 0;
                if (obj.type === 'Survive') obj.targetTime = val;
                else obj.targetAmount = val;
            });
            row.querySelector('.obj-desc')?.addEventListener('change', (e) => {
                obj.description = (e.target as HTMLInputElement).value;
            });
            row.querySelector('.obj-optional')?.addEventListener('change', (e) => {
                obj.isOptional = (e.target as HTMLInputElement).checked;
            });

            container.appendChild(row);
        });
    }

    private openLibraryModal() {
        const maps = CustomMapStorage.getAllMaps();
        this.libraryModalElem.innerHTML = `
            <div class="editor-modal-box wide">
                <div class="editor-modal-header">
                    <h3>📂 Custom Maps & Presets Library</h3>
                    <button class="modal-close-btn">&times;</button>
                </div>
                <div class="editor-modal-body modal-scroll">
                    <div class="custom-maps-catalog-grid">
                        ${maps.map(m => `
                            <div class="custom-map-card" data-id="${escapeHtml(m.id)}">
                                <div class="cm-header">
                                    <h4 class="cm-title">${escapeHtml(m.name)}</h4>
                                    <span class="cm-badge">${escapeHtml(m.cols)}x${escapeHtml(m.rows)}</span>
                                </div>
                                <div class="cm-desc">${escapeHtml(m.description || 'Custom user scenario')}</div>
                                <div class="cm-meta">
                                    <span>Faction: <strong>${escapeHtml(m.playerFaction)}</strong></span>
                                    <span>AI: <strong>${escapeHtml(m.aiFaction)} (${escapeHtml(m.aiDifficulty)})</strong></span>
                                </div>
                                <div class="cm-actions">
                                    <button class="editor-btn primary-glow btn-cm-play" data-id="${escapeHtml(m.id)}">🚀 Play</button>
                                    <button class="editor-btn btn-cm-edit" data-id="${escapeHtml(m.id)}">✏️ Edit</button>
                                    <button class="editor-btn btn-cm-dup" data-id="${escapeHtml(m.id)}">📋 Copy</button>
                                    <button class="editor-btn btn-cm-export" data-id="${escapeHtml(m.id)}">📤 Export</button>
                                    <button class="editor-btn danger btn-cm-del" data-id="${escapeHtml(m.id)}">🗑️</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                <div class="editor-modal-footer">
                    <button class="editor-btn modal-cancel">Close</button>
                </div>
            </div>
        `;

        this.libraryModalElem.classList.remove('hidden');

        this.libraryModalElem.querySelector('.modal-close-btn')?.addEventListener('click', () => {
            this.libraryModalElem.classList.add('hidden');
        });
        this.libraryModalElem.querySelector('.modal-cancel')?.addEventListener('click', () => {
            this.libraryModalElem.classList.add('hidden');
        });

        // Wire catalog action buttons
        this.libraryModalElem.querySelectorAll('.btn-cm-play').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                const targetMap = CustomMapStorage.getMap(id);
                if (targetMap) {
                    this.libraryModalElem.classList.add('hidden');
                    this.callbacks.onTestPlay(targetMap);
                }
            });
        });
        this.libraryModalElem.querySelectorAll('.btn-cm-edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                const targetMap = CustomMapStorage.getMap(id);
                if (targetMap) {
                    this.updateMapData(targetMap);
                    this.libraryModalElem.classList.add('hidden');
                    this.showToast(`Loaded map "${targetMap.name}"`);
                }
            });
        });
        this.libraryModalElem.querySelectorAll('.btn-cm-dup').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                CustomMapStorage.duplicateMap(id);
                this.openLibraryModal();
                this.showToast('Map duplicated!');
            });
        });
        this.libraryModalElem.querySelectorAll('.btn-cm-export').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                const targetMap = CustomMapStorage.getMap(id);
                if (targetMap) CustomMapStorage.downloadMapFile(targetMap);
            });
        });
        this.libraryModalElem.querySelectorAll('.btn-cm-del').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = (e.currentTarget as HTMLElement).dataset.id!;
                if (confirm('Are you sure you want to delete this custom map?')) {
                    CustomMapStorage.deleteMap(id);
                    this.openLibraryModal();
                    this.showToast('Map deleted.');
                }
            });
        });
    }

    private triggerImportDialog() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.rtsmap';
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const str = evt.target?.result as string;
                    const imported = CustomMapStorage.importMapFromJSON(str);
                    this.updateMapData(imported);
                    this.showToast(`Successfully imported map "${imported.name}"!`);
                } catch (err: any) {
                    alert(`Failed to import map: ${err.message}`);
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    private showToast(msg: string) {
        const toast = document.createElement('div');
        toast.className = 'editor-toast';
        toast.textContent = msg;
        this.container.appendChild(toast);
        setTimeout(() => {
            toast.classList.add('show');
            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 400);
            }, 2500);
        }, 10);
    }
}
