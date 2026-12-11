/* ==========================================================
   reports.js — Reports & Export page.
   • PDF  : generated directly (A4, institution header, page numbers,
            category-wise tables, grand total)
   • Excel: real .xlsx (zip + SpreadsheetML), one sheet per category
            plus an All Inventory sheet, filters, frozen header
   • Print: A4 print layout, website navigation hidden automatically
   No external libraries are required.
   ========================================================== */

const Reports = (() => {

  const REPORT_TYPES = [
    { id: 'all', label: 'All Items', icon: '📦' },
    { id: 'mic', label: 'Microphones Only', icon: '🎤' },
    { id: 'wire', label: 'Wires Only', icon: '🔌' },
    { id: 'speaker', label: 'Speakers Only', icon: '🔊' },
    { id: 'amplifier', label: 'Amplifiers Only', icon: '📻' },
    { id: 'other', label: 'Other Equipment', icon: '🧰' },
    { id: 'location', label: 'Location-wise Report', icon: '📍' },
    { id: 'company', label: 'Company-wise Report', icon: '🏭' },
    { id: 'condition', label: 'Condition-wise Report', icon: '🛠️' },
  ];
  const BASE_TYPES = ['mic', 'wire', 'speaker', 'amplifier', 'other'];

  // Column layouts (PDF widths add up to 515 pt = A4 width minus margins)
  const COLS_CATEGORY = [
    { k: 'id', h: 'Item ID', w: 50 },
    { k: 'name', h: 'Item Name', w: 92 },
    { k: 'brand', h: 'Company', w: 58 },
    { k: 'typeSpec', h: 'Type / Specifications', w: 110 },
    { k: 'quantity', h: 'Qty', w: 28, num: true },
    { k: 'location', h: 'Location', w: 62 },
    { k: 'condition', h: 'Condition', w: 55 },
    { k: 'dateAdded', h: 'Date Added', w: 60, fmt: fmtDate },
  ];
  const COLS_GROUPED = [
    { k: 'id', h: 'Item ID', w: 50 },
    { k: 'category', h: 'Category', w: 88, fmt: (_v, it) => Categories.name(it.category) },
    { k: 'name', h: 'Item Name', w: 110 },
    { k: 'brand', h: 'Company', w: 66 },
    { k: 'quantity', h: 'Qty', w: 30, num: true },
    { k: 'location', h: 'Location', w: 70 },
    { k: 'condition', h: 'Condition', w: 60 },
    { k: 'dateAdded', h: 'Date', w: 41, fmt: fmtDate },
  ];

  const reportState = { type: 'all', excluded: [] };

  /* ---------- Data preparation ---------- */
  function cellValue(item, col) {
    const raw = item[col.k];
    if (col.fmt) return col.fmt(raw, item) ?? '';
    return raw ?? '';
  }

  function detailsText(item) {
    const base = Categories.baseOf(item.category);
    const skip = ['quantity', 'location', 'condition', 'remarks', 'dateOfEntry', 'name', 'brand', 'model'];
    return FIELDS_BY_BASE[base]
      .filter((f) => !skip.includes(f.key))
      .filter((f) => !f.show || f.show(item.data || {}))
      .filter((f) => item.data && item.data[f.key] !== undefined && item.data[f.key] !== '')
      .map((f) => `${f.label.replace(' (Optional)', '')}: ${item.data[f.key]}`)
      .join('; ');
  }

  function byName(a, b) { return (a.name || '').localeCompare(b.name || ''); }

  /** Builds a report model from the current type and excluded categories */
  function buildReport(type, excluded) {
    const meta = REPORT_TYPES.find((t) => t.id === type) || REPORT_TYPES[0];
    let items = Store.items().filter((i) => !excluded.includes(i.category));
    if (BASE_TYPES.includes(type)) items = items.filter((i) => Categories.baseOf(i.category) === type);

    const groups = [];
    if (['all', ...BASE_TYPES].includes(type)) {
      Categories.all().forEach((c) => {
        const arr = items.filter((i) => i.category === c.id).sort(byName);
        if (arr.length) groups.push({ title: c.name, items: arr });
      });
      return { type, title: meta.label, mode: 'category', groups, items: sortForList(items), units: sumQty(items), count: items.length };
    }

    const keyFn = {
      location: (i) => i.location || 'Not specified',
      company: (i) => i.brand || 'Not specified',
      condition: (i) => i.condition || 'Not specified',
    }[type];
    const prefix = { location: 'Location: ', company: 'Company: ', condition: 'Condition: ' }[type];
    const map = new Map();
    items.forEach((i) => {
      const k = keyFn(i);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(i);
    });
    let keys = [...map.keys()];
    if (type === 'condition') keys.sort((a, b) => CONDITIONS.indexOf(a) - CONDITIONS.indexOf(b));
    else keys.sort((a, b) => a.localeCompare(b));
    keys.forEach((k) => groups.push({ title: prefix + k, items: map.get(k).sort(byName) }));
    return { type, title: meta.label, mode: 'grouped', groups, items: sortForList(items), units: sumQty(items), count: items.length };
  }

  function sortForList(items) {
    return [...items].sort((a, b) => {
      const ca = Categories.name(a.category), cb = Categories.name(b.category);
      return ca.localeCompare(cb) || byName(a, b);
    });
  }

  function reportMetaLine(report) {
    return `Generated on ${fmtNow()}  |  Entries: ${report.count}  |  Total quantity: ${report.units}`;
  }

  /* ==========================================================
     PRINT
     ========================================================== */
  function printHtml(report) {
    const cols = report.mode === 'category' ? COLS_CATEGORY : COLS_GROUPED;
    const head = `
      <div class="print-head">
        <div class="inst">${esc(APP.institution)}</div>
        <div class="dept">${esc(APP.department)}</div>
        <div class="title">AUDIO DEPARTMENT INVENTORY REPORT</div>
        <div class="meta">${esc(report.title)}</div>
        <div class="meta">${esc(reportMetaLine(report))}</div>
      </div>`;

    const body = report.groups.length
      ? report.groups.map((g) => `
          <div class="print-cat-title">${esc(g.title)} <span style="font-weight:400;font-size:9pt">(${g.items.length} ${g.items.length === 1 ? 'entry' : 'entries'})</span></div>
          <table>
            <thead><tr>${cols.map((c) => `<th style="${c.num ? 'text-align:right' : ''}">${esc(c.h)}</th>`).join('')}</tr></thead>
            <tbody>
              ${g.items.map((it) => `<tr>${cols.map((c) => {
                const v = cellValue(it, c);
                return `<td style="${c.num ? 'text-align:right' : ''}">${esc(v === '' ? '—' : v)}</td>`;
              }).join('')}</tr>`).join('')}
              <tr class="total-row"><td colspan="${cols.length - 1}" style="text-align:right">Subtotal</td><td style="text-align:right">${sumQty(g.items)}</td></tr>
            </tbody>
          </table>`).join('')
      : `<p style="margin-top:30px;text-align:center">No items match the selected report options.</p>`;

    const grand = `<div class="grand">GRAND TOTAL QUANTITY: ${report.units} units &nbsp;|&nbsp; ${report.count} entries</div>`;
    const foot = `<div class="print-foot">${esc(APP.institution)} · Audio Department Inventory</div>`;

    return head + body + grand + foot;
  }

  function printReport(report) {
    if (!report.count) return Toast.error('There are no items to print with the current selection.');
    document.getElementById('print-area').innerHTML = printHtml(report);
    // Let the browser lay out the print area before the print dialog opens
    setTimeout(() => window.print(), 60);
  }

  /** Print a list of items (used by Inventory and Detail pages) */
  function printItems(items, title) {
    const sorted = sortForList(items);
    const groupsMap = new Map();
    sorted.forEach((i) => {
      const k = Categories.name(i.category);
      if (!groupsMap.has(k)) groupsMap.set(k, []);
      groupsMap.get(k).push(i);
    });
    const report = {
      type: 'print',
      title,
      mode: 'category',
      groups: [...groupsMap].map(([t, arr]) => ({ title: t, items: arr })),
      items: sorted,
      units: sumQty(sorted),
      count: sorted.length,
    };
    printReport(report);
  }

  /* ==========================================================
     PDF (hand-written PDF 1.4 writer, Helvetica, A4)
     ========================================================== */
  const PDF = (() => {
    const PW = 595, PH = 842, M = 40, CW = PW - 2 * M, BOT = 56;
    const NAVY = [0.06, 0.14, 0.26];
    const NAVY_MID = [0.11, 0.23, 0.42];
    const GREY = [0.36, 0.40, 0.46];
    const LIGHT = [0.95, 0.96, 0.98];
    const WHITE = [1, 1, 1];
    const LINE = [0.80, 0.84, 0.88];

    const sanitize = (s) => String(s ?? '')
      .replace(/[·•]/g, ' - ')
      .replace(/[–—]/g, '-')
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^\x20-\x7E]/g, '?');
    const pdfEsc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const col = (c) => c.map((n) => n.toFixed(3)).join(' ');
    const fit = (s, w, size) => {
      const clean = sanitize(s);
      const max = Math.max(3, Math.floor((w - 6) / (size * 0.5)));
      return clean.length > max ? clean.slice(0, max - 2) + '..' : clean;
    };

    function build(pages) {
      const objs = [];
      const pageIds = [];
      let next = 5;
      const entries = pages.map((p) => {
        const contentId = next++;
        const pageId = next++;
        pageIds.push(pageId);
        return { contentId, pageId, ops: p.ops };
      });
      objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
      objs[2] = `<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${pages.length} >>`;
      objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
      objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
      entries.forEach((e) => {
        const stream = e.ops.join('\n');
        objs[e.contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
        objs[e.pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${e.contentId} 0 R >>`;
      });

      let out = '%PDF-1.4\n';
      const offsets = [];
      for (let i = 1; i < objs.length; i++) {
        offsets[i] = out.length;
        out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
      }
      const xref = out.length;
      out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
      for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info << /Title (Audio Department Inventory Report) /Producer (Audio Inventory) >> >>\nstartxref\n${xref}\n%%EOF`;
      return new Blob([out], { type: 'application/pdf' });
    }

    function make(report) {
      const pages = [];
      let pg = null;
      let y = 0;
      const op = (s) => pg.ops.push(s);

      const text = (x, yy, raw, size = 8, bold = false, color = [0, 0, 0], align = 'left') => {
        const s = sanitize(raw);
        const w = s.length * size * (bold ? 0.55 : 0.5);
        const xx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
        op(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${col(color)} rg ${xx.toFixed(2)} ${yy.toFixed(2)} Td (${pdfEsc(s)}) Tj ET`);
      };
      const rect = (x, yy, w, h, color) => op(`${col(color)} rg ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
      const hline = (x1, x2, yy, color = LINE, width = 0.6) => op(`${col(color)} RG ${width} w ${x1.toFixed(2)} ${yy.toFixed(2)} m ${x2.toFixed(2)} ${yy.toFixed(2)} l S`);

      const newPage = () => {
        pg = { ops: [] };
        pages.push(pg);
        y = PH - M;
      };

      const tableHeader = (cols) => {
        const h = 17;
        rect(M, y - h, CW, h, NAVY);
        let x = M;
        cols.forEach((c) => {
          if (c.num) text(x + c.w - 4, y - h + 5, c.h, 7.5, true, WHITE, 'right');
          else text(x + 4, y - h + 5, c.h, 7.5, true, WHITE);
          x += c.w;
        });
        y -= h;
      };

      // ---- First page header
      newPage();
      text(PW / 2, y - 12, APP.institution, 12, true, NAVY, 'center');
      text(PW / 2, y - 25, APP.department, 8.5, false, GREY, 'center');
      text(PW / 2, y - 48, 'AUDIO DEPARTMENT INVENTORY REPORT', 15, true, NAVY, 'center');
      text(PW / 2, y - 63, report.title, 10, true, [0.2, 0.25, 0.32], 'center');
      text(PW / 2, y - 76, reportMetaLine(report), 8, false, GREY, 'center');
      hline(M, PW - M, y - 86, NAVY, 1.2);
      y -= 100;

      const cols = report.mode === 'category' ? COLS_CATEGORY : COLS_GROUPED;

      if (!report.groups.length) {
        text(M, y - 10, 'No items match the selected report options.', 10, false, GREY);
        y -= 30;
      }

      report.groups.forEach((g) => {
        const need = 20 + 17 + 15 * Math.min(g.items.length, 2) + 26;
        if (y - need < BOT) newPage();

        rect(M, y - 13, 3, 15, NAVY_MID);
        text(M + 9, y - 9, g.title, 10, true, NAVY);
        text(PW - M, y - 9, `${g.items.length} ${g.items.length === 1 ? 'entry' : 'entries'}  |  ${sumQty(g.items)} units`, 8, false, GREY, 'right');
        y -= 22;

        tableHeader(cols);
        g.items.forEach((it, idx) => {
          if (y - 15 < BOT) {
            newPage();
            tableHeader(cols);
          }
          if (idx % 2 === 1) rect(M, y - 15, CW, 15, LIGHT);
          let x = M;
          cols.forEach((c) => {
            const raw = cellValue(it, c);
            const v = fit(raw === '' ? '-' : raw, c.w, 7.5);
            if (c.num) text(x + c.w - 4, y - 10.5, v, 7.5, true, [0.06, 0.14, 0.26], 'right');
            else text(x + 4, y - 10.5, v, 7.5, false, [0.15, 0.18, 0.23]);
            x += c.w;
          });
          hline(M, PW - M, y - 15);
          y -= 15;
        });

        rect(M, y - 17, CW, 17, [0.89, 0.92, 0.96]);
        text(PW - M - 6, y - 11.5, `Subtotal: ${sumQty(g.items)} units`, 8.5, true, NAVY, 'right');
        y -= 27;
      });

      // ---- Grand total
      if (y - 60 < BOT) newPage();
      y -= 4;
      rect(M, y - 34, CW, 34, NAVY);
      text(M + 12, y - 14, 'GRAND TOTAL QUANTITY', 10, true, WHITE);
      text(M + 12, y - 27, `Total entries: ${report.count}`, 8, false, [0.85, 0.9, 0.96]);
      text(PW - M - 12, y - 20, `${report.units} units`, 13, true, WHITE, 'right');
      y -= 44;

      // ---- Footers with page numbers
      pages.forEach((p, i) => {
        pg = p;
        hline(M, PW - M, BOT - 12, LINE, 0.6);
        text(M, BOT - 24, `${APP.institution}  ·  Audio Department Inventory`, 7.5, false, GREY);
        text(PW - M, BOT - 24, `Page ${i + 1} of ${pages.length}`, 7.5, true, GREY, 'right');
        text(PW - M, BOT - 34, `Printed ${fmtNow()}`, 6.5, false, GREY, 'right');
      });

      return build(pages);
    }

    return { make };
  })();

  /* ==========================================================
     XLSX (Office Open XML written by hand, stored in a ZIP)
     ========================================================== */
  const XLSX = (() => {
    const enc = new TextEncoder();
    const CRC_TABLE = (() => {
      const t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
      }
      return t;
    })();
    const crc32 = (bytes) => {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    };
    const xmlEsc = (s) => String(s ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const colName = (n) => {
      let s = '';
      n += 1;
      while (n > 0) {
        const m = (n - 1) % 26;
        s = String.fromCharCode(65 + m) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };
    const safeSheetName = (name, used) => {
      let base = String(name).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Sheet';
      let n = base, k = 2;
      while (used.has(n.toLowerCase())) {
        const suffix = ` (${k++})`;
        n = base.slice(0, 31 - suffix.length) + suffix;
      }
      used.add(n.toLowerCase());
      return n;
    };

    const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="15"/><color rgb="FF0F2442"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF5B6676"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF0F2442"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1B3A6B"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE4EBF5"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFC9D2DE"/></left><right style="thin"><color rgb="FFC9D2DE"/></right><top style="thin"><color rgb="FFC9D2DE"/></top><bottom style="thin"><color rgb="FFC9D2DE"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="1" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

    /** sheet: { name, title, subtitle, headers, rows, numeric:Set<colIndex> } */
    function sheetXml(sh, tabSelected) {
      const ncol = sh.headers.length;
      const lastCol = colName(ncol - 1);
      const lastRow = 4 + sh.rows.length;
      const cellStr = (ref, v, s) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
      const rowsXml = [];

      rowsXml.push(`<row r="1" ht="22" customHeight="1">${cellStr('A1', sh.title, 1)}</row>`);
      rowsXml.push(`<row r="2">${cellStr('A2', sh.subtitle, 2)}</row>`);
      rowsXml.push(`<row r="4" ht="30" customHeight="1">${sh.headers.map((h, i) => cellStr(`${colName(i)}4`, h, 3)).join('')}</row>`);

      sh.rows.forEach((r, ri) => {
        const rn = 5 + ri;
        const cells = r.map((v, ci) => {
          const ref = `${colName(ci)}${rn}`;
          if (sh.numeric.has(ci) && typeof v === 'number') return `<c r="${ref}" s="5"><v>${v}</v></c>`;
          return cellStr(ref, v, 4);
        }).join('');
        rowsXml.push(`<row r="${rn}">${cells}</row>`);
      });

      if (sh.rows.length) {
        const tr = lastRow + 1;
        const cells = sh.headers.map((_h, ci) => {
          const ref = `${colName(ci)}${tr}`;
          if (ci === 0) return cellStr(ref, `TOTAL (${sh.rows.length} entries)`, 6);
          if (sh.numeric.has(ci)) {
            const sum = sh.rows.reduce((n, r) => n + (typeof r[ci] === 'number' ? r[ci] : 0), 0);
            return `<c r="${ref}" s="7"><f>SUM(${colName(ci)}5:${colName(ci)}${lastRow})</f><v>${sum}</v></c>`;
          }
          return `<c r="${ref}" s="6"/>`;
        }).join('');
        rowsXml.push(`<row r="${tr}">${cells}</row>`);
      }

      const widths = sh.headers.map((h, ci) => {
        const longest = Math.max(String(h).length * 0.9, ...sh.rows.map((r) => String(r[ci] ?? '').length));
        return Math.min(48, Math.max(10, Math.round(longest + 3)));
      });
      const colsXml = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
      const filterRef = `A4:${lastCol}${lastRow}`;

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"${tabSelected ? ' tabSelected="1"' : ''}><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${colsXml}</cols>
<sheetData>${rowsXml.join('')}</sheetData>
<autoFilter ref="${filterRef}"/>
<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
    }

    function zip(files) {
      const parts = [];
      const central = [];
      let offset = 0;
      const d = new Date();
      const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
      const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();

      files.forEach((f) => {
        const nameB = enc.encode(f.name);
        const dataB = enc.encode(f.data);
        const crc = crc32(dataB);

        const local = new Uint8Array(30 + nameB.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true);
        lv.setUint16(8, 0, true);
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, dataB.length, true);
        lv.setUint32(22, dataB.length, true);
        lv.setUint16(26, nameB.length, true);
        lv.setUint16(28, 0, true);
        local.set(nameB, 30);
        parts.push(local, dataB);

        const cen = new Uint8Array(46 + nameB.length);
        const cv = new DataView(cen.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, dataB.length, true);
        cv.setUint32(24, dataB.length, true);
        cv.setUint16(28, nameB.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);
        cen.set(nameB, 46);
        central.push(cen);

        offset += local.length + dataB.length;
      });

      const cenSize = central.reduce((n, c) => n + c.length, 0);
      const end = new Uint8Array(22);
      const ev = new DataView(end.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, files.length, true);
      ev.setUint16(10, files.length, true);
      ev.setUint32(12, cenSize, true);
      ev.setUint32(16, offset, true);

      return new Blob([...parts, ...central, end], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    }

    function workbook(sheets) {
      const used = new Set();
      const names = sheets.map((s) => safeSheetName(s.name, used));
      const sheetsXml = names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
      const filters = sheets.map((s, i) => {
        const last = 4 + s.rows.length;
        const ref = `'${names[i].replace(/'/g, "''")}'!$A$4:$${colName(s.headers.length - 1)}$${last}`;
        return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xmlEsc(ref)}</definedName>`;
      }).join('');

      const files = [
        { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets.map((_s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>` },
        { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
        { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="20000" windowHeight="12000"/></bookViews>
<sheets>${sheetsXml}</sheets>
<definedNames>${filters}</definedNames>
</workbook>` },
        { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((_s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>` },
        { name: 'xl/styles.xml', data: STYLES },
        ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s, i === 0) })),
      ];
      return zip(files);
    }

    return { workbook };
  })();

  /** Builds the Excel workbook: All Inventory sheet + one sheet per category */
  function buildExcel(report) {
    const headers = ['Item ID', 'Category', 'Item Name', 'Company / Brand', 'Model', 'Type / Specifications',
      'Additional Details', 'Quantity', 'Location', 'Condition', 'Date of Entry', 'Remarks'];
    const numeric = new Set([7]);
    const toRow = (it) => [
      it.id, Categories.name(it.category), it.name, it.brand || '', it.model || '', it.typeSpec || '',
      detailsText(it), Number(it.quantity) || 0, it.location || '', it.condition || '', fmtDate(it.dateAdded), it.remarks || '',
    ];
    const subtitle = `${reportMetaLine(report)}`;
    const sheets = [{
      name: 'All Inventory',
      title: `${APP.institution} — AUDIO DEPARTMENT INVENTORY REPORT (${report.title})`,
      subtitle, headers, numeric,
      rows: report.items.map(toRow),
    }];
    Categories.all().forEach((c) => {
      const arr = report.items.filter((i) => i.category === c.id);
      if (!arr.length) return;
      sheets.push({
        name: c.name,
        title: `${APP.institution} — ${c.name}`,
        subtitle: `Entries: ${arr.length}  |  Total quantity: ${sumQty(arr)}  |  Generated on ${fmtNow()}`,
        headers, numeric,
        rows: arr.map(toRow),
      });
    });
    return XLSX.workbook(sheets);
  }

  /* ---------- Download helpers ---------- */
  function fileStamp() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  }

  function exportPdf(report) {
    if (!report.count) return Toast.error('There are no items to export with the current selection.');
    try {
      downloadBlob(`AudioInventory-Report-${report.type}-${fileStamp()}.pdf`, PDF.make(report));
      Toast.success('PDF report downloaded.');
    } catch (err) {
      console.error(err);
      Toast.error('The PDF could not be created. Please try again.');
    }
  }

  function exportExcel(report) {
    if (!report.count) return Toast.error('There are no items to export with the current selection.');
    try {
      downloadBlob(`AudioInventory-Inventory-${report.type}-${fileStamp()}.xlsx`, buildExcel(report));
      Toast.success('Excel workbook downloaded.');
    } catch (err) {
      console.error(err);
      Toast.error('The Excel file could not be created. Please try again.');
    }
  }

  /* ==========================================================
     Reports page UI
     ========================================================== */
  function render(view) {
    view.innerHTML = `
      ${pageHead('Reports & Export', 'Create professional PDF, Excel and printed reports. Choose the report type and the categories to include.')}
      <div class="card">
        <h2>1. Choose report type</h2>
        <div class="cat-picker" id="rpt-types" style="margin-bottom:0">
          ${REPORT_TYPES.map((t) => `
            <button type="button" class="cat-option ${t.id === reportState.type ? 'selected' : ''}" data-rtype="${t.id}">
              <div class="ci">${t.icon}</div>
              <div class="cn">${esc(t.label)}</div>
            </button>`).join('')}
        </div>
      </div>

      <div class="card">
        <h2>2. Include categories</h2>
        <p class="muted">Untick a category to leave it out of the report, Excel export and print.</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin:12px 0">
          ${Categories.all().map((c) => `
            <label style="display:flex;align-items:center;gap:8px;border:1px solid var(--grey-200);border-radius:10px;padding:8px 12px;background:#fff;cursor:pointer">
              <input type="checkbox" data-cat-check="${esc(c.id)}" ${reportState.excluded.includes(c.id) ? '' : 'checked'} style="width:auto" />
              <span>${c.icon || '🧰'} ${esc(c.name)}</span>
            </label>`).join('')}
        </div>
        <div style="display:flex;gap:8px"><button class="btn btn-sm" id="cats-all">Select all</button><button class="btn btn-sm" id="cats-none">Clear all</button></div>
      </div>

      <div class="card">
        <h2>3. Preview</h2>
        <div id="rpt-preview"></div>
      </div>

      <div class="card">
        <h2>4. Export</h2>
        <p class="muted">PDF and Excel files are downloaded to your device. Print opens the A4 print dialog, where you can also choose <i>Save as PDF</i>.</p>
        <div class="form-actions" style="justify-content:flex-start;border:none;padding-top:10px;margin-top:6px;flex-wrap:wrap">
          <button class="btn btn-primary" id="rpt-pdf">📄 Download PDF</button>
          <button class="btn" id="rpt-xlsx">📊 Download Excel (.xlsx)</button>
          <button class="btn" id="rpt-print">🖨️ Print report</button>
        </div>
      </div>`;

    const current = () => buildReport(reportState.type, reportState.excluded);

    function updatePreview() {
      const r = current();
      const preview = view.querySelector('#rpt-preview');
      const exportBtns = ['#rpt-pdf', '#rpt-xlsx', '#rpt-print'].map((s) => view.querySelector(s));
      exportBtns.forEach((b) => { b.disabled = r.count === 0; });
      if (!r.count) {
        preview.innerHTML = `<div class="empty"><div class="big">🗂️</div>No items match this report. Add items or include more categories.</div>`;
        return;
      }
      preview.innerHTML = `
        <div class="grid grid-3" style="margin-bottom:16px">
          <div class="card stat"><div class="stat-ico">🧾</div><div><div class="stat-label">Report</div><div class="stat-value" style="font-size:1.05rem">${esc(r.title)}</div></div></div>
          <div class="card stat"><div class="stat-ico">📋</div><div><div class="stat-label">Entries</div><div class="stat-value">${r.count}</div></div></div>
          <div class="card stat"><div class="stat-ico">🔢</div><div><div class="stat-label">Total quantity</div><div class="stat-value">${r.units}</div></div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Section</th><th class="num">Entries</th><th class="num">Quantity</th></tr></thead>
            <tbody>
              ${r.groups.map((g) => `<tr><td>${esc(g.title)}</td><td class="num">${g.items.length}</td><td class="num">${sumQty(g.items)}</td></tr>`).join('')}
              <tr class="total-row" style="font-weight:700;background:var(--navy-100)"><td>Grand total</td><td class="num">${r.count}</td><td class="num">${r.units}</td></tr>
            </tbody>
          </table>
        </div>`;
    }

    view.querySelector('#rpt-types').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rtype]');
      if (!btn) return;
      reportState.type = btn.dataset.rtype;
      view.querySelectorAll('[data-rtype]').forEach((b) => b.classList.toggle('selected', b === btn));
      updatePreview();
    });

    view.querySelectorAll('[data-cat-check]').forEach((cb) => cb.addEventListener('change', () => {
      const id = cb.dataset.catCheck;
      reportState.excluded = cb.checked
        ? reportState.excluded.filter((x) => x !== id)
        : [...new Set([...reportState.excluded, id])];
      updatePreview();
    }));

    view.querySelector('#cats-all').addEventListener('click', () => {
      reportState.excluded = [];
      view.querySelectorAll('[data-cat-check]').forEach((cb) => { cb.checked = true; });
      updatePreview();
    });
    view.querySelector('#cats-none').addEventListener('click', () => {
      reportState.excluded = Categories.all().map((c) => c.id);
      view.querySelectorAll('[data-cat-check]').forEach((cb) => { cb.checked = false; });
      updatePreview();
    });

    view.querySelector('#rpt-pdf').addEventListener('click', () => exportPdf(current()));
    view.querySelector('#rpt-xlsx').addEventListener('click', () => exportExcel(current()));
    view.querySelector('#rpt-print').addEventListener('click', () => printReport(current()));

    updatePreview();
  }

  return { render, printItems, printReport, buildReport };
})();
