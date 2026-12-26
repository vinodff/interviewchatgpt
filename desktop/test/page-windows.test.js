"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {pageWindows} = require("../src/page-windows");
const {pageScroll} = require("../src/page-scroll");

function sample() {
  const sources = ["App", "Report", "Report"].map((name,i) => ({
    id:"window:" + i + ":0", name, thumbnail:{i, isEmpty:()=>false}
  }));
  const picker = pageWindows(async () => sources, thumb=>thumb.i);
  return {sources, picker};
}

test("only the selected window is returned, even with duplicate titles or a reordered list", async () => {
  const {sources,picker} = sample();
  const choices = await picker.windows(sources[0].id);
  assert.equal(choices.length,2);
  sources.reverse();
  assert.equal(await picker.capture(choices[0].key),1);
  assert.equal(await picker.capture(choices[1].key),null);
  sources.splice(1,1);
  assert.equal(await picker.capture(choices[0].key),null);
});
test("tab change, empty frame and picker refresh fail closed", async () => {
  const {sources,picker} = sample();
  const [choice] = await picker.windows(sources[0].id);
  assert.equal(await picker.capture(choice.key),1);
  sources[1].name="Mailbox";
  assert.equal(await picker.capture(choice.key),null);
  sources[1].name="Report";
  sources[1].thumbnail.isEmpty=()=>true;
  assert.equal(await picker.capture(choice.key),null);
  await picker.windows(sources[0].id);
  assert.equal(await picker.capture(choice.key),null);
});
test("closing the picker discards a pending frame", async () => {
  const {sources,picker} = sample();
  const [choice] = await picker.windows(sources[0].id);
  const pending = picker.capture(choice.key);
  picker.reset();
  assert.equal(await pending,null);
});
test("a different foreground window cannot receive a single scroll", () => {
  const scroll = pageScroll({ target:()=>({root:5, handle:72, x:5, y:10}), down:()=>assert.fail() });
  assert.equal(scroll.run("arm",1),false);
  assert.equal(scroll.run("arm",1,"window:6:0"),true);
  assert.equal(scroll.run("lock",1,"window:6:0"),false);
  assert.equal(scroll.run("step",1,"window:6:0"),false);
});
