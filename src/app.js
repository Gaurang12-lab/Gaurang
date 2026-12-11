/* ==========================================================
   app.js — router, shared UI helpers, dashboard, inventory list,
   item detail view.
   ========================================================== */

/* ---------- Toast notifications ---------- */
const Toast = {
  show(msg, type = 'success') {
    const wrap = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : ''}`;
    el.setAttribute('role', 'status');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 350);
    }, type === 'error' ? 5200 : 3200);
  },
  success(msg) { this.show(msg, 'success'); },
  error(msg) { this.show(msg, 'error'); },
};

/* ---------- Confirm dialog (returns a Promise<boolean>) ---------- */
const Modal = {
  confirm({ title, message, confirmText = 'Confirm', danger = false, requireText = null }) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <h3 id="modal-title">${esc(title)}</h3>
          <p class="muted" style="font-size:0.95rem;color:var(--grey-800)">${message}</p>
          ${requireText ? `
            <div class="field" style="margin-top:12px">
              <label for="modal-input">Type <b>${esc(requireText)}</b> to confirm</label>
              <input type="text" id="modal-input" autocomplete="off" />
            </div>` : ''}
          <div class="modal-actions">
            <button class="btn" data-act="cancel">Cancel</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok" id="modal-ok">${esc(confirmText)}</button>
          </div>
        </div>`;
      document.body.appendChild(back);
      const input = back.querySelector('#modal-input');
      const okBtn = back.querySelector('#modal-ok');
      if (input) {
        okBtn.disabled = true;
        input.addEventListener('input', () => {
          okBtn.disabled = input.value.trim() !== requireText;
        });
        setTimeout(() => input.focus(), 30);
      } else {
        setTimeout(() => okBtn.focus(), 30);
      }
      const close = (result) => {
        document.removeEventListener('keydown', onKey);
        back.remove();
        resolve(result);
      };
      const onKey = (e) => { if (e.key === 'Escape') close(false); };
      document.addEventListener('keydown', onKey);
      back.addEventListener('click', (e) => {
        if (e.target === back) close(false);
        const act = e.target.dataset.act;
        if (act === 'cancel') close(false);
        if (act === 'ok' && !okBtn.disabled) close(true);
      });
    });
  },
};

/* ---------- Shared helpers ---------- */
const badgeForCondition = (c) => `<span class="badge ${conditionClass(c)}">${esc(c || '—')}</span>`;
const badgeForCategory = (id) => `<span class="badge badge-cat">${esc(Categories.name(id))}</span>`;
const sumQty = (list) => list.reduce((n, i) => n + (parseInt(i.quantity, 10) || 0), 0);
const itemIcon = (catId) => Categories.get(catId)?.icon || '🧰';

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function pageHead(title, subtitle, actionsHtml = '') {
  return `
    <div class="page-head">
      <div>
        <h1>${title}</h1>
        ${subtitle ? `<p>${subtitle}</p>` : ''}
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">${actionsHtml}</div>
    </div>`;
}

/* ---------- Router ---------- */
const Router = {
  routes: {},
  register(name, fn) { this.routes[name] = fn; },
  current() {
    const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
    return { name: parts[0] || 'dashboard', args: parts.slice(1) };
  },
  go() {
    const view = document.getElementById('view');
    const { name, args } = this.current();
    document.querySelectorAll('#nav a').forEach((a) => {
      a.classList.toggle('active', a.dataset.route === name || (name === 'item' && a.dataset.route === 'inventory') || (name === 'add' && a.dataset.route === 'add' && args[0] === undefined));
    });
    closeSidebar();
    view.onclick = null; // page-level click handlers never carry over to another page
    const fn = this.routes[name];
    if (!fn) {
      view.innerHTML = `<div class="card empty"><div class="big">🔎</div><h2>Page not found</h2><p><a href="#/dashboard">Return to the Dashboard</a></p></div>`;
      return;
    }
    try {
      fn(view, args);
      window.scrollTo(0, 0);
    } catch (err) {
      console.error(err);
      view.innerHTML = `<div class="card empty"><div class="big">⚠️</div><h2>Something went wrong on this page</h2><p class="muted">${esc(err.message)}</p><p><a href="#/dashboard">Return to the Dashboard</a></p></div>`;
    }
  },
};

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.querySelector('.overlay-bg')?.remove();
}

