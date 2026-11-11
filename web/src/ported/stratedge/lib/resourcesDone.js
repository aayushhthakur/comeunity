// "Already Done" silo for resources. Standalone localStorage key.
// Static resources keyed static_<id>; Groq-suggested keyed groq_<urlhash>.

import { resourceHash } from './contentHash';

const KEY = 'se_resources_done';

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.items) return s;
  } catch {}
  return { version: 1, migrated: false, items: {} };
}

function save(store) {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {}
}

export function staticKey(id) { return `static_${id}`; }
export function groqKeyFor(url) { return resourceHash(url); } // → 'groq_<hash>'

function keyFor(resource) {
  return resource.source === 'groq' ? groqKeyFor(resource.url) : staticKey(resource.id);
}

export function isResourceDone(resource) {
  return !!load().items[keyFor(resource)];
}

export function isStaticDone(id) {
  return !!load().items[staticKey(id)];
}

export function markResourceDone(resource) {
  const store = load();
  const key = keyFor(resource);
  if (store.items[key]) return;
  store.items[key] = {
    key,
    ref: resource.source === 'groq' ? key : resource.id,
    source: resource.source || 'static',
    title: resource.title || '',
    url: resource.url || '',
    category: resource.category || '',
    description: resource.description || resource.why || '',
    doneAt: Date.now(),
  };
  save(store);
}

export function unmarkResourceDone(key) {
  const store = load();
  if (store.items[key]) { delete store.items[key]; save(store); }
}

export function getDoneResources() {
  return Object.values(load().items).sort((a, b) => b.doneAt - a.doneAt);
}

export function getDoneCount() {
  return Object.keys(load().items).length;
}

// Exclude already-done items from a list of Groq-suggested resources (have .url)
export function excludeDoneGroq(list) {
  const items = load().items;
  return (list || []).filter(r => !items[groqKeyFor(r.url)]);
}

// One-time migration of existing AppContext completedResources into the silo.
export function migrateCompleted(completedIds, allResources) {
  const store = load();
  if (store.migrated) return;
  (completedIds || []).forEach(id => {
    const r = (allResources || []).find(x => x.id === id);
    const key = staticKey(id);
    if (!store.items[key]) {
      store.items[key] = {
        key, ref: id, source: 'static',
        title: r?.title || `Resource ${id}`,
        url: r?.url || '',
        category: r?.category || '',
        description: r?.description || '',
        doneAt: Date.now(),
      };
    }
  });
  store.migrated = true;
  save(store);
}
