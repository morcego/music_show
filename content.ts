import { z } from "zod";
import { readFileSync, readdirSync, lstatSync } from "node:fs";
const line = z.string().trim().max(120);
const file = line.refine((f) => !/[\\/]/.test(f) && !f.startsWith("."));
export const schema = z
  .object({
    round: z.int().min(1).max(8),
    text: line,
    category: z.string().trim().max(48).optional(),
    answer: line,
    source: z.string().max(500).optional(),
    options: z.array(z.string().trim().max(90)).length(4).optional(),
    originalTitle: line.optional(),
    audio: file.optional(),
    image: file.optional(),
    offset: z.number().min(0).max(7200).optional(),
    decrease: z.boolean().optional(),
    artist: line.optional(),
    genre: line.optional(),
  })
  .refine(
    (q) => q.round === 8 || !q.options?.some((option) => option.length > 32),
    "Ліміт для варіанта відповіді — 32 символи, для назв пісень — 90",
  );
export type Question = z.infer<typeof schema>;
export const packSchema = z.array(schema).min(1).max(100);
function loadPack(file: string): Question[] {
  try {
    return packSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    throw Error("Перевірте файл комплекту " + file);
  }
}
export const finales = loadPack("packs/finales.json");
export const demo = loadPack("packs/demo.json");
export const template = loadPack("packs/template.json");
export const files = () =>
  readdirSync("media").filter(
    (f) =>
      !f.startsWith(".") &&
      /\.(mp3|wav|m4a|ogg|jpg|jpeg|png|webp)$/i.test(f) &&
      lstatSync("media/" + f).isFile(),
  );
export function issue(q: Question) {
  if (!q.text || (!q.answer && q.round !== 6)) return "Незаповнене завдання";
  if (
    (q.round === 1 || q.round === 8) &&
    (!q.source ||
      !q.options?.includes(q.answer) ||
      new Set(q.options).size !== 4 ||
      q.options.includes(""))
  )
    return "Потрібні джерело та 4 різні варіанти з відповіддю";
  if ([3, 4].includes(q.round) && !q.artist) return "Вкажіть виконавця";
  if ([4, 6].includes(q.round) && !q.genre) return "Вкажіть жанр";
  return "";
}
export function ready(q: Question) {
  return (
    issue(q) ||
    ([2, 4].includes(q.round) && !q.audio
      ? "Без аудіо"
      : q.audio &&
          (!files().includes(q.audio) || !/\.(mp3|wav|ogg|m4a)$/i.test(q.audio))
        ? "Аудіо недоступне"
        : q.image &&
            (!files().includes(q.image) ||
              !/\.(jpg|jpeg|png|webp)$/i.test(q.image))
          ? "Зображення недоступне"
          : "Готово")
  );
}
