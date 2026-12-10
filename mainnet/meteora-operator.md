# Preparing a Meteora template

Run `npm run mainnet:prepare-config -- parameters.json` to build an unsigned Solana mainnet configuration transaction and ask the RPC to simulate it. All addresses in the input are public keys. Use a fresh configuration signer and a separate payer. The output identifies both required signers and the last valid block height. The command has no send or sign operation. An unfunded payer produces a failed simulation.

The input has the following fields.

| Field | Value |
| --- | --- |
| `payer`, `config` | Payer and new config signer addresses |
| `feeClaimer`, `leftoverReceiver` | Reviewed recipients for fees and any leftover Solana inventory |
| `cap`, `solanaAllocation` | Decimal strings in indivisible token units. The Bitcoin allocation is their difference. |
| `curve` | Meteora SDK `BuildCurveParams`, including token, fees, migration, LP ownership and locks, vesting, activation type, migration percentage and quote threshold |
| `rpcUrl` | Optional HTTPS Solana mainnet RPC |

The Solana mint must be classic SPL with immutable authority settings. Use WBTC's eight decimals for the quote mint. The builder checks that both fixed DBC supply values equal the authorized Solana allocation. A synthetic configuration for exercising the SDK appears in [the tests](./meteora.test.mjs). Meteora documents the upstream input types in its [SDK guide](https://github.com/MeteoraAg/dynamic-bonding-curve-sdk/blob/main/packages/dynamic-bonding-curve/docs.md#buildcurve).

After a separately authorized deployment finalizes, run `npm run mainnet:inspect-config -- CONFIG_PUBLIC_KEY`. Compare the on-chain settings, beneficiaries and account digest to the approved deployment. To enable the public creator route, publish the reviewed `config`, `configHash`, `cap`, `solanaAllocation` and `decimals` as `MAINNET_TEMPLATE` in [meteora.mjs](./meteora.mjs). The builder rechecks the account digest and fixed-supply constraints before each launch.

To simulate a draft launch, run `npm run mainnet:simulate-launch -- launch.json`. Supply `template` with those five fields and `launch` with `creator`, a fresh `mint` signer public key, `name`, `symbol`, and the public ML-DSA `owner` from the Bitcoin-side owner backup. An optional `metadataUri` holds token metadata. For an optional first buy, set `firstBuyWbtc` to a decimal string with at most eight fractional digits and specify `slippageBps` or a positive `minimumBaseOut` in integer base units. This command returns the simulated receipt and commitment without submitting a transaction. A real creator subsequently signs through the launchpad only after its template is activated.
