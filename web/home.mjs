import { mountChainField } from './chain-field.mjs';
import { replay } from './replay.mjs';

export function homePage({row, hasLoaded, html, icon, amount, evidenceLink, registry}) {
  return `<section class="landing-top" aria-labelledby="landing-title">
    <div class="landing-copy">
      <p class="network-line"><span class="net-stripes" aria-hidden="true"></span>Inscription launchpad<span class="network-divider">/</span>WBTC</p>
      <h1 id="landing-title"><span><b>One supply.</b></span> <span><b>Two chains.</b></span></h1>
      <p class="landing-intro">Explore WBTC markets on Solana and verify inscriptions against Bitcoin mainnet. Follow the evidence from a transaction to its block.</p>
      <div class="landing-actions"><a class="btn primary" href="#/mainnet">Prepare a launch</a><button type="button" class="watch-replay" data-watch><i aria-hidden="true"></i>Watch settlement</button></div>
    </div>
    <figure class="chain-field" aria-label="Illustrated route between Solana and Bitcoin">
      <div class="field-coordinate" aria-hidden="true"></div>
      <canvas aria-hidden="true"></canvas>
      <div class="field-label source-chain"><span>Solana</span><small>WBTC markets</small></div>
      <div class="field-label target-chain"><span>Bitcoin</span><small>Inscriptions</small></div>
      <button data-motion-toggle type="button" aria-label="Pause network animation" title="Toggle network animation"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path class="pause-glyph" d="M4 2h3v12H4zm5 0h3v12H9z"/><path class="play-glyph" d="m4 2 9 6-9 6z"/></svg></button>
    </figure>
  </section>
  <aside class="home-proof"><div><span class="micro">Bitcoin mainnet</span><strong>Reference archive timestamped</strong></div><span class="proof-heights">Blocks 979,531 and 979,534</span><a class="landing-link" href="#/terminal">Open Bitcoin terminal</a></aside>
  ${row ? replay(row, html, amount, evidenceLink, icon) : `<section class="replay-section"><h2>Settlement replay</h2><p role="status">${hasLoaded ? 'The reference issue could not be loaded. Refresh to try again.' : 'Loading the reference transactions…'}</p></section>`}
  <section class="landing-registry"><div class="landing-section-head"><h2>Issue registry</h2><a class="landing-link" href="#/explore">Browse registry</a></div>${registry}</section>`;
}

export function bindHome(root) {
  const cleanup = mountChainField(root.querySelector('.chain-field'));
  const watch = root.querySelector('[data-watch]');
  watch.onclick = () => {
    const section = root.querySelector('.replay-section');
    section.tabIndex = -1;
    section.focus({preventScroll:true});
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({behavior:reduced ? 'instant' : 'smooth', block:'start'});
    section.dispatchEvent(new Event('kilnmark:play'));
  };
  return () => { watch.onclick = null; cleanup(); };
}
