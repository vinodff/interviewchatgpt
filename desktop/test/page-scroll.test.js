"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pageScroll } = require("../src/page-scroll");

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
