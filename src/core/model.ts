import { z } from "zod";
export const identifier = z
  .string()
  .min(1)
  .max(180)
  .regex(/^[\p{L}\p{N}_.:/-]+$/u);
const text = z.string().min(1).max(20000);
export const sourceSchema = z
  .object({
    printedPage: z.union([z.string(), z.number()]).optional(),
    pdfPage: z.number().int().positive().optional(),
    documentId: identifier.optional(),
  })
  .passthrough();
export const exampleSchema = z
  .object({
    exampleId: identifier,
    legacyExampleId: z.union([z.string(), z.number()]).optional(),
    prompt: text,
    referenceAnswers: z.array(text).min(1),
    sourceRef: sourceSchema.optional(),
    origin: z.enum(["source", "authored", "ai_generated"]).default("source"),
    validationStatus: z.string().optional(),
  })
  .passthrough();
export const entrySchema = z
  .object({
    entryId: identifier,
    legacyEntryId: z.string().optional(),
    chapterId: identifier.optional(),
    orderKey: text,
    expression: text,
    gloss: text,
    alternatives: z.array(text).default([]),
    sourceRef: sourceSchema.optional(),
    examples: z.array(exampleSchema).default([]),
  })
  .passthrough();
const optionKeys = ["A", "B", "C", "D"] as const;
const exerciseDetailsSchema = z.object({
  number: z.number().int().positive(),
  kind: z.enum(["choice", "blank"]),
  options: z.record(z.enum(optionKeys), text).optional(),
  answerRef: sourceSchema.optional(),
  scanned: z.boolean().optional(),
});
const exerciseItemSchema = exerciseDetailsSchema
  .extend({
    exerciseId: identifier,
    prompt: text,
    answers: z.array(text).min(1),
    sourceRef: sourceSchema.optional(),
  })
  .superRefine((item, ctx) => {
    if (
      item.kind === "choice" &&
      (!item.options ||
        item.answers.some(
          (answer) =>
            !optionKeys.some((key) => key === answer && item.options?.[key]),
        ))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["answers"],
        message: "选择题答案必须对应题目选项",
      });
    }
    if (item.kind === "blank" && item.options) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "填空题没有选项",
      });
    }
  });
const exerciseSetSchema = z.object({
  setId: identifier,
  chapterId: identifier,
  title: text,
  items: z.array(exerciseItemSchema).min(1),
});

export const bankSchema = z
  .object({
    schemaVersion: z.literal(1),
    book: z
      .object({
        bookId: identifier,
        title: text,
        sourceLanguage: text,
        targetLanguage: text,
        contentVersion: text,
        coverage: z
          .object({ status: z.enum(["partial", "complete", "unknown"]) })
          .passthrough()
          .default({ status: "unknown" }),
        visibility: z.literal("private").default("private"),
      })
      .passthrough(),
    chapters: z
      .array(z.object({ chapterId: identifier, title: text, orderKey: text }))
      .default([]),
    entries: z.array(entrySchema).min(1),
    exerciseSets: z.array(exerciseSetSchema).optional(),
  })
  .passthrough();
