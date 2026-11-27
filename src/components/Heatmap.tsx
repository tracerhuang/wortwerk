import type { State } from "../core/model";
import { addDays } from "../core/dates";
import { dayStats } from "../core/engine";
export function Heatmap({
  s,
  scope,
  today,
  heatEnd,
  onSelect,
  review = false,
}: {
  s: State;
  scope?: string;
  today: string;
  heatEnd: string;
  onSelect: (date: string) => void;
  review?: boolean;
}) {
  const end = heatEnd || today;
  const weekDay = (new Date(end + "T12:00:00Z").getUTCDay() + 6) % 7;
  const first = addDays(end, -weekDay - 17 * 7);
  const dates = Array.from({ length: 126 }, (_, i) => addDays(first, i));
  return (
    <section className="card heatcard">
      <div className="spread">
        <h2>{review ? "复习热图" : "新增记忆热图"}</h2>
        <span className="muted">18 个自然周 · 周一开始</span>
      </div>
      <div
        className="heat"
        role="group"
        aria-label={review ? "复习热图" : "新增记忆热图"}
      >
        {dates.map((d) => {
          const count = review
            ? dayStats(s, d, scope).review
            : dayStats(s, d, scope).newEntries;
          return (
            <button
              key={d}
              aria-label={`${d} ${count} ${review ? "例句" : "词条"}`}
              title={`${d} · ${count}`}
              disabled={d > today}
              onClick={() => onSelect(d)}
              className={`cell ${review ? "blue" : ""} level${count === 0 ? 0 : count < 3 ? 1 : count < 10 ? 2 : count < 25 ? 3 : 4}`}
            />
          );
        })}
      </div>
      <p className="muted">
        {review
          ? "按实际提交日去重计例句；错误提交也计入。"
          : "按实际打卡日统计词条；没有记录的日期保持空白。"}
      </p>
    </section>
  );
}
