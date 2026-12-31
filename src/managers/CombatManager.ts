import { CombatTacticalFacade } from './combat/CombatTacticalFacade';
export {
    CombatSubsystemContainer,
    classifyCombatUnitArchetype,
    describeCombatEntityStats,
    computeCombatPowerRating,
    type CombatArchetype,
    type CombatEntityStatsSummary,
} from './combat/CombatSubsystems';
export { CombatSpawningFacade } from './combat/CombatSpawningFacade';
export { CombatTacticalFacade } from './combat/CombatTacticalFacade';

/**
 * Public CombatManager facade preserving 100% signature compatibility across
 * subsystems, spawning delegators, and tactical ability/diplomacy operations.
 */
export class CombatManager extends CombatTacticalFacade {}