/* ---------- Dashboard ---------- */
function renderDashboard(view) {
  const items = Store.items();
  const cats = Categories.all();
  const totalUnits = sumQty(items);
  const byBase = (base) => sumQty(items.filter((i) => Categories.baseOf(i.category) === base));
  const receivers = items
    .filter((i) => Categories.baseOf(i.category) === 'mic' && i.data?.receiverAvailable === 'Yes')
    .reduce((n, i) => n + (parseInt(i.data.receiverCount, 10) || 0), 0);
  const otherUnits = sumQty(items.filter((i) => Categories.baseOf(i.category) === 'other'));
  const needRepair = items.filter((i) => i.condition !== 'Working').length;

  const maxUnits = Math.max(1, ...cats.map((c) => sumQty(items.filter((i) => i.category === c.id))));
  const catRows = cats.map((c) => {
    const units = sumQty(items.filter((i) => i.category === c.id));
    const pct = Math.round((units / maxUnits) * 100);
    return `
      <div class="cat-bar-row">
        <div><span style="margin-right:6px">${c.icon || '🧰'}</span>${esc(c.name)}</div>
        <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${pct}%"></div></div>
        <div class="cat-bar-num">${units}</div>
      </div>`;
  }).join('');

  const recent = [...items]
    .sort((a, b) => (b.dateAdded + b.id).localeCompare(a.dateAdded + a.id))
    .slice(0, 6);
  const recentHtml = recent.length
    ? recent.map((i) => `
        <div class="recent-item">
          <div>
            <a class="item-link" href="#/item/${esc(i.id)}">${esc(i.name)}</a>
            <div class="muted" style="font-size:0.8rem">${esc(i.id)} · ${badgeForCategory(i.category)}</div>
          </div>
          <div style="text-align:right">
            <div style="font-weight:600">Qty ${esc(i.quantity)}</div>
            <div class="muted" style="font-size:0.8rem">${fmtDate(i.dateAdded)}</div>
          </div>
        </div>`).join('')
    : `<div class="empty"><div class="big">📭</div>No items yet. Use <b>Add New Item</b> to begin.</div>`;

  const stat = (icon, label, value, sub) => `
    <div class="card stat">
      <div class="stat-ico">${icon}</div>
      <div>
        <div class="stat-label">${label}</div>
        <div class="stat-value">${value}</div>
        <div class="stat-sub">${sub}</div>
      </div>
    </div>`;

  view.innerHTML = `
    <div class="dash-hero">
      <div>
        <h1>Welcome, Audio Seva Team</h1>
        <p>${items.length} entries recorded in the department inventory${needRepair ? ` · <b>${needRepair}</b> need attention` : ''}.</p>
      </div>
      <a class="btn btn-primary" href="#/add">＋ Quick Add Item</a>
    </div>

    <div class="grid grid-4" style="margin-bottom:18px">
      ${stat('📦', 'Total Items', totalUnits, `${items.length} entries`)}
      ${stat('🎤', 'Microphones', byBase('mic'), 'units recorded')}
      ${stat('🔌', 'Wires &amp; Cables', byBase('wire'), 'units recorded')}
      ${stat('🔊', 'Speakers', byBase('speaker'), 'units recorded')}
      ${stat('📻', 'Amplifiers', byBase('amplifier'), 'units recorded')}
      ${stat('🎛️', 'Receivers', receivers, 'on wireless mic entries')}
      ${stat('🧰', 'Other Equipment', otherUnits, 'incl. custom categories')}
      ${stat('⚠️', 'Needs Attention', needRepair, 'repair or damaged')}
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2>Category-wise Statistics</h2>
        <p class="muted">Total units in each category</p>
        ${catRows}
      </div>
      <div class="card">
        <h2>Recently Added Items</h2>
        <p class="muted">Latest six entries</p>
        ${recentHtml}
        <div style="margin-top:14px"><a href="#/inventory">View all inventory →</a></div>
      </div>
    </div>`;
}

/* ---------- Inventory list ---------- */
const invState = { q: '', cat: '', brand: '', loc: '', cond: '', sort: 'date', dir: 'desc', page: 1 };

function filterItems() {
  const s = invState;
  const q = s.q.trim().toLowerCase();
  return Store.items().filter((i) =>
    (!s.cat || i.category === s.cat) &&
    (!s.brand || i.brand === s.brand) &&
    (!s.loc || i.location === s.loc) &&
    (!s.cond || i.condition === s.cond) &&
    (!q || [i.id, i.name, i.brand, i.model].join(' ').toLowerCase().includes(q))
  );
}

