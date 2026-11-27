import { useState, type ReactNode } from "react";
import type { Bank, Entry, State } from "../core/model";
import { allQuestions } from "../core/model";
import { download } from "../components/download";
import type { Launch } from "./types";
const normalizePage = (value?: string | number) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase();

function matchesPrintedPage(source: Entry["sourceRef"], page: string) {
  const first = normalizePage(source?.printedPage);
  if (first === page) return true;
  const last = source?.lastPrintedPage;
  return (
    typeof last === "number" &&
    /^\d+$/.test(first) &&
    /^\d+$/.test(page) &&
    Number(first) <= Number(page) &&
    Number(page) <= last
  );
}

export function Library({
  bank,
  s,
  scoped,
  known,
  fileInput,
  launch,
  setBookId,
}: {
  bank?: Bank;
  s: State;
  scoped: Bank[];
  known: Set<string>;
  fileInput: ReactNode;
  launch: Launch;
  setBookId: (id: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [printedPage, setPrintedPage] = useState(""),
    [limit, setLimit] = useState(30),
    [hide, setHide] = useState(true);
  const page = normalizePage(printedPage);
  const keyword = search.trim().toLowerCase();
  const matches = scoped
    .flatMap((b) => b.entries)
    .filter(
      (entry) =>
        (!page ||
          matchesPrintedPage(entry.sourceRef, page) ||
          entry.examples.some((example) =>
            matchesPrintedPage(example.sourceRef, page),
          )) &&
        [
          entry.expression,
          entry.gloss,
          normalizePage(entry.sourceRef?.printedPage),
        ]
          .join(" ")
          .toLowerCase()
          .includes(keyword),
    );
  return (
    <>
      <div className="title-row">
        <div>
          <p className="eyebrow">你的私人书库</p>
          <h1>学习资料</h1>
        </div>
        {fileInput}
      </div>
      <div className="book-grid">
        {s.banks.map((b) => (
          <section className="card book" key={b.book.bookId}>
            <span className="pill">{b.book.targetLanguage} · 本地私有</span>
            <h2>{b.book.title}</h2>
            <p>
              {b.entries.length} 个词条 ·{" "}
              {b.entries.reduce((n, e) => n + e.examples.length, 0)} 个例句
            </p>
            <p className="muted">
              版本 {b.book.contentVersion} ·{" "}
              {b.book.coverage.status === "partial"
                ? "部分覆盖，尚非全书"
                : b.book.coverage.status === "complete"
                  ? "导入内容标记为完整"
                  : "覆盖范围待核对"}
            </p>
            <button
              className="secondary"
              onClick={() => {
                setBookId(b.book.bookId);
                setSearch("");
                setPrintedPage("");
                setLimit(30);
              }}
            >
              打开书籍
            </button>{" "}
            <button
              className="secondary"
              onClick={() => download(b, `wortwerk-bank-${b.book.bookId}.json`)}
            >
              导出题库
            </button>
          </section>
        ))}
      </div>
      <section className="card">
        <div className="spread">
          <h2>{bank?.book.title || "全部词条"}</h2>
          <button className="secondary" onClick={() => setHide(!hide)}>
            {hide ? "显示答案" : "隐藏答案"}
          </button>
        </div>
        <div className="filters">
          <label>
            关键词
            <input
              type="search"
              aria-label="搜索资料"
              placeholder="搜索词条或释义"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(30);
              }}
            />
          </label>
          <label>
            原书印刷页码
            <input
              type="search"
              placeholder="如 34"
              value={printedPage}
              onChange={(e) => {
                setPrintedPage(e.target.value);
                setLimit(30);
              }}
            />
          </label>
        </div>
        <p className="muted" role="status">
          {matches.length ? `${matches.length} 个词条` : "未找到匹配的词条。"}
        </p>
        {matches.slice(0, limit).map((e) => (
          <details className="entry" key={e.entryId}>
            <summary>
              <span className="muted">
                {e.sourceRef?.printedPage
                  ? `p.${e.sourceRef.printedPage} · `
                  : ""}
              </span>
              <b>{hide ? e.gloss : e.expression}</b> {!hide && e.gloss}{" "}
              {known.has(e.entryId) && <span className="pill">已背</span>}
            </summary>
            <p className="muted">{e.entryId}</p>
            {e.examples.map((x) => (
              <div className="example" key={x.exampleId}>
                <p>{x.prompt}</p>
                {!hide && (
                  <p className="reference">{x.referenceAnswers.join(" / ")}</p>
                )}
                <small>
                  {x.sourceRef?.printedPage != null &&
                    `p.${x.sourceRef.printedPage} · `}
                  {x.origin === "ai_generated"
                    ? "AI 生成"
                    : x.origin === "authored"
                      ? "原创示例"
                      : "来源原文 · 待按题库校验状态核对"}
                </small>
              </div>
            ))}
            <button
              className="secondary"
              onClick={() =>
                launch(
                  "entry-group",
                  allQuestions(s).filter((q) => q.entryId === e.entryId),
                )
              }
            >
              练习词条和例句
            </button>
          </details>
        ))}
        {matches.length > limit && (
          <button className="secondary" onClick={() => setLimit(limit + 30)}>
            显示更多词条
          </button>
        )}
      </section>
    </>
  );
}
