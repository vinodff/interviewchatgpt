import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { ConfigError, loadConfig } from "./lib/config.mjs";
import { createHandler, send } from "./lib/handler.mjs";
import { newSecret } from "./lib/security.mjs";
import { createRest } from "./lib/supabase.mjs";

/**
 * InterviewWin admin panel: a local-only server for the website's Supabase data.
 * Run `node admin/server.mjs --open` (or double-click "Start Admin Panel.cmd").
 */
function openInBrowser(url) {
  const [command, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  execFile(command, args, () => undefined);
}

let config;
try {
  config = loadConfig();
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`\n  ${error.message}\n`);
  process.exit(1);
}

const loginToken = newSecret();
const handler = createHandler({ rest: createRest({ url: config.supabaseUrl, key: config.serviceKey }), port: config.port, loginToken });
const server = createServer((request, response) => {
  handler(request, response).catch(error => {
    console.error(`[admin] ${error?.message}`);
    if (!response.headersSent) send(response, 500, "Something went wrong.", { "Content-Type": "text/plain" });
  });
});
server.on("error", error => {
  console.error(error.code === "EADDRINUSE" ? `\n  Port ${config.port} is busy. Close the other admin window, or set ADMIN_PORT in admin/.env.\n` : error.message);
  process.exit(1);
});
// 127.0.0.1 only: nothing on your network or the internet can connect.
server.listen(config.port, "127.0.0.1", () => {
  const link = `http://127.0.0.1:${config.port}/?token=${loginToken}`;
  console.log(`\n  InterviewWin admin panel (only on this computer)\n  Open: ${link}\n  Keep this window open while you use it. Close it to stop.\n`);
  if (process.argv.includes("--open")) openInBrowser(link);
});
