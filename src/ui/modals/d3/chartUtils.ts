/**
 * Shared DOM/SVG helpers, formatting utilities, and visual tokens
 * for the D3.js post-match analytics chart modules.
 * All DOM/SVG construction uses namespace APIs (zero innerHTML sinks).
 */
import type { HighlightCategory } from '../../../core/BattleHighlights';
import { applyStyleDeclarations } from '../../dom';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const COLOR_PLAYER = '#38bdf8';
export const COLOR_OPPONENT = '#f87171';
export const COLOR_HEAL_PLAYER = '#34d399';
export const COLOR_HEAL_OPPONENT = '#f59e0b';

export type ResourceKey = 'gold' | 'wood' | 'stone' | 'food';

export interface ResourceMeta {
    key: ResourceKey;
    label: string;
    color: string;
    fillOpacity: number;
}

export const RESOURCE_META: readonly ResourceMeta[] = [
    { key: 'gold', label: 'Gold', color: '#facc15', fillOpacity: 0.72 },
    { key: 'wood', label: 'Wood', color: '#4ade80', fillOpacity: 0.68 },
    { key: 'stone', label: 'Stone', color: '#94a3b8', fillOpacity: 0.66 },
    { key: 'food', label: 'Food', color: '#fb923c', fillOpacity: 0.68 },
];

export function formatClock(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function formatCompact(n: number): string {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `${Math.round(n / 1000)}k`;
    if (abs >= 1_000) return `${(n / 1000).toFixed(1)}k`;
    return `${Math.round(n)}`;
}

export function categoryColor(cat: HighlightCategory): string {
    switch (cat) {
        case 'hero': return '#f59e0b';
        case 'objective': return '#fbbf24';
        case 'siege': return '#fb7185';
        case 'combat': return '#f87171';
        case 'economy': return '#34d399';
        default: return '#38bdf8';
    }
}

export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    style?: string,
    text?: string,
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (style) applyStyleDeclarations(node, style);
    if (text !== undefined) node.textContent = text;
    return node;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
    }
    return node;
}
