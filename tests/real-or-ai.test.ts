import { showChoices } from "./options.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { packSchema, issue, ready } from "../content.ts";
import { fresh, view, act, id, type Role } from "../game.ts";

const load = (name: string) =>
  packSchema.parse(JSON.parse(readFileSync("packs/" + name + ".json", "utf8")));
const bank = load("real-or-ai-bank");
const party = load("party").filter((q) => !issue(q));

test("Справжня пісня · 12 завдань і 4 запасні", () => {
  assert.equal(bank.length, 16);
  assert.deepEqual(party.slice(34, 46), bank.slice(0, 12));
  assert.equal(new Set(bank.map((q) => q.text)).size, 16);
  for (const q of bank) {
    assert.equal(q.round, 8);
    assert.equal(ready(q), "Готово");
    assert.equal(new URL(q.source!).protocol, "https:");
    assert.ok(issue({ ...q, options: undefined }));
    assert.ok(issue({ ...q, source: undefined }));
  }
  assert.ok(!packSchema.safeParse([{ ...bank[11], round: 1 }]).success);
});

for (const teams of [false, true])
  test("Справжня пісня · одна спроба, таймер і бали, команди: " + teams, () => {
    const g = fresh(false, party);
    g.teams = teams;
    for (let i = 0; i < 7; i++)
      g.players.push({
        name: "Гість" + i,
        team: +(i >= 3),
        token: id(),
        color: i,
        avatar: i,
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
    for (let i = 0; i < 3; i++) run("skip", true);
    for (const [i, q] of bank.slice(0, 12).entries()) {
      if (i) run("advance");
      assert.equal(view(g, "tv").stage, 4);
      assert.equal(g.left, 20000);
      assert.deepEqual(view(g, 0).options, []);
      assert.equal(view(g, 0).answer, undefined);
      assert.equal(view(g, "tv").answer, undefined);
      assert.ok(view(g, "host").answer?.includes(q.answer));
      run("open");
      showChoices(g);
      assert.deepEqual(view(g, 0).options, q.options);
      const correct = q.options!.indexOf(q.answer);
      run("buzz", null, 3);
      run("judge", (correct + 1) % 4);
      assert.throws(() => run("buzz", null, teams ? 4 : 3));
      run("buzz", null, 0);
      run("judge", correct);
      assert.equal(view(g, "host").amount, 2);
      assert.equal(
        view(g, "tv").answer,
        [q.answer, q.originalTitle].filter(Boolean).join(" · "),
      );
      assert.equal(g.points[teams ? "t0" : "0"], 2 * (i + 1));
      assert.equal(g.points[teams ? "t1" : "3"] ?? 0, 0);
    }
  });
