import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const forbidden =
  /(?:^private-data\/|\.env(?:\.|$)|\.(?:pdf|xlsx)$|^Wortwerk_.*\.html$|^wortwerk-(?:legacy-|full-book-).*\.json$|backup.*\.json$|^Wortwerk_Project_Handover\.md$)/i;
const invalid = tracked.filter(
  (p) => forbidden.test(p) && p !== ".env.example",
);
if (invalid.length)
  throw Error(
    "Private data is tracked; remove it from the Git index before publishing.",
  );
function files(dir) {
  return existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
        f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)],
      )
    : [];
}
const secret =
  /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-(?:proj-)?[A-Za-z0-9_-]{30,}|\bAIza[A-Za-z0-9_-]{30,})/;
for (const file of [
  ...files("dist"),
  ...tracked.filter((p) => !p.endsWith("package-lock.json") && existsSync(p)),
]) {
  const content = readFileSync(file, "utf8");
  if (secret.test(content))
    throw Error("Possible secret detected. Review publishing inputs.");
  if (
    file.startsWith("dist/") &&
    (/(?:\bid|legacyEntryId)["']?\s*:\s*["']e(?:001|205)["']/.test(content) ||
      /wortwerk-legacy-bank-p01-p33|book-ocr-2-exercises|de-collocations-2017:exercise-/.test(
        content,
      ))
  )
    throw Error("Private legacy bank content found in build.");
}
if (existsSync("dist")) {
  const unexpected = files("dist").filter(
    (f) => !/\.(?:html|js|css|svg|png|ico|webmanifest|woff2)$/.test(f),
  );
  if (unexpected.length)
    throw Error("Unexpected build asset type; inspect before publishing.");
}
console.log("Public inputs and build passed private-data / secret checks.");
