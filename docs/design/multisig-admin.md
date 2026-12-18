# Multi-Sig Admin Scheme for Mint/Burn Authority

**Status:** Proposed  
**Issue:** [#356](https://github.com/ColdlithLab/starbound-realms/issues/356)  
**Affects:** `contracts/resources`

---

## Background and Motivation

The resources contract currently gates all privileged operations — `mint`, `set_galaxy_map`,
`reset_season`, `pause`, and `unpause` — behind a single `Address` stored under `DataKey::Admin`.
Any party who controls that key controls the game's entire economy.

The threat model ([`docs/threat-model.md`](../threat-model.md)) already identifies this risk
under **Scenario 4: Admin key is stolen** and under the cross-contract **Admin Role** section:

> *"If the admin key is compromised: an attacker can call all admin-only functions across all
> contracts. An attacker could mint infinite tokens, change the battle contract, or reassign
> systems."*

The same document lists **multi-sig for the admin role** as a future hardening item. This design
document fulfils the prerequisite for opening an implementation issue.

---

## Threat Being Addressed

| Threat | Current Status | Target Status |
|---|---|---|
| Single compromised admin key → unlimited minting | Mitigated only by key management (cold storage) | Mitigated by requiring M-of-N approvals |
| Single lost admin key → permanent inability to mint/pause | Unmitigated | Mitigated by threshold: loss of one key does not lock the contract |
| SAC admin hand-off to wrong address | Mitigated by key management | Mitigated by multi-sig approval before hand-off executes |

---

## Proposed Scheme: N-of-M Propose/Approve/Execute

### Why propose/approve/execute over a single multi-arg call

A single-call design would require all signers to be online simultaneously and to co-sign one
transaction, which is impractical for cold-storage key holders. A propose/approve/execute flow
lets each approver act independently and asynchronously; any M of the N registered approvers can
confirm a pending proposal, after which any party can trigger execution.

---

## Storage Layout

Replace the single `DataKey::Admin` with the following new storage keys:

```rust
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    // ... existing keys unchanged ...

    /// Vec<Address> — the registered set of approver addresses (N total).
    Approvers,

    /// u32 — minimum approvals required to execute a proposal (M).
    Threshold,

    /// Pending proposal, keyed by a monotonically incrementing u64 ID.
    Proposal(u64),

    /// Next proposal ID counter.
    NextProposalId,
}
```

### Proposal type

```rust
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ProposalAction {
    /// Mint `amount` of `resource` to `to`.
    Mint { to: Address, resource: ResourceType, amount: i128 },

    /// Transfer SAC admin to `new_admin`.
    TransferSacAdmin { resource: ResourceType, new_admin: Address },

    /// Rotate the approver set and/or threshold.
    RotateApprovers { new_approvers: Vec<Address>, new_threshold: u32 },
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Proposal {
    pub id: u64,
    pub action: ProposalAction,
    pub proposer: Address,
    /// Addresses that have called `approve_proposal` for this id.
    pub approvals: Vec<Address>,
    pub created_at: u64,
    /// Ledger timestamp after which this proposal cannot be executed.
    pub expires_at: u64,
    pub executed: bool,
}
```

Proposals are stored in **persistent** storage (the same tier as trade offers today) so they
survive ledger archival of instance storage.

---

## Function Signatures

```rust
/// One-time setup: initialise the approver set and threshold.
/// Must be called by the current single admin immediately after migration.
pub fn init_multisig(
    env: Env,
    caller: Address,          // current single admin
    approvers: Vec<Address>,  // N addresses; N >= threshold
    threshold: u32,           // M; must satisfy 1 <= M <= N
) -> ();

/// Any registered approver may submit a proposal.
/// Returns the new proposal_id.
pub fn propose(
    env: Env,
    proposer: Address,
    action: ProposalAction,
    expires_at: u64,
) -> u64;

/// Any registered approver (other than one who already approved) adds their
/// approval. The proposer's vote is counted automatically on `propose`.
pub fn approve_proposal(
    env: Env,
    approver: Address,
    proposal_id: u64,
) -> ();

/// Once approval_count >= threshold, any caller may execute.
/// Reverts if: already executed, expired, or below threshold.
pub fn execute_proposal(
    env: Env,
    proposal_id: u64,
) -> ();

/// Read a proposal (for indexers / frontends).
pub fn get_proposal(env: Env, proposal_id: u64) -> Proposal;
```

### Functions that move to multi-sig (remove single-admin path)

| Current function | Disposition |
|---|---|
| `mint` | Removed as a direct call; replaced by `ProposalAction::Mint` |
| SAC admin hand-off (currently ad-hoc, via `set_admin` on the SAC) | Replaced by `ProposalAction::TransferSacAdmin` |
| `reset_season` | Replaced by a new `ProposalAction::ResetSeason` variant |
| `pause` / `unpause` | **Kept as single-admin** — see rationale below |
| `set_galaxy_map` | **Kept as single-admin** — see rationale below |

### Functions that stay single-admin

**`pause` / `unpause`** — Emergency pause must be exercisable immediately without waiting for M
approvers to come online. The proposing approver alone can pause.  
**`set_galaxy_map`** — This is a configuration pointer, not an economic action. It can be
single-admin initially; a future proposal can promote it to multi-sig if needed.

---

## Approval and Execution Flow

```
Approver A ──▶ propose(action, expires_at)      ──▶ Proposal{id=42, approvals=[A]}
Approver B ──▶ approve_proposal(42)              ──▶ Proposal{id=42, approvals=[A,B]}
Approver C ──▶ approve_proposal(42)              ──▶ Proposal{id=42, approvals=[A,B,C]}
(threshold=2, so already executable after B)
Anyone     ──▶ execute_proposal(42)              ──▶ action dispatched on-chain
```

### Duplicate-approval guard

`approve_proposal` panics with `"already approved"` if `approver` is already in
`proposal.approvals`.

### Expiry

`expires_at` is a ledger timestamp supplied by the proposer. `execute_proposal` panics with
`"proposal expired"` if `env.ledger().timestamp() > expires_at`. Recommended default: 7 days
(`604_800` seconds).

---

## Migration from Single-Admin State

### Step 1 — Before deployment

Agree on N approvers and threshold M (recommended: 3-of-5 for mainnet).  
Generate or designate the N cold-storage key pairs.

### Step 2 — Deploy updated contract

Deploy the new contract version. The `DataKey::Admin` entry still exists in storage from the
previous deployment.

### Step 3 — Call `init_multisig`

The existing single admin calls `init_multisig(caller, [addr1..addr5], 3)`. This:
- Writes `DataKey::Approvers` and `DataKey::Threshold`.
- **Does not** delete `DataKey::Admin` yet (backward-compatible read).

### Step 4 — Verify multi-sig round-trip on testnet

Submit a `ProposalAction::Mint` proposal, collect M approvals, execute it, and confirm tokens
were minted correctly.

### Step 5 — Remove single-admin path

Once the multi-sig path is verified, delete `DataKey::Admin` from storage via a final
admin-signed transaction (or a `ProposalAction::ClearLegacyAdmin` variant). After this, the
only way to mint is through the proposal flow.

---

## Impact on Existing Callers and Tests

### Direct `mint` callers

Any code that calls `resources_client.mint(to, resource, amount)` directly — including the
existing Rust tests in `contracts/resources/src/lib.rs` — **will break** once the direct `mint`
function is removed.

**Required changes:**
1. Tests must be rewritten to call `propose → approve_proposal (×M) → execute_proposal`.
2. The backend indexer and any admin tooling that calls `mint` must be updated to use the
   proposal flow.
3. The `ResourcesContractClient` generated by `contractclient` will expose the new functions;
   callers that only use `balance`, `burn`, and `mine` are **unaffected**.

### `initialize` signature

`initialize` is unchanged. `init_multisig` is a separate one-time call made after initialization.

### `pause` / `set_galaxy_map`

These continue to accept `caller: Address` and check it against `DataKey::Admin`. No change for
callers of these two functions.

### Storage compatibility

Existing persistent storage keys (`LastMined`, `TradeOffer`, etc.) are untouched. Only new keys
are added.

---

## Security Properties of the Proposed Scheme

| Property | Guarantee |
|---|---|
| **No single point of failure** | Compromise of M-1 keys cannot execute any proposal |
| **No single point of loss** | Loss of N-M keys still allows execution |
| **Time-bounded proposals** | Stale approvals cannot be executed after `expires_at` |
| **Replay prevention** | Soroban's built-in sequence numbers prevent transaction replay |
| **Approver rotation** | `ProposalAction::RotateApprovers` allows key rotation without redeployment |
| **Auditability** | Every proposal, approval, and execution is recorded in Soroban events |

---

## Open Questions for Review

1. **Threshold for mainnet** — 3-of-5 is recommended; confirm with the team.
2. **`pause` as single-admin** — Should pause require at least 2-of-N to prevent a single
   rogue approver from halting the game? Counter-argument: speed matters more than consensus
   for an emergency pause.
3. **Proposal expiry default** — 7 days is proposed. Too long? Too short?
4. **Backend tooling** — Does the backend need a new endpoint (`POST /admin/propose`,
   `POST /admin/approve/:id`, `POST /admin/execute/:id`) or is this purely an on-chain
   operator workflow?
5. **Gas cost** — Each approval is a separate transaction. On Soroban, fees are low, but
   looping over `proposal.approvals` to check for duplicates scales linearly with N. For N ≤ 10
   this is fine; document the upper bound.

---

## References

- [`contracts/resources/src/lib.rs`](../../contracts/resources/src/lib.rs) — current admin model
- [`docs/threat-model.md`](../threat-model.md) — single-key admin risk (Scenario 4, Admin Role section, Future Hardening)
- [Soroban Authorization Model](https://soroban.stellar.org/docs/fundamentals/authorization)
- [Soroban Persistent Storage](https://soroban.stellar.org/docs/fundamentals/persisting-data)
# Design proposal: N-of-M multi-sig gate for admin_mint (#357)

Status: **proposal, for discussion in issue #357.** Minimal scope: `mint` only.

## Problem

`mint` in `contracts/resources/src/lib.rs` trusts a single stored `admin`
address. A compromised or malicious admin key can mint an unbounded amount
of any resource with one signature.

## Proposed storage

```rust
// contracts/resources/src/lib.rs
DataKey::MintApprovers,  // Vec<Address>
DataKey::MintThreshold,  // u32
DataKey::NextMintRequestId,  // u64
DataKey::PendingMint(u64),   // MintRequest
```

```rust
pub struct MintRequest {
    pub to: Address,
    pub resource: ResourceType,
    pub amount: i128,
    pub approvers: Vec<Address>,
}
```

## Backward-compatible default

Unset `MintThreshold` is read as `1`, and unset `MintApprovers` is read as
`[admin]`. With that default, `mint`'s existing single-admin behavior is
unchanged.

## Proposed interface

- `configure_mint_approvers(caller, approvers: Vec<Address>, threshold: u32)`
  — admin-only. Panics if `threshold` is 0 or exceeds `approvers.len()`.
- `mint(to, resource, amount)` — unchanged signature. Once
  `MintThreshold > 1`, this panics and directs callers to the flow below,
  since a single `admin` signature can no longer authorize a mint alone.
- `propose_mint(caller, to, resource, amount) -> u64` — caller must be in
  `MintApprovers`. Records caller as the first approval. If the approver
  count already meets the threshold (i.e. `threshold == 1`), mints
  immediately; otherwise stores a `PendingMint` and returns its id.
- `approve_mint(caller, request_id)` — caller must be in `MintApprovers`.
  A caller who already approved this request is a no-op (not double
  counted). Once approvals reach the threshold, mints and clears the
  request.

## Migration notes

Deployments that never call `configure_mint_approvers` keep calling `mint`
exactly as before. Multi-sig only applies once a deployment opts in with
`threshold > 1`.

## Open questions for the issue thread

1. Should approvals expire after some ledger window?
2. Should `propose_mint`/`approve_mint` generalize to other admin actions
   beyond `mint`, or stay mint-specific as implemented here?
