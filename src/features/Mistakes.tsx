import { answerDisplay } from "../core/model";
import { useState } from "react";
import type { Question } from "../core/model";
import { recordFor } from "../core/engine";
import type { Launch } from "./types";
type Row = { q: Question; r: ReturnType<typeof recordFor> };
export function Mistakes({
  mistakes,
  pendingMistakes,
  launch,
}: {
  mistakes: Row[];
  pendingMistakes: Row[];
  launch: Launch;
}) {
  const [mistakeFilter, setMistakeFilter] = useState("pending"),
    [errorType, setErrorType] = useState("");
  return (
    <>
      <div className="title-row">
        <div>
          <h1>错题本</h1>
          <p>
            {pendingMistakes.length} 道待订正 ·{" "}
            {mistakes.length - pendingMistakes.length} 道已订正
          </p>
        </div>
        <button onClick={() => launch("mistakes")}>重练待订正</button>
      </div>
      <section className="card">
        <div className="filters">
          <label>
            状态
            <select
              aria-label="状态"
              value={mistakeFilter}
              onChange={(e) => setMistakeFilter(e.target.value)}
            >
              <option value="pending">待订正</option>
              <option value="corrected">已订正</option>
              <option value="all">全部</option>
            </select>
          </label>
          <label>
            可能的错误类型
            <select
              value={errorType}
              onChange={(e) => setErrorType(e.target.value)}
            >
              <option value="">全部类型</option>
              {[
                ...new Set(
                  mistakes.flatMap((x) => Object.keys(x.r.typeCounts)),
                ),
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="chips">
          {Object.entries(
            mistakes.reduce(
              (sum, x) => {
                for (const [k, v] of Object.entries(x.r.typeCounts))
                  sum[k] = (sum[k] || 0) + v;
                return sum;
              },
              {} as Record<string, number>,
            ),
          ).map(([k, v]) => (
            <span className="pill" key={k}>
              {k} · {v}
            </span>
          ))}
        </div>
        <p className="muted">
          类型为离线规则推测。人工认可会另存事件，保留原自动评分与答题历史。
        </p>
        {mistakes
          .filter(
            (x) =>
              (mistakeFilter === "all" ||
                (mistakeFilter === "corrected" ? x.r.passed : !x.r.passed)) &&
              (!errorType || x.r.typeCounts[errorType] > 0),
          )
          .map(({ q, r }) => (
            <article className="mistake" key={q.questionId}>
              <div className="spread">
                <h3>{q.prompt}</h3>
                <span className="pill">
                  {r.passed ? "已订正" : "待订正"} · 错 {r.wrong}
                  {r.wrongKnownMin ? "+" : ""} 次
                </span>
              </div>
              <p className="reference">{answerDisplay(q, q.answers[0])}</p>
              <p>
                最近错误：
                {answerDisplay(
                  q,
                  r.lastWrongAnswer || r.lastAnswer || "未记录",
                )}
              </p>
              <small>
                {q.bookId} · {q.questionId} · 最新自动分数 {r.lastScore}
              </small>
              <p>
                <button
                  className="secondary"
                  onClick={() => launch("mistakes", [q])}
                >
                  重练这题
                </button>
              </p>
            </article>
          ))}
        {!mistakes.length && (
          <p className="empty">提交答案后，需要巩固的题目会出现在这里。</p>
        )}
      </section>
    </>
  );
}
