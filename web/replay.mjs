const stages = [
  { name: 'Issue', position: 0, record: '01-issue.json' },
  { name: 'Burn', position: 50, record: '04-burn.json' },
  { name: 'Settle', position: 100, record: '05-claim.json' },
];
const duration = 6000;
const burnAt = 36;
const claimAt = 78;

function playbackIcon(name) {
  const shapes = {
    play: '<path d="m7 4 12 8-12 8Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
    restart: '<path d="M4 5v5h5M5 9a8 8 0 1 1-1 6"/>',
  };
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
}

export function replay(row, html, amount, evidenceLink, icon) {
  const { summary, summaryUrl } = row;
  const { total, bitcoin, solana } = summary.supply;
  const issued = Number(summary.snapshot.solanaAllocation);
  const originalBitcoin = total - issued;
  const burned = issued - solana;
  const symbol = html(summary.symbol);
  const states = [
    [issued, originalBitcoin, 0],
    [solana, originalBitcoin, burned],
    [solana, bitcoin, 0],
  ];
  const notes = [
    'The issuer mints the Solana allocation and revokes mint authority. The genesis inscription assigns the Bitcoin allocation.',
    `The holder burns ${amount(burned)} ${symbol} on Solana and commits to a Bitcoin-side recipient key.`,
    `A Bitcoin inscription credits ${amount(burned)} ${symbol} to the recipient’s ML-DSA-44 ownership key.`,
  ];
  const records = stages.map(({ record }) => summary.transactions.find(tx => tx.file === record));
  return `<section class="replay-section" aria-labelledby="replay-title">
    <div class="landing-section-head"><div><p class="landing-kicker">Reference issue · Local test</p><h2 id="replay-title">Settlement replay</h2></div><a class="landing-link" href="#/verify/reference">Verify evidence</a></div>
    <div class="tx-player" data-replay data-current="0">
      <header class="tx-header">
        <div class="tx-issue"><a href="#/issue/reference">${html(summary.name)}</a><span>${symbol}</span></div>
        <span class="tx-cap"><b>${amount(total)}</b> fixed supply</span>
      </header>
      <div class="tx-stage-tabs" role="group" aria-label="Transaction stages">${stages.map(({name}, i) => `
        <button type="button" data-stage="${i}" aria-pressed="${i === 0}">
          <span class="tx-stage-pip" aria-hidden="true"></span>${name}
        </button>`).join('')}
      </div>
      <div class="tx-instrument">
        <dl class="tx-balances">
          ${[[0, 'Solana'], [2, 'Awaiting claim'], [1, 'Bitcoin']].map(([index, label]) => `
            <div class="tx-amount tx-amount-${index}"><dt>${label}</dt><dd data-balance="${index}">${amount(states[0][index])}</dd></div>`).join('')}
        </dl>
        <div class="tx-lane" aria-hidden="true">
          <div class="tx-lane-axis"></div><div class="tx-lane-fill"></div>
          <i class="tx-node tx-origin"></i><i class="tx-node tx-escrow"></i><i class="tx-node tx-destination"></i>
          <div class="tx-packet"><i></i><i></i><i></i><i></i></div>
        </div>
      </div>
      <div class="tx-records" aria-live="polite" aria-atomic="true">
        ${stages.map((_, i) => {
          const tx = records[i];
          const link = tx && evidenceLink(tx.href, summaryUrl);
          return `<div class="tx-record replay-note" data-note="${i}" data-values="${states[i].join(' ')}" ${i ? 'hidden' : ''}>
            <p>${notes[i]}</p>${link ? `<a href="${html(link)}" target="_blank" rel="noopener">${html(tx.label)} ${icon('north')}</a>` : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="tx-transport">
        <button type="button" class="tx-play" data-play><span data-play-icon>${playbackIcon('play')}</span><span data-play-label>Play replay</span></button>
        <div class="tx-scrub-wrap">
          <div class="tx-time-track" aria-hidden="true"><i></i><b></b><b></b></div>
          <input type="range" min="0" max="100" step="1" value="0" aria-label="Settlement replay position" aria-valuetext="0 percent, Issue" data-scrub>
        </div>
        <output class="tx-time" aria-hidden="true" data-time>0:00 / 0:06</output>
        <button type="button" data-restart class="tx-restart" aria-label="Restart replay" title="Restart replay" disabled>${playbackIcon('restart')}</button>
      </div>
    </div>
  </section>`;
}

const clamp = value => Math.min(1, Math.max(0, value));
function eased(value) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

export function bindReplay(root) {
  const player = root.querySelector('[data-replay]');
  if (!player) return () => {};
  const scrub = player.querySelector('[data-scrub]');
  const play = player.querySelector('[data-play]');
  const playLabel = player.querySelector('[data-play-label]');
  const playIcon = player.querySelector('[data-play-icon]');
  const restart = player.querySelector('[data-restart]');
  const clock = player.querySelector('[data-time]');
  const notes = [...player.querySelectorAll('[data-note]')];
  const buttons = [...player.querySelectorAll('[data-stage]')];
  const amounts = [...player.querySelectorAll('[data-balance]')];
  const fmt = new Intl.NumberFormat('en-US');
  const values = notes.map(note => note.dataset.values.split(' ').map(Number));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const listener = new AbortController();
  const on = (element, type, callback) => element.addEventListener(type, callback, { signal: listener.signal });
  let position = 0;
  let stage = 0;
  let playing = false;
  let frame;
  let disposed = false;

  function controls() {
    const label = playing ? 'Pause replay' : (position >= 100 ? 'Replay again' : 'Play replay');
    playLabel.textContent = label;
    playIcon.innerHTML = playbackIcon(playing ? 'pause' : position >= 100 ? 'restart' : 'play');
  }
  function stop() {
    cancelAnimationFrame(frame);
    playing = false;
    controls();
  }
  function draw(next) {
    position = Math.max(0, Math.min(100, next));
    const current = position >= claimAt ? 2 : position >= burnAt ? 1 : 0;
    if (current !== stage) {
      stage = current;
      player.dataset.current = String(stage);
      buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === stage)));
      notes.forEach((note, i) => { note.hidden = i !== stage; });
      for (const field of amounts) {
        const val = fmt.format(values[stage][Number(field.dataset.balance)]);
        if (field.textContent !== val) {
          field.textContent = val;
          if (!motion.matches) field.animate(
            [{ opacity: .3, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }],
            { duration: 230, easing: 'ease-out' },
          );
        }
      }
    }
    const integer = Math.round(position);
    scrub.value = String(integer);
    const valueText = integer + ' percent, ' + stages[stage].name;
    if (scrub.getAttribute('aria-valuetext') !== valueText) scrub.setAttribute('aria-valuetext', valueText);
    clock.textContent = '0:0' + Math.floor(position * duration / 100000) + ' / 0:06';
    player.style.setProperty('--tx-playhead', position.toFixed(2) + '%');
    // The packet departs after issuance, waits for the burn, then reaches the inscribed claim.
    const firstLeg = eased((position - 12) / (burnAt - 12));
    const lastLeg = eased((position - 57) / (claimAt - 57));
    const travel = motion.matches ? [0, 50, 100][stage] : (firstLeg + lastLeg) * 50;
    player.style.setProperty('--tx-travel', travel.toFixed(2) + '%');
    restart.disabled = position === 0 && !playing;
  }
  function seek(target, animate) {
    stop();
    if (!animate || motion.matches || target === position) {
      draw(target);
      controls();
      return;
    }
    const from = position;
    const started = performance.now();
    function tween(now) {
      const fraction = clamp((now - started) / 360);
      draw(from + (target - from) * eased(fraction));
      if (fraction < 1) frame = requestAnimationFrame(tween);
      else controls();
    }
    frame = requestAnimationFrame(tween);
  }
  function start() {
    stop();
    if (position >= 100) draw(0);
    playing = true;
    controls();
    const from = position;
    const started = performance.now();
    function advance(now) {
      if (!playing || disposed) return;
      draw(from + (now - started) * 100 / duration);
      if (position >= 100) stop();
      else frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
  }
  on(player.closest('.replay-section'), 'kilnmark:play', () => { seek(0, false); start(); });
  on(play, 'click', () => playing ? stop() : start());
  on(restart, 'click', () => {
    const resume = playing;
    seek(0, false);
    if (resume) start();
  });
  buttons.forEach((button, i) => on(button, 'click', () => seek(stages[i].position, true)));
  on(scrub, 'input', () => seek(Number(scrub.value), false));
  on(scrub, 'pointerdown', stop);
  on(document, 'visibilitychange', () => { if (document.hidden) stop(); });
  on(motion, 'change', () => { stop(); draw(position); });

  let observer;
  if ('IntersectionObserver' in window) {
    let wasVisible = false;
    observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) player.classList.add('tx-visible');
      else if (wasVisible && playing) stop();
      wasVisible = entry.isIntersecting;
    });
    observer.observe(player);
  } else {
    player.classList.add('tx-visible');
  }
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    listener.abort();
  };
}
