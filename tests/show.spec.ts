import { test, expect, type Page, type Browser } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
let proc: ChildProcess;
const port = String(12327 + Number(process.env.TEST_PARALLEL_INDEX || 0));
const file = ".cache/e2e-" + port + ".sqlite";
async function start() {
  proc = spawn(process.execPath, ["server.ts"], {
    env: { ...process.env, PORT: port, DB_FILE: file },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await once(proc.stdout!, "data");
}
function saved() {
  const db = new DatabaseSync(file, { timeout: 3000 });
  const state = JSON.parse(
    String(db.prepare("select data from saves").get()!.data),
  );
  db.close();
  return state;
}
test.beforeEach(async () => {
  mkdirSync(".cache", { recursive: true });
  rmSync(file, { force: true });
  await start();
});
test.afterEach(async () => {
  proc.kill();
  await once(proc, "exit");
});
async function page(b: Browser, path: string, width = 390, height = 844) {
  const p = await b.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: width < 600,
    baseURL: "http://127.0.0.1:" + port,
  });
  p.on("pageerror", (err) => {
    throw err;
  });
  await p.route("**/*", (r) => {
    expect(new URL(r.request().url()).hostname).toBe("127.0.0.1");
    return r.continue();
  });
  await p.goto(path);
  return p;
}
async function hostPage(b: Browser) {
  const h = await page(b, "/setup");
  await expect(h.locator("img")).toBeVisible();
  const pair = (await h.locator("img").getAttribute("src"))!;
  const url = await decode(pair);
  await h.goto("/host#" + url.split("#")[1]);
  await expect(h.getByText("Пульт")).toBeVisible();
  h.on("dialog", (d) => d.accept());
  return h;
}
import jsQR from "jsqr";
import { PNG } from "pngjs";
async function decode(data: string) {
  const img = PNG.sync.read(Buffer.from(data.split(",")[1], "base64"));
  return (jsQR as unknown as typeof import("jsqr").default)(
    new Uint8ClampedArray(img.data),
    img.width,
    img.height,
  )!.data;
}
async function click(p: Page, t: string) {
  await p.waitForTimeout(380);
  await p
    .getByText(t, { exact: true })
    .filter({ visible: true })
    .first()
    .click({ timeout: 5000 });
}
async function trackSounds(tv: Page) {
  await tv.evaluate(() => {
    const names = new WeakMap<object, string>();
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () {
      const data = await read.call(this);
      const clip = this.url.match(/\/((?:win|miss)(?:2|-joke[1-8])?)\.mp3$/);
      if (clip) names.set(data, clip[1]);
      return data;
    };
    const decode = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function (...args) {
      const buffer = await decode.apply(this, args);
      const name = names.get(args[0]);
      if (name) names.set(buffer, name);
      return buffer;
    };
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const seconds =
        (this.buffer && names.get(this.buffer)) ||
        (this.buffer && Math.abs(this.buffer.duration - 1.6) < 0.05
          ? "press"
          : Math.round(this.buffer?.duration ?? 0));
      performance.mark("audio-" + seconds);
      this.addEventListener("ended", () =>
        performance.mark("ended-" + seconds),
      );
      original.apply(this, args);
    };
  });
  return (key: string) =>
    tv.evaluate((k) => performance.getEntriesByName(k).length, key);
}
async function answer(h: Page, p: Page, option: string) {
  await click(p, "Я знаю!");
  await h.locator(".host-options button").filter({ hasText: option }).click();
}
async function openChoices(h: Page) {
  await click(h, "Показати варіанти");
  await expect(h.locator(".live-time")).toBeVisible({ timeout: 11000 });
}
async function capture(p: Page, name: string) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(260);
  await p.screenshot({ path: ".cache/" + name + ".png", fullPage: true });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  if (name.startsWith("tv"))
    expect(
      await p.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true);
}
for (const teams of [false, true])
  test("Репетиція " + teams, async ({ browser }) => {
    const h = await hostPage(browser),
      tv = await page(browser, "/tv", 1280, 720);
    await click(tv, "Увімкнути звук і повний екран");
    await capture(tv, "tvLobby" + teams);
    const live = saved().live;
    await click(h, "Репетиція · 7 ботів");
    await expect(h.getByText("Лобі · 7/7")).toBeVisible();
    if (teams) await click(h, "Кожен за себе ⇄");
    await h.locator("summary").first().click();
    await click(h, "Швидкість ×1");
    await click(h, "▶ Автогра");
    await h.locator("summary").first().click();
    let last = "";
    for (let i = 0; i < 350; i++) {
      const s = saved().demo,
        key = s.pos + s.phase;
      if (key !== last) {
        last = key;
        console.log(key);
        await capture(tv, "tv" + teams + key);
        await capture(h, "host" + teams + key);
      }
      if (s.phase === "FINISHED") break;
      await h.waitForTimeout(250);
    }
    expect(saved().demo.phase).toBe("FINISHED");
    expect(saved().demo.performances.length).toBe(2);
    await h.getByText("Керування").click();
    await click(h, "До живої гри");
    await expect.poll(() => saved().active).toBe(false);
    expect(saved().live).toMatchObject({
      players: live.players,
      sessionId: live.sessionId,
      events: live.events,
      pack: live.pack,
      phase: live.phase,
      points: live.points,
    });
    await Promise.all([h.close(), tv.close()]);
  });
