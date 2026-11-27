import { describe, it, expect, vi } from "vitest";
import { emptyState, validateBank, questions } from "../src/core/model";
import {
  checkIn,
  selectQuestions,
  submit,
  dayStats,
  recordFor,
  acceptAttempt,
  startSession,
  continuePractice,
  submitPractice,
  PRACTICE_GROUP_SIZE,
  mergeBank,
  revokeBatch,
  pendingItems,
  dueQuestions,
  endpointPreview,
} from "../src/core/engine";
import { addDays, localDate, validDate } from "../src/core/dates";
import { grade, shuffle } from "../src/core/scoring";
import { migrateProgress, restoreBackup } from "../src/storage/migration";
import { legacyBank } from "../src/ingestion";
import demo from "../fixtures/demo.json";
import second from "../fixtures/second-book.json";
const now = new Date("2026-11-26T12:00:00Z");
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(now);
function setup() {
  const s = emptyState();
  s.settings.timeZone = "Europe/Berlin";
  s.banks = [validateBank(demo), validateBank(second)];
  return s;
}
function large() {
  const b = validateBank(demo);
  b.entries = Array.from({ length: 20 }, (_, i) => ({
    ...structuredClone(b.entries[0]),
    entryId: `${b.book.bookId}:e${i + 1}`,
    orderKey: String(i).padStart(3, "0"),
    examples: [
      { ...b.entries[0].examples[0], exampleId: `${b.book.bookId}:s${i + 1}` },
    ],
  }));
  return b;
}
const raw = {
  entries: [
    {
      id: "e001",
      page: 1,
      section: "测试",
      de: "Guten Morgen",
      zh: "早上好",
      examples: [
        {
          id: 1,
          page: 1,
          zh: "早上好，米娅！",
          answers: ["Guten Morgen, Mia!"],
        },
      ],
    },
  ],
};
describe("calendar dates", () => {
  it("handles month/year rollover and DST as calendar days", () => {
    expect(addDays("2026-11-26", 6)).toBe("2026-12-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(validDate("2026-02-30")).toBe(false);
  });
  it("uses the chosen local timezone around midnight", () => {
    expect(localDate(new Date("2026-03-29T22:15Z"), "Europe/Berlin")).toBe(
      "2026-03-30",
    );
    expect(localDate(new Date("2026-10-25T23:15Z"), "Europe/Berlin")).toBe(
      "2026-10-26",
    );
  });
});
describe("learning engine", () => {
  it("checks in 10 then 15 then 20 without duplicate membership", () => {
    const s = setup(),
      b = large();
    s.banks[0] = b;
    checkIn(s, b.book.bookId, b.entries[9].entryId, "2026-11-25", now);
    checkIn(s, b.book.bookId, b.entries[14].entryId, "2026-11-25", now);
    checkIn(s, b.book.bookId, b.entries[19].entryId, "2026-11-26", now);
    expect(dayStats(s, "2026-11-25").newEntries).toBe(15);
    expect(dayStats(s, "2026-11-26").newEntries).toBe(5);
    expect(
      selectQuestions(s, "basic", undefined, "sentence", "2026-11-26"),
    ).toHaveLength(15);
    expect(selectQuestions(s, "advanced")).toHaveLength(20);
    expect(
      selectQuestions(s, "basic", undefined, "sentence", "2026-11-28"),
    ).toHaveLength(0);
  });
  it("keeps books separate and supports entries without examples", () => {
    const s = setup();
    checkIn(s, "demo-notes", "demo-notes:e002", undefined, now);
    expect(selectQuestions(s, "advanced", "demo-everyday")).toHaveLength(0);
    expect(selectQuestions(s, "advanced", "demo-notes")).toHaveLength(0);
    expect(selectQuestions(s, "advanced", "demo-notes", "entry")).toHaveLength(
      2,
    );
  });
  it("creates five nodes with snapshots and only covers already-due nodes", () => {
    const s = setup(),
      b = s.banks[0];
    checkIn(s, b.book.bookId, b.entries[0].entryId, "2026-11-23", now);
    expect(s.nodes.map((n) => n.dueDate)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-26",
      "2026-11-29",
      "2026-12-07",
    ]);
    const q = questions(b)[0],
      a = submit(s, q, "incorrect", now);
    expect(a.reviewNodeRefs).toHaveLength(3);
    expect(s.nodes.map((n) => n.completions.length)).toEqual([1, 1, 1, 0, 0]);
    expect(s.nodes[0].completions[0].actualDate).toBe("2026-11-26");
    expect(dayStats(s, "2026-11-23").review).toBe(0);
    expect(dayStats(s, "2026-11-26").review).toBe(1);
    submit(s, q, "wrong again", now);
    expect(dayStats(s, "2026-11-26").review).toBe(1);
    expect(dayStats(s, "2026-11-26").attempts).toBe(2);
  });
  it("supports partial completion and keeps overdue work", () => {
    const s = setup(),
      b = s.banks[0];
    checkIn(s, b.book.bookId, b.entries[2].entryId, "2026-11-01", now);
    submit(s, questions(b)[0], "wrong", now);
    expect(pendingItems(s.nodes[0])).toHaveLength(2);
    expect(dueQuestions(s)).toHaveLength(2);
  });
  it("does not count views, skips, drafts, blanks or unlearned examples as heatmap review", () => {
    const s = setup(),
      q = questions(s.banks[0])[0];
    startSession(s, [q], "test");
    s.session!.draft = "draft";
    s.session!.results[q.questionId] = { answer: "", revealed: true };
    expect(dayStats(s, "2026-11-26").review).toBe(0);
    expect(() => submit(s, q, " ... ", now)).toThrow();
    submit(s, q, "wrong", now);
    expect(dayStats(s, "2026-11-26").review).toBe(0);
    expect(dayStats(s, "2026-11-26").attempts).toBe(1);
  });
  it("records manual acceptance separately and keeps original automatic scores", () => {
    const s = setup(),
      q = questions(s.banks[0])[0],
      a = submit(s, q, "wrong", now);
    expect(recordFor(s, q.questionId).wrong).toBe(1);
    acceptAttempt(s, a.attemptId, now);
    acceptAttempt(s, a.attemptId, now);
    expect(s.decisions).toHaveLength(1);
    expect(recordFor(s, q.questionId).passed).toBe(true);
    expect(recordFor(s, q.questionId).wrong).toBe(0);
    expect(s.attempts[0].score).toBe(0);
    submit(s, q, q.answers[0], now);
    expect(s.attempts).toHaveLength(2);
  });
  it("keeps historical mistakes after correction", () => {
    const s = setup(),
      q = questions(s.banks[0])[0];
    submit(s, q, "wrong", now);
    submit(s, q, q.answers[0], now);
    expect(recordFor(s, q.questionId).wrong).toBe(1);
    expect(recordFor(s, q.questionId).passed).toBe(true);
  });
  it("does not learn inserted entries and preserves node versions on bank updates", () => {
    const s = setup(),
      b = s.banks[0];
    checkIn(s, b.book.bookId, b.entries[2].entryId, undefined, now);
    const revised = structuredClone(b);
    revised.book.contentVersion = "2";
    revised.entries.splice(1, 0, {
      ...structuredClone(b.entries[0]),
      entryId: "demo-everyday:inserted",
      orderKey: "001a",
      examples: [],
    });
    mergeBank(s, validateBank(revised));
    mergeBank(s, validateBank(revised));
    expect(s.banks).toHaveLength(2);
    expect(dayStats(s, "2026-11-26").newEntries).toBe(3);
    expect(
      endpointPreview(s, s.banks[0], b.entries[2].entryId).map(
        (e) => e.entryId,
      ),
    ).toEqual(["demo-everyday:inserted"]);
    expect(s.nodes[0].items[0].version).toBe("1.0.0");
  });
  it("undo preserves real attempts and heatmap history", () => {
    const s = setup(),
      b = s.banks[0],
      batch = checkIn(s, b.book.bookId, b.entries[0].entryId, undefined, now);
    submit(s, questions(b)[0], "wrong", now);
    revokeBatch(s, batch.batchId, now);
    expect(dayStats(s, "2026-11-26").newEntries).toBe(0);
    expect(dayStats(s, "2026-11-26").review).toBe(1);
    expect(dueQuestions(s)).toHaveLength(0);
  });
  it("rejects future check-ins", () => {
    const s = setup();
    expect(() =>
      checkIn(s, "demo-everyday", "demo-everyday:e001", "2026-11-27", now),
    ).toThrow();
  });
  it("persists an unbiased queue containing every question once", () => {
    const s = setup(),
      qs = questions(s.banks[0]);
    expect(new Set(shuffle(qs)).size).toBe(qs.length);
    startSession(s, [...qs, qs[0]], "all");
    s.session!.draft = "unfinished";
    expect(
      restoreBackup(JSON.parse(JSON.stringify(s)), "2026-11-26").session,
    ).toEqual(s.session);
  });
});
describe("offline grading", () => {
  const q = questions(validateBank(demo))[0];
  it("ignores punctuation and whitespace, preserves case, normalizes Unicode and uses best variant", () => {
    expect(grade(q, "  Guten   Morgen Mia. ").score).toBe(100);
    expect(grade(q, "guten Morgen Mia").score).toBeLessThan(100);
    expect(
      grade({ ...q, answers: ["Grüße!", "Hallo!"] }, "Gru\u0308ße").score,
    ).toBe(100);
    expect(grade({ ...q, answers: ["A B", "C D"] }, "C D").score).toBe(100);
  });
  it("explains missing words, word order, prepositions and case", () => {
    expect(
      grade({ ...q, answers: ["Ich gehe mit dir."] }, "Ich gehe von dir.")
        .errorTypes,
    ).toContain("介词 / 固定搭配");
    expect(
      grade({ ...q, answers: ["Ich trinke Tee."] }, "Tee trinke Ich.")
        .errorTypes,
    ).toContain("词序");
    expect(grade(q, "Guten Mia").errorTypes).toContain("遗漏 / 多余");
    expect(grade(q, "guten Morgen Mia").errorTypes).toContain("拼写 / 大小写");
  });
  it("normalizes word abbreviations only in entry practice", () => {
    expect(
      grade(
        { ...q, type: "entry", answers: ["mit jemandem sprechen (D.)"] },
        "mit jdm. sprechen",
      ).score,
    ).toBe(100);
  });
});
describe("legacy migration and backup", () => {
  it("preserves legacy IDs, source, answers and original fields", () => {
    const b = legacyBank(raw);
    expect(b.entries[0].entryId).toBe("de-collocations-2017:e001");
    expect(b.entries[0].examples[0].exampleId).toBe("de-collocations-2017:s1");
    expect(b.entries[0].legacyOriginal).toEqual(raw.entries[0]);
    expect(questions(b, "entry")[0].questionId).toBe(
      "de-collocations-2017:e001:entry",
    );
  });
  it("maps v3 ranges, days and active queue without inventing attempts and is idempotent", async () => {
    const s = emptyState();
    s.banks = [legacyBank(raw)];
    const backup = {
      version: 3,
      records: {
        s1: {
          attempts: 3,
          wrong: 1,
          passed: false,
          lastScore: 20,
          lastAnswer: "alt",
        },
      },
      batches: [{ date: "2026-11-25", start: "e001", end: "e001" }],
      days: {
        "2026-11-26": { review: { s1: true }, attempts: 3, wordAttempts: 1 },
      },
      active: {
        ids: ["s1", "ve001"],
        index: 0,
        name: "旧练习",
        results: {},
        draft: "Hallo",
        random: true,
      },
    };
    const migrated = await migrateProgress(s, backup, "2026-11-26");
    expect(migrated.attempts).toHaveLength(0);
    expect(migrated.legacy[0].records["de-collocations-2017:s1"].attempts).toBe(
      3,
    );
    expect(migrated.session?.draft).toBe("Hallo");
    expect(dayStats(migrated, "2026-11-26").review).toBe(1);
    expect(migrated.nodes[0].completions[0].legacy).toBe(true);
    expect(await migrateProgress(migrated, backup, "2026-11-26")).toEqual(
      migrated,
    );
    expect(
      restoreBackup(JSON.parse(JSON.stringify(migrated)), "2026-11-26"),
    ).toEqual(migrated);
  });
  it("imports early 102 records with lower-bound mistakes and no fabricated study dates", async () => {
    const s = emptyState();
    s.banks = [legacyBank(raw)];
    const m = await migrateProgress(
      s,
      {
        records: {
          "1": { attempts: 6, score: 40, passed: false, answer: "old" },
        },
      },
      "2026-11-26",
    );
    expect(m.batches).toHaveLength(0);
    expect(m.attempts).toHaveLength(0);
    expect(m.legacy[0].records["de-collocations-2017:s1"].wrongKnownMin).toBe(
      true,
    );
    expect(m.legacy[0].days).toEqual({});
  });
  it("isolates legacy IDs in a second namespace and validates duplicate IDs", () => {
    expect(legacyBank(raw, "another-book").entries[0].entryId).toBe(
      "another-book:e001",
    );
    expect(() =>
      legacyBank({ entries: [...raw.entries, ...raw.entries] }),
    ).toThrow();
  });
  it("rejects invalid references, unknown IDs and future history", async () => {
    const s = emptyState();
    s.banks = [legacyBank(raw)];
    await expect(
      migrateProgress(
        s,
        { version: 3, records: { s999: { attempts: 1 } } },
        "2026-11-26",
      ),
    ).rejects.toThrow();
    s.attempts.push({} as any);
    expect(() => restoreBackup(s, "2026-11-26")).toThrow();
  });
});

