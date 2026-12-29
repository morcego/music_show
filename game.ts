import { randomUUID } from "node:crypto";
import { z } from "zod";
export const id = () => String(randomUUID());
export const nick = z.string().trim().min(1).max(14);
export const index = z.number().int().min(0).max(6);
export const join = z.object({ name: nick, color: index, avatar: index });
export const envelope = z.object({
  sessionId: z.uuid(),
  questionInstanceId: z.uuid(),
  revision: z.int(),
  commandId: z.uuid(),
  op: z.string().max(20),
  value: z.unknown().optional(),
});
export type Command = z.infer<typeof envelope>;
export type Role = "host" | "tv" | number;
type Player = z.infer<typeof join> & { team: number; token: string };
import { demo as demoPack, type Question } from "./content.ts";
export const point = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);
type Line = z.infer<typeof point>[];
export const timed = ["OPEN", "DRAW", "VOTE", "WAGER", "ANSWER"];
export const jokes = [
  "Реакція блискавки",
  "Сміливість понад усе",
  "Зірка сцени",
  "Майстер тиші",
];
type Scores = Record<string, number>;
export function fresh(demo = false, pack: Question[] = demoPack) {
  return {
    artist: -1,
    strokes: [] as Line[],
    votes: {} as Scores,
    choices: {} as Scores,
    bets: {} as Scores,
    answers: {} as Record<string, string>,
    verdict: {} as Record<string, boolean>,
    mean: 0,
    clip: 1,
    base: {} as Scores,
    attempts: [] as {
      i: number;
      ms: number;
      correct: boolean;
      miss: boolean;
    }[],
    performances: [] as { i: number; mean: number }[],
    jokes: [...jokes],
    temporary: 0,
    timerMusic: true,
    jokers: false,
    appeals: false,
    used: [] as string[],
    double: [] as string[],
    flags: [] as number[],
    sessionId: id(),
    questionInstanceId: id(),
    revision: 0,
    seen: [] as string[],
    demo,
    pack,
    pos: -1,
    phase: "LOBBY",
    teams: false,
    groups: ["Неон", "Диско"],
    players: [] as Player[],
    points: {} as Scores,
    events: [] as {
      key: string;
      delta: number;
      batch: string;
      undo?: boolean;
    }[],
    winner: -1,
    blocked: [] as string[],
    due: 0,
    optionCount: 0,
    optionDue: 0,
    optionLeft: 0,
    left: 30000,
    duration: 30000,
    paused: false,
    auto: false,
    speed: 1,
    offline: [] as number[],
    take: -1,
    forced: false,
    step: false,
    race: false,
  };
}
export type Game = ReturnType<typeof fresh>;
export function check(
  ok: unknown,
  msg = "Ця дія зараз недоступна",
): asserts ok {
  if (!ok) throw Error(msg);
}
export const team = (g: Game) => g.teams || !!g.temporary;
export const key = (g: Game, i: number) =>
  team(g) ? "t" + g.players[i].team : String(i);
export const eligible = (g: Game, i: number) =>
  !g.blocked.includes(key(g, i)) &&
  (g.pack[g.pos]?.round !== 5 ||
    (i !== g.artist &&
      (!team(g) ||
        key(g, i) === key(g, g.artist) ||
        g.blocked.includes(key(g, g.artist)))));
export const captain = (g: Game, i: number) =>
  g.players.findIndex((_, j) => key(g, j) === key(g, i)) === i;
// A lone artist can practice without gaining permission to buzz.
const canOpen = (g: Game) =>
  (g.pack[g.pos]?.round === 5 && g.players.length === 1 && g.artist === 0) ||
  g.players.some((_, i) => eligible(g, i));
const openPhase = (g: Game) =>
  (({ 5: "DRAW", 6: "VOTE", 7: "WAGER" }) as Record<number, string>)[
    g.pack[g.pos].round
  ] || "OPEN";
