import { h, svg } from "./dom.js";

/**
 * Sign-ups per day: one series, so no legend (the title names it). Bars have 4px rounded tops
 * anchored to the baseline and a 2px gap; every day has a hover target; a table view is one click away.
 */
/** Drawn at about the width it is shown at on a laptop, so labels stay their intended size. */
const WIDTH = 1160;
const HEIGHT = 220;
const PAD = { top: 14, right: 8, bottom: 26, left: 34 };
const GAP = 2;
const RADIUS = 4;
const dayLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

function niceMax(value) {
  if (value <= 4) return Math.max(1, value);
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

/** A bar whose top corners are rounded and whose foot sits square on the baseline. */
function barPath(x, y, width, base) {
  const r = Math.min(RADIUS, width / 2, base - y);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${base}Z`;
}

const plural = count => `${count} sign-up${count === 1 ? "" : "s"}`;

export function signupChart(days) {
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const peak = days.reduce((best, day) => (day.count > best.count ? day : best), days[0] || { count: 0, day: "" });
  const max = niceMax(peak.count);
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const base = PAD.top + plotH;
  const slot = plotW / Math.max(1, days.length);
  const yOf = value => base - (value / max) * plotH;
  const label = date => dayLabel.format(new Date(`${date}T00:00:00Z`));

  const tooltip = h("div", { class: "chart-tip", role: "status", hidden: true });
  const grid = [0, max / 2, max].map(value => svg("g", { class: "chart-grid" },
    svg("line", { x1: PAD.left, x2: WIDTH - PAD.right, y1: yOf(value), y2: yOf(value) }),
    svg("text", { x: PAD.left - 8, y: yOf(value) + 4, "text-anchor": "end" }, Number.isInteger(value) ? value : value.toFixed(1))));
  const ticks = [0, Math.floor(days.length / 2), days.length - 1].filter((index, i, all) => days[index] && all.indexOf(index) === i)
    .map(index => svg("text", { class: "chart-axis", x: PAD.left + slot * index + slot / 2, y: HEIGHT - 6, "text-anchor": "middle" }, label(days[index].day)));

  const bars = days.map((day, index) => {
    const x = PAD.left + slot * index + GAP / 2;
    const width = Math.max(1, slot - GAP);
    const mark = day.count > 0 ? svg("path", { class: "chart-bar", d: barPath(x, yOf(day.count), width, base) }) : null;
    const hit = svg("rect", { class: "chart-hit", x: PAD.left + slot * index, y: PAD.top, width: slot, height: plotH });
    const show = () => {
      tooltip.hidden = false;
      tooltip.textContent = `${label(day.day)} · ${plural(day.count)}`;
      tooltip.style.left = `${((PAD.left + slot * index + slot / 2) / WIDTH) * 100}%`;
      group.classList.add("is-hover");
    };
    const hide = () => { tooltip.hidden = true; group.classList.remove("is-hover"); };
    const group = svg("g", { class: "chart-day", onpointerenter: show, onpointerleave: hide }, mark, hit);
    return group;
  });

  const summary = `Sign-ups per day for the last ${days.length} days: ${plural(total)} in total${peak.count ? `, most on ${label(peak.day)} (${peak.count})` : ""}.`;
  const plot = svg("svg", { class: "chart", viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: "img", "aria-label": summary },
    grid, svg("line", { class: "chart-base", x1: PAD.left, x2: WIDTH - PAD.right, y1: base, y2: base }), bars, ticks);
  const table = h("table", { class: "data-table chart-table", hidden: true },
    h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", { class: "num" }, "Sign-ups"))),
    h("tbody", {}, [...days].reverse().map(day => h("tr", {}, h("td", {}, label(day.day)), h("td", { class: "num" }, day.count)))));
  const toggle = h("button", { type: "button", class: "link-button", "aria-pressed": "false", onclick: () => {
    const showTable = table.hidden;
    table.hidden = !showTable;
    plot.parentElement.hidden = showTable;
    toggle.setAttribute("aria-pressed", String(showTable));
    toggle.textContent = showTable ? "Show as chart" : "Show as table";
  } }, "Show as table");

  return h("figure", { class: "card chart-card" },
    h("figcaption", {}, h("h2", {}, "Sign-ups, last 30 days"), h("span", { class: "muted" }, plural(total)), toggle),
    h("div", { class: "chart-wrap" }, plot, tooltip),
    table);
}
