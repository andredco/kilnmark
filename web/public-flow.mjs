import { setFinalizedGenesis } from './signet-flow.mjs';

let state;
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function save(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function lockForm(form) {
  for (const control of form.querySelectorAll(
    'input:not([type=checkbox]),select,button[type=submit],#download-request',
  ))
    control.disabled = true;
}
function resetForm(form, out) {
  state = null;
  out.replaceChildren();
  for (const control of form.querySelectorAll('input,select,button')) control.disabled = false;
}
function show(form, out) {
  if (!state) return;
  const current = state,
    { prepared, request } = current;
  for (const [field, val] of Object.entries(request)) form.elements[field].value = val;
  form.dispatchEvent(new Event('input'));
  lockForm(form);
  if (current.result) {
    const { genesis, signature, explorer } = current.result;
    setFinalizedGenesis(current.result);
    const link = new URL(explorer);
    const safe = link.protocol === 'https:' ? link.href : '';
    out.innerHTML = `<section class="public-step"><h3>Solana allocation issued</h3><p>Finish the Bitcoin genesis from a funded Signet wallet. You can also download the inscription file to use with ord.</p><a class="text-link" target="_blank" rel="noopener" href="${escape(safe)}">Inspect finalized Solana transaction ↗</a><span class="detail-code">${escape(signature)}</span><div class="actions"><a class="btn primary" href="#/finish">Continue to Bitcoin Signet →</a><button type="button" class="btn secondary" data-save>Download genesis.json</button></div><pre>ord --signet wallet inscribe --fee-rate 1 --file genesis.json</pre><p>Keep the resulting inscription ID with the Solana transaction and your ownership-key backup.</p></section>`;
    out.querySelector('[data-save]').onclick = () =>
      save('genesis.json', JSON.stringify(genesis) + '\n', 'application/json');
    return;
  }
  out.innerHTML = `<section class="public-step"><h3>Save the Bitcoin ownership key</h3><p>The backup is an unencrypted private key for ${escape(request.symbol)}. Save it securely and keep it private. Its public fingerprint is shown below.</p><span class="detail-code">${escape(prepared.ownerFingerprint)}</span>
  <div class="actions"><button type="button" class="btn secondary" data-backup>Download private key</button></div><label class="ack"><input type="checkbox" data-ack ${current.saved ? '' : 'disabled'} ${current.ack ? 'checked' : ''}><span>I saved the ownership key and have a funded Solana devnet wallet.</span></label>
  <p>Confirming in your wallet creates the Solana allocation and revokes the mint authority. You will finish the Bitcoin side separately on Signet.</p><div class="actions"><button type="button" class="btn primary" data-publish ${current.ack && !current.busy ? '' : 'disabled'}>Sign on Solana devnet</button><button type="button" class="btn secondary" data-edit ${current.busy ? 'disabled' : ''}>Edit issue</button></div><p class="public-message" role="status">${escape(current.message || '')}</p></section>`;
  const backup = out.querySelector('[data-backup]'),
    ack = out.querySelector('[data-ack]'),
    publish = out.querySelector('[data-publish]'),
    edit = out.querySelector('[data-edit]'),
    message = out.querySelector('.public-message');
  backup.onclick = () => {
    save(`${request.symbol.toLowerCase()}-bitcoin-owner.pem`, prepared.ownerBackup, 'application/x-pem-file');
    current.saved = true;
    ack.disabled = false;
  };
  ack.onchange = () => {
    current.ack = ack.checked;
    publish.disabled = !ack.checked || current.busy;
  };
  edit.onclick = () => resetForm(form, out);
  publish.onclick = async () => {
    const wallet = window.phantom?.solana || window.solana;
    if (!wallet?.connect || !wallet?.signTransaction) {
      message.textContent =
        'Open this site in a Solana wallet browser or unlock a compatible browser extension, then try again.';
      return;
    }
    current.busy = true;
    publish.disabled = true;
    edit.disabled = true;
    ack.disabled = true;
    current.message = 'Waiting for your wallet and devnet confirmation…';
    message.textContent = current.message;
    try {
      current.result = await prepared.publish(wallet);
      current.message = '';
    } catch (err) {
      current.message = err?.message || 'The wallet could not complete this issue.';
    } finally {
      current.busy = false;
      if (out.isConnected) show(form, out);
    }
  };
}
async function stagePublicIssue(request, form, out) {
  if (state) return show(form, out);
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  out.textContent = 'Preparing your ownership key in this browser…';
  try {
    const { preparePublicIssue } = await import('./publish-browser.mjs');
    const prepared = await preparePublicIssue(request);
    state = { prepared, request, saved: false, ack: false, busy: false, message: '' };
    show(form, out);
  } catch (err) {
    out.textContent = `Could not prepare this issue. ${err.message}`;
    submit.disabled = false;
  }
}
function restorePublicStage(form, out) {
  if (state) show(form, out);
}

export { stagePublicIssue, restorePublicStage };
