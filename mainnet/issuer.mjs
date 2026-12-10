// Wallet authoring for an operator-pinned mainnet profile. Reading recovery state never sends a transaction.
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { createOwnerKey } from '../client/crypto-browser.mjs';
import { MAINNET, MAINNET_TEMPLATE, prepareLaunch } from './meteora.mjs';
import { encodeLaunchInscription, validateManifest, verifyLaunchTransaction } from './profile.mjs';

const receiptPrefix = 'kilnmark:dbc-mainnet:signed:';
function check(condition, message) {
  if (!condition) throw Error(message);
}
async function rpc(method, params) {
  const response = await fetch(MAINNET.rpc, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(18000),
  });
  check(response.ok, 'Solana RPC returned HTTP ' + response.status + '.');
  const body = await response.json();
  check(!body.error, body.error?.message || 'Solana RPC rejected the request.');
  return body.result;
}
async function network() {
  check(
    (await rpc('getGenesisHash', [])) === MAINNET.genesisHash,
    'Solana RPC returned a different network.',
  );
}

export function makeLaunchKeys() {
  check(MAINNET_TEMPLATE, 'A reviewed mainnet template is required before preparing launch keys.');
  return { mint: Keypair.generate(), ...createOwnerKey() };
}
export function metadataForLaunch({ name, symbol, website }) {
  if (!website) return { uri: '', json: null };
  const link = new URL(website);
  check(
    link.protocol === 'https:' && !link.username && !link.password,
    'Enter a public HTTPS website or X profile.',
  );
  const json = JSON.stringify({ name, symbol, external_url: link.href });
  const uri = 'data:application/json,' + encodeURIComponent(json);
  return { uri: Buffer.byteLength(uri) <= 200 ? uri : null, json };
}
export function findReceipts(store = localStorage) {
  const receipts = [];
  for (let n = 0; n < store.length; n++) {
    const key = store.key(n);
    if (!key?.startsWith(receiptPrefix)) continue;
    try {
      const item = JSON.parse(store.getItem(key));
      if (key === receiptPrefix + item.signature && item.manifest?.protocol === 'kilnmark/dbc-1')
        receipts.push(item);
    } catch {
      /* A corrupt entry cannot authorize a transaction. */
    }
  }
  return receipts.sort((a, b) => Number(b.created) - Number(a.created));
}
function validateSigned(receipt) {
  const bytes = Buffer.from(receipt.wire, 'base64');
  check(bytes.length <= 1232 && bytes.toString('base64') === receipt.wire, 'Invalid transaction encoding.');
  const tx = Transaction.from(bytes);
  check(
    tx.verifySignatures() && tx.signature && bs58.encode(tx.signature) === receipt.signature,
    'Saved transaction signatures differ.',
  );
  check(
    tx.feePayer?.toBase58() === receipt.manifest.creator && tx.recentBlockhash === receipt.blockhash,
    'Saved payer or blockhash differs.',
  );
  const memo = tx.instructions.filter(
    (i) => i.programId.toBase58() === 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  );
  const authenticatedMemo = validateManifest(receipt.manifest).memo;
  check(
    memo.length === 1 &&
      receipt.memo === authenticatedMemo &&
      memo[0].data.toString('utf8') === authenticatedMemo,
    'Saved commitment differs.',
  );
  return tx;
}
export async function reviewLaunch(input, signer, keys) {
  check(MAINNET_TEMPLATE, 'A reviewed mainnet template is required.');
  await network();
  const draft = await prepareLaunch({
    ...input,
    creator: new PublicKey(signer).toBase58(),
    mint: keys.mint.publicKey.toBase58(),
    owner: keys.owner,
  });
  const tx = Transaction.from(Buffer.from(draft.transactionBase64, 'base64'));
  check(tx.feePayer.equals(new PublicKey(signer)), 'Unexpected fee payer.');
  const message = Buffer.from(tx.serializeMessage()).toString('base64');
  const [before, fee] = await Promise.all([
    rpc('getBalance', [signer, { commitment: 'confirmed' }]),
    rpc('getFeeForMessage', [message, { commitment: 'confirmed' }]),
  ]);
  check(
    Number.isSafeInteger(fee.value) && Number.isSafeInteger(before.value),
    'A network fee or wallet balance could not be determined safely.',
  );
  const simulation = await rpc('simulateTransaction', [
    draft.transactionBase64,
    {
      encoding: 'base64',
      commitment: 'confirmed',
      sigVerify: false,
      minContextSlot: before.context.slot,
      accounts: { encoding: 'base64', addresses: [signer] },
    },
  ]);
  check(
    !simulation.value.err,
    'Simulation failed: ' +
      JSON.stringify(simulation.value.err) +
      '. Check SOL for rent and the WBTC balance for an optional buy.',
  );
  const after = simulation.value.accounts?.[0]?.lamports;
  check(
    Number.isSafeInteger(after) && after <= before.value,
    'The simulated SOL cost was unavailable or inconsistent. Refresh the review.',
  );
  check(
    [
      draft.poolCreationFeeLamports,
      draft.initialFeeNumerator,
      draft.feeDenominator,
      draft.firstBuyEstimate,
      draft.minimumBaseOut,
    ].every((value) => typeof value === 'string' && /^\d+$/.test(value)),
    'The launch template did not return complete fee and purchase terms.',
  );
  const totalLamports = String(before.value - after);
  check(
    BigInt(totalLamports) >= BigInt(fee.value) + BigInt(draft.poolCreationFeeLamports),
    'Wallet balance changed during simulation. Refresh the review.',
  );
  return {
    ...draft,
    simulationSlot: simulation.context.slot,
    networkFeeLamports: String(fee.value),
    simulatedCostLamports: totalLamports,
  };
}
export async function signReviewed(draft, keys, wallet, store = localStorage) {
  check(
    MAINNET_TEMPLATE && MAINNET_TEMPLATE.configHash === draft.manifest.configHash,
    'The reviewed mainnet template changed.',
  );
  check(wallet.publicKey?.toBase58() === draft.manifest.creator, 'Reconnect the wallet used for the review.');
  await network();
  const height = await rpc('getBlockHeight', [{ commitment: 'confirmed' }]);
  check(
    height < draft.lastValidBlockHeight,
    'The review expired. Review a fresh blockhash and cost estimate.',
  );
  const tx = Transaction.from(Buffer.from(draft.transactionBase64, 'base64'));
  tx.partialSign(keys.mint);
  const message = Buffer.from(tx.serializeMessage());
  const signed = await wallet.signTransaction(tx);
  check(
    Buffer.from(signed.serializeMessage()).equals(message),
    'Wallet changed the transaction after review.',
  );
  const signature = bs58.encode(signed.signature);
  const receipt = {
    version: 1,
    created: Date.now(),
    signature,
    wire: Buffer.from(signed.serialize()).toString('base64'),
    manifest: draft.manifest,
    memo: draft.memo,
    firstBuyWbtc: draft.firstBuyWbtc,
    minimumBaseOut: draft.minimumBaseOut,
    blockhash: signed.recentBlockhash,
    lastValidBlockHeight: draft.lastValidBlockHeight,
  };
  validateSigned(receipt);
  // Persist before the first send. A network timeout cannot accidentally cause a second issuance.
  const key = receiptPrefix + signature;
  store.setItem(key, JSON.stringify(receipt));
  check(
    JSON.parse(store.getItem(key))?.signature === signature,
    'Recovery storage unavailable. The transaction was not sent.',
  );
  return receipt;
}
// The finalized RPC token-balance arrays report actual wallet deltas independently of the launch draft.
export function finalizedWalletDeltas(tx, creator, baseMint) {
  if (!Array.isArray(tx.meta?.preTokenBalances) || !Array.isArray(tx.meta?.postTokenBalances)) return null;
  function balance(rows, mint) {
    return rows
      .filter((row) => row.owner === creator && row.mint === mint)
      .reduce((sum, row) => sum + BigInt(row.uiTokenAmount.amount), 0n);
  }
  function delta(mint) {
    return String(balance(tx.meta.postTokenBalances, mint) - balance(tx.meta.preTokenBalances, mint));
  }
  return { base: delta(baseMint), wbtc: delta(MAINNET.wbtcMint), feeLamports: String(tx.meta.fee) };
}
export async function inspectReceipt(receipt) {
  validateSigned(receipt);
  await network();
  const status = (
    await rpc('getSignatureStatuses', [[receipt.signature], { searchTransactionHistory: true }])
  ).value[0];
  if (status?.err)
    return { state: 'failed', detail: 'The transaction failed on Solana. Examine its explorer record.' };
  if (status?.confirmationStatus === 'finalized') {
    const tx = await rpc('getTransaction', [
      receipt.signature,
      { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
    ]);
    if (!tx)
      return {
        state: 'pending',
        detail: 'Finalized status observed; transaction history is not available yet.',
      };
    check(tx.slot === status.slot, 'The status slot and transaction slot differ.');
    verifyLaunchTransaction(receipt.manifest, receipt.signature, tx);
    return {
      state: 'finalized',
      slot: tx.slot,
      walletDeltas: finalizedWalletDeltas(tx, receipt.manifest.creator, receipt.manifest.mint),
      content: encodeLaunchInscription(receipt.manifest, receipt.signature),
    };
  }
  if (status)
    return { state: 'pending', detail: 'Solana has seen this signature. Awaiting finalized commitment.' };
  const height = await rpc('getBlockHeight', [{ commitment: 'finalized' }]);
  return height > receipt.lastValidBlockHeight
    ? {
        state: 'expired',
        detail:
          'The blockhash expired and this RPC has no signature record. Check the explorer before starting a separate launch.',
      }
    : { state: 'unconfirmed', detail: 'The signed transaction can still be submitted unchanged.' };
}
export function canSubmitReceipt(receipt, store = localStorage) {
  const saved = JSON.parse(store.getItem(receiptPrefix + receipt.signature) || 'null');
  return !!saved && saved.wire === receipt.wire && saved.memo === receipt.memo;
}
export async function sendReceipt(receipt) {
  check(
    canSubmitReceipt(receipt),
    'Only the original signing browser can submit or retry this transaction. This imported recovery file supports proof retrieval.',
  );
  check(
    MAINNET_TEMPLATE &&
      MAINNET_TEMPLATE.config === receipt.manifest.config &&
      MAINNET_TEMPLATE.configHash === receipt.manifest.configHash,
    'The operator has not enabled this reviewed mainnet template.',
  );
  const current = await inspectReceipt(receipt);
  if (current.state !== 'unconfirmed') return current;
  const signature = await rpc('sendTransaction', [
    receipt.wire,
    { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 },
  ]);
  check(
    signature === receipt.signature,
    'Solana RPC returned a different signature. Check the original receipt.',
  );
  return {
    state: 'pending',
    detail: 'Submitted to Solana mainnet. Check finality before inscribing on Bitcoin.',
  };
}
