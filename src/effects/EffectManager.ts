import { simulationRandom } from '../core/DeterministicRandom';
import * as PIXI from 'pixi.js';
import type { Game } from '../Game';

export interface Shockwave {
    x: number;
    y: number;
    radius: number;
    maxRadius: number;
    color: number;
    width: number;
    life: number;
    maxLife: number;
    fillAlpha?: number;
}

export interface LightningArc {
    points: { x: number; y: number }[];
    branches: { x1: number; y1: number; x2: number; y2: number }[];
    color: number;
    coreColor: number;
    width: number;
    life: number;
    maxLife: number;
}

export interface LightBeam {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: number;
    coreColor: number;
    width: number;
    life: number;
    maxLife: number;
}

export interface MagicRune {
    x: number;
    y: number;
    radius: number;
    color: number;
    life: number;
    maxLife: number;
    rotation: number;
    rotationSpeed: number;
    runeType: 'circle' | 'star' | 'cross' | 'skull' | 'frost' | 'nature';
}

export interface GroundAreaEffect {
    x: number;
    y: number;
    radius: number;
    type: 'Blizzard' | 'DeathAndDecay' | 'EntanglingRoots' | 'MeteorCrater' | 'HolyConsecration';
    color: number;
    timer: number;
    maxTimer: number;
    spawnTimer: number;
}

export interface SpellProjectile {
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    speed: number;
    color: number;
    trailColor: number;
    size: number;
    life: number;
    onHit: () => void;
}

export interface VisualParticle {
    x: number;
    y: number;
    color: number;
    size: number;
    life: number;
    maxLife: number;
    vx: number;
    vy: number;
}

export type ParticleSink = (x: number, y: number, color: number, size: number, life: number, vx: number, vy: number) => boolean;

export class EffectManager {
    public game: Game;
    public shockwaves: Shockwave[] = [];
    public lightningArcs: LightningArc[] = [];
    public beams: LightBeam[] = [];
    public magicRunes: MagicRune[] = [];
    public groundEffects: GroundAreaEffect[] = [];
    public spellProjectiles: SpellProjectile[] = [];
    public particles: VisualParticle[] = [];
    public maxParticles: number = 800;

    constructor(game: Game) {
        this.game = game;
    }

    public reset() {
        this.shockwaves = [];
        this.lightningArcs = [];
        this.beams = [];
        this.magicRunes = [];
        this.groundEffects = [];
        this.spellProjectiles = [];
        this.particles = [];
    }

    /**
     * Optional 3D particle sink. When set and it returns true, the particle is drawn by the
     * 3D renderer instead of the 2D Pixi pool (the 2D path stays as the fallback).
     */
    public sink3D: ParticleSink | null = null;

    public spawnParticle(x: number, y: number, color: number, size: number, life: number, vx: number, vy: number) {
        if (this.sink3D && this.sink3D(x, y, color, size, life, vx, vy)) return;
        if (this.particles.length >= this.maxParticles) {
            this.particles.shift();
        }
        this.particles.push({
            x,
            y,
            color,
            size,
            life,
            maxLife: life,
            vx,
            vy
        });
    }

    public addShockwave(x: number, y: number, maxRadius: number, color: number, duration: number = 0.5, width: number = 4, fillAlpha: number = 0.2) {
        this.shockwaves.push({
            x,
            y,
            radius: 0,
            maxRadius,
            color,
            width,
            life: duration,
            maxLife: duration,
            fillAlpha
        });
    }

    public addLightningArc(fromX: number, fromY: number, toX: number, toY: number, color: number = 0x38bdf8, coreColor: number = 0xffffff, duration: number = 0.25) {
        const dist = Math.hypot(toX - fromX, toY - fromY);
        const steps = Math.max(3, Math.floor(dist / 25));
        const points: { x: number; y: number }[] = [{ x: fromX, y: fromY }];
        const branches: { x1: number; y1: number; x2: number; y2: number }[] = [];

        const nx = -(toY - fromY) / (dist || 1);
        const ny = (toX - fromX) / (dist || 1);

        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const jitter = (simulationRandom() - 0.5) * 30;
            const px = fromX + (toX - fromX) * t + nx * jitter;
            const py = fromY + (toY - fromY) * t + ny * jitter;
            points.push({ x: px, y: py });

            // Random side branch
            if (simulationRandom() < 0.4) {
                const bAngle = simulationRandom() * Math.PI * 2;
                const bLen = 15 + simulationRandom() * 25;
                branches.push({
                    x1: px,
                    y1: py,
                    x2: px + Math.cos(bAngle) * bLen,
                    y2: py + Math.sin(bAngle) * bLen
                });
            }
        }
        points.push({ x: toX, y: toY });