for (const teams of [false, true])
  test("Гості та фінал " + teams, async ({ browser }) => {
    const h = await hostPage(browser),
      tv = await page(browser, "/tv", 1920, 1080);
    await click(tv, "Увімкнути звук і повний екран");
    const guests: Page[] = [];
    for (let i = 0; i < 7; i++) {
      const p = await page(
        browser,
        "/play",
        i % 2 ? 390 : 360,
        i % 2 ? 844 : 740,
      );
      guests.push(p);
      await p.locator("input").fill("Гість" + i);
      await p.locator(".row").first().locator("button").nth(i).click();
      await click(p, "Увійти →");
      await expect(p.getByText("Ти у грі!")).toBeVisible();
    }
    const [artist, second, , , other] = guests;
    if (teams) await click(h, "Кожен за себе ⇄");
    const startGame = async () => {
      await click(h, "Почати гру →");
      await openChoices(h);
    };
    const next = async () => {
      await click(h, "Далі →");
      await expect.poll(() => saved().live.phase).not.toBe("REVEALED");
      if (saved().live.phase === "STANDINGS") await click(h, "Далі →");
    };
    const frame: string[] = [];
    other.on("websocket", (s) =>
      s.on("framereceived", (e) => frame.push(String(e.payload))),
    );
    await other.reload();
    await startGame();
    await expect(tv.locator(".responder")).toHaveCount(teams ? 2 : 7);
    if (teams) {
      await expect(tv.locator(".responder b")).toHaveText(["Неон", "Диско"]);
      await expect(tv.locator(".tv")).not.toContainText("Гість");
    }
    await click(artist, "Я знаю!");
    await expect(tv.locator(".responder[data-first]")).toContainText(
      teams ? "Неон" : "Гість0",
    );
    await expect(h.locator("h3").first()).toHaveText(teams ? "Неон" : "Гість0");
    await capture(tv, "tv-first-" + teams);
    await h.locator(".host-options button").first().click();
    await expect.poll(() => saved().live.points[teams ? "t0" : "0"]).toBe(1);
    await next();
    await click(h, "Відкрити прийом");
    await click(h, "▶ 1 с");
    await expect(tv.getByText(/Беззвучний/)).toBeVisible();
    await capture(artist, "player" + teams);
    const buzz = artist.getByText("Я знаю!");
    await expect(buzz).toHaveCSS("background-color", "rgb(216, 253, 99)");
    const rect = (await buzz.boundingBox())!;
    expect(rect.width).toBeCloseTo(360 * 0.79, 0);
    expect(rect.height).toBeCloseTo(rect.width, 0);
    await expect(tv.locator(".record")).toHaveCSS("width", "672px");
    await expect(tv.locator(".scores")).toBeInViewport({ ratio: 1 });
    await capture(h, "controller" + teams);
    await capture(tv, "tvQuestion" + teams);
    await click(artist, "Я знаю!");
    await click(h, "Ні　×");
    await expect(artist.getByText("Пас")).toBeVisible();
    for (const [i, p] of guests.entries()) {
      if (i < (teams ? 3 : 1)) await expect(p.locator(".buzz")).toBeDisabled();
      else await expect(p.getByText("Я знаю!")).toBeEnabled();
    }
    await expect(tv.locator(".copy")).toContainText(
      teams ? "Хід команди «Диско»" : "Інші гравці можуть відповідати",
    );
    await capture(tv, "tv-second-" + teams);
    await click(teams ? other : second, "Я знаю!");
    await expect(tv.locator(".responder[data-first]")).toContainText(
      teams ? "Диско" : "Гість1",
    );
    await click(h, "Так　+1");
    await next();
    await click(h, "Відкрити прийом");
    await click(artist, "Я знаю!");
    await click(h, "+2");
    await next();
    await click(h, "Відкрити прийом");
    await click(other, "Я знаю!");
    await click(h, "+3");
    await next();
    await click(h, "Почати малювання");
    await expect(artist.locator("canvas:not(.board)")).toBeVisible();
    expect(frame.some((x) => x.includes("Будинок під зірками"))).toBe(false);
    const canvas = artist.locator("canvas"),
      r = (await canvas.boundingBox())!;
    await artist.mouse.move(r.x + 15, r.y + 15);
    await artist.mouse.down();
    await artist.mouse.move(r.x + 120, r.y + 65, { steps: 6 });
    await artist.mouse.up();
    await expect
      .poll(() => saved().live.strokes.flat().length)
      .toBeGreaterThan(2);
    await capture(tv, "tvDraw" + teams);
    await artist.context().setOffline(true);
    await artist.reload().catch(() => {});
    await artist.context().setOffline(false);
    await artist.goto("/play");
    await expect(artist.locator("canvas")).toBeVisible();
    proc.kill();
    await once(proc, "exit");
    await start();
    await expect(h.getByText("Продовжити")).toBeVisible({ timeout: 15000 });
    expect(saved().live.strokes.length).toBe(1);
    await click(h, "Продовжити");
    await click(second, "Я знаю!");
    if (teams) {
      await click(h, "Ні　×");
      await expect(second.getByText("Пас")).toBeDisabled();
      await expect(other.getByText("Я знаю!")).toBeEnabled();
      await click(other, "Я знаю!");
      await expect(tv.locator(".responder[data-first]")).toContainText("Диско");
    }
    await click(h, "Так　+2");
    for (let i = 0; i < 2; i++) {
      await next();
      await click(h, "Голосувати");
      await click(i ? artist : other, "4");
      await click(h, "Закрити голосування");
      await expect.poll(() => saved().live.mean).toBe(4);
    }
    await next();
    await click(h, "Відкрити ставки");
    await expect(other.getByText("Таємна ставка")).toBeVisible();
    await expect(other.getByText(/інструмент/)).toHaveCount(0);
    await artist.locator("input").fill("1");
    await click(artist, "Підтвердити");
    await click(h, "Зафіксувати ставки → питання");
    await expect(artist.getByPlaceholder("Відповідь")).toBeVisible();
    await artist.locator("input").fill("Барабан");
    await click(artist, "Підтвердити");
    await click(h, "До перевірки");
    await click(h, "Так");
    await click(h, "Розкрити відповідь");
    await next();
    await expect.poll(() => saved().live.phase).toBe("FINISHED");
    await capture(tv, "tvFinal" + teams);
    await Promise.all([...guests, h, tv].map((p) => p.close()));
  });
