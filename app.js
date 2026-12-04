// Same rules as the Piv Table formulas (COUNTIFS on Source Transit, status = Menunggu diproses).
dash.calc('status_breakdown', {
  inputs: ['so_waiting'],
  title: 'Breakdown Status SO',
  description: 'Counts of waiting SOs, using the same rules as the Piv Table tab.',
  fn: (so) => {
    const approved = (r) => String(r.approved).toUpperCase() === 'TRUE';
    const reqClose = (r) => r.req_close === 'Req Close';
    const inList = (r) => r.in_so_list === 'Ada';
    return [
      {key: 'waiting', label: 'Menunggu diproses', n: so.length},
      {key: 'req_close', label: 'Pengajuan Tutup Tapi Belum Ditutup', n: so.filter((r) => reqClose(r)).length},
      {key: 'after_cutoff', label: 'SO Masuk Setelah Cut Off', n: so.filter((r) => !reqClose(r) && !inList(r)).length},
      {key: 'not_approved', label: 'Belum Approve', n: so.filter((r) => !approved(r) && !reqClose(r) && inList(r)).length},
      {key: 'ready', label: 'SO Yang Bisa Diproses', n: so.filter((r) => approved(r) && !reqClose(r)).length},
    ];
  },
});
dash.calc('by_category', {
  inputs: ['so_waiting'],
  title: 'Ready to process by category',
  description: 'SO Yang Bisa Diproses (approved, no close request) counted by Cat.',
  fn: (so) => {
    const ready = so.filter((r) => String(r.approved).toUpperCase() === 'TRUE' && r.req_close !== 'Req Close');
    const cats = ['Ch Jantho', 'Ch SBG', 'Ch PDJ', 'Ch SGL', 'Ch MBO', 'HORECA', 'MT/GT/KIOS'];
    return cats.map((category) => ({category, n: ready.filter((r) => r.category === category).length}));
  },
});
dash.calc('by_gudang', {
  inputs: ['so_waiting'],
  title: 'Ready to process by gudang',
  description: 'SO Yang Bisa Diproses (approved, no close request) counted by Gudang.',
  fn: (so) => {
    const ready = so.filter((r) => String(r.approved).toUpperCase() === 'TRUE' && r.req_close !== 'Req Close');
    const list = ['CS I', 'CS IIA (Horeca)', 'CS IIB (Kanzler)', 'CT I', 'CT IIIA', 'CT IIIB', 'CT IV', 'CT V', 'DRIED', 'YPT'];
    return list.map((gudang) => ({gudang, n: ready.filter((r) => r.gudang === gudang).length}));
  },
});

window.wrh = window.wrh || {sel: {pick: 'status', k: 'ready'}, q: ''};
window.wrh.rule = (r, sel) => {
  const approved = String(r.approved).toUpperCase() === 'TRUE';
  const rc = r.req_close === 'Req Close';
  const inList = r.in_so_list === 'Ada';
  if (sel.pick === 'category') return approved && !rc && r.category === sel.k;
  if (sel.pick === 'gudang') return approved && !rc && r.gudang === sel.k;
  switch (sel.k) {
    case 'waiting': return true;
    case 'req_close': return rc;
    case 'after_cutoff': return !rc && !inList;
    case 'not_approved': return !approved && !rc && inList;
    default: return approved && !rc;
  }
};
window.wrh.labels = {waiting: 'Menunggu diproses', req_close: 'Pengajuan Tutup Tapi Belum Ditutup', after_cutoff: 'SO Masuk Setelah Cut Off', not_approved: 'Belum Approve', ready: 'SO Yang Bisa Diproses'};
window.wrh.rp = (n) => (typeof n === 'number' ? 'Rp' + Math.round(n).toLocaleString('id-ID') : '');
window.wrh.parseDate = (s) => { s = String(s || '').trim(); return window.wrhFmt.parseDate(s); };
window.wrh.date = (s) => { if (!s) return ''; const d = window.wrh.parseDate(s); return d ? window.wrhFmt.day(d) : String(s); };

