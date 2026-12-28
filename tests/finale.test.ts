import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { finales, packSchema, issue, ready } from "../content.ts";
import { fresh, view, act, id, type Role } from "../game.ts";

test("Святкова гра має один фінал і три варіанти для заміни", () => {
  const party = packSchema
    .parse(JSON.parse(readFileSync("packs/party.json", "utf8")))
    .filter((q) => !issue(q));
  assert.equal(party.length, 47);
  assert.deepEqual(
    party.filter((q) => q.round === 7),
    [finales[0]],
  );
  assert.deepEqual(party.at(-1), finales[0]);
  assert.equal(finales.length, 4);
  assert.equal(new Set(finales.map((q) => q.category)).size, 4);
  for (const q of finales) {
    assert.equal(ready(q), "Готово");
    assert.equal(q.round, 7);
    assert.ok(q.category);
    assert.equal(new URL(q.source!).protocol, "https:");
  }
});

for (const teams of [false, true])
  test("У фіналі приховано питання і ставки, команди: " + teams, () => {
    const g = fresh(false, [finales[0]]);
    g.teams = teams;
    for (let i = 0; i < 7; i++)
      g.players.push({
        name: "Гість" + i,
        team: +(i >= 3),
        color: i,
        avatar: i,
        token: id(),
      });
    const a = teams ? "t0" : "0",
      b = teams ? "t1" : "3";
    g.points = { [a]: 5, [b]: 7 };
    const cmd = (op: string, value?: unknown, r: Role = "host") =>
      act(g, r, {
        op,
        value,
        sessionId: g.sessionId,
        revision: g.revision,
        questionInstanceId: g.questionInstanceId,
        commandId: id(),
      });
    cmd("advance");
    assert.equal(view(g, "tv").text, finales[0].category);
    cmd("open");
    cmd("wager", 5, 0);
    cmd("wager", 2, 3);
    cmd("lock");
    for (const r of ["tv", 1] as const) {
      const v = view(g, r);
      assert.equal(v.text, finales[0].category);
      assert.equal(v.answer, undefined);
      assert.equal(v.bet, undefined);
      assert.deepEqual(v.results, []);
    }
    cmd("answers");
    assert.equal(g.left, 45000);
    assert.equal(view(g, 3).text, finales[0].text);
    cmd("answer", finales[0].answer, 0);
    cmd("answer", "ABBA", 3);
    cmd("lock");
    assert.deepEqual(view(g, "tv").answers, {});
    cmd("verdict", [a, true]);
    cmd("verdict", [b, false]);
    cmd("reveal");
    assert.equal(view(g, "tv").answer, finales[0].answer);
    assert.deepEqual(g.points, { [a]: 10, [b]: 5 });
    assert.throws(() => cmd("reveal"));
  });
