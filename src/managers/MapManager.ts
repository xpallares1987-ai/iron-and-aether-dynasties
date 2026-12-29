import { simulationRandom } from '../core/DeterministicRandom';
import { isFlyingType } from '../ecs/structureTypes';
import * as PIXI from 'pixi.js';
import type { Game } from '../Game';
import { MapGenerator, TileType } from '../map/MapGenerator';
import {
    carveRiverFords,
    ELEVATION_HIGH,
    generateElevationMap,
    getElevationAtWorld,
    type RiverFordPoint,
} from '../map/TerrainTactics';
import { ensureNodeReserves, type ResourceNode } from '../economy/ResourceNodes';
import type { CustomMapData } from '../config/CustomScenarioTypes';
import { CityStates, ActiveCallToArmsSquads, ActiveHazardAuras, WorldBossSlayerBuff, Masks, ComponentMask, Transform, Combat, UnitType, Flying, NavalCombatState, ActiveEntities } from '../ecs/Components';

export class MapManager {
    private game: Game;
    
    public playerBase = { x: 200, y: 200 };
    public enemyBase = { x: 2800, y: 2800 };
    
    public resourceNodes: ResourceNode[] = [];
    public treeNodes: ResourceNode[] = [];
    public stoneNodes: ResourceNode[] = [];
    
    public grid: TileType[][] = [];
    public blightMap!: Uint8Array;
    public brushMap!: Uint8Array;
    public elevationMap!: Uint8Array;
    public riverFords: RiverFordPoint[] = [];
    public underdarkGrid!: Uint8Array;
    public burningTrees: { x: number, y: number, burnTimer: number, spreadTimer: number }[] = [];
    private terrainSprite?: PIXI.Sprite;

    public getElevationAt(x: number, y: number): number {
        return getElevationAtWorld(this.elevationMap, this.game.cols, this.game.rows, 20, x, y);
    }

    /** Baked 2D terrain sprite (hidden while the 3D renderer draws the ground). */
    public get terrainSpriteRef(): PIXI.Sprite | undefined {
        return this.terrainSprite;
    }

    constructor(game: Game) {
        this.game = game;
    }

