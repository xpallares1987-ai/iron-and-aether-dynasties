import type { CustomMapData } from '../config/CustomScenarioTypes';
import { MapEditorCanvas } from './MapEditorCanvas';
import { EditorUI } from './EditorUI';
import { CustomMapStorage } from './CustomMapStorage';
import { PRESET_MAPS } from './PresetMaps';

export interface MapEditorOptions {
    onTestPlay: (mapData: CustomMapData) => void;
    onExitToMenu: () => void;
}

export class MapEditor {
    private overlayContainer: HTMLElement;
    private canvasEngine: MapEditorCanvas | null = null;
    private ui: EditorUI | null = null;
    private currentMapData!: CustomMapData;
    private options: MapEditorOptions;
    public isOpen: boolean = false;

    constructor(options: MapEditorOptions) {
        this.options = options;

        // Create DOM container for editor overlay
        this.overlayContainer = document.createElement('div');
        this.overlayContainer.id = 'map-editor-root';
        this.overlayContainer.className = 'map-editor-overlay hidden';
        document.body.appendChild(this.overlayContainer);
    }

    public open(initialMap?: CustomMapData | string) {
        // Tear down any previous session before re-initializing so listeners never accumulate.
        if (this.ui) {
            this.ui.destroy();
            this.ui = null;
        }
        if (this.canvasEngine) {
            this.canvasEngine.destroy();
            this.canvasEngine = null;
        }

        this.isOpen = true;
        this.overlayContainer.classList.remove('hidden');

        // Resolve map data
        if (typeof initialMap === 'string') {
            const found = CustomMapStorage.getMap(initialMap);
            this.currentMapData = found ? JSON.parse(JSON.stringify(found)) : JSON.parse(JSON.stringify(PRESET_MAPS[0]));
        } else if (initialMap) {
            this.currentMapData = JSON.parse(JSON.stringify(initialMap));
        } else {
            // Default to first preset map
            const all = CustomMapStorage.getAllMaps();
            this.currentMapData = JSON.parse(JSON.stringify(all[0] || PRESET_MAPS[0]));
        }

        // Create or reset canvas
        const canvas = document.createElement('canvas');
        this.canvasEngine = new MapEditorCanvas(canvas, this.currentMapData, {
            onMapChange: () => {
                // Map modified in editor
            }
        });

        // Initialize UI
        this.ui = new EditorUI(this.overlayContainer, this.canvasEngine, this.currentMapData, {
            onTestPlay: (map) => {
                this.close();
                this.options.onTestPlay(map);
            },
            onExit: () => {
                this.close();
                this.options.onExitToMenu();
            },
            onSave: (map) => {
                CustomMapStorage.saveMap(map);
            },
            onLoadMap: (mapId) => {
                const map = CustomMapStorage.getMap(mapId);
                if (map) {
                    this.currentMapData = JSON.parse(JSON.stringify(map));
                    this.ui?.updateMapData(this.currentMapData);
                }
            }
        });
    }

    public close() {
        this.isOpen = false;
        this.overlayContainer.classList.add('hidden');
        if (this.ui) {
            this.ui.destroy();
            this.ui = null;
        }
        if (this.canvasEngine) {
            this.canvasEngine.destroy();
            this.canvasEngine = null;
        }
        this.overlayContainer.replaceChildren();
    }
}
