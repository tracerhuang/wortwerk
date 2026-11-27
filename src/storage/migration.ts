import { z } from "zod";
import {
  type State,
  questions,
  uid,
  emptyState,
  stateSchema,
  validateBank,
  allQuestions,
  bankQuestions,
} from "../core/model";
import { legacyBank, LEGACY_BOOK, legacyEntrySchema } from "../ingestion";
import { checkIn, mergeBank, recordFor } from "../core/engine";
import { assertPast } from "../core/dates";
const oldRecord = z
  .object({
    attempts: z.number().nonnegative(),
    wrong: z.number().nonnegative().optional(),
    passed: z.boolean().optional(),
  })
  .passthrough();
const v3Schema = z
  .object({
    version: z.literal(3),
    extras: z.array(legacyEntrySchema).default([]),
    batches: z
      .array(z.object({ date: z.string(), start: z.string(), end: z.string() }))
      .default([]),
    days: z
      .record(
        z.string(),
        z.object({
          review: z.record(z.string(), z.boolean()).default({}),
          attempts: z.number().nonnegative().default(0),
          wordAttempts: z.number().nonnegative().default(0),
        }),
      )
      .default({}),
    records: z.record(z.string(), oldRecord).default({}),
    active: z.any().nullable().optional(),
  })
  .passthrough();
const qid = (id: string) =>
  id.startsWith("v")
    ? `${LEGACY_BOOK}:${id.slice(1)}:entry`
    : `${LEGACY_BOOK}:${id}`;
