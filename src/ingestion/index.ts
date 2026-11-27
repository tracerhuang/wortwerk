import { z } from "zod";
import { validateBank, type Bank } from "../core/model";
export interface IngestionAdapter {
  id: string;
  accepts(input: unknown): boolean;
  parse(input: unknown): Bank;
}
export const legacyEntrySchema = z
  .object({
    id: z.string().min(1),
    page: z.number().int().positive(),
    section: z.string(),
    de: z.string().min(1),
    zh: z.string().min(1),
    alternatives: z.array(z.string()).optional(),
    examples: z.array(
      z
        .object({
          id: z.number().int().positive(),
          page: z.number().int().positive(),
          zh: z.string().min(1),
          answers: z.array(z.string().min(1)).min(1),
        })
        .passthrough(),
    ),
  })
  .passthrough();
export const legacyBankSchema = z.object({
  entries: z.array(legacyEntrySchema).min(1),
});
export const LEGACY_BOOK = "de-collocations-2017";
export function legacyBank(input: unknown, bookId = LEGACY_BOOK): Bank {
  const raw = legacyBankSchema.parse(input);
  const sections = [...new Set(raw.entries.map((e) => e.section))];
  return validateBank({
    schemaVersion: 1,
    book: {
      bookId,
      title:
        bookId === LEGACY_BOOK ? "德语固定搭配全攻略 · 已收录部分" : bookId,
      sourceLanguage: "zh",
      targetLanguage: "de",
      contentVersion: "legacy-1",
      visibility: "private",
      coverage: {
        status: "partial",
        transcribedPrintedPageRanges: [
          [
            Math.min(...raw.entries.map((e) => e.page)),
            Math.max(...raw.entries.map((e) => e.page)),
          ],
        ],
        verifiedPrintedPageRanges: [],
      },
    },
    chapters: sections.map((title, i) => ({
      chapterId: `${bookId}:chapter-${i}`,
      title,
      orderKey: String(i).padStart(6, "0"),
    })),
    entries: raw.entries.map((e, i) => ({
      entryId: `${bookId}:${e.id}`,
      legacyEntryId: e.id,
      chapterId: `${bookId}:chapter-${sections.indexOf(e.section)}`,
      orderKey: String(i).padStart(8, "0"),
      expression: e.de,
      gloss: e.zh,
      alternatives: e.alternatives || [],
      sourceRef: { printedPage: e.page },
      validationStatus: "needs_full_source_check",
      legacyOriginal: e,
      examples: e.examples.map((x) => ({
        exampleId: `${bookId}:s${x.id}`,
        legacyExampleId: x.id,
        prompt: x.zh,
        referenceAnswers: x.answers,
        sourceRef: { printedPage: x.page },
        origin: "source",
        legacyOriginal: x,
      })),
    })),
  });
}
export const adapters: IngestionAdapter[] = [
  {
    id: "json-v1",
    accepts: (x) => !!x && typeof x === "object" && "schemaVersion" in x,
    parse: validateBank,
  },
  {
    id: "legacy-json",
    accepts: (x) => !!x && typeof x === "object" && "entries" in x,
    parse: (x) => legacyBank(x),
  },
];
export function ingest(input: unknown) {
  const adapter = adapters.find((a) => a.accepts(input));
  if (!adapter)
    throw Error(
      "不支持的题库格式。Phase 1 支持标准 JSON 与旧版 entries JSON；PDF/OCR 尚未实现。",
    );
  return adapter.parse(input);
}
export type DocumentJob = {
  documentId: string;
  sourceHash: string;
  mimeType: string;
  status: "queued" | "processing" | "needs_review" | "failed" | "complete";
  checkpoint?: string;
  pages: {
    pageIndex: number;
    printedPageLabel?: string;
    status:
      "unprocessed" | "extracted" | "needs_review" | "verified" | "failed";
    warnings: string[];
  }[];
};
// Future adapters produce the same validated Bank, with provenance; they never call remote services implicitly.
export interface DocumentAdapter {
  supports(mimeType: string): boolean;
  extract(
    file: Blob,
    job: DocumentJob,
    signal: AbortSignal,
  ): AsyncIterable<{ job: DocumentJob; candidateBank?: unknown }>;
}
