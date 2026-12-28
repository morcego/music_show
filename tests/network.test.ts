import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { io, type Socket } from "socket.io-client";
import { id } from "../game.ts";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "node:fs";
test("Сім одночасних запитів та репетиція", { timeout: 15000 }, async (t) => {
  mkdirSync(".cache", { recursive: true });
  const file = ".cache/" + id() + ".sqlite",
    port = 12279;
  const proc = spawn(process.execPath, ["server.ts"], {
    env: { ...process.env, PORT: String(port), DB_FILE: file },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const clients: Socket[] = [];
  t.after(() => {
    clients.forEach((s) => s.close());
    proc.kill();
    rmSync(file, { force: true });
  });
  await once(proc.stdout, "data");
  const db = new DatabaseSync(file);
  const token = JSON.parse(
    String(db.prepare("select data from saves").get()!.data),
  ).host;
  db.close();
  let state: any;
  for (let i = 0; i <= 7; i++) {
    const s = io("http://127.0.0.1:" + port, { forceNew: true });
    clients.push(s);
    if (i === 0) s.on("state", (v) => (state = v));
    await s.emitWithAck(
      "hello",
      i
        ? { player: { name: "І" + i, color: 0, avatar: 1 } }
        : { role: "host", token },
    );
  }
  const cmd = (op: string, value?: unknown, i = 0) =>
    clients[i].emitWithAck("cmd", {
      op,
      value,
      sessionId: state.sessionId,
      revision: state.revision,
      questionInstanceId: state.questionInstanceId,
      commandId: id(),
    });
  const guest = io("http://127.0.0.1:" + port, { forceNew: true });
  clients.push(guest);
  assert(
    (
      await guest.emitWithAck("hello", {
        player: { name: "Зайвий", color: 0, avatar: 0 },
      })
    ).error,
  );
  assert(
    (await guest.emitWithAck("hello", { role: "host", token: id() })).error,
  );
  assert((await clients[1].emitWithAck("editor", "load", null)).error);
  assert(
    (
      await clients[0].emitWithAck("editor", "apply", {
        sessionId: id(),
        revision: 0,
        pack: [],
      })
    ).error,
  );
  assert((await cmd("advance", null, 1)).error);
  assert.equal(state.phase, "LOBBY");
  guest.close();
  clients.pop();
  await cmd("advance");
  await cmd("skip");
  await cmd("open");
  const race = await Promise.all(
    clients.slice(1).map((_, i) => cmd("buzz", null, i + 1)),
  );
  assert.equal(race.filter((a) => !a.error).length, 1);
  await new Promise((r) => setTimeout(r, 80));
  const win = state.winner;
  await cmd("judge", false);
  assert((await cmd("buzz", null, win + 1)).error);
  await cmd("buzz", null, ((win + 1) % 7) + 1);
  await new Promise((r) => setTimeout(r, 80));
  await cmd("judge", true);
  assert((await cmd("judge", true)).error);
  const sid = state.sessionId;
  await cmd("switch");
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(state.online.filter(Boolean).length, 7);
  await cmd("advance");
  await cmd("skip");
  await cmd("open");
  await cmd("demo", ["race"]);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(state.phase, "BUZZED");
  await cmd("demo", ["drop", 4]);
  await new Promise((r) => setTimeout(r, 120));
  assert(!state.online[4]);
  await cmd("demo", ["drop", 4]);
  await new Promise((r) => setTimeout(r, 120));
  assert(state.online[4]);
  await cmd("demo", ["take", 1]);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(state.me, 1);
  await cmd("demo", ["take", 1]);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(state.me, -1);
  await cmd("release");
  await cmd("pause");
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(state.phase, "OPEN");
  assert(state.paused);
  const demoId = state.sessionId;
  await cmd("reset");
  await new Promise((r) => setTimeout(r, 500));
  assert.notEqual(state.sessionId, demoId);
  assert.equal(state.online.filter(Boolean).length, 7);
  assert.equal(state.phase, "LOBBY");
  await cmd("switch");
  assert.equal(state.sessionId, sid);
  assert.equal(state.ranked[0].points, 1);
  assert.equal(state.online.filter(Boolean).length, 7);
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(state.sessionId, sid);
  assert.equal(state.phase, "REVEALED");
  assert(!state.players.some((x: { name: string }) => !x.name.startsWith("І")));
});
