/**
 * Barrel facade for D3.js Post-Match Analytics Charts.
 * Re-exports the focused chart modules to preserve 100% import compatibility.
 */
export type { ResourceKey } from './d3/chartUtils';
export {
    extractDamageSeries,
    buildD3DamageChart,
    type DamageChartMode,
    type DamageTimelinePoint,
} from './d3/DamageHealingChart';
export {
    extractResourceTimeline,
    buildD3ResourceCollectionChart,
    type ResourceChartMode,
    type ResourceTimelinePoint,
} from './d3/ResourceCollectionChart';
export {
    formatSectorCoord,
    extractCombatHeatmapData,
    buildD3CombatHeatmap,
    type HeatmapMetric,
    type HeatmapScope,
} from './d3/CombatHeatmapChart';
