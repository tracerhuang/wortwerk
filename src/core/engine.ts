import {
  allQuestions,
  bankQuestions,
  questions,
  uid,
  type State,
  type Question,
  type Bank,
} from "./model";
import { addDays, assertPast, localDate } from "./dates";
import { grade, shuffle, tokens } from "./scoring";
export const todayFor = (s: State, now = new Date()) =>
  localDate(now, s.settings.timeZone);
export function learned(s: State, bookId?: string) {
  return new Set(
    s.batches
      .filter((b) => !b.revoked && (!bookId || b.bookId === bookId))
      .flatMap((b) => b.entryIds),
  );
}
export function entriesOn(s: State, date: string, bookId?: string) {
  return new Set(
    s.batches
      .filter(
        (b) =>
          !b.revoked &&
          b.learnedDate === date &&
          (!bookId || b.bookId === bookId),
      )
      .flatMap((b) => b.entryIds),
  );
}
export function endpointPreview(s: State, book: Bank, endId: string) {
  const last = book.entries.findIndex((e) => e.entryId === endId);
  if (last < 0) throw Error("请选择有效的结束词条");
  const known = learned(s, book.book.bookId);
  // Membership, rather than a cursor, also includes earlier omissions inserted by updates.
  return book.entries.slice(0, last + 1).filter((e) => !known.has(e.entryId));
}
export function checkIn(
  s: State,
  bookId: string,
  endId: string,
  date: string | undefined = undefined,
  now = new Date(),
) {
  date ??= todayFor(s, now);
  assertPast(date, todayFor(s, now));
  const bank = s.banks.find((b) => b.book.bookId === bookId);
  if (!bank) throw Error("书籍不存在");
  const entries = endpointPreview(s, bank, endId);
  if (!entries.length) throw Error("该范围没有尚未学习的词条");
  return recordStudyBatch(
    s,
    bank,
    entries.map((e) => e.entryId),
    date,
    now,
  );
}

function recordStudyBatch(
  s: State,
  bank: Bank,
  entryIds: string[],
  date: string,
  now: Date,
) {
  const bookId = bank.book.bookId;
  const batch = {
    batchId: uid("batch"),
    bookId,
    learnedDate: date,
    entryIds,
    createdAt: now.toISOString(),
    revoked: false,
    revisions: [],
  };
  s.batches.push(batch);
  const qs = questions(bank).filter((q) => batch.entryIds.includes(q.entryId));
  for (const offsetDays of [...new Set(s.settings.intervals)])
    s.nodes.push({
      nodeId: uid("node"),
      batchId: batch.batchId,
      bookId,
      offsetDays,
      dueDate: addDays(date, offsetDays),
      items: structuredClone(qs),
      completions: [],
    });
  return batch;
}
export function revokeBatch(s: State, batchId: string, now = new Date()) {
  const b = s.batches.find((x) => x.batchId === batchId);
  if (!b || b.revoked) throw Error("批次不存在");
  b.revoked = true;
  b.revisions.push(`${now.toISOString()}: revoked; attempts retained`);
}
export function activeNodes(s: State) {
  const active = new Set(
    s.batches.filter((b) => !b.revoked).map((b) => b.batchId),
  );
  return s.nodes.filter((n) => active.has(n.batchId));
}
export function pendingItems(n: State["nodes"][number]) {
  return n.items.filter(
    (q) => !n.completions.some((c) => c.questionId === q.questionId),
  );
}
export function dueQuestions(s: State, date = todayFor(s), bookId?: string) {
  const map = new Map<string, Question>();
  for (const n of activeNodes(s)
    .filter((n) => n.dueDate <= date && (!bookId || n.bookId === bookId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)))
    for (const q of pendingItems(n))
      if (!map.has(q.questionId)) map.set(q.questionId, q);
  return [...map.values()];
}
export function recordFor(s: State, id: string) {
  const old = s.legacy
    .flatMap((l) => Object.entries(l.records))
    .find(([q]) => q === id)?.[1];
  const out = {
    attempts: old?.attempts || 0,
    wrong: old?.wrong || 0,
    passed: old?.passed || false,
    lastScore: old?.lastScore || 0,
    lastAnswer: old?.lastAnswer || "",
    lastWrongAnswer: old?.lastWrongAnswer || "",
    wrongKnownMin: old?.wrongKnownMin || false,
    typeCounts: { ...old?.typeCounts },
  };
  for (const a of s.attempts.filter((a) => a.questionId === id)) {
    const accepted = s.decisions.some((d) => d.attemptId === a.attemptId);
    out.attempts++;
    out.lastScore = a.score;
    out.lastAnswer = a.answer;
    out.passed = a.autoPassed || accepted;
    if (!a.autoPassed && !accepted) {
      out.wrong++;
      out.lastWrongAnswer = a.answer;
      for (const t of a.errorTypes)
        out.typeCounts[t] = (out.typeCounts[t] || 0) + 1;
    }
  }
  return out;
}
export function selectQuestions(
  s: State,
  mode: string,
  bookId?: string,
  type: "sentence" | "entry" | "mixed" = "sentence",
  date = todayFor(s),
) {
  const qs = s.banks
    .filter((b) => !bookId || b.book.bookId === bookId)
    .flatMap((b) => questions(b, type));
  if (mode === "new") {
    const known = learned(s, bookId);
    const selected = qs.filter((q) => !known.has(q.entryId));
    if (type !== "sentence") return selected;
    const withExamples = new Set(qs.map((q) => q.entryId));
    const wordsOnly = s.banks
      .filter((b) => !bookId || b.book.bookId === bookId)
      .flatMap((b) => questions(b, "entry"))
      .filter((q) => !known.has(q.entryId) && !withExamples.has(q.entryId));
    return [...selected, ...wordsOnly];
  }
  if (mode === "due") return dueQuestions(s, date, bookId);
  if (mode === "mistakes")
    return allQuestions(s)
      .filter((q) => !bookId || q.bookId === bookId)
      .filter((q) => {
        const r = recordFor(s, q.questionId);
        return r.wrong > 0 && !r.passed;
      });
  const ids =
    mode === "today"
      ? entriesOn(s, date, bookId)
      : mode === "basic"
        ? entriesOn(s, addDays(date, -1), bookId)
        : learned(s, bookId);
  return mode === "free" ? qs : qs.filter((q) => ids.has(q.entryId));
}
export function startSession(
  s: State,
  qs: Question[],
  name: string,
  mode = "free",
  random = true,
  groupSize = Infinity,
) {
  const unique = [...new Map(qs.map((q) => [q.questionId, q])).values()];
  if (!unique.length)
    throw Error("这个范围暂无题目。请先导入题库或选择另一种题型。");
  const ordered = random ? shuffle(unique) : unique;
  const group = ordered.slice(0, groupSize);
  s.session = {
    sessionId: uid("session"),
    name,
    mode,
    bookIds: [...new Set(qs.map((q) => q.bookId))],
    ids: group.map((q) => q.questionId),
    questions: structuredClone(group),
    remaining: structuredClone(ordered.slice(groupSize)),
    index: 0,
    draft: "",
    random,
    finished: false,
    results: {},
  };
}
export const PRACTICE_GROUP_SIZE = 10;

