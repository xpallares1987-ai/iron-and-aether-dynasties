import * as THREE from 'three';

/**
 * Oblique "tilted top-down" projection that stays pixel-aligned with the 2D Pixi world.
 *
 * World axes: X = map x, Y = height above ground, Z = map y.
 * A ground point (x, 0, y) lands on exactly the same screen pixel Pixi uses for (x, y),
 * so clicks, selection boxes, health bars and fog of war keep working unchanged.
 * Height h raises a point by `k * h` world pixels on screen, which is how the 2D
 * renderer already lifts flying units (it draws them at y - z).
 */
export class ObliqueCamera extends THREE.OrthographicCamera {
    /** Screen rise per unit of height. */
    public readonly k: number;
    private depthMin = -60;
    private depthMax = 4000;

    constructor(k = 0.8) {
        super(-1, 1, 1, -1, 0.1, 10);
        this.k = k;
        this.matrixAutoUpdate = false;
        this.matrixWorldAutoUpdate = false;
        this.matrix.identity();
        this.matrixWorld.identity();
        this.matrixWorldInverse.identity();
    }

    /** Depth range in "s = h + k*z" units; must cover the whole map plus the tallest model. */
    public setDepthRange(mapHeightPx: number, maxModelHeight = 260) {
        this.depthMin = -60;
        this.depthMax = maxModelHeight + this.k * (mapHeightPx + 200);
    }

    /**
     * Rebuilds the projection from the Pixi world container transform.
     * posX/posY: worldContainer.position (camera + shake), scale: worldContainer.scale.
     */
    public syncFromPixi(posX: number, posY: number, scale: number, viewW: number, viewH: number) {
        const k = this.k;
        const halfW = viewW / 2 / scale;
        const halfH = viewH / 2 / scale;
        const cx = (viewW / 2 - posX) / scale;
        const cy = (viewH / 2 - posY) / scale;
        const R = this.depthMax - this.depthMin;
        const sMin = this.depthMin;

        // Row-major arguments.
        this.projectionMatrix.set(
            1 / halfW, 0, 0, -cx / halfW,
            0, k / halfH, -1 / halfH, cy / halfH,
            0, -2 / R, (-2 * k) / R, 1 + (2 * sMin) / R,
            0, 0, 0, 1,
        );
        this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
    }

    // The projection is driven entirely by syncFromPixi.
    public override updateProjectionMatrix(): void { /* no-op */ }
}
