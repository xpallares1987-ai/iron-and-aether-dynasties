/**
 * Shared screen <-> world mapping for the RTS camera.
 *
 * The logical camera stays `{ x, y, scale }` (what every "centre the view on X" call already
 * writes): the view centre in world space is `((W/2 - x) / scale, (H/2 - y) / scale)`.
 * On top of it a `CameraRig` adds a yaw rotation and a tilt (ground foreshortening) around that
 * centre. The ground plane is still mapped to the screen by one affine transform, so the Pixi
 * world container can use the exact same matrix as the 3D camera and every 2D overlay
 * (selection box, fog, placement ghosts) stays glued to the 3D ground.
 *
 * With the identity rig the mapping is exactly the classic `screen = world * scale + camera`.
 */

export interface CameraState { x: number; y: number; scale: number }

export interface CameraRig {
    /** Rotation around the view centre, radians. Positive turns the world clockwise on screen. */
    yaw: number;
    /** Ground foreshortening along screen Y: 1 = classic top-down, smaller = flatter view. */
    tilt: number;
}

/** Screen = (a*x + c*y + tx, b*x + d*y + ty) — same layout as a Pixi Matrix. */
export interface Affine2D { a: number; b: number; c: number; d: number; tx: number; ty: number }

export interface WorldBounds { minX: number; minY: number; maxX: number; maxY: number }

export const MIN_TILT = 0.55;
export const MAX_TILT = 1;

export const IDENTITY_RIG: Readonly<CameraRig> = Object.freeze({ yaw: 0, tilt: 1 });

export function isIdentityRig(rig: CameraRig): boolean {
    return Math.abs(rig.yaw) < 1e-6 && Math.abs(rig.tilt - 1) < 1e-6;
}

export function clampTilt(t: number): number {
    return Math.max(MIN_TILT, Math.min(MAX_TILT, t));
}

/** Wraps an angle into (-PI, PI]. */
export function wrapYaw(a: number): number {
    const TWO_PI = Math.PI * 2;
    let r = a % TWO_PI;
    if (r <= -Math.PI) r += TWO_PI;
    else if (r > Math.PI) r -= TWO_PI;
    return r;
}

/**
 * Linear transform (no translation) that cancels the rig's yaw and tilt for a child of the
 * world container: billboards (health bars, badges, floating text) drawn with it stay upright
 * and undistorted on screen while still scaling with the camera zoom.
 */
export function uprightMatrix(rig: CameraRig, out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }): Affine2D {
    const cos = Math.cos(rig.yaw), sin = Math.sin(rig.yaw);
    const t = rig.tilt || 1;
    out.a = cos; out.b = -sin; out.c = sin / t; out.d = cos / t;
    out.tx = 0; out.ty = 0;
    return out;
}

export function viewCenter(cam: CameraState, vw: number, vh: number): { x: number; y: number } {
    const s = cam.scale || 1;
    return { x: (vw / 2 - cam.x) / s, y: (vh / 2 - cam.y) / s };
}

/** World (ground) -> screen affine matrix. Optional shake is a screen-space offset. */
export function worldToScreenMatrix(cam: CameraState, rig: CameraRig, vw: number, vh: number,
    shakeX = 0, shakeY = 0, out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }): Affine2D {
    const s = cam.scale || 1;
    const cos = Math.cos(rig.yaw), sin = Math.sin(rig.yaw);
    const t = rig.tilt;
    const a = s * cos, c = -s * sin, b = s * t * sin, d = s * t * cos;
    const cx = (vw / 2 - cam.x) / s, cy = (vh / 2 - cam.y) / s;
    out.a = a; out.b = b; out.c = c; out.d = d;
    out.tx = vw / 2 - (a * cx + c * cy) + shakeX;
    out.ty = vh / 2 - (b * cx + d * cy) + shakeY;
    return out;
}

export function worldToScreen(cam: CameraState, rig: CameraRig, wx: number, wy: number, vw: number, vh: number,
    out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
    const m = worldToScreenMatrix(cam, rig, vw, vh);
    out.x = m.a * wx + m.c * wy + m.tx;
    out.y = m.b * wx + m.d * wy + m.ty;
    return out;
}

export function screenToWorld(cam: CameraState, rig: CameraRig, sx: number, sy: number, vw: number, vh: number,
    out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
    const m = worldToScreenMatrix(cam, rig, vw, vh);
    const det = m.a * m.d - m.b * m.c;
    const px = sx - m.tx, py = sy - m.ty;
    out.x = (m.d * px - m.c * py) / det;
    out.y = (-m.b * px + m.a * py) / det;
    return out;
}

/** Axis-aligned world rectangle that contains the whole screen (plus `padPx` screen pixels). */
export function viewBounds(cam: CameraState, rig: CameraRig, vw: number, vh: number, padPx = 0): WorldBounds {
    const p = { x: 0, y: 0 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const xs = [-padPx, vw + padPx], ys = [-padPx, vh + padPx];
    for (const sx of xs) for (const sy of ys) {
        screenToWorld(cam, rig, sx, sy, vw, vh, p);
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
}

/** The four world-space corners of the screen, clockwise from top-left. */
export function viewCorners(cam: CameraState, rig: CameraRig, vw: number, vh: number): Array<{ x: number; y: number }> {
    return [[0, 0], [vw, 0], [vw, vh], [0, vh]].map(([sx, sy]) => screenToWorld(cam, rig, sx, sy, vw, vh));
}

/**
 * Camera x/y after dragging the ground by a screen delta, starting from (baseX, baseY).
 * Keeps the grabbed ground point under the cursor whatever the yaw/tilt.
 */
export function pannedCamera(rig: CameraRig, baseX: number, baseY: number, dxScreen: number, dyScreen: number): { x: number; y: number } {
    // Moving the camera by Δcam shifts the view centre by -Δcam/scale in world space, which
    // moves the ground on screen by scale*A*(Δcam/scale) = A*Δcam. Solve A*Δcam = Δscreen.
    const cos = Math.cos(rig.yaw), sin = Math.sin(rig.yaw), t = rig.tilt || 1;
    // A = [[cos, -sin], [t sin, t cos]], det = t.
    const dx = (t * cos * dxScreen + sin * dyScreen) / t;
    const dy = (-t * sin * dxScreen + cos * dyScreen) / t;
    return { x: baseX + dx, y: baseY + dy };
}

/** Zooms to `newScale` keeping the ground point under screen (sx, sy) fixed. Mutates `cam`. */
export function zoomCameraAt(cam: CameraState, rig: CameraRig, sx: number, sy: number, newScale: number, vw: number, vh: number): void {
    const anchor = screenToWorld(cam, rig, sx, sy, vw, vh);
    // Inverse of the rig-only part (scale-free): p - C = A^-1 (screen - H) / scale.
    const cos = Math.cos(rig.yaw), sin = Math.sin(rig.yaw), t = rig.tilt || 1;
    const qx = sx - vw / 2, qy = sy - vh / 2;
    const ux = (t * cos * qx + sin * qy) / t;
    const uy = (-t * sin * qx + cos * qy) / t;
    const cx = anchor.x - ux / newScale;
    const cy = anchor.y - uy / newScale;
    cam.scale = newScale;
    cam.x = vw / 2 - cx * newScale;
    cam.y = vh / 2 - cy * newScale;
}