test("Локальне аудіо, редактор та обрізання", async ({ browser }) => {
  const name = "fixture-" + process.pid + ".wav";
  const wav = Buffer.alloc(44 + 32000);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(32000, 40);
  wav.writeInt16LE(1000, 8044);
  writeFileSync("media/" + name, wav);
  try {
    const h = await hostPage(browser),
      tv = await page(browser, "/tv", 1280, 720);
    await tv.evaluate(() => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        document.body.dataset.clip = JSON.stringify(args);
        start.apply(this, args);
      };
    });
    await click(tv, "Увімкнути звук і повний екран");
    await click(h, "Репетиція · 7 ботів");
    await expect(h.getByText("Лобі · 7/7")).toBeVisible();
    await click(h, "Керування");
    await click(h, "Редактор завдань");
    await h.locator("input[type=file]").setInputFiles({
      name: "дані.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify([
          {
            text: "Звук",
            answer: "Імпульс",
            round: 2,
            offset: 0.5,
            audio: name,
          },
        ]),
      ),
    });
    await expect(h.getByText("Чернетку збережено")).toBeVisible();
    await click(h, "Застосувати в лобі");
    await click(h, "Керування");
    await click(h, "Почати гру →");
    await click(h, "Відкрити прийом");
    await click(h, "▶ 1 с");
    await expect(tv.locator("body")).toHaveAttribute("data-clip", "[0,0.5,1]");
    await click(h, "▶ 5 с");
    await expect(h.getByText(/Не вдалося відтворити/)).toBeVisible();
    await h.close();
    await tv.close();
  } finally {
    rmSync("media/" + name);
  }
});
test("WebKit · iPhone", async () => {
  const b = await (await import("@playwright/test")).webkit.launch();
  try {
    const h = await hostPage(b),
      p = await page(b, "/play", 390, 844);
    await p.locator("input").fill("Ліля");
    await click(p, "Увійти →");
    await click(h, "Почати гру →");
    await openChoices(h);
    await answer(h, p, "Зросте вдвічі");
    await expect(p.getByText("1 б.", { exact: true })).toBeVisible();
    await capture(p, "webkit");
  } finally {
    await b.close();
  }
});

