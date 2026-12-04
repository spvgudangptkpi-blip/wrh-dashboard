// Turns the published Google Sheet files into rows. Same rules as the Claude version of the dashboard.

// ---------- helpers: CSV and XLSX ----------
window.wrhFile = (function () {
  const td = new TextDecoder('utf-8');
  const isZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;

  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  async function openXlsx(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 70000); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('The Excel file could not be opened.');
    const total = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    for (let n = 0; n < total; n++) {
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = td.decode(bytes.subarray(p + 46, p + 46 + nlen));
      entries[name] = {method, csize, off};
      p += 46 + nlen + xlen + clen;
    }
    const readEntry = async (name) => {
      const e = entries[name];
      if (!e) return null;
      const lnlen = dv.getUint16(e.off + 26, true);
      const lxlen = dv.getUint16(e.off + 28, true);
      const start = e.off + 30 + lnlen + lxlen;
      const raw = bytes.subarray(start, start + e.csize);
      if (e.method === 0) return td.decode(raw);
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).text();
    };
    const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&amp;/g, '&');
    const wbXml = await readEntry('xl/workbook.xml');
    const relXml = await readEntry('xl/_rels/workbook.xml.rels');
    if (!wbXml || !relXml) throw new Error('The Excel file has no workbook inside.');
    const rels = {};
    for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = (m[0].match(/\bId="([^"]+)"/) || [])[1];
      const t = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && t) rels[id] = t.replace(/^\/?xl\//, '').replace(/^\//, '');
    }
    const sheetFile = {};
    const sheetNames = [];
    for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
      const nm = (m[0].match(/\bname="([^"]+)"/) || [])[1];
      const rid = (m[0].match(/\br:id="([^"]+)"/) || [])[1];
      if (nm && rid && rels[rid]) { sheetFile[unxml(nm)] = 'xl/' + rels[rid]; sheetNames.push(unxml(nm)); }
    }
    const ssXml = await readEntry('xl/sharedStrings.xml');
    const shared = [];
    if (ssXml) {
      for (const m of ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
        shared.push(unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
      }
    }
    const colNum = (letters) => { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
    // Returns {rowNumber: {colIndex: value}}
    const readSheet = async (name, wantCols) => {
      const file = sheetFile[name];
      const xml = file ? await readEntry(file) : null;
      if (!xml) throw new Error('The tab "' + name + '" was not found in the published file.');
      const grid = {};
      for (const m of xml.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = colNum(m[1]);
        if (wantCols && !wantCols.includes(col)) continue;
        const inner = m[4] || '';
        const t = (m[3].match(/\bt="([^"]+)"/) || [])[1];
        let val = null;
        if (t === 'inlineStr') { val = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')); }
        else {
          const v = inner.match(/<v>([\s\S]*?)<\/v>/);
          if (!v) continue;
          if (t === 's') val = shared[+v[1]];
          else if (t === 'str' || t === 'e') val = unxml(v[1]);
          else if (t === 'b') val = v[1] === '1';
          else val = Number(v[1]);
        }
        const r = +m[2];
        (grid[r] = grid[r] || {})[col] = val;
      }
      return grid;
    };
    return {sheetNames, readSheet};
  }

  return {td, isZip, parseCsv, openXlsx};
})();

// ---------- Section 1: SOs waiting (Source Transit) ----------
dash.loader('so_waiting', {
  description: 'Reads the Source Transit tab (published CSV, or the Excel file of the whole sheet) and keeps SOs with status Menunggu diproses.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    let rows;
    const serialDate = (v) => {
      if (typeof v !== 'number' || v < 20000 || v > 80000) return v;
      const d = new Date(Math.round((v - 25569) * 86400000));
      return d.toISOString().slice(0, 10);
    };
    if (F.isZip(bytes)) {
      const wb = await F.openXlsx(bytes);
      const name = wb.sheetNames.includes('Source Transit') ? 'Source Transit' : wb.sheetNames[0];
      const grid = await wb.readSheet(name);
      const nums = Object.keys(grid).map(Number).sort((a, b) => a - b);
      rows = nums.map((rn) => {
        const r = grid[rn]; const arr = [];
        for (const [c, v] of Object.entries(r)) {
          let val = v;
          if (+c === 2 || +c === 17 || +c === 23) val = serialDate(v);
          if (+c === 5 && typeof v === 'number') val = String(Math.round(v));
          arr[+c] = val == null ? '' : (typeof val === 'boolean' ? (val ? 'TRUE' : 'FALSE') : String(val));
        }
        return arr;
      });
    } else {
      const text = F.td.decode(bytes);
      if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('The Source Transit link gave a web page, not a CSV. Use the "Publish to web" link with CSV format.');
      rows = F.parseCsv(text);
    }
    const h = rows.findIndex((r) => String(r[0] || '').trim() === 'SO No');
    if (h < 0) throw new Error('The Source Transit header row (SO No) was not found.');
    const g = (r, i) => (r[i] == null ? '' : String(r[i]).trim());
    const out = [];
    for (const r of rows.slice(h + 1)) {
      if (!r || !g(r, 0) || g(r, 9).toLowerCase() !== 'menunggu diproses') continue;
      const digits = g(r, 5).replace(/[^0-9-]/g, '');
      out.push({
        so_no: g(r, 0), so_date: g(r, 2), total: digits ? Number(digits) : null, customer: g(r, 7),
        kec: g(r, 11), remark: g(r, 13).replace(/\s+/g, ' '), lok: g(r, 15), created: g(r, 17),
        do_no: g(r, 21), do_date: g(r, 23), area: g(r, 26), category: g(r, 27), pic: g(r, 28),
        approved: g(r, 30).toUpperCase(), reason: g(r, 31), req_close: g(r, 35), in_so_list: g(r, 36),
        item: g(r, 38), gudang: g(r, 39), cutoff: g(r, 40),
      });
    }
    return {rows: out};
  },
});

