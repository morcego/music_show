import { issue } from "./validation.ts";
import { useEffect, useRef, useState } from "react";
import type { Question } from "./content.ts";
import type { Socket } from "socket.io-client";
export const rounds = [
  "",
  "Музичні факти",
  "Гей, секундочку!",
  "А можна людською мовою?",
  "Пісня змінила громадянство",
  "Намалюю тобі зорі",
  "Фрістайло",
  "Ва-банк",
  "Справжня пісня чи ChatGPT?",
];
type Lines = [number, number][][];
export function Canvas({
  lines,
  send,
}: {
  lines: Lines;
  send?: (op: string, v: unknown) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const start = useRef(false),
    pending = useRef<Lines[number]>([]);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 760, 340);
    ctx.lineWidth = 7;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = "#2c175f";
    for (const line of lines) {
      ctx.beginPath();
      if (line.length === 1) {
        const [x, y] = line[0];
        ctx.arc(760 * x, 340 * y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
        continue;
      }
      for (const [x, y] of line) ctx.lineTo(760 * x, 340 * y);
      ctx.stroke();
    }
  }, [lines]);
  function flush() {
    if (pending.current.length) {
      send?.("stroke", [start.current, pending.current]);
      pending.current = [];
      start.current = false;
    }
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget;
    if (!send || !c.hasPointerCapture(e.pointerId)) return;
    const b = c.getBoundingClientRect(),
      clamp = (n: number) => Math.max(0, Math.min(1, n));
    pending.current.push([
      clamp((e.clientX - b.x) / b.width),
      clamp((e.clientY - b.y) / b.height),
    ]);
    if (pending.current.length === 1) requestAnimationFrame(flush);
  }
  return (
    <canvas
      ref={ref}
      className={send ? "" : "board"}
      width="760"
      height="340"
      onPointerDown={(e) => {
        if (send && e.isPrimary) {
          e.preventDefault();
          flush();
          start.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }
      }}
      onPointerMove={move}
      onPointerUp={flush}
      onPointerCancel={flush}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}