describe("content revision safety", () => {
  it("archives removed questions, retains historical mistakes and original task answers", () => {
    const s = setup(),
      b = s.banks[0],
      q = questions(b)[0];
    checkIn(s, b.book.bookId, b.entries[0].entryId, undefined, now);
    submit(s, q, "wrong", now);
    const changed = structuredClone(b);
    changed.entries = changed.entries.slice(1);
    changed.book.contentVersion = "2";
    mergeBank(s, changed);
    expect(s.archivedQuestions.some((x) => x.questionId === q.questionId)).toBe(
      true,
    );
    expect(selectQuestions(s, "mistakes").map((q) => q.questionId)).toContain(
      q.questionId,
    );
    expect(s.nodes[0].items[0].answers).toEqual(q.answers);
    expect(
      restoreBackup(JSON.parse(JSON.stringify(s)), "2026-11-26")
        .archivedQuestions,
    ).toEqual(s.archivedQuestions);
  });
  it("rejects overlapping namespace IDs across books", () => {
    const s = setup();
    const a = validateBank({
      schemaVersion: 1,
      book: {
        bookId: "outer",
        title: "one",
        sourceLanguage: "zh",
        targetLanguage: "en",
        contentVersion: "1",
      },
      entries: [
        {
          entryId: "outer:nested:e1",
          expression: "one",
          gloss: "一",
          orderKey: "1",
          examples: [],
        },
      ],
    });
    const b = validateBank({
      ...a,
      book: { ...a.book, bookId: "outer:nested" },
    });
    mergeBank(s, a);
    expect(() => mergeBank(s, b)).toThrow("冲突");
  });
  it("retains extras and their exact legacy IDs during progress migration", async () => {
    const s = emptyState();
    s.banks = [legacyBank(raw)];
    const extra = {
      ...raw.entries[0],
      id: "e002",
      page: 2,
      examples: [{ ...raw.entries[0].examples[0], id: 2, page: 2 }],
    };
    const next = await migrateProgress(
      s,
      {
        version: 3,
        extras: [extra],
        records: { s2: { attempts: 1, wrong: 1 } },
        batches: [{ date: "2026-11-26", start: "e001", end: "e002" }],
      },
      "2026-11-26",
    );
    expect(next.banks[0].entries).toHaveLength(2);
    expect(next.batches[0].entryIds).toEqual([
      "de-collocations-2017:e001",
      "de-collocations-2017:e002",
    ]);
    expect(next.banks[0].entries[1].legacyOriginal).toEqual(extra);
  });
});

