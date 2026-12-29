import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import QR from "qrcode";
import type { view } from "./game.ts";
import "./style.css";
import {
  Editor,
  Canvas,
  useCue,
  useGameSounds,
  useCountdown,
  unlock,
  rounds,
} from "./extra.tsx";
type State = ReturnType<typeof view> & {
  image?: string;
  warning?: string;
  online: boolean[];
  url: string;
  tv: boolean;
  audio: boolean;
};
const role = location.pathname.slice(1) || "play",
  host = role === "host",
  tv = role === "tv";
const socket = io({ autoConnect: false });
const colors = [
  "#ff92aa",
  "#9bdaff",
  "#d8fd63",
  "#f8bf79",
  "#c899ff",
  "#55efbd",
  "#ffbfd4",
];
const icons = ["✦", "♫", "♥", "★", "☀", "☂", "♛"];
const B = (
  text: string,
  op: string,
  value?: unknown,
  css = "flat",
  disabled = false,
) => (
  <button
    key={text}
    className={css}
    disabled={disabled}
    onClick={() => send(op, value)}
  >
    {text}
  </button>
);
let state: State,
  asPlayer = false,
  last = 0;
let report = (s: string) => {};
function send(op: string, value?: unknown) {
  if (!socket.connected) return report("Немає зв’язку");
  if (op !== "stroke" && host && !asPlayer) {
    if (Date.now() - last < 350) return;
    last = Date.now();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = 64 | (bytes[6] & 15);
  bytes[8] = 128 | (bytes[8] & 63);
  const commandId = Array.from(
    bytes,
    (x, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0"),
  ).join("");
  const { sessionId, questionInstanceId, revision } = state;
  if (op === "buzz") report("Надсилаємо…");
  socket.timeout(4000).emit(
    "cmd",
    {
      op,
      value,
      commandId,
      sessionId,
      questionInstanceId,
      revision,
      asPlayer,
    },
    (err: Error, a: { error: string }) =>
      report(err ? "Немає підтвердження" : a.error || ""),
  );
}
function Setup() {
  const [guest, showGuest] = useState(false);
  const [error, setError] = useState(false);
  const [data, set] = useState<{
    ips: string[];
    ip: string;
    url: string;
    qr: string;
    guestQR: string;
  }>();
  const fetchIp = (ip?: string) =>
    fetch("/api/setup", ip ? { method: "POST", headers: { "X-IP": ip } } : {})
      .then((r) => r.json())
      .then(async (data) => {
        const guestQR = await QR.toDataURL(data.url + "/play", { width: 512 });
        set({ ...data, guestQR });
        setError(false);
      })
      .catch(() => setError(true));
  useEffect(() => {
    fetchIp();
  }, []);
  return error ? (
    <main>
      Налаштування недоступні. Відкрийте /setup на комп’ютері з грою.
      <button onClick={() => fetchIp()}>Повторити</button>
    </main>
  ) : (
    data && (
      <main className="setup">
        <h1>
          Чапаті <span>MusicFest ’27</span>
        </h1>
        <label>
          Мережа комп’ютера
          <select value={data.ip} onChange={(e) => fetchIp(e.target.value)}>
            {data.ips.map((ip) => (
              <option key={ip}>{ip}</option>
            ))}
          </select>
        </label>
        {data.ip === "127.0.0.1" && (
          <p className="incorrect">
            Ця адреса працює лише на комп’ютері. Для телефонів виберіть адресу
            Wi-Fi.
          </p>
        )}
        <div className="row">
          <button aria-pressed={!guest} onClick={() => showGuest(false)}>
            Ведучий
          </button>
          <button aria-pressed={guest} onClick={() => showGuest(true)}>
            Гості
          </button>
        </div>
        <div className="pair-card">
          <h2>{guest ? "Приєднатися до гри" : "Приватний вхід ведучого"}</h2>
          <img
            width="260"
            alt={guest ? "QR для гостей" : "Приватний QR"}
            src={guest ? data.guestQR : data.qr}
          />
          <p>
            {guest
              ? data.url + "/play"
              : "Відскануйте один раз із телефона. Не показуйте цей код гостям."}
          </p>
        </div>
        <button className="primary" onClick={() => (location.href = "/tv")}>
          Відкрити телевізор →
        </button>
      </main>
    )
  );
}
function hello(player?: object) {
  const pair = location.hash.slice(1);
  if (pair) history.replaceState(null, "", location.pathname);
  socket.emit(
    "hello",
    { role, pair, token: localStorage[role], player },
    (a: { error: string; token: string }) => {
      if (a.error) {
        if (!host && !tv && !player && !a.error.includes("репетиція")) {
          localStorage.removeItem(role);
          return;
        }
        report(a.error);
      } else {
        if (a.token) localStorage[role] = a.token;
        report("");
      }
    },
  );
}
function Join() {
  const [name, N] = useState(""),
    [color, C] = useState(0),
    [avatar, A] = useState(0);
  return (
    <>
      <h3>
        Чапаті <i className="lime">MusicFest ’27</i>
      </h3>
      <input
        placeholder="Твоє ім’я"
        maxLength={14}
        value={name}
        onChange={(e) => N(e.target.value)}
      />
      <small>Колір</small>
      <div className="row">
        {colors.map((c, i) => (
          <button
            key={i}
            aria-label={"Колір " + (i + 1)}
            aria-pressed={i === color}
            style={{ background: c, color: "#111" }}
            onClick={() => C(i)}
          >
            {color === i ? "✓" : ""}
          </button>
        ))}
      </div>
      <small>Аватар</small>
      <div className="row">
        {icons.map((c, i) => (
          <button
            key={i}
            className={avatar === i ? "primary" : ""}
            onClick={() => A(i)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="bottom">
        <button
          className="primary"
          disabled={!name.trim() || !socket.connected}
          onClick={() => hello({ name, color, avatar })}
        >
          Увійти →
        </button>
      </div>
    </>
  );
}
function Clock({ v }: { v: State }) {
  const [left, set] = useState(v.left);
  useEffect(() => {
    const end = Date.now() + v.left;
    set(v.left);
    if (v.running) {
      const t = setInterval(() => set(end - Date.now()), 150);
      return () => clearInterval(t);
    }
  }, [v]);
  const seconds = Math.max(0, Math.ceil(left / 1000));
  return (
    <span className={seconds <= 5 ? "clock urgent" : "clock"} role="timer">
      {seconds} с
    </span>
  );
}
function title(v: State, i = v.winner) {
  const player = v.players[i];
  return player && v.teams ? v.groups[player.team] : player?.name;
}
function nextTurn(v: State) {
  if (v.paused || !v.blocked.length || !["OPEN", "DRAW"].includes(v.phase))
    return;
  if (!v.teams) return "Інші гравці можуть відповідати";
  const next = v.rows.find((row) => !v.blocked.includes(row.key));
  return next && "Хід команди «" + next.name + "»";
}
function Headline({ text = "" }: { text?: string }) {
  return (
    <h2
      style={{
        fontSize:
          (text.length > 90
            ? 2.45
            : text.length > 46
              ? 3.4
              : text.length > 21
                ? 4.3
                : 5.7) + "cqw",
      }}
    >
      {text}
    </h2>
  );
}
function Responders({ v }: { v: State }) {
  return (
    <aside className="responders" aria-label="Гравці" aria-live="polite">
      {v.rows.map((row) => {
        const i = v.players.findIndex((x) => x.key === row.key);
        const first =
          v.phase === "BUZZED" && v.players[v.winner]?.key === row.key;
        const blocked = v.blocked.includes(row.key);
        const online = v.players.some(
          (x, j) => x.key === row.key && v.online[j],
        );
        const color = colors[row.color];
        const drawing = v.round === 5 && v.players[v.artist]?.key === row.key;
        return (
          <div
            key={row.key}
            className="responder"
            data-first={first || undefined}
            data-out={blocked || !online || undefined}
          >
            <span className="badge" style={{ background: color }}>
              {v.teams ? icons[row.color] : icons[v.players[i].avatar]}
            </span>
            <b
              style={{
                fontSize: row.name.length > 10 ? "1.42cqw" : undefined,
              }}
            >
              {row.name}
            </b>
            {first ? (
              <span className="signal" aria-label="Відповідає">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            ) : (
              <span className="mark">
                {blocked ? "×" : !online ? "–" : drawing ? "✎" : ""}
              </span>
            )}
          </div>
        );
      })}
    </aside>
  );
}
function TV({ v }: { v: State }) {
  const [qr, set] = useState(""),
    [ready, R] = useState(false),
    [level, setLevel] = useState(
      Number(localStorage.getItem("musicLevel") ?? 75),
    ),
    [spoken, setSpoken] = useState(
      localStorage.getItem("spokenJokes") !== "off",
    ),
    [testing, setTesting] = useState(false),
    [retry, setRetry] = useState(0);
  const playing =
    ready &&
    v.timerMusic &&
    (v.round === 3 || !!v.options) &&
    v.phase === "OPEN" &&
    v.running &&
    !v.paused;
  useEffect(() => {
    if (!testing) return;
    const timeout = setTimeout(() => setTesting(false), 5000);
    return () => clearTimeout(timeout);
  }, [testing]);
  useEffect(
    () => setTesting(false),
    [v.questionInstanceId, v.phase, v.paused, playing],
  );
  async function enableSound(fullscreen: boolean) {
    try {
      const audio = unlock();
      if (fullscreen)
        document.documentElement.requestFullscreen?.().catch(() => {});
      const ok = await audio;
      R(ok);
      socket.emit("audio", ok);
      report(ok ? "" : "Звук недоступний. Перевірте дозволи браузера.");
      return ok;
    } catch {
      R(false);
      socket.emit("audio", false);
      report("Звук недоступний. Перевірте дозволи браузера.");
      return false;
    }
  }
  useEffect(() => {
    QR.toDataURL(v.url + "/play", { width: 600 }).then(set);
  }, [v.url]);
  const p = v.phase,
    lobby = p === "LOBBY",
    rank = ["FINISHED", "STANDINGS"].includes(p),
    buzz = p === "BUZZED",
    show = p === "REVEALED";
  const cue = useCue(
    socket,
    [v.sessionId, v.questionInstanceId, v.paused, p].join(),
  );
  useEffect(() => {
    if (ready && !v.audio) socket.emit("audio", true);
  }, [ready, v.audio]);
  useGameSounds(socket, v.questionInstanceId, v.paused, spoken);
  useCountdown(
    playing || testing,
    playing ? v.questionInstanceId + ":" + retry : "preview",
    playing ? v.left : 5000,
    level,
    (message) => {
      setTesting(false);
      report(message);
    },
  );
  const finalReveal = show && v.round === 7;
  const scores = finalReveal
    ? v.rows.toSorted((a, b) => a.points - a.delta - (b.points - b.delta))
    : v.rows;
  const name = title(v);
  const turn = nextTurn(v);
  return (
    <div className={v.round === 8 ? "tv song-quiz" : "tv"}>
      <div className="spread">
        <b className="logo u">
          Чапаті <i>MusicFest ’27</i>
        </b>
        {!ready && (
          <button className="unlock primary" onClick={() => enableSound(true)}>
            Увімкнути звук і повний екран
          </button>
        )}
        <span className="chip">
          {v.demo ? "РЕПЕТИЦІЯ · " : ""}
          {v.paused
            ? "Пауза"
            : lobby
              ? "Збір гостей"
              : rank
                ? "Результати"
                : buzz
                  ? "Відповідає"
                  : v.round === 5
                    ? (turn ?? "Малює " + title(v, v.artist))
                    : "Раунд 0" +
                      v.stage +
                      " / 0" +
                      v.stageCount +
                      "　•　" +
                      v.number +
                      " / " +
                      v.total}{" "}
          {v.running && (
            <>
              {" "}
              · <Clock v={v} />
            </>
          )}
        </span>
        <details className="sound-panel">
          <summary>♫ Звук</summary>
          <div className="stack">
            <label>
              Музика таймера · {level} %
              <input
                aria-label="Гучність музики"
                type="range"
                min="0"
                max="100"
                value={level}
                onChange={(e) => {
                  setLevel(Number(e.target.value));
                  localStorage.setItem("musicLevel", e.target.value);
                }}
              />
            </label>
            <button
              aria-pressed={spoken}
              onClick={() => {
                localStorage.setItem("spokenJokes", spoken ? "off" : "on");
                setSpoken(!spoken);
              }}
            >
              Озвучені жарти · {spoken ? "увімкнено" : "вимкнено"}
            </button>
            <button
              className="primary"
              onClick={async () => {
                if (testing) return setTesting(false);
                if (await enableSound(false)) {
                  if (level === 0) {
                    setLevel(75);
                    localStorage.setItem("musicLevel", "75");
                  }
                  if (!playing) setTesting(true);
                  else setRetry((n) => n + 1);
                }
              }}
            >
              {testing
                ? "Зупинити перевірку"
                : playing
                  ? "Відновити звук"
                  : "Перевірити звук · 5 с"}
            </button>
            <button
              onClick={async () => {
                try {
                  if (document.fullscreenElement)
                    await document.exitFullscreen();
                  else await document.documentElement.requestFullscreen();
                } catch {
                  report("Відкрийте повний екран через меню браузера");
                }
              }}
            >
              Перемкнути повний екран
            </button>
            <p>
              {!v.timerMusic
                ? "Ведучий вимкнув музику таймера."
                : playing
                  ? "Зараз грає музика таймера."
                  : "Музика грає під час відліку в питаннях із варіантами та в раунді «А можна людською мовою?»."}{" "}
              Якщо звуку немає, перевірте звук вкладки та аудіовихід комп’ютера.
            </p>
          </div>
        </details>
      </div>
      {v.running && <TimeBar v={v} />}
      <div className="record" />
      <div className="star">✦</div>
      {!rank && !lobby && !show && [1, 2, 3, 4, 5, 8].includes(v.round) && (
        <Responders v={v} />
      )}
      {lobby && v.teams && (
        <div className="teams">
          {v.groups.map((group, i) => (
            <span key={i} style={{ color: colors[i] }}>
              {group} · {v.players.filter((x) => x.team === i).length}
            </span>
          ))}
        </div>
      )}
      {lobby && !v.demo && <img className="qr" src={qr} />}
      {p === "FINISHED" && (
        <>
          <div className="confetti">
            {Array.from({ length: 64 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 17) % 100) + "%",
                  animationDelay: -(i % 10) * 0.4 + "s",
                  background: colors[i % 7],
                }}
              />
            ))}
          </div>
          <div className="awards">
            {v.awards.map((x) => (
              <p key={x}>{x}</p>
            ))}
          </div>
        </>
      )}
      {v.image && !show && !rank && !buzz && (
        <img className="picture" src={v.image} />
      )}
      {p === "FINISHED" ? (
        <div className="final">
          <div className="tag">П’єдестал · Чапаті</div>
          <div className="podium">
            {v.ranked.slice(0, 3).map((x, i) => (
              <div
                key={x.key}
                style={{
                  order: [2, 1, 3][i],
                  height: 24 - x.rank * 4 + "vw",
                  background: colors[x.rank - 1],
                }}
              >
                <b>{x.rank}</b>
                {x.name}
                <strong>{x.points} б.</strong>
              </div>
            ))}
          </div>
          {v.ranked.slice(3).map((x) => (
            <div className="rank" key={x.key}>
              {x.rank}　{x.name}
              <b>{x.points}</b>
            </div>
          ))}
        </div>
      ) : rank ? (
        <div className="copy standings">
          <h2>
            Лідирує{" "}
            {v.ranked
              .filter((x) => x.rank === 1)
              .map((x) => x.name)
              .join(" · ")
              .slice(0, 23)}
          </h2>
          {v.ranked.map((x) => (
            <div className="rank" key={x.key}>
              {x.rank}　{x.name}
              <b>{x.points}</b>
            </div>
          ))}
        </div>
      ) : v.round === 5 && !buzz && !show ? (
        <Canvas lines={v.strokes} />
      ) : (
        <div key={(v.options && !show ? "quiz" : p) + v.pos} className="copy">
          <div className="tag">
            {lobby
              ? v.online.filter(Boolean).length + " із 7 на місці"
              : buzz
                ? "Перша заявка"
                : show
                  ? v.round === 6
                    ? "Середня оцінка"
                    : "Правильна відповідь"
                  : v.round === 8
                    ? rounds[8] + "　/　2 б."
                    : v.round === 3
                      ? rounds[3] + "　/　1–2 б."
                      : v.round === 2
                        ? "Вгадай пісню　/　" + v.price + " б."
                        : rounds[v.round]}
          </div>
          <Headline
            text={
              lobby
                ? v.online.filter(Boolean).length === 7
                  ? "Всі в зборі!"
                  : "Приєднуйтесь!"
                : buzz
                  ? name
                  : show
                    ? v.round === 6
                      ? v.mean
                        ? v.mean.toFixed(1) + " б."
                        : "Немає голосів"
                      : v.answer
                    : v.text
            }
          />
          <p>
            {lobby
              ? v.demo
                ? "Починаємо за сигналом ведучого"
                : v.url + "/play"
              : buzz
                ? v.teams
                  ? "Команда відповідає"
                  : "Мікрофон твій!"
                : show
                  ? v.round === 7
                    ? "Підсумок ставок"
                    : v.rows
                        .filter((x) => x.delta)
                        .map(
                          (x) =>
                            x.name + " " + (x.delta > 0 ? "+" : "") + x.delta,
                        )
                        .join("　")
                  : v.round === 6
                    ? "Виступає " + title(v, v.artist) + " · " + v.genre
                    : v.round === 7
                      ? p === "WAGER"
                        ? "Зробіть ставку"
                        : "Ва-банк"
                      : (turn ??
                        (p === "OPEN"
                          ? v.options
                            ? "Знаєте відповідь? Натисніть «Я знаю!»"
                            : "Впізнали? Тисніть кнопку!"
                          : p === "OPTIONS"
                            ? "Варіант " + v.options?.length + " з 4"
                            : p === "LOCKED"
                              ? "Прийом закрито"
                              : "Чекаємо на сигнал"))}
          </p>
          {!show &&
            v.options?.map((x, i) => (
              <div className="rank" key={i}>
                {i + 1}. {x}
              </div>
            ))}
          {v.running && [6, 7].includes(v.round) && (
            <p className="lime">
              Прийнято · {v.amount}/{v.target}
            </p>
          )}
        </div>
      )}
      {!rank && !lobby && !buzz && !show && [2, 4].includes(v.round) && (
        <div>
          <div className={"wave " + (cue ? "run" : "")}>
            {Array.from({ length: 34 }, (_, i) => (
              <i
                key={i}
                style={{
                  height:
                    15 +
                    80 * Math.abs(Math.sin(i * 7.19) * Math.cos(i * 0.38)) +
                    "%",
                  animationDelay: -i * 0.13 + "s",
                }}
              />
            ))}
          </div>
          <div className="cue">{cue}</div>
        </div>
      )}
      {rank ? (
        <div className="tag">Чапаті · MusicFest ’27</div>
      ) : (
        <div className="scores">
          {scores.map((x, index) => (
            <div
              key={(finalReveal ? "final-" : "") + x.key}
              style={
                finalReveal ? { animationDelay: index * 0.65 + "s" } : undefined
              }
              data-final={finalReveal || undefined}
              data-earned={(show && x.delta > 0 && !finalReveal) || undefined}
              className={"score " + (buzz && x.name === name ? "hot" : "")}
            >
              {x.name}
              {finalReveal && (
                <div>
                  {x.delta > 0 ? "+" : ""}
                  {x.delta} б.
                </div>
              )}
              <b style={{ color: colors[x.color] }}>{x.points}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function TimeBar({ v }: { v: State }) {
  return (
    <div className="time-bar" aria-hidden="true">
      <i
        key={v.questionInstanceId + v.phase + v.revision + v.left}
        style={{
          width: Math.max(0, Math.min(100, (100 * v.left) / v.duration)) + "%",
          animationDuration: Math.max(0, v.left) + "ms",
        }}
      />
    </div>
  );
}
function StartTimer({ v }: { v: State }) {
  const [seconds, setSeconds] = useState("");
  if (v.round === 5) return B("Почати малювання", "open", null, "primary");
  const preview = v.options && v.phase === "READY";
  const label = preview
    ? "Показати варіанти"
    : v.round === 7
      ? "Відкрити ставки"
      : v.round === 6
        ? "Голосувати"
        : "Відкрити прийом";
  const remaining = Math.ceil(v.left / 1000) || (v.round === 8 ? 20 : 30);
  return (
    <>
      <label className="duration">
        Тривалість
        <select value={seconds} onChange={(e) => setSeconds(e.target.value)}>
          <option value="">
            {remaining} с
            {v.phase === "LOCKED" && v.left > 0 ? " · залишок" : ""}
          </option>
          {Array.from({ length: 176 }, (_, i) => i + 5)
            .filter((n) => n !== remaining || v.phase === "LOCKED")
            .map((n) => (
              <option key={n} value={n}>
                {n} с
              </option>
            ))}
        </select>
      </label>
      <button
        className="primary"
        onClick={() => send("open", seconds ? Number(seconds) : null)}
      >
        <span>{label}</span>
        <span className="start-clock">
          {" "}
          {preview ? "Кожні 2,5 с · потім таймер" : "▶ Запустити таймер ·"}{" "}
          {seconds || remaining} с
        </span>
      </button>
    </>
  );
}
function Host({ v }: { v: State }) {
  const [edit, Edit] = useState(false),
    [swap, Swap] = useState(-1);
  const p = v.phase,
    t = v.tools,
    lobby = p === "LOBBY",
    rank = ["STANDINGS", "FINISHED"].includes(p);
  return (
    <>
      <div className="spread">
        <small>Пульт</small>
        <small className="lime">
          ● {v.audio ? "ТБ + звук" : v.tv ? "ТБ без звуку" : "Онлайн · без ТБ"}
        </small>
      </div>
      <h3>
        {v.paused
          ? "Пауза"
          : lobby
            ? "Лобі · " + v.players.length + "/7"
            : rank
              ? "Результати"
              : p === "BUZZED"
                ? title(v)
                : p === "REVEALED"
                  ? "Розбір"
                  : v.round === 2
                    ? "Фрагмент " + String(v.number).padStart(2, "0")
                    : v.round === 5
                      ? "Малює " + v.players[v.artist]?.name
                      : v.text}
      </h3>
      {!lobby && !rank && (
        <div className="box">
          <small>Тільки тобі{v.category ? " · " + v.category : ""}</small>
          <b>{v.answer}</b>
        </div>
      )}
      {nextTurn(v) && (
        <p role="status" className="lime">
          {nextTurn(v)}
        </p>
      )}
      {p === "BUZZED" && v.demo && (
        <p>{t?.forced ? "Помилкова спроба" : "Усна спроба · " + title(v)}</p>
      )}
      {v.flags.length > 0 && (
        <p>Апеляція · {v.flags.map((i) => v.players[i].name).join(", ")}</p>
      )}
      {v.round === 6 && !rank && (
        <p>
          Виступає {v.players[v.artist].name} · Голосів {v.amount} / {v.target}{" "}
          {v.mean ? " · " + v.mean.toFixed(1) : ""}
        </p>
      )}
      {p === "OPTIONS" && (
        <p className="lime" role="status">
          Варіант {v.options?.length} з 4 · потім таймер на {v.duration / 1000}{" "}
          с
        </p>
      )}
      {v.round === 7 && !rank && (
        <p>
          Прийнято · {v.amount}/{v.rows.length}
        </p>
      )}
      {v.choiceReport &&
        !rank &&
        ["OPEN", "LOCKED", "REVEALED"].includes(p) &&
        v.amount > 0 && (
          <div className="choices" aria-live="polite">
            {v.choiceReport
              .filter((x) => x.answer)
              .map((x) => (
                <div key={x.name} data-recorded={x.answer ? true : undefined}>
                  <b>{x.name}</b>{" "}
                  <span
                    className={
                      x.answer ? (x.correct ? "lime" : "incorrect") : "muted"
                    }
                  >
                    {x.answer
                      ? (x.correct ? "✓ " : "✕ ") + x.answer
                      : p === "OPEN"
                        ? "Чекаємо…"
                        : "Без відповіді"}
                  </span>
                  {p === "REVEALED" && (
                    <strong>
                      {x.delta > 0 ? "+" : ""}
                      {x.delta} б.
                    </strong>
                  )}
                </div>
              ))}
          </div>
        )}
      {p === "LOCKED" && !v.paused && (
        <p className="lime">
          {!v.canOpen && v.blocked.length
            ? "Спроби вичерпано"
            : v.left > 0
              ? "Прийом закрито"
              : "Час вийшов"}
        </p>
      )}
      {[2, 4].includes(v.round) && ["OPEN", "READY", "LOCKED"].includes(p) && (
        <>
          <small>Тривалість</small>
          <div className="row">
            {[1, 3, 5].map((n) => B("▶ " + n + " с", "clip", n))}
            {B("Ⅱ / ▶", "toggleAudio")}
          </div>
          {v.warning && <p>{v.warning}</p>}
        </>
      )}
      {lobby && (
        <small className="show-count">
          Раундів · {v.stageCount}　Завдань · {v.count}
        </small>
      )}
      {lobby && (
        <div className="roster">
          {v.players.map((x, i) => (
            <div key={i}>
              <span
                className={v.online[i] ? "lime" : "incorrect"}
                aria-label={v.online[i] ? "На зв’язку" : "Поза мережею"}
              >
                {v.online[i] ? "●" : "○"}
              </span>{" "}
              {x.name} {v.teams && v.groups[x.team]}{" "}
              {v.teams && v.players.findIndex((y) => y.team === x.team) === i
                ? "★"
                : ""}
            </div>
          ))}
        </div>
      )}
      {rank && (
        <div className="box">
          Перше місце
          <b>
            {v.ranked[0]?.name} · {v.ranked[0]?.points} б.
          </b>
        </div>
      )}
      {(lobby || p === "STANDINGS") && (
        <button
          className="flat"
          onClick={() =>
            confirm(
              "Поточні бали збережуться. Наступні бали підуть в окремий рахунок. Перемкнути режим?",
            ) && send("mode", !v.teams)
          }
        >
          {v.temporary
            ? "Тимчасові команди"
            : v.teams
              ? "Команди 3 + 4"
              : "Кожен за себе"}{" "}
          ⇄
        </button>
      )}
      {v.running && (
        <div className="live-time lime">
          ● Прийом відкрито · <Clock v={v} />
          <TimeBar v={v} />
        </div>
      )}
      {lobby && v.teams && v.players.length !== 7 && (
        <p className="muted">
          Для команд потрібно 7 гравців. Зараз можна почати в особистому режимі.
        </p>
      )}
      {lobby && v.teams && (
        <details>
          <summary>Склад команд</summary>
          <div className="stack">
            {v.groups.map((x, i) => (
              <button
                key={i}
                onClick={() => {
                  const name = prompt("Назва команди", x);
                  if (name) send("group", [i, name]);
                }}
              >
                {x} ✎
              </button>
            ))}
            {B("Перемішати", "shuffle")}Виберіть двох для обміну
            {v.players.map((x, i) => (
              <button
                key={i}
                className={swap === i ? "primary" : ""}
                onClick={() => {
                  if (swap < 0) Swap(i);
                  else {
                    send("swap", [swap, i]);
                    Swap(-1);
                  }
                }}
              >
                {x.name} · {v.groups[x.team]}
              </button>
            ))}
          </div>
        </details>
      )}
      {t && (
        <details>
          <summary>Боти · {v.online.filter(Boolean).length}/7</summary>
          <div className="stack">
            {B(
              t.auto ? "Стоп автогри" : "▶ Автогра",
              "demo",
              ["auto"],
              "primary",
            )}
            {B("Наступний хід", "demo", ["step"])}
            {B(
              "Одночасний старт",
              "demo",
              ["race"],
              "flat",
              !["OPEN", "DRAW"].includes(p),
            )}
            {B("Швидкість ×" + t.speed, "demo", ["speed"])}
            {B(
              "Помилка → інший бот",
              "demo",
              ["miss"],
              "pink",
              ![1, 2, 3, 4, 5, 8].includes(v.round) ||
                !["READY", "OPEN", "DRAW", "BUZZED"].includes(p),
            )}
            {!lobby && !rank && B("Повторити питання", "repeat")}
            {v.players.map((x, i) => (
              <div key={i} className="row">
                {x.name}
                {B(t.offline.includes(i) ? "Повернути" : "Вимкнути", "demo", [
                  "drop",
                  i,
                ])}
                {B("Грати", "demo", ["take", i])}
              </div>
            ))}
          </div>
        </details>
      )}
      <details>
        <summary>Керування</summary>
        <div className="stack">
          <button onClick={() => Edit(!edit)}>Редактор завдань</button>
          {edit && (
            <Editor
              key={v.sessionId}
              socket={socket}
              lobby={lobby}
              sessionId={v.sessionId}
              revision={v.revision}
            />
          )}
          {(lobby || p === "STANDINGS") && (
            <>
              {(!v.teams || v.temporary > 0) &&
                v.rounds[0] !== 7 &&
                v.players.length === 7 && (
                  <button
                    onClick={() =>
                      confirm(
                        "Бали команди отримає кожен її учасник лише за наступний раунд. Змінити режим?",
                      ) && send("temporary")
                    }
                  >
                    {v.temporary
                      ? "Скасувати тимчасові команди"
                      : "На раунд у команди"}
                  </button>
                )}
              {v.rounds.some((n) => n !== 7) && (
                <small>Поставити наступним</small>
              )}
              {v.rounds
                .filter((n) => n !== 7)
                .map((n) => B(rounds[n], "order", n))}
            </>
          )}
          {!lobby && !rank && (
            <>
              {B("Пропустити питання", "skip")}
              {B("Пропустити раунд", "skip", true)}
            </>
          )}
          {lobby && (
            <>
              {B("Джокер ×2 · " + (v.jokers ? "так" : "ні"), "rules", "joker")}
              {B("Апеляції · " + (v.appeals ? "так" : "ні"), "rules", "appeal")}
            </>
          )}
          <details>
            <summary>Звуки</summary>
            <div className="stack">
              {B(
                "Музика таймера · " + (v.timerMusic ? "увімкнено" : "вимкнено"),
                "timerMusic",
                !v.timerMusic,
              )}
              {["Оплески", "Сміх", "Барабан", "Цвіркуни", "Провал"].map(
                (x, i) => B(x, "sound", i),
              )}
              {B("Зупинити", "stop")}
            </div>
          </details>
          <details>
            <summary>Номінації</summary>
            <div className="stack">
              {v.jokes.map((x, i) => (
                <button
                  key={i}
                  onClick={() => {
                    const name = prompt("Нова назва", x);
                    if (name)
                      send(
                        "jokes",
                        v.jokes.map((y, j) => (j === i ? name : y)),
                      );
                  }}
                >
                  {x} ✎
                </button>
              ))}
            </div>
          </details>

          {B("Скасувати бали", "undo")}
          {v.rows.map((x) => (
            <div key={x.key} className="row">
              {x.name} · {x.points}
              {B("−1", "adjust", [x.key, -1])}
              {B("+1", "adjust", [x.key, 1])}
            </div>
          ))}
          {B(v.demo ? "До живої гри" : "Репетиція · 7 ботів", "switch")}
          <button onClick={() => confirm("Завершити гру?") && send("finish")}>
            Завершити
          </button>
          <button
            className="pink"
            onClick={() =>
              confirm("Скинути поточну гру разом з усіма балами?") &&
              send("reset")
            }
          >
            Скинути гру
          </button>
        </div>
      </details>
      <div className="bottom">
        {v.paused ? (
          B("Продовжити", "pause", null, "primary")
        ) : (
          <>
            {lobby && (
              <>
                {!t && B("Репетиція · 7 ботів", "switch")}
                {B(
                  "Почати гру →",
                  "advance",
                  null,
                  "primary",
                  !v.players.length || (v.teams && v.players.length !== 7),
                )}
              </>
            )}
            {p === "DRAW" && B("Очистити поле", "erase")}
            {["WAGER", "BETLOCK"].includes(p) &&
              B("Зафіксувати ставки → питання", "answers", null, "primary")}
            {p === "ANSWER" && B("До перевірки", "lock", null, "primary")}
            {p === "CHECK" &&
              Object.entries(v.answers).map(([k, a]) => (
                <div key={k}>
                  {v.rows.find((x) => x.key === k)?.name} · {a}
                  <div className="row">
                    {B(
                      "Так",
                      "verdict",
                      [k, true],
                      v.verdict[k] ? "primary" : "flat",
                    )}
                    {B(
                      "Ні",
                      "verdict",
                      [k, false],
                      v.verdict[k] === false ? "pink" : "flat",
                    )}
                  </div>
                </div>
              ))}
            {["READY", "LOCKED"].includes(p) && v.canOpen && (
              <StartTimer key={v.questionInstanceId + p} v={v} />
            )}
            {p === "BUZZED" && (
              <>
                {v.options ? (
                  <>
                    <small>Який варіант названо?</small>
                    <div className="host-options">
                      {v.options.map((x, i) => (
                        <button
                          className="flat"
                          key={i}
                          onClick={() => send("judge", i)}
                        >
                          <span>{i + 1}</span> <b>{x}</b>
                        </button>
                      ))}
                    </div>
                  </>
                ) : [3, 4].includes(v.round) ? (
                  <>
                    <small>
                      {v.round === 3
                        ? "Назва · Виконавець"
                        : "Назва · Виконавець · Жанр"}
                    </small>
                    <div className="row">
                      {(v.round === 3 ? [1, 2] : [1, 2, 3]).map((n) =>
                        B("+" + n, "judge", n, "primary"),
                      )}
                    </div>
                  </>
                ) : (
                  B("Так　+" + v.price, "judge", true, "primary")
                )}
                {!v.options && B("Ні　×", "judge", false, "pink")}
                {B("Зняти блокування", "release")}
              </>
            )}
            {p === "OPEN" && B("Закрити прийом", "lock")}
            {(p === "CHECK" ||
              (v.round !== 7 &&
                !(["READY", "BUZZED"].includes(p) && v.options) &&
                ["OPEN", "READY", "LOCKED", "BUZZED", "DRAW", "VOTE"].includes(
                  p,
                ))) &&
              B(
                v.round === 6 ? "Закрити голосування" : "Розкрити відповідь",
                "reveal",
                null,
                p === "OPEN" ? "primary" : "flat",
              )}
            {["STANDINGS", "REVEALED"].includes(p) &&
              B("Далі →", "advance", null, "primary")}
            {(!lobby || t?.auto) && p !== "FINISHED" && B("Ⅱ Пауза", "pause")}
          </>
        )}
      </div>
    </>
  );
}
function Entry({ bet, max }: { bet: boolean; max: number }) {
  const [val, V] = useState("");
  return (
    <>
      <input
        placeholder={bet ? "Ставка від 0 до " + max : "Відповідь"}
        type={bet ? "number" : "text"}
        step=".1"
        value={val}
        onChange={(e) => V(e.target.value)}
      />
      {B(
        "Підтвердити",
        bet ? "wager" : "answer",
        bet ? Number(val) : val,
        "primary",
      )}
    </>
  );
}
function Buzz({ v }: { v: State }) {
  const me = v.me,
    p = v.phase,
    blocked = v.blocked.includes(v.players[me].key);
  return B(
    blocked
      ? "Пас"
      : p === "BUZZED"
        ? v.winner === me
          ? "Твій хід!"
          : title(v)
        : ["OPEN", "DRAW"].includes(p) && v.allowed
          ? "Я знаю!"
          : "Чекай",
    "buzz",
    null,
    "buzz primary",
    !["OPEN", "DRAW"].includes(p) || !v.allowed,
  );
}
function Player({ v }: { v: State }) {
  const me = v.me,
    x = v.players[me],
    row = v.ranked.find((a) => a.key === x.key)!,
    p = v.phase,
    blocked = v.blocked.includes(x.key);
  return (
    <>
      <div className="spread">
        <div className="row">
          <b className="avatar" style={{ background: colors[x.color] }}>
            {icons[x.avatar]}
          </b>
          {row.name}
        </div>
        <b>{row.points} б.</b>
      </div>
      {p === "READY" && v.round <= 4 && v.joker && B("Джокер ×2", "joker")}
      {v.double && <small>×2</small>}
      {p === "REVEALED" && v.options && !v.paused ? (
        <div className="personal-result" role="status">
          <small className={v.choiceCorrect ? "lime" : "incorrect"}>
            {v.choice === undefined
              ? "Без відповіді"
              : v.choiceCorrect
                ? "✓ Правильно"
                : "✕ Не вгадали"}
          </small>
          <h3>
            {row.delta > 0 ? "+" : ""}
            {row.delta} б.
          </h3>
          <div className="box">
            <small>Правильна відповідь</small>
            <b>{v.answer}</b>
          </div>
          {v.choice !== undefined && !v.choiceCorrect && (
            <p>Ваш варіант · {v.options[v.choice]}</p>
          )}
        </div>
      ) : v.paused ||
        ["LOBBY", "STANDINGS", "FINISHED", "REVEALED"].includes(p) ? (
        <>
          <h3 style={{ margin: "auto" }}>
            {v.paused
              ? "Пауза"
              : p === "LOBBY"
                ? "Ти у грі!"
                : p === "REVEALED"
                  ? row.delta
                    ? (row.delta > 0 ? "+" : "") + row.delta + " б."
                    : v.round === 6
                      ? v.mean + " б."
                      : v.answer
                  : row.rank + " місце"}
          </h3>
          <p>
            {p === "LOBBY"
              ? "Чекаємо на старт"
              : p === "REVEALED" && row.delta
                ? v.answer
                : row.name + " · " + row.points + " б."}
          </p>
        </>
      ) : v.options ? (
        <>
          <h3 className={v.round === 8 ? "song-artist" : undefined}>
            {v.text}
          </h3>
          <div className="quiz-list">
            {v.options.map((option, i) => (
              <div key={i} className="quiz-option">
                <span>{i + 1}</span>
                {option}
              </div>
            ))}
          </div>
          {["OPEN", "BUZZED"].includes(p) && <Buzz v={v} />}
          <p role="status" className="lime">
            {blocked ? (
              "Не вгадали · спробуйте в наступному питанні"
            ) : p === "READY" ? (
              "Чекаємо, поки ведучий покаже варіанти"
            ) : p === "OPTIONS" ? (
              "Варіант " + v.options.length + " з 4 · зачекайте"
            ) : p === "OPEN" ? (
              <>
                {v.teams && nextTurn(v) ? "Ваш хід" : "Залишилось"} ·{" "}
                <Clock v={v} />
              </>
            ) : p === "BUZZED" ? (
              v.winner === me ? (
                "Назвіть відповідь уголос"
              ) : (
                "Відповідає " + title(v)
              )
            ) : (
              "Прийом закрито"
            )}
          </p>
        </>
      ) : v.round === 7 ? (
        <>
          <h3>{v.text}</h3>
          {!v.captain ? (
            "Відповідає капітан"
          ) : (p === "WAGER" && v.bet === undefined) ||
            (p === "ANSWER" && !v.submitted) ? (
            <Entry key={p} bet={p === "WAGER"} max={Math.max(0, row.points)} />
          ) : p === "READY" ? (
            "Чекаємо на старт"
          ) : (
            "Прийнято · чекаємо"
          )}
        </>
      ) : v.round === 6 ? (
        <>
          <h3 style={{ marginTop: "auto" }}>
            {x.key === v.players[v.artist].key ? v.text : "Твоя оцінка"}
          </h3>
          {x.key === v.players[v.artist].key ? (
            <p>{v.genre} · Твій виступ</p>
          ) : (
            <div className="row" style={{ marginBottom: "auto" }}>
              {[1, 2, 3, 4, 5].map((n) =>
                B(
                  String(n),
                  "vote",
                  n,
                  v.vote === n ? "primary" : "flat",
                  p !== "VOTE" || !!v.vote,
                ),
              )}
            </div>
          )}
          {v.vote && <p>Голос зараховано</p>}
        </>
      ) : v.round === 5 && me === v.artist ? (
        <>
          <small>Намалюй пісню</small>
          <h3>{v.answer}</h3>
          <p role="status" className="lime">
            {p === "DRAW" ? (
              <>
                Малюй пальцем · <Clock v={v} />
              </>
            ) : p === "READY" ? (
              "Ведучий має натиснути «Почати малювання»"
            ) : p === "BUZZED" ? (
              "Гравець відповідає. Малювання на паузі."
            ) : (
              "Малювання зупинено"
            )}
          </p>
          <Canvas lines={v.strokes} send={p === "DRAW" ? send : undefined} />
          {p === "DRAW" && (
            <div className="bottom">
              {B("Назад", "erase", false)}
              {B("Очистити", "erase", true)}
            </div>
          )}
        </>
      ) : (
        <>
          <small>
            {v.allowed && nextTurn(v)
              ? v.teams
                ? "Хід вашої команди"
                : "Ваш шанс"
              : "Вгадай пісню"}
          </small>
          <Buzz v={v} />
          <p>
            {blocked
              ? "Спробуй у наступному питанні"
              : v.allowed && ["OPEN", "DRAW"].includes(p)
                ? "Натисни, щоб відповісти"
                : "Чекаємо на рішення"}
          </p>
        </>
      )}
      {v.appeals && p === "REVEALED" && B("Апеляція", "appeal")}
    </>
  );
}
function App() {
  const [waiting, W] = useState(false),
    [v, set] = useState<State>(),
    [error, E] = useState(""),
    [online, O] = useState(false);
  report = E;
  useEffect(() => {
    socket.on("connect", () => {
      O(true);
      if (host || tv || localStorage[role]) hello();
    });
    socket.on("disconnect", (reason) => {
      if (reason === "io server disconnect") {
        set(undefined);
        localStorage.removeItem(role);
        O(true);
        E("Пульт під’єднано на іншому пристрої");
      } else O(false);
    });
    socket.on("waiting", () => W(true));
    socket.on("state", (s) => {
      W(false);
      state = s;
      set(s);
    });
    socket.on("switch", () => {
      set(undefined);
      W(false);
      localStorage.removeItem(role);
      E("");
    });
    socket.connect();
  }, []);
  asPlayer = (v?.tools?.take ?? -1) >= 0;
  return (
    <>
      {(!online || error) && (
        <button className="notice" onClick={() => E("")}>
          {online ? error : "Відновлюємо зв’язок…"}
        </button>
      )}
      {tv ? (
        v && <TV v={v} />
      ) : (
        <div
          className={"phone " + (!host || asPlayer ? "player" : "")}
          data-quiz={
            (v?.options && !["STANDINGS", "FINISHED"].includes(v.phase)) ||
            undefined
          }
        >
          {v?.demo && <small className="lime">● Репетиція</small>}
          {waiting ? (
            <h3>РЕПЕТИЦІЯ · Чекаємо на повернення до гри</h3>
          ) : !v ? (
            host ? (
              <h3>Відскануйте приватний QR на Mac</h3>
            ) : (
              <Join />
            )
          ) : host && !asPlayer ? (
            <Host v={v} />
          ) : (
            <>
              {asPlayer && B("Повернути бота", "demo", ["take", v.tools!.take])}
              <Player v={{ ...v, me: asPlayer ? v.tools!.take : v.me }} />
            </>
          )}
        </div>
      )}
    </>
  );
}
createRoot(document.querySelector("#root")!).render(
  role === "setup" ? <Setup /> : <App />,
);
