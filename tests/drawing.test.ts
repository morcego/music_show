import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { issue, packSchema, ready } from "../content.ts";
import { act, fresh, id, eligible, view, type Role } from "../game.ts";

const load = (name: string) =>
  packSchema.parse(JSON.parse(readFileSync("packs/" + name + ".json", "utf8")));
const bank = load("drawing-bank");
const party = load("party").filter((q) => !issue(q));

test("Третій етап має 14 пісень без повторів і 16 запасних", () => {
  assert.equal(bank.length, 30);
  assert.equal(new Set(bank.map((q) => q.answer)).size, 30);
  for (const q of bank) {
    assert.equal(q.round, 5);
    assert.ok(q.artist);
    assert.equal(ready(q), "Готово");
    assert.ok(!party.slice(0, 20).some((p) => p.answer === q.answer));
  }
  assert.deepEqual(party.slice(20, 34), bank.slice(0, 14));
});

for (const teams of [false, true]) {
  test("Два кола малювання, команди: " + teams, () => {
    const g = fresh(false, party);
    g.teams = teams;
    for (let i = 0; i < 7; i++)
      g.players.push({
        name: "І" + i,
        color: i,
        avatar: i,
        token: id(),
        team: +(i >= 3),
      });
    const run = (op: string, value?: unknown, role: Role = "host") =>
      act(g, role, {
        op,
        value,
        sessionId: g.sessionId,
        revision: g.revision,
        questionInstanceId: g.questionInstanceId,
        commandId: id(),
      });
    run("advance");
    run("skip", true);
    run("skip", true);
    for (let i = 0; i < 14; i++) {
      if (i) run("advance");
      assert.equal(view(g, "tv").stage, 3);
      assert.equal(g.left, 60000);
      assert.equal(view(g, "tv").answer, undefined);
      assert.equal(
        view(g, g.artist).answer,
        bank[i].answer + " · " + bank[i].artist,
      );
      if (teams) assert.equal(g.players[g.artist].team, i % 2);
      else assert.equal(g.artist, i % 7);
      run("open");
      assert.throws(() => run("buzz", null, g.artist));
      for (let j = 0; j < 7; j++) {
        if (j === g.artist) continue;
        assert.equal(view(g, j).answer, undefined);
        assert.equal(eligible(g, j), !teams || g.players[j].team === i % 2);
      }
      const guesser = g.players.findIndex((_, j) => eligible(g, j));
      run("buzz", null, guesser);
      const before = { ...g.points };
      run("judge", true);
      const k = teams ? "t" + (i % 2) : String(guesser);
      assert.equal(g.points[k], (before[k] ?? 0) + 2);
      if (!teams) assert.equal(g.points[g.artist], (before[g.artist] ?? 0) + 1);
    }
    if (teams) assert.deepEqual(g.points, { t0: 14, t1: 14 });
    else
      assert.equal(
        Object.values(g.points).reduce((a, b) => a + b, 0),
        42,
      );
  });
}
