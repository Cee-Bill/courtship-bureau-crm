// Small helpers shared by every screen: lookups, escaping, dates.
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const DAY = 86400000;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const pad = (n, w = 4) => String(n).padStart(w, '0');
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2);

// "Today" is the viewer's local day; it is refreshed on every draw so a page left open overnight stays right.
export let TODAY = new Date(); TODAY.setHours(0, 0, 0, 0);
export let T = iso(TODAY);
export function refreshToday() { const d = new Date(); d.setHours(0, 0, 0, 0); if (d.getTime() !== TODAY.getTime()) { TODAY = d; T = iso(d); } }
export const ago = n => new Date(TODAY.getTime() - n * DAY);

export const fmt = s => { if (!s) return '—'; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? '—' : d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
export const short = s => { const d = new Date(s + 'T00:00:00'); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };
export const daysSince = s => Math.round((TODAY - new Date(String(s).slice(0, 10) + 'T00:00:00')) / DAY);
export const clock = d => pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2);
/** The database records log times in UTC ("YYYY-MM-DD HH:MM:SS"); show them in the viewer's local time. */
export const localStamp = s => { if (!s) return ''; const d = new Date(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); return isNaN(d) ? String(s) : iso(d) + ' ' + clock(d); };
export const money = n => '$' + Number(n || 0).toLocaleString('en-CA', { maximumFractionDigits: 2 });
