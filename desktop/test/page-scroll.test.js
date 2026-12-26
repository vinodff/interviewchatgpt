"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pageScroll, activePage } = require("../src/page-scroll");

function oneClick() {
  let now = 0;
  const active = { root: 17, name: "Demo" };
  const events = [];
  const page = activePage({
    active: () => active,
    documentPoint: root => ({ root, handle: 91, x: 200, y: 350 }),
    down: (target, delta) => { events.push([target.root, delta]); return true; },
  }, () => now += 300);
  return { page, events, active };
}
test("one click binds the stream to the foreground window and rewinds before scrolling", () => {
  const {page, events} = oneClick();
  assert.equal(page.begin("17", () => true), null);
  assert.equal(page.begin("75", () => false), null);
  assert.equal(page.begin("75", () => true), "window:17:0");
  assert.ok(page.run("up") && page.run("check") && page.run("down"));
  assert.deepEqual(events, [[17,2400],[17,-360]]);
  page.stop();
  assert.equal(page.run("down"), false);
});
for (const change of [{ root: 23 }, { name: "Another tab" }]) {
  test("one click discards capture on " + Object.keys(change)[0] + " change", () => {
    const {page, active, events} = oneClick();
    page.begin("75", () => true);
    Object.assign(active, change);
    assert.equal(page.run("check"), false);
    Object.assign(active, {root:17, name:"Demo"});
    assert.equal(page.run("down"), false);
    assert.deepEqual(events, []);
  });
}

function setup() {
  let now = 0, count = 0;
  const target = {handle: 1, root: 2, x: 501, y: 402};
  const scroll = pageScroll({ target: () => ({...target}), down: () => ++count > 0 }, () => now);
  return { target, count: () => count, run: (action, display = 1, ms = 500) => {
    now += ms;
    return scroll.run(action, display, "window:2:0");
  }};
}

test("scroll requires an armed, locked target and stops on cancel", () => {
  const {run,count} = setup();
  assert.equal(run("step"),false);
  assert.ok(run("arm") && run("lock") && run("step") && run("check"));
  run("stop");
  assert.equal(run("step"),false);
  assert.equal(count(),1);
});
for (const field of ["x","y","root","handle"]) test("scroll stops if target changes " + field, () => {
  const {run,target,count} = setup();
  assert.ok(run("arm") && run("lock"));
  target[field] += 40;
  assert.equal(run("step"),false);
  target[field] -= 40;
  assert.equal(run("step"),false);
  assert.equal(count(),0);
});
test("time, frequency, display and step limits stop the wheel", () => {
  const {run,count} = setup();
  assert.ok(run("arm") && run("lock") && run("step",1,46000));
  for (const [display,ms] of [[1,191000],[2,500],[1,25]]) {
    assert.ok(run("arm") && run("lock") && run("step"));
    assert.equal(run("step",display,ms),false);
  }
  assert.ok(run("arm") && run("lock"));
  for(let i=0;i<48;i++) assert.ok(run("step"));
  assert.equal(run("step"),false);
  assert.equal(count(),52);
});
