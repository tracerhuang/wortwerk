import { exerciseQuestions, type Bank } from "../core/model";
import type { Launch } from "./types";

export function Exercises({
  banks,
  launch,
  busy,
}: {
  banks: Bank[];
  launch: Launch;
  busy: boolean;
}) {
  const books = banks.filter((bank) => bank.exerciseSets?.length);
  return (
    <>
      <h1>章末练习</h1>
      {!books.length && (
        <section className="card empty">
          导入含章末练习的本地题库后，即可在这里答题。
        </section>
      )}
      {books.map((bank) => (
        <section className="card" key={bank.book.bookId}>
          <h2>{bank.book.title}</h2>
          {bank.chapters.map((chapter) => {
            const sets =
              bank.exerciseSets?.filter(
                (set) => set.chapterId === chapter.chapterId,
              ) ?? [];
            if (!sets.length) return null;
            return (
              <div key={chapter.chapterId}>
                <h3>{chapter.title}</h3>
                <div className="task-grid">
                  {sets.map((set) => (
                    <button
                      className="task secondary"
                      key={set.setId}
                      disabled={busy}
                      onClick={() =>
                        launch(
                          "chapter-exercise",
                          exerciseQuestions(bank, set),
                          `${chapter.title} · ${set.title}`,
                        )
                      }
                    >
                      <b>{set.title}</b>
                      <span>{set.items.length} 题 →</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
