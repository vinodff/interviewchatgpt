"use strict";

// Repo mode: read a code folder the user picked, so the page can map it and answer questions about it with
// file and line references. Only text source files are read, within size limits; dependency, build and
// VCS folders are skipped, links are never followed, and files that usually hold secrets (.env, keys,
// credentials) are never read. Token-like strings in what is read are masked, because the text is sent to
// the AI provider with questions. Pure Node (fs is passed in), so it is unit-tested in test/repo-reader.test.js.

const path = require("node:path");

const LIMITS = Object.freeze({ maxFiles: 1500, maxFileBytes: 200_000, maxTotalBytes: 6_000_000, maxDepth: 12, maxEntries: 40_000 });

const SKIPPED_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", ".output", "coverage",
  "__pycache__", ".venv", "venv", "env", ".env", ".tox", ".idea", ".vscode", "target", "bin", "obj", ".gradle", ".dart_tool",
  "Pods", "vendor", ".terraform", ".cache", ".pytest_cache", ".mypy_cache", ".ruff_cache", "tmp", ".turbo", ".parcel-cache",
  "bower_components", "jspm_packages", "DerivedData", ".expo", "android/app/build",
]);

const TEXT_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "java", "kt", "kts", "go", "rs", "rb", "php", "cs", "cpp", "cc", "cxx", "hpp",
  "h", "c", "swift", "scala", "dart", "vue", "svelte", "sql", "sh", "bash", "ps1", "html", "css", "scss", "less", "md", "txt",
  "json", "yml", "yaml", "toml", "xml", "gradle", "tf", "proto", "graphql", "gql", "prisma", "ini", "cfg", "conf", "r", "lua",
  "ex", "exs", "erl", "hs", "ml", "clj", "groovy", "m", "mm", "ipynb",
]);
const TEXT_NAMES = new Set(["Dockerfile", "Makefile", "Procfile", "Gemfile", "Rakefile", "Jenkinsfile", "README", "LICENSE", ".gitignore", ".dockerignore", "go.mod", "Cargo.toml"]);
const LOCK_FILES = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "Cargo.lock", "composer.lock", "Gemfile.lock", "go.sum"]);
const SECRET_FILE = /^(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|keystore|jks|crt|cer|der|kdbx)|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|credentials(?:\.json)?|.*secrets?\.(?:json|ya?ml|toml|env)|\.npmrc|\.pypirc|\.netrc|\.git-credentials|service-?account.*\.json|.*\.tfvars|config\.local\.json)$/i;
// Common API key and token shapes: OpenAI/Stripe (sk-/pk-/rk-), GitHub, Slack, AWS, Google, JWTs, private key blocks.
const TOKEN_PATTERNS = [
  /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

function isTextFile(name) {
  if (TEXT_NAMES.has(name)) return true;
  if (LOCK_FILES.has(name)) return false;
  const dot = name.lastIndexOf(".");
  return dot > 0 && TEXT_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

/** Mask token-like strings. Returns the text unchanged when nothing matches. */
function maskSecrets(text) {
  let masked = text;
  for (const pattern of TOKEN_PATTERNS) masked = masked.replace(pattern, "[redacted]");
  return masked;
}

const looksBinary = (buffer) => buffer.subarray(0, Math.min(buffer.length, 8000)).includes(0);

/**
 * Read a folder for Repo mode.
 * @param {string} root an absolute folder path the user picked
 * @param {{ promises: typeof import("node:fs").promises }} fs
 * @returns {Promise<{ name: string, files: Array<{ path: string, size: number, text: string }>, skipped: number, truncated: boolean }>}
 */
async function readRepo(root, fs, limits = LIMITS) {
  const files = [];
  let skipped = 0;
  let truncated = false;
  let total = 0;
  let entries = 0;
  const queue = [{ dir: root, depth: 0 }];
  while (queue.length) {
    const { dir, depth } = queue.shift();
    let listing;
    try { listing = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { skipped += 1; continue; }
    listing.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? 1 : -1));
    for (const entry of listing) {
      entries += 1;
      if (entries > limits.maxEntries) { truncated = true; break; }
      if (entry.isSymbolicLink()) { skipped += 1; continue; }
      const full = path.join(dir, entry.name);
      const relative = path.relative(root, full).split(path.sep).join("/");
      if (entry.isDirectory()) {
        if (SKIPPED_DIRS.has(entry.name) || SKIPPED_DIRS.has(relative)) continue;
        if (depth + 1 > limits.maxDepth) { skipped += 1; continue; }
        queue.push({ dir: full, depth: depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      if (SECRET_FILE.test(entry.name) || !isTextFile(entry.name)) { skipped += 1; continue; }
      if (files.length >= limits.maxFiles) { truncated = true; continue; }
      let stat;
      try { stat = await fs.promises.stat(full); } catch { skipped += 1; continue; }
      if (stat.size > limits.maxFileBytes || total + stat.size > limits.maxTotalBytes) { skipped += 1; truncated = truncated || total + stat.size > limits.maxTotalBytes; continue; }
      let buffer;
      try { buffer = await fs.promises.readFile(full); } catch { skipped += 1; continue; }
      if (looksBinary(buffer)) { skipped += 1; continue; }
      total += buffer.length;
      files.push({ path: relative, size: buffer.length, text: maskSecrets(buffer.toString("utf8")) });
    }
    if (entries > limits.maxEntries) break;
  }
  return { name: path.basename(root), files, skipped, truncated };
}

module.exports = { LIMITS, SKIPPED_DIRS, isTextFile, maskSecrets, readRepo, SECRET_FILE };
