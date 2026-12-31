import { execFile } from "node:child_process";
import { createServer, createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { once } from "node:events";

import { tracksFrom, search, report } from "./match.mjs";

const run = promisify(execFile);
const socket = join(tmpdir(), "music-show-player.sock");
const [op, ...args] = process.argv.slice(2);
const controller = new AbortController();

async function script(file, argv, timeout = 30000, signal) {
  try {
    signal?.throwIfAborted();
    const task = run("/usr/bin/osascript",
      [join(import.meta.dirname, file + ".applescript"), ...argv],
      { timeout, maxBuffer: 32 * 1024 * 1024 });
    // Wait for osascript to exit before sending cleanup commands.
    const kill = () => task.child.kill();
    signal?.addEventListener("abort", kill, { once: true });
    try {
      const { stdout } = await task;
      return stdout.trim();
    } finally {
      signal?.removeEventListener("abort", kill);
    }
  } catch (e) {
    if (signal?.aborted) throw Error("Playback cancelled.");
    if (/-1743|-1744|not authorized/i.test(e.stderr))
      throw Error("Allow this terminal to control Music in System Settings → Privacy & Security → Automation.");
    if (e.killed || /-1712/.test(e.stderr))
      throw Error("Music timed out. Check for an Automation prompt and allow access to Music.");
    if (/-1728/.test(e.stderr)) throw Error("Music could not resolve the library track or item.");
    throw Error(e.stderr?.trim() || e.message);
  }
}

async function stop() {
  const client = createConnection(socket);
  try {
    await once(client, "connect");
  } catch (e) {
    if (!["ENOENT", "ECONNREFUSED"].includes(e.code)) throw e;
    return script("player", ["stop"]);
  }
  client.setEncoding("utf8");
  let reply = "";
  for await (const chunk of client) reply += chunk;
  if (reply !== "paused") throw Error("Pause not confirmed. Check Music.");
}

function milliseconds(s) {
  if (!/^\d+(\.\d{1,3})?$/.test(s) || Number(s) > 86400)
    throw Error("Use seconds between 0 and 86400, with up to 3 decimal places.");
  return Math.round(Number(s) * 1000);
}

async function playback(id, offset, durations) {
  // A single owner handles cancellation and restores mute before releasing the socket.
  const clients = [];
  const cancel = () => controller.abort();
  const server = createServer(client => {
    client.on("error", () => {});
    clients.push(client);
    cancel();
  });
  server.listen(socket);
  try {
    await once(server, "listening");
  } catch (e) {
    if (e.code === "EADDRINUSE") throw Error("Player busy. Run npm run music:stop first.");
    throw e;
  }
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const sig of signals) process.on(sig, cancel);
  let mute, paused = false;
  try {
    mute = await script("player", ["prepare", id, String(offset + Math.max(...durations))],
      30000, controller.signal);
    if (!["true", "false"].includes(mute)) throw Error("Cannot determine Music mute state.");
    if (mute === "true") console.warn("Music is muted. Testing silently.");
    console.log("All times in ms. Offset:", offset);
    for (const requested of durations) {
      const result = await script("player", ["play", id, String(offset), String(requested), mute],
        requested + 30000, controller.signal);
      const values = result.split(",").map(Number);
      if (values.length !== 5 || !values.every(Number.isFinite)) throw Error("Invalid Music timing data.");
      const [startup, ready, actual, seekError, elapsed] = values;
      console.log({ startup, ready, requested, actual, deviation: actual - requested, seekError, elapsed });
    }
    paused = true;
  } finally {
    try {
      if (!paused && (mute !== undefined || controller.signal.aborted)) {
        await script("player", mute === undefined ? ["stop"] : ["stop", mute]);
        paused = true;
      }
    } finally {
      server.close();
      for (const client of clients) client.end(paused ? "paused" : "failed");
      for (const sig of signals) process.off(sig, cancel);
    }
  }
}

async function main() {
  if (process.platform !== "darwin") throw Error("Requires macOS and Music.app.");
  const counts = { list: 0, search: 2, match: 0, tracks: 1, play: 3, stop: 0, test: 1 };
  if (args.length !== counts[op]) throw Error("Expected list | search ARTIST TITLE | match | tracks NAME | play ID OFFSET SECONDS | stop | test ID");
  if (op === "list" || op === "tracks") {
    console.log(await script("library", [op, ...args]));
    return;
  }
  if (op === "stop") return stop();
  if (op === "search" || op === "match") {
    const tracks = tracksFrom(JSON.parse(await script("scan", [], 180000)));
    if (op === "match") return report(tracks);
    if (op === "search") {
      if (!tracks.length) console.warn("Music returned no library tracks.");
      console.log(JSON.stringify(search(tracks, ...args), null, 2));
      return;
    }
  }
  if (op === "test" && args[0] === "--stream") {
    args[0] = await script("stream", [], 120000);
    if (!args[0]) throw Error("No eligible subscription song without a file location. No playback started.");
    console.warn("Testing a subscription song without a file location. Music may use its own cache.");
  }
  if (!/^[a-f0-9]{16}$/i.test(args[0])) throw Error("Expected a 16-digit hexadecimal persistent ID.");
  const durations = op === "test" ? [1000, 3000, 5000, 15000] : [milliseconds(args[2])];
  if (!durations[0]) throw Error("Duration must be positive.");
  await playback(args[0].toUpperCase(), op === "test" ? 30000 : milliseconds(args[1]), durations);
}

main().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