function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ":" + stable(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export async function fingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(stable(value));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export async function migrateProgress(
  s: State,
  input: unknown,
  today: string,
): Promise<State> {
  const raw = z
    .object({
      records: z.record(z.string(), z.any()),
      version: z.number().optional(),
    })
    .passthrough()
    .parse(input);
  if (raw.version !== undefined && raw.version !== 3 && raw.version !== 1)
    throw Error("不支持的旧备份版本");
  const hash = await fingerprint(raw);
  if (s.legacy.some((x) => x.fingerprint === hash)) return structuredClone(s);
  if (s.legacy.some((x) => x.bookId === LEGACY_BOOK))
    throw Error(
      "已有这本书的旧版历史。请恢复到导入前的完整备份，再导入不同的旧备份，以免重复计算。",
    );
  const out = structuredClone(s);
  let bank = out.banks.find((b) => b.book.bookId === LEGACY_BOOK);
  if (!bank) throw Error("请先导入原版 legacy JSON 题库，再迁移学习备份");
  const isV3 = raw.version === 3;
  const v3 = isV3 ? v3Schema.parse(raw) : null;
  if (v3?.extras.length) {
    const entries = bank.entries.map((e) => e.legacyOriginal);
    if (entries.some((e) => !e))
      throw Error("需要保留原始字段的 legacy 题库才能合并 extras");
    bank = legacyBank({ entries: [...entries, ...v3.extras] });
    mergeBank(out, bank);
  }
  const valid = new Set(questions(bank, "mixed").map((q) => q.questionId));
  const records: State["legacy"][number]["records"] = {};
  for (const [oldId, value] of Object.entries(raw.records)) {
    if (!isV3 && !/^(?:[1-9]\d?|10[0-2])$/.test(oldId)) continue;
    const id = qid(isV3 ? oldId : "s" + oldId);
    if (!valid.has(id)) throw Error(`备份包含题库中不存在的题目：${oldId}`);
    const r = oldRecord.parse(value);
    if (!r.attempts) continue;
    const n = (x: unknown) =>
      typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0;
    records[id] = {
      ...r,
      attempts: r.attempts,
      wrong: isV3 ? Math.min(r.attempts, n(r.wrong)) : r.passed ? 0 : 1,
      wrongKnownMin: isV3 ? !!r.wrongKnownMin : true,
      passed: !!r.passed,
      lastScore: n(isV3 ? r.lastScore : r.score),
      lastAnswer: String((isV3 ? r.lastAnswer : r.answer) || ""),
      lastWrongAnswer: String(r.lastWrongAnswer || ""),
      typeCounts: z
        .record(z.string(), z.number().nonnegative())
        .parse(r.typeCounts || {}),
    };
  }
  const days: State["legacy"][number]["days"] = {};
  if (v3) {
    let last = -1,
      lastDate = "";
    for (const b of v3.batches) {
      assertPast(b.date, today);
      const start = bank.entries.findIndex((e) => e.legacyEntryId === b.start),
        end = bank.entries.findIndex((e) => e.legacyEntryId === b.end);
      if (start !== last + 1 || end < start || start < 0 || b.date < lastDate)
        throw Error("旧学习批次范围不连续或日期无效");
      const batch = checkIn(
        out,
        LEGACY_BOOK,
        bank.entries[end].entryId,
        b.date,
        new Date(today + "T12:00:00Z"),
      );
      batch.batchId = `legacy-${hash.slice(0, 16)}-${start}-${end}`;
      // Nodes were just created using the provisional batch ID.
      for (const n of out.nodes.slice(-out.settings.intervals.length))
        n.batchId = batch.batchId;
      last = end;
      lastDate = b.date;
    }
    for (const [date, d] of Object.entries(v3.days)) {
      assertPast(date, today);
      const review = Object.entries(d.review)
        .filter(([, v]) => v)
        .map(([id]) => qid(id));
      if (
        review.some(
          (id) => !valid.has(id) || !id.startsWith(LEGACY_BOOK + ":s"),
        )
      )
        throw Error("旧复习记录引用未知例句");
      days[date] = {
        review,
        attempts: Math.max(review.length, d.attempts),
        wordAttempts: d.wordAttempts,
      };
    }
    for (const n of out.nodes.filter((n) => n.bookId === LEGACY_BOOK))
      for (const q of n.items) {
        const date = Object.keys(days)
          .sort()
          .find((d) => d >= n.dueDate && days[d].review.includes(q.questionId));
        if (date)
          n.completions.push({
            questionId: q.questionId,
            eventId: `legacy-summary-${hash.slice(0, 16)}`,
            actualDate: date,
            legacy: true,
          });
      }
    const a = v3.active;
    if (a) {
      const ids = z.array(z.string()).min(1).parse(a.ids).map(qid);
      if (
        new Set(ids).size !== ids.length ||
        ids.some((id) => !valid.has(id)) ||
        !Number.isInteger(a.index) ||
        a.index < 0 ||
        a.index >= ids.length
      )
        throw Error("旧练习队列无效");
      const qs = questions(bank, "mixed");
      const results: NonNullable<State["session"]>["results"] = {};
      for (const [id, r] of Object.entries(a.results || {}) as [
        string,
        any,
      ][]) {
        if (!ids.includes(qid(id))) continue;
        results[qid(id)] = {
          answer: String(r.val || ""),
          revealed: !!r.revealed,
          legacy: {
            ...r,
            score: Math.max(0, Math.min(100, Number(r.score) || 0)),
            passed: !!r.passed,
            types: Array.isArray(r.types)
              ? r.types.filter((t: unknown) => typeof t === "string")
              : [],
          },
        };
      }
      out.session = {
        sessionId: uid("session"),
        name: String(a.name || "旧练习"),
        mode: String(a.mode || "free"),
        bookIds: [LEGACY_BOOK],
        ids,
        questions: ids.map((id) => qs.find((q) => q.questionId === id)!),
        index: a.index,
        draft: String(a.draft || ""),
        random: !!a.random,
        finished: !!a.finished,
        results,
      };
    }
  }
  out.legacy.push({
    bookId: LEGACY_BOOK,
    sourceVersion: isV3 ? 3 : 1,
    fingerprint: hash,
    records,
    days,
    original: input,
  });
  return validateState(out, today);
}
export function validateState(input: unknown, today: string): State {
  const s = stateSchema.parse(input);
  s.banks = s.banks.map(validateBank);
  new Intl.DateTimeFormat("en", { timeZone: s.settings.timeZone });
  const unique = (ids: string[]) => {
    if (new Set(ids).size !== ids.length) throw Error("备份包含重复 ID");
  };
  unique(s.banks.map((b) => b.book.bookId));
  unique(s.banks.flatMap((b) => bankQuestions(b).map((q) => q.questionId)));
  unique(s.archivedQuestions.map((q) => q.questionId));
  unique(s.batches.map((b) => b.batchId));
  unique(s.nodes.map((n) => n.nodeId));
  unique(s.attempts.map((a) => a.attemptId));
  unique(s.decisions.map((d) => d.decisionId));
  unique(s.legacy.map((l) => l.bookId));
  const batches = new Set(s.batches.map((b) => b.batchId)),
    attempts = new Set(s.attempts.map((a) => a.attemptId));
  for (const b of s.batches) assertPast(b.learnedDate, today);
  for (const a of s.attempts) assertPast(a.localDate, today);
  for (const d of s.decisions) {
    assertPast(d.localDate, today);
    if (!attempts.has(d.attemptId)) throw Error("人工认可记录缺少对应答题事件");
  }
  for (const n of s.nodes) {
    if (!batches.has(n.batchId)) throw Error("复习节点缺少批次");
    if (n.bookId !== s.batches.find((b) => b.batchId === n.batchId)?.bookId)
      throw Error("复习节点书籍不匹配");
    unique(n.items.map((q) => q.questionId));
    unique(n.completions.map((c) => c.questionId));
    for (const c of n.completions) {
      assertPast(c.actualDate, today);
      if (
        c.actualDate < n.dueDate ||
        !n.items.some((q) => q.questionId === c.questionId) ||
        (!c.legacy &&
          !s.attempts.some(
            (a) =>
              a.attemptId === c.eventId &&
              a.questionId === c.questionId &&
              a.localDate === c.actualDate,
          ))
      )
        throw Error("复习完成记录无效");
    }
  }
  for (const l of s.legacy)
    for (const d of Object.keys(l.days)) assertPast(d, today);
  if (s.session) {
    const a = s.session;
    unique(a.ids);
    if (
      a.index >= a.ids.length ||
      a.ids.length !== a.questions.length ||
      a.ids.some((id, i) => id !== a.questions[i].questionId)
    )
      throw Error("练习队列无效");
  }
  return s;
}
export function restoreBackup(raw: unknown, today: string): State {
  return validateState(raw, today);
}
export const migrationSummary = (s: State) => ({
  books: s.banks.length,
  entries: s.banks.reduce((n, b) => n + b.entries.length, 0),
  questions: allQuestions(s).length,
  batches: s.batches.length,
  attempts: s.attempts.length,
  legacyAttempts: s.legacy.reduce(
    (n, l) => n + Object.values(l.records).reduce((n, r) => n + r.attempts, 0),
    0,
  ),
  mistakes: allQuestions(s).filter((q) => recordFor(s, q.questionId).wrong > 0)
    .length,
  reviewDays: new Set([
    ...s.attempts.filter((a) => a.countedReview).map((a) => a.localDate),
    ...s.legacy.flatMap((l) => Object.keys(l.days)),
  ]).size,
  legacyDays: s.legacy.reduce((n, l) => n + Object.keys(l.days).length, 0),
});
export { emptyState };
