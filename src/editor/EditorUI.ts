import { EditorTileType, TILE_DEFINITIONS, PALETTE_CATALOG, type CustomMapData, type PaletteItem } from '../config/CustomScenarioTypes';
import { MapEditorCanvas, type EditorHistoryState, type EditorTool, type SymmetryMode } from './MapEditorCanvas';
import { CustomMapStorage } from './CustomMapStorage';
import { validateMapPathability } from './MapPathability';
import { validateMapFairness, type MapFairnessReport } from './MapFairnessValidator';
import { h } from '../ui/dom';

export interface EditorUICallbacks {
    onTestPlay: (mapData: CustomMapData) => void;
    onExit: () => void;
    onSave: (mapData: CustomMapData) => void;
    onLoadMap: (mapId: string) => void;
}

function makeSelect(
    id: string | undefined,
    className: string,
    options: readonly { value: string; label: string }[],
    selectedValue: string,
    title?: string,
    onChange?: (value: string) => void,
): HTMLSelectElement {
    const select = h('select', { id, className, title });
    for (const opt of options) {
        const optEl = document.createElement('option');
        optEl.value = opt.value;
        optEl.textContent = opt.label;
        optEl.selected = opt.value === selectedValue;
        select.appendChild(optEl);
    }
    if (onChange) {
        select.addEventListener('change', () => onChange(select.value));
    }
    return select;
}

export class EditorUI {
    private container: HTMLElement;
    private canvasEngine: MapEditorCanvas;
    private mapData: CustomMapData;
    private callbacks: EditorUICallbacks;

    private activeTab: 'terrain' | 'units' | 'buildings' | 'creeps' | 'resources' | 'inspector' | 'fairness' = 'terrain';
    private activeFactionFilter: 'All' | 'Humans' | 'Orcs' | 'Undead' | 'NightElves' | 'Neutral' = 'All';

