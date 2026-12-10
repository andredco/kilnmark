// Inner-route controls use the same form fields and verifier results as the rest of the app.
let releaseView;
let moveNav;

function bindNavCursor() {
  const nav = document.querySelector('nav[aria-label="Main"]');
  if (!nav) return () => {};
  const cursor = document.createElement('i');
  cursor.className = 'nav-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  nav.append(cursor);
  function move() {
    const active = nav.querySelector('[aria-current="page"]');
    cursor.hidden = !active;
    if (!active) return;
    cursor.style.left = active.offsetLeft + 'px';
    cursor.style.width = active.offsetWidth + 'px';
    nav.dataset.cursor = 'ready';
  }
  const observer = new ResizeObserver(move);
  observer.observe(nav);
  nav.querySelectorAll('a').forEach(link => observer.observe(link));
  return move;
}

function bindAllocation(form) {
  const fill = document.getElementById('split');
  if (!fill) return;
  const rail = fill.parentElement;
  const card = rail.closest('aside');
  const supply = form.elements.totalSupply;
  const bitcoin = form.elements.bitcoinAllocation;
  const chrome = document.createElement('div');
  chrome.className = 'allocation-meter';
  chrome.innerHTML = '<div class="allocation-caption"><label for="allocation-range">Adjust Bitcoin share</label><output id="allocation-share" for="allocation-range">—</output></div>';
  rail.before(chrome);
  chrome.append(rail);
  const range = document.createElement('input');
  range.id = 'allocation-range';
  range.type = 'range';
  range.min = '0';
  range.step = '1';
  rail.append(range);
  rail.classList.add('allocation-ruler');
  const rows = [document.getElementById('btc-out'), document.getElementById('sol-out')];
  const share = chrome.querySelector('output');
  // The adjacent, exact integer and text input remain the authority for each allocation.
  function update() {
    const cap = /^[1-9]\d*$/.test(supply.value) ? BigInt(supply.value) : 0n;
    const validCap = cap > 0n && cap <= BigInt(Number.MAX_SAFE_INTEGER);
    const units = /^(0|[1-9]\d*)$/.test(bitcoin.value) ? BigInt(bitcoin.value) : -1n;
    const hasAllocation = validCap && units >= 0n && units < cap;
    if (validCap) range.max = String(cap - 1n);
    range.disabled = !validCap || cap === 1n;
    range.value = hasAllocation ? String(units) : '0';
    let percentage = '—';
    if (hasAllocation) {
      const basisPoints = Number(units * 10000n / cap);
      percentage = basisPoints === 0 && units > 0n ? '<0.01%' : (basisPoints / 100) + '%';
    }
    share.value = percentage;
    range.setAttribute('aria-valuetext', hasAllocation
      ? percentage + ', ' + units.toLocaleString('en-US') + ' units on Bitcoin'
      : (validCap ? 'Select a Bitcoin allocation' : 'Enter a total supply first'));
    chrome.classList.toggle('has-allocation', hasAllocation);
    chrome.classList.toggle('has-supply', validCap);
    for (const row of rows) {
      const old = row.dataset.previous;
      const next = row.textContent;
      if (old !== undefined && old !== next && next !== '—' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        row.getAnimations().forEach(animation => animation.cancel());
        row.animate([{ color: '#ffb65a', transform: 'translateY(-2px)' },
          { color: 'inherit', transform: 'translateY(0)' }], { duration: 440, easing: 'ease-out' });
      }
      row.dataset.previous = next;
    }
  }
  const compact = matchMedia('(max-width: 720px)');
  const place = () => {
    // Keep the slider next to the amount fields when the desktop sidebar stacks below the form.
    const next = compact.matches ? form.querySelector('.settle') : card.querySelector('.rule-list');
    next.before(chrome);
  };
  const apply = (event) => {
    event.stopPropagation();
    bitcoin.value = range.value;
    bitcoin.dispatchEvent(new Event('input', { bubbles: true }));
  };
  range.addEventListener('input', apply);
  card.classList.add('allocation-sheet');
  place();
  compact.addEventListener('change', place);
  form.addEventListener('input', update);
  update();
  return () => {
    form.removeEventListener('input', update);
    range.removeEventListener('input', apply);
    compact.removeEventListener('change', place);
  };
}

function bindVerification(form) {
  const status = form.querySelector('#verify-status');
  function markResults() {
    const checks = status.querySelector('.checks');
    if (!checks || checks.dataset.measured) return;
    checks.dataset.measured = 'true';
    const rows = [...checks.querySelectorAll('li')];
    if (!rows.length) return;
    const passed = rows.filter(row => row.querySelector('[data-passed="true"]')).length;
    const summary = document.createElement('div');
    summary.className = 'verification-summary';
    const tally = document.createElement('span');
    tally.className = 'verification-tally';
    tally.textContent = passed + ' / ' + rows.length + ' passed';
    const headline = status.querySelector('strong');
    if (!headline) return;
    headline.before(summary);
    summary.append(headline, tally);
    rows.forEach((row, index) => {
      row.style.setProperty('--arrival', Math.min(9, index));
      const marker = row.querySelector('.check');
      if (!marker) return;
      marker.setAttribute('role', 'img');
      marker.setAttribute('aria-label', marker.dataset.passed === 'true' ? 'Passed' : 'Failed');
    });
  }
  const observer = new MutationObserver(markResults);
  observer.observe(status, { childList: true });
  return () => observer.disconnect();
}

export function mountFlowMotion(root, type, changed) {
  releaseView?.();
  releaseView = undefined;
  moveNav ??= bindNavCursor();
  moveNav();
  root.toggleAttribute('data-route-enter', changed);
  if (type === 'launch') releaseView = bindAllocation(root.querySelector('#issue-form'));
  if (type === 'verify') releaseView = bindVerification(root.querySelector('#verify-form'));
}
