import { showChoices } from "./options.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { issue, packSchema, ready, template } from "../content.ts";
import { act, fresh, id, view, type Role } from "../game.ts";

const load = (name: string) =>
  packSchema.parse(JSON.parse(readFileSync("packs/" + name + ".json", "utf8")));
const bank = load("music-facts-bank");
const party = load("music-facts");

test("Комплект містить 8 основних питань і шаблон наступних раундів", () => {
  assert.deepEqual(
    party.filter((q) => !issue(q)),
    bank.slice(0, 8),
  );
  assert.deepEqual(party.slice(8), template.slice(8));
  assert.equal(bank.length, 24);
  assert.equal(new Set(bank.map((q) => q.text)).size, bank.length);
  for (const q of bank) {
    assert.equal(q.round, 1);
    assert.equal(ready(q), "Готово");
    assert.equal(new URL(q.source!).protocol, "https:");
  }
});

for (const teams of [false, true]) {
  test("Нарахування балів за всі 24 питання, команди: " + teams, () => {
    const g = fresh(false, bank);
    g.teams = teams;
    for (let i = 0; i < 7; i++)
      g.players.push({
        name: "І" + i,
        color: i,
        avatar: i,
        token: id(),
        team: +(i >= 3),
      });
    const run = (op: string, value?: number, role: Role = "host") =>
      act(g, role, {
        op,
        value,
        sessionId: g.sessionId,
        revision: g.revision,
        questionInstanceId: g.questionInstanceId,
        commandId: id(),
      });
    for (const [i, q] of bank.entries()) {
      run("advance");
      run("open");
      showChoices(g);
      assert.deepEqual(view(g, 0).options, q.options);
      const correct = q.options!.indexOf(q.answer);
      run("buzz", undefined, 3);
      run("judge", (correct + 1) % 4);
      assert.throws(() => run("buzz", undefined, teams ? 4 : 3));
      run("buzz", undefined, 0);
      run("judge", correct);
      assert.equal(view(g, "host").amount, 2);
      assert.equal(g.points[teams ? "t0" : "0"], i + 1);
      assert.equal(g.points[teams ? "t1" : "3"] ?? 0, 0);
    }
  });
}