test("Святковий комплект · музика таймера в «А можна людською мовою?»", async ({
  browser,
}) => {
  const h = await hostPage(browser),
    tv = await page(browser, "/tv", 1280, 720),
    player = await page(browser, "/play");
  const sounds = await trackSounds(tv);
  await click(tv, "Увімкнути звук і повний екран");
  await player.locator("input").fill("Гість");
  await click(player, "Увійти →");
  const second = await page(browser, "/play");
  await second.locator("input").fill("Оля");
  await click(second, "Увійти →");
  await click(h, "Керування");
  await click(h, "Редактор завдань");
  await h.locator("input[type=file]").setInputFiles("packs/party.json");
  await expect(h.getByText("Чернетку збережено")).toBeVisible();
  await click(h, "Застосувати в лобі");
  await expect(h.getByText("Комплект закріплено за грою")).toBeVisible();
  await click(h, "Керування");
  await click(h, "Почати гру →");
  await click(h, "Керування");
  await click(h, "Пропустити раунд");
  await click(h, "Керування");
  await expect(tv.getByText(/Раунд 02/)).toBeVisible();
  await expect(tv.getByText(/полімерних матеріалів/)).toBeVisible();
  await expect(tv.getByText(/Barbie Girl/)).toHaveCount(0);
  await click(h, "Відкрити прийом");
  await expect.poll(() => sounds("audio-30")).toBe(1);
  await click(second, "Я знаю!");
  await expect.poll(() => sounds("ended-30")).toBe(1);
  await click(h, "Ні　×");
  await expect.poll(() => sounds("audio-miss")).toBe(1);
  await expect.poll(() => sounds("audio-miss-joke5")).toBe(1);
  await expect.poll(() => sounds("audio-30")).toBe(2);
  await click(player, "Я знаю!");
  await expect.poll(() => sounds("ended-30")).toBe(2);
  await expect.poll(() => sounds("ended-miss-joke5")).toBe(1);
  await click(h, "+2");
  await expect(tv.getByText("Barbie Girl · Aqua")).toBeVisible();
  expect(saved().live.points["0"]).toBe(2);
  await expect.poll(() => sounds("audio-win")).toBe(1);
  expect(await sounds("audio-win-joke5")).toBe(1);
  await click(tv, "♫ Звук");
  await click(tv, "Озвучені жарти · увімкнено");
  await click(tv, "♫ Звук");
  await click(h, "Далі →");
  await click(h, "Відкрити прийом");
  await click(player, "Я знаю!");
  await click(h, "Ні　×");
  await expect.poll(() => sounds("audio-miss2")).toBe(1);
  await click(second, "Я знаю!");
  await click(h, "+1");
  await expect.poll(() => sounds("audio-win2")).toBe(1);
  expect(
    await tv.evaluate(
      () =>
        performance
          .getEntriesByType("mark")
          .filter((m) => /^audio-(win|miss)-joke/.test(m.name)).length,
    ),
  ).toBe(2);
  await Promise.all([second.close(), player.close(), tv.close(), h.close()]);
});

test("Справжня пісня · довгі назви, прихований оригінал і +2", async ({
  browser,
}) => {
  const h = await hostPage(browser),
    tv = await page(browser, "/tv", 1280, 720),
    player = await page(browser, "/play", 360, 740);
  await click(tv, "Увімкнути звук і повний екран");
  await player.locator("input").fill("Гість");
  await click(player, "Увійти →");
  await click(h, "Керування");
  await click(h, "Редактор завдань");
  const bank = JSON.parse(readFileSync("packs/real-or-ai-bank.json", "utf8"));
  const q = bank.find((item: { text: string }) => item.text === "Pink Floyd");
  await h.locator("input[type=file]").setInputFiles({
    name: "quiz.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([q])),
  });
  await expect(h.getByText("Чернетку збережено")).toBeVisible();
  await click(h, "Застосувати в лобі");
  await expect(h.getByText("Комплект закріплено за грою")).toBeVisible();
  await click(h, "Керування");
  await click(h, "Почати гру →");
  await openChoices(h);
  await expect(tv.getByText("Pink Floyd")).toBeVisible();
  await expect(tv.getByText(/Several Species/)).toHaveCount(0);
  await expect(player.getByRole("button").last()).toBeInViewport({ ratio: 1 });
  await expect(tv.locator(".copy .rank").last()).toBeInViewport({ ratio: 1 });
  await expect(tv.locator(".scores")).toBeInViewport({ ratio: 1 });
  await answer(h, player, q.answer);
  await expect(tv.getByText(/Several Species/)).toBeVisible();
  expect(saved().live.points["0"]).toBe(2);
  await Promise.all([player.close(), tv.close(), h.close()]);
});

