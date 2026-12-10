import {
  mountMainnetIssuer,
  mountMainnetRecovery,
  hasMainnetLaunchReceipt,
} from './mainnet-issuer.mjs';
const escape = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const external = (href, label) =>
  `<a class="mn-link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)} <span aria-hidden="true">↗</span></a>`;
const date = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const archiveTx =
  'b70bb87cf66929ff6b64ec057c01f029aec190ef972932db2580fd3b64f1fc44';
const sample =
  '521f8eccffa4c41a3a7728dd012ea5a4a02feed81f41159231251ecf1e5c79dai0';
const marketExample = 'GkqdcT3tukS2F4jnx66M7TYi6dB8GwBCEtra3RUiYedn';
const wbtc = '5XZw2LKTyrfvfiskJ78AMpackRjPcyCif1WhUsPDuVqQ';
const btcExplorer = 'https://mempool.space';
const solExplorer = 'https://explorer.solana.com';
const asset = (name) =>
  new URL('evidence/' + name, new URL('./', document.baseURI));
const fmt = (value) => {
  try {
    return BigInt(value).toLocaleString('en-US');
  } catch {
    return 'Unavailable';
  }
};
function fields(rows) {
  return `<dl class="mn-details">${rows
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(
      ([label, val]) =>
        `<div><dt>${escape(label)}</dt><dd>${escape(val)}</dd></div>`,
    )
    .join('')}</dl>`;
}
function download(name, value) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2) + '\n'], {
      type: 'application/json',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function workspace(route, title, description, body) {
  const tabs = [
    ['mainnet', 'Launch'],
    ['terminal', 'Bitcoin terminal'],
    ['markets', 'WBTC markets'],
    ['mainnet-proof', 'Verify a launch'],
  ];
  return `<header class="mn-header"><p class="eyebrow">Mainnet workspace</p><h1>${title}</h1><p class="subtitle">${description}</p></header>
    <nav aria-label="Mainnet workspace" class="mn-tabs">${tabs.map(([key, text]) => `<a href="#/${key}" ${key === route ? 'aria-current="page"' : ''}>${text}</a>`).join('')}</nav>${body}`;
}
function receiptPanel() {
  return `<section class="mn-box" aria-labelledby="receipt-title"><p class="micro">Kilnmark reference archive</p><h2 id="receipt-title">Bitcoin receipts</h2><p>Two independent timestamps commit to the exact bytes of the local reference replay on Bitcoin mainnet.</p>
  <div data-receipts aria-live="polite">Loading receipts…</div>
  <div class="mn-actions"><button type="button" class="btn secondary" data-check-archive>Verify archive</button><a class="mn-link" href="${asset('replay.json.ots')}" download>Download .ots</a></div>
  <div class="status" data-archive-status role="status"></div></section>`;
}
export function mainnetPage(route) {
  if (route === 'terminal')
    return workspace(
      route,
      'Bitcoin terminal',
      'Inspect mainnet blocks, transactions and inscription evidence.',
      `
    <section class="tip-strip" aria-label="Latest Bitcoin block"><div><span class="micro">Bitcoin mainnet · Tip</span><strong data-tip-height>Reading…</strong></div><div><span class="micro">Block hash</span><code data-tip-hash>Connecting to Bitcoin data sources</code></div><button type="button" class="btn secondary" data-refresh-tip>Refresh</button></section>
    <div class="mn-grid"><section class="mn-box"><p class="micro">Chain lookup</p><h2>Inspect a record</h2><form data-btc-search><label for="btc-query">Transaction ID, inscription ID, block hash or height</label><input id="btc-query" autocomplete="off" spellcheck="false" required placeholder="Paste an ID or enter a block height"><div class="mn-actions"><button class="btn primary">Inspect record</button></div></form>
    <div class="mn-examples"><button type="button" data-example="${archiveTx}">Archive transaction</button><button type="button" data-example="${sample}">External inscription example</button></div>
    <div data-btc-output class="mn-output" role="status"></div></section>${receiptPanel()}</div>`,
    );
  if (route === 'markets')
    return workspace(
      route,
      'WBTC markets',
      'Read finalized Meteora accounts and inspect the reserves behind a pool.',
      `
    <div class="mn-grid"><section class="mn-box"><p class="micro">Meteora DBC</p><h2>Inspect a pool</h2><form data-pool-form><label for="pool-address">Solana pool address</label><input id="pool-address" required spellcheck="false" autocomplete="off" placeholder="DBC pool public key"><div class="mn-actions"><button class="btn primary">Read pool</button></div></form><div class="mn-examples"><button type="button" data-wbtc-example>Inspect external WBTC pool</button></div><div class="mn-output" data-pool-output role="status"></div></section>
    <section class="mn-box"><p class="micro">Solana mainnet</p><h2>Market infrastructure</h2><div data-sol-network class="mn-output" role="status">Reading program and mint accounts…</div><div class="mn-actions"><button class="btn secondary" data-sol-refresh>Refresh accounts</button></div></section></div>`,
    );
  if (route === 'mainnet-proof')
    return workspace(
      route,
      'Verify a launch',
      'Check whether a Bitcoin inscription and a finalized Meteora issue belong to the same Kilnmark asset.',
      `
    <div class="mn-grid"><section class="mn-box"><p class="micro">Cross-chain evidence</p><h2>Check an issuance</h2><form data-profile-form><label for="profile-id">Bitcoin mainnet inscription ID</label><input required id="profile-id" spellcheck="false" autocomplete="off" placeholder="Reveal transaction ID followed by i0"><label for="profile-sig">Solana launch signature <small>optional</small></label><input id="profile-sig" spellcheck="false" autocomplete="off" placeholder="Discovered from the inscription"><div class="mn-actions"><button class="btn primary">Check both chains</button></div></form><div data-profile-result class="mn-output" role="status"></div></section>${receiptPanel()}</div>`,
    );
  return workspace(
    route,
    'Prepare a launch',
    'Set up a token for a WBTC-denominated Meteora launch and review its publication status.',
    `
    <div class="mn-grid"><section class="mn-box"><p class="micro">Creator workspace</p><h2>Token details</h2><form data-main-launch><label for="mn-name">Token name</label><input id="mn-name" name="name" required maxlength="32" placeholder="Ember" autocomplete="off">
    <div class="mn-duo"><div><label for="mn-symbol">Symbol</label><input id="mn-symbol" name="symbol" required maxlength="10" pattern="[A-Za-z0-9]{1,10}" placeholder="EMBER" autocomplete="off"></div><div><label for="mn-buy">First buy <small>WBTC · optional</small></label><input name="firstBuyWbtc" id="mn-buy" inputmode="decimal" placeholder="0.00000000" pattern="[0-9]+([.][0-9]{1,8})?" autocomplete="off"></div></div>
    <label for="mn-url">Website or X profile <small>optional</small></label><input id="mn-url" name="website" type="url" placeholder="https://" autocomplete="off"><div class="mn-actions"><button class="btn primary">Review launch</button></div></form><div data-launch-review class="mn-output" role="status"></div></section>
    <section class="mn-box"><p class="micro">Release settings</p><h2>Mainnet issuance</h2><div data-template-info>Reading release configuration…</div><div class="mn-actions"><a class="mn-link" href="#/launch">Use the test issuer</a><button type="button" class="mn-link" data-recover>Resume a signed launch</button></div><div data-recovery></div></section></div>`,
  );
}
function showError(node, error) {
  if (node.isConnected)
    node.textContent = error?.message || 'Request failed. Try again.';
}
async function receipts(root, signal) {
  const list = root.querySelector('[data-receipts]'),
    status = root.querySelector('[data-archive-status]');
  const button = root.querySelector('[data-check-archive]');
  let proof;
  async function readProof() {
    const response = await fetch(asset('bitcoin-anchor.json'), {
      signal,
      cache: 'no-cache',
    });
    if (!response.ok) throw Error('Could not load the timestamp receipt.');
    proof = await response.json();
    if (signal.aborted) return;
    list.innerHTML = proof.paths
      .map(
        (p) =>
          `<div class="mn-receipt"><strong>Block ${fmt(p.height)}</strong>${external(btcExplorer + '/tx/' + p.txid, 'Transaction')}<a class="mn-hash" href="#/terminal/${escape(p.txid)}">${escape(p.txid)}</a></div>`,
      )
      .join('');
  }
  button.onclick = async () => {
    button.disabled = true;
    status.textContent =
      'Hashing the replay and checking both timestamp paths…';
    try {
      if (!proof) await readProof();
      const [mod, archive] = await Promise.all([
        import('./timestamp-mainnet.mjs'),
        fetch(asset('replay.json'), { signal, cache: 'no-cache' }),
      ]);
      if (!archive.ok) throw Error('Could not read the original replay bytes.');
      const paths = await mod.verifyTimestamp(
        await archive.arrayBuffer(),
        proof,
      );
      if (signal.aborted) return;
      status.innerHTML = `<strong>Both transaction and header paths match.</strong><p>Checking the active Bitcoin chain…</p>`;
      const { getBitcoinBlock } = await import('./mainnet-bitcoin.mjs');
      const attestations = await Promise.allSettled(
        paths.map(async (p) => {
          const block = await getBitcoinBlock(p.height, { signal });
          if ((block.blockHash || block.hash) !== p.blockHash)
            throw Error('Block hash differs from this receipt.');
          return p;
        }),
      );
      if (signal.aborted) return;
      const matches = attestations.filter(
        (r) => r.status === 'fulfilled',
      ).length;
      status.innerHTML = `<strong>${matches === paths.length ? 'Verified on Bitcoin mainnet' : 'Archive paths verified; live chain check incomplete'}</strong><p>${matches} of ${paths.length} referenced blocks match the active chain.</p>${fields([['Archive SHA-256', proof.sha256]])}<a class="mn-link" href="${asset('replay.json')}" download>Download original archive</a>`;
    } catch (e) {
      showError(status, e);
    } finally {
      button.disabled = false;
    }
  };
  await readProof().catch((e) => showError(list, e));
}
function attachTerminal(root, signal, initial) {
  const form = root.querySelector('[data-btc-search]'),
    out = root.querySelector('[data-btc-output]');
  const input = form.querySelector('input'),
    inspect = form.querySelector('button');
  const refresh = root.querySelector('[data-refresh-tip]');
  const hash = root.querySelector('[data-tip-hash]'),
    height = root.querySelector('[data-tip-height]');
  async function tip() {
    refresh.disabled = true;
    try {
      const { getBitcoinTip } = await import('./mainnet-bitcoin.mjs');
      const t = await getBitcoinTip({ signal });
      if (signal.aborted) return;
      height.textContent = fmt(t.height);
      hash.textContent = t.blockHash;
    } catch (e) {
      if (!signal.aborted) {
        height.textContent = 'Unavailable';
        showError(hash, e);
      }
    } finally {
      refresh.disabled = false;
    }
  }
  let seq = 0;
  async function search(query) {
    if (!query) return;
    const id = ++seq;
    inspect.disabled = true;
    input.value = query;
    out.textContent = 'Reading the public chain and checking the record…';
    try {
      const { lookupBitcoin } = await import('./mainnet-bitcoin.mjs');
      const record = await lookupBitcoin(query, { signal });
      if (signal.aborted || id !== seq) return;
      const tx = record.type === 'transaction';
      const ins = record.inscriptions || [];
      const blockHash = record.blockHash;
      const rows = tx
        ? [
            ['Transaction ID', record.txid],
            ['Block', record.blockHeight],
            ['Confirmations', record.confirmations],
            [
              'Transaction inclusion',
              record.merkleVerified ? 'Merkle branch verified' : 'Unconfirmed',
            ],
            [
              'Inscription witness',
              record.witnessVerified
                ? 'BIP141 commitment verified'
                : ins.length
                  ? 'Unverified'
                  : 'No inscription proof requested',
            ],
          ]
        : [
            ['Height', record.height],
            ['Block hash', blockHash],
            ['Transactions', fmt(record.txCount)],
            ['Merkle root', record.merkleRoot],
            [
              'Mined',
              record.timestamp ? date.format(record.timestamp * 1000) : null,
            ],
            ['Header work', record.proofOfWorkVerified ? 'Verified' : null],
          ];
      const clean = {
        ...record,
        inscriptions: ins.map(({ body, ...meta }) => meta),
      };
      out.innerHTML = `<p class="micro">${tx ? 'Bitcoin transaction' : 'Bitcoin block'}</p><h3>${tx ? (record.confirmed ? 'Confirmed transaction' : 'Unconfirmed transaction') : 'Block ' + fmt(record.height)}</h3>${fields(rows)}
      ${ins
        .map(
          (i) =>
            `<div class="mn-inscription"><strong>Inscription ${escape(i.index)}</strong>${fields(
              [
                ['ID', i.id],
                ['Media type', i.contentType],
                ['Content size', fmt(i.bodySize) + ' bytes'],
              ],
            )}</div>`,
        )
        .join('')}
      <p class="micro-note">${record.crossChecked ? 'Two Bitcoin data providers agree on the active block.' : 'See the source responses in the proof download.'}</p>
      <div class="mn-actions">${external(btcExplorer + (tx ? '/tx/' + record.txid : '/block/' + blockHash), 'View on mempool.space')}<button class="mn-link" type="button" data-dl>Download proof</button></div>`;
      out.querySelector('[data-dl]').onclick = () =>
        download('bitcoin-mainnet-record.json', clean);
    } catch (e) {
      if (id === seq && !signal.aborted) showError(out, e);
    } finally {
      if (id === seq) inspect.disabled = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    search(input.value.trim());
  };
  root
    .querySelectorAll('[data-example]')
    .forEach((b) => (b.onclick = () => search(b.dataset.example)));
  refresh.onclick = tip;
  tip();
  if (initial) search(initial);
}
function decimal(raw, decimals) {
  if (
    !/^\d+$/.test(String(raw)) ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 18
  )
    return 'Unavailable';
  const s = String(raw).padStart(decimals + 1, '0');
  return decimals
    ? s.slice(0, -decimals) +
        (s.slice(-decimals).replace(/0+$/, '')
          ? '.' + s.slice(-decimals).replace(/0+$/, '')
          : '')
    : s;
}
function attachMarkets(root, signal, initial) {
  const form = root.querySelector('[data-pool-form]'),
    output = root.querySelector('[data-pool-output]');
  const network = root.querySelector('[data-sol-network]'),
    refresh = root.querySelector('[data-sol-refresh]');
  const input = form.querySelector('input'),
    button = form.querySelector('button');
  async function networkInfo() {
    refresh.disabled = true;
    network.textContent = 'Reading finalized Solana accounts…';
    try {
      const { readNetworkProof } = await import('./meteora-mainnet.mjs');
      const n = await readNetworkProof();
      if (signal.aborted) return;
      network.innerHTML = `<strong>Finalized at slot ${fmt(n.slot)}</strong>${fields(
        [
          ['Meteora program', n.dbcProgram],
          ['WBTC mint', n.wbtcMint],
          ['Mint decimals', n.wbtcDecimals],
        ],
      )}<div class="mn-actions">${external(solExplorer + '/address/' + n.dbcProgram, 'Program account')}${external(solExplorer + '/address/' + n.wbtcMint, 'WBTC mint')}</div>`;
    } catch (e) {
      if (!signal.aborted) showError(network, e);
    } finally {
      refresh.disabled = false;
    }
  }
  async function poolRead(value) {
    button.disabled = true;
    output.textContent = 'Reading reserve and configuration accounts…';
    try {
      const { readPoolProof, readWbtcQuote } = await import(
        './meteora-mainnet.mjs'
      );
      const p = await readPoolProof(value);
      if (signal.aborted) return;
      output.innerHTML = `<h3>${p.wbtcPair ? 'WBTC pair' : 'Other quote asset'}</h3>${fields(
        [
          ['Base mint', p.baseMint],
          ['Quote mint', p.quoteMint],
          ['Base reserve', decimal(p.baseReserve, p.baseDecimals)],
          ['Quote reserve', decimal(p.quoteReserve, p.quoteDecimals)],
          ['Pool stage', p.isMigrated ? 'Migrated' : 'Bonding curve'],
          [
            'Template',
            p.approvedTemplate
              ? 'Matches release'
              : 'Outside the published Kilnmark template',
          ],
          ['Slot', p.slot],
          ['Quote vault', p.quoteVault],
          ['Configuration', p.config],
        ],
      )}
      <div class="mn-actions">${external(solExplorer + '/address/' + p.pool, 'Pool account')}<button type="button" class="mn-link" data-dl>Download account evidence</button></div>
      ${p.wbtcPair && !p.isMigrated ? `<form data-price><label for="quote-size">Quote a buy in WBTC</label><input id="quote-size" required inputmode="decimal" autocomplete="off" placeholder="0.001"><button class="btn secondary">Get reference quote</button><div data-price-out role="status"></div></form>` : ''}`;
      output.querySelector('[data-dl]').onclick = () =>
        download('meteora-mainnet-pool.json', p);
      const price = output.querySelector('[data-price]');
      if (price)
        price.onsubmit = async (e) => {
          e.preventDefault();
          const o = price.querySelector('[data-price-out]'),
            b = price.querySelector('button');
          b.disabled = true;
          o.textContent = 'Reading a quote at the current slot…';
          try {
            const q = await readWbtcQuote(
              p.pool,
              price.querySelector('input').value.trim(),
            );
            if (!signal.aborted)
              o.innerHTML =
                fields([
                  [
                    'Expected token amount',
                    decimal(q.amountOut, q.baseDecimals),
                  ],
                  [
                    'Minimum after slippage',
                    decimal(q.minimumAmountOut, q.baseDecimals),
                  ],
                  ['Slippage allowance', q.slippageBps + ' bps'],
                  [
                    'Trading fees',
                    decimal(q.feeAmount, q.feeDecimals) +
                      ' units of ' +
                      q.feeMint,
                  ],
                  ['Solana slot', q.slot],
                ]) +
                '<p>Bitcoin holders can use this as a reference price. A sale from Bitcoin requires a return settlement route.</p>';
          } catch (e) {
            showError(o, e);
          } finally {
            b.disabled = false;
          }
        };
    } catch (e) {
      if (!signal.aborted) showError(output, e);
    } finally {
      button.disabled = false;
    }
  }
  refresh.onclick = networkInfo;
  networkInfo();
  form.onsubmit = (e) => {
    e.preventDefault();
    poolRead(input.value.trim());
  };
  root.querySelector('[data-wbtc-example]').onclick = () => {
    input.value = marketExample;
    poolRead(marketExample);
  };
  if (initial) {
    input.value = initial;
    poolRead(initial);
  }
}
function attachProfile(root, signal, initial) {
  const form = root.querySelector('[data-profile-form]'),
    out = root.querySelector('[data-profile-result]');
  const id = form.querySelector('#profile-id'),
    sig = form.querySelector('#profile-sig'),
    button = form.querySelector('button');
  if (initial) id.value = initial;
  form.onsubmit = async (e) => {
    e.preventDefault();
    button.disabled = true;
    out.textContent =
      'Inspecting the Bitcoin witness and reading the Solana issue when available…';
    try {
      const { inspectMainnetLaunch } = await import('./profile-mainnet.mjs');
      const result = await inspectMainnetLaunch({
        inscriptionId: id.value.trim(),
        signature: sig.value.trim() || undefined,
      });
      if (signal.aborted) return;
      const title = result.ok
        ? 'Verified launch genesis'
        : result.status === 'incomplete'
          ? 'Evidence incomplete'
          : 'Launch could not be verified';
      out.innerHTML = `<h3>${title}</h3><ul class="mn-checks">${result.checks.map((c) => `<li><b>${escape(c.status)}</b><span>${escape(c.label)}${c.detail ? `<small>${escape(c.detail)}</small>` : ''}</span></li>`).join('')}</ul><div class="mn-actions"><button type="button" class="mn-link" data-dl>Download findings</button></div>`;
      out.querySelector('[data-dl]').onclick = () =>
        download('kilnmark-mainnet-verification.json', result);
    } catch (err) {
      showError(out, err);
    } finally {
      button.disabled = false;
    }
  };
  if (initial) form.requestSubmit();
}
function attachLaunch(root, signal) {
  const form = root.querySelector('[data-main-launch]'),
    out = root.querySelector('[data-launch-review]');
  const status = root.querySelector('[data-template-info]');
  let template,
    disposeIssuer,
    disposeRecovery,
    revision = 0;
  const recover = root.querySelector('[data-recover]');
  function openRecovery() {
    recover.hidden = true;
    disposeRecovery = mountMainnetRecovery(
      root.querySelector('[data-recovery]'),
    );
  }
  recover.onclick = openRecovery;
  if (hasMainnetLaunchReceipt()) openRecovery();
  signal.addEventListener(
    'abort',
    () => {
      disposeIssuer?.();
      disposeRecovery?.();
    },
    { once: true },
  );
  form.oninput = () => {
    revision++;
    disposeIssuer?.();
    disposeIssuer = undefined;
    out.replaceChildren();
  };
  const ready = import('./meteora-mainnet.mjs')
    .then((mod) => {
      template = mod.MAINNET_TEMPLATE;
      if (!signal.aborted)
        status.innerHTML = `<p>${template ? 'A mainnet template is published. Review the on-chain configuration before signing.' : 'The WBTC quote mint is live. Production issuance is awaiting a published Kilnmark template.'}</p>
      ${fields([
        ['Quote', 'WBTC on Solana'],
        ['Bitcoin registration', 'Genesis proof'],
        ['Selling from Bitcoin', 'Return route unavailable'],
        ['Template', template?.config || 'Unpublished'],
      ])}${external(solExplorer + '/address/' + wbtc, 'Inspect the WBTC mint')}`;
      return mod;
    })
    .catch((e) => {
      showError(status, e);
      return null;
    });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const version = ++revision;
    disposeIssuer?.();
    const data = new FormData(form),
      name = String(data.get('name')).trim(),
      symbol = String(data.get('symbol')).toUpperCase().trim();
    const firstBuy = String(data.get('firstBuyWbtc')).trim() || '0',
      url = String(data.get('website')).trim();
    try {
      if (
        !name ||
        new TextEncoder().encode(name).length > 32 ||
        !/^[A-Z0-9]{1,10}$/.test(symbol)
      )
        throw Error(
          'Use a name up to 32 UTF-8 bytes and a symbol of 1–10 letters or numbers.',
        );
      if (url && new URL(url).protocol !== 'https:')
        throw Error('Use an https website or X profile.');
      if (!/^(0|[1-9]\d*)(\.\d{1,8})?$/.test(firstBuy))
        throw Error('Use a WBTC amount with up to 8 decimal places.');
      await ready;
      if (signal.aborted || version !== revision) return;
      if (template) {
        disposeIssuer = mountMainnetIssuer(
          out,
          { name, symbol, firstBuyWbtc: firstBuy, website: url },
          template,
        );
        return;
      }
      const request = {
        network: 'mainnet',
        stage: 'unsigned-draft',
        name,
        symbol,
        quoteMint: wbtc,
        website: url || null,
        firstBuyWbtc: firstBuy,
      };
      out.innerHTML = `<h3>${escape(name)} · ${escape(symbol)}</h3>${fields([
        ['First buy', firstBuy + ' WBTC'],
        ['Trading pair', symbol + ' / WBTC'],
        ['Publication', 'Unsigned draft'],
        ['Bitcoin proof', 'No inscription submitted'],
      ])}
      <p>Mainnet signing opens once the production supply split, fees and on-chain configuration are published.</p><div class="mn-actions"><button type="button" class="btn secondary" data-export>Download launch draft</button></div>`;
      out.querySelector('[data-export]').onclick = () =>
        download(symbol.toLowerCase() + '-launch-draft.json', request);
    } catch (error) {
      showError(out, error);
    }
  };
}
export function bindMainnetPage(root, route, id) {
  const controller = new AbortController();
  const { signal } = controller;
  if (route === 'terminal' || route === 'mainnet-proof') receipts(root, signal);
  if (route === 'terminal') attachTerminal(root, signal, id);
  if (route === 'markets') attachMarkets(root, signal, id);
  if (route === 'mainnet-proof') attachProfile(root, signal, id);
  if (route === 'mainnet') attachLaunch(root, signal);
  return () => controller.abort();
}
