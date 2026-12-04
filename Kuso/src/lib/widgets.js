// Home page widget layout: which widgets are shown, in what order, and how they are arranged. Pure model, saved in the store.
export const WIDGETS = [
  { id: 'hero', label: 'Welcome and clock', wide: true },
  { id: 'search', label: 'Search bar', wide: true },
  { id: 'features', label: 'Section shortcuts', wide: true },
  { id: 'apps', label: 'Quick-launch apps', wide: true },
  { id: 'links', label: 'My shortcuts', wide: false },
  { id: 'player', label: 'Music', wide: false },
  { id: 'recentGames', label: 'Continue playing', wide: false },
  { id: 'recentSites', label: 'Recently visited sites', wide: false },
  { id: 'picks', label: 'Game picks for you', wide: false },
];
export const LAYOUTS = [
  { id: 'balanced', label: 'Balanced', note: 'Large widgets full width, small ones in two columns' },
  { id: 'single', label: 'Single column', note: 'Everything stacked, best for narrow screens' },
  { id: 'grid', label: 'Grid', note: 'Every widget as a tile, three across on wide screens' },
];
const IDS = WIDGETS.map((w) => w.id);
const DEFAULT = { order: IDS.slice(), hidden: ['search', 'picks', 'features'], layout: 'balanced' };
// New installs start with a quiet page: no second search box, no game picks and no section shortcuts (the top bar already links every section). Customize turns them on.

export function normalizeWidgets(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();
  const order = [];
  for (const id of Array.isArray(r.order) ? r.order : []) if (IDS.includes(id) && !seen.has(id)) { seen.add(id); order.push(id); }
  for (const id of IDS) if (!seen.has(id)) order.push(id); // widgets added in later versions appear at the end
  const hidden = (Array.isArray(r.hidden) ? r.hidden : DEFAULT.hidden).filter((id, i, a) => IDS.includes(id) && a.indexOf(id) === i);
  const layout = LAYOUTS.some((l) => l.id === r.layout) ? r.layout : DEFAULT.layout;
  return { order, hidden, layout };
}

export function createWidgets(store) {
  const KEY = 'home.widgets';
  let state = normalizeWidgets(store.get(KEY, null));
  const save = () => { store.set(KEY, state); };
  const api = {
    get state() { return { order: [...state.order], hidden: [...state.hidden], layout: state.layout }; },
    all() { return WIDGETS.map((w) => ({ ...w, visible: !state.hidden.includes(w.id) })); },
    ordered() { return state.order.map((id) => WIDGETS.find((w) => w.id === id)); },
    visible() { return api.ordered().filter((w) => !state.hidden.includes(w.id)); },
    isVisible(id) { return IDS.includes(id) && !state.hidden.includes(id); },
    setVisible(id, on) { if (!IDS.includes(id)) return false; state.hidden = on ? state.hidden.filter((x) => x !== id) : [...new Set([...state.hidden, id])]; save(); return true; },
    /** Move one position up (-1) or down (+1) among the visible widgets. */
    move(id, delta) {
      const vis = state.order.filter((x) => !state.hidden.includes(x)); const i = vis.indexOf(id); const j = i + delta;
      if (i < 0 || j < 0 || j >= vis.length) return false;
      const a = state.order.indexOf(id); const b = state.order.indexOf(vis[j]);
      state.order.splice(a, 1); state.order.splice(b, 0, id); save(); return true;
    },
    /** Drag and drop: put `id` before (or after) `targetId`. */
    moveTo(id, targetId, after = false) {
      if (id === targetId || !IDS.includes(id) || !IDS.includes(targetId)) return false;
      state.order = state.order.filter((x) => x !== id);
      const t = state.order.indexOf(targetId); state.order.splice(after ? t + 1 : t, 0, id); save(); return true;
    },
    setLayout(id) { if (!LAYOUTS.some((l) => l.id === id)) return false; state.layout = id; save(); return true; },
    get layout() { return state.layout; },
    reset() { state = normalizeWidgets(null); store.remove(KEY); return true; },
    reload() { state = normalizeWidgets(store.get(KEY, null)); },
  };
  return api;
}
