import type { State, Question } from "../core/model";
export type Mutate = (fn: (next: State) => void, after?: () => void) => void;
export type Launch = (mode: string, qs?: Question[], name?: string) => void;
