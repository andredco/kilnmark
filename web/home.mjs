const whole = new Intl.NumberFormat('en-US');
const steps = ['Issue', 'Burn', 'Settle'];

function replay(row, html, amount, evidenceLink, icon) {
  const { summary, summaryUrl } = row;
  const { total, bitcoin, solana } = summary.supply;
  const issued = Number(summary.snapshot.solanaAllocation);
  const startingBitcoin = total - issued;
  const burned = issued - solana;
  const records = [summary.transactions[0], summary.transactions[3], summary.transactions[4]];
  const states = [
    [issued, startingBitcoin, 0, 'The genesis divides the fixed supply between both chains. The Solana mint authority is revoked.'],
    [solana, startingBitcoin, burned, 'The holder burns ' + amount(burned) + ' units on Solana and specifies a Bitcoin-side recipient.'],
    [solana, bitcoin, 0, 'A Bitcoin inscription claims the burn. The recipient now controls the settled units with an ML-DSA-44 key.'],
  ];
  return `<section class="replay-section" aria-labelledby="replay-title">
    <div class="landing-section-head"><div><p class="landing-kicker">Reference issue · Local test</p><h2 id="replay-title">Settlement replay</h2></div><a class="landing-link" href="#/verify/reference">Verify evidence ${icon('north')}</a></div>
    <div class="replay">
      <div class="replay-controls"><div class="replay-token"><img src="./assets/mark.svg" width="34" height="34" alt=""><h3>${html(summary.name)}</h3><span>${html(summary.symbol)}</span></div>
        <div class="replay-steps" role="group" aria-label="Transaction stages">${steps.map((step, i) => `<button data-stage="${i}" type="button" aria-pressed="${i === 0}"><span class="stage-dot" aria-hidden="true"></span>${step}</button>`).join('')}</div>
      </div>
      <div class="replay-ledger" data-cap="${total}">
        <dl class="balance-values">${['Solana', 'Bitcoin', 'Awaiting claim'].map((label, i) => `<div><dt><i class="balance-dot dot-${i}" aria-hidden="true"></i>${label}</dt><dd data-balance="${i}">${amount(states[0][i])}</dd></div>`).join('')}</dl>
        <div class="supply-track" aria-hidden="true">${states[0].slice(0, 3).map((n, i) => `<i class="part-${i}" style="width:${n / total * 100}%"></i>`).join('')}</div>
        <div class="replay-notes" aria-live="polite">${states.map(([a, b, c, note], i) => {
          const href = evidenceLink(records[i].href, summaryUrl);
          return `<div class="replay-note" data-note="${i}" data-values="${a} ${b} ${c}" ${i ? 'hidden' : ''}><p>${html(note)}</p><a href="${html(href)}" target="_blank" rel="noopener">${html(records[i].label)} ${icon('north')}</a></div>`;
        }).join('')}</div>
      </div>
      <div class="replay-bottom"><span><b>${amount(total)} ${html(summary.symbol)}</b> fixed supply</span><button type="button" class="replay-play" data-play><span aria-hidden="true">▶</span> Play replay</button></div>
    </div>
  </section>`;
}

export function homePage({row, hasLoaded, html, icon, amount, evidenceLink, registry}) {
  return `<section class="landing-top" aria-labelledby="landing-title">
    <div class="landing-copy"><div class="network-tag"><i aria-hidden="true"></i> Testnet launchpad</div>
      <h1 id="landing-title">Mint on Solana.<br>Settle on <em>Bitcoin.</em></h1>
      <p>Launch a fixed-supply token across two chains. Bitcoin inscriptions record ownership, and post-quantum keys authorize transfers of settled units.</p>
      <div class="landing-actions"><a class="btn primary" href="#/launch">Launch a token ${icon('arrow')}</a><a class="landing-link" href="#/protocol">Read the standard ${icon('north')}</a></div>
    </div>
    <div class="forge"><picture><source media="(max-width: 600px)" srcset="./assets/kilnmark-forge-640.webp"><img src="./assets/kilnmark-forge.webp" width="1280" height="960" fetchpriority="high" alt="A copper K struck into two stacked graphite minting dies"></picture></div>
  </section>
  ${row ? replay(row, html, amount, evidenceLink, icon) : `<section class="replay-section"><h2>Settlement replay</h2><p role="status">${hasLoaded ? 'The reference issue could not be loaded. Refresh to try again.' : 'Loading the reference transactions…'}</p></section>`}
  <section class="landing-registry"><div class="landing-section-head"><h2>Issue registry</h2><a class="landing-link" href="#/explore">Browse registry ${icon('arrow')}</a></div>${registry}</section>`;
}

export function bindHome(root) {
  const cleanups = [];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const art = root.querySelector('.forge');
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let frame;
    const reset = () => {
      cancelAnimationFrame(frame);
      art.style.removeProperty('--dx');
      art.style.removeProperty('--dy');
    };
    art.onpointermove = (event) => {
      if (motion.matches) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = art.getBoundingClientRect();
        art.style.setProperty('--dx', ((event.clientX - bounds.x) / bounds.width - 0.5) * 12 + 'px');
        art.style.setProperty('--dy', ((event.clientY - bounds.y) / bounds.height - 0.5) * 10 + 'px');
      });
    };
    art.onpointerleave = reset;
    cleanups.push(() => { reset(); art.onpointermove = art.onpointerleave = null; });
  }
  const play = root.querySelector('[data-play]');
  if (play) {
    const buttons = [...root.querySelectorAll('[data-stage]')];
    const notes = [...root.querySelectorAll('[data-note]')];
    const balances = [...root.querySelectorAll('[data-balance]')];
    const bars = [...root.querySelectorAll('.supply-track i')];
    const cap = Number(root.querySelector('[data-cap]').dataset.cap);
    let values = notes[0].dataset.values.split(' ').map(Number);
    let stage = 0, timer = 0, frame = 0;
    function select(next, animate = true) {
      stage = next;
      buttons.forEach((item, i) => item.setAttribute('aria-pressed', String(i === stage)));
      notes.forEach((note, i) => { note.hidden = i !== stage; });
      const target = notes[stage].dataset.values.split(' ').map(Number);
      const from = values.slice();
      bars.forEach((bar, i) => { bar.style.width = (100 * target[i] / cap) + '%'; });
      cancelAnimationFrame(frame);
      const start = performance.now();
      function tick(now) {
        const t = (motion.matches || !animate) ? 1 : Math.min(1, (now - start) / 380);
        values = target.map((n, i) => Math.round(from[i] + (n - from[i]) * (1 - (1 - t) ** 3)));
        balances.forEach((field, i) => { field.textContent = whole.format(values[i]); });
        if (t < 1) frame = requestAnimationFrame(tick);
      }
      tick(start);
    }
    function stop() {
      clearTimeout(timer);
      timer = 0;
      play.innerHTML = '<span aria-hidden="true">▶</span> ' + (stage === 2 ? 'Replay again' : 'Play replay');
    }
    function advance() {
      if (stage === 2) { stop(); return; }
      select(stage + 1);
      if (stage === 2) stop();
      else timer = setTimeout(advance, 2400);
    }
    play.onclick = () => {
      if (timer) { stop(); return; }
      if (stage === 2) select(0);
      play.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pause replay';
      timer = setTimeout(advance, 1800);
    };
    buttons.forEach((button, i) => { button.onclick = () => { select(i); stop(); }; });
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', visibility);
    cleanups.push(() => {
      clearTimeout(timer); cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', visibility);
    });
  }
  return () => cleanups.forEach(fn => fn());
}
