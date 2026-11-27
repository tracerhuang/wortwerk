import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
if (!existsSync("wortwerk-legacy-bank-p01-p33.json"))
  throw Error(
    "Place the private legacy bank at the ignored workspace root first.",
  );
execFileSync("npx", ["vitest", "run", "tests/private.test.ts"], {
  stdio: "inherit",
});