const isChoice = (n?: number) => n === 1 || n === 8;
const defaultTime = (n: number) => (n === 5 ? 60000 : n === 8 ? 20000 : 30000);
export function price(g: Game) {
  const q = g.pack[g.pos];
  if (q?.round === 5 || q?.round === 8) return 2;
  if (q?.round === 2 && q.decrease)
    return g.clip === 1 ? 3 : g.clip === 3 ? 2 : 1;
  return 1;
}
export function awards(g: Game) {
  const a = g.attempts;
  const count = (i: number, miss = false) =>
    a.filter((x) => x.i === i && (!miss || x.miss)).length;
  const all = g.players.map((_, i) => i);
  return [
    a.filter((x) => x.correct).sort((a, b) => a.ms - b.ms)[0]?.i,
    a.some((x) => x.miss)
      ? all.sort((a, b) => count(b, true) - count(a, true))[0]
      : undefined,
    g.performances.toSorted((a, b) => b.mean - a.mean)[0]?.i,
    a.length ? all.sort((a, b) => count(a) - count(b))[0] : undefined,
  ].flatMap((i, j) =>
    i === undefined
      ? []
      : [
          g.jokes[j] +
            " · " +
            (team(g) ? g.groups[g.players[i].team] : g.players[i].name),
        ],
  );
}
const optionInterval = 2500;
export function revealNextOption(g: Game, now = Date.now()) {
  if (g.phase !== "OPTIONS" || g.paused || !g.optionDue || now < g.optionDue)
    return false;
  g.optionDue = 0;
  g.optionCount++;
  if (g.optionCount === g.pack[g.pos].options!.length) {
    phase(g, "OPEN");
  } else {
    g.optionLeft = optionInterval;
    g.optionDue = now + optionInterval;
    g.revision++;
  }
  return true;
}
export function freeze(g: Game) {
  if (g.optionDue) g.optionLeft = Math.max(0, g.optionDue - Date.now());
  g.optionDue = 0;
  if (g.due) g.left = Math.max(0, g.due - Date.now());
  g.due = 0;
}
export function phase(g: Game, s: string) {
  freeze(g);
  g.phase = s;
  if (["REVEALED", "LOCKED", "STANDINGS", "FINISHED"].includes(s))
    g.forced = false;
  if (s === "FINISHED") g.auto = false;
  g.revision++;
  if (s === "OPTIONS" && !g.paused) g.optionDue = Date.now() + g.optionLeft;
  if (timed.includes(s) && !g.paused) g.due = Date.now() + g.left;
}
export function act(g: Game, r: Role, c: Command) {
  const { op, value: v, commandId: batch } = c;
  check(
    c.sessionId === g.sessionId &&
      c.revision === g.revision &&
      c.questionInstanceId === g.questionInstanceId &&
      !g.seen.includes(batch),
    "Дію вже виконано або екран застарів",
  );
  check(!g.paused || op === "pause", "Гру призупинено");
  check(!g.due || Date.now() < g.due || op === "timeout");
  const at = (...s: string[]) => check(s.includes(g.phase));
  const score = (k: string, d: number, undo = false) => {
    g.points[k] = Math.round(((g.points[k] || 0) + d) * 10) / 10;
    g.events.push({ key: k, delta: d, batch, undo });
  };
  const award = (k: string, d: number) => {
    if (g.double.includes(k)) d *= 2;
    if (g.temporary)
      g.players.forEach((_, i) => {
        if (key(g, i) === k) score(String(i), d);
      });
    else score(k, d);
  };
  const q = g.pack[g.pos],
    round = q?.round;
  function next() {
    freeze(g);
    if (g.temporary && g.pack[g.pos + 1]?.round !== g.temporary)
      g.temporary = 0;
    if (++g.pos >= g.pack.length) return phase(g, "FINISHED");
    g.base = { ...g.points };
    g.questionInstanceId = id();
    g.winner = -1;
    g.blocked = [];
    const n = g.pack[g.pos].round;
    g.left = defaultTime(n);
    g.duration = g.left;
    g.clip = 1;
    g.strokes = [];
    g.votes = {};
    g.mean = 0;
    g.choices = {};
    g.bets = {};
    g.answers = {};
    g.verdict = {};
    g.flags = [];
    g.double = [];
    const turn = g.pack.slice(0, g.pos).filter((x) => x.round === n).length;
    const pool = g.players
      .map((_, i) => i)
      .filter((i) => !team(g) || g.players[i].team === turn % 2);
    g.artist = [5, 6].includes(n)
      ? pool[Math.floor(turn / (team(g) ? 2 : 1)) % pool.length]
      : -1;
    phase(g, "READY");
  }
  if (typeof r === "number") {
    check(g.players[r]);
    const k = key(g, r);
    switch (op) {
      case "wager":
        at("WAGER");
        check(captain(g, r) && !(k in g.bets));
        g.bets[k] = z
          .number()
          .min(0)
          .max(Math.max(0, g.points[k] || 0))
          .multipleOf(0.1)
          .parse(v);
        break;
      case "answer":
        at("ANSWER");
        check(captain(g, r) && !(k in g.answers));
        g.answers[k] = z.string().trim().min(1).max(90).parse(v);
        break;
      case "vote":
        at("VOTE");
        check(k !== key(g, g.artist) && !(r in g.votes));
        g.votes[r] = z.int().min(1).max(5).parse(v);
        break;
      case "stroke": {
        at("DRAW");
        check(r === g.artist);
        const [start, line] = z
          .tuple([z.boolean(), z.array(point).min(1).max(128)])
          .parse(v);
        check(g.strokes.flat().length < 8000);
        if (start || !g.strokes.length) g.strokes.push(line);
        else g.strokes.at(-1)!.push(...line);
        break;
      }
      case "erase":
        at("DRAW");
        check(r === g.artist);
        if (v) g.strokes = [];
        else g.strokes.pop();
        break;
      case "joker":
        at("READY");
        check(g.jokers && round <= 4 && !g.used.includes(k));
        g.used.push(k);
        g.double.push(k);
        break;
      case "appeal":
        check(g.appeals && q && !g.flags.includes(r));
        g.flags.push(r);
        break;
      case "buzz":
        at("OPEN", "DRAW");
        check(eligible(g, r));
        g.winner = r;
        phase(g, "BUZZED");
        g.attempts.push({
          i: r,
          ms: Math.max(0, g.duration - g.left),
          correct: false,
          miss: false,
        });
        break;
      default:
        check(false);
    }
  } else {
    check(r === "host");
    switch (op) {
      case "group": {
        at("LOBBY");
        const [i, name] = z.tuple([z.int().min(0).max(1), nick]).parse(v);
        check(g.groups[1 - i] !== name);
        g.groups[i] = name;
        break;
      }
      case "shuffle":
        at("LOBBY");
        {
          const a = g.players.map((_, i) => i);
          for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
          }
          a.forEach((x, i) => (g.players[x].team = +(i >= 3)));
        }
        break;
      case "swap": {
        at("LOBBY");
        const [i, j] = z.tuple([index, index]).parse(v);
        check(g.players[i] && g.players[j]);
        [g.players[i].team, g.players[j].team] = [
          g.players[j].team,
          g.players[i].team,
        ];
        break;
      }
      case "timerMusic":
        g.timerMusic = z.boolean().parse(v);
        break;
      case "rules":
        at("LOBBY");
        check(v === "joker" || v === "appeal");
        if (v === "joker") g.jokers = !g.jokers;
        else g.appeals = !g.appeals;
        break;
      case "jokes":
        g.jokes = z.array(z.string().min(1).max(32)).length(4).parse(v);
        break;
      case "order": {
        at("LOBBY", "STANDINGS");
        const n = z.int().min(1).max(8).parse(v),
          rest = g.pack.slice(g.pos + 1);
        check(n !== 7);
        g.pack = [
          ...g.pack.slice(0, g.pos + 1),
          ...rest.filter((q) => q.round === n),
          ...rest.filter((q) => q.round !== n),
        ];
        g.revision++;
        break;
      }
      case "temporary":
        at("LOBBY", "STANDINGS");
        check(
          !g.teams &&
            g.pack[g.pos + 1] &&
            g.pack[g.pos + 1].round !== 7 &&
            g.players.length === 7,
        );
        g.temporary = g.temporary ? 0 : g.pack[g.pos + 1].round;
        g.revision++;
        break;
      case "skip":
        at(
          "READY",
          "OPTIONS",
          "OPEN",
          "LOCKED",
          "REVEALED",
          "VOTE",
          "DRAW",
          "BUZZED",
          "WAGER",
          "ANSWER",
          "CHECK",
          "BETLOCK",
        );
        if (v === true) while (g.pack[g.pos + 1]?.round === round) g.pos++;
        next();
        break;
      case "repeat":
        check(g.demo && q);
        freeze(g);
        for (const [k, d] of Object.entries(g.points)) {
          const diff = (g.base[k] || 0) - d;
          if (diff) score(k, diff, true);
        }
        g.pos--;
        next();
        break;
      case "erase":
        at("DRAW");
        g.strokes = [];
        break;
      case "clip":
        at("READY", "OPEN", "LOCKED");
        check(q && [2, 4].includes(round));
        g.clip = z.union([z.literal(1), z.literal(3), z.literal(5)]).parse(v);
        g.revision++;
        break;
      case "mode":
        at("LOBBY", "STANDINGS");
        g.teams = z.boolean().parse(v);
        g.temporary = 0;
        g.revision++;
        break;
      case "advance":
        at("LOBBY", "REVEALED", "STANDINGS");
        check(g.players.length && g.pack.length);
        if (g.phase !== "REVEALED" && team(g) && g.pos + 1 < g.pack.length)
          check(g.players.length === 7, "Для команд потрібно сім гравців");
        if (
          g.phase === "REVEALED" &&
          g.pack[g.pos + 1]?.round !== g.pack[g.pos].round
        ) {
          g.temporary = 0;
          phase(g, "STANDINGS");
        } else next();
        break;
      case "open":
        at("READY", "LOCKED");
        check(canOpen(g));
        if (v != null) {
          check(round !== 5);
          g.left = z.int().min(5).max(180).parse(v) * 1000;
          g.duration = g.left;
        }
        if (!g.left) g.duration = g.left = defaultTime(round);
        if (g.phase === "READY" && isChoice(round)) {
          g.optionCount = 1;
          g.optionLeft = optionInterval;
          phase(g, "OPTIONS");
        } else phase(g, openPhase(g));
        break;
      case "timeout":
      case "lock":
        at(...timed);
        phase(
          g,
          g.phase === "ANSWER"
            ? "CHECK"
            : g.phase === "WAGER"
              ? "BETLOCK"
              : "LOCKED",
        );
        break;
      case "release":
        at("BUZZED");
        g.winner = -1;
        phase(g, openPhase(g));
        break;
      case "judge": {
        at("BUZZED");
        let correct = v !== false;
        if (isChoice(round)) {
          const option = z.int().min(0).max(3).parse(v);
          g.choices[key(g, g.winner)] = option;
          correct = q.options![option] === q.answer;
        }
        if (correct) {
          // Legacy hosts and rehearsal bots use true for a one-point answer.
          let d: number = price(g);
          if (round === 4) d = z.int().min(1).max(3).parse(v);
          else if (round === 3 && v !== true)
            d = z.int().min(1).max(2).parse(v);
          else if (!isChoice(round)) z.literal(true).parse(v);
          award(key(g, g.winner), d);
          if (round === 5 && !team(g)) award(key(g, g.artist), 1);
          g.attempts.at(-1)!.correct = true;
          phase(g, "REVEALED");
        } else {
          g.attempts.at(-1)!.miss = true;
          g.forced = false;
          g.blocked.push(key(g, g.winner));
          g.winner = -1;
          phase(
            g,
            g.players.some((_, i) => eligible(g, i)) ? openPhase(g) : "LOCKED",
          );
        }
        break;
      }
      case "answers":
        at("WAGER", "BETLOCK");
        freeze(g);
        g.duration = g.left = 45000;
        phase(g, "ANSWER");
        break;
      case "verdict": {
        at("CHECK");
        const [k, yes] = z.tuple([z.string(), z.boolean()]).parse(v);
        check(Object.hasOwn(g.answers, k));
        g.verdict[k] = yes;
        break;
      }
      case "reveal":
        check(!isChoice(round) || ["OPEN", "LOCKED"].includes(g.phase));
        at("OPEN", "BUZZED", "LOCKED", "READY", "DRAW", "VOTE", "CHECK");
        if (round === 7) {
          at("CHECK");
          check(
            Object.keys(g.answers).every((k) => k in g.verdict),
            "Оцініть усі відповіді",
          );
          for (const [k, d] of Object.entries(g.bets))
            score(k, g.verdict[k] ? d : -d);
        }
        if (round === 6) {
          const a = Object.values(g.votes);
          if (a.length) {
            g.mean =
              Math.round((10 * a.reduce((a, b) => a + b)) / a.length) / 10;
            award(key(g, g.artist), g.mean);
            g.performances.push({ i: g.artist, mean: g.mean });
          }
        }
        phase(g, "REVEALED");
        break;
      case "pause":
        check(g.phase !== "FINISHED");
        g.paused = !g.paused;
        if (g.paused) {
          g.step = false;
          freeze(g);
        } else phase(g, g.phase);
        g.revision++;
        break;
      case "finish":
        g.auto = false;
        g.temporary = 0;
        phase(g, "FINISHED");
        break;
      case "undo": {
        check(!["WAGER", "BETLOCK", "ANSWER", "CHECK"].includes(g.phase));
        const last = g.events.findLast((e) => !e.undo);
        check(last);
        for (const e of g.events.filter((e) => e.batch === last.batch)) {
          e.undo = true;
          score(e.key, -e.delta, true);
        }
        g.revision++;
        break;
      }
      case "adjust": {
        check(!["WAGER", "BETLOCK", "ANSWER", "CHECK"].includes(g.phase));
        check(!g.temporary, "Змініть особистий рахунок у перерві");
        let [k, d] = z
          .tuple([z.string(), z.union([z.literal(-1), z.literal(1)])])
          .parse(v);
        check(g.players.some((_, i) => key(g, i) === k));
        score(k, d);
        g.revision++;
        break;
      }
      case "timer":
        at("READY", "LOCKED");
        check(round !== 5);
        g.left = z.int().min(5).max(180).parse(v) * 1000;
        g.duration = g.left;
        g.revision++;
        break;
      case "demo": {
        check(g.demo);
        let [a, n] = z.tuple([z.string(), index.optional()]).parse(v);
        if (a === "auto") {
          g.auto = !g.auto;
          g.step = false;
        } else if (a === "speed") g.speed = 3 - g.speed;
        else if (a === "step") {
          g.auto = false;
          g.step = true;
        } else if (a === "race") {
          at("OPEN", "DRAW");
          g.race = true;
        } else if (a === "miss") {
          check([1, 2, 3, 4, 5, 8].includes(round));
          at("READY", "OPEN", "BUZZED", "DRAW");
          g.forced = true;
        } else {
          check(n !== undefined && g.players[n]);
          if (a === "drop")
            g.offline = g.offline.includes(n)
              ? g.offline.filter((x) => x !== n)
              : [...g.offline, n];
          else {
            check(a === "take");
            g.auto = false;
            g.take = g.take === n ? -1 : n;
          }
        }
        g.revision++;
        break;
      }
      default:
        check(false);
    }
  }
  g.seen.push(batch);
  if (g.seen.length > 10000) g.seen.shift();
}
export function view(g: Game, r: Role) {
  const q = g.pack[g.pos],
    host = r === "host",
    me = typeof r === "number" ? r : -1;
  const show = g.phase === "REVEALED",
    secret =
      q?.round === 7 &&
      !["ANSWER", "CHECK", "REVEALED", "STANDINGS"].includes(g.phase);
  const k = me >= 0 ? key(g, me) : "";
  const players = g.players.map(({ token, ...p }, i) => ({
    ...p,
    key: key(g, i),
  }));
  // During a temporary team round each member receives the same award.
  const rows = [...new Set(players.map((p) => p.key))].map((k) => {
    const ledger = g.temporary
      ? String(players.findIndex((x) => x.key === k))
      : k;
    const points = g.points[ledger] || 0;
    const delta = Math.round(10 * (points - (g.base[ledger] || 0))) / 10;
    return {
      key: k,
      name: k.startsWith("t") ? g.groups[+k[1]] : players[+k].name,
      color: k.startsWith("t") ? +k[1] : players[+k].color,
      points: g.temporary ? delta : points,
      delta,
    };
  });
  const ranked = rows
    .toSorted((a, b) => b.points - a.points)
    .map((a, i, s) => ({
      ...a,
      rank: s.findIndex((b) => b.points === a.points) + 1,
    }));
  return {
    target:
      q?.round === 6
        ? players.filter((x) => x.key !== players[g.artist]?.key).length
        : rows.length,
    canOpen: canOpen(g),
    number: g.pack.slice(0, g.pos + 1).filter((x) => x.round === q?.round)
      .length,
    total: g.pack.filter((x) => x.round === q?.round).length,
    pos: g.pos,
    count: g.pack.length,
    temporary: g.temporary,
    rounds: host
      ? [...new Set(g.pack.slice(g.pos + 1).map((x) => x.round))]
      : [],
    jokes: host ? g.jokes : [],
    awards: g.phase === "FINISHED" ? awards(g) : [],
    timerMusic: g.timerMusic ?? true,
    jokers: g.jokers,
    appeals: g.appeals,
    flags: host ? g.flags : [],
    joker: me >= 0 && g.jokers && !g.used.includes(k),
    double: g.double.includes(k),
    artist: g.artist,
    options: isChoice(q?.round)
      ? q.options?.slice(
          0,
          g.phase === "READY"
            ? 0
            : g.phase === "OPTIONS"
              ? g.optionCount
              : undefined,
        )
      : undefined,
    genre: q?.round === 6 ? q.genre : undefined,
    price: price(g),
    strokes: host || r === "tv" || me === g.artist ? g.strokes : [],
    mean: g.mean,
    amount: Object.keys(
      q?.round === 6
        ? g.votes
        : isChoice(q?.round)
          ? g.choices
          : ["WAGER", "BETLOCK"].includes(g.phase)
            ? g.bets
            : g.answers,
    ).length,
    captain: me >= 0 && captain(g, me),
    allowed: me >= 0 && eligible(g, me),
    correctOption:
      host && isChoice(q?.round) ? q.options!.indexOf(q.answer) : undefined,
    choice: g.choices[k],
    choiceCorrect:
      show && isChoice(q?.round) && k in g.choices
        ? q.options![g.choices[k]] === q.answer
        : undefined,
    choiceReport:
      host && isChoice(q?.round)
        ? rows.map((row) => {
            const option = g.choices[row.key];
            const answer =
              option === undefined ? undefined : q.options?.[option];
            return {
              name: row.name,
              answer,
              correct: answer !== undefined && answer === q.answer,
              delta: row.delta,
            };
          })
        : undefined,
    vote: g.votes[me],
    bet: me >= 0 && captain(g, me) ? g.bets[k] : undefined,
    submitted: k in g.answers,
    results:
      show && q?.round === 7
        ? Object.entries(g.bets).map(([k, d]) => ({
            k,
            d: g.verdict[k] ? d : -d,
          }))
        : [],
    answers: host ? g.answers : {},
    verdict: host ? g.verdict : {},
    sessionId: g.sessionId,
    revision: g.revision,
    questionInstanceId: g.questionInstanceId,
    phase: g.phase,
    teams: team(g),
    groups: g.groups,
    players,
    rows,
    ranked,
    me,
    demo: g.demo,
    paused: g.paused,
    left: g.due ? g.due - Date.now() : g.left,
    running: !!g.due,
    duration: g.duration,
    winner: g.winner,
    blocked: g.blocked,
    // Round IDs select mechanics. The host can reorder the actual show.
    stage: new Set(g.pack.slice(0, g.pos + 1).map((item) => item.round)).size,
    stageCount: new Set(g.pack.map((item) => item.round)).size,
    round: q?.round,
    category: q?.round === 7 ? q.category : undefined,
    text: secret && !host ? q.category || "Таємна ставка" : q?.text,
    answer:
      q && (host || show || (q.round === 5 && me === g.artist))
        ? [q.answer, q.round === 8 ? q.originalTitle : q.artist, q.genre]
            .filter(Boolean)
            .join(" · ")
        : undefined,
    tools:
      host && g.demo
        ? {
            step: g.step,
            auto: g.auto,
            speed: g.speed,
            offline: g.offline,
            take: g.take,
            forced: g.forced,
          }
        : undefined,
  };
}
