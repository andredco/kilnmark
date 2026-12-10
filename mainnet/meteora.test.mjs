import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import BN from 'bn.js';
import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { DynamicBondingCurveClient, DYNAMIC_BONDING_CURVE_PROGRAM_ID, getMigrationThresholdPrice } from '@meteora-ag/dynamic-bonding-curve-sdk';
import { MAINNET, MAINNET_TEMPLATE, buildLaunchTransaction, parseWbtc, prepareLaunch } from './meteora.mjs';
import { configurationParameters } from './meteora-operator.mjs';

const fresh = () => Keypair.generate().publicKey;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function bank() {
  const conn = new Connection(MAINNET.rpc, 'finalized'), client = new DynamicBondingCurveClient(conn, 'finalized');
  const configKey = fresh(), mint = fresh(), creator = fresh();
  // A deterministic synthetic configuration assembled in the real Anchor account layout.
  const coder = client.program.coder.accounts, kind = 'poolConfig';
  const data = Buffer.alloc(coder.size(kind)), { layout, discriminator } = coder.accountLayouts.get(kind);
  Buffer.from(discriminator).copy(data);
  const account = coder.decode(kind, data);
  Object.assign(account, { quoteMint: new PublicKey(MAINNET.wbtcMint), fixedTokenSupplyFlag: 1,
    tokenType: 0, tokenUpdateAuthority: 1, migrationOption: 1, tokenDecimal: 6,
    preMigrationTokenSupply: new BN('700000000000000'), postMigrationTokenSupply: new BN('700000000000000'),
    creatorPermanentLockedLiquidityPercentage: 100 });
  const params = configurationParameters(sampleOperatorInput());
  account.sqrtStartPrice = params.sqrtStartPrice;
  for (const [index, segment] of params.curve.entries()) account.curve[index] = segment;
  account.migrationQuoteThreshold = params.migrationQuoteThreshold;
  account.migrationSqrtPrice = getMigrationThresholdPrice(params.migrationQuoteThreshold, params.sqrtStartPrice, params.curve);
  account.poolFees.baseFee.cliffFeeNumerator = new BN(2500000);
  layout.encode(account, data.subarray(8));
  const quoteData = Buffer.alloc(82); quoteData[44] = 8; quoteData[45] = 1;
  conn.getAccountInfo = async (key) => {
    if (key.equals(configKey)) return { executable: false, owner:DYNAMIC_BONDING_CURVE_PROGRAM_ID,data };
    if (key.toBase58() === MAINNET.wbtcMint) return { executable:false,owner:TOKEN_PROGRAM_ID,data:quoteData };
    if (key.equals(mint) || key.equals(getAssociatedTokenAddressSync(mint,creator)) ||
      key.equals(getAssociatedTokenAddressSync(new PublicKey(MAINNET.wbtcMint),creator))) return null;
    throw Error('Unexpected test account: ' + key);
  };
  conn.getEpochInfo = async () => ({ epoch: 100 });
  conn.getLatestBlockhash = async () => ({blockhash:fresh().toBase58(),lastValidBlockHeight:1234});
  const owner = generateKeyPairSync('ml-dsa-44').publicKey.export({ type:'spki',format:'der' }).toString('base64');
  return { conn,client,template:{config:configKey.toBase58(),configHash:digest(data),cap:'1000000000000000',
    solanaAllocation:'700000000000000',decimals:6}, input:{creator:creator.toBase58(),
    mint:mint.toBase58(),name:'Test only',symbol:'TEST',owner,metadataUri:'https://example.invalid/token.json'} };
}