export type Bank = z.infer<typeof bankSchema>;
export type Entry = Bank["entries"][number];
export type Question = {
  questionId: string;
  bookId: string;
  entryId: string;
  exampleId?: string;
  type: "sentence" | "entry" | "exercise";
  exercise?: z.infer<typeof exerciseDetailsSchema>;
  prompt: string;
  answers: string[];
  sourceRef?: z.infer<typeof sourceSchema>;
  version: string;
};
export const questionSchema = z.object({
  questionId: identifier,
  bookId: identifier,
  entryId: identifier,
  exampleId: identifier.optional(),
  type: z.enum(["sentence", "entry", "exercise"]),
  exercise: exerciseDetailsSchema.optional(),
  prompt: text,
  answers: z.array(text).min(1),
  sourceRef: sourceSchema.optional(),
  version: text,
});
const batchSchema = z.object({
  batchId: identifier,
  bookId: identifier,
  learnedDate: z.iso.date(),
  entryIds: z.array(identifier),
  createdAt: z.string(),
  revoked: z.boolean().default(false),
  revisions: z.array(z.string()).default([]),
});
const completionSchema = z.object({
  questionId: identifier,
  eventId: identifier,
  actualDate: z.iso.date(),
  legacy: z.boolean().optional(),
});
const nodeSchema = z.object({
  nodeId: identifier,
  batchId: identifier,
  bookId: identifier,
  offsetDays: z.number().int().nonnegative(),
  dueDate: z.iso.date(),
  items: z.array(questionSchema),
  completions: z.array(completionSchema),
});
export const diffSchema = z.object({
  kind: z.enum(["same", "replace", "delete", "insert"]),
  actual: z.string(),
  expected: z.string(),
});
const attemptSchema = z.object({
  attemptId: identifier,
  questionId: identifier,
  bookId: identifier,
  entryId: identifier,
  type: z.enum(["sentence", "entry", "exercise"]),
  submittedAt: z.string(),
  localDate: z.iso.date(),
  answer: text,
  referenceVersion: text,
  reference: text,
  score: z.number().min(0).max(100),
  autoPassed: z.boolean(),
  errorTypes: z.array(z.string()),
  diff: z.array(diffSchema),
  reviewNodeRefs: z.array(identifier),
  countedReview: z.boolean(),
});
const decisionSchema = z.object({
  decisionId: identifier,
  attemptId: identifier,
  decidedAt: z.string(),
  localDate: z.iso.date(),
  kind: z.literal("accepted"),
});
const recordSchema = z
  .object({
    attempts: z.number().nonnegative().default(0),
    wrong: z.number().nonnegative().default(0),
    passed: z.boolean().default(false),
    lastScore: z.number().default(0),
    lastAnswer: z.string().default(""),
    wrongKnownMin: z.boolean().optional(),
    lastWrongAnswer: z.string().optional(),
    typeCounts: z.record(z.string(), z.number()).default({}),
  })
  .passthrough();