function sortItems(list) {
  const m = invState.dir === 'asc' ? 1 : -1;
  const keyFns = {
    name: (i) => (i.name || '').toLowerCase(),
    category: (i) => Categories.name(i.category).toLowerCase(),
    quantity: (i) => parseInt(i.quantity, 10) || 0,
    date: (i) => `${i.dateAdded}|${i.id}`,
  };
  const k = keyFns[invState.sort] || keyFns.date;
  return [...list].sort((a, b) => {
    const A = k(a), B = k(b);
    return (A < B ? -1 : A > B ? 1 : 0) * m;
  });
}

function renderInventoryBody() {
  const body = document.getElementById('inv-body');
  const countEl = document.getElementById('inv-count');
  if (!body) return;
  const all = sortItems(filterItems());
  const pages = Math.max(1, Math.ceil(all.length / APP.pageSize));
  if (invState.page > pages) invState.page = pages;
  const start = (invState.page - 1) * APP.pageSize;
  const slice = all.slice(start, start + APP.pageSize);

  countEl.textContent = `Showing ${all.length} of ${Store.items().length} · ${sumQty(all)} units`;

  body.innerHTML = slice.length ? slice.map((i) => `
    <tr>
      <td class="id-cell">${esc(i.id)}</td>
      <td>${badgeForCategory(i.category)}</td>
      <td><a class="item-link" href="#/item/${esc(i.id)}">${esc(i.name)}</a></td>
      <td>${esc(i.brand || '—')}</td>
      <td>${esc(i.typeSpec || '—')}</td>
      <td class="num"><b>${esc(i.quantity)}</b></td>
      <td>${esc(i.location)}</td>
      <td>${badgeForCondition(i.condition)}</td>
      <td style="white-space:nowrap">${fmtDate(i.dateAdded)}</td>
      <td>
        <div class="actions">
          <a class="btn btn-sm" href="#/item/${esc(i.id)}" title="View details">View</a>
          <a class="btn btn-sm" href="#/add/${esc(i.id)}" title="Edit">Edit</a>
          <button class="btn btn-sm btn-danger" data-del="${esc(i.id)}" title="Delete">Delete</button>
        </div>
      </td>
    </tr>`).join('')
    : `<tr><td colspan="10"><div class="empty"><div class="big">🔍</div>No items match your search or filters.</div></td></tr>`;

  document.querySelectorAll('th[data-sort]').forEach((th) => {
    const active = th.dataset.sort === invState.sort;
    th.textContent = th.dataset.label + (active ? (invState.dir === 'asc' ? ' ▲' : ' ▼') : '');
  });

  const pager = document.getElementById('inv-pager');
  pager.innerHTML = `
    <div class="muted">Page ${invState.page} of ${pages} · ${APP.pageSize} per page</div>
    <div class="pager-btns">
      <button class="btn btn-sm" data-page="prev" ${invState.page <= 1 ? 'disabled' : ''}>‹ Previous</button>
      <button class="btn btn-sm" data-page="next" ${invState.page >= pages ? 'disabled' : ''}>Next ›</button>
    </div>`;
}

