import type { ReactNode } from "react";
import type { State } from "../core/model";
import { validateBank } from "../core/model";
import { mergeBank, revokeBatch } from "../core/engine";
import { download } from "../components/download";
import type { Mutate } from "./types";
import demo from "../../fixtures/demo.json";
import second from "../../fixtures/second-book.json";
export function Settings({
  s,
  today,
  scope,
  fileInput,
  mutate,
  importFile,
  setError,
}: {
  s: State;
  today: string;
  scope?: string;
  fileInput: ReactNode;
  mutate: Mutate;
  importFile: (file: File) => Promise<void>;
  setError: (message: string) => void;
}) {
  return (
    <>
      <h1>设置与数据</h1>
      <section className="card">
        <h2>本地数据与备份</h2>
        <p>
          题库和学习记录保存在当前站点的
          IndexedDB。更换浏览器、网址、设备或清理站点数据前，请下载完整备份。应用不会上传你的文档或答案。
        </p>
        <div className="actions">
          <button onClick={() => download(s, `wortwerk-backup-${today}.json`)}>
            导出完整备份
          </button>
          {fileInput}
          <button
            className="secondary"
            onClick={() => download(demo, "wortwerk-template.json")}
          >
            下载原创题库模板
          </button>
          <button
            className="secondary"
            onClick={() =>
              mutate((n) => {
                mergeBank(n, validateBank(demo));
                mergeBank(n, validateBank(second));
              })
            }
          >
            载入两本原创示例
          </button>
        </div>
        <p className="muted">
          恢复完整备份会替换当前数据，并在导入前预览。题库导入则按稳定 ID
          更新；重复导入不重复计数。
        </p>
      </section>
      <section className="card">
        <h2>从旧原型迁移</h2>
        <ol>
          <li>先在旧 HTML 的设置中导出题库与学习备份。</li>
          <li>
            在这里导入 legacy 题库 JSON，再导入旧学习备份（v3 或早期 102
            题格式）。
          </li>
          <li>
            预览后确认。旧版只有聚合统计，没有真实逐次事件的部分会明确保留为历史聚合。
          </li>
        </ol>
        <p>
          新网址无法读取旧 HTML 文件的
          localStorage。原数据保持不变，不会自动删除。
        </p>
        <button
          className="secondary"
          onClick={() => {
            try {
              const raw =
                localStorage.getItem("wortwerk-study-v3") ||
                localStorage.getItem("wortwerk-de-102-v1");
              if (!raw)
                throw Error("当前来源未找到旧记录，请从旧页面导出备份后导入");
              void importFile(
                new File([raw], "legacy-progress.json", {
                  type: "application/json",
                }),
              );
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          检查同一来源的旧记录
        </button>
        {s.archivedQuestions.length > 0 && (
          <p>
            已归档 {s.archivedQuestions.length}{" "}
            道从新版题库移除的题目，历史错题与来源快照仍保留。
          </p>
        )}
        {s.legacy.map((l) => (
          <p key={l.fingerprint}>
            已迁移 v{l.sourceVersion} · {Object.keys(l.records).length}{" "}
            条聚合记录 · 不等同于新答题事件
          </p>
        ))}
      </section>
      <section className="card">
        <h2>日历与固定间隔</h2>
        <label>
          统计时区
          <input
            aria-label="统计时区"
            defaultValue={s.settings.timeZone}
            onBlur={(e) => {
              const v = e.target.value;
              mutate((n) => {
                new Intl.DateTimeFormat("en", { timeZone: v });
                n.settings.timeZone = v;
              });
            }}
          />
        </label>
        <p className="muted">更改只影响未来事件的日期归属，历史日期不重写。</p>
        <label>
          新批次的复习间隔（天）
          <input
            aria-label="复习间隔"
            defaultValue={s.settings.intervals.join(",")}
            onBlur={(e) => {
              const v = e.target.value;
              mutate((n) => {
                const values = v.split(",").map((x) => Number(x.trim()));
                if (
                  values.some(
                    (x) => !Number.isInteger(x) || x < 0 || x > 3650,
                  ) ||
                  !values.length
                )
                  throw Error("请填写 0–3650 的整数，以逗号分隔");
                n.settings.intervals = [...new Set(values)].sort(
                  (a, b) => a - b,
                );
              });
            }}
          />
        </label>
        <p className="muted">默认 0,1,3,6,14；已有节点日期不改变。</p>
      </section>
      <section className="card">
        <h2>修正打卡</h2>
        <p>
          撤销将移除该批次的已背成员和待办任务，保留真实答题、人工认可及复习热图。之后可重新提交该词条的练习。
        </p>
        {s.batches
          .filter((b) => !b.revoked && (!scope || b.bookId === scope))
          .map((b) => (
            <div className="batch-row" key={b.batchId}>
              <span>
                {b.learnedDate} · {b.bookId} · {b.entryIds.length} 个词条
              </span>
              <button
                className="secondary"
                onClick={() => {
                  if (
                    confirm(
                      `撤销 ${b.learnedDate} 的这 ${b.entryIds.length} 个词条打卡？答题事件与复习量会保留。`,
                    )
                  )
                    mutate((n) => revokeBatch(n, b.batchId));
                }}
              >
                撤销此批次
              </button>
            </div>
          ))}
      </section>
      <section className="card">
        <h2>当前实现范围</h2>
        <p>
          Phase 1：多书
          JSON、离线评分、打卡、复习、错题、迁移和本地备份。PDF、扫描
          OCR、Word/Excel 解析、AI 评分和云同步尚未实现。不需要 API key。
        </p>
        <p>
          真实教材是否完整，以导入题库的来源与覆盖信息为准。旧题库仅覆盖原书印刷页
          1–33。
        </p>
      </section>
    </>
  );
}
