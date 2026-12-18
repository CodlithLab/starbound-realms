# Design proposal: galactic market price discovery for the trade system (#371)

Status: **proposal, for discussion in issue #371.** Design only — no
implementation in this doc.

## Problem

Trade offers (`contracts/resources::create_trade_offer`, exposed via
`POST /trades` in `backend/src/api/routes/trade.ts`) are fixed-price: the
maker picks `offer_amount` and `want_amount` with no reference point. A taker
browsing `GET /trades` has no signal for whether an offer is priced fairly
against recent trades, so they have to compare it against every other open
offer by hand. This proposal adds a rolling average of recently *accepted*
offer prices (Iron/Energy/Plasma exchange rates) that the frontend can show
next to manual offers, without changing how offers are created or accepted.

## Current state

- `trade_offers` (`backend/src/db/schema.ts`) stores one row per offer:
  `maker`, `offer_resource`, `offer_amount`, `want_resource`, `want_amount`,
  `status`, `ledger_sequence`, `created_at`, `updated_at`.
- `acceptTradeOffer` (`backend/src/db/queries.ts`) flips a row's `status` to
  `'accepted'` and sets `taker`. This is the event that should feed a price
  average — a cancelled or still-open offer carries no price signal, since it
  was never actually settled.
- The contract's `accept_trade_offer` (`contracts/resources/src/lib.rs`)
  transfers tokens and emits nothing beyond the existing `trade_offered` /
  accept events; the indexer already observes these to write the
  `trade_offers` rows, so no new on-chain data is required for this proposal.

## Where to compute it: backend/indexer, not the contract

**Recommendation: backend, read from `trade_offers` at query time (or via a
small materialized rollup), not contract storage.**

| | Contract storage | Backend/indexer |
|---|---|---|
| Cost | Every accepted trade pays gas to update a running average on top of the Soroban instance/persistent storage it already writes. Soroban storage rent applies indefinitely. | Free past the indexing that already happens; Postgres aggregation is cheap at this table's size. |
| Flexibility | A fixed window (e.g. "last N trades") baked into the contract is hard to change without a contract upgrade. | Window size, resource-pair granularity, and outlier handling are just query parameters — changeable without touching the contract. |
| Trust model | On-chain, so the number is itself verifiable without trusting the backend. | Derived from on-chain events the indexer already trusts (same trust boundary as every other read endpoint: `/battles`, `/leaderboard`, etc.). |

The trust-model row is the only point in the contract's favor, and it doesn't
hold up here: every other aggregate the frontend shows (leaderboard rankings,
battle history, recently-active players) is already backend-computed from
indexed events, so a market price average sitting in the same trust boundary
is consistent with the rest of the app, not a new weak point. Given that, the
gas/storage cost of writing a rolling average on every accepted trade isn't
worth paying.

## Proposed computation

- New query `fetchRecentTradePrice(db, offerResource, wantResource, limit = 20)`
  in `backend/src/db/queries.ts`, alongside the existing trade queries:

  ```sql
  SELECT offer_amount, want_amount
  FROM trade_offers
  WHERE status = 'accepted'
    AND offer_resource = $1
    AND want_resource = $2
  ORDER BY updated_at DESC
  LIMIT $3
  ```

  The price per trade is `want_amount / offer_amount` (how much `want_resource`
  one unit of `offer_resource` fetched); the average of those ratios over the
  returned rows is the signal. `want_resource` vs `offer_resource` direction
  matters, so the query (or the caller) should also check the inverse pair and
  invert the ratio, so an Iron→Energy offer and an Energy→Iron offer both
  contribute to the same Iron/Energy signal.
- New route `GET /trades/price?offer_resource=Iron&want_resource=Energy` in
  `backend/src/api/routes/trade.ts`, returning
  `{ average_price, sample_size, resource_pair }`. `sample_size` lets the
  frontend show "not enough data yet" instead of a misleading average from one
  or two trades.
- Frontend: the SDK gains a thin wrapper over this endpoint; the trade panel
  (wherever offers are listed/created) shows the average next to the
  manual-entry form as a hint, not a constraint — makers can still set any
  price.

## Open questions for the issue thread

1. Window size: fixed count (e.g. last 20 accepted trades) vs. a time window
   (e.g. last 24h)? A count-based window is simpler and immune to low-volume
   resource pairs going stale.
2. Should expired/cancelled offers ever factor in (e.g. as a "nobody wanted
   this price" signal), or only accepted ones? This proposal says accepted
   only.
3. Outlier handling: a single lowball or inflated trade can swing a
   small-sample average a lot. Worth a trimmed mean once real volume exists,
   but not before.

## Acceptance for the implementation (not part of this proposal)

Per CONTRIBUTING: tests first, then the implementation. Tests should cover:
`fetchRecentTradePrice` with no accepted trades (returns a zero/empty sample
rather than dividing by zero), with trades in both directions of a resource
pair, and with more accepted trades than the window limit.
