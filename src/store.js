/* ==========================================================
   store.js — permanent storage (browser localStorage), schema,
   ID generation, validation helpers. No external dependencies.
   ========================================================== */

const APP = {
  institution: 'BAPS SWAMINARAYAN SANSKRIT MAHAVIDYALAY',
  department: 'AUDIO DEPARTMENT INVENTORY MANAGEMENT',
  storageKey: 'audioDeptInventory.v1',
  backupVersion: 1,
  pageSize: 15,
};

const CONDITIONS = ['Working', 'Needs Repair', 'Damaged'];
const MIC_BRANDS = ['Shure', 'Sennheiser', 'JBL', 'AKG', 'Audio-Technica', 'Other'];
const CABLE_TYPES = ['XLR to XLR', 'Jack to Jack', 'Female XLR to Jack', 'Male XLR to Jack',
  'Aux to Jack', 'Female XLR to Aux', 'Male XLR to Aux', 'Other'];
const CABLE_COLORS = ['Black', 'Red', 'Blue', 'Green', 'Yellow', 'White', 'Orange', 'Grey', 'Other'];
const CABLE_LENGTHS = ['1 Meter', '2 Meter', '3 Meter', '5 Meter', '10 Meter', '15 Meter', '20 Meter', 'Other'];
const SPEAKER_TYPES = ['Active / Powered', 'Passive', 'Monitor Speaker', 'Other'];
const DEFAULT_LOCATIONS = ['Audio Room', 'Sabha Hall', 'Classroom', 'Recording Studio', 'Storage Room', 'Stage'];

const BUILT_IN_CATEGORIES = [
  { id: 'mic', name: 'Microphone', icon: '🎤', base: 'mic', builtIn: true },
  { id: 'wire', name: 'Wire & Cable', icon: '🔌', base: 'wire', builtIn: true },
  { id: 'speaker', name: 'Speaker', icon: '🔊', base: 'speaker', builtIn: true },
  { id: 'amplifier', name: 'Amplifier', icon: '📻', base: 'amplifier', builtIn: true },
  { id: 'other', name: 'Other Equipment', icon: '🧰', base: 'other', builtIn: true },
];

/* ---------- Helpers ---------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** ISO (YYYY-MM-DD) -> Indian format DD-MM-YYYY */
const fmtDate = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
};

