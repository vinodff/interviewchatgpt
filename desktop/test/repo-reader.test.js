"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { isTextFile, maskSecrets, readRepo } = require("../src/repo-reader");

function makeRepo(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "iw-repo-"));
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(root, ...name.split("/"));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

test("reads source files with forward-slash relative paths", async () => {
  const root = makeRepo({ "src/app.ts": "export function start() {}\n", "README.md": "# Demo\n", "package.json": "{\"name\":\"demo\"}" });
  const repo = await readRepo(root, fs);
  assert.equal(repo.name, path.basename(root));
  assert.deepEqual(repo.files.map((file) => file.path).sort(), ["README.md", "package.json", "src/app.ts"]);
  assert.equal(repo.truncated, false);
});

test("skips dependency folders, lock files, binaries and secret files", async () => {
  const root = makeRepo({
    "index.js": "console.log(1)\n",
    "node_modules/left-pad/index.js": "module.exports = 1\n",
    ".git/config": "[core]\n",
    "package-lock.json": "{}",
    ".env": "OPENAI_API_KEY=sk-abc\n",
    "certs/server.pem": "-----BEGIN PRIVATE KEY-----\n",
    "logo.png": "binary",
    "data.json": Buffer.from([0x7b, 0x00, 0x7d]),
  });
  const repo = await readRepo(root, fs);
  assert.deepEqual(repo.files.map((file) => file.path), ["index.js"]);
  assert.ok(repo.skipped >= 4);
});

test("never follows links out of the folder", { skip: process.platform === "win32" }, async () => {
  const outside = makeRepo({ "secret.ts": "export const x = 1\n" });
  const root = makeRepo({ "main.py": "print(1)\n" });
  fs.symlinkSync(outside, path.join(root, "linked"));
  const repo = await readRepo(root, fs);
  assert.deepEqual(repo.files.map((file) => file.path), ["main.py"]);
});

test("stops at the file and size limits and says the result is partial", async () => {
  const root = makeRepo({ "a.ts": "1\n", "b.ts": "2\n", "c.ts": "3\n", "big.ts": "x".repeat(500) });
  const repo = await readRepo(root, fs, { maxFiles: 2, maxFileBytes: 100, maxTotalBytes: 10_000, maxDepth: 5, maxEntries: 100 });
  assert.equal(repo.files.length, 2);
  assert.equal(repo.truncated, true);
});

test("masks token-like strings in what is read", async () => {
  const root = makeRepo({ "config.ts": "const key = \"sk-proj-abcdefghijklmnopqrstuvwx\";\nconst gh = \"ghp_abcdefghijklmnopqrstuvwxyz123456\";\n" });
  const repo = await readRepo(root, fs);
  assert.doesNotMatch(repo.files[0].text, /sk-proj-abc|ghp_abc/);
  assert.match(repo.files[0].text, /\[redacted\]/);
  assert.equal(maskSecrets("plain text"), "plain text");
});

test("recognises source and build files by name or extension", () => {
  for (const name of ["main.go", "App.tsx", "Dockerfile", "schema.prisma", "notes.md"]) assert.equal(isTextFile(name), true, name);
  for (const name of ["photo.jpg", "yarn.lock", "archive.zip", "noext"]) assert.equal(isTextFile(name), false, name);
});
