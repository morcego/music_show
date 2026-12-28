import { io, type Socket } from "socket.io-client";
import { id, type view } from "./game.ts";
type Snapshot = ReturnType<typeof view>;
type Roster = {
  sessionId: string;
  players: { token: string }[];
  speed: number;
  offline: number[];
  take: number;
  race: boolean;
  phase: string;
  revision: number;
  paused: boolean;
};
export function bots(port: number, g: Roster, token: string, secret: string) {
  const sid = g.sessionId;
  const names = ["Інна", "Макс", "Оля", "Денис", "Анна", "Ігор", "Юля"];
  let closed = false,
    seed = 2027;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const played = new Set<string>();
  const sockets: Socket[] = [],
    timers = new Map<number, NodeJS.Timeout>();
  function cancel(i: number) {
    clearTimeout(timers.get(i));
    timers.delete(i);
  }
  function connect(i: number) {
    const host = i === 7;
    const s = (sockets[i] = io("http://127.0.0.1:" + port, {
      forceNew: true,
      transports: ["websocket"],
    }));
    const auth = {
      controller: host ? sid : undefined,
      role: host ? "host" : "player",
      token: host ? token : g.players[i]?.token,
      bot: secret,
      player: { name: names[i], color: i, avatar: i },
    };
    s.on("connect", () =>
      s.emit("hello", auth, (a: { token: string }) => {
        auth.token = a.token;
      }),
    );
    s.on("disconnect", () => cancel(i));
    s.on("state", (v: Snapshot) => {
      cancel(i);
      if (
        closed ||
        !v.demo ||
        v.sessionId !== sid ||
        v.paused ||
        v.players.length < 7 ||
        v.phase === "FINISHED"
      )
        return;
      const send = (op: string, value?: unknown) =>
        s.emit(
          "cmd",
          {
            op,
            value,
            sessionId: sid,
            questionInstanceId: v.questionInstanceId,
            revision: v.revision,
            commandId: id(),
          },
          () => {},
        );
      const later = (ms: number, f: () => void) =>
        timers.set(
          i,
          setTimeout(() => {
            if (
              !closed &&
              s.connected &&
              v.revision === g.revision &&
              !g.paused
            )
              f();
          }, ms / g.speed),
        );
      if (host) {
        if (!v.tools || (!v.tools.auto && !v.tools.step && !v.tools.forced))
          return;
        const wait =
          v.phase === "OPEN" &&
          [2, 4].includes(v.round) &&
          !played.has(v.questionInstanceId)
            ? 100
            : v.running
              ? v.phase === "DRAW"
                ? 5000
                : 2700
              : 1450;
        // The TV reveal is staggered in real time, even at double speed.
        const delayMs =
          v.phase === "REVEALED" && v.round === 7
            ? (1000 + v.rows.length * 650) * g.speed
            : wait;
        later(delayMs, () => {
          switch (v.phase) {
            case "LOBBY":
            case "STANDINGS":
            case "REVEALED":
              return send("advance");
            case "READY":
              return send("open");
            case "WAGER":
            case "BETLOCK":
              return send("answers");
            case "ANSWER":
              return send("lock");
            case "CHECK": {
              const k = Object.keys(v.answers).find((k) => !(k in v.verdict));
              return k ? send("verdict", [k, rand() > 0.4]) : send("reveal");
            }
            case "DRAW":
            case "VOTE":
              return send("reveal");
            case "OPEN":
              if (v.options) return send("reveal");
              if (
                [2, 4].includes(v.round) &&
                !played.has(v.questionInstanceId)
              ) {
                played.add(v.questionInstanceId);
                return send("clip", 1);
              }
              return send("lock");
            case "LOCKED":
              return send("reveal");
            case "BUZZED": {
              const yes =
                !v.tools!.forced && (v.blocked.length > 0 || rand() > 0.35);
              return send("judge", yes && v.round === 4 ? 3 : yes);
            }
          }
        });
      } else {
        const me = v.me,
          player = v.players[me],
          delay = 300 + rand() * 1200;
        switch (v.phase) {
          case "WAGER":
            if (v.captain && v.bet === undefined)
              later(delay, () =>
                send(
                  "wager",
                  Math.max(
                    0,
                    Math.floor(
                      v.rows.find((x) => x.key === player.key)!.points / 2,
                    ),
                  ),
                ),
              );
            break;
          case "ANSWER":
            if (v.captain && !v.submitted && i !== 6)
              later(delay, () => send("answer", "Спроба №" + (i + 1)));
            break;
          case "VOTE":
            if (!v.vote && v.players[v.artist].key !== player.key)
              later(delay, () => send("vote", 1 + Math.floor(rand() * 5)));
            break;
          case "DRAW":
            if (v.artist === me) {
              const segments = [
                [
                  [0.2, 0.8],
                  [0.2, 0.4],
                  [0.5, 0.1],
                  [0.8, 0.4],
                  [0.8, 0.8],
                  [0.2, 0.8],
                ],
                [
                  [0.4, 0.8],
                  [0.4, 0.5],
                  [0.6, 0.5],
                  [0.6, 0.8],
                ],
                [
                  [0.12, 0.1],
                  [0.12, 0.3],
                  [0.18, 0.2],
                  [0.06, 0.2],
                ],
              ];
              if (v.strokes.length < segments.length)
                later(220, () =>
                  send("stroke", [true, segments[v.strokes.length]]),
                );
              break;
            }
          case "OPEN":
            if (v.options) {
              if (v.captain && v.choice === undefined)
                later(delay, () => send("choice", Math.floor(rand() * 4)));
            } else if (v.allowed)
              later(
                g.race
                  ? 10
                  : ([2, 4].includes(v.round) ? 1900 : 850) + rand() * 1800,
                () => send("buzz"),
              );
        }
      }
    });
  }
  return {
    sid,
    sync() {
      for (const i of [7, 0, 1, 2, 3, 4, 5, 6]) {
        if (i < 7 && (g.offline.includes(i) || g.take === i)) {
          cancel(i);
          sockets[i]?.disconnect();
          continue;
        }
        if (i < 7 && i > g.players.length) break;
        if (!sockets[i]?.active) connect(i);
      }
    },
    close() {
      closed = true;
      sockets.forEach((s, i) => {
        cancel(i);
        s.disconnect();
      });
    },
  };
}
