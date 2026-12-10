let genesis;
let assetGenesis;
let genesisInscription;
let checkpoint;
let funded = [];
let published;
let targetOutput;
let saved = false;
let currentTask = false;
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  );
const signet = () => import('./signet-browser.mjs');
const publicChain = () => import('./publish-browser.mjs');
function download(name, data) {
  const src = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = src;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(src), 1500);
}
function setFinalizedGenesis(result) {
  if (result?.finalized !== true) throw Error('Wait for Solana finalization.');
  if (genesis?.op !== 'genesis' || genesis?.mint !== result.genesis.mint) {
    checkpoint = null;
    funded = [];
    published = null;
    targetOutput = null;
    saved = false;
  }
  genesis = result.genesis;
  assetGenesis = result.genesis;
  genesisInscription = null;
}
function restored(result, output, asset, inscription) {
  genesis = result.genesis;
  assetGenesis = asset;
  genesisInscription = inscription;
  checkpoint = result;
  saved = true;
  funded = [];
  published = null;
  targetOutput = output;
}
function saveCheckpoint() {
  const backup = { kind: 'kilnmark-signet-recovery/1', checkpoint };
  if (targetOutput) backup.fundingOutput = targetOutput;
  if (genesis.op === 'claim') {
    backup.genesisInscription = genesisInscription;
    if (assetGenesis) backup.assetGenesis = assetGenesis;
  }
  download(
    `${String(assetGenesis?.symbol || genesis.symbol || 'kilnmark').toLowerCase()}-signet-private.json`,
    backup,
  );
}
function showFinish() {
  let content;
  const claim = genesis?.op === 'claim';
  const recordFile = claim ? 'claim.json' : 'genesis.json';
  if (published) {
    const txid = esc(published.txid);
    content = `<h2>Reveal submitted</h2><p>Track the Bitcoin Signet transaction until it confirms.</p><dl class="rule-list"><div><dt>Inscription ID</dt><dd>${esc(published.inscriptionId)}</dd></div><div><dt>Miner fee</dt><dd>${esc(published.feeSats)} sats</dd></div><div><dt>Returned to wallet</dt><dd>${esc(published.returnedSats)} sats</dd></div></dl><div class="actions"><button class="btn primary" data-step="status">Check confirmation</button><a class="btn secondary" target="_blank" rel="noopener" href="https://mempool.space/signet/tx/${txid}">View transaction ↗</a><a class="text-link" data-holder href="#/settle">Move tokens to Bitcoin →</a></div>`;
  } else if (checkpoint && saved && targetOutput) {
    const spend = targetOutput.value - checkpoint.feeSats;
    content = `<h2>Review the Signet reveal</h2><p>Your selected output pays a miner fee of <strong>${esc(checkpoint.feeSats)} sats</strong>. The inscription and remaining <strong>${esc(spend)} sats</strong> go to your destination address.</p><dl class="rule-list"><div><dt>Funding output</dt><dd>${esc(targetOutput.txid)}:${esc(targetOutput.vout)}</dd></div><div><dt>Return destination</dt><dd>${esc(checkpoint.destination)}</dd></div></dl><div class="actions"><button data-step="save-output" class="btn secondary">Save funded checkpoint</button></div><label class="ack"><input type="checkbox" id="output-saved" disabled><span>I saved the funded checkpoint and confirm the destination and fee.</span></label><div class="actions"><button data-step="reveal" class="btn primary" disabled>Publish Bitcoin Signet inscription</button></div>`;
  } else if (checkpoint && saved) {
    content = `<h2>Fund the Signet inscription</h2><p>Send at least <strong>${esc(checkpoint.minimumFunding)} Signet sats</strong> in one output to this commit address. Wait for confirmation before revealing.</p><div class="address-block"><span class="micro">Signet commit address</span><code>${esc(checkpoint.commitAddress)}</code></div><dl class="rule-list"><div><dt>Estimated reveal fee</dt><dd>${esc(checkpoint.feeSats)} sats</dd></div><div><dt>Change destination</dt><dd>${esc(checkpoint.destination)}</dd></div></dl><div class="actions"><button class="btn ${funded.length ? 'secondary' : 'primary'}" data-step="funding">Check funding</button><button class="btn secondary" data-step="backup">Save checkpoint again</button></div>${funded.length ? `<div class="field"><label for="funded-output">Confirmed funding output</label><select id="funded-output">${funded.map((u, i) => `<option value="${i}">${esc(u.value)} sats · ${esc(u.txid.slice(0, 14))}…:${esc(u.vout)}</option>`).join('')}</select></div><button class="btn primary" data-step="select-output">Review selected output</button>` : ''}`;
  } else if (checkpoint) {
    content = `<h2>Save the reveal checkpoint</h2><p>This private recovery file lets you finish the inscription after funding. Store it securely before sending any Signet sats.</p><div class="actions"><button class="btn primary" data-step="backup">Download private checkpoint</button></div><label class="ack"><input type="checkbox" id="stored" disabled><span>I saved the checkpoint and understand it controls the Signet funding.</span></label><button class="btn secondary" data-step="continue" disabled>Show funding address</button>`;
  } else if (genesis) {
    content = `<h2>Prepare the Bitcoin inscription</h2><p>${claim ? 'The Solana burn has finalized.' : 'The Solana allocation for <strong>' + esc(genesis.name) + '</strong> has finalized.'} Enter a Bitcoin Signet wallet address to receive the inscription and remaining sats.</p><div class="field"><label for="return-to">Signet destination address</label><input id="return-to" autocomplete="off" spellcheck="false" placeholder="tb1…" required></div><div class="field"><label for="fee-rate">Miner fee rate (sat/vB)</label><input id="fee-rate" type="number" min="1" max="10" value="2" required></div><div class="actions"><button class="btn primary" data-step="prepare">Prepare Signet inscription</button><button class="btn secondary" data-step="genesis">Download ${recordFile}</button></div>`;
  } else {
    content = `<h2>Recover your issue</h2><p>Resume a signed Solana issue saved in this browser, or import the private Signet checkpoint you previously downloaded.</p><div class="actions"><button class="btn primary" data-step="resume">Resume Solana issue</button><label class="btn secondary" for="restore-file">Import checkpoint<input id="restore-file" type="file" accept=".json,application/json" class="file-overlay"></label></div>`;
  }
  return `<div class="panel-grid"><section class="paper-panel finish-panel">${content}<div data-message class="status" role="status"></div></section><aside class="card-sheet"><div class="micro">Network pair</div><h3>Public test issue</h3><dl class="rule-list"><div><dt>Origin</dt><dd>Solana devnet</dd></div><div><dt>Inscription</dt><dd>Bitcoin Signet</dd></div></dl><p>Your post-quantum ownership key and the private Signet reveal checkpoint serve different purposes. Keep both backups.</p><div class="actions"><a class="text-link" href="#/launch">Back to issuer →</a></div></aside></div>`;
}
function bindFinish(container) {
  const box = container.querySelector('.finish-panel');
  const message = box.querySelector('[data-message]');
  const holder = box.querySelector('[data-holder]');
  if (holder)
    holder.onclick = () => {
      try {
        sessionStorage.setItem(
          'kilnmark:settle-inscription',
          genesis.op === 'genesis' ? published.inscriptionId : genesisInscription,
        );
        sessionStorage.setItem('kilnmark:settle-mint', genesis.mint);
      } catch {}
    };
  async function task(fn) {
    if (currentTask) return;
    currentTask = true;
    const active = Array.from(box.querySelectorAll('button')).filter((b) => !b.disabled);
    active.forEach((b) => (b.disabled = true));
    message.textContent = 'Working…';
    try {
      const note = await fn();
      if (box.isConnected) {
        container.innerHTML = showFinish();
        bindFinish(container);
        if (note) container.querySelector('[data-message]').textContent = note;
      }
    } catch (err) {
      message.textContent = err.message || 'Could not complete this step.';
    } finally {
      currentTask = false;
      active.forEach((b) => (b.disabled = false));
    }
  }
  const on = (id, fn) => {
    const el = box.querySelector(`[data-step="${id}"]`);
    if (el) el.onclick = fn;
  };
  on('resume', () =>
    task(async () => {
      setFinalizedGenesis(await (await publicChain()).resumePublicIssue());
    }),
  );
  const file = box.querySelector('#restore-file');
  if (file)
    file.onchange = () =>
      task(async () => {
        if (!file.files?.[0] || file.files[0].size > 1_000_000)
          throw Error('Choose your Kilnmark Signet checkpoint JSON.');
        const backup = JSON.parse(await file.files[0].text());
        const record = backup.kind === 'kilnmark-signet-recovery/1' ? backup.checkpoint : backup;
        // Recreate the descriptor and verify its address before disclosing any funding instruction.
        const btc = await signet();
        if (!record.genesis || !record.commitAddress || !record.secretHex)
          throw Error('This file is not a Kilnmark Signet checkpoint.');
        btc.restoreSignet(record);
        if (record.genesis.op === 'genesis') await (await publicChain()).verifyPublicGenesis(record.genesis);
        else if (record.genesis.op === 'claim' && backup.genesisInscription)
          await (
            await import('./settle-browser.mjs')
          ).verifyClaimContext(record.genesis, backup.genesisInscription);
        else throw Error('Unsupported checkpoint. Use a Kilnmark genesis or claim recovery file.');
        const output = backup.fundingOutput;
        if (
          output &&
          (!/^[0-9a-f]{64}$/.test(output.txid) ||
            !Number.isSafeInteger(output.vout) ||
            output.vout < 0 ||
            !Number.isSafeInteger(output.value) ||
            output.value < record.minimumFunding)
        )
          throw Error('Invalid saved funding output.');
        restored(record, output || null, backup.assetGenesis || record.genesis, backup.genesisInscription);
      });
  on('prepare', () =>
    task(async () => {
      const address = box.querySelector('#return-to').value.trim(),
        rate = Number(box.querySelector('#fee-rate').value);
      if (!address || !Number.isSafeInteger(rate) || rate < 1)
        throw Error('Enter a Signet address and positive whole-number fee rate.');
      checkpoint = await (await signet()).prepareSignet(genesis, address, rate);
      saved = false;
      funded = [];
      published = null;
    }),
  );
  on('genesis', () => download(genesis.op === 'claim' ? 'claim.json' : 'genesis.json', genesis));
  on('backup', () => {
    saveCheckpoint();
    const stored = box.querySelector('#stored');
    if (stored) stored.disabled = false;
  });
  const stored = box.querySelector('#stored');
  if (stored) stored.onchange = () => (box.querySelector('[data-step=continue]').disabled = !stored.checked);
  on('continue', () => {
    if (!stored?.checked) return;
    saved = true;
    container.innerHTML = showFinish();
    bindFinish(container);
  });
  on('funding', () =>
    task(async () => {
      const outputs = await (await signet()).getSignetFunding(checkpoint);
      funded = outputs.filter((u) => u.value >= checkpoint.minimumFunding);
      return funded.length
        ? `${funded.length} confirmed funding output${funded.length === 1 ? '' : 's'} available.`
        : 'No eligible confirmed funding yet. Check again after your transfer confirms.';
    }),
  );
  on('select-output', () =>
    task(async () => {
      const output = funded[Number(box.querySelector('#funded-output').value)];
      if (!output) throw Error('Select a confirmed funding output first.');
      targetOutput = { txid: output.txid, vout: output.vout, value: output.value };
    }),
  );
  const savedInput = box.querySelector('#output-saved');
  on('save-output', () => {
    saveCheckpoint();
    savedInput.disabled = false;
  });
  if (savedInput)
    savedInput.onchange = () => (box.querySelector('[data-step=reveal]').disabled = !savedInput.checked);
  on('reveal', () =>
    task(async () => {
      if (!targetOutput || !savedInput?.checked)
        throw Error('Save and confirm the funded checkpoint before publishing.');
      published = await (await signet()).broadcastSignetReveal(checkpoint, targetOutput);
    }),
  );
  on('status', () =>
    task(async () => {
      const s = await (await signet()).getSignetStatus(published.txid);
      return s.confirmed
        ? `Confirmed at block ${s.blockHeight} with ${s.confirmations} confirmation${s.confirmations === 1 ? '' : 's'}.`
        : 'The reveal is awaiting its first Signet confirmation.';
    }),
  );
}

// The settlement page has checked the on-chain asset and the finalized burn.
function setFinalizedClaim(result) {
  if (
    result?.finalized !== true ||
    result.claim?.op !== 'claim' ||
    !/^[a-f0-9]{64}i[0-9]+$/.test(result.genesisInscription)
  )
    throw Error('Expected a finalized claim and its Bitcoin genesis inscription.');
  if (JSON.stringify(result.claim) !== JSON.stringify(genesis)) {
    genesis = result.claim;
    assetGenesis = result.assetGenesis;
    genesisInscription = result.genesisInscription;
    checkpoint = null;
    funded = [];
    published = null;
    targetOutput = null;
    saved = false;
  }
}
function mountSignet(event, container, context = {}) {
  setFinalizedClaim({
    claim: event,
    finalized: true,
    genesisInscription: context.genesisInscription,
    assetGenesis: context.assetGenesis,
  });
  container.innerHTML = showFinish();
  bindFinish(container);
}
export { setFinalizedGenesis, setFinalizedClaim, showFinish, bindFinish, mountSignet };
