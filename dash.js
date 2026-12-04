// Small stand-in for the Claude dashboard runtime, so the page runs on any static host.
// Datasets are fetched from the published Google Sheet links in config.js.
(function () {
  const loaders = {};
  const calcs = {};
  const draws = {};
  const state = {};
  const listeners = [];
  const cfg = window.WRH_CONFIG || {};
  const qs = new URLSearchParams(location.search);
  const urls = {
    so_waiting: qs.get('so') || cfg.soUrl || '',
    space: qs.get('space') || cfg.spaceUrl || '',
  };

  function data(id) {
    if (calcs[id]) {
      const c = calcs[id];
      const ins = c.inputs.map((i) => data(i));
      const bad = ins.find((d) => d.status !== 'ok');
      if (bad) return {status: bad.status, data: null, message: bad.message, refreshing: false};
      if (!c.cache || c.cache.src.some((d, i) => d !== ins[i].data)) {
        let out;
        try { out = c.fn(...ins.map((d) => d.data)); } catch (e) { return {status: 'error', data: null, message: String(e)}; }
        c.cache = {src: ins.map((d) => d.data), out};
      }
      return {status: 'ok', data: c.cache.out, refreshing: ins.some((d) => d.refreshing)};
    }
    return state[id] || {status: 'loading', data: [], refreshing: false};
  }

  function runDraw(name) {
    const fn = draws[name];
    if (!fn) return;
    document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
      try { fn(el); } catch (e) { console.error('draw ' + name, e); }
    });
  }
  function redrawAll() {
    Object.keys(draws).forEach(runDraw);
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; redrawAll(); });
  }

  async function refresh(id) {
    const fn = loaders[id];
    if (!fn) return;
    const url = urls[id];
    const prev = state[id];
    if (!url) {
      state[id] = {status: 'missing', data: [], message: 'No sheet link set for ' + id + ' in config.js.'};
      schedule();
      return;
    }
    if (prev && prev.status === 'ok') state[id] = {...prev, refreshing: true};
    else state[id] = {status: 'loading', data: [], refreshing: false};
    schedule();
    try {
      const sep = url.includes('?') ? '&' : '?';
      let res;
      try { res = await fetch(url + sep + '_t=' + Date.now(), {cache: 'no-store'}); }
      catch (e) { throw new Error('Google refused the request. Check the sheet is shared as "Anyone with the link can view".'); }
      if (!res.ok) throw new Error('Google answered ' + res.status + '. Check the sheet is shared as "Anyone with the link can view".');
      const bytes = new Uint8Array(await res.arrayBuffer());
      const out = await fn({bytes});
      const rows = Array.isArray(out) ? out : out.rows;
      state[id] = {status: 'ok', data: rows, columns: out.columns || [], refreshing: false, at: new Date()};
    } catch (e) {
      console.error('load ' + id, e);
      state[id] = prev && prev.status === 'ok'
        ? {...prev, refreshing: false, stale: true, message: String(e.message || e)}
        : {status: 'error', data: [], message: String(e.message || e), refreshing: false};
    }
    schedule();
  }

  window.dash = {
    loader(id, def) { loaders[id] = def.fn; },
    calc(id, def) { calcs[id] = {inputs: def.inputs, fn: def.fn, cache: null}; },
    data,
    draw(name, fn) {
      if (fn) { draws[name] = fn; }
      runDraw(name);
    },
    onData(fn) { listeners.push(fn); try { fn(); } catch (e) { console.error(e); } },
    refresh,
    setLink(name) { if (history.replaceState) history.replaceState(null, '', location.pathname + location.search + '#' + name); },
    start() { Object.keys(loaders).forEach(refresh); },
    urls,
  };
  window.addEventListener('resize', schedule);
})();

// Date and number formatting used by app.js.
window.wrhFmt = (function () {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  return {
    parseDate(s) {
      let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
      if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      m = /^(\d{1,2})[ \/-]([A-Za-z]{3})[a-z]*[ \/-](\d{4})$/.exec(s);
      if (m) { const i = MON.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()); if (i >= 0) return new Date(Date.UTC(+m[3], i, +m[1])); }
      m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
      if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
      return null;
    },
    day(d) { return pad(d.getUTCDate()) + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); },
    hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); },
  };
})();
