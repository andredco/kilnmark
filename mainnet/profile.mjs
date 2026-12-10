// Genesis-only verification of the Kilnmark DBC mainnet profile.
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { PublicKey } from '@solana/web3.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { isMlDsa44Key } from '../client/crypto-browser.mjs';

const constants = Object.freeze({
  protocol: 'kilnmark/dbc-1',
  op: 'genesis',
  bitcoinGenesis: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
  solanaGenesis: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
  program: 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',
  quoteMint: '5XZw2LKTyrfvfiskJ78AMpackRjPcyCif1WhUsPDuVqQ',
});
const fields = [
  'mint',
  'pool',
  'config',
  'configHash',
  'creator',
  'cap',
  'solanaAllocation',
  'decimals',
  'owner',
  'name',
  'symbol',
];
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const SYSTEM = '11111111111111111111111111111111';
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const INIT = Buffer.from(sha256(Buffer.from('global:initialize_virtual_pool_with_spl_token')).slice(0, 8));
const utf8 = new TextDecoder('utf-8', { fatal: true });
const u64 = (1n << 64n) - 1n;
const CONFIRMATIONS = 6;
const dbcProgram = new PublicKey(constants.program);

function requireProof(condition, message) {
  if (!condition) throw new Error(message);
}
function exactFields(value, keys) {
  requireProof(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value, key)),
    'Unexpected record fields.',
  );
}
function canonical(value) {
  return JSON.stringify(
    Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    ),
  );
}
function digest(bytes) {
  return Buffer.from(sha256(bytes)).toString('hex');
}
function base58(value, length) {
  if (typeof value !== 'string' || value.length > 90 || !value) return false;
  try {
    return bs58.decode(value).length === length;
  } catch {
    return false;
  }
}
function amount(value) {
  requireProof(
    typeof value === 'string' && /^(0|[1-9]\d{0,19})$/.test(value) && BigInt(value) <= u64,
    'Invalid base-unit amount.',
  );
  return BigInt(value);
}
function derive(seed, keys = []) {
  return PublicKey.findProgramAddressSync([Buffer.from(seed), ...keys], dbcProgram)[0].toBase58();
}
function poolAddresses(mint, config) {
  const mints = [mint, constants.quoteMint]
    .map((key) => new PublicKey(key).toBuffer())
    .sort((a, b) => Buffer.compare(b, a));
  const pool = derive('pool', [new PublicKey(config).toBuffer(), ...mints]);
  const vault = (key) =>
    derive('token_vault', [new PublicKey(key).toBuffer(), new PublicKey(pool).toBuffer()]);
  return {
    pool,
    baseVault: vault(mint),
    quoteVault: vault(constants.quoteMint),
    authority: derive('pool_authority'),
  };
}

export function prepareLaunchCommitment(input) {
  exactFields(input, fields);
  for (const key of ['mint', 'pool', 'config', 'creator'])
    requireProof(base58(input[key], 32), 'Invalid ' + key + ' public key.');
  requireProof(
    input.mint !== constants.quoteMint && poolAddresses(input.mint, input.config).pool === input.pool,
    'Incorrect DBC pool address.',
  );
  requireProof(
    typeof input.configHash === 'string' && /^[0-9a-f]{64}$/.test(input.configHash),
    'Invalid configuration fingerprint.',
  );
  requireProof(
    Number.isInteger(input.decimals) && input.decimals >= 6 && input.decimals <= 9,
    'DBC decimals must be 6–9.',
  );
  requireProof(
    typeof input.name === 'string' &&
      input.name.trim() === input.name &&
      input.name.length >= 1 &&
      Buffer.byteLength(input.name) <= 32 &&
      !/[\u0000-\u001f\u007f]/u.test(input.name),
    'Invalid token name.',
  );
  requireProof(
    typeof input.symbol === 'string' && /^[A-Z0-9]{1,10}$/.test(input.symbol),
    'Invalid token symbol.',
  );
  const cap = amount(input.cap),
    solana = amount(input.solanaAllocation);
  requireProof(cap > solana && solana > 0n, 'Both chains need a positive issuance allocation.');
  requireProof(typeof input.owner === 'string' && input.owner.length < 1900, 'Invalid Bitcoin-side owner.');
  const owner = Buffer.from(input.owner, 'base64');
  requireProof(
    owner.toString('base64') === input.owner && isMlDsa44Key(owner),
    'Expected a canonical ML-DSA-44 public key.',
  );
  const manifest = { ...constants, ...input };
  const hash = digest(Buffer.from(canonical(manifest)));
  return { manifest, memo: constants.protocol + ' genesis ' + hash, digest: hash };
}

