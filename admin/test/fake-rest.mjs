/**
 * A stand-in for the Supabase REST client. `tables[name]` gives rows (an array, or a function of the
 * query params); `tables["name:count"]` gives counts; `tables["name:update"]` answers updates.
 */
export function fakeRest(tables = {}) {
  const calls = [];
  const resolve = (value, ...args) => typeof value === "function" ? value(...args) : value;
  return {
    calls,
    async select(table, params, options = {}) {
      calls.push({ op: "select", table, params });
      const rows = resolve(tables[table], params) ?? [];
      return { rows, total: options.count ? rows.length : null };
    },
    async count(table, params) {
      calls.push({ op: "count", table, params });
      return resolve(tables[`${table}:count`], params) ?? 0;
    },
    async update(table, params, body) {
      calls.push({ op: "update", table, params, body });
      return { rows: resolve(tables[`${table}:update`], params, body) ?? [], total: null };
    },
  };
}

/** The value of the first `name` filter in a params list. */
export const param = (params, name) => params.find(([key]) => key === name)?.[1];
