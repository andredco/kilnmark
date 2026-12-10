const api = () => import('./settle-browser.mjs');
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const wallet = () => window.phantom?.solana || window.solana;
let state = {};
let busy = false;

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function savedBurn() {
  try {
    return JSON.parse(localStorage.getItem('kilnmark:holder-burn:v1') || 'null');
  } catch {
    return null;
  }
}

function form() {
  if (state.result) {
    const r = state.result;
    return `<h2>Burn finalized</h2><p>Publish the claim on Bitcoin Signet to settle these units under your post-quantum key.</p><dl class="rule-list"><div><dt>Burned units, base units</dt><dd>${esc(r.amount)}</dd></div><div><dt>Devnet transaction</dt><dd><a target="_blank" rel="noopener" href="https://explorer.solana.com/tx/${esc(r.claim.burnTx)}?cluster=devnet">View burn ↗</a></dd></div></dl><div class="actions"><button class="btn primary" data-a="publish">Inscribe claim →</button><button class="btn secondary" data-a="claim">Download claim</button><button class="btn secondary" data-a="reset">New settlement</button></div>`;
  }
  if (savedBurn()?.state === 'signed')
    return `<h2>Resume signed burn</h2><p>The holder wallet has already signed this burn. Resume it to check finality and retrieve the claim.</p><button class="btn primary" data-a="resume">Resume settlement →</button>`;
  if (state.review) {
    const { account, display, amount } = state.review;
    return `<h2>Review the burn</h2><p>Your wallet will burn <strong>${esc(display)} ${esc(state.asset.genesis.symbol)}</strong> on Solana devnet. Settlement is one-way. You will publish a second transaction on Bitcoin Signet.</p><dl class="rule-list"><div><dt>Source account</dt><dd>${esc(account)}</dd></div><div><dt>Base units</dt><dd>${esc(amount)}</dd></div><div><dt>Owner key fingerprint</dt><dd>${esc(state.key.ownerFingerprint)}</dd></div></dl><div class="actions"><button class="btn primary" data-a="burn">Sign devnet burn</button><button class="btn secondary" data-a="edit">Edit amount</button></div>`;
  }
  if (state.sources) {
    if (!state.sources.accounts.length)
      return `<h2>No spendable balance</h2><p>The connected wallet has no available units of this mint. Switch to a wallet holding the token, then reconnect.</p><button data-a="connect" class="btn secondary">Reconnect wallet</button>`;
    return `<h2>Prepare your settlement</h2><div class="field"><label for="settle-account">Source token account</label><select id="settle-account">${state.sources.accounts.map((a) => `<option value="${esc(a.address)}">${esc(a.display)} ${esc(state.asset.genesis.symbol)} · ${esc(a.address.slice(0, 12))}…</option>`).join('')}</select></div><div class="field"><label for="settle-amount">Amount in ${esc(state.asset.genesis.symbol)}</label><input id="settle-amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(state.display)}"></div><p>Save the private ML-DSA key that will control your settled units.</p><button class="btn secondary" data-a="backup">Download owner key</button><label class="ack"><input type="checkbox" id="settle-ack" ${state.downloaded ? '' : 'disabled'} ${state.ack ? 'checked' : ''}><span>I saved my private owner key.</span></label><button class="btn primary" data-a="review" ${state.ack ? '' : 'disabled'}>Review settlement →</button>`;
  }
  if (state.asset)
    return `<h2>${esc(state.asset.genesis.name)}</h2><p>The genesis inscription has ${esc(state.asset.confirmations)} Signet confirmations. The finalized Solana transaction matches its supply commitment.</p><dl class="rule-list"><div><dt>Devnet mint</dt><dd>${esc(state.asset.genesis.mint)}</dd></div></dl><div class="actions"><button class="btn primary" data-a="connect">Connect holder wallet</button><button class="btn secondary" data-a="reset">Change asset</button></div>`;
  const prior = savedBurn()?.state === 'finalized';
  return `<h2>Find your asset</h2><p>Use the genesis inscription and mint from the token's public test issue.</p><div class="field"><label for="settle-id">Bitcoin Signet genesis inscription</label><input id="settle-id" spellcheck="false" autocomplete="off" placeholder="Transaction ID followed by i0" value="${esc(sessionStorage.getItem('kilnmark:settle-inscription'))}"></div><div class="field"><label for="settle-mint">Solana devnet mint</label><input id="settle-mint" spellcheck="false" autocomplete="off" placeholder="Mint address" value="${esc(sessionStorage.getItem('kilnmark:settle-mint'))}"></div><div class="actions"><button class="btn primary" data-a="find">Verify asset →</button>${prior ? '<button class="btn secondary" data-a="resume">Resume last burn</button>' : ''}</div>`;
}

