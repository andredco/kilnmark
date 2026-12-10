# Kilnmark

[Open the launchpad](https://andredco.github.io/kilnmark/) · [Read the token specification](protocol/SPEC.md) · [Inspect First Firing](https://andredco.github.io/kilnmark/#/issue/reference)

The original `kilnmark/0.1` is an experimental inscription token standard for Bitcoin and Solana. Each issue has one fixed supply. A launcher creates the Solana allocation, revokes mint authority, and records the remaining allocation and the initial holder's post-quantum public key in a Bitcoin inscription. A holder can settle units from Solana to Bitcoin through a finalized burn. Once settled, spending those units requires an ML-DSA-44 signature.

Bitcoin orders the inscriptions. Kilnmark readers interpret them and reconstruct balances using the named Bitcoin and Solana networks. Holding a unit on Solana uses the wallet's ordinary Solana authorization. The security claim applies to authorizing Bitcoin-side Kilnmark transfers. The design has not undergone an independent security audit.

## Mainnet workspace

The [Bitcoin terminal](https://andredco.github.io/kilnmark/#/terminal) checks header proof of work and transaction inclusion. For inscriptions, it verifies the reveal against the block’s BIP141 witness commitment. Its Bitcoin timestamps prove the bytes of the local reference archive existed by the named blocks. The [WBTC market inspector](https://andredco.github.io/kilnmark/#/markets) reads finalized Solana accounts and quotes eligible pre-graduation WBTC pools. The external example pool belongs to a third party.

The [mainnet launch profile](docs/mainnet-profile.md) defines genesis registration for Meteora-issued assets. [Verify a launch](https://andredco.github.io/kilnmark/#/mainnet-proof) checks an independent Bitcoin inscription against its finalized Solana issuance and approved configuration. Genesis verification covers initial issuance. Bitcoin-side trades and a return route into Meteora require a holder settlement protocol. The launch page accepts unsigned drafts while the platform’s mainnet configuration is unpublished. The [operator guide](mainnet/meteora-operator.md) covers funding, unsigned configuration preparation, simulation, and pinning the live configuration. Test issuances and test-network settlement remain available separately.

## First Firing

The reference asset issued 1,000,000 KILN. Its Solana allocation started at 750,000. A holder transferred 25,000 units to a second Solana wallet, burned 10,000 to settle into a Bitcoin-side ownership key, then sent 500 of the settled units to another key. The archived end state is 740,000 on Solana and 260,000 on Bitcoin. All six transactions ran on isolated Bitcoin regtest and Solana localnet.

| Proof | What it establishes |
| --- | --- |
| [Six transaction records](public/evidence/summary.json) | Transaction IDs, raw bytes, Bitcoin blocks and the reconstructed supply |
| [Independent full-node scan](public/evidence/node-scan.json) | The indexer discovered the inscriptions independently from local nodes |
| [Public Solana devnet checkpoint](https://explorer.solana.com/tx/5Kned4YRWZVQaeysEcoppkajEghHgq7TprP71AByh9XBgqeduqijgnCQcAhtrdjjtUxLxQrGV4XF4YPVXXv9ACNm?cluster=devnet) | A finalized public memo commits to the exact bytes of the [replay archive](public/evidence/replay.json) |
| [Bitcoin mainnet timestamp](public/evidence/replay.json.ots) | Two OpenTimestamps paths bind the replay archive to Bitcoin mainnet blocks 979531 and 979534. The [Bitcoin terminal](https://andredco.github.io/kilnmark/#/terminal) checks the paths and live block hashes. The local issuance and settlement transactions remain local. |

The reference replay's SHA-256 digest is `00235a384a1f12f988872d0f660cae7962ba466b48402eb116b7fd0206310d91`. Anyone can run the verifier in a browser. It checks the signed transactions, inclusion in the supplied Bitcoin blocks, and the ledger rules. Independent chain-history and finality checks require nodes.

## Launch on public test networks

Open the [test issuer](https://andredco.github.io/kilnmark/#/launch) on the hosted site. Choose a supply and its initial Bitcoin allocation. Save the Bitcoin-side ownership key locally, then approve the capped issue in a devnet-funded Solana wallet. The Solana transaction commits to the issue parameters before the Bitcoin inscription is broadcast. Keep both the owner key and the separate inscription funding backup. The latter can recover the Bitcoin reveal operation.

The public publisher targets **Solana devnet and Bitcoin Signet**. It uses a public Solana RPC and the Bitcoin Signet Esplora API. Keys are generated on-device. Bitcoin-side ownership keys can sign a transfer offline with the reference CLI. Preserve the genesis JSON if the second network is unavailable. With a funded Signet ord wallet the same issue can be completed with:

```sh
ord --signet wallet inscribe --fee-rate 1 --file genesis.json
```

The browser can also complete the Bitcoin inscription directly. It displays a Signet commitment address, the required amount, and a fee quote. After a confirmed funding output is selected, download the updated private recovery file before broadcasting. The reveal returns the remaining test sats to your chosen Signet address.

Use **Registry** to look up a public inscription ID. **Move to Bitcoin** checks its confirmed Signet genesis and finalized devnet mint, then guides a holder through backing up the destination key, burning the selected amount and inscribing the claim.

Set the fee rate to suit Signet conditions. The registry ships with the reference issue. A wallet's public launch has its own explorer receipts. Independent participants can index their chosen network pair with the commands in the [specification](protocol/SPEC.md).

## Run locally

Use Node 26 or later. To run the issuer, install Bitcoin Core, `ord`, and `solana-test-validator` on your PATH. The reference run used Bitcoin Core 32.1, ord 0.29.2 and Agave 4.3.2. The UI and archived verifier can run without the chain binaries.

```sh
npm ci
npm run build
npm test
npm start
```

Open http://127.0.0.1:4173. For fresh local issues, start the two isolated nodes and the inscription indexer, then reload the page:

```sh
npm ci --prefix demo
npm run chains -- start
npm run issue -- --request demo/first-firing.json --out ./first-firing --journey
```

Omit `--journey` for issuance alone. Start with an absent or empty output directory. The local issuer creates test keys under `~/.kilnmark/local/keys`. Only public records belong in the output directory. Set `KILNMARK_STATE_DIR` to change the private node location. Use `npm run chains -- stop` to stop the isolated nodes.

## Verify independently

The following commands check the archive against the rules, inspect signed transaction bytes using ord, and verify the public checkpoint against Solana devnet.

```sh
node protocol/cli.mjs replay public/evidence/replay.json
node demo/check-evidence.mjs public/evidence
node demo/check-anchor.mjs public/evidence
```

For a full replay, point the scanner at Bitcoin Core and a Solana RPC with transaction history for the network pair. For an offline fixture use the archive commands above. The [specification](protocol/SPEC.md) includes the RPC scan, transfer signing and reorganization rules.

## License

[MIT](LICENSE) for Kilnmark code and specification. Bundled fonts retain the SIL Open Font Licenses in [web/assets/fonts](web/assets/fonts).