export function validateManifest(manifest) {
  exactFields(manifest, [...Object.keys(constants), ...fields]);
  for (const [key, value] of Object.entries(constants))
    requireProof(manifest[key] === value, 'Incorrect ' + key + '.');
  return prepareLaunchCommitment(Object.fromEntries(fields.map((key) => [key, manifest[key]])));
}

export function encodeLaunchInscription(manifest, signature) {
  validateManifest(manifest);
  requireProof(base58(signature, 64), 'Invalid launch transaction signature.');
  return canonical({ ...manifest, launchTx: signature });
}
export function decodeLaunchInscription(body) {
  requireProof(
    body instanceof Uint8Array && body.length <= 8192 && body.length > 0,
    'Missing or oversized inscription body.',
  );
  const content = utf8.decode(body);
  const { launchTx, ...manifest } = JSON.parse(content);
  requireProof(
    Buffer.from(encodeLaunchInscription(manifest, launchTx)).equals(Buffer.from(body)),
    'Inscription is not the canonical Kilnmark wire encoding.',
  );
  return { manifest, signature: launchTx };
}

function readInitParams(data) {
  const bytes = bs58.decode(data);
  if (bytes.length < 8 || !Buffer.from(bytes.subarray(0, 8)).equals(INIT)) return null;
  const view = Buffer.from(bytes);
  let offset = 8;
  const strings = [];
  for (let i = 0; i < 3; i++) {
    requireProof(offset + 4 <= view.length, 'Malformed DBC initialization parameters.');
    const length = view.readUInt32LE(offset);
    offset += 4;
    requireProof(offset + length <= view.length, 'Truncated DBC initialization parameters.');
    strings.push(utf8.decode(view.subarray(offset, offset + length)));
    offset += length;
  }
  requireProof(offset === view.length, 'Unsupported DBC initialization layout.');
  return { name: strings[0], symbol: strings[1] };
}

// The meta and parsed inner instructions must come from a finalized archival Solana RPC.
export function verifyLaunchTransaction(manifest, signature, tx) {
  const { memo } = validateManifest(manifest);
  requireProof(
    tx?.meta?.err === null && tx.transaction?.signatures?.[0] === signature && base58(signature, 64),
    'Solana transaction failed or its signature differs.',
  );
  const { message } = tx.transaction;
  const top = message.instructions,
    groups = tx.meta.innerInstructions;
  requireProof(Array.isArray(top) && Array.isArray(groups), 'Missing execution instructions.');
  const signers = message.accountKeys.filter((key) => key.signer).map((key) => key.pubkey);
  requireProof(
    signers.includes(manifest.creator) && signers.includes(manifest.mint),
    'Creator or fresh mint did not sign the launch.',
  );
  const memos = [...top, ...groups.flatMap((group) => group.instructions)].filter(
    (ix) => ix.programId === MEMO,
  );
  requireProof(
    memos.length === 1 && top.includes(memos[0]) && memos[0].parsed === memo,
    'Launch commitment memo differs.',
  );
  const matched = [];
  for (const [index, ix] of top.entries()) {
    if (ix.programId !== constants.program) continue;
    const params = readInitParams(ix.data);
    if (params) matched.push({ index, ix, params });
  }
  requireProof(matched.length === 1, 'Expected one original-SPL DBC initialization.');
  const { index, ix, params } = matched[0];
  const { pool, baseVault, quoteVault, authority } = poolAddresses(manifest.mint, manifest.config);
  const expected = [
    manifest.config,
    authority,
    manifest.creator,
    manifest.mint,
    constants.quoteMint,
    pool,
    baseVault,
    quoteVault,
  ];
  requireProof(
    expected.every((key, i) => ix.accounts?.[i] === key) &&
      ix.accounts[11] === TOKEN &&
      ix.accounts[12] === TOKEN &&
      ix.accounts[13] === SYSTEM,
    'DBC initialization accounts differ.',
  );
  requireProof(
    params.name === manifest.name && params.symbol === manifest.symbol,
    'DBC name or ticker differs.',
  );
  const inner = groups.find((group) => group.index === index)?.instructions || [];
  const all = [...top, ...groups.flatMap((group) => group.instructions)];
  requireProof(
    all.filter((i) => i.programId === TOKEN).every((i) => typeof i.parsed?.type === 'string'),
    'Unparsed SPL Token instruction.',
  );
  const created = inner.filter(
    (i) =>
      i.programId === SYSTEM &&
      i.parsed?.type === 'createAccount' &&
      i.parsed.info.newAccount === manifest.mint,
  );
  requireProof(
    created.length === 1 && created[0].parsed.info.space === 82 && created[0].parsed.info.owner === TOKEN,
    'Missing fresh SPL mint account.',
  );
  const token = all.filter(
    (i) =>
      i.programId === TOKEN &&
      (i.parsed.info?.mint === manifest.mint || i.parsed.info?.account === manifest.mint),
  );
  const one = (types) => {
    const found = token.filter((i) => types.includes(i.parsed.type));
    requireProof(
      found.length === 1 && inner.includes(found[0]),
      'Unexpected ' + types.join('/') + ' instruction count or parent.',
    );
    return found[0].parsed.info;
  };
  const init = one(['initializeMint', 'initializeMint2']);
  requireProof(
    init.decimals === manifest.decimals && init.mintAuthority === authority && init.freezeAuthority == null,
    'Mint initialization authority or denomination differs.',
  );
  const issue = one(['mintTo', 'mintToChecked']);
  requireProof(
    (issue.amount ?? issue.tokenAmount?.amount) === manifest.solanaAllocation &&
      issue.account === baseVault &&
      issue.mintAuthority === authority,
    'Issued supply, vault or authority differs.',
  );
  const revoke = one(['setAuthority']);
  requireProof(
    revoke.authorityType === 'mintTokens' && revoke.authority === authority && revoke.newAuthority === null,
    'Mint authority did not end at issuance.',
  );
  requireProof(
    !token.some((i) => ['burn', 'burnChecked'].includes(i.parsed.type)),
    'The launch transaction contains a burn.',
  );
  return { slot: tx.slot, baseVault, quoteVault };
}

