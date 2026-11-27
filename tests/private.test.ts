import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { it, expect } from "vitest";
import { legacyBank } from "../src/ingestion";
import { questions } from "../src/core/model";
const path = "wortwerk-legacy-bank-p01-p33.json";
it.skipIf(!existsSync(path))(
  "verifies private handover bank without publishing its content",
  () => {
    const raw = JSON.parse(readFileSync(path, "utf8")),
      b = legacyBank(raw);
    expect(b.entries).toHaveLength(205);
    expect(questions(b)).toHaveLength(261);
    expect(new Set(b.entries.map((e) => e.entryId)).size).toBe(205);
    expect(new Set(questions(b).map((q) => q.questionId)).size).toBe(261);
    for (let i = 0; i < raw.entries.length; i++) {
      const e = raw.entries[i],
        n = b.entries[i];
      expect(n.legacyOriginal).toEqual(e);
      expect(n.entryId).toBe(`de-collocations-2017:${e.id}`);
      expect(n.expression).toBe(e.de);
      expect(n.gloss).toBe(e.zh);
      expect(n.examples).toHaveLength(e.examples.length);
      expect(n.sourceRef?.printedPage).toBe(e.page);
      for (let j = 0; j < e.examples.length; j++) {
        expect(n.examples[j].exampleId).toBe(
          `de-collocations-2017:s${e.examples[j].id}`,
        );
        expect(n.examples[j].prompt).toBe(e.examples[j].zh);
        expect(n.examples[j].sourceRef?.printedPage).toBe(e.examples[j].page);
        expect(n.examples[j].referenceAnswers).toEqual(e.examples[j].answers);
      }
    }
    const html = readFileSync(
      "Wortwerk_德语固定搭配_记忆曲线学习系统.html",
      "utf8",
    );
    expect(createHash("sha256").update(html).digest("hex")).toBe(
      "2158df3eaa13bc79ff66468141330b74d80791d6493e9313a9a0aa94640ec0d3",
    );
    const match = html.match(/const BASE=(\[.*\]);/);
    expect(JSON.parse(match![1])).toEqual(raw.entries);
  },
);
