import { revealNextOption } from "../game.ts";
import { showChoices } from "./options.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { id, act, fresh, view, type Role } from "../game.ts";
import { demo, template, issue, packSchema } from "../content.ts";
function session(round: number, teams = false) {
  const g = fresh(
    false,
    demo.filter((x) => x.round === round),
  );
  g.teams = teams;
  for (let i = 0; i < 7; i++)
    g.players.push({
      name: "І" + i,
      color: i,
      avatar: i,
      token: id(),
      team: +(i >= 3),
    });
  function cmd(op: string, value?: unknown, r: Role = "host") {
    act(g, r, {
      op,
      value,
      sessionId: g.sessionId,
      revision: g.revision,
      questionInstanceId: g.questionInstanceId,
      commandId: id(),
    });
  }
  return {
    g,
    cmd,
    start() {
      cmd("advance");
      cmd("open");
      if (g.phase === "OPTIONS") showChoices(g);
    },
  };
}
test("Комплекти та порожні місця", () => {
  assert.equal(template.length, 55);
  assert.equal(template.filter((q) => !issue(q)).length, 0);
  assert.equal(packSchema.parse(demo).filter((q) => !issue(q)).length, 8);
});
test("Ставки, капітани, конфіденційність, пропуск та розрахунок", () => {
  const { g, cmd, start } = session(7, true);
  g.points = { t0: 4, t1: 4 };
  start();
  assert(!view(g, "tv").text.includes("барабан"));
  assert.throws(() => cmd("wager", -1, 0));
  assert.throws(() => cmd("wager", 5, 0));
  assert.throws(() => cmd("wager", 2, 1));
  cmd("wager", 2, 0);
  cmd("wager", 3, 3);
  assert.equal(view(g, 1).bet, undefined);
  assert.equal(view(g, "tv").bet, undefined);
  assert.throws(() => cmd("wager", 3, 0));
  cmd("answers");
  cmd("answer", "А", 0);
  assert.deepEqual(view(g, "tv").answers, {});
  cmd("lock");
  assert.throws(() => cmd("reveal"));
  cmd("verdict", ["t0", true]);
  cmd("reveal");
  assert.deepEqual(g.points, { t0: 6, t1: 1 });
  assert.throws(() => cmd("reveal"));
  cmd("undo");
  assert.deepEqual(g.points, { t0: 4, t1: 4 });
  assert.deepEqual(
    view(g, 3).ranked.map((x) => x.rank),
    [1, 1],
  );
});
test("Анонімне голосування і ротація", () => {
  const { g, cmd, start } = session(6, true);
  start();
  assert.throws(() => cmd("vote", 1, 1));
  assert.throws(() => cmd("vote", 6, 3));
  cmd("vote", 5, 3);
  cmd("vote", 4, 4);
  cmd("vote", 4, 5);
  assert.equal(view(g, 4).vote, 4);
  assert(!("votes" in view(g, "host")));
  assert.throws(() => cmd("vote", 1, 3));
  cmd("reveal");
  assert.equal(g.points.t0, 4.3);
  cmd("advance");
  assert.equal(g.artist, 3);
  cmd("open");
  cmd("reveal");
  assert(!g.points.t1);
});
test("Малювання, пауза, бали за малюнок", () => {
  const { g, cmd, start } = session(5);
  start();
  assert(!view(g, "tv").answer);
  assert(view(g, 0).answer);
  assert(!view(g, 1).answer);
  assert.throws(() => cmd("buzz", null, 0));
  assert.throws(() => cmd("stroke", [true, [[1, 2]]], 0));
  cmd(
    "stroke",
    [
      true,
      [
        [0, 0],
        [1, 1],
      ],
    ],
    0,
  );
  cmd("pause");
  assert.equal(g.due, 0);
  const copy = JSON.parse(JSON.stringify(g));
  assert.deepEqual(view(copy, 0).strokes, g.strokes);
  cmd("pause");
  cmd("buzz", null, 4);
  cmd("judge", true);
  assert.deepEqual(g.points, { 0: 1, 4: 2 });
});
test("Тимчасові команди та особистий рахунок", () => {
  const { g, cmd, start } = session(1);
  cmd("temporary");
  start();
  cmd("buzz", null, 1);
  cmd("judge", 0);
  assert.throws(() => cmd("judge", 0));
  cmd("advance");
  assert.deepEqual(g.points, { 0: 1, 1: 1, 2: 1 });
  assert.equal(view(g, 0).teams, false);
});
test("Джокер, апеляція та різні реєстри", () => {
  const { g, cmd } = session(2);
  cmd("rules", "joker");
  cmd("rules", "appeal");
  cmd("advance");
  cmd("joker", null, 0);
  cmd("open");
  cmd("buzz", null, 0);
  cmd("judge", true);
  cmd("appeal", null, 1);
  assert.deepEqual(view(g, "host").flags, [1]);
  assert.deepEqual(view(g, 0).flags, []);
  cmd("advance");
  cmd("mode", true);
  assert.equal(view(g, 0).rows[0].points, 0);
  cmd("mode", false);
  assert.equal(view(g, 0).rows[0].points, 2);
});
test("Застарілі команди, вичерпане коло та повторне відкриття", () => {
  const { g, cmd, start } = session(2, true);
  start();
  const action = {
    sessionId: g.sessionId,
    revision: g.revision,
    questionInstanceId: g.questionInstanceId,
    commandId: id(),
    op: "buzz",
  };
  assert.throws(() => act(g, 0, { ...action, sessionId: id() }));
  assert.throws(() => act(g, 0, { ...action, questionInstanceId: id() }));
  assert.throws(() => cmd("judge", true, 1));
  cmd("buzz", null, 0);
  cmd("release");
  assert.throws(() => act(g, 1, action));
  cmd("buzz", null, 2);
  cmd("judge", false);
  cmd("buzz", null, 6);
  cmd("judge", false);
  assert.equal(g.phase, "LOCKED");
  assert(!view(g, "host").canOpen);
  assert.throws(() => cmd("open"));
  cmd("reveal");
  assert.deepEqual(g.points, {});
});
test("Відлік, пропуск, повтор і відсутність дубльованих балів", () => {
  const { g, cmd, start } = session(5);
  g.demo = true;
  g.pack = [demo[1], demo[4]];
  start();
  g.due = Date.now() - 1;
  assert.throws(() => cmd("buzz", null, 1));
  cmd("timeout");
  assert.equal(g.phase, "LOCKED");
  cmd("open");
  cmd("skip");
  assert.equal(g.left, 60000);
  cmd("open");
  cmd("buzz", null, 2);
  cmd("judge", true);
  cmd("repeat");
  cmd("open");
  cmd("buzz", null, 2);
  cmd("judge", true);
  assert.deepEqual(g.points, { 0: 1, 2: 2 });
});
test("Тривалість фрагмента та частковий бал", () => {
  for (const seconds of [1, 3, 5]) {
    const { g, cmd, start } = session(2);
    g.pack = [{ ...demo[1], decrease: true }];
    start();
    cmd("clip", seconds);
    cmd("buzz", null, 0);
    cmd("judge", true);
    assert.equal(g.points[0], (7 - seconds) / 2);
  }
  const { g, cmd, start } = session(4);
  start();
  cmd("buzz", null, 0);
  cmd("judge", 2);
  assert.equal(g.points[0], 2);
});
test("Художник може малювати наодинці, але не може відповідати", () => {
  const { g, cmd } = session(5);
  g.players.length = 1;
  cmd("advance");
  assert.equal(view(g, "host").canOpen, true);
  cmd("open");
  cmd(
    "stroke",
    [
      true,
      [
        [0.1, 0.2],
        [0.4, 0.7],
      ],
    ],
    0,
  );
  assert.equal(view(g, "tv").strokes[0].length, 2);
  assert.throws(() => cmd("buzz", null, 0));
});
test("Вимкнені раунди не потрапляють у гру, порожню гру заборонено", async () => {
  const { playablePack, packSchema } = await import("../content.ts");
  const draft = packSchema.parse(
    demo.map((q) => ({ ...q, roundDisabled: q.round !== 6 })),
  );
  assert.deepEqual(
    playablePack(draft).map((q) => q.round),
    [6, 6],
  );
  assert.equal(draft.length, 8);
  assert.throws(() =>
    playablePack(draft.map((q) => ({ ...q, roundDisabled: true }))),
  );
  assert.throws(() => playablePack([demo[7], demo[0]]));
});
test("Лише пульт бачить індивідуальні відповіді й результат", () => {
  const { g, cmd } = session(1, true);
  cmd("advance");
  assert.throws(() => cmd("open", 4));
  cmd("open", 15);
  showChoices(g);
  assert.equal(g.duration, 15000);
  assert.throws(() => cmd("choice", 0, 0));
  cmd("buzz", null, 4);
  assert.throws(() => cmd("buzz", null, 0));
  assert.throws(() => cmd("judge", 1, 4));
  assert.throws(() => cmd("judge", true));
  assert.throws(() => cmd("reveal"));
  assert.equal(g.due, 0);
  cmd("judge", 1);
  assert.throws(() => cmd("buzz", null, 3));
  assert(g.due > 0);
  assert.equal(view(g, "tv").answer, undefined);
  assert.equal(view(g, 0).correctOption, undefined);
  cmd("buzz", null, 0);
  cmd("judge", 0);
  assert(!view(g, "tv").choiceReport);
  assert(!view(g, 0).choiceReport);
  assert.deepEqual(
    view(g, "host").choiceReport?.map((x) => x.correct),
    [true, false],
  );
  assert.throws(() => cmd("reveal"));
  assert.deepEqual(
    view(g, "host").choiceReport?.map((x) => x.delta),
    [1, 0],
  );
});
test("Показ варіантів, пауза, пропуск і повторне відкриття", () => {
  const { g, cmd } = session(1);
  cmd("advance");
  assert.throws(() => cmd("reveal"));
  cmd("open", 5);
  for (let i = 1; i < 4; i++) {
    for (const role of ["tv", 0, "host"] as const) {
      const v = view(g, role);
      assert.deepEqual(v.options, g.pack[0].options!.slice(0, i));
      assert.equal(v.running, false);
      assert.equal(v.left, 5000);
    }
    assert.throws(() => cmd("buzz", null, 0));
    assert.throws(() => cmd("reveal"));
    assert(!revealNextOption(g, g.optionDue - 1));
    cmd("pause");
    assert(!revealNextOption(g, Date.now() + 10000));
    cmd("pause");
    assert(revealNextOption(g, g.optionDue));
  }
  assert.equal(g.phase, "OPEN");
  assert.equal(g.left, 5000);
  cmd("lock");
  cmd("open");
  assert.equal(g.phase, "OPEN");
  const other = session(1);
  other.cmd("advance");
  other.cmd("open");
  other.cmd("skip");
  assert(!revealNextOption(other.g, Date.now() + 10000));
});
test("Після помилки на малюнку право відповіді переходить суперникам", () => {
  const { g, cmd, start } = session(5, true);
  start();
  assert.throws(() => cmd("buzz", null, 3));
  cmd("buzz", null, 2);
  const left = g.left;
  cmd("judge", false);
  assert.equal(g.phase, "DRAW");
  assert.equal(g.left, left);
  for (let i = 0; i < 7; i++) assert.equal(view(g, i).allowed, i >= 3);
  assert.throws(() => cmd("buzz", null, 1));
  cmd("buzz", null, 4);
  cmd("judge", true);
  assert.deepEqual(g.points, { t1: 2 });
});
