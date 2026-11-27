import type { State } from "../core/model";
import { activeNodes, pendingItems } from "../core/engine";
import type { Launch } from "./types";
export function Review({
  s,
  scope,
  today,
  launch,
}: {
  s: State;
  scope?: string;
  today: string;
  launch: Launch;
}) {
  return (
    <>
      <h1>复习计划</h1>
      <p>
        相对初学日 D+0 / 1 / 3 / 6 /
        14。一次有效提交可覆盖多个到期节点，未来节点保持待到期。错误答案也完成本次训练，掌握情况见错题本。
      </p>
      <section className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>初学日期 / List</th>
              <th>节点</th>
              <th>计划日期</th>
              <th>完成</th>
              <th>状态 / 入口</th>
            </tr>
          </thead>
          <tbody>
            {activeNodes(s)
              .filter((n) => !scope || n.bookId === scope)
              .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
              .map((n) => {
                const todo = pendingItems(n),
                  future = n.dueDate > today;
                return (
                  <tr key={n.nodeId}>
                    <td>
                      {
                        s.batches.find((b) => b.batchId === n.batchId)
                          ?.learnedDate
                      }
                      <small>
                        {
                          s.banks.find((b) => b.book.bookId === n.bookId)?.book
                            .title
                        }
                      </small>
                    </td>
                    <td>D+{n.offsetDays}</td>
                    <td>{n.dueDate}</td>
                    <td>
                      {n.completions.length} / {n.items.length}
                      <small>
                        {n.completions.length > 0 &&
                          [
                            ...new Set(
                              n.completions.map(
                                (c) =>
                                  c.actualDate +
                                  (c.legacy ? "（旧版推导）" : ""),
                              ),
                            ),
                          ].join("、")}
                      </small>
                    </td>
                    <td>
                      {!todo.length ? (
                        "已完成"
                      ) : future ? (
                        "待到期"
                      ) : (
                        <button
                          className="secondary"
                          onClick={() => launch("due", todo)}
                        >
                          {n.completions.length ? "部分完成 · " : ""}
                          {n.dueDate < today ? "逾期" : "待复习"} →
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        {!s.batches.length && (
          <p className="empty">提交第一道新词练习后，复习计划会出现在这里。</p>
        )}
      </section>
    </>
  );
}
