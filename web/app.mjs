import { mainnetPage, bindMainnetPage } from './mainnet-ui.mjs';
import { mountFlowMotion } from './flow-motion.mjs';
import { bindReplay } from './replay.mjs';
import { homePage, bindHome } from './home.mjs';
import { stagePublicIssue, restorePublicStage } from './public-flow.mjs';
import { showFinish, bindFinish } from './signet-flow.mjs';

const root = document.querySelector('#content');
const base = new URL('./', document.baseURI);
const git = 'https://github.com/andredco/kilnmark';
const reference = new URL('evidence/summary.json', base).href;
const issues = new Map();
const status = { canLaunch: false, canVerify: false };
let hasLoaded = false;
let publicAnchor;
const mainnetRoutes = ['mainnet', 'terminal', 'markets', 'mainnet-proof'];
let disposeMainnet;
let lastView = '';
let issuanceMode;
let disposeHome;
let disposeReplay;

const paths = {
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  north: 'M5 19 18 6M7 6h11v11',
  back: 'm14 5-7 7 7 7',
  plus: 'M12 4v16M4 12h16',
  search: 'M20 20l-4.2-4.2M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  verify: 'm4 12 5 5L20 6',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5m-3-14-3 18',
  supply: 'M3 7 12 3l9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4',
  route: 'M2 8h16m-4-4 4 4-4 4m8 4H6m4-4-4 4 4 4',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4m-4 3v4',
};
const icon = (id, cls = '') =>
  `<svg class="${cls}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;
function html(value = '') {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}
function amount(value) {
  try {
    return BigInt(value).toLocaleString('en-US');
  } catch {
    return '—';
  }
}
function short(value) {
  value = String(value || '');
  return value.length > 30 ? `${value.slice(0, 13)}…${value.slice(-10)}` : value;
}
function sameOrigin(value, context = base) {
  const url = new URL(value, context);
  if (url.origin !== location.origin) throw Error('Evidence is outside this launchpad.');
  return url.href;
}
function evidenceLink(value, summaryUrl) {
  if (!value) return '';
  try {
    if (value.startsWith('/evidence/')) return new URL(value.slice(1), base).href;
    if (value.startsWith('evidence/')) return new URL(value, base).href;
    const parsed = new URL(value, summaryUrl);
    return parsed.origin === location.origin || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}
function networkLabel(s) {
  const btc = String(s.networks?.bitcoin || '').toLowerCase();
  const sol = String(s.networks?.solana || '').toLowerCase();
  if (btc.includes('regtest') || sol.includes('local')) return 'Local test';
  if (btc.includes('signet') || btc.includes('testnet') || sol.includes('devnet')) return 'Test network';
  return 'See network records';
}
function identifier(label, value) {
  if (!value) return '';
  return `<div class="identifier"><div><span class="micro">${html(label)}</span><code>${html(value)}</code></div><button type="button" class="copy-id" data-copy="${html(value)}" aria-label="Copy ${html(label)}">Copy</button></div>`;
}
async function json(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw Error(typeof e.error === 'string' ? e.error : `Request failed (${r.status}).`);
  }
  return r.json();
}
const api = (path) => new URL(`api/${path}`, base);
function post(path, body) {
  return json(api(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
function coin() {
  return `<svg class="coin" aria-hidden="true" viewBox="0 0 50 50"><circle cx="25" cy="25" r="24" fill="#332419"/><circle cx="25" cy="25" r="21.5" fill="none" stroke="#edb478" stroke-width=".6" stroke-dasharray="1.2 1.1"/><circle cx="25" cy="25" r="18" fill="none" stroke="#aa6f37" stroke-width=".55"/><path d="m13 21 12-6 12 6-12 6Zm1 5 11 5.5L36 26m-22 5 11 5.5L36 31" fill="none" stroke="#ffb85e" stroke-width="2"/></svg>`;
}
function head(kicker, title, description) {
  return `<header class="content-top"><a class="crumb" href="#/">${icon('back')} Launchpad</a><div class="eyebrow">${kicker}</div><h1 class="title">${title}<span class="period">.</span></h1><p class="subtitle">${description}</p></header>`;
}
function listRows(data) {
  if (!data.length)
    return `<p class="empty">${hasLoaded ? 'No matching issues in this registry.' : 'Loading the issue registry…'}</p>`;
  return `<table class="table"><thead><tr><th>Token</th><th>Supply</th><th class="network-col">Network</th><th><span class="sr-only">View issue</span></th></tr></thead><tbody>${data
    .map(({ id, summary: s }) => {
      const url = `#/issue/${encodeURIComponent(id)}`;
      return `<tr><td><a class="issue-ident" href="${url}">${coin()}<span><span class="issue-name">${html(s.name)}</span><span class="issue-symbol">${html(s.symbol)}</span></span></a></td><td><span class="num">${amount(s.supply?.total)}</span></td><td class="network-col"><span class="net-label">${html(networkLabel(s))}</span></td><td><a class="row-arrow" href="${url}" aria-label="View ${html(s.name)}">${icon('arrow')}</a></td></tr>`;
    })
    .join('')}</tbody></table>`;
}
function anchorLink(full = false) {
  if (
    !publicAnchor ||
    !/^https:\/\/explorer\.solana\.com\/tx\/[1-9A-HJ-NP-Za-km-z]+\?cluster=devnet$/.test(
      publicAnchor.explorerUrl,
    )
  )
    return '';
  return `<aside class="anchor-note"><span class="stamp">Public checkpoint</span><div><p>The local reference replay is timestamped on Solana devnet.</p>${full ? `<code>SHA-256 · ${html(publicAnchor.sha256)}</code>` : ''}</div><a class="text-link" href="${html(publicAnchor.explorerUrl)}" target="_blank" rel="noopener">View devnet checkpoint ${icon('north')}</a></aside>`;
}
function home() {
  const row = issues.get('reference');
  return homePage({
    row, hasLoaded, html, icon, amount, evidenceLink,
    registry: listRows([...issues.values()].slice(-3).reverse()),
  });
}
function explore() {
  return (
    head(
      'Public register',
      'Issue registry',
      'Browse the reference and test issues, or inspect a mainnet registration using its Bitcoin inscription ID.',
    ) +
    `<div class="registry-mainnet"><a class="text-link" href="#/mainnet-proof">Verify a mainnet inscription</a></div><label class="field-label" for="search">Find an issue</label><div class="search-wrap">${icon('search')}<input class="search" type="search" id="search" placeholder="Search by token, symbol or transaction ID" autocomplete="off"></div><div class="all-table" id="results">${listRows([...issues.values()].reverse())}</div><form class="paper-panel public-lookup" id="lookup-form"><h2>Look up a public issue</h2><p>Inspect a Kilnmark genesis inscription on Bitcoin Signet and its matching Solana devnet launch.</p><div class="field"><label for="lookup-id">Signet inscription ID</label><div class="lookup-input"><input id="lookup-id" placeholder="Transaction ID followed by i0" required spellcheck="false" autocomplete="off"><button class="btn secondary" type="submit">Look up ${icon('arrow')}</button></div></div><div id="lookup-status" class="status" role="status"></div></form>`
  );
}
function launch() {
  const local = status.canLaunch && issuanceMode !== 'public';
  return (
    head(
      'New issue',
      'Launch a token',
      local
        ? 'Create a test issue on isolated Bitcoin and Solana networks. Local test units have no monetary value.'
        : 'Create your test allocation on Solana devnet, then inscribe its genesis on Bitcoin Signet. You will need a funded test wallet on each network.',
    ) +
    `<div class="panel-grid"><form id="issue-form" class="paper-panel" data-mode="${local ? 'local' : 'public'}"><h2>Issue details</h2>${status.canLaunch ? `<div class="field"><label for="network-mode">Network</label><select id="network-mode"><option value="local" ${local ? 'selected' : ''}>Local validator + regtest</option><option value="public" ${local ? '' : 'selected'}>Solana devnet + Bitcoin Signet</option></select></div>` : '<div class="network-chip">Solana devnet · Bitcoin Signet</div>'}<div class="fieldgrid"><div class="field"><label for="token-name">Token name</label><input id="token-name" name="name" required maxlength="40" placeholder="e.g. Copper Edition" autocomplete="off"></div><div class="field"><label for="token-symbol">Symbol</label><input id="token-symbol" name="symbol" required maxlength="10" pattern="[A-Z][A-Z0-9]{0,9}" placeholder="e.g. COPR" title="Use 1–10 uppercase letters or numbers, starting with a letter." autocapitalize="characters" autocomplete="off" spellcheck="false"></div></div>
  <div class="fieldgrid"><div class="field"><label for="total">Total supply</label><input class="amount" id="total" name="totalSupply" required inputmode="numeric" pattern="[1-9][0-9]{0,15}" maxlength="16" placeholder="1000000" autocomplete="off"></div><div class="field"><label for="btc">Bitcoin allocation</label><input class="amount" id="btc" name="bitcoinAllocation" required inputmode="numeric" pattern="0|[1-9][0-9]{0,15}" maxlength="16" placeholder="250000" autocomplete="off"></div></div>
  <p class="settle"><strong>Settlement is one-way.</strong> Redeeming units on Solana credits the same amount on Bitcoin. Those units stay on Bitcoin.</p><div class="actions"><button type="submit" class="btn primary">${local ? 'Launch local issue' : 'Prepare test issue'} ${icon('arrow')}</button>${local ? '' : '<button type="button" class="btn secondary" id="download-request">Export request</button>'}</div><div id="issue-status" class="status" role="status"></div></form>
  <aside class="card-sheet"><div class="micro">Supply allocation</div><h3 id="preview-name">New issue</h3><div class="allocation"><span id="split" style="width:0"></span></div><dl class="rule-list"><div><dt>Bitcoin</dt><dd id="btc-out">—</dd></div><div><dt>Solana</dt><dd id="sol-out">—</dd></div><div><dt>Supply cap</dt><dd id="cap-out">—</dd></div></dl><p>${local ? 'The local issuer creates fresh test keys and records the resulting transaction evidence.' : 'The Bitcoin allocation belongs to a new post-quantum key you save. Your Solana wallet receives the Solana allocation.'}</p><div class="actions"><a class="text-link" href="#/finish">Resume a public test issue ${icon('arrow')}</a></div></aside></div>`
  );
}
function details(row) {
  if (!row)
    return (
      head(
        'Issue record',
        hasLoaded ? 'Issue unavailable' : 'Loading issue',
        hasLoaded ? 'This issue does not appear in the registry.' : 'Retrieving the issue record…',
      ) + `<a class="btn secondary" href="#/explore">Open registry ${icon('arrow')}</a>`
    );
  const { summary: s, id, summaryUrl } = row,
    tx = s.transactions || [];
  const pct = (Number(s.supply?.bitcoin) / Number(s.supply?.total)) * 100;
  return (
    head(
      'Issue record',
      html(s.name),
      `${html(s.symbol)} · ${html(networkLabel(s))} · ${html(s.standard || 'Kilnmark')}`,
    ) +
    `<section class="stats"><div><span class="micro">Total supply</span><b>${amount(s.supply?.total)}</b></div><div><span class="micro">Bitcoin units</span><b>${amount(s.supply?.bitcoin)}</b></div><div><span class="micro">Solana units</span><b>${amount(s.supply?.solana)}</b></div></section>
   <div class="panel-grid"><section class="paper-panel"><h2>Transaction records</h2><ul class="proof-list">${tx
     .map((t) => {
       const link = evidenceLink(t.href, summaryUrl);
       return `<li><a href="${html(link)}" target="_blank" rel="noopener noreferrer"><span class="chain">${html(t.chain)}</span><span><strong>${html(t.label)}</strong><span class="txid">${html(short(t.id))}</span></span>${icon('north')}</a></li>`;
     })
     .join(
       '',
     )}</ul>${!tx.length ? '<p class="muted">No transaction records supplied.</p>' : ''}${id === 'reference' ? anchorLink(true) : ''}<div class="identifiers">${identifier('Solana mint', s.mint)}${identifier('Bitcoin genesis inscription', s.genesisInscription)}</div></section><aside class="card-sheet"><div class="micro">Evidence</div><h3>Verify this issue</h3><p>Check the published records and inspect which checks passed.</p><div class="actions"><a class="btn primary" href="#/verify/${encodeURIComponent(id)}">Open verifier ${icon('arrow')}</a></div><div class="allocation"><span style="width:${Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0}%"></span></div><dl class="rule-list"><div><dt>Bitcoin network</dt><dd>${html(s.networks?.bitcoin)}</dd></div><div><dt>Solana network</dt><dd>${html(s.networks?.solana)}</dd></div></dl><a class="text-link" href="${html(summaryUrl)}" download>Issue summary ${icon('north')}</a>${s.replay ? `<p class="micro-note"><a class="text-link" href="${html(evidenceLink(s.replay, summaryUrl))}" download>Download replay bundle ${icon('north')}</a></p>` : ''}</aside></div>`
  );
}
function verifyPage(id) {
  const rows = [...issues.values()];
  return (
    head(
      'Public evidence',
      'Verify an issue',
      'Run the verifier against a published transaction bundle. Each result identifies the check that was performed.',
    ) +
    `<div class="panel-grid"><form class="paper-panel" id="verify-form"><h2>Issue verification</h2><div class="field"><label for="verify-issue">Select an issue</label><select required id="verify-issue">${rows.map((r) => `<option value="${html(r.id)}" ${r.id === id ? 'selected' : ''}>${html(r.summary.name)} (${html(r.summary.symbol)})</option>`).join('')}</select></div><button type="submit" class="btn primary" ${rows.length ? '' : 'disabled'}>Verify evidence ${icon('verify')}</button><div id="verify-status" class="status" role="status"></div></form><aside class="card-sheet"><div class="micro">Independent verification</div><h3>Run it yourself</h3><p>The open-source verifier lets you inspect the rules and reproduce the result on your own computer.</p><div class="actions"><a class="text-link" href="${git}" target="_blank" rel="noopener">Verifier source ${icon('north')}</a></div></aside></div><div id="verify-anchor">${(id || 'reference') === 'reference' ? anchorLink(true) : ''}</div>`
  );
}
function protocol() {
  return (
    head(
      'Standard · v0.1',
      'The protocol',
      'Kilnmark defines a fixed-supply asset with Bitcoin inscription balances and an allocation that can circulate on Solana.',
    ) +
    `<div class="panel-grid"><article class="reading"><section><h2>Issue once</h2><p>A genesis inscription identifies the official Solana mint, total supply and initial allocations. The Solana mint authority is revoked after issuance.</p></section><section><h2>Settle into Bitcoin</h2><p>An owner burns Solana units and identifies a post-quantum destination key. An inscription cites the finalized burn, and the protocol verifier credits the destination once.</p></section><section><h2>Transfer ownership</h2><p>Bitcoin-side owners authorize transfers with ML-DSA-44 signatures. An independent indexer replays the accepted inscriptions and checks balances. Bitcoin orders the records, while the Kilnmark rules define their meaning.</p></section></article><aside class="card-sheet"><div class="micro">Reference implementation</div><h3>Open standard</h3><p>The specification, test vectors and verifier are available in the project repository.</p><div class="actions"><a class="btn secondary" href="${git}/tree/main/protocol" target="_blank" rel="noopener">Read the standard ${icon('north')}</a><a class="btn primary" href="#/settle">Move to Bitcoin ${icon('arrow')}</a></div></aside></div>`
  );
}
function render(moveFocus = false) {
  const [route = 'home', rawId = ''] = (location.hash.replace(/^#\/?/, '') || 'home').split('/');
  let id;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = '';
  }
  const type = ['home', 'launch', 'explore', 'issue', 'verify', 'protocol', 'finish', 'settle', ...mainnetRoutes].includes(
    route,
  )
    ? route
    : 'missing';
  const content = {
    ...Object.fromEntries(mainnetRoutes.map(r => [r, () => mainnetPage(r)])),
    home,
    launch,
    explore,
    issue: () => details(issues.get(id)),
    verify: () => verifyPage(id),
    protocol,
    settle: () => head('Holder tools', 'Move to Bitcoin', 'Loading the settlement form…'),
    finish: () =>
      head(
        'Bitcoin Signet',
        'Finish an inscription',
        'Publish a Bitcoin record for a finalized Solana devnet issuance or settlement.',
      ) + `<div id="finish-work">${showFinish()}</div>`,
    missing: () =>
      head('Navigation', 'Page unavailable', 'Open the launchpad or registry using the navigation above.'),
  };
  const label = {
    mainnet: 'Prepare a mainnet launch', terminal: 'Bitcoin terminal', markets: 'WBTC markets', 'mainnet-proof': 'Verify a mainnet launch',
    home: 'Inscription launchpad',
    explore: 'Issue registry',
    launch: 'Launch a token',
    issue: 'Issue record',
    verify: 'Verify an issue',
    protocol: 'Protocol',
    settle: 'Move to Bitcoin',
    finish: 'Finish an issue',
    missing: 'Page unavailable',
  };
  disposeMainnet?.();
  disposeMainnet = undefined;
  disposeReplay?.();
  disposeReplay = undefined;
  if (lastView === 'home' && type === 'home') {
    const update = document.createElement('template');
    update.innerHTML = home();
    for (const section of ['.replay-section', '.landing-registry']) {
      root.querySelector(section).replaceWith(update.content.querySelector(section));
    }
  } else {
    disposeHome?.();
    disposeHome = undefined;
    root.innerHTML = content[type]();
    if (type === 'home') disposeHome = bindHome(root);
  }
  if (type === 'home') {
    disposeReplay = bindReplay(root);
    root.querySelector('[data-watch]').disabled = !issues.has('reference');
  }
  if (mainnetRoutes.includes(type)) disposeMainnet = bindMainnetPage(root, type, id);
  document.title = `${label[type]} — Kilnmark`;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const active = (type === 'launch' ? 'home' : type === 'issue' ? 'explore' : type) === a.dataset.nav;
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (type === 'explore') bindLookup();
  if (type === 'explore')
    document.querySelector('#search').addEventListener('input', (event) => {
      const query = event.target.value.trim().toLowerCase();
      const rows = [...issues.values()]
        .reverse()
        .filter((r) =>
          [
            r.summary.name,
            r.summary.symbol,
            r.summary.mint,
            ...(r.summary.transactions || []).map((t) => t.id),
          ]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(query)),
        );
      document.querySelector('#results').innerHTML = listRows(rows);
    });
  if (type === 'issue') {
    root.querySelectorAll('[data-copy]').forEach(
      (button) =>
        (button.onclick = async () => {
          try {
            await navigator.clipboard.writeText(button.dataset.copy);
            button.textContent = 'Copied';
          } catch {
            const selection = getSelection();
            const range = document.createRange();
            range.selectNodeContents(button.closest('.identifier').querySelector('code'));
            selection.removeAllRanges();
            selection.addRange(range);
            button.textContent = 'Selected';
          }
        }),
    );
  }
  if (type === 'settle')
    import('./settle.mjs')
      .then(({ settlePage, bindSettle }) => {
        if (location.hash === '#/settle') {
          root.innerHTML = settlePage();
          bindSettle();
        }
      })
      .catch(() => {
        if (location.hash === '#/settle')
          root.innerHTML = head(
            'Holder tools',
            'Settlement unavailable',
            'Reload to retry loading the settlement module.',
          );
      });
  if (type === 'finish') bindFinish(document.querySelector('#finish-work'));
  if (type === 'launch') bindLaunch();
  if (type === 'verify') bindVerify();
  if (moveFocus) {
    window.scrollTo(0, 0);
    root.focus({ preventScroll: true });
  }
  mountFlowMotion(root, type, lastView !== type);
  lastView = type;
}
function download(filename, data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindLookup() {
  const form = document.querySelector('#lookup-form'),
    out = document.querySelector('#lookup-status'),
    input = document.querySelector('#lookup-id');
  let lastId = '';
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = input.value.trim().toLowerCase();
    if (!/^[0-9a-f]{64}i0$/.test(id)) {
      input.setCustomValidity('Enter a 64-character Bitcoin transaction ID followed by i0.');
      input.reportValidity();
      return;
    }
    const button = form.querySelector('button');
    button.disabled = true;
    out.textContent = 'Checking Bitcoin Signet and Solana devnet…';
    lastId = id;
    try {
      const { readPublicIssue } = await import('./settle-browser.mjs');
      const genesis = await readPublicIssue(id);
      if (id !== lastId) return;
      const btc = BigInt(genesis.cap) - BigInt(genesis.solanaAllocation);
      const btcUrl = `https://mempool.space/signet/tx/${id.slice(0, 64)}`,
        solUrl = `https://explorer.solana.com/tx/${encodeURIComponent(genesis.launchTx)}?cluster=devnet`;
      out.innerHTML = `<h3>${html(genesis.name)} <small>${html(genesis.symbol)}</small></h3><p>Verified issue on Bitcoin Signet and Solana devnet.</p><dl class="rule-list"><div><dt>Initial Bitcoin units</dt><dd>${amount(btc)}</dd></div><div><dt>Initial Solana units</dt><dd>${amount(genesis.solanaAllocation)}</dd></div><div><dt>Solana mint</dt><dd>${html(genesis.mint)}</dd></div></dl><div class="actions"><a class="text-link" href="${btcUrl}" target="_blank" rel="noopener">Bitcoin genesis ↗</a><a class="text-link" href="${solUrl}" target="_blank" rel="noopener">Solana launch ↗</a><a class="btn secondary" id="asset-settle" href="#/settle">Move to Bitcoin ${icon('arrow')}</a></div>`;
      out.querySelector('#asset-settle').onclick = () => {
        try {
          sessionStorage.setItem('kilnmark:settle-inscription', id);
          sessionStorage.setItem('kilnmark:settle-mint', genesis.mint);
        } catch {}
      };
    } catch (err) {
      if (id === lastId) out.textContent = `Could not verify the public issue. ${err.message}`;
    } finally {
      button.disabled = false;
    }
  });
  input.oninput = () => {
    input.setCustomValidity('');
    lastId = '';
    out.textContent = '';
  };
}

