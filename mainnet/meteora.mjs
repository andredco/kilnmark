import { Buffer } from 'buffer';
import BN from 'bn.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Connection, PublicKey, SYSVAR_CLOCK_PUBKEY, TransactionInstruction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, unpackMint } from '@solana/spl-token';
import {
  DynamicBondingCurveClient, DYNAMIC_BONDING_CURVE_PROGRAM_ID, FEE_DENOMINATOR, SwapMode,
  deriveDbcPoolAddress, deriveDbcTokenVaultAddress,
} from '@meteora-ag/dynamic-bonding-curve-sdk';

export const MAINNET = Object.freeze({
  rpc: 'https://solana-rpc.publicnode.com',
  genesisHash: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
  dbcProgram: 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',
  wbtcMint: '5XZw2LKTyrfvfiskJ78AMpackRjPcyCif1WhUsPDuVqQ',
});
const WBTC = new PublicKey(MAINNET.wbtcMint);
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
// Pin only a finalized, publicly reviewed configuration. Cap and allocation are raw integer units.
// { config, configHash, cap, solanaAllocation, decimals }
export const MAINNET_TEMPLATE = null;
const explorer = address => 'https://explorer.solana.com/address/' + address;
const configDigest = bytes => Buffer.from(sha256(bytes)).toString('hex');

function check(condition, message) {
  if (!condition) throw new Error(message);
}
export async function mainnetConnection(rpcUrl = MAINNET.rpc) {
  const url = new URL(rpcUrl);
  check(url.protocol === 'https:', 'Use an HTTPS mainnet RPC endpoint.');
  const conn = new Connection(url.href, { commitment: 'finalized', disableRetryOnRateLimit: true });
  check(await conn.getGenesisHash() === MAINNET.genesisHash, 'RPC genesis is not Solana mainnet.');
  return conn;
}

export async function readNetworkProof({ rpcUrl = MAINNET.rpc } = {}) {
  const conn = await mainnetConnection(rpcUrl);
  const { context, value: [program, mintAccount] } = await conn.getMultipleAccountsInfoAndContext(
    [DYNAMIC_BONDING_CURVE_PROGRAM_ID, WBTC], 'finalized',
  );
  check(DYNAMIC_BONDING_CURVE_PROGRAM_ID.toBase58() === MAINNET.dbcProgram &&
    program?.executable && program.owner.equals(LOADER), 'Meteora DBC program failed verification.');
  const mint = unpackMint(WBTC, mintAccount, TOKEN_PROGRAM_ID);
  check(mint.isInitialized && mint.decimals === 8, 'Unexpected WBTC mint account.');
  return {
    slot: context.slot, commitment: 'finalized', rpcUrl, genesisHash: MAINNET.genesisHash,
    dbcProgram: MAINNET.dbcProgram, wbtcMint: MAINNET.wbtcMint, wbtcDecimals: mint.decimals,
    wbtcSupply: mint.supply.toString(), programExplorerUrl: explorer(MAINNET.dbcProgram),
    mintExplorerUrl: explorer(MAINNET.wbtcMint),
  };
}

function decodeAccount(client, kind, account) {
  check(account && !account.executable && account.owner.equals(DYNAMIC_BONDING_CURVE_PROGRAM_ID),
    'Account is missing or is not owned by Meteora DBC.');
  // The Anchor account decoder checks the account's eight-byte discriminator.
  return client.program.coder.accounts.decode(kind, account.data);
}

export async function readConfigProof(address, { rpcUrl = MAINNET.rpc } = {}) {
  const conn = await mainnetConnection(rpcUrl);
  const client = new DynamicBondingCurveClient(conn, 'finalized');
  const key = new PublicKey(address);
  const {context,value} = await conn.getAccountInfoAndContext(key,'finalized');
  const config = decodeAccount(client, 'poolConfig', value);
  return {
    config: key.toBase58(), configHash: configDigest(value.data), slot: context.slot,
    quoteMint: config.quoteMint.toBase58(), decimals: config.tokenDecimal,
    fixedTokenSupplyFlag: config.fixedTokenSupplyFlag, tokenType: config.tokenType,
    tokenUpdateAuthority: config.tokenUpdateAuthority, migrationOption: config.migrationOption,
    solanaAllocation: config.preMigrationTokenSupply.toString(), postMigrationSupply: config.postMigrationTokenSupply.toString(),
    poolCreationFeeLamports: config.poolCreationFee.toString(), feeClaimer: config.feeClaimer.toBase58(),
    leftoverReceiver: config.leftoverReceiver.toBase58(), initialFeeNumerator: config.poolFees.baseFee.cliffFeeNumerator.toString(),
    feeDenominator: FEE_DENOMINATOR.toString(), creatorTradingFeePercentage: config.creatorTradingFeePercentage,
    migrationQuoteThreshold: config.migrationQuoteThreshold.toString(), explorerUrl: explorer(key.toBase58()),
  };
}

