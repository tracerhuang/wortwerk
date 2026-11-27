import { openDB } from "idb";
import { emptyState, stateSchema, type State } from "../core/model";
export type Snapshot = { revision: number; state: State };
export class Repository {
  private db = openDB("wortwerk-platform", 1, {
    upgrade(db) {
      db.createObjectStore("workspace");
    },
  });
  async load(): Promise<Snapshot> {
    const snapshot = (await (await this.db).get("workspace", "current")) as
      Snapshot | undefined;
    return snapshot
      ? {
          revision: snapshot.revision,
          state: stateSchema.parse(snapshot.state),
        }
      : { revision: 0, state: emptyState() };
  }
  async save(state: State, revision: number): Promise<number> {
    const db = await this.db,
      tx = db.transaction("workspace", "readwrite");
    const current: Snapshot | undefined = await tx.store.get("current");
    if ((current?.revision || 0) !== revision) {
      tx.abort();
      await tx.done.catch(() => {});
      throw Error("另一个标签页已更新数据。请刷新后重试，避免覆盖记录。");
    }
    await tx.store.put({ state, revision: revision + 1 }, "current");
    await tx.done;
    return revision + 1;
  }
  async close() {
    (await this.db).close();
  }
}
