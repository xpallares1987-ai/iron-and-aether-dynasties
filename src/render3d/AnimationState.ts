/**
 * CPU side of the GPU unit animation. Reads the ECS each render frame (never writes it) and
 * derives, per entity, the values the vertex shader needs:
 *   walk amount + phase (advanced by distance travelled, so feet don't slide),
 *   attack progress (an attack is detected when Combat.attackCooldown jumps up),
 *   death ghosts (a short-lived copy of a unit that was destroyed with hp <= 0).
 */

const TAU = Math.PI * 2;

/** One gait cycle (two steps) covers this many model sizes of ground. */
export const STRIDE_SIZES = 1.5;
export const GHOST_LIFETIME = 1.6;
export const MAX_GHOSTS = 384;
/** Distance (world units) above which a frame-to-frame move is a teleport or a reused id. */
const TELEPORT = 80;

export interface Ghost {
    archetype: number;
    x: number;
    h: number;
    y: number;
    yaw: number;
    size: number;
    color: number;
    seed: number;
    /** Seconds since death. */
    t: number;
}

export interface AnimSample {
    walk: number;
    phase: number;
    /** 0..1 while an attack plays, -1 otherwise. */
    attack: number;
}

export type AttackListener = (entity: number, x: number, y: number) => void;
export type DeathListener = (ghost: Ghost) => void;

export class AnimationState {
    private readonly phase: Float32Array;
    private readonly walk: Float32Array;
    private readonly attackT: Float32Array;
    private readonly attackDur: Float32Array;
    private readonly lastCd: Float32Array;
    private readonly lastX: Float32Array;
    private readonly lastY: Float32Array;
    private readonly stamp: Uint32Array;
    // Snapshot of the last drawn pose, used to spawn a ghost when the entity disappears.
    private readonly snapArch: Int16Array;
    private readonly snapH: Float32Array;
    private readonly snapYaw: Float32Array;
    private readonly snapSize: Float32Array;
    private readonly snapColor: Uint32Array;

    private frame = 1;
    private seen: Int32Array;
    private seenCount = 0;
    private prevSeen: Int32Array;
    private prevSeenCount = 0;

    readonly ghosts: Ghost[] = [];
    private ghostPool: Ghost[] = [];
    onAttack: AttackListener | null = null;
    /** Called once when a dead entity's ghost is spawned. */
    onDeath: DeathListener | null = null;

    readonly capacity: number;

    constructor(capacity: number) {
        this.capacity = capacity;
        this.phase = new Float32Array(capacity);
        this.walk = new Float32Array(capacity);
        this.attackT = new Float32Array(capacity).fill(-1);
        this.attackDur = new Float32Array(capacity).fill(0.4);
        this.lastCd = new Float32Array(capacity);
        this.lastX = new Float32Array(capacity);
        this.lastY = new Float32Array(capacity);
        this.stamp = new Uint32Array(capacity);
        this.snapArch = new Int16Array(capacity).fill(-1);
        this.snapH = new Float32Array(capacity);
        this.snapYaw = new Float32Array(capacity);
        this.snapSize = new Float32Array(capacity);
        this.snapColor = new Uint32Array(capacity);
        this.seen = new Int32Array(capacity);
        this.prevSeen = new Int32Array(capacity);
    }

    /** Start a render frame. */
    begin(dt: number) {
        this.frame++;
        const tmp = this.prevSeen; this.prevSeen = this.seen; this.seen = tmp;
        this.prevSeenCount = this.seenCount;
        this.seenCount = 0;
        for (let g = this.ghosts.length - 1; g >= 0; g--) {
            const ghost = this.ghosts[g];
            ghost.t += dt;
            if (ghost.t >= GHOST_LIFETIME) {
                this.ghosts[g] = this.ghosts[this.ghosts.length - 1];
                this.ghosts.pop();
                this.ghostPool.push(ghost);
            }
        }
    }

