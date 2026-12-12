import * as THREE from 'three';
import type { Affine2D } from '../core/CameraView';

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
    /** Screen rise per unit of height for the current tilt (>= k). */
    public kEffective: number;
    private mapW = 4000;
    private mapH = 4000;
    private readonly maxModelHeight = 260;

    constructor(k = 0.8) {
        super(-1, 1, 1, -1, 0.1, 10);
        this.k = k;
        this.kEffective = k;
        this.matrixAutoUpdate = false;
        this.matrixWorldAutoUpdate = false;
        this.matrix.identity();
        this.matrixWorld.identity();
        this.matrixWorldInverse.identity();
    }

    /** Map size in world pixels; the depth range is derived from it for any yaw. */
    public setMapSize(mapWidthPx: number, mapHeightPx: number) {
        this.mapW = mapWidthPx;
        this.mapH = mapHeightPx;
    }

    /**
     * Rebuilds the projection from the Pixi world container transform (identity rig).
     * posX/posY: worldContainer.position (camera + shake), scale: worldContainer.scale.
     */
    public syncFromPixi(posX: number, posY: number, scale: number, viewW: number, viewH: number) {
        this.syncFromAffine({ a: scale, b: 0, c: 0, d: scale, tx: posX, ty: posY }, scale, 0, 1, viewW, viewH);
    }

    /**
     * Rebuilds the projection from the ground->screen affine matrix shared with Pixi.
     * `yaw`/`tilt` come from the camera rig; a lower tilt (flatter view) makes height
     * rise faster on screen so models keep their volume.
     */
    public syncFromAffine(m: Affine2D, scale: number, yaw: number, tilt: number, viewW: number, viewH: number) {
        const hW = viewW / 2, hH = viewH / 2;
        const kEff = this.k + (1 - tilt) * 0.6;
        this.kEffective = kEff;
        // Depth "s = h + kEff * (ground distance towards the bottom of the screen)":
        // larger s is nearer to the viewer.
        const gx = Math.sin(yaw), gz = Math.cos(yaw);
        let lo = Infinity, hi = -Infinity;
        for (const cx of [-200, this.mapW + 200]) for (const cz of [-200, this.mapH + 200]) {
            const v = kEff * (gx * cx + gz * cz);
            if (v < lo) lo = v;
            if (v > hi) hi = v;
        }
        const sMin = lo - 60;
        const R = hi + this.maxModelHeight - sMin;

        // Row-major arguments.
        this.projectionMatrix.set(
            m.a / hW, 0, m.c / hW, (m.tx - hW) / hW,
            -m.b / hH, (scale * kEff) / hH, -m.d / hH, (hH - m.ty) / hH,
            (-2 * kEff * gx) / R, -2 / R, (-2 * kEff * gz) / R, 1 + (2 * sMin) / R,
            0, 0, 0, 1,
        );
        this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
    }

    // The projection is driven entirely by syncFromPixi.
    public override updateProjectionMatrix(): void { /* no-op */ }
}