test('DBC launch constructor uses the real SDK, commits both allocations, and leaves all signatures empty', async () => {
  const {conn,client,template,input} = bank();
  const draft = await buildLaunchTransaction(client,conn,template,input);
  const tx = Transaction.from(Buffer.from(draft.transactionBase64,'base64'));
  assert.deepEqual(tx.instructions.map(ix=>ix.programId.toBase58()),
    [MAINNET.dbcProgram,'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr']);
  assert.equal(tx.instructions.at(-1).data.toString(),draft.memo);
  assert.equal(draft.manifest.solanaAllocation,template.solanaAllocation);
  assert.equal(draft.manifest.cap,template.cap);
  assert.deepEqual(new Set(tx.signatures.map(x=>x.publicKey.toBase58())),new Set([input.mint,input.creator]));
  assert.ok(tx.signatures.every(x=>x.signature === null));
  const buy = await buildLaunchTransaction(client,conn,template,{...input,firstBuyWbtc:'0.00000100',slippageBps:50});
  const buyTx = Transaction.from(Buffer.from(buy.transactionBase64,'base64'));
  assert.equal(buyTx.instructions.filter(ix=>ix.programId.equals(DYNAMIC_BONDING_CURVE_PROGRAM_ID)).length, 2);
  assert.ok(BigInt(buy.firstBuyEstimate) >= BigInt(buy.minimumBaseOut) && BigInt(buy.minimumBaseOut) > 0n);
  assert.equal(buy.firstBuyWbtc,'100');
  await assert.rejects(buildLaunchTransaction(client,conn,{...template,configHash:'f'.repeat(64)},input),/digest/);
  await assert.rejects(buildLaunchTransaction(client,conn,template,{...input,firstBuyWbtc:'0.03'}),/minimum/);
  await assert.rejects(buildLaunchTransaction(client,conn,{...template,solanaAllocation:'2'},input),/supplies/);
});

test('WBTC amounts use eight decimals, and an unpublished template prevents wallet preparation', async () => {
  assert.equal(parseWbtc('0.00000001'),1n);
  assert.equal(parseWbtc('1.23456789'),123456789n);
  for (const value of ['1e-8','1.000000001','-1','184467440738',NaN]) assert.throws(()=>parseWbtc(value));
  if (!MAINNET_TEMPLATE) await assert.rejects(prepareLaunch({}),/template/);
});

function sampleOperatorInput() {
  return { payer:fresh().toBase58(),config:fresh().toBase58(),feeClaimer:fresh().toBase58(),
    leftoverReceiver:fresh().toBase58(),cap:'1000000000000000',solanaAllocation:'700000000000000',
    curve:{
      token:{tokenType:0,tokenBaseDecimal:6,tokenQuoteDecimal:8,tokenAuthorityOption:1,totalTokenSupply:700000000,leftover:0},
      fee:{baseFeeParams:{baseFeeMode:0,feeSchedulerParam:{startingFeeBps:25,endingFeeBps:25,numberOfPeriod:0,totalDuration:0}},
        dynamicFeeEnabled:false,collectFeeMode:0,creatorTradingFeePercentage:0,poolCreationFee:0,enableFirstSwapWithMinFee:false},
      migration:{migrationOption:1,migrationFeeOption:0,migrationFee:{feePercentage:0,creatorFeePercentage:0}},
      liquidityDistribution:{partnerPermanentLockedLiquidityPercentage:0,partnerLiquidityPercentage:0,
        creatorPermanentLockedLiquidityPercentage:100,creatorLiquidityPercentage:0},
      lockedVesting:{totalLockedVestingAmount:0,numberOfVestingPeriod:0,cliffUnlockAmount:0,totalVestingDuration:0,
        cliffDurationFromMigrationTime:0},activationType:0,percentageSupplyOnMigration:20,migrationQuoteThreshold:0.1,
    }};
}

test('operator computes only the Solana fraction as the fixed DBC token supply', () => {
  const input = sampleOperatorInput();
  const result = configurationParameters(input);
  assert.equal(result.tokenSupply.preMigrationTokenSupply.toString(),input.solanaAllocation);
  assert.equal(result.tokenSupply.postMigrationTokenSupply.toString(),input.solanaAllocation);
  assert.equal(result.quoteMint.toBase58(),MAINNET.wbtcMint);
  assert.throws(()=>configurationParameters({...input,solanaAllocation:'1'}),/DBC token supply/);
  assert.throws(()=>configurationParameters({...input,feeClaimer:null}),/explicit/);
});