const fmtNow = () => {
  const d = new Date();
  return `${fmtDate(todayISO())} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cat';

const conditionClass = (c) => ({
  'Working': 'badge-working', 'Needs Repair': 'badge-repair', 'Damaged': 'badge-damaged',
}[c] || '');

/* ---------- Schema: fields for each category base ---------- */
const COMMON_TAIL = [
  { key: 'quantity', label: 'Quantity', type: 'number', required: true, min: 1, default: 1 },
  { key: 'location', label: 'Location / Where is it kept?', type: 'location', required: true },
  { key: 'condition', label: 'Condition', type: 'select', options: CONDITIONS, required: true, default: 'Working' },
  { key: 'remarks', label: 'Remarks', type: 'textarea', full: true },
  { key: 'dateOfEntry', label: 'Date of Entry', type: 'date', required: true, default: 'today' },
];

const isWireless = (v) => v.micType === 'Wireless';
const hasReceiver = (v) => v.micType === 'Wireless' && v.receiverAvailable === 'Yes';

const FIELDS_BY_BASE = {
  mic: [
    { key: 'name', label: 'Microphone Name / Model', type: 'text', required: true, full: true, section: 'Microphone Details' },
    { key: 'brand', label: 'Company / Brand', type: 'select', options: MIC_BRANDS, required: true },
    { key: 'micType', label: 'Microphone Type', type: 'select', options: ['Wired', 'Wireless'], required: true },
    { key: 'connection', label: 'Cable / Connection Type', type: 'text', required: true, show: (v) => v.micType === 'Wired' },
    { key: 'receiverAvailable', label: 'Receiver Available?', type: 'select', options: ['Yes', 'No'], required: true, show: isWireless, default: 'Yes' },
    { key: 'receiverBrand', label: 'Receiver Company', type: 'text', required: true, show: hasReceiver },
    { key: 'receiverModel', label: 'Receiver Model', type: 'text', required: true, show: hasReceiver },
    { key: 'receiverCount', label: 'Number of Receivers', type: 'number', required: true, min: 1, default: 1, show: hasReceiver },
    ...COMMON_TAIL,
  ],
  wire: [
    { key: 'cableType', label: 'Cable Type', type: 'select', options: CABLE_TYPES, required: true, allowOther: true, full: true, section: 'Cable Specification' },
    { key: 'color', label: 'Wire Color', type: 'select', options: CABLE_COLORS, required: true, allowOther: true },
    { key: 'length', label: 'Wire Length / Size', type: 'select', options: CABLE_LENGTHS, required: true, allowOther: true },
    { key: 'brand', label: 'Company / Brand', type: 'text' },
    ...COMMON_TAIL,
  ],
  speaker: [
    { key: 'name', label: 'Speaker Name / Model', type: 'text', required: true, full: true, section: 'Speaker Details' },
    { key: 'brand', label: 'Company / Brand', type: 'text', required: true },
    { key: 'speakerType', label: 'Speaker Type', type: 'select', options: SPEAKER_TYPES, required: true, allowOther: true },
    { key: 'wattage', label: 'Wattage (Optional)', type: 'text', hint: 'e.g. 300W' },
    ...COMMON_TAIL,
  ],
  amplifier: [
    { key: 'name', label: 'Amplifier Name / Model', type: 'text', required: true, full: true, section: 'Amplifier Details' },
    { key: 'brand', label: 'Company / Brand', type: 'text', required: true },
    { key: 'wattage', label: 'Wattage (Optional)', type: 'text', hint: 'e.g. 500W' },
    ...COMMON_TAIL,
  ],
  other: [
    { key: 'name', label: 'Item Name', type: 'text', required: true, full: true, section: 'Equipment Details' },
    { key: 'brand', label: 'Company / Brand', type: 'text' },
    { key: 'model', label: 'Model', type: 'text' },
    { key: 'description', label: 'Description', type: 'textarea', full: true },
    ...COMMON_TAIL,
  ],
};

/* Maps a validated form-data object to the flat item record fields */
const BUILDERS = {
  mic: (d) => ({
    name: d.name,
    brand: d.brand,
    model: '',
    typeSpec: d.micType === 'Wired'
      ? `Wired · ${d.connection}`
      : `Wireless${d.receiverAvailable === 'Yes' ? ` · ${d.receiverCount} receiver(s)` : ' · No receiver'}`,
  }),
  wire: (d) => ({
    name: d.cableType,
    brand: d.brand || '',
    model: '',
    typeSpec: `${d.length} · ${d.color}`,
  }),
  speaker: (d) => ({
    name: d.name,
    brand: d.brand,
    model: '',
    typeSpec: `${d.speakerType}${d.wattage ? ` · ${d.wattage}` : ''}`,
  }),
  amplifier: (d) => ({
    name: d.name,
    brand: d.brand,
    model: '',
    typeSpec: d.wattage || '—',
  }),
  other: (d) => ({
    name: d.name,
    brand: d.brand || '',
    model: d.model || '',
    typeSpec: d.description || '—',
  }),
};

/* ---------- Category helpers ---------- */
const Categories = {
  all() {
    const custom = (Store.data.categories || []).map((c) => ({ ...c, base: 'other', builtIn: false, icon: c.icon || '🗂️' }));
    return [...BUILT_IN_CATEGORIES, ...custom];
  },
  get(id) {
    return this.all().find((c) => c.id === id);
  },
  name(id) {
    return this.get(id)?.name || id;
  },
  fieldsFor(id) {
    const cat = this.get(id);
    return FIELDS_BY_BASE[cat?.base || 'other'];
  },
  baseOf(id) {
    return this.get(id)?.base || 'other';
  },
};

/* ---------- Storage ---------- */
function seedData() {
  return {
    version: 1,
    counter: 0,
    items: [],
    locations: [...DEFAULT_LOCATIONS],
    categories: [],
  };
}

function normalizeData(d) {
  const base = seedData();
  const out = { ...base, ...d };
  out.items = Array.isArray(d.items) ? d.items : [];
  out.locations = Array.isArray(d.locations) && d.locations.length ? d.locations : [...DEFAULT_LOCATIONS];
  out.categories = Array.isArray(d.categories) ? d.categories : [];
  const maxNum = out.items.reduce((m, it) => Math.max(m, parseInt(String(it.id).replace(/\D/g, ''), 10) || 0), 0);
  out.counter = Math.max(parseInt(out.counter, 10) || 0, maxNum);
  return out;
}

const Store = {
  data: null,
  loadError: null,

  load() {
    const raw = localStorage.getItem(APP.storageKey);
    if (!raw) {
      this.data = seedData();
      return;
    }
    try {
      this.data = normalizeData(JSON.parse(raw));
    } catch (err) {
      // Never overwrite unreadable data: keep a copy and start fresh.
      console.error('Stored data could not be read', err);
      localStorage.setItem(`${APP.storageKey}.unreadable-${Date.now()}`, raw);
      this.loadError = 'Saved data could not be read. A copy was kept safely in this browser.';
      this.data = seedData();
    }
  },

  persist() {
    try {
      localStorage.setItem(APP.storageKey, JSON.stringify(this.data));
      return true;
    } catch (err) {
      console.error(err);
      Toast.error('Could not save. The browser storage may be full. Please take a backup and free space.');
      return false;
    }
  },

  nextId() {
    this.data.counter += 1;
    return `AUD-${String(this.data.counter).padStart(4, '0')}`;
  },

  items() { return this.data.items; },
  getItem(id) { return this.data.items.find((i) => i.id === id); },

  /** Insert or update one item. Keeps existing fields the form did not touch. */
  saveItem(item) {
    const idx = this.data.items.findIndex((i) => i.id === item.id);
    if (idx >= 0) {
      this.data.items[idx] = { ...this.data.items[idx], ...item, data: { ...this.data.items[idx].data, ...item.data } };
    } else {
      this.data.items.push(item);
    }
    return this.persist();
  },

  deleteItem(id) {
    this.data.items = this.data.items.filter((i) => i.id !== id);
    return this.persist();
  },

  locations() { return this.data.locations; },

  addLocation(name) {
    const clean = name.trim();
    if (!clean) return false;
    const exists = this.data.locations.some((l) => l.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      this.data.locations.push(clean);
      this.data.locations.sort((a, b) => a.localeCompare(b));
      return this.persist();
    }
    return true;
  },

  locationUsage(name) {
    return this.data.items.filter((i) => i.location === name).length;
  },

  deleteLocation(name) {
    if (this.locationUsage(name) > 0) return false;
    this.data.locations = this.data.locations.filter((l) => l !== name);
    return this.persist();
  },

  addCategory(name) {
    const clean = name.trim();
    const id = `c-${slug(clean)}-${Date.now().toString(36).slice(-4)}`;
    this.data.categories.push({ id, name: clean });
    return this.persist() ? id : null;
  },

  categoryUsage(id) {
    return this.data.items.filter((i) => i.category === id).length;
  },

  deleteCategory(id) {
    if (this.categoryUsage(id) > 0) return false;
    this.data.categories = this.data.categories.filter((c) => c.id !== id);
    return this.persist();
  },

  replaceAll(newData) {
    this.data = normalizeData(newData);
    return this.persist();
  },

  eraseAll() {
    this.data = seedData();
    return this.persist();
  },
};
