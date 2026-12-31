import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const folder = join(root, ".cache/apple-music");
const normalize = s => (s ?? "").normalize("NFKC").toLowerCase()
  .replace(/[’‘ʼ'`]/gu, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const key = (artist, title) => JSON.stringify([normalize(artist), normalize(title)]);

// Only translate titles for a known artist. Preserve live, remix and other versions.
const artists = new Map([
  ["скрябін", "skryabin"], ["океан ельзи", "okean elzy"],
  ["воплі відоплясова", "vopli vidopliasova"], ["руслана", "ruslana"],
  ["вєрка сердючка", "verka serduchka"], ["софія ротару", "sofiya rotaru"],
  ["потап і настя", "potap nastya"], ["потап и настя", "potap nastya"]
]);
const translated = new Map([
  ["vopli vidopliasova", ["весна", "spring"]],
  ["kazka", ["плакала", "cry"]],
  ["ruslana", ["дикі танці", "wild dances"]]
]);

function canonicalArtist(name) {
  const a = normalize(name);
  return artists.get(a) ?? a;
}

function canonicalTitle(artist, name) {
  const title = normalize(name);
  const pair = translated.get(artist);
  return pair?.includes(title) ? pair[0] : title;
}

function alternateKey(artist, title) {
  const a = canonicalArtist(artist);
  const base = title?.replace(/\s*[([](?:remastered(?: \d{4})?|radio edit)[)\]]$/iu, "");
  return key(a, canonicalTitle(a, base));
}

export function tracksFrom({ ids, titles, artists, lengths, local }) {
  if ([titles, artists, lengths].some(column => column.length !== ids.length))
    throw Error("Inconsistent Music metadata. Retry the scan.");
  const files = new Set(local);
  return ids.map((id, i) => ({
    id, title: titles[i] ?? "", artist: artists[i] ?? "", seconds: lengths[i],
    download: files.has(id) ? "location reported" : "unknown"
  })).sort((a,b) => Number(files.has(b.id)) - Number(files.has(a.id)));
}

export function search(tracks, artist, title) {
  const a = normalize(artist), t = normalize(title);
  if (!a && !t) throw Error("Provide an artist or title.");
  return tracks.filter(row => {
    const artistName = canonicalArtist(row.artist);
    return (normalize(row.artist).includes(a) || artistName.includes(canonicalArtist(a))) &&
      (normalize(row.title).includes(t) ||
       canonicalTitle(artistName, row.title) === canonicalTitle(artistName, t));
  });
}

export function match(packs, tracks, previous = {}) {
  const index = new Map(), alternatives = new Map(), cache = {}, rows = [];
  for (const track of tracks) {
    if (!/^[0-9a-f]{16}$/i.test(track.id)) continue;
    for (const [table, makeKey] of [[index, key], [alternatives, alternateKey]]) {
      const k = makeKey(track.artist, track.title);
      if (!table.has(k)) table.set(k, new Map());
      table.get(k).set(track.id, track);
    }
  }
  for (const [pack, questions] of Object.entries(packs)) {
    questions.forEach((q, i) => {
      if (![2,3,4,5,8].includes(q.round)) return;
      const artist = q.artist || (q.round === 8 ? q.text : "") || "";
      const title = q.originalTitle || q.answer || "";
      const row = { pack, question: i + 1, round: q.round, artist, title };
      rows.push(row);
      if (!normalize(artist) || !normalize(title)) {
        row.status = "incomplete";
        return;
      }
      const k = key(artist, title);
      const matches = index.get(k) ?? alternatives.get(alternateKey(artist, title));
      const candidates = [...(matches?.values() ?? [])];
      const local = candidates.filter(t => t.download === "location reported");
      const pool = local.length ? local : candidates;
      const chosen = pool.length === 1 ? pool[0] : pool.find(t => t.id === previous[k]);
      if (chosen) {
        row.status = "matched";
        row.id = cache[k] = chosen.id;
        row.download = chosen.download;
      } else if (pool.length) {
        row.status = "ambiguous";
        row.candidates = pool.map(t => t.id);
      } else row.status = tracks.length ? "missing" : "library-empty";
    });
  }
  return { rows, cache };
}

function save(name, value) {
  const path = join(folder, name);
  const temp = path + "." + process.pid;
  writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", {mode: 0o600, flag: "wx"});
  renameSync(temp, path);
}

export function report(tracks) {
  const dir = join(root, "packs");
  const packs = {};
  for (const file of readdirSync(dir).filter(f => f.endsWith(".json")).sort())
    packs[file] = JSON.parse(readFileSync(join(dir, file), "utf8"));
  mkdirSync(folder, {recursive: true, mode: 0o700});
  let previous = {};
  try {
    previous = JSON.parse(readFileSync(join(folder, "ids.json"), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const { rows, cache } = match(packs, tracks, previous);
  const counts = { matched: 0, missing: 0, ambiguous: 0, incomplete: 0, "library-empty": 0 };
  for (const row of rows) counts[row.status]++;
  const summary = { libraryTracks: tracks.length, packs: Object.keys(packs).length, counts };
  save("report.json", {generated: new Date().toISOString(), ...summary, rows});
  if (tracks.length) save("ids.json", cache);
  console.log(summary);
  console.log("Report saved in .cache/apple-music/report.json");
  if (!tracks.length) console.warn("Music returned no tracks. Matches cannot be checked. Previous cache preserved.");
}