export function verifyPoolAllocation(manifest, proof, mintInfo) {
  validateManifest(manifest);
  const addresses = poolAddresses(manifest.mint, manifest.config);
  requireProof(
    proof.pool === manifest.pool &&
      proof.baseMint === manifest.mint &&
      proof.config === manifest.config &&
      proof.creator === manifest.creator &&
      proof.quoteMint === constants.quoteMint &&
      proof.configHash === manifest.configHash &&
      proof.baseVault === addresses.baseVault &&
      proof.quoteVault === addresses.quoteVault,
    'Pool account, vaults or config hash differs.',
  );
  requireProof(
    proof.wbtcPair === true &&
      proof.fixedTokenSupplyFlag === 1 &&
      proof.tokenType === 0 &&
      proof.migrationOption === 1 &&
      proof.tokenUpdateAuthority === 1 &&
      proof.baseDecimals === manifest.decimals,
    'Unexpected DBC lifecycle or authority settings.',
  );
  requireProof(
    proof.preMigrationTokenSupply === manifest.solanaAllocation &&
      proof.postMigrationTokenSupply === manifest.solanaAllocation,
    'DBC pre- and post-migration supply must equal the Solana allocation.',
  );
  requireProof(
    mintInfo?.owner === TOKEN && mintInfo.data?.parsed?.type === 'mint',
    'Missing original SPL mint.',
  );
  const raw = mintInfo.data.parsed.info;
  requireProof(
    raw.mintAuthority === null &&
      raw.freezeAuthority === null &&
      raw.decimals === manifest.decimals &&
      amount(raw.supply) <= BigInt(manifest.solanaAllocation),
    'Mint supply or authorities violate the cap.',
  );
  return {
    cap: manifest.cap,
    solanaAtGenesis: manifest.solanaAllocation,
    bitcoinAtGenesis: String(BigInt(manifest.cap) - BigInt(manifest.solanaAllocation)),
    currentSplSupply: raw.supply,
  };
}

async function rpc(url, method, params) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(14000),
  });
  if (!response.ok) throw new Error('Solana RPC returned HTTP ' + response.status + '.');
  const result = await response.json();
  if (result.error) throw new Error(result.error.message || 'Solana RPC unavailable.');
  return result.result;
}

const checklist = [
  ['bitcoin', 'Confirmed Bitcoin mainnet transaction and witness commitment'],
  ['record', 'Canonical Kilnmark genesis inscription'],
  ['solana', 'Successful finalized Solana mainnet transaction'],
  ['issue', 'DBC initialization, signed commitment and minted allocation'],
  ['supply', 'Fixed supply before and after migration; mint authority revoked'],
  ['template', 'Published Kilnmark WBTC launch configuration'],
];

