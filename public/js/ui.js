// Shared screen pieces: page state, messages, pills, filters, pagers, the form dialog, contact details.
import { db } from './api.js';
import { $, esc, fmt, clock } from './util.js';
import { can, colorOf, nameOf } from './derive.js';

export const state = { view: 'dashboard', memberId: null, tab: 'Profile', recTab: 'Business contacts', customise: false, f: {}, pg: {}, revealed: new Map(), week: 0, calWho: '', openList: null,
  formCb: null, formFields: null, openEnquiry: null, widgets: [] };

/* ---------- messages ---------- */
export function toast(t, isError = false) {
  const el = $('#toast'); el.textContent = t; el.classList.toggle('err', isError); el.style.display = 'block';
  clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = 'none', isError ? 7000 : 2800);
}
/** A refused save reads "Not saved. <reason>"; a check made in the page (e.g. a confirmation) shows its own words. */
export const failMsg = e => e && e.plain ? e.message : 'Not saved. ' + (e && e.message ? e.message : 'Something went wrong.');

/* ---------- small pieces ---------- */
export const pill = s => `<span class="pill" style="--c:${colorOf(s)}">${esc(s)}</span>`;
/** A status dropdown that saves on change, or a plain pill for someone whose role may not change it. */
export const stSelect = (act, id, val, opts, label, perm = 'edit') => {
  if (perm && !can(perm)) return pill(val || '—');
  const all = val && !opts.includes(val) ? [val, ...opts] : opts;
  return `<select class="inline st" style="--c:${colorOf(val)}" id="${act}-${esc(id)}" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(label)}">${all.map(s => `<option ${s === val ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
};
const FLAG = { good: ['✓', 'On track'], warning: ['!', 'Due'], serious: ['!', 'High'], critical: ['!', 'Critical'] };
export const flag = st => st ? `<span class="flag ${st.level}" style="--c:var(--${st.level})"><i>${FLAG[st.level][0]}</i>${FLAG[st.level][1]} · <span class="num">${st.days}</span> days</span>` : '<span style="color:var(--muted);font-size:13px">Not followed up</span>';
export function head(kicker, title, text, actions = '') { return `<div class="head"><div><div class="kicker">${kicker}</div><h1>${title}</h1><p>${text}</p></div><div>${actions}</div></div>`; }
export const count = (arr, key) => arr.reduce((o, x) => (o[x[key]] = (o[x[key]] || 0) + 1, o), {});
export function barRows(pairs, colorFor) { const max = Math.max(1, ...pairs.map(p => p[1])); return `<div class="bars">${pairs.map(p => `<div class="bar-row" data-tip="${esc(p[0])}: ${p[1]}"><span>${esc(p[0])}</span><div class="track"><div class="fill" style="width:${p[1] / max * 100}%;--c:${colorFor(p[0])}"></div></div><span class="n num">${p[1]}</span></div>`).join('')}</div>`; }
export const mlink = (id, text) => id ? `<a href="#members" data-act="open-member" data-id="${esc(id)}">${esc(text || nameOf(id))}</a>` : '—';
export const elink = (id, text) => `<a href="#enquiries" data-act="open-enquiry" data-id="${esc(id)}">${esc(text || id)}</a>`;
export const cardRef = (c, who) => !c ? `<span>${esc(who)}’s card: not linked yet</span>` : /^https?:\/\//i.test(c) ? `<a href="${esc(c)}" target="_blank" rel="noopener noreferrer">${esc(who)}’s card in Canva</a>` : `<span>${esc(who)}’s card: ${esc(c)}</span>`;
export const journeyHtml = j => `<ol class="journey">${j.s.map((t, i) => `<li class="${t.done ? 'done' : ''} ${t.now ? 'now' : ''} ${t.bad ? 'bad' : ''} ${t.off ? 'off' : ''} ${t.match ? 'match' : ''}"><span class="dot">${t.bad ? '×' : t.done ? (t.match ? '♥' : '✓') : i + 1}</span><b>${esc(t.l)}</b>${esc(t.d)}</li>`).join('')}</ol>`;

/* ---------- filters and pagers ---------- */
export const F = v => state.f[v] || (state.f[v] = { q: '' });
export function filterBar(v, placeholder, defs) {
  const f = F(v), any = f.q || defs.some(d => f[d.k]);
  return `<div class="filters"><input type="search" id="q-${v}" data-act="q" data-v="${v}" placeholder="${esc(placeholder)}" value="${esc(f.q)}" aria-label="${esc(placeholder)}">${defs.map(d => `<select id="flt-${v}-${d.k}" data-act="flt" data-v="${v}" data-k="${d.k}" aria-label="${esc(d.label)}"><option value="">${esc(d.label)}: all</option>${d.opts.map(o => `<option ${f[d.k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`).join('')}${any ? `<button class="btn ghost small" data-act="clear" data-v="${v}">Clear</button>` : ''}</div>`;
}
export function applyF(v, items, text, defs) { const f = F(v), q = f.q.trim().toLowerCase(); return items.filter(x => (!q || text(x).toLowerCase().includes(q)) && defs.every(d => !f[d.k] || d.get(x) === f[d.k])); }
export function page(id, items, n) {
  n = Math.max(1, n || 1); const pages = Math.max(1, Math.ceil(items.length / n)), p = Math.min(state.pg[id] || 0, pages - 1); state.pg[id] = p;
  return { slice: items.slice(p * n, p * n + n), pager: pages > 1 ? `<div class="pager"><button data-act="pg" data-id="${id}" data-d="-1" ${p === 0 ? 'disabled' : ''} aria-label="Previous page">‹</button><span class="num">Page ${p + 1} of ${pages} · ${items.length} in all</span><button data-act="pg" data-id="${id}" data-d="1" ${p === pages - 1 ? 'disabled' : ''} aria-label="Next page">›</button></div>` : '' };
}
export const rowsPer = () => (db.settings.display || {}).rows || 6;
export const tableRowsPer = () => (db.settings.display || {}).tableRows || 12;
export function listCard(id, title, small, items, row, empty, src, wide) { const pg = page(id, items, rowsPer());
  return `<section class="card ${wide ? 'wide' : ''}"><header><h2>${title}</h2><small>${small}</small></header>${items.length ? `<ul class="plain">${pg.slice.map(row).join('')}</ul>` : `<p class="empty">${empty}</p>`}${pg.pager}<p class="src">${src}</p></section>`; }
export function tableCard(id, cols, items, row, empty) { const pg = page(id, items, tableRowsPer());
  return `<div class="tablewrap"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${pg.slice.map(row).join('') || `<tr><td colspan="${cols.length}" class="empty">${empty}</td></tr>`}</tbody></table></div>${pg.pager}`; }

/* ---------- contact details: masked until revealed, then hidden again after privacy.revealMinutes ---------- */
const rkey = (table, id) => table + ':' + id;
export const shown = (table, id) => state.revealed.has(rkey(table, id));
export function contact(table, rec, field) {
  const r = state.revealed.get(rkey(table, rec.id));
  if (r) return esc(r[field]) || '—';
  return rec[field] ? `<span class="masked ${field === 'phone' ? 'num' : ''}">${esc(rec[field])}</span>` : '—';
}
export function revealBtn(table, rec) {
  if (!can('reveal') || !(rec.emailOnFile || rec.phoneOnFile)) return '';
  const r = state.revealed.get(rkey(table, rec.id));
  return r ? `<span class="sub">Shown until ${clock(r.until)}</span>` : `<button class="btn ghost small" data-act="reveal" data-table="${table}" data-id="${esc(rec.id)}">Reveal</button>`;
}
export function remember(table, id, values, minutes, onHide) {
  const k = rkey(table, id), until = new Date(Date.now() + minutes * 60000), prev = state.revealed.get(k);
  if (prev) clearTimeout(prev.timer);
  state.revealed.set(k, { ...values, until, timer: setTimeout(() => { state.revealed.delete(k); onHide(); }, minutes * 60000) });
}
export const revealedValue = (table, id, field) => (state.revealed.get(rkey(table, id)) || {})[field];

/* ---------- the form dialog ---------- */
export const sel = (k, label, opts, val, full) => ({ k, label, type: 'select', opts, val, full });
const optV = o => typeof o === 'object' ? o.v : o, optL = o => typeof o === 'object' ? o.l : o;
export function openForm(title, fields, cb, submit = 'Save', intro = '', opts = {}) {
  state.formCb = cb; state.formFields = fields;
  $('#dialog').innerHTML = `<h2>${esc(title)}</h2>${intro ? `<p>${intro}</p>` : ''}<form id="gen-form" novalidate><div class="form">${fields.map(f => {
    const id = 'g-' + f.k, v = f.val ?? '';
    const ctl = f.type === 'select' ? `<select id="${id}" ${f.req ? 'required' : ''}>${f.opts.map(o => `<option value="${esc(optV(o))}" ${String(optV(o)) === String(v) ? 'selected' : ''}>${esc(optL(o))}</option>`).join('')}</select>`
      : f.type === 'textarea' ? `<textarea id="${id}" rows="3" ${f.req ? 'required' : ''}>${esc(v)}</textarea>`
      : `<input type="${f.type || 'text'}" id="${id}" value="${esc(v)}" ${f.req ? 'required' : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''} ${f.type === 'number' ? 'step="any" min="0"' : ''} autocomplete="off">`;
    return `<label class="${f.full ? 'full' : ''}">${esc(f.label)}${ctl}</label>`; }).join('')}</div><div id="form-err" role="alert"></div><div class="actions"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn ${opts.danger ? 'solid-danger' : ''}" id="form-submit">${esc(submit)}</button></div></form>`;
  $('#scrim').classList.add('open'); const first = $('#dialog input, #dialog select, #dialog textarea'); if (first) first.focus();
}
export function formError(msg) { const el = $('#form-err'); if (el) el.innerHTML = msg ? `<p class="formerr">${esc(msg)}</p>` : ''; }
export function closeDialog() { $('#scrim').classList.remove('open'); state.openEnquiry = null; state.formCb = null; }
