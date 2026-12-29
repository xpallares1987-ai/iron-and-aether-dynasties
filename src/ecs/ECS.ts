import { Masks, MAX_ENTITIES, AutoCastState, TacticalMicroState, ActiveEntities } from './Components';
import { resetEntityColumns } from './componentColumns';
import { resetUnitAbilityState } from '../combat/UnitAbilities';

export class ECS {
    private nextEntityId = 0;
    private readonly freeIds = new Int32Array(MAX_ENTITIES);
    private freeCount = 0;
    // Bumped every time an ID is handed out, so state keyed by entity ID (production
    // queues, for instance) can tell a recycled ID from the entity it was stored for.
    private readonly generations = new Uint32Array(MAX_ENTITIES);

    createEntity(mask: number): number {
        let id = -1;
        if (this.freeCount > 0) {
            id = this.freeIds[--this.freeCount];
        } else {
            if (this.nextEntityId >= MAX_ENTITIES) {
                console.warn("Max entities reached");
                return -1;
            }
            id = this.nextEntityId++;
        }
        
        // A recycled ID must not inherit any component data from its previous owner.
        resetEntityColumns(id);
        this.generations[id]++;
        Masks[id] = mask;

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
            resetUnitAbilityState(id);
            if (this.freeCount < MAX_ENTITIES) {
                this.freeIds[this.freeCount++] = id;
            }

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
        Masks.fill(0);
        AutoCastState.flags.fill(0);
        TacticalMicroState.fallbackTimer.fill(0);
        TacticalMicroState.kiteTimer.fill(0);
        TacticalMicroState.targetEntity.fill(-1);
        resetUnitAbilityState();
        ActiveEntities.indices.fill(-1);
        ActiveEntities.count = 0;
        this.nextEntityId = 0;
        this.freeCount = 0;
        this.generations.fill(0);
    }

    /** How many times `id` has been handed out; changes whenever the ID is recycled. */
    getGeneration(id: number): number {
        return this.generations[id];
    }
}