        this.lightningArcs.push({
            points,
            branches,
            color,
            coreColor,
            width: 3.5,
            life: duration,
            maxLife: duration
        });
    }

    public addChainLightning(chain: { x: number; y: number }[], color: number = 0x38bdf8) {
        for (let i = 0; i < chain.length - 1; i++) {
            this.addLightningArc(chain[i].x, chain[i].y, chain[i + 1].x, chain[i + 1].y, color, 0xffffff, 0.3);
        }
    }

    public addBeam(x1: number, y1: number, x2: number, y2: number, color: number, coreColor: number = 0xffffff, duration: number = 0.5, width: number = 20) {
        this.beams.push({
            x1,
            y1,
            x2,
            y2,
            color,
            coreColor,
            width,
            life: duration,
            maxLife: duration
        });
    }

    public addMagicRune(x: number, y: number, radius: number, color: number, runeType: MagicRune['runeType'] = 'circle', duration: number = 1.0) {
        this.magicRunes.push({
            x,
            y,
            radius,
            color,
            life: duration,
            maxLife: duration,
            rotation: 0,
            rotationSpeed: (simulationRandom() - 0.5) * 3,
            runeType
        });
    }

    public addGroundEffect(x: number, y: number, radius: number, type: GroundAreaEffect['type'], duration: number = 3.0, color: number = 0x00d2ff) {
        this.groundEffects.push({
            x,
            y,
            radius,
            type,
            color,
            timer: duration,
            maxTimer: duration,
            spawnTimer: 0
        });
    }

    public addSpellProjectile(x: number, y: number, targetX: number, targetY: number, speed: number, color: number, trailColor: number, size: number, onHit: () => void) {
        this.spellProjectiles.push({
            x,
            y,
            targetX,
            targetY,
            speed,
            color,
            trailColor,
            size,
            life: 5.0,
            onHit
        });
    }

    public update(dt: number) {
        // Shockwaves
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const sw = this.shockwaves[i];
            sw.life -= dt;
            const progress = 1 - (sw.life / sw.maxLife);
            sw.radius = sw.maxRadius * Math.sin(progress * Math.PI * 0.5);
            if (sw.life <= 0) this.shockwaves.splice(i, 1);
        }

        // Lightning Arcs
        for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
            const la = this.lightningArcs[i];
            la.life -= dt;
            if (la.life <= 0) this.lightningArcs.splice(i, 1);
        }

        // Beams
        for (let i = this.beams.length - 1; i >= 0; i--) {
            const b = this.beams[i];
            b.life -= dt;
            if (b.life <= 0) this.beams.splice(i, 1);
        }

        // Magic Runes
        for (let i = this.magicRunes.length - 1; i >= 0; i--) {
            const r = this.magicRunes[i];
            r.life -= dt;
            r.rotation += r.rotationSpeed * dt;
            if (r.life <= 0) this.magicRunes.splice(i, 1);
        }

        // Ground Area Effects
        for (let i = this.groundEffects.length - 1; i >= 0; i--) {
            const g = this.groundEffects[i];
            g.timer -= dt;
            g.spawnTimer += dt;

            // Periodic particle generation per effect type
            if (g.type === 'Blizzard' && g.spawnTimer >= 0.05) {
                g.spawnTimer = 0;
                for (let k = 0; k < 3; k++) {
                    const angle = simulationRandom() * Math.PI * 2;
                    const r = Math.sqrt(simulationRandom()) * g.radius;
                    const px = g.x + Math.cos(angle) * r;
                    const py = g.y + Math.sin(angle) * r;
                    this.game.combatManager.spawnParticle(px + 40, py - 80, 0xbae6fd, 3, 0.4, -100, 200);
                    this.game.combatManager.spawnParticle(px, py, 0x38bdf8, 2, 0.6, (simulationRandom() - 0.5) * 30, (simulationRandom() - 0.5) * 30);
                }
            } else if (g.type === 'DeathAndDecay' && g.spawnTimer >= 0.08) {
                g.spawnTimer = 0;
                for (let k = 0; k < 3; k++) {
                    const angle = simulationRandom() * Math.PI * 2;
                    const r = Math.sqrt(simulationRandom()) * g.radius;
                    const px = g.x + Math.cos(angle) * r;
                    const py = g.y + Math.sin(angle) * r;
                    const soulColor = simulationRandom() < 0.6 ? 0x9333ea : 0x22c55e;
                    this.game.combatManager.spawnParticle(px, py, soulColor, 3.5, 0.8, (simulationRandom() - 0.5) * 40, -40 - simulationRandom() * 50);
                }
            } else if (g.type === 'EntanglingRoots' && g.spawnTimer >= 0.1) {
                g.spawnTimer = 0;
                const angle = simulationRandom() * Math.PI * 2;
                const r = Math.sqrt(simulationRandom()) * g.radius;
                this.game.combatManager.spawnParticle(g.x + Math.cos(angle) * r, g.y + Math.sin(angle) * r, 0x15803d, 3, 0.5, (simulationRandom() - 0.5) * 20, -20);
            } else if (g.type === 'MeteorCrater' && g.spawnTimer >= 0.08) {
                g.spawnTimer = 0;
                const angle = simulationRandom() * Math.PI * 2;
                const r = Math.sqrt(simulationRandom()) * g.radius;
                this.game.combatManager.spawnParticle(g.x + Math.cos(angle) * r, g.y + Math.sin(angle) * r, 0xf97316, 2.5, 0.7, (simulationRandom() - 0.5) * 30, -30 - simulationRandom() * 40);
            }

            if (g.timer <= 0) this.groundEffects.splice(i, 1);
        }

        // Spell Projectiles
        for (let i = this.spellProjectiles.length - 1; i >= 0; i--) {
            const p = this.spellProjectiles[i];
            p.life -= dt;
            const dx = p.targetX - p.x;
            const dy = p.targetY - p.y;
            const dist = Math.hypot(dx, dy);
            const moveStep = p.speed * dt;

            if (dist <= moveStep || p.life <= 0) {
                p.onHit();
                this.spellProjectiles.splice(i, 1);
            } else {
                p.x += (dx / dist) * moveStep;
                p.y += (dy / dist) * moveStep;
                // Emit trailing particles
                this.spawnParticle(p.x, p.y, p.trailColor, p.size * 0.8, 0.3, (simulationRandom() - 0.5) * 40, (simulationRandom() - 0.5) * 40);
            }
        }

        // 7. Visual Particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            if (p.life <= 0) {
                this.particles.splice(i, 1);
            }
        }
    }

    public render(g: PIXI.Graphics, viewLeft: number, viewTop: number, viewRight: number, viewBottom: number) {
        // 1. Persistent Ground Spell Areas
        for (const ge of this.groundEffects) {
            if (ge.x + ge.radius < viewLeft || ge.x - ge.radius > viewRight || ge.y + ge.radius < viewTop || ge.y - ge.radius > viewBottom) continue;
            const alpha = Math.min(1, ge.timer / ge.maxTimer);

            if (ge.type === 'Blizzard') {
                g.circle(ge.x, ge.y, ge.radius).fill({ color: 0x0284c7, alpha: 0.18 * alpha });
                g.circle(ge.x, ge.y, ge.radius).stroke({ color: 0x38bdf8, width: 2, alpha: 0.6 * alpha });
                g.circle(ge.x, ge.y, ge.radius * 0.5).stroke({ color: 0xbae6fd, width: 1, alpha: 0.3 * alpha });
            } else if (ge.type === 'DeathAndDecay') {
                g.circle(ge.x, ge.y, ge.radius).fill({ color: 0x581c87, alpha: 0.25 * alpha });
                g.circle(ge.x, ge.y, ge.radius).stroke({ color: 0xa855f7, width: 2.5, alpha: 0.7 * alpha });
                g.circle(ge.x, ge.y, ge.radius * 0.6).stroke({ color: 0x22c55e, width: 1.5, alpha: 0.4 * alpha });
            } else if (ge.type === 'MeteorCrater') {
                g.circle(ge.x, ge.y, ge.radius).fill({ color: 0x991b1b, alpha: 0.3 * alpha });
                g.circle(ge.x, ge.y, ge.radius).stroke({ color: 0xf97316, width: 3, alpha: 0.8 * alpha });
            } else if (ge.type === 'EntanglingRoots') {
                g.circle(ge.x, ge.y, ge.radius).fill({ color: 0x14532d, alpha: 0.2 * alpha });
                g.circle(ge.x, ge.y, ge.radius).stroke({ color: 0x22c55e, width: 2, alpha: 0.6 * alpha });
            }
        }

        // 2. Magic Runes
        for (const mr of this.magicRunes) {
            if (mr.x + mr.radius < viewLeft || mr.x - mr.radius > viewRight || mr.y + mr.radius < viewTop || mr.y - mr.radius > viewBottom) continue;
            const alpha = mr.life / mr.maxLife;

            // Outer ring
            g.circle(mr.x, mr.y, mr.radius).stroke({ color: mr.color, width: 2, alpha: alpha * 0.8 });
            g.circle(mr.x, mr.y, mr.radius * 0.75).stroke({ color: mr.color, width: 1, alpha: alpha * 0.5 });

            // Rotating geometric spokes
            const sides = 6;
            for (let s = 0; s < sides; s++) {
                const a = mr.rotation + (s * Math.PI * 2) / sides;
                const x1 = mr.x + Math.cos(a) * (mr.radius * 0.25);
                const y1 = mr.y + Math.sin(a) * (mr.radius * 0.25);
                const x2 = mr.x + Math.cos(a) * mr.radius;
                const y2 = mr.y + Math.sin(a) * mr.radius;
                g.moveTo(x1, y1).lineTo(x2, y2).stroke({ color: mr.color, width: 1.5, alpha: alpha * 0.7 });
            }
        }

        // 3. Shockwaves
        for (const sw of this.shockwaves) {
            if (sw.x + sw.radius < viewLeft || sw.x - sw.radius > viewRight || sw.y + sw.radius < viewTop || sw.y - sw.radius > viewBottom) continue;
            const alpha = sw.life / sw.maxLife;

            if (sw.fillAlpha) {
                g.circle(sw.x, sw.y, sw.radius).fill({ color: sw.color, alpha: sw.fillAlpha * alpha });
            }
            g.circle(sw.x, sw.y, sw.radius).stroke({ color: sw.color, width: Math.max(1, sw.width * alpha), alpha });
        }

        // 4. Light Beams
        for (const b of this.beams) {
            const alpha = b.life / b.maxLife;
            // Outer radiant beam
            g.moveTo(b.x1, b.y1).lineTo(b.x2, b.y2).stroke({
                color: b.color,
                width: b.width * alpha,
                alpha: alpha * 0.6,
                cap: 'round'
            });
            // Core white beam
            g.moveTo(b.x1, b.y1).lineTo(b.x2, b.y2).stroke({
                color: b.coreColor,
                width: b.width * 0.35 * alpha,
                alpha: alpha * 0.95,
                cap: 'round'
            });
        }

        // 5. Lightning Arcs
        for (const la of this.lightningArcs) {
            const alpha = la.life / la.maxLife;
            if (la.points.length < 2) continue;

            // Outer electric glow
            g.moveTo(la.points[0].x, la.points[0].y);
            for (let i = 1; i < la.points.length; i++) {
                g.lineTo(la.points[i].x, la.points[i].y);
            }
            g.stroke({ color: la.color, width: la.width * alpha, alpha: alpha * 0.8, cap: 'round', join: 'bevel' });

            // Core electric channel
            g.moveTo(la.points[0].x, la.points[0].y);
            for (let i = 1; i < la.points.length; i++) {
                g.lineTo(la.points[i].x, la.points[i].y);
            }
            g.stroke({ color: la.coreColor, width: la.width * 0.4 * alpha, alpha, cap: 'round' });

            // Side branches
            for (const br of la.branches) {
                g.moveTo(br.x1, br.y1).lineTo(br.x2, br.y2).stroke({
                    color: la.color,
                    width: la.width * 0.5 * alpha,
                    alpha: alpha * 0.7,
                    cap: 'round'
                });
            }
        }

        // 6. Spell Projectiles
        for (const sp of this.spellProjectiles) {
            g.circle(sp.x, sp.y, sp.size).fill({ color: sp.color, alpha: 0.9 });
            g.circle(sp.x, sp.y, sp.size * 0.5).fill({ color: 0xffffff, alpha: 1.0 });
        }

        // 7. Visual Particles
        for (const p of this.particles) {
            if (p.x < viewLeft - 20 || p.x > viewRight + 20 || p.y < viewTop - 20 || p.y > viewBottom + 20) continue;
            const alpha = p.life / p.maxLife;
            g.rect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size).fill({ color: p.color, alpha });
        }
    }
}
