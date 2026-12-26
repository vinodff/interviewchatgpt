"use strict";

// Keep the window identity in the main process. A renderer only receives opaque
// choices for this picker. A refresh invalidates any captures still in flight.
function pageWindows(list, encode) {
  let generation = 0;
  let choices = new Map();
  let selected = null;
  function reset() {
    generation++;
    choices.clear();
    selected = null;
  }
  async function windows(exclude) {
    reset();
    const current = generation;
    const sources = await list({ width: 0, height: 0 });
    if (generation !== current) return [];
    const result = [];
    for (const source of sources) {
      if (!source.name || !source.id.startsWith("window:") || source.id === exclude) continue;
      const key = current + "-" + result.length;
      choices.set(key, { id: source.id, name: source.name });
      result.push({ key, name: source.name.slice(0, 200) });
    }
    return result;
  }
  async function capture(key) {
    const target = choices.get(key);
    if (!target || (selected && selected !== target)) return null;
    selected = target;
    const sources = await list({ width: 1600, height: 1600 });
    if (selected !== target) return null;
    const source = sources.find(s => s.id === target.id && s.name === target.name);
    if (!source || source.thumbnail.isEmpty()) return null;
    return encode(source.thumbnail);
  }
  return { windows, capture, reset, selectedId: () => selected?.id };
}

module.exports = { pageWindows };