function wrhMarkSelected() {
  const sel = window.wrh.sel;
  document.querySelectorAll('.wrh [data-pick]').forEach((b) => {
    const on = b.dataset.pick === sel.pick && b.dataset.k === sel.k;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
document.querySelectorAll('.wrh [data-pick]').forEach((b) => {
  b.addEventListener('click', () => {
    window.wrh.sel = {pick: b.dataset.pick, k: b.dataset.k};
    wrhMarkSelected();
    dash.draw('detail_title');
    dash.draw('detail_rows');
    const list = document.getElementById('so-list');
    if (list && window.matchMedia('(max-width: 900px)').matches) list.scrollIntoView({behavior: 'smooth', block: 'start'});
  });
});
document.querySelectorAll('#wrh-q').forEach((inp) => {
  inp.addEventListener('input', () => { window.wrh.q = inp.value; dash.draw('detail_rows'); dash.draw('detail_title'); });
});
wrhMarkSelected();
document.querySelectorAll('#wrh-refresh').forEach((btn) => {
  btn.addEventListener('click', () => { dash.refresh('so_waiting'); dash.refresh('space'); });
});
// Re-read the sheet every 5 minutes while the page is open and visible.
setInterval(() => { if (document.visibilityState === 'visible') { dash.refresh('so_waiting'); dash.refresh('space'); } }, 5 * 60 * 1000);
dash.onData(() => {
  const d = dash.data('so_waiting');
  const e = dash.data('space');
  document.querySelectorAll('#wrh-refresh').forEach((b) => { b.disabled = d.status === 'loading' || !!d.refreshing || e.status === 'loading' || !!e.refreshing; });
});
dash.draw('freshness', (el) => {
  const d = dash.data('so_waiting');
  const e = dash.data('space');
  if (d.status === 'loading' || d.refreshing || e.status === 'loading' || e.refreshing) { el.textContent = 'Reading the sheets…'; return; }
  if (d.status === 'missing' || e.status === 'missing') { el.textContent = 'Sheet link not set yet'; return; }
  if (d.status !== 'ok' || e.status !== 'ok') { el.textContent = 'Could not read a sheet'; return; }
  const at = d.at && e.at ? (d.at < e.at ? d.at : e.at) : new Date();
  el.textContent = (d.stale || e.stale ? 'Last read at ' : 'Live from Google Sheets · read at ') + window.wrhFmt.hm(at);
});

function wrhNum(el, src, key, field) {
  const d = dash.data(src);
  if (d.status === 'loading') return;
  el.classList.remove('dash-skeleton');
  if (d.status !== 'ok' || !Array.isArray(d.data)) { el.textContent = '—'; return null; }
  const row = d.data.find((r) => r[field] === key);
  el.textContent = row ? String(row.n) : '0';
  return row ? row.n : 0;
}
dash.draw('stat', (el) => { wrhNum(el, 'status_breakdown', el.dataset.k, 'key'); });
dash.draw('ready', (el) => { wrhNum(el, 'status_breakdown', 'ready', 'key'); });
dash.draw('waiting', (el) => { wrhNum(el, 'status_breakdown', 'waiting', 'key'); });
dash.draw('cnt', (el) => {
  const src = el.dataset.of === 'gudang' ? 'by_gudang' : 'by_category';
  const n = wrhNum(el, src, el.dataset.k, el.dataset.of);
  const chip = el.closest('.wrh-chip');
  if (chip) chip.classList.toggle('is-zero', n === 0);
});

function wrhSelected() {
  const d = dash.data('so_waiting');
  if (d.status !== 'ok') return {status: d.status, rows: []};
  const q = (window.wrh.q || '').trim().toLowerCase();
  let rows = d.data.filter((r) => window.wrh.rule(r, window.wrh.sel));
  const all = rows.length;
  if (q) rows = rows.filter((r) => [r.so_no, r.customer, r.item, r.remark, r.kec].some((v) => String(v || '').toLowerCase().includes(q)));
  const t = (r) => { const d = window.wrh.parseDate(r.so_date); return d ? +d : 0; };
  rows.sort((a, b) => t(a) - t(b) || String(a.so_no).localeCompare(String(b.so_no)));
  return {status: 'ok', rows, all};
}

dash.draw('detail_title', (el) => {
  const sel = window.wrh.sel;
  const name = sel.pick === 'status' ? window.wrh.labels[sel.k] : sel.k;
  const res = wrhSelected();
  el.replaceChildren();
  const a = document.createElement('span'); a.className = 'wrh-accent'; a.textContent = name;
  el.append(a);
  if (res.status === 'ok') {
    const shown = res.rows.length === res.all ? `${res.all} SO` : `${res.rows.length} of ${res.all} SO`;
    el.append(document.createTextNode(` · ${shown}`));
  }
});

dash.draw('detail_rows', (tb) => {
  const res = wrhSelected();
  tb.replaceChildren();
  const cols = 12;
  if (res.status !== 'ok') {
    const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = cols; td.className = 'wrh-empty';
    td.textContent = res.status === 'loading' ? 'Loading SOs…' : 'The SO list did not load.';
    return;
  }
  if (!res.rows.length) {
    const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = cols; td.className = 'wrh-empty';
    td.textContent = window.wrh.q ? 'No SO matches this search.' : 'No SO in this group.';
    return;
  }
  for (const r of res.rows) {
    const tr = tb.insertRow();
    const cell = (text, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = text == null ? '' : String(text); return td; };
    cell(r.so_no, 'mono');
    cell(r.customer, 'wrap');
    cell(window.wrh.date(r.so_date), 'mono');
    cell(window.wrh.rp(r.total), 'num');
    cell(r.category);
    cell(r.area);
    cell(r.pic);
    cell(r.gudang);
    cell(r.item, 'wrap muted');
    const c = tr.insertCell();
    if (r.cutoff) { const t = document.createElement('span'); t.className = 'wrh-tag ' + (/after/i.test(r.cutoff) ? 'after' : 'before'); t.textContent = r.cutoff; c.append(t); }
    const rc = tr.insertCell();
    if (r.req_close) { const t = document.createElement('span'); t.className = 'wrh-tag close'; t.textContent = r.req_close; rc.append(t); }
    cell(r.remark, 'wrap muted');
  }
});

// Section 2: Space Occupancy
window.wrhSpace = window.wrhSpace || {sel: null};
window.wrhSpace.level = (p) => (p > 100 ? 'over' : p >= 85 ? 'high' : '');
window.wrhSpace.icon = (name) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '26'); svg.setAttribute('height', '26'); svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  const cold = /^CS/i.test(name);
  const paths = cold
    ? ['M4 4h16v16H4z', 'M12 7v10', 'M7.7 9.5l8.6 5', 'M16.3 9.5l-8.6 5', 'M10.5 7.5L12 9l1.5-1.5', 'M10.5 16.5L12 15l1.5 1.5']
    : ['M2.5 7.5h19v10h-19z', 'M2.5 7.5L5 5h14l2.5 2.5', 'M6 10v5', 'M9.3 10v5', 'M12.6 10v5', 'M15.9 10v5', 'M19 10v5'];
  for (const d of paths) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
};
window.wrhSpace.rows = () => { const d = dash.data('space'); return d.status === 'ok' && Array.isArray(d.data) ? d.data : null; };
window.wrhSpace.fmt = (v, dp) => (typeof v === 'number' ? v.toLocaleString('en-US', {minimumFractionDigits: dp, maximumFractionDigits: dp}) : '—');

function wrhOverall() { const r = window.wrhSpace.rows(); return r ? r.find((x) => x.kind === 'overall') || null : null; }
function wrhSpaceSkel(el) { if (dash.data('space').status !== 'loading') el.classList.remove('dash-skeleton'); }
dash.draw('space_overall_pct', (el) => { wrhSpaceSkel(el); const o = wrhOverall(); el.textContent = o ? window.wrhSpace.fmt(o.pct, 1) + '%' : '—'; });
dash.draw('space_overall_used', (el) => { wrhSpaceSkel(el); const o = wrhOverall(); el.textContent = o ? window.wrhSpace.fmt(o.used_m3, 1) : '—'; });
dash.draw('space_overall_cap', (el) => { wrhSpaceSkel(el); const o = wrhOverall(); el.textContent = o ? window.wrhSpace.fmt(o.capacity_m3, 1) : '—'; });
dash.draw('space_overall_bar', (el) => {
  const o = wrhOverall();
  el.replaceChildren();
  const i = document.createElement('i');
  const p = o ? o.pct : 0;
  i.style.width = Math.min(100, Math.max(0, p)) + '%';
  el.className = 'wrh-bar ' + window.wrhSpace.level(p);
  el.append(i);
});

dash.draw('space_cards', (el) => {
  const d = dash.data('space');
  el.replaceChildren();
  if (d.status !== 'ok') {
    const p = document.createElement('p'); p.className = 'wrh-foot';
    p.textContent = d.status === 'loading' ? 'Reading the warehouse sheet…' : 'The warehouse sheet did not load.';
    el.append(p); return;
  }
  const stores = d.data.filter((r) => r.kind === 'storage');
  if (!window.wrhSpace.sel && stores.length) window.wrhSpace.sel = stores.slice().sort((a, b) => b.pct - a.pct)[0].storage;
  for (const s of stores) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wrh-store' + (s.storage === window.wrhSpace.sel ? ' is-on' : '');
    b.setAttribute('aria-pressed', s.storage === window.wrhSpace.sel ? 'true' : 'false');
    const top = document.createElement('div'); top.className = 'top';
    const ic = document.createElement('span'); ic.className = 'wrh-ico'; ic.append(window.wrhSpace.icon(s.storage));
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = s.storage;
    const kd = document.createElement('span'); kd.className = 'kind'; kd.textContent = /^CS/i.test(s.storage) ? 'Cold storage' : 'Container';
    nm.append(kd); top.append(ic, nm);
    const lvl = window.wrhSpace.level(s.pct);
    const pct = document.createElement('div'); pct.className = 'pct ' + lvl;
    pct.dataset.source = 'space'; pct.dataset.field = 'pct';
    pct.dataset.where = 'kind=storage&storage=' + encodeURIComponent(s.storage);
    pct.textContent = window.wrhSpace.fmt(s.pct, 1) + '%';
    const bar = document.createElement('div'); bar.className = 'wrh-bar ' + lvl;
    const fill = document.createElement('i'); fill.style.width = Math.min(100, Math.max(0, s.pct)) + '%'; bar.append(fill);
    const sub = document.createElement('div'); sub.className = 'sub';
    const a = document.createElement('span'); a.textContent = window.wrhSpace.fmt(s.used_m3, 2) + ' / ' + window.wrhSpace.fmt(s.capacity_m3, 2) + ' m³';
    const st = document.createElement('span'); st.textContent = lvl === 'over' ? 'Over the limit' : lvl === 'high' ? 'Almost full' : '';
    sub.append(a, st);
    const br = document.createElement('div'); br.className = 'brands'; br.textContent = s.brands || ' ';
    if (s.brands) br.title = s.brands;
    b.append(top, pct, bar, sub, br);
    b.addEventListener('click', () => {
      window.wrhSpace.sel = s.storage;
      el.querySelectorAll('.wrh-store').forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      dash.draw('space_title'); dash.draw('space_rows');
      const list = document.getElementById('space-list');
      if (list && window.matchMedia('(max-width: 900px)').matches) list.scrollIntoView({behavior: 'smooth', block: 'start'});
    });
    el.append(b);
  }
});

