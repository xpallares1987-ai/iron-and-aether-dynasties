# Lockstep Determinism & Network Security Guidelines (`src/network/**`, `src/core/**`, `src/ecs/**`)

When reviewing files in `src/network/**`, `src/core/**`, or `src/ecs/**`:

- Flag any non-deterministic APIs (`Math.random()`, `Date.now()`, `performance.now()`, locale-dependent sorting/formatting) inside simulation ticks, ECS systems, or lockstep state paths; require `DeterministicRandom` instead.
- Verify that `PacketGuard.ts`, `RateLimiter.ts`, and `sanitize.ts` validate packet schemas, bounds, and rate limits before dispatching commands to `LockstepController.ts` or `UiActionRegistry.ts`.
- Check for state checksum drift in `LockstepController.ts` whenever new gameplay state fields are added to ECS components or match globals.
