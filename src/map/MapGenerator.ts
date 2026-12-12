import { simulationRandom } from '../core/DeterministicRandom';
import { createNoise2D } from 'simplex-noise';

export const TileType = {
    Grass: 0,
    Water: 1,
    Dirt: 2,
    Blight: 3,
    Rock: 4,
    Sand: 5,
    Snow: 6
} as const;

export type TileType = typeof TileType[keyof typeof TileType];

export class MapGenerator {
    public cols: number;
    public rows: number;
    public grid: TileType[][];
    private noise2D: (x: number, y: number) => number;

    constructor(cols: number, rows: number) {
        this.cols = cols;
        this.rows = rows;
        this.grid = [];
        this.noise2D = createNoise2D();
    }

    public generate(nodesToClear: {x: number, y: number}[] = []): TileType[][] {
        // Initialize empty grid
        for (let x = 0; x < this.cols; x++) {
            this.grid[x] = [];
            for (let y = 0; y < this.rows; y++) {
                this.grid[x][y] = TileType.Grass;
            }
        }

        const scale = 0.03;

        // Generate top-left half
        for (let x = 0; x < this.cols; x++) {
            for (let y = 0; y < this.rows; y++) {
                // Mirror across the diagonal (x + y = cols)
                if (x + y <= this.cols) {
                    const nx = x * scale;
                    const ny = y * scale;
                    
                    // Layered noise (FBM)
                    let val = this.noise2D(nx, ny) * 1.0 + 
                              this.noise2D(nx * 2, ny * 2) * 0.5 + 
                              this.noise2D(nx * 4, ny * 4) * 0.25;
                    val = val / 1.75; // Normalize to approx -1 to 1

                    if (val > 0.3) {
                        this.grid[x][y] = TileType.Water;
                    } else if (val > 0.1) {
                        this.grid[x][y] = TileType.Dirt;
                    } else {
                        this.grid[x][y] = TileType.Grass;
                    }
                } else {
                    // Mirroring
                    const mirrorX = this.cols - 1 - y;
                    const mirrorY = this.rows - 1 - x;
                    this.grid[x][y] = this.grid[mirrorX][mirrorY];
                }
            }
        }

        this.carvePath();
        this.clearBases();
        this.clearNodes(nodesToClear);

        return this.grid;
    }

    private clearNodes(nodes: {x: number, y: number}[]) {
        for (const n of nodes) {
            const col = Math.floor(n.x / 20);
            const row = Math.floor(n.y / 20);
            const radius = 6;
            for (let x = Math.max(0, col - radius); x <= Math.min(this.cols - 1, col + radius); x++) {
                for (let y = Math.max(0, row - radius); y <= Math.min(this.rows - 1, row + radius); y++) {
                    if (Math.hypot(x - col, y - row) <= radius) {
                        this.grid[x][y] = TileType.Grass;
                    }
                }
            }
        }
    }

    private carvePath() {
        // Carve a dirt path from (0,0) to (cols, rows)
        for (let x = 0; x < this.cols; x++) {
            for (let y = 0; y < this.rows; y++) {
                const dist = Math.abs(x - y);
                if (dist < 4) {
                    this.grid[x][y] = TileType.Dirt;
                }
                if (dist >= 4 && dist < 7 && simulationRandom() > 0.5) {
                    this.grid[x][y] = TileType.Dirt;
                }
            }
        }
    }

    private clearBases() {
        // Clear area around top-left base (player)
        for (let x = 0; x < 20; x++) {
            for (let y = 0; y < 20; y++) {
                this.grid[x][y] = TileType.Grass;
            }
        }
        
        // Clear area around bottom-right base (enemy)
        for (let x = this.cols - 20; x < this.cols; x++) {
            for (let y = this.rows - 20; y < this.rows; y++) {
                this.grid[x][y] = TileType.Grass;
            }
        }
    }

    public generateArchipelago(nodesToClear: {x: number, y: number}[] = []): TileType[][] {
        // 1. Fill entire world with Ocean Water
        for (let x = 0; x < this.cols; x++) {
            this.grid[x] = [];
            for (let y = 0; y < this.rows; y++) {
                this.grid[x][y] = TileType.Water;
            }
        }

        // Island definitions: { cx, cy, radius, innerLagoon? }
        const islands = [
            { cx: Math.floor(this.cols * 0.22), cy: Math.floor(this.rows * 0.78), r: 24, isBase: true }, // Southwest Player Island
            { cx: Math.floor(this.cols * 0.78), cy: Math.floor(this.rows * 0.22), r: 26, isBase: true }, // Northeast Enemy Island
            { cx: Math.floor(this.cols * 0.50), cy: Math.floor(this.rows * 0.50), r: 16, lagoon: 5 },    // Central Pirate / Kraken Atoll
            { cx: Math.floor(this.cols * 0.25), cy: Math.floor(this.rows * 0.28), r: 13 },               // Northwest Resource Islet
            { cx: Math.floor(this.cols * 0.75), cy: Math.floor(this.rows * 0.72), r: 13 }                // Southeast Expansion Islet
        ];

        const scale = 0.08;

        for (let x = 0; x < this.cols; x++) {
            for (let y = 0; y < this.rows; y++) {
                const noise = (this.noise2D(x * scale, y * scale) + 1) * 0.5; // 0 to 1
                
                for (const isle of islands) {
                    const dist = Math.hypot(x - isle.cx, y - isle.cy);
                    const perturbedR = isle.r + (noise - 0.5) * 6;

                    if (dist <= perturbedR) {
                        // Check lagoon hole in central atoll
                        if (isle.lagoon && dist <= isle.lagoon) {
                            this.grid[x][y] = TileType.Water;
                            break;
                        }

                        // Beach shoreline vs inland
                        if (dist >= perturbedR - 3.5) {
                            this.grid[x][y] = TileType.Sand;
                        } else {
                            // Inland terrain
                            if (noise > 0.65) {
                                this.grid[x][y] = TileType.Dirt;
                            } else {
                                this.grid[x][y] = TileType.Grass;
                            }
                        }
                        break;
                    }
                }
            }
        }

        this.clearNodes(nodesToClear);
        return this.grid;
    }
}