    /**
     * Advance one entity that is drawn this frame and return its animation sample.
     * `archetype` is any stable small integer identifying the model; a change means the id was reused.
     */
    update(i: number, archetype: number, x: number, y: number, size: number, cooldown: number, dt: number, out: AnimSample): AnimSample {
        const fresh = this.stamp[i] !== this.frame - 1 || this.snapArch[i] !== archetype;
        const dx = x - this.lastX[i], dy = y - this.lastY[i];
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (fresh || dist > TELEPORT) {
            this.phase[i] = (i * 2.399) % TAU;
            this.walk[i] = 0;
            this.attackT[i] = -1;
            this.lastCd[i] = cooldown;
        } else {
            const stride = Math.max(1, size * STRIDE_SIZES);
            this.phase[i] = (this.phase[i] + (dist / stride) * TAU) % TAU;
            const speed = dt > 0 ? dist / dt : 0;
            const target = Math.min(1, speed / Math.max(4, size * 0.6));
            this.walk[i] += (target - this.walk[i]) * Math.min(1, dt * 8);

            if (cooldown > this.lastCd[i] + 0.05) {
                this.attackT[i] = 0;
                this.attackDur[i] = Math.min(0.6, Math.max(0.22, cooldown * 0.55));
                if (this.onAttack) this.onAttack(i, x, y);
            } else if (this.attackT[i] >= 0) {
                this.attackT[i] += dt;
                if (this.attackT[i] >= this.attackDur[i]) this.attackT[i] = -1;
            }
            this.lastCd[i] = cooldown;
        }
        this.lastX[i] = x;
        this.lastY[i] = y;
        this.stamp[i] = this.frame;
        this.snapArch[i] = archetype;
        this.seen[this.seenCount++] = i;

        out.walk = this.walk[i];
        out.phase = this.phase[i];
        out.attack = this.attackT[i] >= 0 ? this.attackT[i] / this.attackDur[i] : -1;
        return out;
    }

    /** Remember how an entity was drawn this frame (for its death ghost). */
    snapshot(i: number, h: number, yaw: number, size: number, color: number) {
        this.snapH[i] = h;
        this.snapYaw[i] = yaw;
        this.snapSize[i] = size;
        this.snapColor[i] = color;
    }

    /**
     * Finish the frame: every entity drawn last frame but not this one, and that is now
     * destroyed with hp <= 0, leaves a ghost that plays the death animation.
     */
    end(isDead: (i: number) => boolean) {
        for (let n = 0; n < this.prevSeenCount; n++) {
            const i = this.prevSeen[n];
            if (this.stamp[i] === this.frame) continue;
            if (this.snapArch[i] >= 0 && isDead(i)) this.spawnGhost(i);
            this.snapArch[i] = -1;
        }
    }

    private spawnGhost(i: number) {
        let ghost: Ghost;
        if (this.ghosts.length >= MAX_GHOSTS) {
            // Recycle the oldest ghost.
            let oldest = 0;
            for (let g = 1; g < this.ghosts.length; g++) if (this.ghosts[g].t > this.ghosts[oldest].t) oldest = g;
            ghost = this.ghosts[oldest];
        } else {
            ghost = this.ghostPool.pop() ?? { archetype: 0, x: 0, h: 0, y: 0, yaw: 0, size: 0, color: 0, seed: 0, t: 0 };
            this.ghosts.push(ghost);
        }
        ghost.archetype = this.snapArch[i];
        ghost.x = this.lastX[i];
        ghost.y = this.lastY[i];
        ghost.h = this.snapH[i];
        ghost.yaw = this.snapYaw[i];
        ghost.size = this.snapSize[i];
        ghost.color = this.snapColor[i];
        ghost.seed = seedFor(i);
        ghost.t = 0;
        if (this.onDeath) this.onDeath(ghost);
    }

    clear() {
        this.ghostPool.push(...this.ghosts);
        this.ghosts.length = 0;
        this.stamp.fill(0);
        this.snapArch.fill(-1);
        this.seenCount = 0;
        this.prevSeenCount = 0;
    }
}

/** Stable 0..1 per-entity seed used to desync idle motion. */
export function seedFor(i: number): number {
    return ((i * 0.6180339887) % 1 + 1) % 1;
}