async function readPoolSnapshot(poolAddress, rpcUrl) {
  const pool = new PublicKey(poolAddress);
  const conn = await mainnetConnection(rpcUrl);
  const client = new DynamicBondingCurveClient(conn, 'finalized');
  const bootstrap = await conn.getAccountInfoAndContext(pool, 'finalized');
  const initial = decodeAccount(client, 'virtualPool', bootstrap.value).poolState;
  const configRead = await conn.getAccountInfoAndContext(initial.config, {
    commitment: 'finalized', minContextSlot: bootstrap.context.slot,
  });
  const initialConfig = decodeAccount(client, 'poolConfig', configRead.value);
  // Return one finalized bank snapshot instead of mixing reserve/mint reads across multiple slots.
  const { context, value } = await conn.getMultipleAccountsInfoAndContext([
    pool, initial.config, initial.baseMint, initialConfig.quoteMint, SYSVAR_CLOCK_PUBKEY,
  ], { commitment: 'finalized', minContextSlot: configRead.context.slot });
  const virtualPool = decodeAccount(client, 'virtualPool', value[0]);
  const state = virtualPool.poolState;
  const config = decodeAccount(client, 'poolConfig', value[1]);
  check(state.config.equals(initial.config) && state.baseMint.equals(initial.baseMint) &&
    config.quoteMint.equals(initialConfig.quoteMint), 'Pool account links changed during lookup.');
  check(deriveDbcPoolAddress(config.quoteMint, state.baseMint, state.config).equals(pool) &&
    deriveDbcTokenVaultAddress(pool, config.quoteMint).equals(state.quoteVault) &&
    deriveDbcTokenVaultAddress(pool, state.baseMint).equals(state.baseVault), 'Meteora pool or vault PDA mismatch.');
  check(value[2] && value[3], 'Pool mint account missing.');
  function mint(key, data) {
    check(data.owner.equals(TOKEN_PROGRAM_ID) || data.owner.equals(TOKEN_2022_PROGRAM_ID), 'Invalid mint program.');
    const result = unpackMint(key, data, data.owner);
    check(result.isInitialized, 'Uninitialized mint account.');
    return result;
  }
  const base = mint(state.baseMint, value[2]);
  const quote = mint(config.quoteMint, value[3]);
  check(base.decimals === config.tokenDecimal && value[2].owner.equals(
    config.tokenType === 0 ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID), 'Base mint differs from pool configuration.');
  const configHash = configDigest(value[1].data);
  const proof = {
    slot: context.slot, rpcUrl, genesisHash: MAINNET.genesisHash, commitment: 'finalized',
    pool: pool.toBase58(), config: state.config.toBase58(), configHash, creator: state.creator.toBase58(),
    baseMint: state.baseMint.toBase58(), quoteMint: config.quoteMint.toBase58(),
    baseVault: state.baseVault.toBase58(), quoteVault: state.quoteVault.toBase58(),
    baseReserve: state.baseReserve.toString(), quoteReserve: state.quoteReserve.toString(),
    isMigrated: Boolean(state.isMigrated), baseDecimals: base.decimals, quoteDecimals: quote.decimals,
    baseSupply: base.supply.toString(), preMigrationTokenSupply: config.preMigrationTokenSupply.toString(),
    postMigrationTokenSupply: config.postMigrationTokenSupply.toString(),
    fixedTokenSupplyFlag: config.fixedTokenSupplyFlag, tokenType: config.tokenType,
    migrationOption: config.migrationOption, tokenUpdateAuthority: config.tokenUpdateAuthority,
    wbtcPair: config.quoteMint.equals(WBTC) && value[3].owner.equals(TOKEN_PROGRAM_ID) && quote.decimals === 8,
    approvedTemplate: Boolean(MAINNET_TEMPLATE && MAINNET_TEMPLATE.config === state.config.toBase58() &&
      MAINNET_TEMPLATE.configHash === configHash),
    explorerUrl: explorer(pool.toBase58()),
  };
  check(value[4]?.data.length === 40, 'Solana clock account unavailable.');
  const clock = value[4].data;
  return { proof, virtualPool, config, client, clock };
}

