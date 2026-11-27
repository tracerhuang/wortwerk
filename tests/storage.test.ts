import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { Repository } from "../src/storage/repository";
import { emptyState } from "../src/core/model";
it("persists IndexedDB snapshots and rejects concurrent stale writes", async () => {
  const a = new Repository(),
    b = new Repository(),
    initial = await a.load();
  expect(initial.state.banks).toEqual([]);
  const s = emptyState();
  s.settings.timeZone = "Europe/Berlin";
  const revision = await a.save(s, initial.revision);
  expect((await b.load()).state).toEqual(s);
  await expect(b.save(s, initial.revision)).rejects.toThrow("标签页");
  expect((await a.load()).revision).toBe(revision);
  await a.close();
  await b.close();
});
