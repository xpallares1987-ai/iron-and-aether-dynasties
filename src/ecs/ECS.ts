import { Masks, MAX_ENTITIES, AutoCastState, TacticalMicroState, ActiveEntities } from './Components';

export class ECS {
    private nextEntityId = 0;
    private freeIds: number[] = [];

    createEntity(mask: number): number {
        let id = -1;
        if (this.freeIds.length > 0) {
            id = this.freeIds.pop()!;
        } else {
            if (this.nextEntityId >= MAX_ENTITIES) {
                console.warn("Max entities reached");
                return -1;
            }
            id = this.nextEntityId++;
        }
        
        Masks[id] = mask;
        AutoCastState.flags[id] = 0;
        TacticalMicroState.fallbackTimer[id] = 0;
        TacticalMicroState.kiteTimer[id] = 0;
        TacticalMicroState.kiteDirX[id] = 0;
        TacticalMicroState.kiteDirY[id] = 0;
        TacticalMicroState.lastTacticalDecision[id] = 0;
        TacticalMicroState.targetEntity[id] = -1;

        // O(1) Dense Active Entity Insertion
        if (ActiveEntities.indices[id] === -1) {
            const idx = ActiveEntities.count;
            ActiveEntities.dense[idx] = id;
            ActiveEntities.indices[id] = idx;
            ActiveEntities.count++;
        }

        return id;
    }

    destroyEntity(id: number) {
        if (Masks[id] !== 0) {
            Masks[id] = 0;
            AutoCastState.flags[id] = 0;
            TacticalMicroState.fallbackTimer[id] = 0;
            TacticalMicroState.kiteTimer[id] = 0;
            TacticalMicroState.targetEntity[id] = -1;
            this.freeIds.push(id);

            // O(1) Swap-and-Pop Dense Active Entity Removal
            const idx = ActiveEntities.indices[id];
            if (idx !== -1) {
                const lastIdx = ActiveEntities.count - 1;
                const lastId = ActiveEntities.dense[lastIdx];
                ActiveEntities.dense[idx] = lastId;
                ActiveEntities.indices[lastId] = idx;
                ActiveEntities.indices[id] = -1;
                ActiveEntities.count--;
            }
        }
    }

    reset() {
        for (let i = 0; i < MAX_ENTITIES; i++) {
            Masks[i] = 0;
            AutoCastState.flags[i] = 0;
            TacticalMicroState.fallbackTimer[i] = 0;
            TacticalMicroState.kiteTimer[i] = 0;
            TacticalMicroState.targetEntity[i] = -1;
            ActiveEntities.indices[i] = -1;
        }
        ActiveEntities.count = 0;
        this.nextEntityId = 0;
        this.freeIds = [];
    }
}
