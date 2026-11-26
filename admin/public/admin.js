import { clear, h } from "./dom.js";
import { signupChart } from "./chart.js";

/** The admin panel's page: four views over /api, plus a user drawer. Data is only ever inserted as text. */
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const count = new Intl.NumberFormat("en-IN");
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const thisYear = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const TABS = ["overview", "users", "sessions", "payments"];
const PAYMENT_STATUSES = ["", "PAID", "ACTIVE", "PENDING", "FAILED", "EXPIRED", "USER_DROPPED"];
const OVERVIEW_REFRESH_MS = 60_000;

const view = document.getElementById("view");
const toolbar = document.getElementById("toolbar");
const drawer = document.getElementById("drawer");
const toast = document.getElementById("toast");
const updated = document.getElementById("updated");
const state = { users: { q: "", page: 0 }, sessions: { page: 0 }, payments: { page: 0, status: "" }, openUser: null };

/** "Nov 26, 3:01 PM" this year, with the year for older dates; "—" when there is none. */
function when(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  return date.getFullYear() === new Date().getFullYear() ? thisYear.format(date) : dateTime.format(date);
}
const mins = value => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} min`;
const pill = (text, tone = "") => h("span", { class: `pill ${tone}` }, text);
const statusTone = status => ({ PAID: "good", ACTIVE: "warn", PENDING: "warn", live: "good" })[status] || "";

class SignedOut extends Error {}

async function api(path, options = {}) {
  const init = { credentials: "same-origin", ...options };
  if (options.body !== undefined) init.headers = { "Content-Type": "application/json", "X-IW-Admin": "1" };
  const response = await fetch(path, init);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw new SignedOut(data.error || "Signed out.");
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function showToast(message, tone = "") {
  toast.className = `toast ${tone}`;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toast.hidden = true; }, 4000);
}

function failure(error) {
  if (error instanceof SignedOut) return h("div", { class: "notice error" }, "You're signed out. Close the admin panel's window and start it again: it opens a fresh sign-in link.");
  return h("div", { class: "notice error" }, error.message, " ", h("button", { type: "button", class: "link-button", onclick: () => load() }, "Try again"));
}

function table(columns, rows, { onRow, empty = "Nothing here yet." } = {}) {
  if (!rows.length) return h("p", { class: "muted empty" }, empty);
  return h("div", { class: "table-wrap" }, h("table", { class: "data-table" },
    h("thead", {}, h("tr", {}, columns.map(column => h("th", { class: column.num ? "num" : "" }, column.label)))),
    h("tbody", {}, rows.map(row => h("tr", onRow ? { class: "clickable", tabindex: "0", onclick: () => onRow(row), onkeydown: event => { if (event.key === "Enter") onRow(row); } } : {},
      columns.map(column => h("td", { class: column.num ? "num" : "" }, column.value(row))))))));
}

function pager({ page, pageSize, total }, onPage) {
  const first = total ? page * pageSize + 1 : 0;
  const last = Math.min(total, (page + 1) * pageSize);
  return h("div", { class: "pager" },
    h("span", { class: "muted" }, `${count.format(first)}–${count.format(last)} of ${count.format(total)}`),
    h("button", { type: "button", class: "button ghost", disabled: page === 0, onclick: () => onPage(page - 1) }, "Previous"),
    h("button", { type: "button", class: "button ghost", disabled: last >= total, onclick: () => onPage(page + 1) }, "Next"));
}

const userCell = user => h("div", { class: "who" }, h("strong", {}, user.name || "—"), h("small", {}, user.email));
const usageCell = user => {
  const share = user.minuteLimit ? Math.min(1, user.minutesUsed / user.minuteLimit) : 0;
  return h("div", { class: "usage" }, h("span", {}, `${mins(user.minutesUsed)} / ${mins(user.minuteLimit)}`),
    h("i", { class: "meter" }, h("b", { class: share >= 0.9 ? "is-high" : "", style: { width: `${share * 100}%` } })));
};
const planCell = user => pill(user.plan, user.plan === "free" ? "" : "good");

function tile(label, value, detail, extra) {
  return h("article", { class: "tile" }, h("span", { class: "tile-label" }, label), h("strong", { class: "tile-value" }, value), detail && h("small", {}, detail), extra);
}

function renderOverview(data) {
  const { users, revenue } = data;
  return [
    h("section", { class: "tiles" },
      h("article", { class: "tile tile-hero" }, h("span", { class: "tile-label" }, "Users"), h("strong", { class: "tile-value" }, count.format(users.total)),
        h("ul", { class: "tile-splits" }, h("li", {}, h("b", {}, count.format(users.today)), " today"), h("li", {}, h("b", {}, count.format(users.last7Days)), " last 7 days"), h("li", {}, h("b", {}, count.format(users.last30Days)), " last 30 days"))),
      tile("Paying users", count.format(users.paying), users.total ? `${Math.round((users.paying / users.total) * 100)}% of users` : ""),
      tile("Live right now", count.format(data.liveNow), "sessions with a heartbeat in the last 2 min", data.liveNow ? h("span", { class: "live-dot", "aria-hidden": "true" }) : null),
      tile("Minutes used this month", count.format(Math.round(data.minutesThisMonth)), "minutes, all users"),
      tile("Revenue this month", money.format(revenue.thisMonth), `${money.format(revenue.total)} all time · ${count.format(revenue.paidOrders)} paid orders`)),
    signupChart(data.signupsByDay),
    h("section", { class: "split" },
      h("div", { class: "card" }, h("h2", {}, "Newest users"), table([
        { label: "User", value: userCell }, { label: "Plan", value: planCell }, { label: "Joined", value: user => when(user.createdAt) },
      ], data.latestUsers, { onRow: user => openUser(user.id) })),
      h("div", { class: "card" }, h("h2", {}, "Latest payments"), table([
        { label: "User", value: order => order.email || order.userId }, { label: "Plan", value: order => order.plan },
        { label: "Amount", num: true, value: order => money.format(order.amount) }, { label: "Paid", value: order => when(order.paidAt || order.createdAt) },
      ], data.latestPayments, { onRow: order => order.userId && openUser(order.userId), empty: "No payments yet." }))),
  ];
}

// The search box and status filter live in a toolbar built once per tab, so reloading the
// results never steals focus from what you are typing.
let searchTimer;
const usersSearch = h("input", { type: "search", class: "search", placeholder: "Search name, email or phone", "aria-label": "Search users", maxlength: "80",
  oninput: event => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.users = { q: event.target.value, page: 0 }; load(); }, 350); } });
const paymentsFilter = h("select", { "aria-label": "Payment status", onchange: event => { state.payments = { status: event.target.value, page: 0 }; load(); } },
  PAYMENT_STATUSES.map(status => h("option", { value: status }, status || "All statuses")));
const toolbarCount = h("span", { class: "muted" });
const TOOLBARS = { users: [usersSearch, toolbarCount], payments: [paymentsFilter, toolbarCount] };
let shownTab = "";

function renderUsers(data) {
  toolbarCount.textContent = `${count.format(data.total)} users`;
  return [
    h("div", { class: "card flush" }, table([
      { label: "User", value: userCell }, { label: "Plan", value: planCell }, { label: "Used this month", value: usageCell },
      { label: "Credit", num: true, value: user => mins(user.creditMinutes) }, { label: "Phone", value: user => user.phone || "—" },
      { label: "Joined", value: user => when(user.createdAt) },
    ], data.users, { onRow: user => openUser(user.id), empty: state.users.q ? "No users match that search." : "No users yet." })),
    pager(data, page => { state.users.page = page; load(); }),
  ];
}

function sessionTable(sessions, withUser) {
  return table([
    ...(withUser ? [{ label: "User", value: session => session.email || session.userId }] : []),
    { label: "Session", value: session => session.title },
    { label: "Status", value: session => session.liveNow ? pill("Live now", "good") : pill(session.status) },
    { label: "Minutes", num: true, value: session => mins(session.minutes) },
    { label: "Started", value: session => when(session.createdAt) }, { label: "Ended", value: session => when(session.endedAt) },
  ], sessions, { onRow: withUser ? session => openUser(session.userId) : undefined, empty: "No sessions yet." });
}

function paymentTable(payments, withUser) {
  return table([
    { label: "Order", value: order => h("code", {}, order.orderId) },
    ...(withUser ? [{ label: "User", value: order => order.email || order.userId }] : []),
    { label: "Plan", value: order => order.plan }, { label: "Amount", num: true, value: order => money.format(order.amount) },
    { label: "Status", value: order => pill(order.status, statusTone(order.status)) },
    { label: "Minutes", num: true, value: order => order.minutesGranted || "—" },
    { label: "Created", value: order => when(order.createdAt) }, { label: "Paid", value: order => when(order.paidAt) },
  ], payments, { onRow: withUser ? order => order.userId && openUser(order.userId) : undefined, empty: "No payments yet." });
}

function renderSessions(data) {
  return [h("div", { class: "card flush" }, sessionTable(data.sessions, true)), pager(data, page => { state.sessions.page = page; load(); })];
}

function renderPayments(data) {
  toolbarCount.textContent = `${count.format(data.total)} orders`;
  return [h("div", { class: "card flush" }, paymentTable(data.payments, true)), pager(data, page => { state.payments.page = page; load(); })];
}

const LOADERS = {
  overview: () => api("/api/overview").then(renderOverview),
  users: () => api(`/api/users?${new URLSearchParams({ q: state.users.q, page: state.users.page })}`).then(renderUsers),
  sessions: () => api(`/api/sessions?page=${state.sessions.page}`).then(renderSessions),
  payments: () => api(`/api/payments?${new URLSearchParams({ page: state.payments.page, status: state.payments.status })}`).then(renderPayments),
};

const currentTab = () => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview");

async function load({ quiet = false } = {}) {
  const tab = currentTab();
  for (const link of document.querySelectorAll("[data-tab]")) link.setAttribute("aria-current", link.dataset.tab === tab ? "page" : "false");
  if (tab !== shownTab) {
    shownTab = tab;
    toolbarCount.textContent = "";
    clear(toolbar, TOOLBARS[tab] || []);
    toolbar.hidden = !TOOLBARS[tab];
  }
  if (!quiet) view.setAttribute("aria-busy", "true");
  try {
    const content = await LOADERS[tab]();
    if (tab === currentTab()) clear(view, content);
    updated.textContent = `Updated ${dateTime.format(new Date())}`;
  } catch (error) {
    if (!quiet) clear(view, failure(error));
  } finally {
    view.removeAttribute("aria-busy");
  }
}

function addMinutesForm(user) {
  const amount = h("input", { type: "number", min: "1", max: "1000", step: "1", required: true, value: "10", "aria-label": "Minutes to add" });
  const note = h("input", { type: "text", maxlength: "200", placeholder: "Reason (saved in the audit log)", "aria-label": "Reason" });
  const submit = h("button", { type: "submit", class: "button" }, "Add minutes");
  return h("form", { class: "grant", onsubmit: async event => {
    event.preventDefault();
    const minutes = Number(amount.value);
    if (!window.confirm(`Add ${minutes} minutes to ${user.email}?\nTheir limit goes from ${mins(user.minuteLimit)} to ${mins(user.minuteLimit + minutes)}.`)) return;
    submit.disabled = true;
    try {
      const result = await api(`/api/users/${encodeURIComponent(user.id)}/minutes`, { method: "POST", body: JSON.stringify({ minutes, note: note.value }) });
      showToast(`Added ${result.minutesAdded} min to ${result.email}. New limit: ${mins(result.minuteLimitAfter)}.`, "good");
      await openUser(user.id);
      if (currentTab() !== "payments") load({ quiet: true });
    } catch (error) {
      showToast(error.message, "bad");
      submit.disabled = false;
    }
  } }, h("label", { class: "grant-label" }, "Give extra minutes"), h("div", { class: "grant-row" }, amount, note, submit));
}

function renderDrawer({ user, usage, sessions, payments }) {
  const facts = [
    ["Plan", user.plan], ["Used this month", `${mins(user.minutesUsed)} of ${mins(user.minuteLimit)}`], ["Purchased credit", mins(user.creditMinutes)],
    ["Phone", user.phone || "—"], ["Joined", when(user.createdAt)], ["Referral code", user.referralCode || "—"],
    ["Invited by", user.referredByEmail || (user.referredBy ? user.referredBy : "—")], ["Friends invited", count.format(user.referredCount)],
  ];
  return [
    h("header", { class: "drawer-head" },
      h("div", {}, h("h2", {}, user.name || user.email), h("p", { class: "muted" }, user.email)),
      h("button", { type: "button", class: "icon-button", "aria-label": "Close", onclick: closeUser }, "×")),
    h("dl", { class: "facts" }, facts.map(([label, value]) => [h("dt", {}, label), h("dd", {}, value)])),
    addMinutesForm(user),
    h("h3", {}, "Usage by month"),
    usage.length ? h("ul", { class: "months" }, usage.map(bucket => h("li", {}, h("span", {}, bucket.month), h("b", {}, mins(bucket.minutes))))) : h("p", { class: "muted" }, "No usage yet."),
    h("h3", {}, "Recent sessions"), sessionTable(sessions, false),
    h("h3", {}, "Payments"), paymentTable(payments, false),
  ];
}

async function openUser(id) {
  state.openUser = id;
  drawer.hidden = false;
  document.body.classList.add("has-drawer");
  const panel = drawer.querySelector(".drawer-body");
  if (!panel.childElementCount) clear(panel, h("p", { class: "muted" }, "Loading…"));
  try {
    const detail = await api(`/api/users/${encodeURIComponent(id)}`);
    if (state.openUser === id) clear(panel, renderDrawer(detail));
  } catch (error) {
    clear(panel, failure(error));
  }
}

function closeUser() {
  state.openUser = null;
  drawer.hidden = true;
  document.body.classList.remove("has-drawer");
  clear(drawer.querySelector(".drawer-body"));
}

drawer.addEventListener("click", event => { if (event.target === drawer) closeUser(); });
document.addEventListener("keydown", event => { if (event.key === "Escape" && state.openUser) closeUser(); });
document.getElementById("refresh").addEventListener("click", () => { load(); if (state.openUser) openUser(state.openUser); });
window.addEventListener("hashchange", () => load());
setInterval(() => { if (currentTab() === "overview" && !document.hidden) load({ quiet: true }); }, OVERVIEW_REFRESH_MS);
load();