it("resumes successive practice groups without losing or repeating selected questions", () => {
  const s = setup();
  s.banks[0] = large();
  const selection = questions(s.banks[0]);
  startSession(s, selection, "全部", "free", false, PRACTICE_GROUP_SIZE);
  expect(s.session!.ids).toEqual(
    selection.slice(0, 10).map((q) => q.questionId),
  );
  s.session!.finished = true;
  const restored = restoreBackup(JSON.parse(JSON.stringify(s)), "2026-11-26");
  continuePractice(restored);
  expect(restored.session!.ids).toEqual(
    selection.slice(10).map((q) => q.questionId),
  );
  expect(restored.session!.remaining).toEqual([]);
});

it("records only the first actual submission for each new entry and starts its review", () => {
  const s = setup();
  const [q, other] = questions(s.banks[0]);
  startSession(s, [q, other], "新词");
  expect(() => submitPractice(s, q, " ", now)).toThrow();
  expect(s.batches).toHaveLength(0);
  submitPractice(s, q, "wrong", now);
  submitPractice(s, q, q.answers[0], now);
  expect(s.batches.flatMap((b) => b.entryIds)).toEqual([q.entryId]);
  expect(s.nodes).toHaveLength(5);
  expect(s.nodes[0].completions).toHaveLength(1);
  expect(dayStats(s, "2026-11-26").review).toBe(1);
});