export async function readPoolProof(poolAddress, { rpcUrl = MAINNET.rpc } = {}) {
  return (await readPoolSnapshot(poolAddress, rpcUrl)).proof;
}

// The finalized bank clock and pool reserves used to quote are read in the same RPC snapshot.
export async function readWbtcQuote(poolAddress, amountWbtc, { rpcUrl = MAINNET.rpc, slippageBps = 50 } = {}) {
  const amount = parseWbtc(amountWbtc);
  check(amount > 0n, 'Enter a positive WBTC buy amount.');
  check(Number.isInteger(slippageBps) && slippageBps >= 0 && slippageBps < 10000, 'Invalid slippage in basis points.');
  const { proof, virtualPool, config, client, clock } = await readPoolSnapshot(poolAddress, rpcUrl);
  check(proof.wbtcPair, 'This DBC pool does not quote in the verified Solana WBTC mint.');
  check(proof.tokenType === 0, 'Kilnmark quotes require an original SPL base mint.');
  check(!proof.isMigrated && virtualPool.poolState.quoteReserve.lt(config.migrationQuoteThreshold),
    'The bonding curve has completed. Request a quote from the graduated pool.');
  const currentPoint = new BN(config.activationType === 0
    ? clock.readBigUInt64LE(0).toString() : clock.readBigInt64LE(32).toString());
  check(currentPoint.gte(virtualPool.poolState.activationPoint), 'The pool trading start is in the future.');
  const result = client.pool.swapQuote2({
    config, virtualPool, swapBaseForQuote: false, swapMode: SwapMode.ExactIn,
    amountIn: new BN(amount.toString()), slippageBps, hasReferral: false,
    eligibleForFirstSwapWithMinFee: false, currentPoint,
  });
  check(result.amountLeft.isZero() && !result.excludedTransferFeeAmountOut.isZero(),
    'The curve cannot fill the entire requested buy.');
  const feeOnBase = config.collectFeeMode === 1;
  return {
    pool: proof.pool, slot: proof.slot, baseMint: proof.baseMint, quoteMint: proof.quoteMint,
    baseDecimals: proof.baseDecimals, quoteDecimals: proof.quoteDecimals, slippageBps,
    amountIn: amount.toString(), amountOut: result.excludedTransferFeeAmountOut.toString(),
    minimumAmountOut: result.minimumAmountOut.toString(),
    feeAmount: result.tradingFee.add(result.protocolFee).add(result.referralFee).toString(),
    feeMint: feeOnBase ? proof.baseMint : proof.quoteMint,
    feeDecimals: feeOnBase ? proof.baseDecimals : proof.quoteDecimals, explorerUrl: proof.explorerUrl,
  };
}

export function parseWbtc(value) {
  check(typeof value === 'string' && /^(0|[1-9][0-9]*)(\.[0-9]{1,8})?$/.test(value), 'Enter WBTC with up to eight decimal places.');
  const [whole, fractional = ''] = value.split('.');
  const units = BigInt(whole) * 100000000n + BigInt(fractional.padEnd(8, '0'));
  check(units <= 18446744073709551615n, 'Amount exceeds the SPL token limit.');
  return units;
}

