import type { Question } from "./content.ts";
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
