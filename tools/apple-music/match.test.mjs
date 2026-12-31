import test from "node:test";
import assert from "node:assert/strict";
import { match, search, tracksFrom } from "./match.mjs";

const ids = ["1111111111111111", "2222222222222222"];
const tracks = tracksFrom({
  ids, titles: ["It’s Here!", "It's Here"], artists: ["АБВ", "абв"],
  lengths: [70, 80], local: [ids[1]]
});
const packs = { sample: [
  { round: 8, text: "АБВ", answer: "translation", originalTitle: "It's Here" },
  { round: 3, artist: "АБВ", answer: "It's Here (Live)" },
  { round: 2, answer: "It's Here" },
  { round: 1, answer: "trivia" }
] };

test("search filters both fields and prefers a reported location", () => {
  assert.deepEqual(search(tracks, "аб", "here").map(t => t.id), [...ids].reverse());
  assert.deepEqual(search(tracks, "д", "here"), []);
});

test("translated titles, missing versions, incomplete questions and trivia", () => {
  const { rows } = match(packs, tracks);
  assert.deepEqual(rows.map(r => r.status), ["matched", "missing", "incomplete"]);
  assert.equal(rows[0].id, ids[1]);
  assert.equal(match(packs, []).rows[0].status, "library-empty");
});

test("duplicates require a validated cache entry or a unique local preference", () => {
  const duplicates = tracks.map(t => ({...t, download: "unknown"}));
  assert.equal(match(packs, duplicates).rows[0].status, "ambiguous");
  const { cache } = match(packs, tracks);
  assert.equal(match(packs, duplicates, cache).rows[0].id, ids[1]);
  assert.equal(match(packs, [duplicates[1]], cache).rows[0].id, ids[0]);
});