export function settlePage() {
  const prefill = sessionStorage.getItem('kilnmark:settle-inscription');
  if (prefill && state.prefill && prefill !== state.prefill) state = { prefill };
  if (prefill) state.prefill = prefill;
  return `<header class="content-top"><a class="crumb" href="#/">← Launchpad</a><div class="eyebrow">Holder tools</div><h1 class="title">Move to Bitcoin<span class="period">.</span></h1><p class="subtitle">Move Solana test tokens into a Bitcoin inscription balance that you control.</p></header><div class="panel-grid" id="settlement"><section class="paper-panel">${form()}<div data-feedback class="status" role="status"></div></section><aside class="card-sheet"><div class="micro">Settlement route</div><h3>Solana → Bitcoin</h3><dl class="rule-list"><div><dt>Source</dt><dd>Solana devnet</dd></div><div><dt>Destination</dt><dd>Bitcoin Signet</dd></div><div><dt>Owner authorization</dt><dd>ML-DSA-44</dd></div></dl><p>You pay the Solana test fee for the burn and the Signet miner fee for the claim.</p><a href="#/protocol" class="text-link">Read the standard →</a></aside></div>`;
}

export function bindSettle() {
  const el = document.querySelector('#settlement');
  if (!el) return;
  const card = el.querySelector('section');
  const status = el.querySelector('[data-feedback]');
  function refresh(note) {
    if (!el.isConnected) return;
    card.innerHTML = form() + '<div data-feedback class="status" role="status"></div>';
    bindSettle();
    card.querySelector('[data-feedback]').textContent = note || '';
  }
  function action(name, callback) {
    const button = el.querySelector('[data-a="' + name + '"]');
    if (!button) return;
    button.onclick = async () => {
      if (busy) return;
      busy = true;
      const controls = [...card.querySelectorAll('button:not(:disabled)')];
      controls.forEach((x) => (x.disabled = true));
      status.textContent = 'Working…';
      try {
        await callback();
        refresh();
      } catch (error) {
        const message = error.message || 'Settlement could not finish.';
        if (savedBurn()?.state === 'signed' && name === 'burn') {
          refresh(message);
        } else {
          status.textContent = message;
          controls.forEach((x) => (x.disabled = false));
        }
      } finally {
        busy = false;
      }
    };
  }
  action('find', async () => {
    const id = el.querySelector('#settle-id').value.trim();
    const mint = el.querySelector('#settle-mint').value.trim();
    if (!id || !mint) throw Error('Enter the genesis inscription and the Solana mint.');
    state = { asset: await (await api()).verifyAsset(id, mint) };
  });
  action('connect', async () => {
    const tools = await api();
    state.sources = await tools.listSources(wallet(), state.asset);
    if (!state.key) state.key = tools.createOwnerKey();
  });
  const backup = el.querySelector('[data-a="backup"]');
  if (backup)
    backup.onclick = () => {
      download('kilnmark-settlement-owner.pem', state.key.ownerBackup, 'application/x-pem-file');
      state.downloaded = true;
      el.querySelector('#settle-ack').disabled = false;
    };
  const ack = el.querySelector('#settle-ack');
  if (ack)
    ack.onchange = () => {
      state.ack = ack.checked;
      el.querySelector('[data-a="review"]').disabled = !ack.checked;
    };
  action('review', async () => {
    if (!state.ack) throw Error('Confirm that you saved the owner key.');
    const account = el.querySelector('#settle-account').value,
      display = el.querySelector('#settle-amount').value.trim();
    const amount = (await api()).rawUnits(display, state.asset.genesis.decimals);
    const selected = state.sources.accounts.find((a) => a.address === account);
    if (!selected || BigInt(amount) > BigInt(selected.amount))
      throw Error('Amount exceeds the selected account balance.');
    state.display = display;
    state.review = { account, display, amount };
  });
  action('burn', async () => {
    state.result = await (
      await api()
    ).settle(wallet(), {
      asset: state.asset,
      holder: state.sources.holder,
      source: state.review.account,
      owner: state.key.owner,
      amount: state.review.amount,
      backupAcknowledged: state.ack,
    });
  });
  action('edit', async () => {
    state.review = null;
  });
  action('reset', async () => {
    state = {};
  });
  action('resume', async () => {
    state.result = await (await api()).resumeSettlement();
  });
  action('claim', async () =>
    download('claim.json', JSON.stringify(state.result.claim, null, 2) + '\n', 'application/json'),
  );
  action('publish', async () => {
    const { setFinalizedClaim } = await import('./signet-flow.mjs');
    setFinalizedClaim(state.result);
    location.hash = '#/finish';
  });
}
