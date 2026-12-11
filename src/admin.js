/* ==========================================================
   admin.js — Categories, Locations, Backup & Restore, Settings.
   ========================================================== */

const Admin = (() => {

  /* ---------- Categories ---------- */
  function renderCategories(view) {
    const cats = Categories.all();
    view.innerHTML = `
      ${pageHead('Categories', 'Built-in equipment categories and your own custom categories.')}
      <div class="grid grid-2">
        <div class="card">
          <h2>All categories</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Category</th><th>Form type</th><th class="num">Entries</th><th class="num">Units</th><th>Action</th></tr></thead>
              <tbody>
                ${cats.map((c) => {
                  const entries = Store.categoryUsage(c.id);
                  const units = sumQty(Store.items().filter((i) => i.category === c.id));
                  const canDelete = !c.builtIn && entries === 0;
                  return `
                    <tr>
                      <td>${c.icon || '🧰'} <b>${esc(c.name)}</b></td>
                      <td>${c.builtIn ? '<span class="badge">Built-in</span>' : '<span class="badge badge-cat">Custom</span>'}</td>
                      <td class="num">${entries}</td>
                      <td class="num">${units}</td>
                      <td>${c.builtIn
                        ? '<span class="muted">Fixed</span>'
                        : `<button class="btn btn-sm btn-danger" data-cat-del="${esc(c.id)}" ${canDelete ? '' : 'disabled title="Remove or move its entries first"'}>Delete</button>`}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <h2>Add a new category</h2>
          <p class="muted">Use this for equipment that does not fit the existing categories, for example <i>Mixer</i>, <i>Stand</i> or <i>Headphones</i>. Custom categories use the general equipment fields (name, company, model, description, quantity, location, condition, remarks, date).</p>
          <form id="cat-form" class="inline-form" novalidate style="margin-top:14px">
            <div class="field">
              <label for="cat-name">Category name <span class="req">*</span></label>
              <input type="text" id="cat-name" maxlength="40" placeholder="e.g. Mixer" autocomplete="off" />
              <div class="hint">Must be unique.</div>
            </div>
            <button type="submit" class="btn btn-primary">＋ Add Category</button>
          </form>
        </div>
      </div>`;

    view.querySelector('#cat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = view.querySelector('#cat-name');
      const name = input.value.trim();
      if (!name) return Toast.error('Please enter a category name.');
      if (cats.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        return Toast.error(`A category named "${name}" already exists.`);
      }
      if (Store.addCategory(name)) {
        Toast.success(`Category "${name}" added. You can now select it on the Add New Item page.`);
        renderCategories(view);
      }
    });

    view.onclick = async (e) => {
      const btn = e.target.closest('[data-cat-del]');
      if (!btn) return;
      const cat = Categories.get(btn.dataset.catDel);
      const ok = await Modal.confirm({
        title: 'Delete category?',
        message: `The category <b>${esc(cat.name)}</b> will be removed. It has no entries, so no inventory data is affected.`,
        confirmText: 'Delete', danger: true,
      });
      if (ok && Store.deleteCategory(cat.id)) {
        Toast.success(`Category "${cat.name}" deleted.`);
        renderCategories(view);
      }
    };
  }

  /* ---------- Locations ---------- */
  function renderLocations(view) {
    const locs = Store.locations();
    view.innerHTML = `
      ${pageHead('Locations', 'Where each piece of equipment is kept. These names appear in every form and filter.')}
      <div class="grid grid-2">
        <div class="card">
          <h2>Saved locations (${locs.length})</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Location</th><th class="num">Entries</th><th>Action</th></tr></thead>
              <tbody>
                ${locs.map((l) => {
                  const n = Store.locationUsage(l);
                  return `
                    <tr>
                      <td>📍 <b>${esc(l)}</b></td>
                      <td class="num">${n}</td>
                      <td>${n === 0
                        ? `<button class="btn btn-sm btn-danger" data-loc-del="${esc(l)}">Delete</button>`
                        : '<span class="muted">In use</span>'}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          <p class="muted" style="margin-top:10px">A location can be deleted only when no equipment is stored there.</p>
        </div>
        <div class="card">
          <h2>Add a new location</h2>
          <p class="muted">Examples: Audio Room, Sabha Hall, Classroom, Recording Studio, Storage Room, Stage.</p>
          <form id="loc-form" class="inline-form" novalidate style="margin-top:14px">
            <div class="field">
              <label for="loc-name">Location name <span class="req">*</span></label>
              <input type="text" id="loc-name" maxlength="60" placeholder="e.g. Guest House Hall" autocomplete="off" />
            </div>
            <button type="submit" class="btn btn-primary">＋ Add Location</button>
          </form>
        </div>
      </div>`;

    view.querySelector('#loc-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = view.querySelector('#loc-name').value.trim();
      if (!name) return Toast.error('Please enter a location name.');
      if (locs.some((l) => l.toLowerCase() === name.toLowerCase())) {
        return Toast.error(`"${name}" is already in the list.`);
      }
      if (Store.addLocation(name)) {
        Toast.success(`Location "${name}" added.`);
        renderLocations(view);
      }
    });

    view.onclick = async (e) => {
      const btn = e.target.closest('[data-loc-del]');
      if (!btn) return;
      const name = btn.dataset.locDel;
      const ok = await Modal.confirm({
        title: 'Delete location?', message: `Remove <b>${esc(name)}</b> from the location list?`,
        confirmText: 'Delete', danger: true,
      });
      if (ok && Store.deleteLocation(name)) {
        Toast.success(`Location "${name}" removed.`);
        renderLocations(view);
      }
    };
  }

  /* ---------- Backup & Restore ---------- */
  function backupPayload() {
    return {
      application: APP.department,
      institution: APP.institution,
      backupVersion: APP.backupVersion,
      exportedAt: new Date().toISOString(),
      data: Store.data,
    };
  }

  function exportBackup(label = 'Backup') {
    const d = new Date();
    const stamp = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    const blob = new Blob([JSON.stringify(backupPayload(), null, 2)], { type: 'application/json' });
    downloadBlob(`AudioInventory-${label}-${stamp}.json`, blob);
  }

  function validateBackup(obj) {
    if (!obj || typeof obj !== 'object') return 'The file is not a valid backup.';
    const d = obj.data;
    if (!d || !Array.isArray(d.items)) return 'This file does not contain inventory items.';
    const bad = d.items.find((i) => !i || !i.id || !i.category || !i.name);
    if (bad) return 'Some items in this backup are incomplete. Please use a backup exported from this application.';
    return null;
  }

  function renderBackup(view) {
    const n = Store.items().length;
    view.innerHTML = `
      ${pageHead('Backup & Restore', 'Keep a safe copy of your inventory. Restore it on this computer or another one.')}
      <div class="grid grid-2">
        <div class="card">
          <h2>💾 Export backup</h2>
          <p class="muted">Downloads a complete copy of all inventory items, categories and locations as a <b>.json</b> file.</p>
          <p style="margin-top:10px">Currently stored: <b>${n}</b> entries.</p>
          <div class="form-actions" style="border:none;padding-top:8px;margin-top:6px">
            <button class="btn btn-primary" id="bk-export">⬇ Download Backup (JSON)</button>
          </div>
        </div>
        <div class="card">
          <h2>♻️ Restore from backup</h2>
          <div class="notice">Restoring <b>replaces</b> the current inventory with the contents of the backup file. A safety copy of the current data is downloaded first.</div>
          <div class="field">
            <label for="bk-file">Choose a previously exported backup file (.json)</label>
            <input type="file" id="bk-file" accept=".json,application/json" />
          </div>
          <div id="bk-preview" style="margin-top:12px"></div>
        </div>
      </div>
      <div class="card">
        <h3>Tips for safe keeping</h3>
        <ul style="margin:0;padding-left:20px;line-height:1.8">
          <li>Download a backup after every major update, and keep copies on a pen drive or in email.</li>
          <li>Data is stored in this web browser. Clearing browser data or using another browser will not show it.</li>
          <li>Use Settings → Erase all data only when you are sure a backup exists.</li>
        </ul>
      </div>`;

    view.querySelector('#bk-export').addEventListener('click', () => {
      exportBackup('Backup');
      Toast.success('Backup file downloaded.');
    });

    view.querySelector('#bk-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      const preview = view.querySelector('#bk-preview');
      if (!file) return;
      const reader = new FileReader();
      reader.onerror = () => Toast.error('The file could not be read.');
      reader.onload = async () => {
        let parsed;
        try {
          parsed = JSON.parse(reader.result);
        } catch (err) {
          preview.innerHTML = `<div class="notice">⚠️ This file is not valid JSON, so it cannot be restored.</div>`;
          return;
        }
        const problem = validateBackup(parsed);
        if (problem) {
          preview.innerHTML = `<div class="notice">⚠️ ${esc(problem)}</div>`;
          return;
        }
        const incoming = parsed.data.items;
        const when = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('en-IN') : 'unknown date';
        preview.innerHTML = `
          <div class="card" style="box-shadow:none;background:var(--grey-50)">
            <div><b>File:</b> ${esc(file.name)}</div>
            <div><b>Exported:</b> ${esc(when)}</div>
            <div><b>Entries in backup:</b> ${incoming.length} · <b>Currently in app:</b> ${Store.items().length}</div>
            <div class="form-actions" style="margin-top:12px;border:none;padding-top:0">
              <button class="btn" id="bk-cancel">Cancel</button>
              <button class="btn btn-danger" id="bk-go">Restore and replace current data</button>
            </div>
          </div>`;
        preview.querySelector('#bk-cancel').addEventListener('click', () => { preview.innerHTML = ''; view.querySelector('#bk-file').value = ''; });
        preview.querySelector('#bk-go').addEventListener('click', async () => {
          const ok = await Modal.confirm({
            title: 'Replace all current data?',
            message: `The current <b>${Store.items().length}</b> entries will be replaced by <b>${incoming.length}</b> entries from this backup. Continue?`,
            confirmText: 'Yes, restore', danger: true,
          });
          if (!ok) return;
          exportBackup('Before-Restore');
          if (Store.replaceAll(parsed.data)) {
            Toast.success(`Restored ${incoming.length} entries from the backup.`);
            renderBackup(view);
          }
        });
      };
      reader.readAsText(file);
    });
  }

  /* ---------- Settings ---------- */
  function renderSettings(view) {
    const json = JSON.stringify(Store.data);
    const kb = (new Blob([json]).size / 1024).toFixed(1);
    view.innerHTML = `
      ${pageHead('Settings', 'Application information and data management.')}
      <div class="grid grid-2">
        <div class="card">
          <h2>About this application</h2>
          <div class="detail-row"><div class="dl">Institution</div><div class="dv">${esc(APP.institution)}</div></div>
          <div class="detail-row"><div class="dl">Department</div><div class="dv">${esc(APP.department)}</div></div>
          <div class="detail-row"><div class="dl">Location</div><div class="dv">Sarangpur, Gujarat, India</div></div>
          <div class="detail-row"><div class="dl">Date format</div><div class="dv">DD-MM-YYYY</div></div>
          <div class="detail-row"><div class="dl">Storage</div><div class="dv">This browser (localStorage) · ${kb} KB used</div></div>
          <div class="detail-row"><div class="dl">Totals</div><div class="dv">${Store.items().length} entries · ${sumQty(Store.items())} units · ${Store.locations().length} locations · ${Store.data.categories.length} custom categories</div></div>
        </div>
        <div class="card" style="border-color:#f0cbc6">
          <h2 style="color:var(--red)">⚠️ Danger zone</h2>
          <p class="muted">Erase every inventory entry, custom category and custom location stored in this browser. Export a backup first; this cannot be undone.</p>
          <div class="form-actions" style="justify-content:flex-start;border:none;padding-top:8px">
            <button class="btn btn-danger" id="erase-btn">Erase all data</button>
          </div>
        </div>
      </div>`;

    view.querySelector('#erase-btn').addEventListener('click', async () => {
      const ok = await Modal.confirm({
        title: 'Erase all inventory data?',
        message: 'Every entry will be permanently deleted from this browser. To continue, type <b>ERASE</b> below.',
        confirmText: 'Erase everything', danger: true, requireText: 'ERASE',
      });
      if (!ok) return;
      exportBackup('Before-Erase');
      if (Store.eraseAll()) {
        Toast.success('All data has been erased. A safety backup was downloaded.');
        location.hash = '#/dashboard';
      }
    });
  }

  return { renderCategories, renderLocations, renderBackup, renderSettings, exportBackup };
})();
