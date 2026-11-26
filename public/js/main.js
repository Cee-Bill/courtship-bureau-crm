// Start-up: identify the person through the API (Cloudflare Access signs them in), load the records, draw.
import { load } from './api.js';
import { $, esc } from './util.js';
import { state } from './ui.js';
import { render, visibleViews } from './views.js';
import { wire, loadWidgets } from './actions.js';

function gate(title, text) {
  $('#nav').innerHTML = ''; $('#who').innerHTML = '';
  $('#main').innerHTML = `<div class="gate"><section class="card"><div class="kicker">The Courtship Bureau</div><h1>${esc(title)}</h1><p style="color:var(--muted)">${esc(text)}</p><div class="rowact"><a class="btn" href="/">Try again</a></div></section></div>`;
}
function route() {
  const h = location.hash.slice(1);
  state.view = visibleViews().some(v => v[0] === h) ? h : 'dashboard';
  if (h !== 'members') state.memberId = null;
  render(); window.scrollTo(0, 0);
}
async function start() {
  try { await load(); }
  catch (e) {
    if (e.status === 401) return gate('Please sign in', 'Your sign-in could not be confirmed. Reload the page to sign in again.');
    if (e.status === 403) return gate('No access', e.message);
    return gate('The CRM could not load', e.message);
  }
  loadWidgets(); wire();
  window.addEventListener('hashchange', route);
  route();
}
start();
