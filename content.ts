import { issue } from "./validation.ts";
export { issue };
import { z } from "zod";
import { readFileSync, readdirSync, lstatSync } from "node:fs";
const line = z.string().trim().max(120);
const file = line.refine((f) => !/[\\/]/.test(f) && !f.startsWith("."));
export const schema = z
  .object({
    round: z.int().min(1).max(8),
    roundDisabled: z.boolean().optional(),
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
export const party = loadPack("packs/party.json");
export const demo = loadPack("packs/demo.json");
export const template = loadPack("packs/template.json");
export const files = () =>
  readdirSync("media").filter(
    (f) =>
      !f.startsWith(".") &&
      /\.(mp3|wav|m4a|ogg|jpg|jpeg|png|webp)$/i.test(f) &&
      lstatSync("media/" + f).isFile(),
  );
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

// Keep the full draft for editing and JSON export. Only the pinned game is filtered.
export function playablePack(pack: Question[]) {
  const disabled = new Set(
    pack.filter((q) => q.roundDisabled).map((q) => q.round),
  );
  const valid = pack.filter((q) => !disabled.has(q.round) && !issue(q));
  if (!valid.length)
    throw Error("Оберіть хоча б один раунд із заповненими завданнями");
  if (valid.some((q, i) => q.round === 7 && i !== valid.length - 1))
    throw Error("Ва-банк має бути один і останнім");
  return structuredClone(valid);
}
