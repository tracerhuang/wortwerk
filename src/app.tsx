import { Exercises } from "./features/Exercises";
import { Library } from "./features/Library";
import { Practice } from "./features/Practice";
import { Review } from "./features/Review";
import { Mistakes } from "./features/Mistakes";
import { Settings } from "./features/Settings";
import { Heatmap } from "./components/Heatmap";
import { useEffect, useRef, useState } from "react";
import {
  type State,
  type Question,
  emptyState,
  validateBank,
  allQuestions,
} from "./core/model";
import {
  bankDiff,
  dayStats,
  learned,
  mergeBank,
  recordFor,
  selectQuestions,
  startSession,
  PRACTICE_GROUP_SIZE,
  streak,
  todayFor,
} from "./core/engine";
import { ingest } from "./ingestion";
import {
  migrateProgress,
  migrationSummary,
  restoreBackup,
} from "./storage/migration";
import { Repository } from "./storage/repository";
import demo from "../fixtures/demo.json";
import second from "../fixtures/second-book.json";
const pages = [
  ["home", "今日学习"],
  ["library", "学习资料"],
  ["practice", "默写练习"],
  ["exercises", "章末练习"],
  ["review", "复习计划"],
  ["mistakes", "错题本"],
  ["settings", "设置与数据"],
];
const modeNames: Record<string, string> = {
  new: "学习新词",
  today: "复习今日新增",
  basic: "一般难度 · 仅昨天新增",
  advanced: "高级难度 · 累计已背",
  due: "记忆曲线复习",
  mistakes: "错题巩固",
  free: "自由练习",
  "entry-group": "词条练习",
};