dash.draw('space_title', (el) => {
  const rows = window.wrhSpace.rows();
  el.replaceChildren();
  if (!rows) { el.textContent = '—'; return; }
  const sel = window.wrhSpace.sel || (rows.find((r) => r.kind === 'storage') || {}).storage;
  const n = rows.filter((r) => r.kind === 'item' && r.storage === sel).length;
  const a = document.createElement('span'); a.className = 'wrh-accent'; a.textContent = sel || '';
  el.append(a, document.createTextNode(' · ' + n + ' items, most space first'));
});

dash.draw('space_rows', (tb) => {
  const d = dash.data('space');
  tb.replaceChildren();
  const msg = (t) => { const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.className = 'wrh-empty'; td.textContent = t; };
  if (d.status !== 'ok') { msg(d.status === 'loading' ? 'Loading goods…' : 'The warehouse sheet did not load.'); return; }
  const sel = window.wrhSpace.sel || (d.data.find((r) => r.kind === 'storage') || {}).storage;
  const rows = d.data.filter((r) => r.kind === 'item' && r.storage === sel).sort((a, b) => b.used_m3 - a.used_m3);
  if (!rows.length) { msg('No goods with a size in this storage.'); return; }
  rows.forEach((r, i) => {
    const tr = tb.insertRow();
    tr.dataset.key = r.key;
    const c = (t, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = t == null ? '' : String(t); return td; };
    c(i + 1, 'num muted');
    c(r.item, 'wrap');
    c(r.multi || (r.qty != null ? r.qty + ' ' + r.unit : ''), 'mono');
    c(window.wrhSpace.fmt(r.used_m3, 3), 'num');
    const td = tr.insertCell();
    const w = document.createElement('div'); w.className = 'wrh-share';
    const bar = document.createElement('div'); bar.className = 'wrh-bar';
    const fill = document.createElement('i'); fill.style.width = Math.min(100, r.share_pct || 0) + '%'; bar.append(fill);
    const sp = document.createElement('span'); sp.textContent = window.wrhSpace.fmt(r.share_pct, 1) + '%';
    w.append(bar, sp); td.append(w);
  });
});

