import { computeFormationOffsets, FORMATION_DEFS, type FormationType } from './Formations';

/** Minimum world-pixel right-click drag distance before switching from instant move to Drag-Formation orientation. */
export const DRAG_FORMATION_THRESHOLD_PX = 24;

export interface DragFormationState {
    active: boolean;
    anchorX: number;
    anchorY: number;
    currentX: number;
    currentY: number;
    queue: boolean;
    isAttackMove: boolean;
    entityIds: number[];
}

export interface DragFormationSlot {
    entityId: number;
    x: number;
    y: number;
    unitType: number;
}

export interface DragFormationPreview {
    isDragged: boolean;
    anchorX: number;
    anchorY: number;
    currentX: number;
    currentY: number;
    dragDistance: number;
    facingAngle: number;
    dominantFormation: FormationType;
    formationName: string;
    formationColor: number;
    slots: DragFormationSlot[];
}

/**
 * Picks the most common FormationType among the selected mobile entities (defaulting to 0 = Line).
 */
export function detectDominantFormation(
    entityIds: readonly number[],
    getFormationType: (id: number) => number,
): FormationType {
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < entityIds.length; i++) {
        const f = getFormationType(entityIds[i]);
        if (f >= 0 && f < 6) counts[f]++;
    }
    let dominant: FormationType = 0;
    let best = -1;
    for (let f = 0; f < 6; f++) {
        if (counts[f] > best) {
            best = counts[f];
            dominant = f as FormationType;
        }
    }
    return dominant;
}

export function getFormationPreviewColor(formation: FormationType): number {
    switch (formation) {
        case 1: return 0xf59e0b; // Wedge (Amber)
        case 2: return 0x38bdf8; // Shield Wall (Sky)
        case 3: return 0x22d3ee; // Phalanx (Cyan)
        case 4: return 0x34d399; // Skirmish (Emerald)
        case 5: return 0xfbbf24; // Square (Gold)
        default: return 0x60a5fa; // Line (Blue)
    }
}

/**
 * Computes live world-space ghost slots and facing vector for a right-click Drag-Formation gesture.
 */
export function computeDragFormationPreview(
    state: DragFormationState,
    getFormationType: (id: number) => number,
    getUnitType: (id: number) => number,
): DragFormationPreview {
    const dx = state.currentX - state.anchorX;
    const dy = state.currentY - state.anchorY;
    const dragDistance = Math.hypot(dx, dy);
    const isDragged = state.active && dragDistance >= DRAG_FORMATION_THRESHOLD_PX && state.entityIds.length > 0;
    const facingAngle = dragDistance > 1 ? Math.atan2(dy, dx) : 0;
    const dominantFormation = detectDominantFormation(state.entityIds, getFormationType);
    const formationColor = state.isAttackMove ? 0xf43f5e : getFormationPreviewColor(dominantFormation);

    const slots: DragFormationSlot[] = [];
    if (isDragged) {
        const offsets = computeFormationOffsets(state.entityIds, dominantFormation, facingAngle, getUnitType);
        for (let i = 0; i < offsets.length; i++) {
            const off = offsets[i];
            slots.push({
                entityId: off.entityId,
                x: state.anchorX + off.offsetX,
                y: state.anchorY + off.offsetY,
                unitType: getUnitType(off.entityId),
            });
        }
    }

    return {
        isDragged,
        anchorX: state.anchorX,
        anchorY: state.anchorY,
        currentX: state.currentX,
        currentY: state.currentY,
        dragDistance,
        facingAngle,
        dominantFormation,
        formationName: FORMATION_DEFS[dominantFormation]?.name ?? 'Line',
        formationColor,
        slots,
    };
}