    public setupMap(customMapData?: CustomMapData | null) {
        // Clean up previous terrain sprite
        if (this.terrainSprite) {
            this.game.worldContainer.removeChild(this.terrainSprite);
            this.terrainSprite.destroy();
            this.terrainSprite = undefined;
        }

        this.blightMap = new Uint8Array(this.game.cols * this.game.rows);
        if (this.game.renderManager) {
            this.game.renderManager.resizeMap(this.game.cols, this.game.rows);
        }

        if (customMapData && customMapData.tileGrid) {
            // Apply custom map configuration
            this.playerBase = customMapData.playerBase ? { ...customMapData.playerBase } : { x: 200, y: 200 };
            this.enemyBase = customMapData.enemyBase ? { ...customMapData.enemyBase } : { x: (this.game.cols - 10) * 20, y: (this.game.rows - 10) * 20 };
            this.resourceNodes = customMapData.resourceNodes ? [...customMapData.resourceNodes] : [];
            this.treeNodes = customMapData.treeNodes ? [...customMapData.treeNodes] : [];
            this.stoneNodes = customMapData.stoneNodes ? [...customMapData.stoneNodes] : [];
            this.grid = customMapData.tileGrid as TileType[][];
        } else {
            // Standard campaign scenario initialization
            this.playerBase = { x: 200, y: 200 };
            this.enemyBase = { x: (this.game.cols - 10) * 20, y: (this.game.rows - 10) * 20 };
            
            this.resourceNodes = [
                { x: 300, y: 150 },
                { x: 150, y: 300 },
                { x: (this.game.cols * 10), y: (this.game.rows * 10) } 
            ];
            this.treeNodes = [
                { x: 400, y: 100 },
                { x: 100, y: 400 },
                { x: (this.game.cols - 15) * 20, y: (this.game.rows - 5) * 20 },
                { x: (this.game.cols - 5) * 20, y: (this.game.rows - 15) * 20 }
            ];
            this.stoneNodes = [
                { x: (this.game.cols * 10), y: 500 },
                { x: (this.game.cols * 10), y: (this.game.rows * 20) - 500 },
                { x: 500, y: (this.game.rows * 10) },
                { x: (this.game.cols * 20) - 500, y: (this.game.rows * 10) }
            ];

            const generator = new MapGenerator(this.game.cols, this.game.rows);
            this.grid = generator.generate([...this.resourceNodes, ...this.treeNodes, ...this.stoneNodes]);

            const scId = this.game.currentScenario?.id;
            if (scId === 'highseas_ch1') {
                // Isle of Daggers: Twin Island Ocean Map
                this.playerBase = { x: 400, y: (this.game.rows * 10) };
                this.enemyBase = { x: (this.game.cols * 20) - 400, y: (this.game.rows * 10) };
                
                this.resourceNodes = [
                    { x: 300, y: (this.game.rows * 10) - 150 },
                    { x: 300, y: (this.game.rows * 10) + 150 },
                    { x: (this.game.cols * 10), y: (this.game.rows * 10) } // Center Island Mine
                ];
                this.treeNodes = [
                    { x: 200, y: (this.game.rows * 10) - 250 },
                    { x: 200, y: (this.game.rows * 10) + 250 },
                    { x: (this.game.cols * 20) - 300, y: (this.game.rows * 10) - 200 },
                    { x: (this.game.cols * 20) - 300, y: (this.game.rows * 10) + 200 }
                ];
                this.stoneNodes = [
                    { x: 450, y: (this.game.rows * 10) - 300 },
                    { x: (this.game.cols * 20) - 450, y: (this.game.rows * 10) + 300 }
                ];

                // Ocean Channel in middle
                const midCol = Math.floor(this.game.cols / 2);
                for (let x = 0; x < this.game.cols; x++) {
                    for (let y = 0; y < this.game.rows; y++) {
                        const distFromMid = Math.abs(x - midCol);
                        if (distFromMid < 24) {
                            this.grid[x][y] = TileType.Water;
                        } else if (distFromMid < 28) {
                            this.grid[x][y] = TileType.Sand;
                        } else {
                            this.grid[x][y] = TileType.Grass;
                        }
                    }
                }
                // Center Island in ocean
                const centerCol = midCol;
                const centerRow = Math.floor(this.game.rows / 2);
                for (let x = centerCol - 9; x <= centerCol + 9; x++) {
                    for (let y = centerRow - 9; y <= centerRow + 9; y++) {
                        if (Math.hypot(x - centerCol, y - centerRow) <= 8) {
                            this.grid[x][y] = TileType.Sand;
                        }
                        if (Math.hypot(x - centerCol, y - centerRow) <= 5) {
                            this.grid[x][y] = TileType.Grass;
                        }
                    }
                }
            } else if (scId === 'highseas_ch2') {
                // Bastion of Ironclad: Mountain Valley Fortress
                this.playerBase = { x: this.game.cols * 10, y: 400 };
                this.enemyBase = { x: this.game.cols * 10, y: (this.game.rows * 20) - 400 };
                
                this.resourceNodes = [
                    { x: (this.game.cols * 10) - 200, y: 350 },
                    { x: (this.game.cols * 10) + 200, y: 350 },
                    { x: (this.game.cols * 10), y: (this.game.rows * 20) - 200 }
                ];
                this.treeNodes = [
                    { x: (this.game.cols * 10) - 300, y: 250 },
                    { x: (this.game.cols * 10) + 300, y: 250 }
                ];
                this.stoneNodes = [
                    { x: (this.game.cols * 10) - 150, y: 200 },
                    { x: (this.game.cols * 10) + 150, y: 200 }
                ];

                const centerCol = Math.floor(this.game.cols / 2);
                for (let x = 0; x < this.game.cols; x++) {
                    for (let y = 0; y < this.game.rows; y++) {
                        this.grid[x][y] = TileType.Dirt;
                        if (x < 15 || x > this.game.cols - 15) {
                            this.grid[x][y] = TileType.Rock;
                        }
                        if (y >= 45 && y <= 50) {
                            if (Math.abs(x - centerCol) > 7) {
                                this.grid[x][y] = TileType.Rock;
                            } else {
                                this.grid[x][y] = TileType.Dirt;
                            }
                        }
                    }
                }
            } else if (scId === 'highseas_ch3') {
                // Operation Skyfall: Volcanic Lava Chasm / Sky Mesas
                this.playerBase = { x: this.game.cols * 10, y: (this.game.rows * 20) - 400 };
                this.enemyBase = { x: this.game.cols * 10, y: 400 };
                
                this.resourceNodes = [
                    { x: (this.game.cols * 10) - 200, y: (this.game.rows * 20) - 350 },
                    { x: (this.game.cols * 10) + 200, y: (this.game.rows * 20) - 350 },
                    { x: (this.game.cols * 10), y: 300 }
                ];
                this.treeNodes = [
                    { x: (this.game.cols * 10) - 300, y: (this.game.rows * 20) - 250 },
                    { x: (this.game.cols * 10) + 300, y: (this.game.rows * 20) - 250 }
                ];
                this.stoneNodes = [
                    { x: (this.game.cols * 10) - 150, y: (this.game.rows * 20) - 500 },
                    { x: (this.game.cols * 10) + 150, y: (this.game.rows * 20) - 500 }
                ];

                for (let x = 0; x < this.game.cols; x++) {
                    for (let y = 0; y < this.game.rows; y++) {
                        if (y >= 45 && y <= 65) {
                            this.grid[x][y] = TileType.Water; // Impassable abyss
                        } else if (y < 45) {
                            this.grid[x][y] = TileType.Blight; // Pale Dominion northern mesa
                        } else {
                            this.grid[x][y] = TileType.Grass;
                        }
                    }
                }
            } else if (scId === 'highseas_ch4') {
                // The Siege of Kul Tiras: 4-Island Archipelago
                this.playerBase = { x: 500, y: (this.game.rows * 20) - 500 };
                this.enemyBase = { x: this.game.cols * 10, y: 400 };

                this.resourceNodes = [
                    { x: 350, y: (this.game.rows * 20) - 350 },
                    { x: (this.game.cols * 20) - 500, y: (this.game.rows * 20) - 500 },
                    { x: this.game.cols * 10, y: 250 }
                ];
                this.treeNodes = [
                    { x: 250, y: (this.game.rows * 20) - 600 },
                    { x: (this.game.cols * 20) - 350, y: (this.game.rows * 20) - 350 }
                ];
                this.stoneNodes = [
                    { x: 600, y: (this.game.rows * 20) - 350 },
                    { x: (this.game.cols * 20) - 650, y: (this.game.rows * 20) - 350 }
                ];

                for (let x = 0; x < this.game.cols; x++) {
                    for (let y = 0; y < this.game.rows; y++) {
                        this.grid[x][y] = TileType.Water;
                    }
                }

                const is1X = 25, is1Y = this.game.rows - 25;
                const is2X = this.game.cols - 25, is2Y = this.game.rows - 25;
                const is3X = Math.floor(this.game.cols / 2), is3Y = Math.floor(this.game.rows / 2);
                const is4X = Math.floor(this.game.cols / 2), is4Y = 25;

                const carveIsland = (cx: number, cy: number, r: number, tile: TileType) => {
                    for (let x = Math.max(0, cx - r - 3); x <= Math.min(this.game.cols - 1, cx + r + 3); x++) {
                        for (let y = Math.max(0, cy - r - 3); y <= Math.min(this.game.rows - 1, cy + r + 3); y++) {
                            const d = Math.hypot(x - cx, y - cy);
                            if (d <= r) {
                                this.grid[x][y] = tile;
                            } else if (d <= r + 3) {
                                this.grid[x][y] = TileType.Sand;
                            }
                        }
                    }
                };

                carveIsland(is1X, is1Y, 18, TileType.Grass);
                carveIsland(is2X, is2Y, 16, TileType.Grass);
                carveIsland(is3X, is3Y, 12, TileType.Sand);
                carveIsland(is4X, is4Y, 22, TileType.Dirt);
            } else if (scId === 'siege_citadel') {
                // Scenario 3: Siege of the Dread Citadel
                const cols = this.game.cols;
                const rows = this.game.rows;
                const midX = cols * 10;

                this.playerBase = { x: midX, y: (rows * 20) - 250 };
                this.enemyBase = { x: midX, y: 350 };

                this.resourceNodes = [
                    { x: midX - 150, y: (rows * 20) - 200 },
                    { x: midX + 150, y: (rows * 20) - 200 }
                ];
                this.treeNodes = [
                    { x: midX - 350, y: (rows * 20) - 250 },
                    { x: midX + 350, y: (rows * 20) - 250 },
                    { x: midX - 200, y: (rows * 20) - 100 },
                    { x: midX + 200, y: (rows * 20) - 100 }
                ];
                this.stoneNodes = [
                    { x: midX, y: (rows * 20) - 100 },
                    { x: midX - 100, y: (rows * 20) - 350 }
                ];

                // Terrain Sculpting:
                // 1. Water Moat across rows 74 to 78
                // 2. Blight ground in High Rimecaller Sanctum (rows 0 to 38)
                // 3. Dirt ground in Courtyard (rows 39 to 73)
                // 4. Grass elsewhere
                for (let x = 0; x < cols; x++) {
                    for (let y = 0; y < rows; y++) {
                        if (y >= 74 && y <= 78) {
                            this.grid[x][y] = TileType.Water;
                        } else if (y < 38 && x >= 25 && x <= 95) {
                            this.grid[x][y] = TileType.Blight;
                        } else if (y >= 38 && y < 74 && x >= 30 && x <= 90) {
                            this.grid[x][y] = TileType.Dirt;
                        } else {
                            this.grid[x][y] = TileType.Grass;
                        }
                    }
                }

                // Carve Central Moat Bridge (passable Dirt bridge)
                for (let x = 54; x <= 66; x++) {
                    for (let y = 73; y <= 79; y++) {
                        if (x >= 0 && x < cols && y >= 0 && y < rows) {
                            this.grid[x][y] = TileType.Dirt;
                        }
                    }
                }

                // Carve South Approach Road connecting Base to Bridge
                for (let y = 80; y <= rows - 5; y++) {
                    for (let x = 57; x <= 63; x++) {
                        if (x >= 0 && x < cols && y >= 0 && y < rows) {
                            this.grid[x][y] = TileType.Dirt;
                        }
                    }
                }
            } else if (scId === 'archipelago_sirens') {
                // Scenario 4: Archipelago of Sirens: Grand Amphibious Siege
                const cols = this.game.cols;
                const rows = this.game.rows;

                // Southwest Island Base: Player
                this.playerBase = { x: 500, y: (rows * 20) - 500 };
                // Northeast Fortress Island: Enemy Citadel
                this.enemyBase = { x: (cols * 20) - 500, y: 500 };

                this.resourceNodes = [
                    { x: 380, y: (rows * 20) - 420 },
                    { x: 620, y: (rows * 20) - 580 },
                    { x: (cols * 20) - 380, y: 420 },
                    { x: (cols * 20) - 620, y: 580 },
                    { x: cols * 10, y: rows * 10 } // Center Atoll Mine
                ];
                this.treeNodes = [
                    { x: 420, y: (rows * 20) - 320 },
                    { x: 580, y: (rows * 20) - 320 },
                    { x: (cols * 20) - 420, y: 620 },
                    { x: (cols * 20) - 580, y: 620 },
                    { x: cols * 10 - 120, y: rows * 10 }
                ];
                this.stoneNodes = [
                    { x: 500, y: (rows * 20) - 640 },
                    { x: (cols * 20) - 500, y: 360 }
                ];

                const generator = new MapGenerator(cols, rows);
                this.grid = generator.generateArchipelago([...this.resourceNodes, ...this.treeNodes, ...this.stoneNodes]);

                // Reset and place 2 Maelstrom whirlpools
                this.game.navalManager.clearMaelstroms();
                this.game.navalManager.addMaelstrom(cols * 10, rows * 10, 160, 48, 20); // Central Siren vortex
                this.game.navalManager.addMaelstrom(cols * 10 - 450, rows * 10 + 350, 120, 38, 15); // Western Narrows
            } else if (scId?.startsWith('custom_skirmish_')) {
                // Symmetric diagonal 1v1 custom skirmish layout with natural expansions & contested mid-map mines
                const worldW = this.game.cols * 20;
                const worldH = this.game.rows * 20;
                const pad = 280;
                this.playerBase = { x: pad, y: pad };
                this.enemyBase = { x: worldW - pad, y: worldH - pad };

                this.resourceNodes = [
                    { x: pad + 130, y: pad - 70 },
                    { x: pad - 70, y: pad + 130 },
                    { x: worldW - pad - 130, y: worldH - pad + 70 },
                    { x: worldW - pad + 70, y: worldH - pad - 130 },
                    { x: worldW * 0.5, y: worldH * 0.5 },
                ];
                this.treeNodes = [
                    { x: pad + 210, y: pad - 120 },
                    { x: pad - 120, y: pad + 210 },
                    { x: worldW - pad - 210, y: worldH - pad + 120 },
                    { x: worldW - pad + 120, y: worldH - pad - 210 },
                ];
                this.stoneNodes = [
                    { x: worldW * 0.5, y: Math.max(260, pad + 40) },
                    { x: worldW * 0.5, y: Math.min(worldH - 260, worldH - pad - 40) },
                    { x: Math.max(260, pad + 40), y: worldH * 0.5 },
                    { x: Math.min(worldW - 260, worldW - pad - 40), y: worldH * 0.5 },
                ];

                // Re-generate clean terrain respecting symmetric bases & resources
                this.grid = generator.generate([
                    this.playerBase,
                    this.enemyBase,
                    ...this.resourceNodes,
                    ...this.treeNodes,
                    ...this.stoneNodes,
                ]);
            } else {
                const obj = this.game.currentScenario?.objectives[0];
                if (this.game.currentScenario?.aiDifficulty === 'Endless') {
                    this.enemyBase = { x: -1000, y: -1000 };
                } else if (obj?.type === 'Survive' || obj?.type === 'DestroyEnemy') {
                    this.playerBase = { x: this.game.cols * 10, y: this.game.rows * 15 };
                    this.enemyBase = { x: this.game.cols * 10, y: 100 };
                } else if (obj?.type === 'Escort') {
                    this.resourceNodes = [];
                    this.treeNodes = [];
                    this.stoneNodes = [];
                    
                    for (let x = 0; x < this.game.cols; x++) {
                        for (let y = 0; y < this.game.rows; y++) {
                            this.grid[x][y] = TileType.Water;
                        }
                    }
                    
                    const steps = 300;
                    for (let i = 0; i <= steps; i++) {
                        const t = i / steps;
                        const pathX = 10 + t * 130;
                        const pathY = 140 - t * 130;
                        const offset = Math.sin(t * Math.PI * 4) * 20;
                        
                        const finalX = Math.floor(pathX + offset);
                        const finalY = Math.floor(pathY + offset);
                        
                        for (let dx = -8; dx <= 8; dx++) {
                            for (let dy = -8; dy <= 8; dy++) {
                                if (dx*dx + dy*dy <= 64) {
                                    const cx = finalX + dx;
                                    const cy = finalY + dy;
                                    if (cx >= 0 && cx < this.game.cols && cy >= 0 && cy < this.game.rows) {
                                        this.grid[cx][cy] = TileType.Dirt;
                                    }
                                }
                            }
                        }
                    }
                    
                    this.playerBase = { x: 200, y: (this.game.rows - 10) * 20 };
                    this.enemyBase = { x: -1000, y: -1000 };
                }
            }
        }

        // Apply custom skirmish biome terrain sculpting once before brush/elevation generation
        const biome = this.game.currentScenario?.biome;
        if (biome && !customMapData?.tileGrid) {
            const cols = this.game.cols;
            const rows = this.game.rows;
            const midCol = Math.floor(cols / 2);
            const midRow = Math.floor(rows / 2);
            const pCol = Math.floor(this.playerBase.x / 20);
            const pRow = Math.floor(this.playerBase.y / 20);
            const eCol = Math.floor(this.enemyBase.x / 20);
            const eRow = Math.floor(this.enemyBase.y / 20);

            for (let x = 0; x < cols; x++) {
                for (let y = 0; y < rows; y++) {
                    const tile = this.grid[x][y];
                    const nearP = Math.hypot(x - pCol, y - pRow) <= 13;
                    const nearE = Math.hypot(x - eCol, y - eRow) <= 13;
                    const nearBase = nearP || nearE;

                    if (biome === 'Temperate') {
                        // Carve scenic diagonal trade road connecting both dynasties
                        const diagDist = Math.abs((x / cols) - (y / rows)) * Math.min(cols, rows);
                        if (!nearBase && diagDist < 2.2 && tile !== TileType.Water) {
                            this.grid[x][y] = TileType.Dirt;
                        }
                    } else if (biome === 'Desert') {
                        if (tile === TileType.Grass) {
                            this.grid[x][y] = TileType.Sand;
                        } else if (tile === TileType.Water) {
                            // Dry most rivers into dusty dunes, leaving central oasis pools
                            const oasisDist = Math.hypot(x - midCol, y - midRow);
                            if (oasisDist > 12) this.grid[x][y] = TileType.Dirt;
                        }
                        if (!nearBase && Math.hypot(x - midCol, y - midRow) <= 7 && Math.hypot(x - midCol, y - midRow) >= 4) {
                            this.grid[x][y] = TileType.Grass; // Oasis foliage ring
                        }
                    } else if (biome === 'Snow') {
                        if (tile === TileType.Grass || tile === TileType.Sand) {
                            this.grid[x][y] = TileType.Snow;
                        }
                    } else if (biome === 'Blighted') {
                        if (tile === TileType.Grass) {
                            this.grid[x][y] = TileType.Blight;
                        }
                        if (Math.hypot(x - midCol, y - midRow) < Math.min(cols, rows) * 0.24) {
                            this.blightMap[y * cols + x] = 1;
                        }
                    } else if (biome === 'Highlands') {
                        // Sculpt elevated mountain flanks with tactical dirt passes and cliff bottlenecks
                        const onDiagonalPass = Math.abs(x - y) < 6;
                        const onCrossPass = Math.abs(x - midCol) < 5 || Math.abs(y - midRow) < 5;
                        const ridgeRing = Math.hypot(x - midCol, y - midRow) > Math.min(cols, rows) * 0.17
                            && Math.hypot(x - midCol, y - midRow) < Math.min(cols, rows) * 0.28;
                        if (!nearBase && ridgeRing && !onDiagonalPass && !onCrossPass) {
                            this.grid[x][y] = TileType.Rock;
                        } else if (!nearBase && (onDiagonalPass || onCrossPass) && tile === TileType.Grass) {
                            this.grid[x][y] = TileType.Dirt;
                        }
                    } else if (biome === 'Archipelago') {
                        const centerDist = Math.hypot(x - midCol, y - midRow);
                        const channelDist = Math.abs((x + y) - (cols + rows) / 2);
                        const sandbarFord = Math.abs(x - y) <= 3;
                        if (nearBase) {
                            if (tile === TileType.Water) this.grid[x][y] = TileType.Grass;
                        } else if (centerDist <= 9) {
                            this.grid[x][y] = centerDist <= 6 ? TileType.Grass : TileType.Sand;
                        } else if (channelDist <= 7) {
                            this.grid[x][y] = sandbarFord ? TileType.Sand : TileType.Water;
                        } else if (channelDist <= 10) {
                            this.grid[x][y] = TileType.Sand;
                        }
                    }
                }
            }
        }

        this.brushMap = new Uint8Array(this.game.cols * this.game.rows);

        // Seed Natural Tall Brush Patches (fewer in arid/snow biomes, richer in temperate/highlands)
        const numPatches = biome === 'Desert' ? 12 : biome === 'Snow' ? 14 : 28;
        for (let p = 0; p < numPatches; p++) {
            const cx = Math.floor(simulationRandom() * (this.game.cols - 16)) + 8;
            const cy = Math.floor(simulationRandom() * (this.game.rows - 16)) + 8;
            const radius = Math.floor(simulationRandom() * 3) + 2; // 2 to 4 radius
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dy = -radius; dy <= radius; dy++) {
                    if (dx * dx + dy * dy <= radius * radius) {
                        const bx = cx + dx;
                        const by = cy + dy;
                        if (bx >= 0 && bx < this.game.cols && by >= 0 && by < this.game.rows) {
                            const tile = this.grid[bx]?.[by];
                            if (tile === TileType.Grass || tile === TileType.Dirt || tile === TileType.Sand) {
                                this.brushMap[by * this.game.cols + bx] = 1;
                            }
                        }
                    }
                }
            }
        }

        // Initialize finite resource node reserves, carve tactical river fords, and build elevation ridge map
        ensureNodeReserves(this.resourceNodes, 'gold');
        ensureNodeReserves(this.treeNodes, 'wood');
        ensureNodeReserves(this.stoneNodes, 'stone');
        if (this.game.currentScenario?.modifiers?.highResources) {
            const scaleNodes = (list: ResourceNode[]) => {
                for (const n of list) {
                    if (n.maxAmount) n.maxAmount = Math.round(n.maxAmount * 1.5);
                    if (n.amount) n.amount = Math.round(n.amount * 1.5);
                }
            };
            scaleNodes(this.resourceNodes);
            scaleNodes(this.treeNodes);
            scaleNodes(this.stoneNodes);
        }
        this.riverFords = carveRiverFords(this.grid, this.game.cols, this.game.rows, 20);
        this.elevationMap = generateElevationMap(this.grid, this.game.cols, this.game.rows);

        // Render Tile Graphics into Pixi Texture with Biome Autotiling & Ridge Contours
        this.game.pathfindingManager?.markCostFieldChanged();
        const terrainGraphics = new PIXI.Graphics();
        const tileColor = (tile: TileType): number => {
            if (tile === TileType.Water) return this.isWaterFrozen ? 0x93c5fd : 0x1E3A8A;
            if (tile === TileType.Dirt) return 0x4B3621;
            if (tile === TileType.Blight) return 0x3b2d54;
            if (tile === TileType.Rock) return 0x374151;
            if (tile === TileType.Sand) return 0xd97706;
            if (tile === TileType.Snow) return 0xdae6f5;
            return 0x2E7D32;
        };

        for (let x = 0; x < this.game.cols; x++) {
            for (let y = 0; y < this.game.rows; y++) {
                const t = this.grid[x]?.[y] ?? TileType.Grass;
                const idx = y * this.game.cols + x;
                const px = x * 20;
                const py = y * 20;
                const elev = this.elevationMap[idx];
                
                if (t === TileType.Water) {
                    if (this.isWaterFrozen) {
                        terrainGraphics.rect(px, py, 20, 20).fill({ color: 0x93c5fd }); // Pale Crystalline Ice
                        terrainGraphics.rect(px + 2, py + 2, 16, 16).stroke({ color: 0xe0f2fe, width: 1, alpha: 0.6 }); // Ice fracture details
                        if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 2; // Passable frozen ice!
                    } else {
                        // Subtle shallow-water gradient when adjacent to land
                        const adjLand =
                            (x > 0 && this.grid[x - 1]?.[y] !== TileType.Water) ||
                            (x < this.game.cols - 1 && this.grid[x + 1]?.[y] !== TileType.Water) ||
                            (y > 0 && this.grid[x]?.[y - 1] !== TileType.Water) ||
                            (y < this.game.rows - 1 && this.grid[x]?.[y + 1] !== TileType.Water);
                        terrainGraphics.rect(px, py, 20, 20).fill({ color: adjLand ? 0x1d4ed8 : 0x1E3A8A });
                        if (adjLand) {
                            terrainGraphics.rect(px + 2, py + 2, 16, 16).stroke({ color: 0x93c5fd, width: 1.2, alpha: 0.35 });
                        }
                        if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 255; // Impassable
                    }
                } else if (t === TileType.Dirt) {
                    terrainGraphics.rect(px, py, 20, 20).fill({ color: 0x4B3621 }); // Dirt Road
                    if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 1;
                } else if (t === TileType.Blight) {
                    terrainGraphics.rect(px, py, 20, 20).fill({ color: 0x3b2d54 }); // Blighted Earth
                    if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 2;
                } else if (t === TileType.Rock) {
                    terrainGraphics.rect(px, py, 20, 20).fill({ color: 0x374151 }); // Rock Cliff (obstacle)
                    if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 255;
                } else if (t === TileType.Sand) {
                    terrainGraphics.rect(px, py, 20, 20).fill({ color: 0xd97706 }); // Sunscorch Sand / Ford
                    if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 2;
                } else if (t === TileType.Snow) {
                    terrainGraphics.rect(px, py, 20, 20).fill({ color: 0xdae6f5 }); // Frostmarch Snow
                    if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 2;
                } else {
                    // Subtle grass tone variation for natural richness
                    const grassTone = ((x * 7 + y * 13) & 3) === 0 ? 0x2b7530 : 0x2E7D32;
                    terrainGraphics.rect(px, py, 20, 20).fill({ color: grassTone }); // Grass
                    if (this.game.pathfindingManager?.globalCostField) this.game.pathfindingManager.globalCostField[idx] = 2;
                }

                // Biome autotiling edge transition feathering (blend neighbors into tile border)
                if (t !== TileType.Water && t !== TileType.Rock) {
                    const leftT = x > 0 ? this.grid[x - 1]?.[y] : t;
                    const rightT = x < this.game.cols - 1 ? this.grid[x + 1]?.[y] : t;
                    const upT = y > 0 ? this.grid[x]?.[y - 1] : t;
                    const downT = y < this.game.rows - 1 ? this.grid[x]?.[y + 1] : t;
                    if (leftT !== undefined && leftT !== t && leftT !== TileType.Water) {
                        terrainGraphics.rect(px, py, 4, 20).fill({ color: tileColor(leftT), alpha: 0.35 });
                    }
                    if (rightT !== undefined && rightT !== t && rightT !== TileType.Water) {
                        terrainGraphics.rect(px + 16, py, 4, 20).fill({ color: tileColor(rightT), alpha: 0.35 });
                    }
                    if (upT !== undefined && upT !== t && upT !== TileType.Water) {
                        terrainGraphics.rect(px, py, 20, 4).fill({ color: tileColor(upT), alpha: 0.35 });
                    }
                    if (downT !== undefined && downT !== t && downT !== TileType.Water) {
                        terrainGraphics.rect(px, py + 16, 20, 4).fill({ color: tileColor(downT), alpha: 0.35 });
                    }

                    // High-Ground Ridge Plateau Tint & Sunlit/Shadowed Cliff Contour Edges
                    if (elev >= ELEVATION_HIGH) {
                        terrainGraphics.rect(px, py, 20, 20).fill({ color: 0xfef3c7, alpha: 0.11 });
                        const upLow = y > 0 && this.elevationMap[(y - 1) * this.game.cols + x] < ELEVATION_HIGH;
                        const leftLow = x > 0 && this.elevationMap[y * this.game.cols + (x - 1)] < ELEVATION_HIGH;
                        const downLow = y < this.game.rows - 1 && this.elevationMap[(y + 1) * this.game.cols + x] < ELEVATION_HIGH;
                        const rightLow = x < this.game.cols - 1 && this.elevationMap[y * this.game.cols + (x + 1)] < ELEVATION_HIGH;
                        if (upLow) terrainGraphics.rect(px, py, 20, 3).fill({ color: 0xfef9c3, alpha: 0.45 });
                        if (leftLow) terrainGraphics.rect(px, py, 3, 20).fill({ color: 0xfef9c3, alpha: 0.35 });
                        if (downLow) terrainGraphics.rect(px, py + 16, 20, 4).fill({ color: 0x0f172a, alpha: 0.42 });
                        if (rightLow) terrainGraphics.rect(px + 17, py, 3, 20).fill({ color: 0x0f172a, alpha: 0.34 });
                    }
                }

                // Render Shrub / Tall Brush Overlay
                if (this.brushMap[idx] === 1 && t !== TileType.Water && t !== TileType.Rock) {
                    terrainGraphics.circle(px + 6, py + 8, 7).fill({ color: 0x14532d, alpha: 0.85 });
                    terrainGraphics.circle(px + 14, py + 12, 6).fill({ color: 0x166534, alpha: 0.85 });
                }
            }
        }

        // Draw river ford stepping stones & foam accents at chokepoint crossings
        for (const ford of this.riverFords) {
            terrainGraphics.ellipse(ford.x, ford.y, 18, 11).stroke({ color: 0xe0f2fe, width: 1.5, alpha: 0.55 });
            terrainGraphics.circle(ford.x - 8, ford.y - 3, 3.5).fill({ color: 0x94a3b8, alpha: 0.85 });
            terrainGraphics.circle(ford.x + 2, ford.y + 4, 4).fill({ color: 0x64748b, alpha: 0.85 });
            terrainGraphics.circle(ford.x + 10, ford.y - 2, 3).fill({ color: 0x94a3b8, alpha: 0.85 });
        }

        // --- UNDERDARK SUBTERRANEAN CAVERN GENERATION ---
        this.underdarkGrid = new Uint8Array(this.game.cols * this.game.rows);
        this.underdarkGrid.fill(1); // 1 = Solid Basalt Wall

        // Carve 5 Main Cavern Vaults
        const chambers = [
            { cx: 22, cy: 22, r: 14 }, // Northwest Cavern
            { cx: this.game.cols - 22, cy: this.game.rows - 22, r: 14 }, // Southeast Cavern
            { cx: this.game.cols - 22, cy: 22, r: 12 }, // Northeast Cavern
            { cx: 22, cy: this.game.rows - 22, r: 12 }, // Southwest Cavern
            { cx: Math.floor(this.game.cols / 2), cy: Math.floor(this.game.rows / 2), r: 16 } // Central Magma Abyss
        ];

        // Carve chambers
        for (const ch of chambers) {
            for (let x = Math.max(2, ch.cx - ch.r); x <= Math.min(this.game.cols - 3, ch.cx + ch.r); x++) {
                for (let y = Math.max(2, ch.cy - ch.r); y <= Math.min(this.game.rows - 3, ch.cy + ch.r); y++) {
                    const d = Math.hypot(x - ch.cx, y - ch.cy);
                    if (d <= ch.r) {
                        this.underdarkGrid[y * this.game.cols + x] = 0; // 0 = Open Cavern Floor
                    }
                }
            }
        }

        // Carve connecting tunnel corridors
        const tunnels = [
            [chambers[0], chambers[4]],
            [chambers[1], chambers[4]],
            [chambers[2], chambers[4]],
            [chambers[3], chambers[4]],
            [chambers[0], chambers[2]],
            [chambers[0], chambers[3]],
            [chambers[1], chambers[2]],
            [chambers[1], chambers[3]]
        ];

        for (const [c1, c2] of tunnels) {
            let curX = c1.cx;
            let curY = c1.cy;
            while (curX !== c2.cx || curY !== c2.cy) {
                if (curX < c2.cx) curX++;
                else if (curX > c2.cx) curX--;
                if (curY < c2.cy) curY++;
                else if (curY > c2.cy) curY--;

                for (let ox = -2; ox <= 2; ox++) {
                    for (let oy = -2; oy <= 2; oy++) {
                        const tx = curX + ox;
                        const ty = curY + oy;
                        if (tx >= 2 && tx < this.game.cols - 2 && ty >= 2 && ty < this.game.rows - 2) {
                            this.underdarkGrid[ty * this.game.cols + tx] = 0;
                        }
                    }
                }
            }
        }

        // Spawn 4 Natural Cave Entrances linking Surface <-> Underdark
        const portalPairs = [
            { sx: 450, sy: 450, ux: 450, uy: 450 },
            { sx: (this.game.cols - 22) * 20, sy: (this.game.rows - 22) * 20, ux: (this.game.cols - 22) * 20, uy: (this.game.rows - 22) * 20 },
            { sx: (this.game.cols - 22) * 20, sy: 450, ux: (this.game.cols - 22) * 20, uy: 450 },
            { sx: 450, sy: (this.game.rows - 22) * 20, ux: 450, uy: (this.game.rows - 22) * 20 }
        ];

        for (const pair of portalPairs) {
            // Surface Portal -> leads to Underdark (layer 1)
            this.game.combatManager.spawnCaveEntrance(pair.sx, pair.sy, pair.ux, pair.uy, 1, false);
            // Underdark Portal -> leads to Surface (layer 0)
            this.game.combatManager.spawnCaveEntrance(pair.ux, pair.uy, pair.sx, pair.sy, 0, true);
        }

        // Spawn Underdark High-Yield Glow-Crystal Nodes (UnitType 120)
        for (const ch of chambers) {
            const gx1 = (ch.cx + 4) * 20;
            const gy1 = (ch.cy - 4) * 20;
            const gx2 = (ch.cx - 4) * 20;
            const gy2 = (ch.cy + 4) * 20;
            this.game.combatManager.spawnGlowCrystalNode(gx1, gy1);
            this.game.combatManager.spawnGlowCrystalNode(gx2, gy2);
        }

        // Spawn Underdark Creeps: Cave Crawlers, Shadow Beholders, Magma Wurm
        // Peripheral Crawlers
        this.game.combatManager.spawnCaveCrawler(2, chambers[2].cx * 20, chambers[2].cy * 20);
        this.game.combatManager.spawnCaveCrawler(2, chambers[2].cx * 20 + 30, chambers[2].cy * 20 + 20);
        this.game.combatManager.spawnCaveCrawler(2, chambers[3].cx * 20, chambers[3].cy * 20);
        this.game.combatManager.spawnCaveCrawler(2, chambers[3].cx * 20 - 30, chambers[3].cy * 20 + 20);

        // Shadow Beholders
        this.game.combatManager.spawnShadowBeholder(2, chambers[0].cx * 20 + 80, chambers[0].cy * 20 + 80);
        this.game.combatManager.spawnShadowBeholder(2, chambers[1].cx * 20 - 80, chambers[1].cy * 20 - 80);

        // Central Magma Wurm Boss
        this.game.combatManager.spawnMagmaWurm(2, chambers[4].cx * 20, chambers[4].cy * 20);

        // Spawn Destructible Cliff Crags (UnitType 130) at natural choke points
        const cliffPositions = [
            { x: (this.game.cols / 2 - 10) * 20, y: (this.game.rows / 2 - 15) * 20 },
            { x: (this.game.cols / 2 + 10) * 20, y: (this.game.rows / 2 + 15) * 20 },
            { x: (this.game.cols / 2 - 15) * 20, y: (this.game.rows / 2 + 10) * 20 },
            { x: (this.game.cols / 2 + 15) * 20, y: (this.game.rows / 2 - 10) * 20 }
        ];
        for (const cp of cliffPositions) {
            this.game.combatManager.spawnCliffCrag(cp.x, cp.y);
        }

        // Spawn Destructible River Bridges (UnitType 129)
        const bridgePositions = [
            { x: (this.game.cols / 2) * 20, y: (this.game.rows / 2 - 25) * 20 },
            { x: (this.game.cols / 2) * 20, y: (this.game.rows / 2 + 25) * 20 }
        ];
        for (const bp of bridgePositions) {
            this.game.combatManager.spawnRiverBridge(bp.x, bp.y);
        }

        // --- SPAWN NEUTRAL MINOR CITY-STATES (UnitTypes 149..151) ---
        CityStates.length = 0;
        ActiveCallToArmsSquads.length = 0;
        ActiveHazardAuras.length = 0;
        WorldBossSlayerBuff.playerSlayerTimer = 0;
        WorldBossSlayerBuff.aiSlayerTimer = 0;
        
        // 1. Centaur Clan of the Steppes (Plains / Western Region)
        this.game.combatManager.spawnCityStateStronghold('centaur', (this.game.cols * 0.25) * 20, (this.game.rows * 0.5) * 20);
        // 2. Gearling Free-City of Brassport (Central Trade Crossroad)
        this.game.combatManager.spawnCityStateStronghold('goblin', (this.game.cols * 0.5) * 20, (this.game.rows * 0.28) * 20);
        // 3. Dun Algaz Frost Troll Enclave (North-Eastern Highlands)
        this.game.combatManager.spawnCityStateStronghold('troll', (this.game.cols * 0.75) * 20, (this.game.rows * 0.5) * 20);

        // --- SPAWN EPIC WORLD BOSSES (UnitTypes 155..157) ---
        // 1. Pyre-Lord Ignis (Badlands Peak)
        this.game.combatManager.spawnPyreLordIgnis((this.game.cols * 0.18) * 20, (this.game.rows * 0.2) * 20);
        // 2. Abyssal Kraken (Ocean Depths)
        this.game.combatManager.spawnAbyssalKraken((this.game.cols * 0.82) * 20, (this.game.rows * 0.8) * 20);
        // 3. Xal'Keth the Void Sovereign (Underdark Cavern Depths)
        this.game.combatManager.spawnVoidSovereign((this.game.cols * 0.5) * 20, (this.game.rows * 0.5) * 20);
        
        const texture = this.game.pixiApp.renderer.generateTexture(terrainGraphics);
        this.terrainSprite = new PIXI.Sprite(texture);
        this.game.worldContainer.addChildAt(this.terrainSprite, 0);

        if (this.game.pathfindingManager) {
            this.game.pathfindingManager.updateStaticFlowFields();
        }
        this.game.mapNeedsRedraw = true;

        // Position camera initially over player base
        this.game.camera.x = -this.playerBase.x * this.game.camera.scale + window.innerWidth / 2;
        this.game.camera.y = -this.playerBase.y * this.game.camera.scale + window.innerHeight / 2;
        this.game.worldContainer.position.set(this.game.camera.x, this.game.camera.y);
    }

    public isWaterFrozen: boolean = false;

    public setWaterFrozen(frozen: boolean) {
        if (this.isWaterFrozen === frozen) return;
        this.isWaterFrozen = frozen;

        if (this.game.pathfindingManager?.globalCostField) {
            for (let x = 0; x < this.game.cols; x++) {
                for (let y = 0; y < this.game.rows; y++) {
                    if (this.grid[x]?.[y] === TileType.Water) {
                        const idx = y * this.game.cols + x;
                        // Frozen ice is passable (cost 2), liquid water is impassable for ground (cost 255)
                        this.game.pathfindingManager.globalCostField[idx] = frozen ? 2 : 255;
                    }
                }
            }
            this.game.pathfindingManager.markCostFieldChanged();
            this.game.pathfindingManager.updateStaticFlowFields();
        }

        // When ice melts into liquid water, punish ground units stranded on water tiles
        if (!frozen && this.game) {
            const dense = ActiveEntities.dense;
            const count = ActiveEntities.count;
            for (let idx = 0; idx < count; idx++) {
                const i = dense[idx];
                if ((Masks[i] & ComponentMask.Transform) !== 0 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                    const uType = UnitType[i];
                    const isFlyer = (Flying[i] === 1) || isFlyingType(uType);
                    const isNaval = NavalCombatState.isShip[i] === 1;
                    if (!isFlyer && !isNaval) {
                        const tileX = Math.floor(Transform.x[i] / 20);
                        const tileY = Math.floor(Transform.y[i] / 20);
                        if (this.grid[tileX]?.[tileY] === TileType.Water) {
                            Combat.hp[i] -= 80;
                            this.game.renderManager.spawnDamageText(Transform.x[i], Transform.y[i] - 20, '🌊 DROWNING! -80', false, 0x38bdf8);
                            this.game.audio.playSpatial('hit', Transform.x[i], Transform.y[i], 0, 0);
                        }
                    }
                }
            }
        }

        this.game.mapNeedsRedraw = true;
    }

    public isInBrush(wx: number, wy: number): boolean {
        const c = Math.floor(wx / 20);
        const r = Math.floor(wy / 20);
        if (c < 0 || c >= this.game.cols || r < 0 || r >= this.game.rows) return false;
        return this.brushMap?.[r * this.game.cols + c] === 1;
    }
}