export function App() {
  const [s, setS] = useState<State>(emptyState),
    [loaded, setLoaded] = useState(false),
    [page, setPage] = useState(location.hash.slice(1) || "home"),
    [bookId, setBookId] = useState(""),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("正在打开本地书库…"),
    [busy, setBusy] = useState(false);
  const [type, setType] = useState<"sentence" | "entry" | "mixed">("sentence"),
    [random, setRandom] = useState(true),
    [heatDate, setHeatDate] = useState(""),
    [heatEnd, setHeatEnd] = useState("");
  const [pending, setPending] = useState<{
    state: State;
    message: string;
    revision: number;
  } | null>(null);
  const repo = useRef<Repository | null>(null),
    current = useRef(s),
    revision = useRef(0),
    queue = useRef(Promise.resolve());
  useEffect(() => {
    const r = new Repository();
    repo.current = r;
    let live = true;
    r.load()
      .then((x) => {
        if (live) {
          current.current = x.state;
          revision.current = x.revision;
          setS(x.state);
          setLoaded(true);
          setSaved("已保存到此浏览器 · IndexedDB");
        }
      })
      .catch((e) => setError("无法打开本地存储：" + e.message));
    return () => {
      live = false;
      void r.close();
    };
  }, []);
  useEffect(() => {
    const f = () => setPage(location.hash.slice(1) || "home");
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  // Refresh date-dependent views at midnight (including DST), without generating study events.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const today = todayFor(s),
    bank = s.banks.find((b) => b.book.bookId === bookId),
    scope = bank?.book.bookId;
  const go = (p: string) => {
    location.hash = p;
    setPage(p);
  };
  function mutate(fn: (next: State) => void, after?: () => void) {
    setBusy(true);
    setError("");
    queue.current = queue.current
      .then(async () => {
        const next = structuredClone(current.current);
        fn(next);
        revision.current = await repo.current!.save(next, revision.current);
        current.current = next;
        setS(next);
        setSaved("已保存到此浏览器 · IndexedDB");
        after?.();
      })
      .catch((e) => {
        setError(e.message);
        setSaved("操作未保存，请重试或导出备份");
      })
      .finally(() => setBusy(false));
  }
  function launch(mode: string, qs?: Question[], name?: string) {
    mutate(
      (n) =>
        startSession(
          n,
          qs || selectQuestions(n, mode, scope, type),
          name ?? (modeNames[mode] || mode),
          mode,
          mode !== "chapter-exercise" && random,
          mode === "entry-group" ? Infinity : PRACTICE_GROUP_SIZE,
        ),
      () => go("practice"),
    );
  }
  async function importFile(file: File) {
    try {
      if (file.size > 30 * 1024 * 1024)
        throw Error("文件超过 30 MB；请拆分题库或使用较小的备份");
      await queue.current;
      const raw = JSON.parse(await file.text());
      const previewRevision = revision.current;
      let next = structuredClone(current.current),
        message = "";
      if (raw.schemaVersion === 1 && Array.isArray(raw.banks)) {
        next = restoreBackup(raw, today);
        message = "完整恢复：将替换当前书库与学习数据。建议先导出当前备份。";
      } else if (raw.records) {
        next = await migrateProgress(next, raw, today);
        message =
          "迁移旧学习记录：保留原始聚合，不虚构答题事件。重复的同一备份不会增加记录。";
      } else {
        const incoming = ingest(raw),
          old = next.banks.find((b) => b.book.bookId === incoming.book.bookId),
          diff = bankDiff(old, incoming);
        mergeBank(next, incoming);
        message = `${incoming.book.title}：新增 ${diff.added}，修订 ${diff.changed}，移除 ${diff.removed} 个词条。${incoming.exerciseSets?.length ? `章末练习 ${incoming.exerciseSets.reduce((total, set) => total + set.items.length, 0)} 题。` : ""}历史批次、任务快照、答题事件保留；新词条首次提交后计入学习记录。版本 ${old?.book.contentVersion || "无"} → ${incoming.book.contentVersion}`;
      }
      setPending({ state: next, message, revision: previewRevision });
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法读取文件");
    }
  }
  const fileInput = (
    <label className="button">
      导入 JSON / 旧备份
      <input
        aria-label="导入 JSON / 旧备份"
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importFile(f);
          e.target.value = "";
        }}
        hidden
      />
    </label>
  );
  const stats = dayStats(s, today, scope),
    known = learned(s, scope),
    scoped = s.banks.filter((b) => !scope || b.book.bookId === scope),
    qs = allQuestions(s).filter((q) => !scope || q.bookId === scope);
  const mistakes = qs
      .map((q) => ({ q, r: recordFor(s, q.questionId) }))
      .filter((x) => x.r.wrong > 0),
    pendingMistakes = mistakes.filter((x) => !x.r.passed);

  if (!loaded)
    return (
      <main className="loading">
        <h1>
          Wortwerk<span>每日积累</span>
        </h1>
        <p role="status">{error || saved}</p>
      </main>
    );
  return (
    <>
      <header>
        <a href="#home" className="brand">
          Wortwerk<span>把每一次回忆，变成积累。</span>
        </a>
        <div className="header-side">
          <span className="local">● 仅存于此浏览器</span>
          <select
            aria-label="选择书籍"
            value={bookId}
            onChange={(e) => {
              setBookId(e.target.value);
            }}
          >
            <option value="">全部书籍</option>
            {s.banks.map((b) => (
              <option value={b.book.bookId} key={b.book.bookId}>
                {b.book.title}
              </option>
            ))}
          </select>
        </div>
      </header>
      <nav aria-label="主导航">
        {pages.map(([id, label]) => (
          <a
            href={"#" + id}
            key={id}
            aria-current={page === id ? "page" : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      <main>
        <div className="status">
          <span>
            {today} · {s.settings.timeZone}
          </span>
          <span role="status">{busy ? "正在保存…" : saved}</span>
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
            <button onClick={() => setError("")} aria-label="关闭错误">
              ×
            </button>
          </div>
        )}
        {pending && (
          <section
            className="card import-preview"
            role="dialog"
            aria-label="导入预览"
          >
            <h2>导入预览</h2>
            <p>{pending.message}</p>
            <p>
              {Object.entries(migrationSummary(pending.state))
                .map(
                  ([k, v]) =>
                    `${({ books: "书籍", entries: "词条", questions: "题目", batches: "学习批次", attempts: "真实答题事件", legacyAttempts: "旧版累计尝试", mistakes: "历史错题", reviewDays: "复习日期", legacyDays: "旧版日期" } as Record<string, string>)[k]}：${v}`,
                )
                .join(" · ")}
            </p>
            <p className="muted">
              导入仅保存于浏览器，不上传文件。替换题库后，已移除题目的历史任务仍使用原快照。
            </p>
            <button
              disabled={busy}
              onClick={() => {
                const p = pending;
                mutate(
                  (n) => {
                    if (p.revision !== revision.current)
                      throw Error("预览后数据已变化，请重新选择文件");
                    Object.assign(n, p.state);
                  },
                  () => {
                    setPending(null);
                  },
                );
              }}
            >
              确认导入
            </button>{" "}
            <button className="secondary" onClick={() => setPending(null)}>
              取消
            </button>
          </section>
        )}
        {page === "home" && (
          <>
            <div className="title-row">
              <div>
                <p className="eyebrow">每天一点，记得更久</p>
                <h1>今天，继续积累。</h1>
                <p>
                  {bank?.book.title || "你的私人学习空间"} · 连续学习{" "}
                  {streak(s, scope)} 天
                </p>
              </div>
              <span className="date-badge">
                {today.slice(5).replace("-", " / ")}
              </span>
            </div>
            <div className="stats">
              {[
                [
                  "累计已背",
                  known.size,
                  `共 ${scoped.reduce((n, b) => n + b.entries.length, 0)} 个已收录词条`,
                ],
                ["今日新增", stats.newEntries, "首次提交有效答案的词条"],
                [
                  "今日复习",
                  stats.review,
                  `${stats.attempts} 次整句 · ${stats.wordAttempts} 次词条 · ${stats.exerciseAttempts} 次章末题 · ${s.attempts.filter((a) => a.localDate === today && (!scope || a.bookId === scope)).length ? Math.round((100 * stats.passed) / s.attempts.filter((a) => a.localDate === today && (!scope || a.bookId === scope)).length) : 0}% 通过`,
                ],
                ["待订正", pendingMistakes.length, "保留历史错误统计"],
              ].map(([label, n, note]) => (
                <section className="card stat" key={label}>
                  <span>{label}</span>
                  <strong>{n}</strong>
                  <small>{note}</small>
                </section>
              ))}
            </div>
            {!s.banks.length ? (
              <section className="card welcome">
                <h2>从你的一本书开始。</h2>
                <p>
                  导入本地 JSON
                  题库，或先用原创示例体验完整学习流程。书籍、答案和学习记录只保存在此浏览器。
                </p>
                {fileInput}{" "}
                <button
                  className="secondary"
                  onClick={() =>
                    mutate(
                      (n) => {
                        mergeBank(n, validateBank(demo));
                        mergeBank(n, validateBank(second));
                      },
                      () => setBookId("demo-everyday"),
                    )
                  }
                >
                  载入原创示例
                </button>
              </section>
            ) : null}
            <section className="card">
              <h2>选择今天的练习</h2>
              <div className="task-grid">
                {Object.entries(modeNames)
                  .filter(([k]) => k !== "entry-group")
                  .map(([k, v]) => (
                    <button
                      className="task secondary"
                      key={k}
                      onClick={() =>
                        k === "free" ? go("practice") : launch(k)
                      }
                      disabled={
                        busy ||
                        (k !== "free" &&
                          !selectQuestions(s, k, scope, type).length)
                      }
                    >
                      <b>{v}</b>
                      <span>
                        {k === "free"
                          ? "选择练习范围 →"
                          : `${selectQuestions(s, k, scope, type).length} 道题 →`}
                      </span>
                    </button>
                  ))}
              </div>
              {s.session && (
                <button className="secondary" onClick={() => go("practice")}>
                  继续练习 · {s.session.name}（{s.session.index + 1}/
                  {s.session.ids.length}）
                </button>
              )}
            </section>
            <label className="history-picker">
              热图截至日期
              <input
                aria-label="热图截至日期"
                type="date"
                max={today}
                value={heatEnd || today}
                onChange={(e) => setHeatEnd(e.target.value)}
              />
            </label>
            <div className="heatmaps">
              <Heatmap
                {...{ s, scope, today, heatEnd }}
                onSelect={setHeatDate}
              />
              <Heatmap
                {...{ s, scope, today, heatEnd }}
                onSelect={setHeatDate}
                review
              />
            </div>
            {heatDate && (
              <section className="card">
                <h3>{heatDate} 的学习</h3>
                <p>
                  {dayStats(s, heatDate, scope).newEntries} 个词条 ·{" "}
                  {dayStats(s, heatDate, scope).review} 个不同例句 ·{" "}
                  {dayStats(s, heatDate, scope).attempts} 次整句提交
                </p>
                {s.batches
                  .filter(
                    (b) =>
                      !b.revoked &&
                      b.learnedDate === heatDate &&
                      (!scope || b.bookId === scope),
                  )
                  .map((b) => (
                    <p key={b.batchId}>
                      {b.entryIds.length} 个词条：
                      {b.entryIds
                        .map(
                          (id) =>
                            s.banks
                              .flatMap((b) => b.entries)
                              .find((e) => e.entryId === id)?.expression || id,
                        )
                        .join("、")}
                    </p>
                  ))}
              </section>
            )}
          </>
        )}
        {page === "library" && (
          <Library
            key={bookId}
            {...{ bank, s, scoped, known, fileInput, launch, setBookId }}
          />
        )}
        {page === "practice" && (
          <Practice
            key={bookId}
            {...{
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
              goHome: () => go("home"),
            }}
          />
        )}
        {page === "exercises" && (
          <Exercises banks={scoped} {...{ launch, busy }} />
        )}
        {page === "review" && <Review {...{ s, scope, today, launch }} />}
        {page === "mistakes" && (
          <Mistakes {...{ mistakes, pendingMistakes, launch }} />
        )}
        {page === "settings" && (
          <Settings
            {...{ s, today, scope, fileInput, mutate, importFile, setError }}
          />
        )}
      </main>
      <footer>
        Wortwerk · 本地优先，逐日积累。<span>定期导出备份，让进度跟着你。</span>
      </footer>
    </>
  );
}
