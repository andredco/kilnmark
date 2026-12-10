import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { DynamicBondingCurveClient, buildCurve } from '@meteora-ag/dynamic-bonding-curve-sdk';
import { MAINNET, mainnetConnection, buildLaunchTransaction, readConfigProof } from './meteora.mjs';

function required(object, keys) {
  for (const key of keys) {
    if (object?.[key] == null) throw new Error('Missing explicit configuration field: ' + key);
  }
}

// Accept the official SDK BuildCurveParams shape. The economics in this file come from the
// operator, never from input controls on the public launchpad or example SDK fee settings.
export function configurationParameters(input) {
  required(input, ['payer', 'config', 'feeClaimer', 'leftoverReceiver', 'cap', 'solanaAllocation', 'curve']);
  const curve = input.curve;
  required(curve, ['token', 'fee', 'migration', 'liquidityDistribution', 'lockedVesting',
    'activationType', 'percentageSupplyOnMigration', 'migrationQuoteThreshold']);
  required(curve.token, ['tokenType','tokenBaseDecimal','tokenQuoteDecimal','tokenAuthorityOption','totalTokenSupply','leftover']);
  required(curve.fee, ['baseFeeParams','dynamicFeeEnabled','collectFeeMode','creatorTradingFeePercentage',
    'poolCreationFee','enableFirstSwapWithMinFee']);
  required(curve.migration, ['migrationOption','migrationFeeOption','migrationFee']);
  required(curve.migration.migrationFee, ['feePercentage','creatorFeePercentage']);
  required(curve.liquidityDistribution, ['partnerPermanentLockedLiquidityPercentage','partnerLiquidityPercentage',
    'creatorPermanentLockedLiquidityPercentage','creatorLiquidityPercentage']);
  required(curve.lockedVesting, ['totalLockedVestingAmount','numberOfVestingPeriod','cliffUnlockAmount',
    'totalVestingDuration','cliffDurationFromMigrationTime']);
  if (![input.cap,input.solanaAllocation].every(value => typeof value === 'string' &&
    /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= 18446744073709551615n) ||
    BigInt(input.solanaAllocation) >= BigInt(input.cap)) {
    throw new Error('Supply and Solana allocation must leave a positive Bitcoin allocation inside the u64 cap.');
  }
  if (curve.token.tokenType !== 0 || curve.token.tokenAuthorityOption !== 1 ||
    curve.token.tokenQuoteDecimal !== 8 || ![6,7,8,9].includes(curve.token.tokenBaseDecimal) ||
    curve.migration.migrationOption !== 1) {
    throw new Error('Use immutable original SPL mints, 6–9 base decimals, 8 quote decimals and DAMM v2 migration.');
  }
  const built = buildCurve(curve);
  if (built.tokenSupply?.preMigrationTokenSupply.toString() !== input.solanaAllocation ||
    built.tokenSupply.postMigrationTokenSupply.toString() !== input.solanaAllocation) {
    throw new Error('The full DBC token supply, before and after migration, must equal the Solana allocation.');
  }
  const keys = Object.fromEntries(['payer','config','feeClaimer','leftoverReceiver']
    .map(name => [name, new PublicKey(input[name])]));
  if (keys.payer.equals(keys.config) || !PublicKey.isOnCurve(keys.payer.toBuffer()) ||
    !PublicKey.isOnCurve(keys.config.toBuffer())) {
    throw new Error('Use distinct payer and configuration signer public keys.');
  }
  return { ...built, ...keys, quoteMint: new PublicKey(MAINNET.wbtcMint), transferFeeParameters: null };
}

async function simulate(conn, base64) {
  const transaction = VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
  const result = await conn.simulateTransaction(transaction, {
    commitment: 'finalized', sigVerify: false, replaceRecentBlockhash: true,
  });
  return { slot: result.context.slot, ok: result.value.err === null, error: result.value.err,
    unitsConsumed: result.value.unitsConsumed, logs: result.value.logs };
}

async function run(action, filename) {
  if (action === 'inspect-config' && filename) return readConfigProof(filename);
  if (!['config','simulate-launch'].includes(action) || !filename) {
    throw new Error('Usage: node mainnet/meteora-operator.mjs config|simulate-launch <public-parameters.json>');
  }
  const input = JSON.parse(await readFile(filename, 'utf8'));
  const conn = await mainnetConnection(input.rpcUrl);
  const client = new DynamicBondingCurveClient(conn, 'finalized');
  if (action === 'simulate-launch') {
    const draft = await buildLaunchTransaction(client, conn, input.template, input.launch);
    const simulation = await simulate(conn, draft.transactionBase64);
    return { mode: 'simulation-only', pool: draft.pool, mint: draft.mint,
      manifest: draft.manifest, memo: draft.memo, simulation };
  }
  const params = configurationParameters(input);
  if (await conn.getAccountInfo(params.config, 'finalized')) throw new Error('Configuration address already exists.');
  const transaction = await client.partner.createConfig2(params);
  const block = await conn.getLatestBlockhash('finalized');
  transaction.feePayer = params.payer;
  transaction.recentBlockhash = block.blockhash;
  const wire = transaction.serialize({ requireAllSignatures:false, verifySignatures:false }).toString('base64');
  return {
    mode: 'unsigned-configuration', network: 'solana-mainnet', config: input.config,
    quoteMint: MAINNET.wbtcMint, cap: input.cap, solanaAllocation: input.solanaAllocation,
    bitcoinAllocation: (BigInt(input.cap) - BigInt(input.solanaAllocation)).toString(),
    decimals: input.curve.token.tokenBaseDecimal, requiredSigners: [input.payer,input.config],
    lastValidBlockHeight: block.lastValidBlockHeight, transactionBase64: wire,
    simulation: await simulate(conn, wire),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await run(process.argv[2],process.argv[3]), null, 2)); }
  catch(error) { console.error(error.message); process.exitCode = 1; }
}
