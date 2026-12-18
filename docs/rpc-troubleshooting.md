# Soroban RPC troubleshooting

These messages commonly appear when running Starbound Realms locally. Fix the
underlying wallet, network, or transaction state before retrying a contract
call.

## `txBadSeq`

The account sequence in the transaction is stale because another transaction
was submitted first or a previous attempt is still pending. Refresh the
account sequence, wait for the pending transaction to settle, and build the
transaction again instead of re-submitting the old XDR.

## `txInsufficientFee`

The transaction fee bid is below the network's current minimum. Re-simulate the
transaction and submit the returned resource/fee recommendation; do not reuse
an old simulated fee after the network has changed.

## `txInsufficientBalance`

The signing account cannot cover the operation's fee or asset spend. Fund the
account on the same network selected in Freighter, then retry from a newly
constructed transaction.

## `txBadAuth`

The transaction is missing a required signer or was signed by an address that
does not own the requested state. Check that Freighter is connected to the
intended account and that every contract argument requiring authorization uses
that account.

## `txBadSeq` after switching networks

Network changes also change the account sequence and passphrase. Switch
Freighter and the app back to the same Testnet settings, reload the app, and
rebuild the transaction. Never submit a Testnet-signed transaction to Mainnet
or vice versa.

If an error persists, include the exact RPC message, network, account, and
transaction hash in a GitHub issue. Redact secret keys and signed XDR payloads.