function renderInventory(view) {
  const items = Store.items();
  const brands = [...new Set(items.map((i) => i.brand).filter(Boolean))].sort();
  const locs = [...new Set(items.map((i) => i.location).filter(Boolean))].sort();
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(label)}</option>`;

  view.innerHTML = `
    ${pageHead('All Inventory', 'Search, filter, sort and manage every item in the Audio Department.', `
      <button class="btn" id="print-results">🖨️ Print results</button>
      <a class="btn btn-primary" href="#/add">＋ Add New Item</a>`)}
    <div class="card">
      <div class="toolbar">
        <div class="search-box">
          <span class="s-ico">🔍</span>
          <input type="search" id="inv-q" placeholder="Search by name, company, model or Item ID…" value="${esc(invState.q)}" aria-label="Search inventory" />
        </div>
        <select id="f-cat" style="width:auto;min-width:160px" aria-label="Filter by category">
          ${opt('', 'All categories', invState.cat)}
          ${Categories.all().map((c) => opt(c.id, c.name, invState.cat)).join('')}
        </select>
        <select id="f-brand" style="width:auto;min-width:150px" aria-label="Filter by company">
          ${opt('', 'All companies', invState.brand)}
          ${brands.map((b) => opt(b, b, invState.brand)).join('')}
        </select>
        <select id="f-loc" style="width:auto;min-width:150px" aria-label="Filter by location">
          ${opt('', 'All locations', invState.loc)}
          ${locs.map((l) => opt(l, l, invState.loc)).join('')}
        </select>
        <select id="f-cond" style="width:auto;min-width:150px" aria-label="Filter by condition">
          ${opt('', 'All conditions', invState.cond)}
          ${CONDITIONS.map((c) => opt(c, c, invState.cond)).join('')}
        </select>
        <select id="f-sort" style="width:auto;min-width:150px" aria-label="Sort by">
          ${opt('date', 'Sort: Date added', invState.sort)}
          ${opt('name', 'Sort: Item name', invState.sort)}
          ${opt('category', 'Sort: Category', invState.sort)}
          ${opt('quantity', 'Sort: Quantity', invState.sort)}
        </select>
        <button class="btn" id="f-dir" title="Toggle sort direction">${invState.dir === 'asc' ? '↑ Ascending' : '↓ Descending'}</button>
        <button class="btn btn-ghost" id="f-clear">Clear filters</button>
      </div>
      <div class="muted" id="inv-count" style="margin-bottom:10px"></div>
      <div class="table-wrap" id="inv-wrap">
        <table>
          <thead>
            <tr>
              <th>Item ID</th>
              <th>Category</th>
              <th class="sortable" data-sort="name" data-label="Item Name">Item Name</th>
              <th>Company</th>
              <th>Type / Specifications</th>
              <th class="num sortable" data-sort="quantity" data-label="Quantity">Quantity</th>
              <th>Location</th>
              <th>Condition</th>
              <th class="sortable" data-sort="date" data-label="Date Added">Date Added</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="inv-body"></tbody>
        </table>
      </div>
      <div class="pager" id="inv-pager"></div>
    </div>`;

  const sync = () => { invState.page = 1; renderInventoryBody(); };
  document.getElementById('inv-q').addEventListener('input', (e) => { invState.q = e.target.value; sync(); });
  document.getElementById('f-cat').addEventListener('change', (e) => { invState.cat = e.target.value; sync(); });
  document.getElementById('f-brand').addEventListener('change', (e) => { invState.brand = e.target.value; sync(); });
  document.getElementById('f-loc').addEventListener('change', (e) => { invState.loc = e.target.value; sync(); });
  document.getElementById('f-cond').addEventListener('change', (e) => { invState.cond = e.target.value; sync(); });
  document.getElementById('f-sort').addEventListener('change', (e) => { invState.sort = e.target.value; renderInventoryBody(); });
  document.getElementById('f-dir').addEventListener('click', (e) => {
    invState.dir = invState.dir === 'asc' ? 'desc' : 'asc';
    e.currentTarget.textContent = invState.dir === 'asc' ? '↑ Ascending' : '↓ Descending';
    renderInventoryBody();
  });
  document.getElementById('f-clear').addEventListener('click', () => {
    Object.assign(invState, { q: '', cat: '', brand: '', loc: '', cond: '', page: 1 });
    renderInventory(view);
    renderInventoryBody();
  });
  document.getElementById('print-results').addEventListener('click', () => {
    const list = sortItems(filterItems());
    if (!list.length) return Toast.error('There are no items to print with the current filters.');
    Reports.printItems(list, 'Filtered Inventory Results');
  });

  document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    if (invState.sort === th.dataset.sort) invState.dir = invState.dir === 'asc' ? 'desc' : 'asc';
    else { invState.sort = th.dataset.sort; invState.dir = 'asc'; }
    document.getElementById('f-sort').value = ['name', 'quantity', 'date', 'category'].includes(invState.sort) ? invState.sort : 'date';
    renderInventoryBody();
  }));

  document.getElementById('inv-pager').addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (!b) return;
    invState.page += b.dataset.page === 'next' ? 1 : -1;
    renderInventoryBody();
  });

  document.getElementById('inv-wrap').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del]');
    if (!btn) return;
    const item = Store.getItem(btn.dataset.del);
    if (!item) return;
    const ok = await Modal.confirm({
      title: 'Delete this item?',
      message: `<b>${esc(item.name)}</b> (${esc(item.id)}) will be permanently removed from the inventory. This cannot be undone.`,
      confirmText: 'Yes, delete', danger: true,
    });
    if (!ok) return;
    if (Store.deleteItem(item.id)) {
      Toast.success(`${item.id} deleted.`);
      renderInventoryBody();
    }
  });

  renderInventoryBody();
}

/* ---------- Item detail ---------- */
function renderDetail(view, [id]) {
  const item = Store.getItem(id);
  if (!item) {
    view.innerHTML = `<div class="card empty"><div class="big">🔎</div><h2>Item not found</h2><p><a href="#/inventory">Back to All Inventory</a></p></div>`;
    return;
  }
  const base = Categories.baseOf(item.category);
  const specs = FIELDS_BY_BASE[base]
    .filter((f) => !['quantity', 'location', 'condition', 'remarks', 'dateOfEntry', 'name', 'brand', 'model'].includes(f.key))
    .filter((f) => item.data?.[f.key] !== undefined && item.data?.[f.key] !== '')
    .map((f) => ({ label: f.label.replace(' (Optional)', ''), value: item.data[f.key] }));

  const row = (label, value) => `
    <div class="detail-row"><div class="dl">${label}</div><div class="dv">${value || '—'}</div></div>`;

  view.innerHTML = `
    ${pageHead('Item Details', 'Complete record for this equipment entry.', `
      <a class="btn" href="#/inventory">← Back to inventory</a>
      <button class="btn" id="d-print">🖨️ Print</button>
      <a class="btn btn-primary" href="#/add/${esc(item.id)}">✎ Edit</a>
      <button class="btn btn-danger" id="d-del">Delete</button>`)}
    <div class="card">
      <div class="detail-hero">
        <div class="big-ico">${itemIcon(item.category)}</div>
        <div>
          <div class="id-cell" style="font-size:0.9rem">${esc(item.id)}</div>
          <h2 style="margin:2px 0 6px">${esc(item.name)}</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${badgeForCategory(item.category)} ${badgeForCondition(item.condition)}
            <span class="badge">Qty ${esc(item.quantity)}</span>
          </div>
        </div>
      </div>
      <div class="detail-grid">
        ${row('Item ID', esc(item.id))}
        ${row('Category', esc(Categories.name(item.category)))}
        ${row('Item Name / Model', esc(item.name))}
        ${row('Company / Brand', esc(item.brand))}
        ${row('Model', esc(item.model))}
        ${row('Type / Specifications', esc(item.typeSpec))}
        ${row('Quantity', esc(item.quantity))}
        ${row('Location', esc(item.location))}
        ${row('Condition', esc(item.condition))}
        ${row('Date of Entry', fmtDate(item.dateAdded))}
        ${specs.map((s) => row(esc(s.label), esc(s.value))).join('')}
        ${row('Remarks', esc(item.remarks))}
      </div>
    </div>`;

  document.getElementById('d-print').addEventListener('click', () => Reports.printItems([item], 'Item Details'));
  document.getElementById('d-del').addEventListener('click', async () => {
    const ok = await Modal.confirm({
      title: 'Delete this item?',
      message: `<b>${esc(item.name)}</b> (${esc(item.id)}) will be permanently removed. This cannot be undone.`,
      confirmText: 'Yes, delete', danger: true,
    });
    if (!ok) return;
    if (Store.deleteItem(item.id)) {
      Toast.success(`${item.id} deleted.`);
      location.hash = '#/inventory';
    }
  });
}

/* ---------- Shell setup ---------- */
function initShell() {
  const today = new Date();
  document.getElementById('today-chip').textContent =
    `${today.toLocaleDateString('en-IN', { weekday: 'short' })} ${fmtDate(todayISO())}`;

  document.getElementById('menu-btn').addEventListener('click', () => {
    const sb = document.getElementById('sidebar');
    sb.classList.add('open');
    if (!document.querySelector('.overlay-bg')) {
      const ov = document.createElement('div');
      ov.className = 'overlay-bg';
      ov.addEventListener('click', closeSidebar);
      document.body.appendChild(ov);
    }
  });

  window.addEventListener('hashchange', () => Router.go());
}

function registerRoutes() {
  Router.register('dashboard', renderDashboard);
  Router.register('inventory', renderInventory);
  Router.register('item', renderDetail);
  Router.register('add', (v, args) => Forms.render(v, args[0]));
  Router.register('categories', (v) => Admin.renderCategories(v));
  Router.register('locations', (v) => Admin.renderLocations(v));
  Router.register('reports', (v) => Reports.render(v));
  Router.register('backup', (v) => Admin.renderBackup(v));
  Router.register('settings', (v) => Admin.renderSettings(v));
}

document.addEventListener('DOMContentLoaded', () => {
  Store.load();
  initShell();
  registerRoutes();
  if (Store.loadError) {
    Toast.error(Store.loadError);
  }
  if (!location.hash) location.hash = '#/dashboard';
  Router.go();
});