    // UI Elements
    private topBarElem!: HTMLElement;
    private leftToolbarElem!: HTMLElement;
    private rightPanelElem!: HTMLElement;
    private statusElem!: HTMLElement;
    private undoBtnElem: HTMLButtonElement | null = null;
    private redoBtnElem: HTMLButtonElement | null = null;
    private fairnessBtnElem: HTMLButtonElement | null = null;
    private settingsModalElem!: HTMLElement;
    private libraryModalElem!: HTMLElement;
    private generatorModalElem!: HTMLElement;
    private boundResize: (() => void) | null = null;
    private initialResizeTimer: ReturnType<typeof setTimeout> | null = null;
    private pendingDeleteMapId: string | null = null;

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
        this.updateHistoryButtons(this.canvasEngine.getHistoryState());
        this.refreshFairnessStatus();
        this.renderPalette();
    }

    private initUI() {
        this.container.replaceChildren();
        this.container.className = 'map-editor-overlay';

        // 1. Top Bar
        this.topBarElem = h('div', { className: 'editor-top-bar retro-border' });
        this.container.appendChild(this.topBarElem);
        this.renderTopBar();

        // 2. Main Workspace Layout
        const workspace = h('div', { className: 'editor-workspace' });
        this.container.appendChild(workspace);

        this.leftToolbarElem = h('div', { className: 'editor-left-toolbar retro-border' });
        workspace.appendChild(this.leftToolbarElem);
        this.renderLeftToolbar();

        const viewportContainer = h('div', { className: 'editor-canvas-container' }, this.canvasEngine.canvas);
        workspace.appendChild(viewportContainer);

        this.rightPanelElem = h('div', { className: 'editor-right-panel retro-border' });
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

        this.canvasEngine.callbacks.onHistoryChange = (state) => {
            this.updateHistoryButtons(state);
        };

        this.canvasEngine.callbacks.onMapChange = () => {
            this.refreshFairnessStatus();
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

        this.updateHistoryButtons(this.canvasEngine.getHistoryState());
        this.refreshFairnessStatus();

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
        this.statusElem = h('span', {
            id: 'editor-status',
            className: 'editor-status-text',
            style: 'display: inline-block; width: 320px; max-width: 320px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 1;',
        }, 'Ready');

        this.topBarElem.replaceChildren(
            h('div', { className: 'editor-top-left', style: 'min-width: 0; flex: 1 1 auto; overflow: hidden;' },
                h('span', { className: 'editor-badge', style: 'flex-shrink: 0;' }, '🛠️ WORLD EDITOR'),
                h('h3', {
                    id: 'editor-map-name',
                    className: 'editor-map-title',
                    style: 'white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px;',
                }, this.mapData.name),
                h('span', { id: 'editor-map-size', className: 'editor-map-dims', style: 'flex-shrink: 0;' }, `${this.mapData.cols}x${this.mapData.rows}`),
                this.statusElem,
            ),
            h('div', { className: 'editor-top-right', style: 'flex-shrink: 0; flex-wrap: nowrap;' },
                h('button', {
                    id: 'btn-editor-play',
                    className: 'editor-btn primary-glow',
                    title: 'Test play this map in RTS engine',
                    onClick: () => {
                        const check = validateMapPathability(this.mapData);
                        if (!check.reachable) {
                            this.showToast(`Warning: ${check.warnings[0] ?? 'Bases are not connected by ground.'}`);
                        }
                        this.callbacks.onTestPlay(this.mapData);
                    },
                }, h('i', { className: 'icon-play' }), ' 🚀 Test Map'),
                this.fairnessBtnElem = h('button', {
                    id: 'btn-editor-validate',
                    className: 'editor-btn',
                    style: 'font-variant-numeric: tabular-nums;',
                    title: 'Open live Map Fairness & Pathability Validator',
                    onClick: () => {
                        this.activeTab = 'fairness';
                        this.renderRightPanel();
                        const report = validateMapFairness(this.mapData, this.canvasEngine.symmetryMode);
                        this.showToast(`Fairness ${report.score}/100 (Grade ${report.grade}) — ${report.readyForPlay ? 'Ready to play' : 'Fixes needed'}`);
                    },
                }, '⚖️ Fair --') as HTMLButtonElement,
                h('button', {
                    id: 'btn-editor-save',
                    className: 'editor-btn',
                    title: 'Save map to local storage',
                    onClick: () => {
                        CustomMapStorage.saveMap(this.mapData);
                        this.callbacks.onSave(this.mapData);
                        const check = validateMapPathability(this.mapData);
                        if (check.valid) {
                            this.showToast(`Map saved! Ground route verified (${check.shortestPathTiles} tiles).`);
                        } else {
                            this.showToast(`Map saved with warning: ${check.warnings[0]}`);
                        }
                    },
                }, '💾 Save'),
                h('button', {
                    id: 'btn-editor-library',
                    className: 'editor-btn',
                    title: 'Browse saved and preset custom maps',
                    onClick: () => this.openLibraryModal(),
                }, '📂 Maps'),
                h('button', {
                    id: 'btn-editor-generate',
                    className: 'editor-btn',
                    title: 'Generate procedural terrain with simplex noise',
                    onClick: () => this.generatorModalElem.classList.remove('hidden'),
                }, '🎲 Generate'),
                h('button', {
                    id: 'btn-editor-settings',
                    className: 'editor-btn',
                    title: 'Configure scenario objectives, factions, and rules',
                    onClick: () => this.openSettingsModal(),
                }, '⚙️ Scenario'),
                h('button', {
                    id: 'btn-editor-export',
                    className: 'editor-btn',
                    title: 'Download .rtsmap.json',
                    onClick: () => CustomMapStorage.downloadMapFile(this.mapData),
                }, '📤 Export'),
                h('button', {
                    id: 'btn-editor-import',
                    className: 'editor-btn',
                    title: 'Import .rtsmap.json',
                    onClick: () => this.triggerImportDialog(),
                }, '📥 Import'),
                this.undoBtnElem = h('button', {
                    id: 'btn-editor-undo',
                    className: 'editor-btn',
                    style: 'font-variant-numeric: tabular-nums;',
                    title: 'Undo (Ctrl+Z)',
                    attrs: { 'aria-label': 'Undo' },
                    onClick: () => this.canvasEngine.undo(),
                }, '↩️ 0') as HTMLButtonElement,
                this.redoBtnElem = h('button', {
                    id: 'btn-editor-redo',
                    className: 'editor-btn',
                    style: 'font-variant-numeric: tabular-nums;',
                    title: 'Redo (Ctrl+Y)',
                    attrs: { 'aria-label': 'Redo' },
                    onClick: () => this.canvasEngine.redo(),
                }, '↪️ 0') as HTMLButtonElement,
                h('button', {
                    id: 'btn-editor-exit',
                    className: 'editor-btn danger',
                    title: 'Exit to Main Menu',
                    onClick: () => this.callbacks.onExit(),
                }, '❌ Exit'),
            ),
        );
    }

    private updateHistoryButtons(state: EditorHistoryState): void {
        if (this.undoBtnElem) {
            this.undoBtnElem.disabled = !state.canUndo;
            this.undoBtnElem.textContent = `↩️ ${state.undoCount}`;
            this.undoBtnElem.title = state.canUndo
                ? `Undo "${state.lastAction}" (Ctrl+Z)`
                : 'Nothing to undo (Ctrl+Z)';
        }
        if (this.redoBtnElem) {
            this.redoBtnElem.disabled = !state.canRedo;
            this.redoBtnElem.textContent = `↪️ ${state.redoCount}`;
            this.redoBtnElem.title = state.canRedo && state.nextRedoAction
                ? `Redo "${state.nextRedoAction}" (Ctrl+Y)`
                : 'Nothing to redo (Ctrl+Y)';
        }
    }

    private refreshFairnessStatus(): void {
        const report = validateMapFairness(this.mapData, this.canvasEngine.symmetryMode);
        if (this.fairnessBtnElem) {
            const color = !report.readyForPlay ? '#f87171' : report.score >= 85 ? '#34d399' : '#fbbf24';
            this.fairnessBtnElem.textContent = `⚖️ ${report.score} (${report.grade})`;
            this.fairnessBtnElem.style.color = color;
            this.fairnessBtnElem.title = `Map Fairness: ${report.score}/100 (Grade ${report.grade}) — click to inspect`;
        }
        if (this.activeTab === 'fairness') {
            this.renderFairnessPanel(report);
        }
    }

    private updateTopBarInfo() {
        const titleElem = this.topBarElem.querySelector('#editor-map-name');
        const sizeElem = this.topBarElem.querySelector('#editor-map-size');
        if (titleElem) titleElem.textContent = this.mapData.name;
        if (sizeElem) sizeElem.textContent = `${this.mapData.cols}x${this.mapData.rows}`;
    }

    private renderLeftToolbar() {
        const tools: readonly { id: EditorTool; icon: string; label: string; title: string }[] = [
            { id: 'brush', icon: '🖌️', label: 'Brush', title: 'Terrain Brush' },
            { id: 'fill', icon: '🪣', label: 'Fill', title: 'Bucket Fill (Flood Fill)' },
            { id: 'place', icon: '🎯', label: 'Place', title: 'Place Object / Unit' },
            { id: 'select', icon: '✋', label: 'Select', title: 'Select & Move (V)' },
            { id: 'erase', icon: '🧹', label: 'Erase', title: 'Eraser Tool (E)' },
        ];
        const sizes = [1, 2, 3, 5, 7];

        const toolButtons = tools.map((t) =>
            h('button', {
                className: `tool-btn ${this.canvasEngine.currentTool === t.id ? 'active' : ''}`,
                attrs: { 'data-tool': t.id },
                title: t.title,
                onClick: (ev) => {
                    this.canvasEngine.currentTool = t.id;
                    this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
                    (ev.currentTarget as HTMLElement).classList.add('active');
                },
            }, t.icon, h('span', { className: 'tool-text' }, t.label))
        );

        const sizeButtons = sizes.map((sz) =>
            h('button', {
                className: `size-btn ${this.canvasEngine.brushSize === sz ? 'active' : ''}`,
                attrs: { 'data-size': String(sz) },
                onClick: (ev) => {
                    this.canvasEngine.brushSize = sz;
                    this.leftToolbarElem.querySelectorAll('.size-btn').forEach((b) => b.classList.remove('active'));
                    (ev.currentTarget as HTMLElement).classList.add('active');
                },
            }, String(sz))
        );

        const symmetrySelect = makeSelect(
            'editor-symmetry-select',
            'editor-select',
            [
                { value: 'none', label: 'None' },
                { value: 'horizontal', label: 'Horizontal (L/R)' },
                { value: 'vertical', label: 'Vertical (T/B)' },
                { value: 'diagonal', label: 'Diagonal (180°)' },
                { value: 'quad', label: '4-Way Quad' },
                { value: 'radial4', label: '4-Way Radial' },
            ],
            this.canvasEngine.symmetryMode,
            'Mirror brushes, fills, placements, and erasing across symmetry axes',
            (val) => {
                this.canvasEngine.symmetryMode = val as SymmetryMode;
                this.refreshFairnessStatus();
            },
        );

        this.leftToolbarElem.replaceChildren(
            h('div', { className: 'tool-section' },
                h('label', { className: 'tool-section-label' }, 'Tools'),
                ...toolButtons,
            ),
            h('div', { className: 'tool-section' },
                h('label', { className: 'tool-section-label' }, 'Brush Size'),
                h('div', { className: 'brush-size-group' }, ...sizeButtons),
            ),
            h('div', { className: 'tool-section' },
                h('label', { className: 'tool-section-label' }, 'Symmetry'),
                symmetrySelect,
                h('button', {
                    id: 'btn-mirror-balance',
                    className: 'tool-btn',
                    style: 'margin-top: 4px;',
                    title: 'Mirror primary half/quadrant across active symmetry mode (undoable)',
                    onClick: () => {
                        const used = this.canvasEngine.applyAutoMirrorBalance();
                        this.showToast(`Map mirrored (${used}) — Ctrl+Z to undo.`);
                    },
                }, '⚖️', h('span', { className: 'tool-text' }, 'Mirror')),
            ),
            h('div', { className: 'tool-section' },
                h('label', { className: 'tool-section-label' }, 'View'),
                h('button', {
                    id: 'btn-toggle-grid',
                    className: `tool-btn ${this.canvasEngine.showGrid ? 'active' : ''}`,
                    title: 'Toggle Grid (G)',
                    onClick: (ev) => {
                        this.canvasEngine.showGrid = !this.canvasEngine.showGrid;
                        (ev.currentTarget as HTMLElement).classList.toggle('active', this.canvasEngine.showGrid);
                    },
                }, '🌐', h('span', { className: 'tool-text' }, 'Grid')),
                h('button', {
                    id: 'btn-center-view',
                    className: 'tool-btn',
                    title: 'Center Camera on Map',
                    onClick: () => this.canvasEngine.centerView(),
                }, '🎯', h('span', { className: 'tool-text' }, 'Center')),
            ),
        );
    }

    private renderRightPanel() {
        const tabs: readonly { id: 'terrain' | 'units' | 'buildings' | 'creeps' | 'resources' | 'inspector' | 'fairness'; label: string }[] = [
            { id: 'terrain', label: '🌿 Tiles' },
            { id: 'units', label: '⚔️ Units' },
            { id: 'buildings', label: '🏰 Bldgs' },
            { id: 'creeps', label: '💀 Creeps' },
            { id: 'resources', label: '💎 Mines' },
            { id: 'inspector', label: '🔍 Select' },
            { id: 'fairness', label: '⚖️ Fair' },
        ];

        const tabButtons = tabs.map((tab) =>
            h('button', {
                className: `palette-tab ${this.activeTab === tab.id ? 'active' : ''}`,
                attrs: { 'data-tab': tab.id },
                onClick: (ev) => {
                    this.activeTab = tab.id;
                    this.rightPanelElem.querySelectorAll('.palette-tab').forEach((t) => t.classList.remove('active'));
                    (ev.currentTarget as HTMLElement).classList.add('active');
                    this.renderPalette();
                },
            }, tab.label)
        );

        this.rightPanelElem.replaceChildren(
            h('div', { className: 'palette-tabs' }, ...tabButtons),
            h('div', { id: 'palette-content', className: 'palette-scroll-content' }),
        );

        this.renderPalette();
    }

    private renderPalette() {
        const content = this.rightPanelElem.querySelector('#palette-content') as HTMLElement | null;
        if (!content) return;
        content.replaceChildren();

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
        } else if (this.activeTab === 'fairness') {
            this.renderFairnessPanel();
        }
    }

    private renderTerrainPalette(container: HTMLElement) {
        const grid = h('div', { className: 'terrain-grid' });

        for (const key of Object.keys(TILE_DEFINITIONS)) {
            const tile = TILE_DEFINITIONS[Number(key)];
            const isSelected = this.canvasEngine.currentTileType === tile.id;

            const card = h('div', {
                className: `terrain-card ${isSelected ? 'selected' : ''}`,
                onClick: () => {
                    this.canvasEngine.currentTileType = tile.id as EditorTileType;
                    this.canvasEngine.currentTool = 'brush';
                    this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
                    this.leftToolbarElem.querySelector('.tool-btn[data-tool="brush"]')?.classList.add('active');
                    container.querySelectorAll('.terrain-card').forEach((c) => c.classList.remove('selected'));
                    card.classList.add('selected');
                },
            },
                h('div', { className: 'terrain-color-preview', style: `background-color: ${tile.hexColor};` }),
                h('div', { className: 'terrain-info' },
                    h('div', { className: 'terrain-name' }, tile.name),
                    h('div', { className: 'terrain-desc' }, tile.isPassable ? `Passable (Cost ${tile.cost})` : '🚫 Impassable'),
                ),
            );
            grid.appendChild(card);
        }
        container.appendChild(grid);
    }

    private renderUnitsPalette(container: HTMLElement) {
        const factions: ('All' | 'Humans' | 'Orcs' | 'Undead' | 'NightElves' | 'Neutral')[] = [
            'All', 'Humans', 'Orcs', 'Undead', 'NightElves', 'Neutral',
        ];
        const filterRow = h('div', { className: 'faction-filter-row' },
            ...factions.map((f) =>
                h('button', {
                    className: `filter-pill ${this.activeFactionFilter === f ? 'active' : ''}`,
                    onClick: () => {
                        this.activeFactionFilter = f;
                        this.renderPalette();
                    },
                }, f)
            ),
        );
        container.appendChild(filterRow);

        const items = PALETTE_CATALOG.filter(
            (p) => (p.category === 'unit' || p.category === 'hero') &&
                (this.activeFactionFilter === 'All' || p.faction === this.activeFactionFilter || p.faction === 'All')
        );
        this.renderPaletteCards(container, items);
    }

    private renderBuildingsPalette(container: HTMLElement) {
        const items = PALETTE_CATALOG.filter((p) => p.category === 'building');
        this.renderPaletteCards(container, items);
    }

    private renderCreepsPalette(container: HTMLElement) {
        const items = PALETTE_CATALOG.filter((p) => p.category === 'creep' || p.category === 'shop');
        this.renderPaletteCards(container, items);
    }

    private renderResourcesPalette(container: HTMLElement) {
        const items = PALETTE_CATALOG.filter((p) => p.category === 'resource' || p.category === 'spawn');
        this.renderPaletteCards(container, items);
    }

    private renderPaletteCards(container: HTMLElement, items: PaletteItem[]) {
        const grid = h('div', { className: 'palette-cards-grid' });

        for (const item of items) {
            const isSelected = this.canvasEngine.currentPaletteItem?.id === item.id;
            const hex = item.color.toString(16).padStart(6, '0');
            const card = h('div', {
                className: `palette-item-card ${isSelected ? 'selected' : ''}`,
                onClick: () => {
                    this.canvasEngine.currentPaletteItem = item;
                    this.canvasEngine.currentTool = 'place';
                    this.leftToolbarElem.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
                    this.leftToolbarElem.querySelector('.tool-btn[data-tool="place"]')?.classList.add('active');
                    container.querySelectorAll('.palette-item-card').forEach((c) => c.classList.remove('selected'));
                    card.classList.add('selected');
                },
            },
                h('div', { className: 'palette-item-header' },
                    h('span', { className: 'palette-item-icon', style: `color: #${hex};` }, '●'),
                    h('strong', { className: 'palette-item-name' }, item.name),
                ),
                h('div', { className: 'palette-item-desc' }, item.description),
                h('div', { className: 'palette-item-footer' },
                    h('span', { className: `palette-item-faction badge-${item.faction.toLowerCase()}` }, item.faction),
                    h('span', { className: 'palette-item-cat' }, item.category),
                ),
            );
            grid.appendChild(card);
        }
        container.appendChild(grid);
    }

    private renderInspector() {
        const content = this.rightPanelElem.querySelector('#palette-content');
        if (!content) return;

        const entity = this.canvasEngine.selectedEntity;
        if (!entity) {
            content.replaceChildren(
                h('div', { className: 'empty-inspector' },
                    h('p', null, 'No entity selected.'),
                    h('p', { style: 'font-size: 0.8rem; color: #9ca3af;' }, 'Click on any placed unit, building, resource node, or creep camp to inspect or reposition.'),
                ),
            );
            return;
        }

        const factionSelect = makeSelect(
            'insp-faction',
            'editor-select',
            [
                { value: '0', label: 'Player 1 (Blue)' },
                { value: '1', label: 'Enemy AI (Red)' },
                { value: '2', label: 'Neutral Creep Hostile' },
                { value: '3', label: 'Neutral Passive Shop' },
            ],
            String(entity.faction),
            undefined,
            (val) => {
                entity.faction = parseInt(val, 10);
                if (this.canvasEngine.callbacks.onMapChange) this.canvasEngine.callbacks.onMapChange();
            },
        );

        const posXInput = h('input', {
            type: 'number',
            id: 'insp-x',
            className: 'editor-input',
            value: String(Math.round(entity.x)),
        });
        posXInput.addEventListener('change', () => {
            entity.x = parseInt(posXInput.value, 10);
            if (this.canvasEngine.callbacks.onMapChange) this.canvasEngine.callbacks.onMapChange();
        });

        const posYInput = h('input', {
            type: 'number',
            id: 'insp-y',
            className: 'editor-input',
            value: String(Math.round(entity.y)),
        });
        posYInput.addEventListener('change', () => {
            entity.y = parseInt(posYInput.value, 10);
            if (this.canvasEngine.callbacks.onMapChange) this.canvasEngine.callbacks.onMapChange();
        });

        const panel = h('div', { className: 'inspector-form' },
            h('div', { className: 'inspector-header' },
                h('h4', null, entity.name),
                h('span', { className: 'inspector-id' }, `ID: ${entity.id}`),
            ),
            h('div', { className: 'form-group' },
                h('label', null, 'Category'),
                h('input', { type: 'text', className: 'editor-input', value: entity.category, disabled: true }),
            ),
            h('div', { className: 'form-group' },
                h('label', null, 'Faction Alignment'),
                factionSelect,
            ),
            h('div', { className: 'form-row' },
                h('div', { className: 'form-group half' },
                    h('label', null, 'Position X (px)'),
                    posXInput,
                ),
                h('div', { className: 'form-group half' },
                    h('label', null, 'Position Y (px)'),
                    posYInput,
                ),
            ),
            h('div', { style: 'margin-top: 15px; display: flex; gap: 8px;' },
                h('button', {
                    id: 'btn-insp-delete',
                    className: 'editor-btn danger',
                    style: 'flex-grow: 1;',
                    onClick: () => {
                        this.canvasEngine.deleteEntity(entity);
                        this.canvasEngine.selectedEntity = null;
                        this.renderInspector();
                    },
                }, '🗑️ Delete Entity'),
            ),
        );

        content.replaceChildren(panel);
    }

    private renderFairnessPanel(existingReport?: MapFairnessReport) {
        const content = this.rightPanelElem.querySelector('#palette-content');
        if (!content) return;

        const report = existingReport ?? validateMapFairness(this.mapData, this.canvasEngine.symmetryMode);
        const scoreColor = !report.readyForPlay ? '#f87171' : report.score >= 85 ? '#34d399' : '#fbbf24';
        const statusMeta = (status: 'pass' | 'warn' | 'fail') =>
            status === 'pass'
                ? { tag: 'PASS', color: '#34d399' }
                : status === 'warn'
                    ? { tag: 'WARN', color: '#fbbf24' }
                    : { tag: 'FAIL', color: '#f87171' };

        const metricRows: readonly [string, string][] = [
            ['Ground Path', report.metrics.shortestPathTiles >= 0 ? `${report.metrics.shortestPathTiles} tiles` : 'Blocked'],
            ['Gold (P1 / AI)', `${report.metrics.playerNearGold} / ${report.metrics.enemyNearGold}`],
            ['Trees (P1 / AI)', `${report.metrics.playerNearTrees} / ${report.metrics.enemyNearTrees}`],
            ['Stone (P1 / AI)', `${report.metrics.playerNearStone} / ${report.metrics.enemyNearStone}`],
            ['Passable Land', `${report.metrics.passablePct}%`],
            ['Terrain Symmetry', `${report.metrics.terrainSymmetryPct}%`],
        ];

        const panel = h('div', { className: 'fairness-validator-panel', style: 'display: flex; flex-direction: column; gap: 10px; padding: 6px 2px;' },
            h('div', {
                style: 'display: flex; align-items: baseline; justify-content: space-between; padding: 10px 12px; background: rgba(15, 23, 42, 0.72); border: 1px solid rgba(148, 163, 184, 0.25);',
            },
                h('div', null,
                    h('div', { style: 'font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8;' }, 'Competitive Fairness'),
                    h('div', { style: `font-size: 1.5rem; font-weight: 700; color: ${scoreColor}; font-variant-numeric: tabular-nums;` }, `${report.score} / 100`),
                ),
                h('div', { style: 'text-align: right;' },
                    h('div', { style: `font-size: 1.25rem; font-weight: 800; color: ${scoreColor};` }, `Grade ${report.grade}`),
                    h('div', { style: 'font-size: 0.72rem; color: #cbd5e1;' }, report.readyForPlay ? 'Match Ready' : 'Blocking Issues'),
                ),
            ),
            h('div', { style: 'display: grid; grid-template-columns: 1fr 1fr; gap: 6px;' },
                ...metricRows.map(([k, v]) =>
                    h('div', {
                        style: 'padding: 6px 8px; background: rgba(30, 41, 59, 0.55); border: 1px solid rgba(148, 163, 184, 0.18);',
                    },
                        h('div', { style: 'font-size: 0.68rem; color: #94a3b8;' }, k),
                        h('div', { style: 'font-size: 0.85rem; font-weight: 600; color: #f8fafc; font-variant-numeric: tabular-nums;' }, v),
                    ),
                ),
            ),
            h('div', { style: 'display: flex; gap: 6px;' },
                h('button', {
                    id: 'btn-fairness-mirror',
                    className: 'editor-btn primary-glow',
                    style: 'flex: 1;',
                    title: 'Mirror terrain, bases, resources, and units to balance both sides',
                    onClick: () => {
                        const used = this.canvasEngine.applyAutoMirrorBalance();
                        this.showToast(`Auto-mirrored map (${used}).`);
                    },
                }, '⚖️ Auto-Mirror'),
                h('button', {
                    id: 'btn-fairness-recheck',
                    className: 'editor-btn',
                    onClick: () => this.refreshFairnessStatus(),
                }, '↻ Recheck'),
            ),
            h('div', { style: 'display: flex; flex-direction: column; gap: 6px;' },
                ...report.checks.map((chk) => {
                    const meta = statusMeta(chk.status);
                    return h('div', {
                        style: 'padding: 8px 10px; background: rgba(15, 23, 42, 0.65); border: 1px solid rgba(148, 163, 184, 0.2);',
                    },
                        h('div', { style: 'display: flex; justify-content: space-between; align-items: center; gap: 6px;' },
                            h('strong', { style: 'font-size: 0.8rem; color: #f1f5f9;' }, chk.label),
                            h('span', { style: `font-size: 0.7rem; font-weight: 700; color: ${meta.color}; letter-spacing: 0.06em;` }, meta.tag),
                        ),
                        h('div', { style: 'font-size: 0.75rem; color: #cbd5e1; margin-top: 2px;' }, chk.detail),
                        chk.hint
                            ? h('div', { style: 'font-size: 0.72rem; color: #93c5fd; margin-top: 3px;' }, `Fix: ${chk.hint}`)
                            : null,
                    );
                }),
            ),
        );

        content.replaceChildren(panel);
    }

    // --- MODALS ---
    private initModals() {
        this.settingsModalElem = h('div', { className: 'editor-modal-overlay hidden' });
        this.container.appendChild(this.settingsModalElem);

        this.libraryModalElem = h('div', { className: 'editor-modal-overlay hidden' });
        this.container.appendChild(this.libraryModalElem);

        const waterVal = h('span', { id: 'gen-water-val' }, '35%');
        const waterSlider = h('input', {
            type: 'range',
            id: 'gen-water',
            min: '10',
            max: '70',
            value: '35',
            className: 'editor-slider',
        });
        waterSlider.addEventListener('input', () => {
            waterVal.textContent = `${waterSlider.value}%`;
        });

        const symSelect = makeSelect(
            'gen-symmetry',
            'editor-select',
            [
                { value: 'diagonal', label: 'Diagonal Symmetry (Competitive)' },
                { value: 'horizontal', label: 'Horizontal Mirror (Left/Right)' },
                { value: 'vertical', label: 'Vertical Mirror (Top/Bottom)' },
                { value: 'quad', label: '4-Way Quad Mirror' },
                { value: 'radial4', label: '4-Way Radial Rotation' },
                { value: 'none', label: 'Asymmetric Natural' },
            ],
            'diagonal',
        );

        const closeGenerator = () => this.generatorModalElem.classList.add('hidden');
        this.generatorModalElem = h('div', { className: 'editor-modal-overlay hidden' },
            h('div', { className: 'editor-modal-box' },
                h('div', { className: 'editor-modal-header' },
                    h('h3', null, '🎲 Procedural Terrain Generator'),
                    h('button', { className: 'modal-close-btn', onClick: closeGenerator }, '×'),
                ),
                h('div', { className: 'editor-modal-body' },
                    h('div', { className: 'form-group' },
                        h('label', null, 'Water Coverage (0% - 70%)'),
                        waterSlider,
                        waterVal,
                    ),
                    h('div', { className: 'form-group' },
                        h('label', null, 'Symmetry Pattern'),
                        symSelect,
                    ),
                ),
                h('div', { className: 'editor-modal-footer' },
                    h('button', { className: 'editor-btn modal-cancel', onClick: closeGenerator }, 'Cancel'),
                    h('button', {
                        id: 'btn-confirm-generate',
                        className: 'editor-btn primary-glow',
                        onClick: () => {
                            const waterLevel = 1.0 - (parseInt(waterSlider.value, 10) / 100);
                            const sym = symSelect.value as SymmetryMode;
                            this.canvasEngine.generateNoiseTerrain({ waterLevel, symmetry: sym });
                            closeGenerator();
                            this.showToast('Procedural terrain generated!');
                        },
                    }, 'Generate Terrain'),
                ),
            ),
        );
        this.container.appendChild(this.generatorModalElem);
    }

    private openSettingsModal() {
        const nameInput = h('input', { type: 'text', id: 'set-name', className: 'editor-input', value: this.mapData.name });
        const subtitleInput = h('input', { type: 'text', id: 'set-subtitle', className: 'editor-input', value: this.mapData.subtitle || '' });
        const briefingArea = h('textarea', { id: 'set-briefing', className: 'editor-textarea', attrs: { rows: '3' } });
        briefingArea.value = this.mapData.storyBriefing || '';

        const factionOpts = [
            { value: 'Humans', label: 'Iron Concord (Humans)' },
            { value: 'Orcs', label: 'Ashen Clans (Orcs)' },
            { value: 'Undead', label: 'Pale Dominion (Undead)' },
            { value: 'NightElves', label: 'Verdant Wardens' },
        ];

        const sizeSelect = makeSelect('set-size', 'editor-select', [
            { value: '60', label: '60 x 60 (Small)' },
            { value: '80', label: '80 x 80 (Medium)' },
            { value: '100', label: '100 x 100 (Large Standard)' },
            { value: '120', label: '120 x 120 (Huge)' },
            { value: '140', label: '140 x 140 (Epic)' },
        ], String(this.mapData.cols));

        const pFactionSelect = makeSelect('set-p-faction', 'editor-select', factionOpts, this.mapData.playerFaction);
        const aiFactionSelect = makeSelect('set-ai-faction', 'editor-select', factionOpts, this.mapData.aiFaction);
        const diffSelect = makeSelect('set-difficulty', 'editor-select', [
            { value: 'Easy', label: 'Easy (Relaxed waves)' },
            { value: 'Medium', label: 'Medium (Standard tactics)' },
            { value: 'Hard', label: 'Hard (Aggressive armies)' },
            { value: 'Brutal', label: 'Brutal (Relentless micro & economy)' },
            { value: 'Endless', label: 'Endless (Survival Swarms)' },
        ], this.mapData.aiDifficulty);
        const fowSelect = makeSelect('set-fow', 'editor-select', [
            { value: 'true', label: 'Enabled (Exploration Required)' },
            { value: 'false', label: 'Disabled (Full Map Visibility)' },
        ], this.mapData.fowEnabled ? 'true' : 'false');

        const goldInput = h('input', { type: 'number', id: 'set-gold', className: 'editor-input', value: String(this.mapData.playerStart.gold) });
        const woodInput = h('input', { type: 'number', id: 'set-wood', className: 'editor-input', value: String(this.mapData.playerStart.wood) });
        const stoneInput = h('input', { type: 'number', id: 'set-stone', className: 'editor-input', value: String(this.mapData.playerStart.stone) });
        const foodInput = h('input', { type: 'number', id: 'set-food', className: 'editor-input', value: String(this.mapData.playerStart.food) });

        const closeSettings = () => this.settingsModalElem.classList.add('hidden');

        this.settingsModalElem.replaceChildren(
            h('div', { className: 'editor-modal-box wide' },
                h('div', { className: 'editor-modal-header' },
                    h('h3', null, '⚙️ Scenario Settings & Objectives Builder'),
                    h('button', { className: 'modal-close-btn', onClick: closeSettings }, '×'),
                ),
                h('div', { className: 'editor-modal-body modal-scroll' },
                    h('h4', { className: 'settings-subheading' }, 'Scenario Lore & Intel'),
                    h('div', { className: 'form-row' },
                        h('div', { className: 'form-group half' }, h('label', null, 'Scenario Name'), nameInput),
                        h('div', { className: 'form-group half' }, h('label', null, 'Subtitle / Chapter'), subtitleInput),
                    ),
                    h('div', { className: 'form-group' },
                        h('label', null, 'Story Briefing (Lore dialogue displayed on launch)'),
                        briefingArea,
                    ),
                    h('h4', { className: 'settings-subheading' }, 'Dimensions & Factions'),
                    h('div', { className: 'form-row' },
                        h('div', { className: 'form-group third' }, h('label', null, 'Map Size (Cols x Rows)'), sizeSelect),
                        h('div', { className: 'form-group third' }, h('label', null, 'Player Faction'), pFactionSelect),
                        h('div', { className: 'form-group third' }, h('label', null, 'AI Opponent Faction'), aiFactionSelect),
                    ),
                    h('div', { className: 'form-row' },
                        h('div', { className: 'form-group half' }, h('label', null, 'AI Difficulty'), diffSelect),
                        h('div', { className: 'form-group half' }, h('label', null, 'Fog of War'), fowSelect),
                    ),
                    h('h4', { className: 'settings-subheading' }, 'Starting Resources'),
                    h('div', { className: 'form-row' },
                        h('div', { className: 'form-group quarter' }, h('label', null, 'Starting Gold'), goldInput),
                        h('div', { className: 'form-group quarter' }, h('label', null, 'Starting Wood'), woodInput),
                        h('div', { className: 'form-group quarter' }, h('label', null, 'Starting Stone'), stoneInput),
                        h('div', { className: 'form-group quarter' }, h('label', null, 'Starting Food'), foodInput),
                    ),
                    h('h4', {
                        className: 'settings-subheading',
                        style: 'display: flex; justify-content: space-between; align-items: center;',
                    },
                        h('span', null, '🎯 Mission Objectives'),
                        h('button', {
                            id: 'btn-add-objective',
                            className: 'editor-btn',
                            style: 'padding: 3px 10px; font-size: 0.8rem;',
                            onClick: () => {
                                if (!this.mapData.objectives) this.mapData.objectives = [];
                                this.mapData.objectives.push({
                                    type: 'DestroyEnemy',
                                    description: 'Destroy the enemy headquarters',
                                });
                                this.renderObjectivesBuilder();
                            },
                        }, '+ Add Objective'),
                    ),
                    h('div', { id: 'objectives-list-container', className: 'objectives-builder-list' }),
                ),
                h('div', { className: 'editor-modal-footer' },
                    h('button', { className: 'editor-btn modal-cancel', onClick: closeSettings }, 'Cancel'),
                    h('button', {
                        id: 'btn-save-settings',
                        className: 'editor-btn primary-glow',
                        onClick: () => {
                            this.mapData.name = nameInput.value;
                            this.mapData.subtitle = subtitleInput.value;
                            this.mapData.storyBriefing = briefingArea.value;

                            const newCols = parseInt(sizeSelect.value, 10);
                            if (newCols !== this.mapData.cols) {
                                this.resizeMapDimensions(newCols, newCols);
                            }

                            this.mapData.playerFaction = pFactionSelect.value as any;
                            this.mapData.aiFaction = aiFactionSelect.value as any;
                            this.mapData.aiDifficulty = diffSelect.value as any;
                            this.mapData.fowEnabled = fowSelect.value === 'true';

                            this.mapData.playerStart.gold = parseInt(goldInput.value, 10) || 200;
                            this.mapData.playerStart.wood = parseInt(woodInput.value, 10) || 200;
                            this.mapData.playerStart.stone = parseInt(stoneInput.value, 10) || 50;
                            this.mapData.playerStart.food = parseInt(foodInput.value, 10) || 200;

                            CustomMapStorage.saveMap(this.mapData);
                            this.updateTopBarInfo();
                            closeSettings();
                            this.showToast('Scenario settings applied!');
                        },
                    }, 'Apply & Save Settings'),
                ),
            ),
        );

        this.settingsModalElem.classList.remove('hidden');
        this.renderObjectivesBuilder();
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

        const objs = this.mapData.objectives || [];
        if (objs.length === 0) {
            container.replaceChildren(
                h('p', { style: 'color:#9ca3af; font-size:0.85rem; font-style:italic;' }, 'No objectives configured. Click "+ Add Objective" above.'),
            );
            return;
        }

        const rows = objs.map((obj, idx) => {
            const typeSelect = makeSelect(
                undefined,
                'editor-select obj-type',
                [
                    { value: 'DestroyEnemy', label: 'Destroy Enemy Headquarters' },
                    { value: 'SlayBoss', label: 'Slay Boss Creep' },
                    { value: 'Survive', label: 'Survive Time Limit' },
                    { value: 'Gather', label: 'Gather Target Resource' },
                    { value: 'ClearCreeps', label: 'Clear All Creep Camps' },
                    { value: 'Escort', label: 'Escort King Across Valley' },
                ],
                obj.type,
                undefined,
                (val) => { obj.type = val as any; },
            );

            const amountInput = h('input', {
                type: 'number',
                className: 'editor-input obj-amount',
                value: String(obj.targetAmount || obj.targetTime || 0),
            });
            amountInput.addEventListener('change', () => {
                const val = parseInt(amountInput.value, 10) || 0;
                if (obj.type === 'Survive') obj.targetTime = val;
                else obj.targetAmount = val;
            });

            const descInput = h('input', {
                type: 'text',
                className: 'editor-input obj-desc',
                value: obj.description || '',
            });
            descInput.addEventListener('change', () => {
                obj.description = descInput.value;
            });

            const optCheckbox = h('input', {
                type: 'checkbox',
                className: 'obj-optional',
                id: `opt-${idx}`,
            });
            optCheckbox.checked = Boolean(obj.isOptional);
            optCheckbox.addEventListener('change', () => {
                obj.isOptional = optCheckbox.checked;
            });

            return h('div', { className: 'objective-row-card' },
                h('div', { className: 'obj-header' },
                    h('strong', null, `Objective #${idx + 1}`),
                    h('button', {
                        className: 'obj-del-btn',
                        onClick: () => {
                            this.mapData.objectives.splice(idx, 1);
                            this.renderObjectivesBuilder();
                        },
                    }, '×'),
                ),
                h('div', { className: 'form-row' },
                    h('div', { className: 'form-group half' }, h('label', null, 'Condition Type'), typeSelect),
                    h('div', { className: 'form-group half' }, h('label', null, 'Target Value (e.g. 800 Gold / 300s)'), amountInput),
                ),
                h('div', { className: 'form-row' },
                    h('div', { className: 'form-group half' }, h('label', null, 'Description Text'), descInput),
                    h('div', { className: 'form-group half', style: 'display:flex; align-items:center; gap:8px; margin-top:20px;' },
                        optCheckbox,
                        h('label', { attrs: { for: `opt-${idx}` }, style: 'margin:0; cursor:pointer;' }, 'Optional (Bonus ⭐)'),
                    ),
                ),
            );
        });

        container.replaceChildren(...rows);
    }

    private openLibraryModal() {
        const maps = CustomMapStorage.getAllMaps();
        const closeLibrary = () => {
            this.pendingDeleteMapId = null;
            this.libraryModalElem.classList.add('hidden');
        };

        const cards = maps.map((m) => {
            const confirmingDel = this.pendingDeleteMapId === m.id;
            return h('div', { className: 'custom-map-card', attrs: { 'data-id': m.id } },
                h('div', { className: 'cm-header' },
                    h('h4', { className: 'cm-title' }, m.name),
                    h('span', { className: 'cm-badge' }, `${m.cols}x${m.rows}`),
                ),
                h('div', { className: 'cm-desc' }, m.description || 'Custom user scenario'),
                h('div', { className: 'cm-meta' },
                    h('span', null, 'Faction: ', h('strong', null, m.playerFaction)),
                    h('span', null, 'AI: ', h('strong', null, `${m.aiFaction} (${m.aiDifficulty})`)),
                ),
                h('div', { className: 'cm-actions' },
                    h('button', {
                        className: 'editor-btn primary-glow btn-cm-play',
                        onClick: () => {
                            const targetMap = CustomMapStorage.getMap(m.id);
                            if (targetMap) {
                                closeLibrary();
                                this.callbacks.onTestPlay(targetMap);
                            }
                        },
                    }, '🚀 Play'),
                    h('button', {
                        className: 'editor-btn btn-cm-edit',
                        onClick: () => {
                            const targetMap = CustomMapStorage.getMap(m.id);
                            if (targetMap) {
                                this.updateMapData(targetMap);
                                closeLibrary();
                                this.showToast(`Loaded map "${targetMap.name}"`);
                            }
                        },
                    }, '✏️ Edit'),
                    h('button', {
                        className: 'editor-btn btn-cm-dup',
                        onClick: () => {
                            CustomMapStorage.duplicateMap(m.id);
                            this.openLibraryModal();
                            this.showToast('Map duplicated!');
                        },
                    }, '📋 Copy'),
                    h('button', {
                        className: 'editor-btn btn-cm-export',
                        onClick: () => {
                            const targetMap = CustomMapStorage.getMap(m.id);
                            if (targetMap) CustomMapStorage.downloadMapFile(targetMap);
                        },
                    }, '📤 Export'),
                    h('button', {
                        className: 'editor-btn danger btn-cm-del',
                        title: confirmingDel ? 'Click again to confirm deletion' : 'Delete map',
                        onClick: () => {
                            if (this.pendingDeleteMapId === m.id) {
                                this.pendingDeleteMapId = null;
                                CustomMapStorage.deleteMap(m.id);
                                this.openLibraryModal();
                                this.showToast('Map deleted.');
                            } else {
                                this.pendingDeleteMapId = m.id;
                                this.openLibraryModal();
                            }
                        },
                    }, confirmingDel ? 'Confirm?' : '🗑️'),
                ),
            );
        });

        this.libraryModalElem.replaceChildren(
            h('div', { className: 'editor-modal-box wide' },
                h('div', { className: 'editor-modal-header' },
                    h('h3', null, '📂 Custom Maps & Presets Library'),
                    h('button', { className: 'modal-close-btn', onClick: closeLibrary }, '×'),
                ),
                h('div', { className: 'editor-modal-body modal-scroll' },
                    h('div', { className: 'custom-maps-catalog-grid' }, ...cards),
                ),
                h('div', { className: 'editor-modal-footer' },
                    h('button', { className: 'editor-btn modal-cancel', onClick: closeLibrary }, 'Close'),
                ),
            ),
        );

        this.libraryModalElem.classList.remove('hidden');
    }

    private triggerImportDialog() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.rtsmap';
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;
            const MAX_MAP_IMPORT_BYTES = 5 * 1024 * 1024;
            if (file.size > MAX_MAP_IMPORT_BYTES) {
                this.showToast(`Map file too large (${Math.round(file.size / 1024)} KB). Max allowed is 5 MB.`);
                return;
            }
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const str = evt.target?.result as string;
                    const imported = CustomMapStorage.importMapFromJSON(str);
                    this.updateMapData(imported);
                    this.showToast(`Successfully imported map "${imported.name}"!`);
                } catch (err: any) {
                    this.showToast(`Failed to import map: ${err?.message || 'Invalid file'}`);
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    private showToast(msg: string) {
        const toast = h('div', { className: 'editor-toast' }, msg);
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