function bindLaunch() {
  const form = document.querySelector('#issue-form'),
    out = document.querySelector('#issue-status');
  const local = form.dataset.mode === 'local';
  const { name, symbol, totalSupply, bitcoinAllocation } = form.elements;
  const preview = () => {
    symbol.value = symbol.value.toUpperCase();
    const trimmed = name.value.trim();
    name.setCustomValidity(
      name.value &&
        (!trimmed || new TextEncoder().encode(trimmed).length > 64 || /[\u0000-\u001f\u007f]/.test(trimmed))
        ? 'Use a name of up to 40 characters and 64 UTF-8 bytes.'
        : '',
    );
    totalSupply.setCustomValidity(
      /^\d+$/.test(totalSupply.value) && BigInt(totalSupply.value) > BigInt(Number.MAX_SAFE_INTEGER)
        ? 'Use at most 9,007,199,254,740,991 units.'
        : '',
    );
    document.querySelector('#preview-name').textContent = name.value.trim() || 'New issue';
    const valid = /^[1-9]\d*$/.test(totalSupply.value) && /^(0|[1-9]\d*)$/.test(bitcoinAllocation.value);
    const total = valid ? BigInt(totalSupply.value) : 0n,
      btc = valid ? BigInt(bitcoinAllocation.value) : 0n;
    bitcoinAllocation.setCustomValidity(
      valid && btc >= total ? 'Bitcoin allocation must be smaller than the total supply.' : '',
    );
    const ok = valid && btc < total;
    document.querySelector('#split').style.width = ok ? `${Number((btc * 10000n) / total) / 100}%` : '0';
    for (const [key, val] of [
      ['btc-out', btc],
      ['sol-out', total - btc],
      ['cap-out', total],
    ])
      document.getElementById(key).textContent = ok ? amount(val) : '—';
  };
  const readRequest = () => ({
    name: name.value.trim(),
    symbol: symbol.value,
    totalSupply: totalSupply.value,
    bitcoinAllocation: bitcoinAllocation.value,
  });
  const mode = document.querySelector('#network-mode');
  mode?.addEventListener('change', () => {
    const request = readRequest();
    issuanceMode = mode.value;
    render();
    const updated = document.querySelector('#issue-form');
    for (const [key, value] of Object.entries(request)) updated.elements[key].value = value;
    updated.dispatchEvent(new Event('input'));
  });
  form.addEventListener('input', preview);
  document.querySelector('#download-request')?.addEventListener('click', () => {
    preview();
    if (!form.reportValidity()) return;
    download('issue.json', readRequest());
    out.innerHTML =
      '<p><strong>Issue request downloaded.</strong> Run it locally with <code>npm run issue -- --request issue.json --out ./issue</code>.</p>';
  });
  if (!local) restorePublicStage(form, out);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    preview();
    if (!form.reportValidity()) return;
    const data = {
      name: name.value.trim(),
      symbol: symbol.value,
      totalSupply: totalSupply.value,
      bitcoinAllocation: bitcoinAllocation.value,
    };
    if (!data.name) {
      name.focus();
      return;
    }
    if (!local) {
      await stagePublicIssue(data, form, out);
      return;
    }
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    out.textContent = 'Submitting local issue…';
    try {
      const job = await post('launch', data);
      let state = job;
      while (state.status === 'running' || state.status === 'queued') {
        out.textContent = 'Issuing on the local Bitcoin and Solana networks. This may take a minute.';
        await new Promise((resolve) => setTimeout(resolve, 1800));
        state = await json(api(`launch/${encodeURIComponent(job.id)}`));
      }
      if (state.status !== 'complete') throw Error(state.error || 'Local issuance could not be completed.');
      const url = sameOrigin(state.summaryUrl, base);
      const summary = await json(url);
      issues.set(job.id, { id: job.id, summaryUrl: url, summary });
      out.innerHTML = `<p><strong>Issue complete.</strong> <a class="inline" href="#/issue/${encodeURIComponent(job.id)}">Open transaction records ${icon('arrow')}</a></p>`;
    } catch (e) {
      out.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  });
}
function bindVerify() {
  const form = document.querySelector('#verify-form'),
    out = document.querySelector('#verify-status');
  document.querySelector('#verify-issue').onchange = (e) => {
    out.replaceChildren();
    document.querySelector('#verify-anchor').innerHTML =
      e.target.value === 'reference' ? anchorLink(true) : '';
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const row = issues.get(document.querySelector('#verify-issue').value);
    if (!row) return;
    const button = form.querySelector('button');
    button.disabled = true;
    let checking = true;
    out.setAttribute('aria-busy', 'true');
    form.querySelector('select').disabled = true;
    out.textContent = 'Checking transaction evidence…';
    try {
      const result = status.canVerify
        ? await post('verify', { id: row.id })
        : await (await import('./verify-browser.mjs')).verifyExample(row.summaryUrl, (message) => {
            if (checking && out.isConnected) out.textContent = message;
          });
      out.innerHTML = `<strong>${result.ok ? 'Verification passed' : 'Verification did not pass'}</strong><ul class="checks">${(result.checks || []).map((c) => `<li><span class="check" data-passed="${Boolean(c.passed)}">${c.passed ? '✓' : '×'}</span>${html(c.label)}</li>`).join('')}</ul>${result.error ? `<p>${html(result.error)}</p>` : ''}`;
    } catch (e) {
      out.textContent = `Could not verify this bundle. ${e.message}`;
    } finally {
      checking = false;
      out.setAttribute('aria-busy', 'false');
      form.querySelector('select').disabled = false;
      button.disabled = false;
    }
  });
}
async function load() {
  // Static hosts have no API. Skip probing one on the published GitHub Pages site.
  const hosted = location.hostname.endsWith('github.io');
  const results = await Promise.allSettled([
    json(reference),
    hosted ? null : json(api('status')),
    json(new URL('evidence/devnet-anchor.json', base)),
  ]);
  if (results[2].status === 'fulfilled') publicAnchor = results[2].value;
  if (results[0].status === 'fulfilled')
    issues.set('reference', { id: 'reference', summaryUrl: reference, summary: results[0].value });
  if (results[1].status === 'fulfilled' && results[1].value) Object.assign(status, results[1].value);
  if (status.canVerify) {
    const list = await json(api('issues')).catch(() => ({ issues: [] }));
    await Promise.allSettled(
      (list.issues || [])
        .filter((i) => i.id !== 'reference')
        .map(async (i) => {
          const url = sameOrigin(i.summaryUrl);
          issues.set(i.id, { id: i.id, summaryUrl: url, summary: await json(url) });
        }),
    );
  }
  hasLoaded = true;
  if (['finish', 'settle', 'protocol', ...mainnetRoutes].includes(lastView)) return;
  if (lastView === 'launch' && Array.from(root.querySelectorAll('#issue-form input[name]')).some((input) => input.value))
    return;
  if (lastView === 'explore' && document.querySelector('#search')?.value) {
    document.querySelector('#search').dispatchEvent(new Event('input'));
    return;
  }
  render();
}
document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  root.focus();
});
window.addEventListener('hashchange', () => render(true));
render();
load();
