# Kilnmark DBC mainnet genesis

The experimental `kilnmark/dbc-1` profile authenticates a creator's cross-chain genesis registration. Each asset is keyed by its original Solana mainnet SPL mint. Duplicate publications of the same signed commitment identify the same registration. A Bitcoin receipt can therefore be copied without creating additional units.

## Publication

The creator and fresh mint sign a Solana mainnet transaction which initializes the Meteora Dynamic Bonding Curve pool and contains a single SPL Memo. The memo text is `kilnmark/dbc-1 genesis <digest>`. Its digest is the lowercase SHA-256 of the canonical UTF-8 manifest. This commitment binds the Solana launch to one specific Bitcoin-side owner before the reveal is published. The optional first buy is a separate economic action and does not change the issuance allocation.

The manifest is a flat JSON object. Sort its keys lexicographically and encode with JSON.stringify using no extra whitespace. Bitcoin registration adds the finalized Solana transaction signature in the `launchTx` string field and sorts the keys again. Publish those exact UTF-8 bytes with content type `application/json` in a single supported Taproot Ordinals reveal, index zero. For interoperable encoding, use `prepareLaunchCommitment` and `encodeLaunchInscription` from [the reference implementation](../mainnet/profile.mjs).

| Fields | Meaning |
| --- | --- |
| protocol, op | `kilnmark/dbc-1`, `genesis` |
| bitcoinGenesis, solanaGenesis | Bitcoin and Solana mainnet genesis identifiers |
| program, quoteMint | Meteora DBC program and issuer-listed Solana WBTC mint |
| mint, pool, config, creator | Solana public keys for the base mint, derived pool, DBC configuration and signing creator |
| configHash | Lowercase SHA-256 of the complete on-chain DBC configuration account bytes |
| name, symbol | The exact DBC initialization name and symbol |
| cap, solanaAllocation | Global cap and initially issued Solana tranche in unsigned integer base units, written as decimal strings |
| decimals | Integer denomination from six through nine |
| owner | Canonical base64 DER SubjectPublicKeyInfo for the Bitcoin-side owner's ML-DSA-44 public key |
| launchTx | First signature of the finalized Solana launch transaction, present only on the inscribed record |

The Bitcoin owner receives `cap − solanaAllocation` upon a valid genesis. The DBC base vault receives `solanaAllocation` units at mint time. Positions, fee arrangements, buys, sells and liquidity migrations can redistribute those units. Ordinary SPL burns can lower circulating supply. The verifier reports the genesis split and the observed SPL supply separately.

## Wallet approval and recovery

An operator must fund and deploy the DBC template, verify its configuration and publish its account address and digest in Kilnmark. Once that template is enabled, a creator connects their signing wallet, downloads the unencrypted Bitcoin-side owner-key backup, and reviews the exact Solana transaction. The review includes the WBTC first-buy input, minimum token output, trading fee, pool fee, network fee and simulated net SOL debit including rent. The exact unsigned transaction is downloadable. The mint signer and ML-DSA private key are generated locally.

Wallet approval signs the reviewed message, including the fresh mint signature. The app saves the signed wire transaction before submitting. Following an ambiguous RPC response the signing browser can inspect the signature and retry the same bytes while the blockhash remains valid. A downloaded signed recovery file can be inspected on another device. It can authorize submission of those signed bytes until expiry and should be kept private until finalization.

After finalized execution the app checks the DBC initialization against its original commitment, reports the wallet’s observed WBTC and project-token movements, and provides the canonical inscription JSON. The creator pays a Bitcoin mainnet miner fee in a Bitcoin wallet or inscription service and returns the resulting inscription ID to the verifier. A finalized Solana transaction alone has no Bitcoin inscription ID.

## Evidence

The verifier checks the Bitcoin transaction Merkle path and the block's proof of work. It requires six confirmations, corroboration of the active block hash from a second explorer, and a locally verified BIP141 coinbase witness commitment covering the reveal. The supported envelope must come from a Taproot spend. Active chain selection depends on the public services. Six confirmations are the reference application's acceptance threshold.

On Solana the verifier requests transaction history at finalized commitment and checks the cluster genesis, successful signature status and transaction slot. It decodes the DBC initializer, requires the official WBTC quote, derives the pool, vaults and authority PDAs, and checks the creator and fresh mint signed. The transaction's one memo must match the inscribed manifest. Parsed SPL inner instructions must show the fresh mint, exact issuance into the base vault and irreversible revocation of mint authority. The finalized mint must have no freeze authority.

The pinned DBC template must use the original SPL Token program, immutable token authority, fixed equal Solana supplies before and after DAMM v2 graduation, and the reviewed account digest. This specific pre/post equality removes DBC's migration burn allowance. The Solana RPC supplies execution metadata and finality; the verifier does not independently replay Solana consensus. The checks authenticate initial issuance. A receipt does not establish a current Bitcoin balance, a swap price, completed graduation or two-way settlement. A transfer ledger for this profile requires a separate implementation and history scan.

A matching record receives `verified-genesis` only after all Bitcoin, Solana and template checks pass. Missing evidence, services or an approved template produce `incomplete`; contradictory evidence produces `invalid`. Approved economics and a reviewed mainnet template must be published in the client before a production issue can receive that status. The existing local `kilnmark/0.1` reference and its public timestamp remain a separate protocol and network pair.

## Upstream specifications

- [Meteora SPL pool initialization, token creation, mint and authority revocation](https://github.com/MeteoraAg/dynamic-bonding-curve/blob/4d8f638bca11ddd6e9a84bde3d8077abd4fbc127/programs/dynamic-bonding-curve/src/instructions/initialize_pool/ix_initialize_virtual_pool_with_spl_token.rs)
- [DBC supply calculations and migration burn allowance](https://github.com/MeteoraAg/dynamic-bonding-curve/blob/4d8f638bca11ddd6e9a84bde3d8077abd4fbc127/programs/dynamic-bonding-curve/src/state/config.rs#L1094-L1136)
- [Meteora launch configurations](https://docs.meteora.ag/core-products/dbc/launch-configurations)
- [WBTC issuer registry](https://www.wbtc.network/transparency)
- [Bitcoin witness commitment](https://bips.dev/141/#commitment-structure)
