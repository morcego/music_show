import { test } from "node:test";
import assert from "node:assert/strict";
import { party, playablePack, issue } from "../content.ts";
import { act, fresh, id, view, type Role } from "../game.ts";

// Exercise every nonempty selection from the party pack, including games
// without the wager, only a wager, or only drawing with one player.
test("Святкова гра · усі комбінації раундів і розміри груп", () => {
  const rounds = [
    ...new Set(party.filter((q) => !issue(q)).map((q) => q.round)),
  ];
  assert.equal(rounds.length, 5);
  for (let mask = 1; mask < 2 ** rounds.length; mask++) {
    const enabled = rounds.filter((_, i) => mask & (1 << i));
    const pack = playablePack(
      party.map((q) => ({ ...q, roundDisabled: !enabled.includes(q.round) })),
    );
    assert.deepEqual([...new Set(pack.map((q) => q.round))], enabled);
    for (const count of [1, 2, 3, 4, 5, 6, 7, "teams"] as const) {
      const g = fresh(false, pack);
      g.teams = count === "teams";
      const size = count === "teams" ? 7 : count;
      g.players = Array.from({ length: size }, (_, i) => ({
        name: "Гість" + i,
        team: +(i >= 3),
        avatar: i,
        color: i,
        token: id(),
      }));
      function submit(op: string, value?: unknown, r: Role = "host") {
        act(g, r, {
          op,
          value,
          sessionId: g.sessionId,
          revision: g.revision,
          questionInstanceId: g.questionInstanceId,
          commandId: id(),
        });
      }
      submit("advance");
      for (let i = 0; i < pack.length; i++) {
        const q = pack[i];
        const publicState = view(g, "tv");
        assert.equal(g.phase, "READY");
        assert.equal(g.pos, i);
        assert.equal(publicState.stage, enabled.indexOf(q.round) + 1);
        assert.equal(publicState.stageCount, enabled.length);
        assert.equal(publicState.answer, undefined);
        assert(publicState.canOpen);
        submit("open");
        if (q.options) {
          for (let player = 0; player < size; player++) {
            if (g.teams && ![0, 3].includes(player)) continue;
            submit("choice", q.options.indexOf(q.answer), player);
          }
          submit("reveal");
        } else if (q.round === 5) {
          submit(
            "stroke",
            [
              true,
              [
                [0, 0],
                [0.5, 0.5],
              ],
            ],
            g.artist,
          );
          const guesser = g.players.findIndex(
            (x, n) =>
              n !== g.artist &&
              (!g.teams || x.team === g.players[g.artist].team),
          );
          if (guesser >= 0) {
            submit("buzz", null, guesser);
            submit("judge", true);
          } else submit("reveal");
        } else if (q.round === 7) {
          submit("wager", 0, 0);
          submit("answers");
          submit("lock");
          submit("reveal");
        } else {
          submit("buzz", null, 0);
          submit("judge", 2);
        }
        assert.equal(g.phase, "REVEALED");
        submit("advance");
        if (pack[i + 1]?.round !== q.round) {
          assert.equal(g.phase, "STANDINGS");
          submit("advance");
        }
      }
      assert.equal(g.phase, "FINISHED");
      assert.equal(view(g, "tv").ranked.length, g.teams ? 2 : size);
    }
  }
});