// Overview cards open one section at a time.
function wrhOpen(id, scroll) {
  const secs = document.querySelectorAll('.wrh .wrh-section');
  if (![...secs].some((x) => x.id === id)) return;
  secs.forEach((x) => { x.hidden = x.id !== id; });
  document.querySelectorAll('.wrh [data-open]').forEach((b) => {
    const on = b.dataset.open === id;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
  });
  if (window.dash && dash.setLink) dash.setLink(id);
  if (scroll) { const el = document.getElementById(id); if (el) el.scrollIntoView({behavior: 'smooth', block: 'start'}); }
}
document.querySelectorAll('.wrh [data-open]').forEach((b) => b.addEventListener('click', () => wrhOpen(b.dataset.open, true)));
wrhOpen((location.hash || '').slice(1) === 'sec-space' ? 'sec-space' : 'sec-so', false);

dash.draw('space_mini', (el) => {
  const d = dash.data('space');
  el.replaceChildren();
  if (d.status !== 'ok') return;
  const stores = d.data.filter((r) => r.kind === 'storage').sort((a, b) => b.pct - a.pct);
  for (const s of stores) {
    const r = document.createElement('span'); r.className = 'r';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = s.storage;
    const lvl = window.wrhSpace.level(s.pct);
    const bar = document.createElement('span'); bar.className = 'wrh-bar ' + lvl;
    const fill = document.createElement('i'); fill.style.width = Math.min(100, Math.max(0, s.pct)) + '%'; bar.append(fill);
    const p = document.createElement('span'); p.className = 'p ' + lvl;
    p.dataset.source = 'space'; p.dataset.field = 'pct'; p.dataset.where = 'kind=storage&storage=' + encodeURIComponent(s.storage);
    p.textContent = window.wrhSpace.fmt(s.pct, 1) + '%';
    r.append(nm, bar, p);
    el.append(r);
  }
});
dash.draw('space_alert', (el) => {
  const d = dash.data('space');
  if (d.status !== 'ok') { el.textContent = '—'; return; }
  const over = d.data.filter((r) => r.kind === 'storage' && r.pct > 100).length;
  const high = d.data.filter((r) => r.kind === 'storage' && r.pct >= 85 && r.pct <= 100).length;
  const parts = [];
  if (over) parts.push(over + ' over the limit');
  if (high) parts.push(high + ' almost full');
  el.textContent = parts.length ? parts.join(', ') : 'all storages under 85%';
});
