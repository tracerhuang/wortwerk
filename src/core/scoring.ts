import type { Question } from "./model";
export type Diff = {
  kind: "same" | "replace" | "delete" | "insert";
  actual: string;
  expected: string;
};
export function tokens(s: string, word = false): string[] {
  let text = s.normalize("NFC").replace(/[’‘]/g, "'");
  if (word)
    text = text
      .replace(/\bjdm\b\.?/gi, "jemandem")
      .replace(/\bjdn\b\.?/gi, "jemanden")
      .replace(/\betw\b\.?/gi, "etwas")
      .replace(/\((?:A|D|G|N)\.?\)/gi, "")
      .replace(/\b(?:Akkusativ|Dativ|Genitiv|Nominativ)\b/gi, "");
  return text.match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || [];
}
const prep = new Set(
  "an auf aus bei durch für gegen hinter in mit nach neben ohne seit über um unter von vor zu zwischen wegen trotz statt als am ans aufs beim im ins vom zum zur".split(
    " ",
  ),
);
const grammar = new Set(
  "der die das den dem des ein eine einen einem eines einer kein keine keinen keinem ich mich mir du dich dir er ihn ihm sie ihr ihnen es wir uns euch sich mein meine seinen seinem dieser diese dieses diesen diesem".split(
    " ",
  ),
);
function align(a: string[], b: string[]) {
  if (a.length > 1000 || b.length > 1000)
    throw Error("答案过长，请控制在 1000 个词以内");
  const d = Array.from({ length: a.length + 1 }, () =>
    Array<number>(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
  let i = a.length,
    j = b.length;
  const diff: Diff[] = [];
  while (i || j) {
    if (i && j && d[i][j] === d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1])) {
      diff.push({
        kind: a[i - 1] === b[j - 1] ? "same" : "replace",
        actual: a[--i],
        expected: b[--j],
      });
    } else if (i && d[i][j] === d[i - 1][j] + 1)
      diff.push({ kind: "delete", actual: a[--i], expected: "" });
    else diff.push({ kind: "insert", actual: "", expected: b[--j] });
  }
  return {
    score: Math.max(
      0,
      Math.round(
        100 * (1 - d[a.length][b.length] / Math.max(a.length, b.length, 1)),
      ),
    ),
    diff: diff.reverse(),
  };
}
function classify(diff: Diff[], a: string[], b: string[]) {
  const types = new Set<string>();
  if (
    a.join(" ") !== b.join(" ") &&
    [...a].sort().join(" ") === [...b].sort().join(" ")
  )
    types.add("词序");
  for (const x of diff) {
    if (x.kind === "same") continue;
    const l = x.actual.toLowerCase(),
      r = x.expected.toLowerCase();
    if (x.kind !== "replace") types.add("遗漏 / 多余");
    if (l === r) types.add("拼写 / 大小写");
    else if (prep.has(l) || prep.has(r)) types.add("介词 / 固定搭配");
    else if (grammar.has(l) || grammar.has(r)) types.add("语法 / 冠词格位");
    else if (
      l &&
      r &&
      l.replace(/(est|ern|en|er|em|es|st|e|n|s|t)$/, "") ===
        r.replace(/(est|ern|en|er|em|es|st|e|n|s|t)$/, "")
    )
      types.add("语法 / 词形变位");
    else if (l && r && align([...l], [...r]).score >= 70)
      types.add("拼写 / 大小写");
    else if (x.kind === "replace") types.add("词汇替换");
  }
  return [...types];
}
export function grade(q: Question, answer: string) {
  if (q.type === "exercise") {
    const normalize = (value: string) =>
      value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
    const match = q.answers.find(
      (reference) => normalize(reference) === normalize(answer),
    );
    return {
      reference: match ?? q.answers[0],
      score: match ? 100 : 0,
      diff: [],
      errorTypes: match ? [] : ["章末练习"],
    };
  }
  const a = tokens(answer, q.type === "entry");
  const best = q.answers
    .map((reference) => ({
      reference,
      ...align(a, tokens(reference, q.type === "entry")),
    }))
    .sort((a, b) => b.score - a.score)[0];
  return {
    ...best,
    errorTypes:
      best.score === 100
        ? []
        : classify(best.diff, a, tokens(best.reference, q.type === "entry")),
  };
}
export function shuffle<T>(input: T[], random = Math.random): T[] {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
