import { test } from "node:test";
import assert from "node:assert/strict";
import { id, act, fresh, view, type Role } from "../game.ts";
for (const teams of [false, true])
  test("Перший хід, блокування, бали " + teams, () => {
    const g = fresh(false, [{ round: 2, text: "Хто?", answer: "Ключ" }]);
    g.teams = teams;
    for (let i = 0; i < 7; i++)
      g.players.push({
        name: "І" + i,
        color: i,
        avatar: i,
        token: id(),
        team: +(i >= 3),
      });
    const cmd = (op: string, value?: unknown) => ({
      op,
      value,
      sessionId: g.sessionId,
      revision: g.revision,
      questionInstanceId: g.questionInstanceId,
      commandId: id(),
    });
    const run = (op: string, value?: unknown, r: Role = "host") =>
      act(g, r, cmd(op, value));
    run("advance");
    run("open");
    assert(!view(g, 1).answer);
    assert(!view(g, "tv").answer);
    const stale = cmd("buzz");
    act(g, 0, stale);
    assert.throws(() => act(g, 1, stale));
    run("judge", false);
    assert.throws(() => run("buzz", null, teams ? 1 : 0));
    run("buzz", null, 3);
    run("judge", true);
    assert.throws(() => run("judge", true));
    assert.equal(g.points[teams ? "t1" : "3"], 1);
    run("undo");
    assert.equal(g.points[teams ? "t1" : "3"], 0);
  });