// The operator can exercise the same transaction construction and simulate without a release pin.
// prepareLaunch() below is the public wallet entry point and accepts only the baked-in reviewed template.
export async function buildLaunchTransaction(client, conn, template, input) {
  const configKey = new PublicKey(template.config);
  const account = await conn.getAccountInfo(configKey, 'finalized');
  const config = decodeAccount(client, 'poolConfig', account);
  check(configDigest(account.data) === template.configHash, 'Configuration differs from its reviewed digest.');
  check(config.quoteMint.equals(WBTC) && config.tokenType === 0 && config.tokenUpdateAuthority === 1 &&
    config.migrationOption === 1 && config.fixedTokenSupplyFlag === 1 &&
    config.tokenDecimal === template.decimals && config.preMigrationTokenSupply.toString() === template.solanaAllocation &&
    config.postMigrationTokenSupply.toString() === template.solanaAllocation,
    'Configuration must use WBTC, immutable SPL issuance, equal fixed supplies, and DAMM v2 migration.');
  const creator = new PublicKey(input.creator), mint = new PublicKey(input.mint);
  check(PublicKey.isOnCurve(creator.toBytes()) && PublicKey.isOnCurve(mint.toBytes()) && !mint.equals(creator),
    'Use a wallet payer and a distinct fresh signer for the token mint.');
  check(!(await conn.getAccountInfo(mint, 'finalized')), 'The chosen token mint already exists.');
  const uri = input.metadataUri ?? '';
  check(typeof uri === 'string' && Buffer.byteLength(uri) <= 200, 'Metadata URI exceeds 200 bytes.');
  if (uri.startsWith('data:application/json,')) {
    const metadata = JSON.parse(decodeURIComponent(uri.slice('data:application/json,'.length)));
    check(metadata && typeof metadata === 'object' && metadata.name === input.name && metadata.symbol === input.symbol,
      'Inline metadata must identify the reviewed token.');
  } else if (uri) {
    const url = new URL(uri);
    check(url.protocol === 'https:' && !url.username && !url.password, 'Use a public HTTPS token metadata URI.');
  }
  const pool = deriveDbcPoolAddress(WBTC, mint, configKey);
  const { prepareLaunchCommitment } = await import('./profile.mjs');
  const commitment = await prepareLaunchCommitment({
    name: input.name, symbol: input.symbol, owner: input.owner, mint: mint.toBase58(),
    config: template.config, configHash: template.configHash, creator: creator.toBase58(),
    pool: pool.toBase58(), cap: template.cap, solanaAllocation: template.solanaAllocation, decimals: template.decimals,
  });
  const params = {
    name: input.name, symbol: input.symbol, uri, payer: creator,
    poolCreator: creator, config: configKey, baseMint: mint,
  };
  const buy = parseWbtc(input.firstBuyWbtc ?? '0');
  let tx, minimumBaseOut = '0', firstBuyEstimate = '0';
  if (buy > 0n) {
    const explicitMinimum = input.minimumBaseOut !== undefined;
    const slippage = input.slippageBps ?? (explicitMinimum ? 0 : undefined);
    check(Number.isInteger(slippage) && slippage >= 0 && slippage < 10000,
      'Review slippage or specify a minimum token output before including a first buy.');
    if (explicitMinimum) {
      check(typeof input.minimumBaseOut === 'string' && /^[1-9][0-9]*$/.test(input.minimumBaseOut),
        'Review a positive minimum token output before including a first buy.');
    }
    const estimate = client.pool.getQuoteFromInputAmount({
      config, swapBaseForQuote: false, swapMode: SwapMode.ExactIn, amountIn: new BN(buy.toString()),
      slippageBps: slippage, hasReferral: false, eligibleForFirstSwapWithMinFee: config.enableFirstSwapWithMinFee === 1,
    });
    firstBuyEstimate = estimate.excludedTransferFeeAmountOut.toString();
    minimumBaseOut = explicitMinimum ? input.minimumBaseOut : estimate.minimumAmountOut.toString();
    check(!estimate.amountLeft || estimate.amountLeft.isZero(), 'The first buy exceeds the available curve.');
    check(BigInt(minimumBaseOut) > 0n && BigInt(minimumBaseOut) <= BigInt(firstBuyEstimate),
      'The configured curve cannot fill the reviewed minimum token output.');
    tx = await client.creator.createPoolWithFirstBuy({ createPoolParam: params, firstBuyParam: {
      buyer: creator, receiver: creator, buyAmount: new BN(buy.toString()),
      minimumAmountOut: new BN(minimumBaseOut), referralTokenAccount: null,
    } });
  } else {
    tx = await client.creator.createPool(params);
  }
  tx.add(new TransactionInstruction({ programId: MEMO, keys: [], data: Buffer.from(commitment.memo, 'utf8') }));
  const {blockhash, lastValidBlockHeight} = await conn.getLatestBlockhash('finalized');
  tx.feePayer = creator; tx.recentBlockhash = blockhash;
  const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return { transactionBase64: bytes.toString('base64'), requiredSigners: [creator.toBase58(), mint.toBase58()],
    pool: pool.toBase58(), mint: mint.toBase58(), firstBuyWbtc: buy.toString(),
    lastValidBlockHeight, firstBuyEstimate, minimumBaseOut, poolCreationFeeLamports: config.poolCreationFee.toString(),
    initialFeeNumerator: config.poolFees.baseFee.cliffFeeNumerator.toString(), feeDenominator: FEE_DENOMINATOR.toString(),
    feeClaimer: config.feeClaimer.toBase58(), leftoverReceiver: config.leftoverReceiver.toBase58(), ...commitment };
}

export async function prepareLaunch(input, { rpcUrl = MAINNET.rpc } = {}) {
  check(MAINNET_TEMPLATE, 'Mainnet issuance is awaiting a funded, reviewed Kilnmark template.');
  const conn = await mainnetConnection(rpcUrl);
  return buildLaunchTransaction(new DynamicBondingCurveClient(conn, 'finalized'), conn, MAINNET_TEMPLATE, input);
}
