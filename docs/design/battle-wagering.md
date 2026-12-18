# Design proposal: spectator wagering on recorded battle replays (#373)

Status: **proposal, for discussion in issue #373. Design only.**

## Problem

`BattleReplayViewer.tsx` and `useBattleReplay.ts` already let players watch a
recorded battle round by round (`frontend/src/hooks/useBattleReplay.ts`,
`frontend/src/components/BattleReplayViewer.tsx`). The battle itself resolves
instantly in `contracts/battle/src/lib.rs::resolve_battle`, which is why there
is a round-by-round *replay* at all — the fight already happened on-chain
before anyone could watch it live. This proposes letting non-combatants place
a resource wager on a battle's outcome before it resolves, i.e. betting on the
attacker vs. the defender ahead of the `resolve_battle` call.

## Wager window: it must close before resolution

Because `resolve_battle` is a single synchronous call that both runs combat
and finalizes the result (`BattleResult` is stored and the `battle_resolved`
event is emitted in the same transaction), there is no in-between state for a
wager to react to. The wager window must therefore be a **separate,
pre-commit step**:

1. Attacker signals intent to attack a given `defender`/`system_id` (new,
   lightweight call — does not run combat).
2. A wagering window opens for some fixed duration (ledger-time based).
3. Spectators call into a wagering contract/module to stake on `attacker` or
   `defender` while the window is open.
4. Once the window closes, `resolve_battle` can be called (by anyone, same as
   today) and runs exactly as it does now.
5. The wagering module reads the resulting `BattleResult.winner` and settles
   payouts.

This means `resolve_battle` itself does not need to change — wagering can be
layered on as a separate contract that merely reads `get_battle(battle_id)`
after the fact, plus a new "intent to attack" step that does not yet exist
today and would need its own design/issue if adopted.

## Escrow: which contract holds staked resources

**Recommendation: a new, separate `wagering` contract**, not `battle` or
`resources` directly. Reasons:

- `battle` is combat-resolution logic; mixing fund custody into it raises the
  stakes of every future change to combat math.
- `resources` already holds player balances; a wagering contract would call
  into `resources` to pull stakes into escrow (mirroring how `fleet` already
  calls into `resources` to burn upkeep) and to pay out afterward, but it
  should own the escrow bookkeeping (who staked what on which side) itself.

## Payout mechanics

- Each wager records `(bettor, battle_intent_id, side, amount)`.
- On settlement, winners split the losing side's pool proportionally to their
  stake, as is standard for parimutuel betting (there's no fixed-odds
  bookmaker here, since nothing sets odds in advance).
- If one side receives zero stakes (see risk below), that side's bettors (there
  are none) have nothing to split — the losing side's stakes would have no
  destination. The design must define a fallback: e.g. refund all stakes on
  the only-funded side if the other side never attracts a single bet before
  the window closes.

## Risk: house-edge-free betting and resource supply

Flagged explicitly, per the issue's acceptance criteria:

- **No house edge is proposed here.** A pure parimutuel split with no rake
  does not inflate or drain the total resource supply by itself — it only
  redistributes among bettors. The supply risk is elsewhere:
- **The favorite problem.** If spectators can see the fleets involved (sizes,
  composition) before betting, a vastly lopsided battle will draw stakes
  almost entirely onto the favorite. The result: no one bets against them, the
  payout pool is tiny or there's no opposing stake to win from, and the
  mechanic becomes pointless for exactly the battles people would most want to
  bet on (one-sided stomps), while only offering a usable market for close
  fights.
- **Collusion risk.** The attacker and defender are both on-chain identities
  already involved in the battle; nothing stops the attacker from also betting
  on themselves (or an alt betting on their behalf) to extract value from
  genuine spectators, especially once fleet composition is visible pre-battle.
- **Supply-neutral is not the same as risk-free.** Even without a house edge,
  wagering is a wealth-concentration mechanic: it moves resources from more
  spectators to fewer winners over time. Whether that is desirable for the
  game's economy is a product question, not just a contract design one, and
  should be called out to whoever approves this proposal.

## Open questions for the issue thread

1. Does the "intent to attack" step publicly reveal fleet composition before
   the wager window closes, or only after? Revealing it enables informed
   betting but worsens the favorite problem above.
2. What is the wager window's duration, and can the attacker cancel an
   intent-to-attack instead of following through (and if so, are wagers
   refunded)?
3. Should attacker/defender be blocked from wagering on their own battle?
4. Minimum/maximum stake per bettor, and a cap on how long unmatched stakes
   (no bets on the other side) sit before being refunded automatically?

## Acceptance for the implementation (not part of this proposal)

This issue is design-only; no contract or frontend changes are made here. A
follow-up implementation issue would need: the new intent-to-attack step in
`battle`, a new `wagering` contract with escrow via `resources`, and
UI surfaced through `BattleReplayViewer.tsx` or a new pre-battle view, each
with their own test coverage per CONTRIBUTING.
