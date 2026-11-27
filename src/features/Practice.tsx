import { useState } from "react";
import { answerDisplay, type Bank, type State } from "../core/model";
import {
  acceptAttempt,
  entriesOn,
  selectQuestions,
  startSession,
  submitPractice,
  continuePractice,
  nextGroupQuestions,
} from "../core/engine";
import { grade, shuffle } from "../core/scoring";
import type { Launch, Mutate } from "./types";
type QuestionType = "sentence" | "entry" | "mixed";
export function Practice({
  s,
  bank,
  scope,
  today,
  type,
  setType,
  random,
  setRandom,
  mutate,
  launch,
  busy,
  setError,
  goHome,
}: {
  s: State;
  bank?: Bank;
  scope?: string;
  today: string;
  type: QuestionType;
  setType: (value: QuestionType) => void;
  random: boolean;
  setRandom: (value: boolean) => void;
  mutate: Mutate;
  launch: Launch;
  busy: boolean;
  setError: (message: string) => void;
  goHome: () => void;
}) {
  const questionKey = `${s.session?.sessionId}:${s.session?.index}`;
  const [previousQuestion, setPreviousQuestion] = useState(questionKey);
  const [draft, setDraft] = useState(s.session?.draft || "");
  const [chapter, setChapter] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [dateFilter, setDateFilter] = useState("");
  if (previousQuestion !== questionKey) {
    setPreviousQuestion(questionKey);
    setDraft(s.session?.draft || "");
  }
  const rangeQuestions = () => {
    let result = selectQuestions(s, "free", scope, type);
    if (bank) {
      const order = new Map(bank.entries.map((e, i) => [e.entryId, i]));
      const start = from ? (order.get(from) ?? 0) : 0,
        end = to ? (order.get(to) ?? Infinity) : Infinity;
      if (start > end) throw Error("开始词条必须位于结束词条之前");
      result = result.filter(
        (q) =>
          (order.get(q.entryId) ?? -1) >= start &&
          (order.get(q.entryId) ?? -1) <= end,
      );
      if (chapter)
        result = result.filter(
          (q) =>
            bank.entries.find((e) => e.entryId === q.entryId)?.chapterId ===
            chapter,
        );
    }
    if (dateFilter) {
      const ids = entriesOn(s, dateFilter, scope);
      result = result.filter((q) => ids.has(q.entryId));
    }
    return result;
  };
  return (
    <>
      <div className="title-row">
        <div>
          <p className="eyebrow">先回忆，再看答案</p>
          <h1>默写练习</h1>
        </div>
      </div>
      <section className="card">
        <details open={!s.session}>
          <summary>自由练习范围</summary>
          <div className="filters">
            <label>
              题型
              <select
                aria-label="练习题型"
                value={type}
                onChange={(e) => setType(e.target.value as typeof type)}
              >
                <option value="sentence">完整例句</option>
                <option value="entry">词条 / 搭配</option>
                <option value="mixed">词条 + 例句</option>
              </select>
            </label>
            <label>
              顺序
              <select
                aria-label="练习顺序"
                value={String(random)}
                onChange={(e) => setRandom(e.target.value === "true")}
              >
                <option value="true">随机顺序</option>
                <option value="false">原书顺序</option>
              </select>
            </label>
            {bank && (
              <>
                <label>
                  章节
                  <select
                    value={chapter}
                    onChange={(e) => setChapter(e.target.value)}
                  >
                    <option value="">全部章节</option>
                    {bank.chapters.map((c) => (
                      <option key={c.chapterId} value={c.chapterId}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                {[
                  ["从", from, setFrom],
                  ["至", to, setTo],
                ].map(([label, value, set]) => (
                  <label key={label as string}>
                    {label as string}
                    <select
                      value={value as string}
                      onChange={(e) =>
                        (set as (v: string) => void)(e.target.value)
                      }
                    >
                      <option value="">不限</option>
                      {bank.entries.map((e) => (
                        <option key={e.entryId} value={e.entryId}>
                          {e.expression} · {e.gloss}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </>
            )}
            <label>
              新增日期
              <input
                type="date"
                max={today}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
            </label>
          </div>
          <button
            disabled={busy}
            onClick={() => {
              try {
                launch("free", rangeQuestions());
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            开始自由练习
          </button>
        </details>
      </section>
      {s.session ? (
        (() => {
          const a = s.session,
            q = a.questions[a.index],
            result = a.results[q.questionId],
            attempt = s.attempts.find((x) => x.attemptId === result?.attemptId),
            legacy = result?.legacy as any,
            feedback =
              attempt ||
              (legacy && {
                score: legacy.score,
                reference: legacy.reference || q.answers[0],
                autoPassed: legacy.passed,
                diff: grade(q, result.answer).diff,
                errorTypes: legacy.types || [],
              });
          const accepted =
            attempt &&
            s.decisions.some((d) => d.attemptId === attempt.attemptId);
          const move = (n: number) =>
            mutate((s) => {
              const x = s.session!;
              x.index = Math.max(0, Math.min(x.index + n, x.ids.length - 1));
              x.draft = "";
            });
          const updateAnswer = (value: string) => {
            setDraft(value);
            mutate((n) => {
              if (
                n.session?.sessionId === a.sessionId &&
                n.session.index === a.index
              ) {
                n.session.draft = value;
              }
            });
          };
          const choice = q.exercise?.kind === "choice";
          const submitted = a.finished
            ? Object.values(a.results).flatMap((result) => {
                const savedAttempt = s.attempts.find(
                  (item) => item.attemptId === result.attemptId,
                );
                return savedAttempt ? [savedAttempt] : [];
              })
            : [];
          return (
            <section className="card quiz">
              <div className="spread">
                <span className="pill">{a.name}</span>
                <span>
                  {a.index + 1} / {a.ids.length}
                </span>
              </div>
              <progress
                value={a.finished ? a.ids.length : a.index}
                max={a.ids.length}
              />
              {a.finished ? (
                <>
                  <h2>本轮练习完成。</h2>
                  <p>
                    {Object.keys(a.results).length} 道已提交或查看 ·
                    跳题未计入复习量。
                  </p>
                  {q.type === "exercise" && (
                    <p>
                      已提交 {submitted.length} / {a.ids.length} 题 · 答对{" "}
                      {submitted.filter((item) => item.autoPassed).length} 题
                    </p>
                  )}
                  <div className="actions">
                    {nextGroupQuestions(s).length > 0 && (
                      <button
                        disabled={busy}
                        onClick={() => mutate(continuePractice)}
                      >
                        继续下一组
                      </button>
                    )}
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        mutate((n) => {
                          n.session = null;
                        }, goHome)
                      }
                    >
                      结束今天的学习
                    </button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        mutate((n) => {
                          const session = n.session!;
                          const remaining = session.remaining;
                          startSession(
                            n,
                            session.questions,
                            session.name,
                            session.mode,
                            session.random,
                          );
                          n.session!.remaining = remaining;
                        })
                      }
                    >
                      重练本组
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">
                    {s.banks.find((b) => b.book.bookId === q.bookId)?.book
                      .title || q.bookId}{" "}
                    ·{" "}
                    {q.type === "exercise"
                      ? choice
                        ? "选择题"
                        : "填空题"
                      : q.type === "sentence"
                        ? "整句默写"
                        : "词条默写"}{" "}
                    · p.
                    {String(q.sourceRef?.printedPage || "—")} ·{" "}
                    {q.exercise
                      ? `第 ${q.exercise.number} 题`
                      : q.questionId.split(":").at(-1)}
                  </p>
                  <h2 className="prompt">{q.prompt}</h2>
                  {q.exercise?.scanned && (
                    <small>扫描识别 · 遇到错字可按页码核对原书</small>
                  )}
                  {choice ? (
                    <fieldset className="exercise-options" disabled={!!result}>
                      <legend>选择一个答案</legend>
                      {Object.entries(q.exercise?.options ?? {}).map(
                        ([key, label]) => (
                          <label key={key}>
                            <input
                              type="radio"
                              name={q.questionId}
                              value={key}
                              checked={(result?.answer ?? draft) === key}
                              onChange={() => updateAnswer(key)}
                            />
                            <span>
                              {key}. {label}
                            </span>
                          </label>
                        ),
                      )}
                    </fieldset>
                  ) : (
                    <>
                      <label className="answer-label" htmlFor="answer">
                        你的答案
                      </label>
                      <textarea
                        id="answer"
                        maxLength={20000}
                        placeholder={
                          q.type === "exercise"
                            ? "输入空格处的答案…"
                            : "先回忆，写下完整答案…"
                        }
                        value={result ? result.answer : draft}
                        readOnly={!!result}
                        onChange={(e) => updateAnswer(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            if (busy) return;
                            if (result) {
                              if (a.index === a.ids.length - 1)
                                mutate((n) => {
                                  n.session!.finished = true;
                                });
                              else move(1);
                            } else
                              mutate((n) => {
                                submitPractice(n, q, draft);
                              });
                          }
                        }}
                      />
                      <div className="keys">
                        {["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"].map((ch) => (
                          <button
                            className="secondary"
                            disabled={!!result}
                            key={ch}
                            onClick={() => {
                              const el = document.getElementById(
                                "answer",
                              ) as HTMLTextAreaElement;
                              const start = el.selectionStart,
                                end = el.selectionEnd,
                                v =
                                  draft.slice(0, start) + ch + draft.slice(end);
                              setDraft(v);
                              mutate((n) => {
                                n.session!.draft = v;
                              });
                              requestAnimationFrame(() => {
                                el.focus();
                                el.setSelectionRange(start + 1, start + 1);
                              });
                            }}
                          >
                            {ch}
                          </button>
                        ))}
                        <small>Ctrl / ⌘ + Enter 提交或下一题</small>
                      </div>
                    </>
                  )}
                  {!result ? (
                    <div className="actions">
                      <button
                        disabled={busy || (choice && !draft)}
                        onClick={() =>
                          mutate((n) => {
                            submitPractice(n, q, draft);
                          })
                        }
                      >
                        提交答案
                      </button>
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          mutate((n) => {
                            n.session!.results[q.questionId] = {
                              answer: draft,
                              revealed: true,
                            };
                            n.session!.draft = "";
                          })
                        }
                      >
                        查看答案（不计量）
                      </button>
                      <button
                        className="ghost"
                        disabled={busy}
                        onClick={() => {
                          if (a.index === a.ids.length - 1)
                            mutate((n) => {
                              n.session!.finished = true;
                            });
                          else move(1);
                        }}
                      >
                        跳题
                      </button>
                    </div>
                  ) : (
                    <div className="feedback">
                      <div className="spread">
                        <h3>
                          {result.revealed
                            ? "已查看答案 · 不计复习"
                            : accepted
                              ? "已自评通过"
                              : feedback?.autoPassed
                                ? "完全正确！"
                                : q.type === "exercise"
                                  ? "和参考答案不一致"
                                  : "再检查一下搭配与词形"}
                        </h3>
                        {!result.revealed && (
                          <strong className="score">
                            {feedback?.score} / 100
                          </strong>
                        )}
                      </div>
                      <p className="reference">
                        {answerDisplay(q, feedback?.reference || q.answers[0])}
                      </p>
                      {q.answers.length > 1 && (
                        <p>
                          接受答案：
                          {q.answers
                            .map((answer) => answerDisplay(q, answer))
                            .join(" / ")}
                        </p>
                      )}
                      {q.exercise?.answerRef?.printedPage && (
                        <small>
                          原书答案 · p.{q.exercise.answerRef.printedPage}
                        </small>
                      )}
                      {!result.revealed &&
                        feedback &&
                        q.type !== "exercise" && (
                          <>
                            <div className="diff" aria-label="逐词差异">
                              {feedback.diff.map((x: any, i: number) => (
                                <span key={i}>
                                  {x.kind === "same" ? (
                                    x.actual
                                  ) : (
                                    <>
                                      <del>{x.actual}</del>{" "}
                                      <ins>{x.expected}</ins>
                                    </>
                                  )}{" "}
                                </span>
                              ))}
                            </div>
                            <p>{feedback.errorTypes.join(" · ")}</p>
                            <small>
                              离线词级评分；错误分类为规则推测。其他合理表达可自行认可。
                              {legacy && " 旧版结果；原始记录保留为聚合。"}
                            </small>
                          </>
                        )}
                      <div className="actions">
                        {attempt && !attempt.autoPassed && !accepted && (
                          <button
                            className="secondary"
                            onClick={() =>
                              mutate((n) => acceptAttempt(n, attempt.attemptId))
                            }
                          >
                            自评通过
                          </button>
                        )}
                        <button
                          className="secondary"
                          onClick={() =>
                            mutate(
                              (n) => {
                                delete n.session!.results[q.questionId];
                                n.session!.draft = "";
                              },
                              () => setDraft(""),
                            )
                          }
                        >
                          重写此题
                        </button>
                        <button
                          onClick={() => {
                            if (a.index === a.ids.length - 1)
                              mutate((n) => {
                                n.session!.finished = true;
                              });
                            else move(1);
                          }}
                        >
                          {a.index === a.ids.length - 1
                            ? "完成本轮"
                            : "下一题 →"}
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="quiz-nav">
                    <button
                      className="secondary"
                      disabled={a.index === 0}
                      onClick={() => move(-1)}
                    >
                      ← 上一题
                    </button>
                    <label>
                      跳至题号
                      <input
                        type="number"
                        min="1"
                        max={a.ids.length}
                        value={a.index + 1}
                        onChange={(e) => {
                          const value = Number(e.target.value) - 1;
                          if (
                            Number.isInteger(value) &&
                            value >= 0 &&
                            value < a.ids.length
                          )
                            mutate((n) => {
                              n.session!.index = value;
                              n.session!.draft = "";
                            });
                        }}
                      />
                    </label>
                    <button
                      className="secondary"
                      onClick={() =>
                        mutate((n) => {
                          const a = n.session!;
                          a.questions = shuffle(a.questions);
                          a.ids = a.questions.map((q) => q.questionId);
                          a.index = 0;
                          a.draft = "";
                        })
                      }
                    >
                      重新打乱
                    </button>
                  </div>
                </>
              )}
            </section>
          );
        })()
      ) : (
        <section className="card empty">
          <h2>准备好开始了吗？</h2>
          <p>选择练习范围，或在今日学习中开始一个专题。</p>
        </section>
      )}
    </>
  );
}
