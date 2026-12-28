import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { issue, packSchema, ready } from "../content.ts";
import { act, fresh, id, view, type Role } from "../game.ts";

const load = (name: string) =>
  packSchema.parse(JSON.parse(readFileSync("packs/" + name + ".json", "utf8")));
const bank = load("plain-language-bank");
const party = load("party").filter((q) => !issue(q));

test("Святковий комплект і резерв текстових загадок", () => {
  assert.equal(bank.length, 30);
  assert.equal(new Set(bank.map((q) => q.answer)).size, bank.length);
  for (const q of bank) {
    assert.equal(q.round, 3);
    assert.equal(ready(q), "Готово");
  }
  assert.deepEqual(party.slice(0, 20), [
    ...load("music-facts").slice(0, 8),
    ...bank.slice(0, 12),
  ]);
});

for (const teams of [false, true]) {
  test("Другий етап, блокування та часткові бали, команди: " + teams, () => {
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
    if (g.phase === "STANDINGS") run("advance");
    assert.equal(view(g, "tv").stage, 2);
    assert.equal(view(g, "tv").stageCount, 5);
    assert.equal(view(g, "tv").text, bank[0].text);
    assert.equal(view(g, 0).answer, undefined);
    assert.equal(view(g, "tv").answer, undefined);
    run("open");
    run("buzz", null, 0);
    run("judge", false);
    assert.throws(() => run("buzz", null, teams ? 1 : 0));
    run("buzz", null, 3);
    assert.throws(() => run("judge", 3));
    run("judge", 2);
    assert.equal(view(g, "tv").answer, "Barbie Girl · Aqua");
    assert.throws(() => run("judge", 2));
    run("advance");
    run("open");
    run("buzz", null, 3);
    run("judge", 1);
    assert.equal(g.points[teams ? "t1" : "3"], 3);
  });
}
