/** Snapshot-based undo/redo. Tournaments are small, so full clones are fine. */

const clone = (value) => JSON.parse(JSON.stringify(value));

export function createHistory(limit = 40) {
  return { past: [], future: [], limit, lastLabel: null, lastAt: 0 };
}

export function pushHistory(history, model, label, { coalesceMs = 0 } = {}) {
  const now = Date.now();
  if (coalesceMs && history.lastLabel === label && now - history.lastAt < coalesceMs) {
    history.lastAt = now;
    return;
  }
  history.past.push({ model: clone(model), label });
  if (history.past.length > history.limit) history.past.shift();
  history.future = [];
  history.lastLabel = label;
  history.lastAt = now;
}

export function undoHistory(history, currentModel) {
  const entry = history.past.pop();
  if (!entry) return null;
  history.future.push({ model: clone(currentModel), label: entry.label });
  history.lastLabel = null;
  return entry;
}

export function redoHistory(history, currentModel) {
  const entry = history.future.pop();
  if (!entry) return null;
  history.past.push({ model: clone(currentModel), label: entry.label });
  history.lastLabel = null;
  return entry;
}

export function resetHistory(history) {
  history.past = [];
  history.future = [];
  history.lastLabel = null;
  history.lastAt = 0;
}