test("Ва-банк · заміна тільки фінального питання та прихована ставка", async ({
  browser,
}) => {
  const h = await hostPage(browser),
    tv = await page(browser, "/tv", 1280, 720),
    player = await page(browser, "/play");
  await click(tv, "Увімкнути звук і повний екран");
  await player.locator("input").fill("Гість");
  await click(player, "Увійти →");
  await click(h, "Керування");
  await click(h, "Редактор завдань");
  await h.locator("input[type=file]").setInputFiles("packs/party.json");
  await expect(h.getByText("Чернетку збережено")).toBeVisible();
  await h
    .getByLabel("Замінити фінал")
    .selectOption({ label: "Україна на Євробаченні" });
  await click(h, "Застосувати в лобі");
  await expect(h.getByText("Комплект закріплено за грою")).toBeVisible();
  expect(saved().live.pack).toHaveLength(47);
  expect(saved().live.pack.at(-1).answer).toBe("Олександр Пономарьов");
  await click(h, "Керування");
  await click(h, "Почати гру →");
  await click(h, "Керування");
  for (let i = 0; i < 4; i++) await click(h, "Пропустити раунд");
  await click(h, "Керування");
  await click(h, "Відкрити ставки");
  for (const p of [tv, player]) {
    await expect(p.getByText("Україна на Євробаченні")).toBeVisible();
    await expect(p.getByText(/Ризі|Пономарьов/)).toHaveCount(0);
  }
  await player.locator("input").fill("0");
  await click(player, "Підтвердити");
  await click(h, "Зафіксувати ставки → питання");
  await expect(tv.getByText(/Ризі/)).toBeVisible();
  await player.getByPlaceholder("Відповідь").fill("Пономарьов");
  await click(player, "Підтвердити");
  await click(h, "До перевірки");
  await click(h, "Так");
  await click(h, "Розкрити відповідь");
  await expect(tv.getByText("Олександр Пономарьов")).toBeVisible();
  await expect(tv.locator(".score[data-final]")).toHaveCount(1);
  await Promise.all([player.close(), tv.close(), h.close()]);
});
test("Android · малювання пальцем без інших гравців", async ({ browser }) => {
  const h = await hostPage(browser),
    artist = await page(browser, "/play", 360, 740),
    tv = await page(browser, "/tv", 1280, 720);
  await artist.locator("input").fill("Оля");
  await click(artist, "Увійти →");
  await click(h, "Керування");
  await click(h, "Намалюю тобі зорі");
  await click(h, "Керування");
  await click(h, "Почати гру →");
  await expect(artist.getByText(/Ведучий має натиснути/)).toBeVisible();
  await click(h, "Почати малювання");
  const canvas = artist.locator("canvas:not(.board)");
  await expect(canvas).toBeVisible();
  const r = (await canvas.boundingBox())!;
  const cdp = await artist.context().newCDPSession(artist);
  for (let i = 0; i < 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: i === 0 ? "touchStart" : "touchMove",
      touchPoints: [{ x: r.x + 20 + i * 15, y: r.y + 20 + i * 7 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const ink = (p: Page) =>
    p.locator("canvas").evaluate((c: HTMLCanvasElement) =>
      c
        .getContext("2d")!
        .getImageData(0, 0, c.width, c.height)
        .data.some((x) => x > 0),
    );
  await expect.poll(() => ink(artist)).toBe(true);
  await expect.poll(() => ink(tv)).toBe(true);
  expect(saved().live.strokes[0].length).toBeGreaterThan(3);
  await capture(artist, "android-draw");
  await click(artist, "Назад");
  await expect.poll(() => ink(tv)).toBe(false);
  await artist.touchscreen.tap(r.x + 50, r.y + 50);
  await expect.poll(() => ink(tv)).toBe(true);
  await click(artist, "Очистити");
  await expect.poll(() => ink(artist)).toBe(false);
  await Promise.all([artist.close(), h.close(), tv.close()]);
});

test("Вибір раундів · збереження, пропуск, повернення", async ({ browser }) => {
  const h = await hostPage(browser),
    player = await page(browser, "/play");
  await player.locator("input").fill("Ліля");
  await click(player, "Увійти →");
  await click(h, "Керування");
  await click(h, "Редактор завдань");
  await click(h, "Вечірка");
  const toggles = h.getByRole("checkbox");
  await expect(toggles).toHaveCount(5);
  await click(h, "Зняти всі");
  await expect(h.getByText("Застосувати в лобі")).toBeDisabled();
  await h.getByRole("checkbox", { name: "А можна людською мовою?" }).check();
  await h.getByRole("checkbox", { name: "Справжня пісня чи ChatGPT?" }).check();
  await h.locator(".selection").screenshot({ path: ".cache/selection.png" });
  await click(h, "Застосувати в лобі");
  await expect(h.getByText("Комплект закріплено за грою")).toBeVisible();
  expect(saved().draft).toHaveLength(76);
  expect([
    ...new Set(saved().live.pack.map((q: { round: number }) => q.round)),
  ]).toEqual([3, 8]);
  expect(saved().live.pack).toHaveLength(24);
  await h.reload();
  await click(h, "Керування");
  await click(h, "Редактор завдань");
  await expect(h.locator(".round-toggle input:checked")).toHaveCount(2);
  await click(h, "Обрати всі");
  await click(h, "Зберегти й перевірити");
  await expect(h.getByText("Чернетку збережено")).toBeVisible();
  expect(
    saved().draft.every((q: { roundDisabled?: boolean }) => !q.roundDisabled),
  ).toBe(true);
  expect(saved().live.pack).toHaveLength(24);
  await click(h, "Керування");
  await click(h, "Почати гру →");
  await expect.poll(() => saved().live.pos).toBe(0);
  await click(h, "Керування");
  await click(h, "Пропустити раунд");
  await expect.poll(() => saved().live.pos).toBe(12);
  await click(h, "Пропустити раунд");
  await expect.poll(() => saved().live.phase).toBe("FINISHED");
  await Promise.all([player.close(), h.close()]);
});
test("Таймер і результати «Музичних фактів» на пульті", async ({ browser }) => {
  const h = await hostPage(browser),
    p = await page(browser, "/play", 360, 740);
  await p.locator("input").fill("Оля");
  await click(p, "Увійти →");
  await click(h, "Почати гру →");
  await expect(p.getByText(/поки ведучий/)).toBeVisible();
  const tv = await page(browser, "/tv", 1280, 720);
  await click(tv, "Увімкнути звук і повний екран");
  await expect(p.getByText("Зросте вдвічі")).toHaveCount(0);
  await expect(tv.locator(".copy .rank")).toHaveCount(0);
  await h.getByLabel("Тривалість").selectOption("5");
  await capture(h, "quiz-ready");
  await click(h, "Показати варіанти");
  for (let i = 1; i <= 4; i++) {
    await expect(tv.locator(".copy .rank")).toHaveCount(i, { timeout: 4200 });
    await expect(p.locator(".quiz-option")).toHaveCount(i);
    if (i < 4) {
      await expect(p.locator(".buzz")).toHaveCount(0);
      await expect(h.locator(".live-time")).toHaveCount(0);
    }
    if (i === 2) {
      await click(h, "Ⅱ Пауза");
      await p.reload();
      await click(h, "Продовжити");
      await expect(p.locator(".quiz-option")).toHaveCount(2);
      await capture(p, "quiz-preview");
      await capture(tv, "quiz-tv");
    }
  }
  await expect(h.getByText(/Прийом відкрито · 5 с/)).toBeVisible();
  await click(p, "Я знаю!");
  await expect(h.locator(".live-time")).toHaveCount(0);
  await expect(h.locator(".host-options button")).toHaveCount(4);
  await capture(h, "quiz-judge");
  await h.locator(".host-options button").first().click();
  await expect(h.locator(".choices")).toContainText("✓ Зросте вдвічі");
  await expect(h.locator(".choices")).toContainText("+1 б.");
  await expect(p.getByText("✓ Правильно")).toBeVisible();
  await tv.close();
  await Promise.all([h.close(), p.close()]);
});
for (const count of [2, 3, 4, 5, 6])
  test(
    "Мала група · " + count + " гравців, пауза, повернення, результати",
    async ({ browser }) => {
      const h = await hostPage(browser),
        tv = await page(browser, "/tv", 1280, 720);
      await h.setViewportSize({ width: 360, height: 740 });
      const sounds = await trackSounds(tv);
      await click(tv, "Увімкнути звук і повний екран");
      const players = await Promise.all(
        Array.from({ length: count }, async (_, i) => {
          const p = await page(browser, "/play", 360, 740);
          await p
            .locator("input")
            .fill(
              [
                "Олександра",
                "Ярослав",
                "Катерина",
                "Макс",
                "Володимир",
                "Тетяна",
              ][i],
            );
          await p.getByText("Увійти →").click();
          await expect(p.getByText("Ти у грі!")).toBeVisible();
          return p;
        }),
      );
      await expect(h.getByText("Лобі · " + count + "/7")).toBeVisible();
      await click(h, "Кожен за себе ⇄");
      await expect(h.getByText("Почати гру →")).toBeDisabled();
      await click(h, "Команди 3 + 4 ⇄");
      await click(h, "Почати гру →");
      await openChoices(h);
      await expect.poll(() => sounds("audio-30")).toBe(1);
      await click(h, "Ⅱ Пауза");
      await expect.poll(() => sounds("ended-30")).toBe(1);
      await expect(players[0].getByText("Пауза")).toBeVisible();
      const left = saved().live.left;
      await h.reload();
      await click(h, "Продовжити");
      await expect.poll(() => saved().live.paused).toBe(false);
      expect(saved().live.due - Date.now()).toBeLessThanOrEqual(left);
      await capture(players[1], "answer-" + count);
      await click(players[1], "Я знаю!");
      await expect.poll(() => sounds("ended-30")).toBe(2);
      await expect.poll(() => sounds("audio-press")).toBe(1);
      await players[1].reload();
      await expect(players[1].getByText("Твій хід!")).toBeVisible();
      await expect(h.locator(".host-options button").last()).toBeInViewport({
        ratio: 1,
      });
      await capture(h, "quiz-" + count);
      await h.locator(".host-options button").nth(1).click();
      await expect.poll(() => sounds("audio-miss")).toBe(1);
      await expect(players[1].getByText("Пас")).toBeDisabled();
      await expect(h.locator(".choices")).toContainText("✕ Зменшиться вдвічі");
      await answer(h, players[0], "Зросте вдвічі");
      await expect.poll(() => sounds("audio-win")).toBe(1);
      expect(await sounds("audio-press")).toBe(2);
      await expect(players[1].getByText("✕ Не вгадали")).toBeVisible();
      await expect(players[0].getByText("✓ Правильно")).toBeVisible();
      await expect(
        h.locator(".choices strong", { hasText: "+1 б." }),
      ).toHaveCount(1);
      await capture(players[1], "miss-" + count);
      await capture(tv, "tvReveal-" + count);
      await click(h, "Далі →");
      await expect(players[1].getByText("2 місце")).toBeVisible();
      await Promise.all([...players, tv, h].map((p) => p.close()));
    },
  );
test("Приватний QR одноразовий, гостьовий код відкриває лише гру", async ({
  browser,
}) => {
  const setup = await page(browser, "/setup", 1280, 720);
  const code = setup.locator("img");
  const privateLink = await decode((await code.getAttribute("src"))!);
  await click(setup, "Гості");
  const guestLink = await decode((await code.getAttribute("src"))!);
  expect(guestLink).toBe(privateLink.split("/host#")[0] + "/play");
  await capture(setup, "public-qr");
  const entry = "/host#" + privateLink.split("#")[1];
  const h = await page(browser, entry);
  await expect(h.getByText("Пульт")).toBeVisible();
  const rejected = await page(browser, entry);
  await expect(rejected.locator(".notice")).toContainText("Відскануйте");
  await expect(rejected.getByText("Пульт")).toHaveCount(0);
  await h.reload();
  await expect(h.getByText("Пульт")).toBeVisible();
  await Promise.all([h.close(), setup.close(), rejected.close()]);
});
test("Тиша до четвертого варіанта, перемикач музики й тайм-аут", async ({
  browser,
}) => {
  const h = await hostPage(browser),
    p = await page(browser, "/play"),
    tv = await page(browser, "/tv", 1280, 720);
  const sounds = await trackSounds(tv);
  await click(tv, "Увімкнути звук і повний екран");
  await p.locator("input").fill("Оля");
  await click(p, "Увійти →");
  await click(h, "Почати гру →");
  await h.getByLabel("Тривалість").selectOption("5");
  await click(h, "Показати варіанти");
  await expect(p.locator(".quiz-option")).toHaveCount(3, { timeout: 7500 });
  expect(await sounds("audio-30")).toBe(0);
  await expect.poll(() => sounds("audio-30")).toBe(1);
  await click(h, "Керування");
  await click(h, "Звуки");
  await click(h, "Музика таймера · увімкнено");
  await expect.poll(() => sounds("ended-30")).toBe(1);
  await click(h, "Музика таймера · вимкнено");
  await expect.poll(() => sounds("audio-30")).toBe(2);
  await expect(h.getByText("Час вийшов")).toBeVisible();
  await expect.poll(() => sounds("ended-30")).toBe(2);
  await expect(p.locator(".buzz")).toHaveCount(0);
  await click(h, "Розкрити відповідь");
  expect(saved().live.points).toEqual({});
  await Promise.all([p, h, tv].map((x) => x.close()));
});
test("ТБ через HDMI · перевірка сигналу та прокручування", async ({
  browser,
}) => {
  const h = await hostPage(browser),
    tv = await page(browser, "/tv", 1920, 1080);
  await tv.evaluate(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (
      this: AudioNode,
      ...args: unknown[]
    ) {
      if (args[0] === this.context.destination && this instanceof GainNode) {
        const meter = this.context.createAnalyser();
        Reflect.apply(connect, this, [meter]);
        const data = new Float32Array(meter.fftSize);
        const timer = setInterval(() => {
          meter.getFloatTimeDomainData(data);
          if (data.some((x) => Math.abs(x) > 0.02)) {
            performance.mark("signal");
            clearInterval(timer);
          }
        }, 40);
      }
      return Reflect.apply(connect, this, args);
    } as typeof connect;
  });
  await click(tv, "Увімкнути звук і повний екран");
  await click(tv, "♫ Звук");
  await click(tv, "Перевірити звук · 5 с");
  await expect
    .poll(() =>
      tv.evaluate(() => performance.getEntriesByName("signal").length),
    )
    .toBe(1);
  await capture(tv, "tv-sound");
  await click(tv, "Зупинити перевірку");
  await click(tv, "♫ Звук");
  await tv.evaluate(async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
  });
  await tv.setViewportSize({ width: 1280, height: 370 });
  await tv.mouse.move(450, 200);
  await tv.mouse.wheel(0, 180);
  await expect
    .poll(() =>
      tv.evaluate(
        () => window.scrollY + document.querySelector("#root")!.scrollTop,
      ),
    )
    .toBeGreaterThan(0);
  await expect(tv.locator(".qr")).toBeInViewport({ ratio: 1 });
  await h.setViewportSize({ width: 360, height: 440 });
  await click(h, "Керування");
  await click(h, "Редактор завдань");
  await h.mouse.move(140, 200);
  await h.mouse.wheel(0, 600);
  await expect.poll(() => h.evaluate(() => scrollY)).toBeGreaterThan(0);
  await Promise.all([h.close(), tv.close()]);
});
test("Я знаю · один сигнал на ТБ за одночасних натискань", async ({
  browser,
}) => {
  const h = await hostPage(browser),
    tv = await page(browser, "/tv", 1280, 720);
  const sounds = await trackSounds(tv);
  await click(tv, "Увімкнути звук і повний екран");
  const players = await Promise.all(
    ["Юля", "Микола"].map(async (name) => {
      const p = await page(browser, "/play");
      await p.locator("input").fill(name);
      await click(p, "Увійти →");
      await expect(p.getByText("Ти у грі!")).toBeVisible();
      return p;
    }),
  );
  await click(h, "Почати гру →");
  await click(h, "Керування");
  await click(h, "Пропустити раунд");
  await click(h, "Керування");
  await click(h, "Відкрити прийом");
  await Promise.all(players.map((p) => p.getByText("Я знаю!").waitFor()));
  await Promise.all(
    players.map((p) =>
      p.evaluate(() =>
        document.querySelector<HTMLButtonElement>(".buzz")!.click(),
      ),
    ),
  );
  await expect.poll(() => sounds("audio-press")).toBe(1);
  const first = tv.locator(".responder[data-first]");
  await expect(first).toHaveCount(1);
  await expect(first).toContainText(
    saved().live.players[saved().live.winner].name,
  );
  await expect.poll(() => sounds("ended-press")).toBe(1);
  await click(h, "Ⅱ Пауза");
  await click(h, "Продовжити");
  expect(await sounds("audio-press")).toBe(1);
  await click(h, "Зняти блокування");
  await expect(first).toHaveCount(0);
  await click(players[0], "Я знаю!");
  await expect.poll(() => sounds("audio-press")).toBe(2);
  await Promise.all([h, tv, ...players].map((p) => p.close()));
});
