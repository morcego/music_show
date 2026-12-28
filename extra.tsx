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
        if (send) {
          flush();
          start.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }
      }}
      onPointerMove={move}
      onPointerUp={flush}
    />
  );
}
export function Editor({ socket }: { socket: Socket }) {
  const [pack, P] = useState<Question[]>([]),
    [finales, setFinales] = useState<Question[]>([]),
    [list, L] = useState<string[]>([]),
    [status, S] = useState<string[]>([]),
    [i, I] = useState(0),
    [msg, M] = useState("");
  function request(op: string, data: unknown = pack) {
    socket.emit(
      "editor",
      op,
      data,
      (a: {
        error: string;
        pack: Question[];
        report: string[];
        finales: Question[];
        files: string[];
      }) => {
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
  function change(p: Question[], n = i) {
    P(p);
    I(n);
    S([]);
    M("Є незбережені зміни");
  }
  function set(field: string, value: unknown) {
    change(pack.map((x, j) => (j === i ? { ...x, [field]: value } : x)));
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
        <button onClick={() => request("demo")}>Демо</button>
        <button onClick={() => request("template")}>Шаблон · 55</button>
      </div>
      {q && (
        <>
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
                      pack.map((x, j) => (j === target ? chosen : x)),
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
                {j + 1}. {rounds[x.round]} · {x.text || "Порожньо"}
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
          <button onClick={() => request("save")}>Зберегти й перевірити</button>
          <button className="primary" onClick={() => request("apply")}>
            Застосувати в лобі
          </button>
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
      <p>{msg}</p>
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
export async function unlock() {
  ctx ??= new AudioContext();
  await ctx.resume();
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
