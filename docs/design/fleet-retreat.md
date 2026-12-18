# Design proposal: fleet retreat / partial withdrawal before battle resolution (#372)

Status: **proposal, for discussion in issue #372. Design only, no implementation
in this issue.**

## Problem

Today a deployed fleet commits fully to a battle: `resolve_battle` always runs
combat between the attacker's whole fleet and the defender's whole fleet
(`contracts/battle/src/lib.rs`). There is no way for a player to pull part of
a deployed fleet back before the fight happens. This proposes a retreat option:
a player can withdraw a fraction of a deployed fleet before resolution, at a
cost, as a new tactical choice.

## Current flow (for reference)

- `fleet::deploy_fleet(player, system_id)` marks a fleet as deployed
  (`DataKey::Deployed(Address)`) and sets its location.
- `battle::resolve_battle(attacker, defender, system_id)` reads both fleets in
  full via `FleetClient::get_fleet`, runs combat, and applies losses via
  `apply_battle_losses`. Nothing between deploy and resolve lets a fleet's
  composition change.

## What retreat would need to track

**In `fleet`:**
- A new `DataKey::PendingRetreat(Address)` storing the fraction (or exact
  unit counts) a player has requested to withdraw, plus the ledger timestamp
  the request was made.
- A new function, e.g. `request_retreat(player, fraction)`, callable only while
  the fleet is deployed and no battle for it has resolved yet.
- A way to clear the pending retreat once it is either applied (battle
  resolves) or it expires.

**In `battle`:**
- `resolve_battle` needs to check for a pending retreat on the attacker's (and/or
  defender's) side before reading the fleet for combat, and reduce the fleet it
  fights with accordingly. This means `resolve_battle` would need to read from
  `fleet` twice conceptually: once for the full fleet, once for the pending
  retreat delta, or `fleet` exposes a single "effective fleet for combat"
  query that already nets the retreat out.

## Penalty: time delay vs. resource cost

Two penalty shapes, not mutually exclusive:

- **Time delay.** The retreat only takes effect after `N` ledger seconds/blocks
  have passed since the request, so a retreat requested the instant before an
  incoming attack does not help — the attacker can still catch the full fleet.
  This is the simpler of the two to reason about, since it needs no new
  resource-burning call.
- **Resource penalty.** Retreating costs Energy (or Iron) proportional to the
  units withdrawn, charged through the existing resources contract, the same
  way `deduct_upkeep` burns Energy today.

**Recommendation:** start with the time delay only. It reuses a pattern
already in the codebase (upkeep's grace-period idea in
[[unit-upkeep]] is a similar "state recorded now, resolved later" shape) and
avoids introducing a new cross-contract burn call for a feature that is still
unproven. A resource cost can be layered on later if a time delay alone proves
abusable.

## Interaction with `deduct_upkeep`

Upkeep is calculated from whatever unit counts are currently stored
(`calculate_fleet_upkeep`, `get_stored_fleet`). A pending retreat that has not
yet taken effect should **not** change the upkeep calculation — the units are
still owned and still deployed until the retreat resolves. Only once the
retreat actually removes units from the stored fleet does upkeep drop.

## Interaction with battle resolution math

- If a retreat is still pending (time delay not yet elapsed) when
  `resolve_battle` is called, the attacker/defender fights with its full
  fleet, as if no retreat had been requested — the delay is the whole point.
- If the delay has elapsed, `resolve_battle` (or a helper it calls) fights
  with `full_fleet - pending_retreat` and the retreated units are saved and
  returned to the player's stored fleet rather than going to combat.
- `BattleResult` and the loss-application flow (`compute_losses`,
  `apply_losses_if_any`) should not need to change shape, since they already
  operate on whatever `Fleet` value they are handed; they would just be handed
  the smaller, post-retreat fleet.

## Proposed storage additions (concrete sketch)

```rust
// contracts/fleet
DataKey::PendingRetreat(Address) -> RetreatRequest {
    fraction_bps: u32,      // basis points of each unit type to withdraw
    requested_at: u64,      // ledger timestamp
}
```

```rust
// contracts/fleet
pub fn request_retreat(env: Env, player: Address, fraction_bps: u32);
pub fn effective_fleet(env: Env, player: Address) -> Fleet; // nets out a resolved retreat
```

`battle::resolve_battle` would call `effective_fleet` instead of `get_fleet`
for whichever side(s) support retreat.

## Open questions for the issue thread

1. Is the retreat fraction a single withdraw-everything-pending-or-nothing
   value, or can a player choose per-unit-type fractions?
2. What is `N` (the delay), and is it a fixed constant or does it scale with
   fleet size / distance?
3. Does a pending retreat block a *new* retreat request, or can it be amended?
4. Should the defender also be able to request a retreat, or is this
   attacker-only (an attacker chose to commit; a defender did not choose to be
   attacked)?
5. What happens to a pending retreat if the system is abandoned
   (`docs/design/abandon-system.md`) before it resolves?

## Acceptance for the implementation (not part of this proposal)

Per CONTRIBUTING: tests first, then the implementation. Coverage should
include: a retreat requested after the delay reduces the fleet that fights;
a retreat requested too recently has no effect on `resolve_battle`; upkeep is
unaffected by a pending-but-not-yet-resolved retreat; retreated units are
preserved (not lost) once the retreat resolves.