// ---------- Section 2: Space Occupancy (CBM Project Warehouse) ----------
dash.loader('space', {
  description: 'Reads the Excel file of CBM Project Warehouse: adds up m³ per storage from Raw Stock(!), capacity and brands from Space Occupancy.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    if (!F.isZip(bytes)) throw new Error('The CBM Project Warehouse link must be published as Microsoft Excel (.xlsx), whole document.');
    const wb = await F.openXlsx(bytes);
    const A = 0, B = 1, P = 15, T = 19, U = 20, Z = 25, AA = 26, AG = 32;
    const raw = await wb.readSheet('Raw Stock(!)', [A, B, P, T, U, Z, AA, AG]);
    const occ = await wb.readSheet('Space Occupancy', [3, 4, 5, 6, 7, 8]);
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const r1 = (v) => Math.round(v * 10) / 10;

    const goods = [];
    const byStore = {};
    let overallUsed = 0;
    for (const [rn, r] of Object.entries(raw)) {
      if (+rn === 1 || !r[A]) continue;
      const cbm = num(r[Z]);
      const store = r[U] == null ? '' : String(r[U]).trim();
      const gud = r[T] == null ? '' : String(r[T]).trim().toUpperCase();
      if (cbm != null && !['DRIED', 'YPT', 'GUDANG'].includes(gud)) overallUsed += cbm;
      if (!store) continue;
      const s = (byStore[store] = byStore[store] || {used: 0, cap: null});
      if (num(r[AA]) != null) s.cap = num(r[AA]);
      if (cbm == null || cbm <= 0) continue;
      s.used += cbm;
      goods.push({store, item: String(r[A]).trim(), qty: num(r[P]), unit: r[B] == null ? '' : String(r[B]), multi: r[AG] == null ? '' : String(r[AG]), cbm});
    }

    const names = Object.keys(byStore).filter((k) => byStore[k].cap != null).sort((a, b) => a.localeCompare(b));
    const taken = new Set();
    const out = [];
    let overallCap = null;
    const rowNums = Object.keys(occ).map(Number).filter((n) => n >= 3).sort((a, b) => a - b);
    for (const rn of rowNums) {
      const r = occ[rn];
      const cap = num(r[4]);
      if (cap == null) continue;
      const brands = [5, 6, 7, 8].map((c) => r[c]).filter((x) => x != null && String(x).trim() !== '').map((x) => String(x).trim());
      const match = names.find((k) => !taken.has(k) && Math.abs(byStore[k].cap - cap) < 1e-6);
      if (match) {
        taken.add(match);
        const used = byStore[match].used;
        out.push({key: 'storage|' + match, kind: 'storage', storage: match, item: '', used_m3: r3(used), capacity_m3: r3(cap), pct: r1((used / cap) * 100), share_pct: null, qty: null, unit: '', multi: '', brands: brands.join(', ')});
      } else if (overallCap == null && rn > 10) {
        overallCap = cap;
      }
    }
    if (overallCap != null) {
      out.unshift({key: 'overall', kind: 'overall', storage: 'Overall (Excl. CT I)', item: '', used_m3: r3(overallUsed), capacity_m3: r3(overallCap), pct: r1((overallUsed / overallCap) * 100), share_pct: null, qty: null, unit: '', multi: '', brands: ''});
    }
    if (!taken.size) throw new Error('No storage from the Space Occupancy tab matched the stock data.');
    for (const g of goods) {
      if (!taken.has(g.store)) continue;
      const used = byStore[g.store].used;
      out.push({key: g.store + '|' + g.item, kind: 'item', storage: g.store, item: g.item, used_m3: r3(g.cbm), capacity_m3: null, pct: null, share_pct: used > 0 ? r1((g.cbm / used) * 100) : null, qty: g.qty, unit: g.unit, multi: g.multi, brands: ''});
    }
    return {rows: out};
  },
});