export function Editor({
  socket,
  lobby,
  sessionId,
  revision,
}: {
  socket: Socket;
  lobby: boolean;
  sessionId: string;
  revision: number;
}) {
  const [pack, P] = useState<Question[]>([]),
    [finales, setFinales] = useState<Question[]>([]),
    [list, L] = useState<string[]>([]),
    [status, S] = useState<string[]>([]),
    [i, I] = useState(0),
    [msg, M] = useState("");
  function request(op: string, data: unknown = pack) {
    if (!socket.connected) return M("Підключіться до гри та спробуйте ще раз");
    socket.timeout(5000).emit(
      "editor",
      op,
      op === "apply" ? { pack: data, sessionId, revision } : data,
      (
        err: Error | null,
        a: {
          error: string;
          pack: Question[];
          report: string[];
          finales: Question[];
          files: string[];
        },
      ) => {
        if (err) return M("Сервер не підтвердив дію. Перевірте з’єднання.");
        if (a.error) return M(a.error);
        setFinales(a.finales);
        P(a.pack);
        S(a.report);
        L(a.files);
        I(Math.min(i, a.pack.length - 1));
        M(
          op === "apply"
            ? "Комплект закріплено за грою"
            : op === "save"
              ? "Чернетку збережено"
              : "",
        );
      },
    );
  }
  useEffect(() => {
    request("load");
  }, []);
  const q = pack[i];
  const readyQuestions = pack.filter((x) => !issue(x));
  const roundIds = [...new Set(readyQuestions.map((x) => x.round))];
  const incomplete = [...new Set(pack.map((x) => x.round))].filter(
    (id) => !roundIds.includes(id),
  );
  const excluded = new Set(
    pack.filter((x) => x.roundDisabled).map((x) => x.round),
  );
  const selected = roundIds.filter((id) => !excluded.has(id)).length;
  function selectRounds(ids: number[], enabled: boolean) {
    change(
      pack.map((x) =>
        ids.includes(x.round)
          ? { ...x, roundDisabled: enabled ? undefined : true }
          : x,
      ),
    );
  }
  function change(p: Question[], n = i) {
    P(p);
    I(n);
    S([]);
    M("Є незбережені зміни");
  }
  function set(field: string, value: unknown) {
    change(
      pack.map((x, j) =>
        j !== i
          ? x
          : field === "round"
            ? {
                ...x,
                round: Number(value),
                roundDisabled: excluded.has(Number(value)) || undefined,
              }
            : { ...x, [field]: value },
      ),
    );
  }
  function shift(step: number) {
    const a = [...pack];
    a.splice(i, 1);
    a.splice(i + step, 0, q);
    change(a, i + step);
  }
  return (
    <div className="stack">
      <div className="row">
        <button onClick={() => request("party")}>Вечірка</button>
        <button onClick={() => request("demo")}>Демо</button>
        <button onClick={() => request("template")}>Шаблон · 55</button>
      </div>
      {q && (
        <>
          <section className="selection stack" aria-label="Раунди гри">
            <div className="spread">
              <b>Раунди гри</b>
              <span className="lime">
                {selected} / {roundIds.length}
              </span>
            </div>
            <div className="row">
              <button onClick={() => selectRounds(roundIds, true)}>
                Обрати всі
              </button>
              <button onClick={() => selectRounds(roundIds, false)}>
                Зняти всі
              </button>
            </div>
            {roundIds.map((id) => (
              <label key={id} className="round-toggle">
                <input
                  type="checkbox"
                  aria-label={rounds[id]}
                  checked={!excluded.has(id)}
                  onChange={(e) => selectRounds([id], e.target.checked)}
                />
                <span>{rounds[id]}</span>
                <span className="muted">
                  {readyQuestions.filter((x) => x.round === id).length}
                </span>
              </label>
            ))}
            {incomplete.length > 0 && (
              <div className="muted">
                Без готових завдань ·{" "}
                {incomplete.map((id) => rounds[id]).join(", ")}
              </div>
            )}
            {!selected && roundIds.length > 0 && (
              <p>Оберіть хоча б один раунд.</p>
            )}
            {lobby ? (
              <button
                className="primary"
                disabled={!selected}
                onClick={() => request("apply")}
              >
                Застосувати в лобі
              </button>
            ) : (
              <p>Змінити раунди гри можна в лобі.</p>
            )}
            <button onClick={() => request("save")}>
              Зберегти й перевірити
            </button>
          </section>
          {msg && (
            <p className="editor-status" role="status">
              {msg}
            </p>
          )}
          <small>Завдання комплекту</small>
          {pack.some((x) => x.round === 7) && (
            <label>
              Замінити фінал
              <select
                value=""
                onChange={(e) => {
                  const target = pack.findIndex((x) => x.round === 7);
                  const chosen = finales[Number(e.target.value)];
                  if (chosen && target >= 0)
                    change(
                      pack.map((x, j) =>
                        j === target
                          ? {
                              ...chosen,
                              roundDisabled: excluded.has(7) || undefined,
                            }
                          : x,
                      ),
                      target,
                    );
                }}
              >
                <option value="" disabled>
                  Оберіть категорію
                </option>
                {finales.map((x, j) => (
                  <option key={j} value={j}>
                    {x.category}
                  </option>
                ))}
              </select>
            </label>
          )}
          <select value={i} onChange={(e) => I(+e.target.value)}>
            {pack.map((x, j) => (
              <option key={j} value={j}>
                {j + 1}. {excluded.has(x.round) ? "Вимкнено · " : ""}
                {rounds[x.round]} · {x.text || "Порожньо"}
              </option>
            ))}
          </select>
          <div className="row">
            <button disabled={!i} onClick={() => shift(-1)}>
              ↑
            </button>
            <button disabled={i === pack.length - 1} onClick={() => shift(1)}>
              ↓
            </button>
            <button
              onClick={() =>
                change([...pack.slice(0, i), q, ...pack.slice(i)], i + 1)
              }
            >
              Копія
            </button>
            <button
              disabled={pack.length === 1}
              onClick={() =>
                change(
                  pack.filter((_, j) => j !== i),
                  Math.max(0, i - 1),
                )
              }
            >
              Вилучити
            </button>
          </div>
          <label>
            Раунд
            <select
              value={q.round}
              onChange={(e) => set("round", +e.target.value)}
            >
              {rounds.slice(1).map((r, j) => (
                <option key={r} value={j + 1}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          {Object.entries({
            text: "Текст",
            answer: "Відповідь",
            artist: "Виконавець",
            genre: "Жанр / костюм",
            source: "Джерело",
          }).map(([field, label]) => (
            <label key={field}>
              {label}
              <input
                value={String(q[field as keyof Question] || "")}
                onChange={(e) => set(field, e.target.value)}
              />
            </label>
          ))}
          {q.round === 7 && (
            <label>
              Категорія до ставки
              <input
                maxLength={48}
                value={q.category || ""}
                onChange={(e) => set("category", e.target.value)}
              />
            </label>
          )}
          {q.round === 8 && (
            <label>
              Оригінальна назва для розкриття
              <input
                value={q.originalTitle || ""}
                onChange={(e) => set("originalTitle", e.target.value)}
              />
            </label>
          )}
          {(q.round === 1 || q.round === 8) &&
            [0, 1, 2, 3].map((n) => (
              <input
                key={n}
                placeholder={"Варіант " + (n + 1)}
                value={q.options?.[n] || ""}
                onChange={(e) => {
                  const a = [...(q.options || ["", "", "", ""])];
                  a[n] = e.target.value;
                  set("options", a);
                }}
              />
            ))}
          {(["audio", "image"] as const).map((f) => (
            <label key={f}>
              {f === "audio" ? "Аудіо" : "Зображення"}
              <select
                value={q[f] || ""}
                onChange={(e) => set(f, e.target.value)}
              >
                <option value="">Немає</option>
                {list.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Початок, с
            <input
              type="number"
              value={q.offset || 0}
              onChange={(e) => set("offset", +e.target.value)}
            />
          </label>
          {q.round === 2 && (
            <button onClick={() => set("decrease", !q.decrease)}>
              Бали · {q.decrease ? "3 / 2 / 1" : "1"}
            </button>
          )}
          <div className="box">
            <small>Передперегляд</small>
            <b>{q.text}</b>
            {q.options?.join(" / ")}
            <p className="lime">
              {q.answer} {q.artist} {q.genre}
            </p>
          </div>

          <button onClick={() => request("save")}>Зберегти зміни</button>
          <a
            download="chapati.json"
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(JSON.stringify(pack, null, 2))
            }
          >
            Експорт JSON
          </a>
          <label>
            Імпорт JSON
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  const f = e.target.files?.[0];
                  if (f && f.size < 200000)
                    request("save", JSON.parse(await f.text()));
                  else M("Файл завеликий");
                } catch {
                  M("Помилка JSON");
                }
              }}
            />
          </label>
        </>
      )}

      {status.length > 0 && (
        <details>
          <summary>
            Готово · {status.filter((x) => x === "Готово").length}/{pack.length}
          </summary>
          {status.map((x, j) => (
            <p key={j}>
              {j + 1} · {x}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
type Cue = { src?: string; duration: number; offset: number; effect?: boolean };
let ctx: AudioContext | undefined,
  source: AudioBufferSourceNode | undefined,
  generation = 0,
  timer: number;
const verdictClips = { win: ["win", "win2"], miss: ["miss", "miss2"] } as const;
const jokeOrder = [5, 1, 6, 2, 7, 3, 8, 4] as const;
const spokenClips = {
  win: jokeOrder.map((i) => `win-joke${i}` as const),
  miss: jokeOrder.map((i) => `miss-joke${i}` as const),
};
type Verdict = keyof typeof verdictClips;
type Track =
  | (typeof spokenClips)[Verdict][number]
  | "countdown"
  | "press"
  | (typeof verdictClips)[Verdict][number];
const tracks = new Map<Track, Promise<AudioBuffer | null>>();
function loadTrack(context: AudioContext, name: Track) {
  const cached = tracks.get(name);
  if (cached) return cached;
  const request = fetch("/" + name + ".mp3")
    .then((r) => r.arrayBuffer())
    .then((data) => context.decodeAudioData(data))
    .catch(() => {
      tracks.delete(name);
      return null;
    });
  tracks.set(name, request);
  return request;
}
// Keep the clock running while the TV plays a wrong-answer cue.
let duckUntil = 0;
export function useGameSounds(
  socket: Socket,
  question: string,
  paused: boolean,
  spoken: boolean,
) {
  const next = useRef({ win: 0, miss: 0 });
  useEffect(() => {
    if (paused) return;
    const current = new Set<AudioBufferSourceNode>();
    let version = 0;
    function stop() {
      for (const node of current) node.stop();
      current.clear();
      duckUntil = 0;
    }
    async function play(name: Track, line?: Track) {
      const context = ctx;
      if (!context) return;
      const token = ++version;
      stop();
      const [effect, voice] = await Promise.all([
        loadTrack(context, name),
        line ? loadTrack(context, line) : null,
      ]);
      if (version !== token) return;
      function start(
        ctx: AudioContext,
        buffer: AudioBuffer,
        level: number,
        delay: number,
      ) {
        const source = ctx.createBufferSource();
        const volume = ctx.createGain();
        volume.gain.value = level;
        source.buffer = buffer;
        source.connect(volume).connect(ctx.destination);
        current.add(source);
        source.onended = () => current.delete(source);
        source.start(ctx.currentTime + delay);
      }
      if (effect) start(context, effect, voice ? 0.23 : 1, 0);
      if (voice) start(context, voice, 1, 0.12);
      if (name !== "press")
        duckUntil =
          context.currentTime +
          Math.max(effect?.duration ?? 0, (voice?.duration ?? 0) + 0.12);
    }
    const press = () => play("press");
    function verdict(result: Verdict) {
      const clips = verdictClips[result],
        lines = spokenClips[result];
      const index = next.current[result]++;
      void play(
        clips[index % clips.length],
        spoken ? lines[index % lines.length] : undefined,
      );
    }
    socket.on("buttonPress", press);
    socket.on("verdictSound", verdict);
    return () => {
      version++;
      stop();
      socket.off("buttonPress", press);
      socket.off("verdictSound", verdict);
    };
  }, [socket, question, paused, spoken]);
}
export function useCountdown(
  active: boolean,
  question: string,
  left: number,
  level: number,
  onError: (message: string) => void,
) {
  const loudness = useRef<GainNode | null>(null);
  const gain = level / 50;
  useEffect(() => {
    const node = loudness.current;
    if (node) node.gain.setTargetAtTime(gain, node.context.currentTime, 0.025);
  }, [gain]);
  const remaining = useRef(left);
  remaining.current = left;
  useEffect(() => {
    const context = ctx;
    if (!active || !context) return;
    const end = performance.now() + remaining.current;
    let cancelled = false;
    let music: AudioBufferSourceNode | undefined;
    const volume = context.createGain();
    const master = context.createGain();
    loudness.current = master;
    master.gain.value = gain;
    master.connect(context.destination);
    void loadTrack(context, "countdown").then((buffer) => {
      const seconds = (end - performance.now()) / 1000;
      if (cancelled || seconds <= 0) return;
      if (!buffer || context.state !== "running") {
        onError("Музика недоступна. Відкрийте «Звук» і повторіть перевірку.");
        return;
      }
      const now = context.currentTime;
      music = context.createBufferSource();
      music.buffer = buffer;
      music.loop = true;
      music.connect(volume).connect(master);
      const fade = Math.min(0.25, seconds / 2);
      volume.gain.setValueAtTime(0, now);
      const quietEnd = Math.min(duckUntil, now + seconds - fade);
      if (quietEnd > now + 2 * fade) {
        volume.gain.linearRampToValueAtTime(0.15, now + fade);
        volume.gain.setValueAtTime(0.15, quietEnd - fade);
        volume.gain.linearRampToValueAtTime(1, quietEnd);
      } else volume.gain.linearRampToValueAtTime(1, now + fade);
      volume.gain.setValueAtTime(1, now + seconds - fade);
      volume.gain.linearRampToValueAtTime(0, now + seconds);
      music.start(
        now,
        (buffer.duration - (seconds % buffer.duration)) % buffer.duration,
        seconds,
      );
    });
    return () => {
      cancelled = true;
      loudness.current = null;
      if (!music) {
        master.disconnect();
        return;
      }
      music.onended = () => master.disconnect();
      const now = context.currentTime;
      volume.gain.cancelScheduledValues(now);
      volume.gain.setTargetAtTime(0, now, 0.015);
      music.stop(now + 0.08);
    };
  }, [active, question]);
}
export async function unlock() {
  if (!ctx || ctx.state === "closed") ctx = new AudioContext();
  await ctx.resume();
  for (const name of [
    "countdown",
    "press",
    ...verdictClips.win,
    ...verdictClips.miss,
    ...spokenClips.win,
    ...spokenClips.miss,
  ] as const)
    void loadTrack(ctx, name);
  return ctx.state === "running";
}
export function useCue(socket: Socket, stopKey: string) {
  const [label, L] = useState("");
  function stop() {
    if (ctx?.state === "suspended") void ctx.resume();
    generation++;
    source?.stop();
    source = undefined;
    clearTimeout(timer);
    L("");
  }
  useEffect(() => {
    stop();
  }, [stopKey]);
  useEffect(() => {
    async function play(c: Cue | null) {
      stop();
      if (!c) return;
      const n = generation;
      function silent() {
        L("Беззвучний фрагмент · " + c!.duration + " с");
        timer = window.setTimeout(stop, c!.duration * 1000);
      }
      if (!c.src) return silent();
      try {
        if (!ctx) throw Error();
        if (ctx.state === "suspended") await ctx.resume();
        if (ctx.state !== "running") throw Error();
        const buffer = await ctx.decodeAudioData(
          await (await fetch(c.src)).arrayBuffer(),
        );
        if (n !== generation) return;
        if (!c.effect && buffer.duration + 0.001 < c.offset + c.duration)
          throw Error();
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        L("▶ " + c.duration + " с");
        source.onended = () => {
          if (generation === n) {
            source = undefined;
            L("");
          }
        };
        source.start(0, c.offset, c.duration);
      } catch {
        if (n === generation) {
          socket.emit("warning", true);
          silent();
        }
      }
    }
    async function toggleAudio() {
      if (!ctx || !source) return;
      if (ctx.state === "running") {
        await ctx.suspend();
        L("Ⅱ Пауза");
      } else {
        await ctx.resume();
        L("▶ Відтворення");
      }
    }
    socket.on("toggleAudio", toggleAudio);
    socket.on("cue", play);
    socket.on("disconnect", stop);
    return () => {
      socket.off("toggleAudio", toggleAudio);
      socket.off("cue", play);
      socket.off("disconnect", stop);
      stop();
    };
  }, []);
  return label;
}