export async function inspectMainnetLaunch({ inscriptionId, signature: requestedSignature, rpcUrl } = {}) {
  const checks = checklist.map(([id, label]) => ({ id, label, status: 'pending' }));
  const result = { ok: false, status: 'incomplete', inscriptionId, checks };
  let active = 0;
  const pass = (detail) => {
    Object.assign(checks[active++], { status: 'passed', detail });
  };
  const pending = (detail) => {
    checks[active].detail = detail;
    return result;
  };
  // Network access and missing history are inconclusive; contradictions invalidate the claim.
  let reading = false;
  try {
    requireProof(
      typeof inscriptionId === 'string' && /^[a-f0-9]{64}i0$/.test(inscriptionId),
      'Use a mainnet Bitcoin inscription ID ending in i0.',
    );
    requireProof(
      !requestedSignature || base58(requestedSignature, 64),
      'Incorrect Solana signature encoding.',
    );
    reading = true;
    const { getBitcoinTransaction } = await import('./bitcoin.mjs');
    const bitcoin = await getBitcoinTransaction(inscriptionId);
    reading = false;
    if (
      !Number.isSafeInteger(bitcoin.confirmations) ||
      bitcoin.confirmations < CONFIRMATIONS ||
      !bitcoin.merkleVerified ||
      !bitcoin.witnessVerified
    ) {
      return pending(
        'Requires at least six Bitcoin confirmations and verified transaction and witness inclusion.',
      );
    }
    if (!bitcoin.crossChecked)
      return pending('Waiting for a second Bitcoin provider to corroborate the active block.');
    pass(bitcoin.confirmations + ' confirmations · block ' + bitcoin.blockHeight);
    requireProof(
      bitcoin.inscriptions.length === 1 && bitcoin.inscriptions[0].id === inscriptionId,
      'Expected one inscription at index zero.',
    );
    const ins = bitcoin.inscriptions[0];
    requireProof(
      ins.canonicalEnvelope && ins.contentType === 'application/json',
      'Expected a supported Ordinals JSON envelope.',
    );
    const { manifest, signature } = decodeLaunchInscription(ins.body);
    requireProof(
      !requestedSignature || signature === requestedSignature,
      'Requested signature differs from the inscription.',
    );
    Object.assign(result, { manifest, signature });
    pass('The inscription names the SOL mint, WBTC pool, template digest and Bitcoin ownership key.');

    reading = true;
    const { MAINNET, MAINNET_TEMPLATE, readPoolProof } = await import('./meteora.mjs');
    rpcUrl ??= MAINNET.rpc;
    const [genesis, status, tx] = await Promise.all([
      rpc(rpcUrl, 'getGenesisHash', []),
      rpc(rpcUrl, 'getSignatureStatuses', [[signature], { searchTransactionHistory: true }]),
      rpc(rpcUrl, 'getTransaction', [
        signature,
        { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
      ]),
    ]);
    reading = false;
    requireProof(genesis === constants.solanaGenesis, 'RPC genesis differs from Solana mainnet.');
    if (!tx || status?.value?.[0]?.confirmationStatus !== 'finalized')
      return pending('Finalized transaction history unavailable at this RPC.');
    requireProof(
      status.value[0].err === null && tx.meta?.err === null && status.value[0].slot === tx.slot,
      'Failed or inconsistent finalized transaction.',
    );
    pass('Finalized slot ' + tx.slot);
    verifyLaunchTransaction(manifest, signature, tx);
    pass(manifest.solanaAllocation + ' SPL base units issued to the derived base vault.');
    reading = true;
    const [proof, mint] = await Promise.all([
      readPoolProof(manifest.pool, { rpcUrl }),
      rpc(rpcUrl, 'getAccountInfo', [
        manifest.mint,
        { encoding: 'jsonParsed', commitment: 'finalized', minContextSlot: tx.slot },
      ]),
    ]);
    reading = false;
    if (!mint?.value || !proof) return pending('Finalized pool and mint accounts could not both be read.');
    requireProof(
      Number.isSafeInteger(proof.slot) && proof.slot >= tx.slot,
      'Pool snapshot predates the launch.',
    );
    result.allocation = verifyPoolAllocation(manifest, proof, mint.value);
    pass(result.allocation.bitcoinAtGenesis + ' Bitcoin-side base units at genesis.');
    if (!MAINNET_TEMPLATE)
      return pending('Kilnmark has not published an approved mainnet WBTC launch template.');
    for (const key of ['config', 'configHash', 'cap', 'solanaAllocation', 'decimals']) {
      requireProof(
        manifest[key] === MAINNET_TEMPLATE[key],
        'Launch differs from the published template (' + key + ').',
      );
    }
    pass(manifest.config);
    result.ok = true;
    result.status = 'verified-genesis';
    return result;
  } catch (error) {
    if (reading) return pending(error.message || 'Remote proof unavailable.');
    checks[active].status = 'failed';
    checks[active].detail = error.message || 'Invalid proof.';
    result.status = 'invalid';
    return result;
  }
}
