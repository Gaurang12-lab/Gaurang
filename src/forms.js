/* ==========================================================
   forms.js — Add / Edit inventory entry page.
   Category is chosen first, then the matching fields appear.
   ========================================================== */

const Forms = (() => {
  const OTHER_VALUE = 'Other';
  const NEW_LOCATION = '__new__';
  let lastCategory = '';

  /** Current values of the category's fields, read from the DOM (for re-rendering). */
  function readValues(form, fields) {
    const v = {};
    // Attribute lookup, not form.elements[...]: "length" would clash with the collection's own property
    fields.forEach((f) => {
      [f.key, `${f.key}__other`].forEach((k) => {
        const el = form.querySelector(`[name="${k}"]`);
        if (el) v[k] = el.value;
      });
    });
    return v;
  }

  const isOtherChosen = (f, v) =>
    f.type === 'location' ? v[f.key] === NEW_LOCATION : !!f.allowOther && v[f.key] === OTHER_VALUE;

  /** Final value for a field (custom text when "Other" / "Add new location" is chosen). */
  function resolvedValue(f, v) {
    if (isOtherChosen(f, v)) return String(v[`${f.key}__other`] ?? '').trim();
    return String(v[f.key] ?? '').trim();
  }

  const visibleFields = (fields, v) => fields.filter((f) => !f.show || f.show(v));

  function optionHtml(value, label, current) {
    return `<option value="${esc(value)}" ${String(current) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
  }

  function fieldHtml(f, v) {
    const cur = v[f.key] ?? (f.default === 'today' ? todayISO() : (f.default ?? ''));
    const req = f.required ? '<span class="req">*</span>' : '';
    const wrapClass = `field ${f.full ? 'full' : ''}`;
    const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '';
    let input = '';
    let extra = '';

    if (f.type === 'location') {
      const locs = Store.locations();
      const list = cur && cur !== NEW_LOCATION && !locs.includes(cur) ? [...locs, cur] : locs;
      input = `<select name="${f.key}" id="f_${f.key}">
        <option value="">— Select location —</option>
        ${list.map((l) => optionHtml(l, l, cur)).join('')}
        ${optionHtml(NEW_LOCATION, '➕ Add a new location…', cur)}
      </select>`;
      extra = `<input type="text" name="${f.key}__other" maxlength="60" placeholder="Type the new location name"
        class="${cur === NEW_LOCATION ? '' : 'hidden'}" style="margin-top:8px" value="${esc(v[`${f.key}__other`] ?? '')}" />`;
    } else if (f.type === 'select') {
      const opts = f.allowOther && f.options.includes(OTHER_VALUE) ? f.options : f.options;
      const label = (o) => (f.allowOther && o === OTHER_VALUE ? 'Other (type below)' : o);
      const hasPlaceholder = !f.options.includes(cur) && cur === '';
      input = `<select name="${f.key}" id="f_${f.key}">
        ${f.required || hasPlaceholder ? `<option value="">— Select —</option>` : ''}
        ${opts.map((o) => optionHtml(o, label(o), cur)).join('')}
      </select>`;
      if (f.allowOther) {
        extra = `<input type="text" name="${f.key}__other" maxlength="80" placeholder="Please specify"
          class="${cur === OTHER_VALUE ? '' : 'hidden'}" style="margin-top:8px" value="${esc(v[`${f.key}__other`] ?? '')}" />`;
      }
    } else if (f.type === 'textarea') {
      input = `<textarea name="${f.key}" id="f_${f.key}" maxlength="600" placeholder="${esc(f.placeholder || '')}">${esc(cur)}</textarea>`;
    } else {
      const attrs = [
        f.type === 'number' ? `min="${f.min ?? 0}" step="1" max="99999"` : '',
        f.type === 'text' ? 'maxlength="120"' : '',
        f.type === 'date' ? 'max="' + todayISO() + '"' : '',
      ].join(' ');
      input = `<input type="${f.type}" name="${f.key}" id="f_${f.key}" value="${esc(cur)}" ${attrs} inputmode="${f.type === 'number' ? 'numeric' : 'text'}" />`;
    }

    return `
      ${f.section ? `<div class="section-title">${esc(f.section)}</div>` : ''}
      <div class="${wrapClass}" data-field="${f.key}">
        <label for="f_${f.key}">${esc(f.label)} ${req}</label>
        ${input}
        ${extra}
        ${hint}
      </div>`;
  }

  function fieldsHtml(fields, v) {
    return visibleFields(fields, v).map((f) => fieldHtml(f, v)).join('');
  }

  /** Validation: returns { key: message } */
  function validate(fields, v) {
    const errors = {};
    visibleFields(fields, v).forEach((f) => {
      const val = resolvedValue(f, v);
      if (f.required && val === '') {
        errors[f.key] = isOtherChosen(f, v)
          ? (f.type === 'location' ? 'Please type the new location name.' : 'Please specify the custom value.')
          : 'This field is required.';
        return;
      }
      if (val === '') return;
      if (f.type === 'number') {
        const n = Number(val);
        const min = f.min ?? 0;
        if (!Number.isInteger(n) || n < min || n > 99999) {
          errors[f.key] = `Please enter a whole number of ${min} or more.`;
        }
      }
      if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        errors[f.key] = 'Please choose a valid date.';
      }
      if (f.type === 'text' && val.length > 120) errors[f.key] = 'Please keep this under 120 characters.';
      if (f.type === 'textarea' && val.length > 600) errors[f.key] = 'Please keep this under 600 characters.';
      if (isOtherChosen(f, v) && val.length > 80) errors[f.key] = 'Please keep this under 80 characters.';
    });
    return errors;
  }

  function showErrors(form, errors) {
    form.querySelectorAll('.field').forEach((w) => {
      w.classList.remove('invalid');
      w.querySelector('.err')?.remove();
    });
    const keys = Object.keys(errors);
    keys.forEach((k) => {
      const wrap = form.querySelector(`.field[data-field="${k}"]`);
      if (!wrap) return;
      wrap.classList.add('invalid');
      const msg = document.createElement('div');
      msg.className = 'err';
      msg.textContent = errors[k];
      wrap.appendChild(msg);
    });
    if (keys.length) {
      const first = form.querySelector('.field.invalid input, .field.invalid select, .field.invalid textarea');
      first?.focus();
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  /** Prefill values for editing (normalise custom "Other" text back into the form) */
  function prefillFor(item, fields) {
    const v = {
      ...(item.data || {}),
      name: item.data?.name ?? item.name,
      brand: item.data?.brand ?? item.brand,
      model: item.model,
      quantity: item.quantity,
      location: item.location,
      condition: item.condition,
      remarks: item.remarks,
      dateOfEntry: item.dateAdded,
    };
    fields.forEach((f) => {
      if (f.allowOther && v[f.key] && !f.options.includes(v[f.key])) {
        v[`${f.key}__other`] = v[f.key];
        v[f.key] = OTHER_VALUE;
      }
    });
    return v;
  }

  function render(view, editId) {
    const editing = editId ? Store.getItem(editId) : null;
    if (editId && !editing) {
      Toast.error(`Item ${editId} was not found.`);
      location.hash = '#/inventory';
      return;
    }

    let catId = editing ? editing.category : lastCategory;
    if (!Categories.get(catId)) catId = '';
    let prefill = null;

    view.innerHTML = `
      ${pageHead(editing ? `Edit ${esc(editing.id)}` : 'Add New Item',
        editing ? 'Update the details of this entry. Existing values are kept unless you change them.'
          : 'Choose the category first, then fill in the details. Each entry gets a unique Item ID automatically.',
        `<a class="btn" href="${editing ? `#/item/${esc(editing.id)}` : '#/inventory'}">← ${editing ? 'Back to details' : 'Back to inventory'}</a>`)}
      <div id="form-notice"></div>
      <div class="card">
        <h3 style="margin-bottom:10px">1. Select item category</h3>
        <div class="cat-picker" id="cat-picker">
          ${Categories.all().map((c) => `
            <button type="button" class="cat-option ${c.id === catId ? 'selected' : ''}" data-cat="${esc(c.id)}"
              ${editing ? 'disabled style="cursor:not-allowed;opacity:' + (c.id === catId ? '1' : '0.45') + '"' : ''}>
              <div class="ci">${c.icon || '🧰'}</div>
              <div class="cn">${esc(c.name)}</div>
            </button>`).join('')}
        </div>
        ${editing ? '<p class="muted">The category of an existing entry cannot be changed. Create a new entry if needed.</p>' : ''}
        <div id="form-area"></div>
      </div>`;

    const area = view.querySelector('#form-area');
    const picker = view.querySelector('#cat-picker');

    function renderForm() {
      if (!catId) {
        area.innerHTML = `<div class="empty"><div class="big">👆</div>Select a category above to show its fields.</div>`;
        return;
      }
      const cat = Categories.get(catId);
      const fields = Categories.fieldsFor(catId);
      if (!prefill) {
        prefill = editing
          ? prefillFor(editing, fields)
          : { location: Store.locations()[0] || '', condition: 'Working', dateOfEntry: todayISO(), quantity: 1 };
      }
      area.innerHTML = `
        <h3 style="margin:22px 0 10px">2. Enter ${esc(cat.name)} details</h3>
        <form id="entry-form" novalidate>
          <div class="form-grid" id="fields">${fieldsHtml(fields, prefill)}</div>
          <div class="form-actions">
            <button type="button" class="btn" id="reset-btn">↺ Reset Form</button>
            <button type="submit" class="btn btn-primary">💾 ${editing ? 'Save Changes' : 'Save Entry'}</button>
          </div>
        </form>`;
      bindForm(area.querySelector('#entry-form'), fields);
    }

    function bindForm(form, fields) {
      // Re-render dependent fields when a dropdown changes (keeps typed values)
      form.addEventListener('change', (e) => {
        if (e.target.tagName !== 'SELECT') return;
        const v = readValues(form, fields);
        form.querySelector('#fields').innerHTML = fieldsHtml(fields, v);
      });
      form.addEventListener('input', (e) => {
        const wrap = e.target.closest('.field');
        if (wrap) {
          wrap.classList.remove('invalid');
          wrap.querySelector('.err')?.remove();
        }
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit(form, fields);
      });
      form.querySelector('#reset-btn').addEventListener('click', () => {
        if (editing) {
          prefill = prefillFor(editing, fields);
        } else {
          // Keep the category, location and date for faster bulk entry; clear the rest
          const keep = { location: prefill.location, dateOfEntry: prefill.dateOfEntry, condition: 'Working', quantity: 1 };
          prefill = keep;
        }
        form.querySelector('#fields').innerHTML = fieldsHtml(fields, prefill);
        Toast.show('Form has been reset.');
      });
    }

    function submit(form, fields) {
      const v = readValues(form, fields);
      const errors = validate(fields, v);
      if (Object.keys(errors).length) {
        showErrors(form, errors);
        Toast.error('Please correct the highlighted fields.');
        return;
      }
      const visible = visibleFields(fields, v);
      const d = {};
      visible.forEach((f) => {
        const val = resolvedValue(f, v);
        d[f.key] = f.type === 'number' ? parseInt(val, 10) : val;
      });

      // Save a new location name the first time it is used
      if (d.location && !Store.locations().includes(d.location)) {
        Store.addLocation(d.location);
      }

      const built = BUILDERS[Categories.baseOf(catId)](d);
      const item = {
        id: editing ? editing.id : Store.nextId(),
        category: catId,
        name: built.name,
        brand: built.brand,
        model: built.model,
        typeSpec: built.typeSpec,
        quantity: d.quantity,
        location: d.location,
        condition: d.condition,
        remarks: d.remarks || '',
        dateAdded: d.dateOfEntry,
        data: editing ? { ...editing.data, ...d } : d,
      };

      if (!Store.saveItem(item)) return;

      if (editing) {
        Toast.success(`Changes saved for ${item.id}.`);
        location.hash = `#/item/${item.id}`;
        return;
      }

      lastCategory = catId;
      Toast.success(`Entry saved with Item ID ${item.id}.`);
      view.querySelector('#form-notice').innerHTML = `
        <div class="notice info" role="status">
          ✅ <b>${esc(item.name)}</b> was saved as <b>${esc(item.id)}</b>.
          <a href="#/item/${esc(item.id)}">View item</a> · Add the next item below.
        </div>`;
      // Reset for the next entry in bulk, keeping location and date
      prefill = { location: d.location, dateOfEntry: d.dateOfEntry, condition: 'Working', quantity: 1 };
      form.querySelector('#fields').innerHTML = fieldsHtml(fields, prefill);
      view.querySelector('#form-notice').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    picker.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn || editing) return;
      const id = btn.dataset.cat;
      if (id === catId) return;
      catId = id;
      lastCategory = id;
      prefill = null;
      picker.querySelectorAll('.cat-option').forEach((b) => b.classList.toggle('selected', b.dataset.cat === id));
      renderForm();
    });

    renderForm();
  }

  return { render };
})();