export function nextGroupQuestions(s: State) {
  const session = s.session;
  if (!session?.finished) return [];
  if (session.remaining?.length) return session.remaining;
  if (session.mode !== "entry-group") return [];
  const first = session.questions[0];
  const bank = s.banks.find((b) => b.book.bookId === first.bookId);
  const position =
    bank?.entries.findIndex((e) => e.entryId === first.entryId) ?? -1;
  const next = position >= 0 ? bank?.entries[position + 1] : undefined;
  return bank && next
    ? questions(bank, "mixed").filter((q) => q.entryId === next.entryId)
    : [];
}

export function continuePractice(s: State) {
  const session = s.session;
  const next = nextGroupQuestions(s);
  if (!session || !next.length) return;
  const byEntry = session.mode === "entry-group";
  startSession(
    s,
    next,
    session.name,
    session.mode,
    byEntry && session.random,
    byEntry ? Infinity : PRACTICE_GROUP_SIZE,
  );
  // The original selection was shuffled once before it was split into groups.
  s.session!.random = session.random;
}

export function submitPractice(
  s: State,
  q: Question,
  answer: string,
  now = new Date(),
) {
  return submit(s, q, answer, now, true);
}

export function submit(
  s: State,
  q: Question,
  answer: string,
  now = new Date(),
  recordNewEntry = false,
) {
  if (!tokens(answer, q.type === "entry").length)
    throw Error("请先填写有效答案");
  if (answer.length > 20000) throw Error("答案过长");
  const result = grade(q, answer),
    date = todayFor(s, now),
    refs: string[] = [];
  if (
    recordNewEntry &&
    q.type !== "exercise" &&
    !learned(s, q.bookId).has(q.entryId)
  ) {
    const bank = s.banks.find((b) => b.book.bookId === q.bookId);
    if (bank?.entries.some((e) => e.entryId === q.entryId)) {
      recordStudyBatch(s, bank, [q.entryId], date, now);
    }
  }
  const countedReview =
    q.type === "sentence" && learned(s, q.bookId).has(q.entryId);
  const a = {
    attemptId: uid("attempt"),
    questionId: q.questionId,
    bookId: q.bookId,
    entryId: q.entryId,
    type: q.type,
    submittedAt: now.toISOString(),
    localDate: date,
    answer,
    referenceVersion: q.version,
    reference: result.reference,
    score: result.score,
    autoPassed: result.score === 100,
    errorTypes: result.errorTypes,
    diff: result.diff,
    reviewNodeRefs: refs,
    countedReview,
  };
  // One actual submission may catch up several already-due nodes; future nodes stay pending.
  if (countedReview)
    for (const n of activeNodes(s))
      if (
        n.dueDate <= date &&
        n.items.some((x) => x.questionId === q.questionId) &&
        !n.completions.some((c) => c.questionId === q.questionId)
      ) {
        n.completions.push({
          questionId: q.questionId,
          eventId: a.attemptId,
          actualDate: date,
        });
        refs.push(n.nodeId);
      }
  s.attempts.push(a);
  if (s.session)
    s.session.results[q.questionId] = {
      answer,
      revealed: false,
      attemptId: a.attemptId,
    };
  if (s.session) s.session.draft = "";
  return a;
}
export function acceptAttempt(s: State, attemptId: string, now = new Date()) {
  const a = s.attempts.find((a) => a.attemptId === attemptId);
  if (!a) throw Error("答题记录不存在");
  if (!s.decisions.some((d) => d.attemptId === attemptId))
    s.decisions.push({
      decisionId: uid("decision"),
      attemptId,
      decidedAt: now.toISOString(),
      localDate: todayFor(s, now),
      kind: "accepted",
    });
}
export function dayStats(s: State, date: string, bookId?: string) {
  const list = s.attempts.filter(
    (a) => a.localDate === date && (!bookId || a.bookId === bookId),
  );
  const legacy = s.legacy
    .filter((l) => !bookId || l.bookId === bookId)
    .map((l) => l.days[date])
    .filter(Boolean);
  const review = new Set([
    ...legacy.flatMap((d) => d.review),
    ...list.filter((a) => a.countedReview).map((a) => a.questionId),
  ]);
  return {
    newEntries: entriesOn(s, date, bookId).size,
    review: review.size,
    attempts:
      list.filter((a) => a.type === "sentence").length +
      legacy.reduce((n, d) => n + d.attempts, 0),
    wordAttempts:
      list.filter((a) => a.type === "entry").length +
      legacy.reduce((n, d) => n + d.wordAttempts, 0),
    exerciseAttempts: list.filter((a) => a.type === "exercise").length,
    passed: list.filter(
      (a) =>
        a.autoPassed || s.decisions.some((d) => d.attemptId === a.attemptId),
    ).length,
  };
}
export function streak(s: State, bookId?: string, date = todayFor(s)) {
  let d = date,
    n = 0;
  const active = (d: string) => {
    const x = dayStats(s, d, bookId);
    return x.newEntries + x.review + x.exerciseAttempts > 0;
  };
  if (!active(d)) d = addDays(d, -1);
  while (active(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
export function bankDiff(old: Bank | undefined, next: Bank) {
  const before = new Map(old?.entries.map((e) => [e.entryId, e]) || []),
    after = new Map(next.entries.map((e) => [e.entryId, e]));
  return {
    added: next.entries.filter((e) => !before.has(e.entryId)).length,
    changed: next.entries.filter(
      (e) =>
        before.has(e.entryId) &&
        JSON.stringify(before.get(e.entryId)) !== JSON.stringify(e),
    ).length,
    removed: [...before.keys()].filter((id) => !after.has(id)).length,
  };
}
export function mergeBank(s: State, bank: Bank) {
  const otherIds = new Set(
    s.banks
      .filter((b) => b.book.bookId !== bank.book.bookId)
      .flatMap((b) => bankQuestions(b).map((q) => q.questionId)),
  );
  if (bankQuestions(bank).some((q) => otherIds.has(q.questionId)))
    throw Error("题目 ID 与其他书籍冲突，请使用独立的 bookId 命名空间");
  const i = s.banks.findIndex((b) => b.book.bookId === bank.book.bookId);
  if (i < 0) s.banks.push(bank);
  else {
    const nextIds = new Set(bankQuestions(bank).map((q) => q.questionId));
    const archived = new Map(s.archivedQuestions.map((q) => [q.questionId, q]));
    for (const q of bankQuestions(s.banks[i]))
      if (!nextIds.has(q.questionId))
        archived.set(q.questionId, structuredClone(q));
    for (const id of nextIds) archived.delete(id);
    s.archivedQuestions = [...archived.values()];
    s.banks[i] = bank;
  }
}
export function questionLookup(s: State, id: string) {
  return (
    allQuestions(s).find((q) => q.questionId === id) ||
    s.nodes.flatMap((n) => n.items).find((q) => q.questionId === id)
  );
}
