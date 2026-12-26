# Iron & Aether: Dynasties - Developer & Agent Guidelines

## 1. Project Identity & Stack
- **Project Name**: Iron & Aether: Dynasties (`iron-and-aether-dynasties` in package.json)
- **Engine Core**: Web-based Real-Time Strategy engine using Pixi.js (v8), custom Data-Oriented Bitmask ECS, Spatial Hash Grid, and Vite.
- **Testing**: Vitest (`npm test` executes `vitest run`).
- **Production Build**: `npm run build` executes `tsc && vite build`.

## 2. Strict Compilation & Refactoring Guardrails
- **Zero Unused Locals**: TypeScript is configured with strict unused variable detection (`noUnusedLocals: true`). When extracting functions or moving logic blocks, always clean up unreferenced imports immediately.
- **Verification Requirement**: Always verify both `npm test` and `npm run build` after making modifications to core systems or managers. Never declare a refactoring batch complete without 0 compilation errors.
- **Facade Preservation**: When decomposing large managers (such as `CombatManager.ts`, `InputManager.ts`, or `main.ts`), keep public delegator methods and existing signatures intact to ensure 100% backward compatibility with calling systems.
- **Sub-Selection & Micro Controls**: Any group unit selection additions must support sub-selection cycling (`Tab` / `Shift+Tab`) and respect `selectOnlyTypeInCurrentSelection`.

## 3. ECS Architecture Rules
- Core ECS arrays (`Transform`, `Combat`, `Masks`, `Selected`) belong in batch systems (`src/ecs/systems/`) or specialized managers (`src/combat/`, `src/economy/`).
- Avoid direct raw component manipulation inside generic UI classes; route mutations through `Game.ts` or domain managers.

## 4. Git Workflow & CI
- **Pull Requests & `automerge` Label**: Work on feature branches and open Pull Requests rather than pushing directly to `main`. Applying the `automerge` label enables automatic merge once all required checks pass (secret scan with `gitleaks`, CodeQL, tests, and build).
- **Windows Worktrees**: Remove merged worktrees cleanly and delete stale metadata under `.git/worktrees/<name>` with `Remove-Item -Recurse -Force` if `git worktree remove` hits `Permission denied`.
