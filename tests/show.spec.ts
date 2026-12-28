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
  const pair = await h.evaluate(async () => {
    const res = await (await fetch("/api/setup")).json();
    return res.qr;
  });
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
      await click(h, "Відкрити прийом");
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
    await click(artist, "Зросте вдвічі");
    await click(h, "Розкрити відповідь");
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
    await click(teams ? other : second, "Я знаю!");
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
    await click(h, "Відкрити прийом");
    await click(p, "Зросте вдвічі");
    await click(h, "Розкрити відповідь");
    await expect(p.getByText("1 б.", { exact: true })).toBeVisible();
    await capture(p, "webkit");
  } finally {
    await b.close();
  }
});

test("Святковий комплект · другий раунд без аудіо", async ({ browser }) => {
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
  await click(player, "Я знаю!");
  await click(h, "+2");
  await expect(tv.getByText("Barbie Girl · Aqua")).toBeVisible();
  expect(saved().live.points["0"]).toBe(2);
  await Promise.all([player.close(), tv.close(), h.close()]);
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
  await click(h, "Відкрити прийом");
  await expect(tv.getByText("Pink Floyd")).toBeVisible();
  await expect(tv.getByText(/Several Species/)).toHaveCount(0);
  await expect(player.getByRole("button").last()).toBeInViewport({ ratio: 1 });
  await expect(tv.locator(".copy .rank").last()).toBeInViewport({ ratio: 1 });
  await expect(tv.locator(".scores")).toBeInViewport({ ratio: 1 });
  await click(player, q.answer);
  await click(h, "Розкрити відповідь");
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