const legacySchema = z.object({
  bookId: identifier,
  sourceVersion: z.number(),
  fingerprint: z.string(),
  records: z.record(z.string(), recordSchema),
  days: z.record(
    z.iso.date(),
    z.object({
      review: z.array(identifier),
      attempts: z.number().nonnegative(),
      wordAttempts: z.number().nonnegative(),
    }),
  ),
  original: z.unknown(),
});
export const sessionSchema = z.object({
  sessionId: identifier,
  name: z.string(),
  mode: z.string(),
  bookIds: z.array(identifier),
  ids: z.array(identifier),
  questions: z.array(questionSchema),
  remaining: z.array(questionSchema).optional(),
  index: z.number().int().nonnegative(),
  draft: z.string(),
  random: z.boolean(),
  finished: z.boolean(),
  results: z.record(
    z.string(),
    z.object({
      answer: z.string(),
      revealed: z.boolean(),
      attemptId: z.string().optional(),
      legacy: z.unknown().optional(),
    }),
  ),
});
export const stateSchema = z.object({
  schemaVersion: z.literal(1),
  banks: z.array(bankSchema),
  archivedQuestions: z.array(questionSchema).default([]),
  batches: z.array(batchSchema),
  nodes: z.array(nodeSchema),
  attempts: z.array(attemptSchema),
  decisions: z.array(decisionSchema),
  legacy: z.array(legacySchema),
  session: sessionSchema.nullable(),
  settings: z.object({
    timeZone: z.string(),
    intervals: z.array(z.number().int().nonnegative()).min(1),
  }),
});
export type State = z.infer<typeof stateSchema>;
export type Attempt = State["attempts"][number];
export type Session = NonNullable<State["session"]>;
export function emptyState(): State {
  return {
    schemaVersion: 1,
    banks: [],
    archivedQuestions: [],
    batches: [],
    nodes: [],
    attempts: [],
    decisions: [],
    legacy: [],
    session: null,
    settings: {
      timeZone:
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin",
      intervals: [0, 1, 3, 6, 14],
    },
  };
}
export const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export function validateBank(raw: unknown): Bank {
  const bank = bankSchema.parse(raw);
  const ids = new Set<string>();
  const add = (id: string) => {
    if (!id.startsWith(bank.book.bookId + ":"))
      throw Error("词条和例句 ID 必须以 bookId: 开头");
    if (ids.has(id)) throw Error(`重复 ID：${id}`);
    ids.add(id);
  };
  for (const e of bank.entries) {
    add(e.entryId);
    for (const x of e.examples) add(x.exampleId);
  }
  const chapters = new Set(bank.chapters.map((c) => c.chapterId));
  if (chapters.size !== bank.chapters.length) throw Error("章节 ID 重复");
  for (const e of bank.entries)
    if (e.chapterId && !chapters.has(e.chapterId))
      throw Error("词条引用了不存在的章节");
  const setIds = new Set<string>();
  for (const set of bank.exerciseSets ?? []) {
    if (setIds.has(set.setId) || !chapters.has(set.chapterId))
      throw Error("章末练习组 ID 重复或章节不存在");
    setIds.add(set.setId);
    if (new Set(set.items.map((item) => item.number)).size !== set.items.length)
      throw Error("同一组章末练习包含重复题号");
    for (const item of set.items) add(item.exerciseId);
  }
  const qids = bankQuestions(bank).map((q) => q.questionId);
  if (new Set(qids).size !== qids.length)
    throw Error("题目 ID 与词条例句 ID 冲突");
  bank.entries.sort(
    (a, b) =>
      a.orderKey.localeCompare(b.orderKey, "en") ||
      a.entryId.localeCompare(b.entryId),
  );
  return bank;
}
export function questions(
  bank: Bank,
  type: "sentence" | "entry" | "mixed" = "sentence",
): Question[] {
  return bank.entries.flatMap((e) => [
    ...(type !== "sentence"
      ? [
          {
            questionId: `${e.entryId}:entry`,
            bookId: bank.book.bookId,
            entryId: e.entryId,
            type: "entry" as const,
            prompt: e.gloss,
            answers: [e.expression, ...e.alternatives],
            sourceRef: e.sourceRef,
            version: bank.book.contentVersion,
          },
        ]
      : []),
    ...(type !== "entry"
      ? e.examples.map((x) => ({
          questionId: x.exampleId,
          bookId: bank.book.bookId,
          entryId: e.entryId,
          exampleId: x.exampleId,
          type: "sentence" as const,
          prompt: x.prompt,
          answers: x.referenceAnswers,
          sourceRef: x.sourceRef,
          version: bank.book.contentVersion,
        }))
      : []),
  ]);
}
export function exerciseQuestions(
  bank: Bank,
  set: NonNullable<Bank["exerciseSets"]>[number],
): Question[] {
  return set.items.map(
    ({ exerciseId, prompt, answers, sourceRef, ...exercise }) => ({
      questionId: exerciseId,
      entryId: exerciseId,
      bookId: bank.book.bookId,
      version: bank.book.contentVersion,
      type: "exercise",
      prompt,
      answers,
      sourceRef,
      exercise,
    }),
  );
}
export function bankQuestions(bank: Bank): Question[] {
  return [
    ...questions(bank, "mixed"),
    ...(bank.exerciseSets ?? []).flatMap((set) => exerciseQuestions(bank, set)),
  ];
}
export function answerDisplay(q: Question, answer: string) {
  if (q.exercise?.kind !== "choice") return answer;
  const labels = q.exercise.options ?? {};
  const key = answer as keyof typeof labels;
  return labels[key] ? `${key}. ${labels[key]}` : answer;
}
export function allQuestions(s: State): Question[] {
  const qs = [
    ...s.banks.flatMap(bankQuestions),
    ...s.archivedQuestions,
    ...s.nodes.flatMap((n) => n.items),
  ];
  return [...new Map(qs.reverse().map((q) => [q.questionId, q])).values()];
}
