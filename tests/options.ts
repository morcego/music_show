import assert from "node:assert/strict";
import { revealNextOption, type Game } from "../game.ts";
export function showChoices(g: Game) {
  for (let i = 0; i < 3; i++)
    assert.equal(revealNextOption(g, g.optionDue), true);
  assert.equal(g.phase, "OPEN");
}
