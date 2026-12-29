import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { readFileSync, existsSync, createReadStream } from "node:fs";
import { Server, type Socket } from "socket.io";
import QR from "qrcode";
import {
  act,
  check,
  envelope,
  fresh,
  freeze,
  revealNextOption,
  id,
  join,
  view,
  type Game,
  type Role,
} from "./game.ts";
import {
  demo,
  template,
  packSchema,
  finales,
  files,
  ready,
  playablePack,
  party,
  type Question,
} from "./content.ts";
import { bots } from "./bots.ts";
const port = Number(process.env.PORT || 2027);
const local = (ip = "") =>
  ["::1", "127.0.0.1", "::ffff:127.0.0.1"].includes(ip);
const ips = Object.values(networkInterfaces())
  .flat()
  .map((x) => x?.address || "")
  .filter((ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
ips.push("127.0.0.1");
const db = new DatabaseSync(process.env.DB_FILE || "party.sqlite", {
  timeout: 3000,
});
db.exec("CREATE TABLE IF NOT EXISTS saves(id INTEGER PRIMARY KEY, data TEXT)");
const saved = db.prepare("SELECT data FROM saves").get();
let state: {
  live: Game;
  demo: Game;
  active: boolean;
  host: string;
  ip: string;
  draft: Question[];
} = saved
  ? JSON.parse(String(saved.data))
  : {
      draft: demo,
      live: fresh(),
      demo: fresh(true),
      active: false,
      host: id(),
      ip: ips[0],
    };
const game = () => (state.active ? state.demo : state.live);
if (!ips.includes(state.ip)) state.ip = ips[0];
if (saved) {
  for (const g of [state.live, state.demo]) {
    if (!["LOBBY", "FINISHED"].includes(g.phase)) g.paused = true;
    g.due = 0;
    g.optionDue = 0;
    g.auto = false;
    g.take = -1;
    g.revision++;
  }
}
const writeSave = db.prepare("INSERT OR REPLACE INTO saves VALUES(1,?)");
const persist = () => writeSave.run(JSON.stringify(state));
let capability = "";
const url = () => "http://" + state.ip + ":" + port;
const effects = ["applause", "laughter", "drumroll", "crickets", "failure"];
const media = new Map<string, string>();
function link(file?: string) {
  if (!file || !files().includes(file)) return;
  for (const [k, f] of media) if (f === file) return k;
  const k = "/media/" + id();
  media.set(k, file);
  return k;
}
let warning = "";
const http = createServer(async (req, res) => {
  const path = req.url || "",
    loop = local(req.socket.remoteAddress);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (
    loop &&
    path === "/api/setup" &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "")
  ) {
    if (
      req.method === "POST" &&
      req.headers["x-ip"] &&
      ips.includes(String(req.headers["x-ip"]))
    ) {
      state.ip = String(req.headers["x-ip"]);
      persist();
      broadcast();
    }
    capability = id();
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        ips,
        ip: state.ip,
        url: url(),
        qr: await QR.toDataURL(url() + "/host#" + capability),
      }),
    );
  }
  if (
    loop &&
    (/^\/(?:win|miss)-joke[1-8]\.mp3$/.test(path) ||
      [
        "/countdown.mp3",
        "/win.mp3",
        "/win2.mp3",
        "/miss.mp3",
        "/miss2.mp3",
        "/press.mp3",
      ].includes(path)) &&
    existsSync("dist" + path)
  ) {
    res.setHeader("Content-Type", "audio/mpeg");
    return createReadStream("dist" + path)
      .on("error", () => res.destroy())
      .pipe(res);
  }
  const asset = media.get(path);
  if (loop && asset && files().includes(asset)) {
    const ext = asset.split(".").at(-1)!.toLowerCase();
    const types: Record<string, string> = {
      mp3: "audio/mpeg",
      wav: "audio/wav",
      ogg: "audio/ogg",
      m4a: "audio/mp4",
      png: "image/png",
      jpeg: "image/jpeg",
      jpg: "image/jpeg",
      webp: "image/webp",
    };
    res.setHeader("Content-Type", types[ext]);
    return createReadStream("media/" + asset)
      .on("error", () => res.destroy())
      .pipe(res);
  }
  const file = [
    "/play",
    "/host",
    "/",
    ...(loop ? ["/tv", "/setup"] : []),
  ].includes(path)
    ? "/index.html"
    : path;
  if (
    /^\/(assets\/)?[\w-]+\.(js|css|woff2|txt|html)$/.test(file) &&
    existsSync("dist" + file)
  ) {
    const mime: Record<string, string> = {
      html: "text/html",
      js: "application/javascript",
      css: "text/css",
      woff2: "font/woff2",
      txt: "text/plain",
    };
    res.setHeader("Content-Type", mime[file.split(".").at(-1)!]);
    return res.end(readFileSync("dist" + file));
  }
  res.writeHead(404);
  res.end("Не знайдено");
});
const io = new Server(http, {
  maxHttpBufferSize: 256000,
  allowRequest: (req, done) =>
    done(
      null,
      !req.headers.origin ||
        req.headers.origin === "http://" + req.headers.host,
    ),
});
const clients = new Map<Socket, { role: Role; sid: string }>();
function broadcast() {
  const g = game(),
    connected = [...clients.values()]
      .filter((c) => c.sid === g.sessionId)
      .map((c) => c.role);
  for (const [s, c] of clients) {
    if (typeof c.role === "number" && c.sid !== g.sessionId) {
      if (c.sid === state.live.sessionId) {
        if (!s.data.wait) {
          s.data.wait = true;
          s.emit("waiting");
        }
        continue;
      }
      s.emit("switch");
      clients.delete(s);
      continue;
    }
    s.data.wait = false;
    const q = g.pack[g.pos],
      take = c.role === "host" && g.demo && g.take >= 0;
    const info = view(g, c.role);
    s.emit("state", {
      ...info,
      ...(take ? { ...view(g, g.take), tools: info.tools } : {}),
      image:
        c.role === "tv" && q && ![5, 7].includes(q.round)
          ? link(q.image)
          : undefined,
      warning: c.role === "host" ? warning : undefined,
      online: g.players.map((_, i) => connected.includes(i)),
      url: url(),
      tv: [...clients].some(([_, c]) => c.role === "tv"),
      audio: [...clients].some(([s, c]) => c.role === "tv" && s.data.ready),
    });
  }
}
let controller: ReturnType<typeof bots> | undefined;
function syncBots() {
  if (controller?.sid !== game().sessionId) {
    controller?.close();
    controller = game().demo
      ? bots(port, game(), state.host, botSecret)
      : undefined;
  }
  controller?.sync();
}
function commit() {
  if (!["OPEN", "DRAW"].includes(game().phase)) game().race = false;
  persist();
  syncBots();
  broadcast();
}
io.on("connection", (s) => {
  s.on("hello", (a, ack) => {
    if (typeof ack !== "function") return;
    try {
      const g = game();
      let role: Role,
        token = "";
      if (a.bot) check(g.demo && a.bot === botSecret);
      if (g.demo && a.role === "play") {
        const i = state.live.players.findIndex((x) => x.token === a.token);
        if (i >= 0) {
          clients.set(s, { role: i, sid: state.live.sessionId });
          s.data.wait = true;
          s.emit("waiting");
          return ack({ token: a.token });
        }
      }
      if (a.role === "host") {
        if (a.controller) {
          check(g.demo && a.controller === g.sessionId && a.bot === botSecret);
          s.data.controller = a.controller;
        }
        if (capability && a.pair === capability) {
          state.host = id();
          capability = "";
          for (const [other, c] of clients)
            if (c.role === "host") {
              clients.delete(other);
              other.disconnect();
            }
          controller?.close();
          controller = undefined;
        } else check(a.token === state.host, "Відскануйте приватний QR на Mac");
        role = "host";
        token = state.host;
      } else if (a.role === "tv") {
        check(local(s.handshake.address));
        role = "tv";
      } else {
        role = g.players.findIndex((p) => p.token === a.token);
        if (role < 0) {
          check(!clients.has(s), "Ви вже у грі");
          check(!g.demo || a.bot === botSecret, "Триває репетиція");
          check(
            g.phase === "LOBBY" && g.players.length < 7,
            "Місць немає або гра вже почалась",
          );
          const p = join.parse(a.player);
          check(
            !g.players.some(
              (x) => x.name.toLowerCase() === p.name.toLowerCase(),
            ),
            "Таке ім’я вже є",
          );
          role = g.players.length;
          g.players.push({ ...p, team: role < 3 ? 0 : 1, token: id() });
        }
        token = g.players[role].token;
      }
      clients.set(s, { role, sid: g.sessionId });
      ack({ token });
      commit();
    } catch (e) {
      ack({ error: message(e) });
    }
  });
  s.on("audio", (ready) => {
    if (clients.get(s)?.role === "tv") {
      s.data.ready = ready === true;
      broadcast();
    }
  });
  s.on("warning", (msg) => {
    if (clients.get(s)?.role === "tv") {
      warning = msg
        ? "Не вдалося відтворити фрагмент. Перевірте файл і тривалість."
        : "";
      broadcast();
    }
  });
  s.on("editor", (action, data, ack) => {
    if (typeof ack !== "function") return;
    try {
      check(clients.get(s)?.role === "host");
      let pack =
        action === "party"
          ? party
          : action === "demo"
            ? demo
            : action === "template"
              ? template
              : state.draft;
      if (action === "save" || action === "apply") {
        if (action === "apply") {
          const g = game();
          check(
            data?.sessionId === g.sessionId && data?.revision === g.revision,
            "Стан гри змінився. Перевірте вибір раундів і повторіть.",
          );
          pack = packSchema.parse(data.pack);
          check(g.phase === "LOBBY", "Комплект можна змінювати лише в лобі");
          g.pack = playablePack(pack);
          g.temporary = 0;
          g.revision++;
        } else pack = packSchema.parse(data);
        state.draft = pack;
        commit();
      }
      ack({ pack, finales, files: files(), report: pack.map(ready) });
    } catch (e) {
      ack({ error: message(e) });
    }
  });
  s.on("cmd", (raw, ack) => {
    if (typeof ack !== "function") return;
    try {
      const client = clients.get(s);
      check(client);
      const c = envelope.parse(raw),
        g = game();
      check(client.role === "host" || client.sid === g.sessionId);
      if (
        client.role === "host" &&
        ["stop", "sound", "toggleAudio"].includes(c.op)
      ) {
        check(
          c.sessionId === g.sessionId &&
            c.revision === g.revision &&
            c.questionInstanceId === g.questionInstanceId &&
            !g.seen.includes(c.commandId),
        );
        const name = typeof c.value === "number" ? effects[c.value] : undefined;
        const src =
          c.op === "sound" && name
            ? link(files().find((f) => f.split(".")[0] === name))
            : undefined;
        check(c.op !== "sound" || src, "Додайте відповідний файл у media");
        g.seen.push(c.commandId);
        for (const [tv, d] of clients)
          if (d.role === "tv" && c.op === "toggleAudio") tv.emit("toggleAudio");
          else if (d.role === "tv")
            tv.emit(
              "cue",
              src ? { src, duration: 12, offset: 0, effect: true } : null,
            );
      } else if (client.role === "host" && ["switch", "reset"].includes(c.op)) {
        check(
          c.sessionId === g.sessionId &&
            c.revision === g.revision &&
            c.questionInstanceId === g.questionInstanceId,
        );
        check(!g.seen.includes(c.commandId));
        g.seen.push(c.commandId);
        freeze(g);
        g.auto = false;
        g.revision++;
        if (c.op === "switch") {
          if (!["LOBBY", "FINISHED"].includes(g.phase)) g.paused = true;
          state.active = !state.active;
        } else if (g.demo) state.demo = fresh(true);
        else state.live = fresh();
      } else {
        if (s.data.controller)
          check(g.demo && s.data.controller === g.sessionId);
        const role =
          client.role === "host" &&
          g.demo &&
          g.take >= 0 &&
          raw.asPlayer &&
          c.op !== "demo"
            ? g.take
            : client.role;
        act(g, role, c);
        if (c.op === "buzz") {
          for (const [tv, d] of clients)
            if (d.role === "tv" && tv.data.ready) tv.emit("buttonPress");
        }
        if (c.op === "judge") {
          for (const [tv, d] of clients)
            if (d.role === "tv")
              tv.emit("verdictSound", g.phase === "REVEALED" ? "win" : "miss");
        }
        if (s.data.controller) g.step = false;
      }
      if (c.op === "clip") {
        const q = g.pack[g.pos],
          src = link(q.audio);
        warning = src
          ? ""
          : g.demo
            ? "Беззвучний фрагмент"
            : "Немає аудіофайлу";
        for (const [tv, d] of clients)
          if (d.role === "tv")
            tv.emit("cue", { src, duration: g.clip, offset: q.offset || 0 });
      }
      if (c.op === "advance" || c.op === "switch" || c.op === "reset")
        warning = "";
      commit();
      ack({});
    } catch (e) {
      ack({ error: message(e) });
      broadcast();
    }
  });
  s.on("disconnect", () => {
    clients.delete(s);
    broadcast();
  });
});
function message(e: unknown) {
  return e instanceof Error && /^[А-ЯІЇЄҐ]/.test(e.message)
    ? e.message
    : "Перевірте дані";
}
export const botSecret = id();
setInterval(() => {
  const g = game();
  if (revealNextOption(g)) return commit();
  if (g.due && Date.now() >= g.due) {
    act(g, "host", {
      sessionId: g.sessionId,
      revision: g.revision,
      questionInstanceId: g.questionInstanceId,
      commandId: id(),
      op: "timeout",
    });
    commit();
  }
}, 80);
setInterval(() => {
  const g = game();
  if (g.optionDue) {
    g.optionLeft = Math.max(0, g.optionDue - Date.now());
    persist();
  } else if (g.due) {
    g.left = Math.max(0, g.due - Date.now());
    persist();
  }
}, 500);
http.on("error", () => {
  console.error(
    "Не вдалося запустити сервер. Перевірте, чи вільний порт " + port,
  );
  process.exit(1);
});
http.listen(port, () => {
  // A second launch on a busy port must never replace a running game's save.
  persist();
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      freeze(game());
      persist();
      db.close();
      process.exit(0);
    });
  console.log("Налаштування на Mac → http://127.0.0.1:" + port + "/setup");
  syncBots();
});
