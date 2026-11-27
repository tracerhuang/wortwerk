# Wortwerk

A private, local-first learning platform for multiple books. React + TypeScript + Vite, Zod schemas, IndexedDB, and a framework-independent learning engine. The default interface is Chinese; language metadata belongs to each book. The public app includes only five original demo entries across two books. No commercial textbook, personal study record, API key, remote AI service, or analytics is included.

## Run locally

Requires Node.js 22.12+ (or a current supported Node release).

```sh
npm ci
npm run dev
```

Open the local URL shown by Vite. For a production build, run `npm run build` and `npx vite preview`. Do not open `dist/index.html` directly with `file://`; use a static web server. The site uses hash navigation and relative build assets so both a GitHub Pages project path and a custom domain work.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npm run check:public
```

Unit tests cover calendar arithmetic/DST, endpoint check-ins, independent books, fixed review tasks, deduplicated heatmap counts, scoring, acceptance events, migration, idempotence, backup round trips, and concurrent IndexedDB saves. Playwright covers the production build at a project subpath, desktop/mobile learning, persistence, restore, notebook correction, and untrusted-content paths. The private verification test skips in a clean public checkout. When the original ignored files are available, `npm run verify:private` verifies their digest, 205 entries / 261 examples, IDs, source pages, exact answers and embedded HTML bank. It never copies that content into public fixtures or build assets.

## Import your private library

1. Open Learning materials / 学习资料 or Settings / 设置与数据 and choose a JSON file.
2. Preview book versions, additions, changes and removals; confirm to save locally.
3. Select a book and choose Learn new words or start a practice session. The first valid answer for an entry records it as learned and schedules review.
4. General practice uses groups of up to 10 questions from your original selection. In the library, each entry and its examples form a group, and the next group follows the book order. At the end of a group, continue when another group is available, repeat the group, or end today's session and return home.
5. Submit before seeing reference answers. Viewing or skipping is not a review submission. Ctrl/Cmd+Enter submits/advances; umlaut buttons insert at the cursor.

Standard JSON uses schema version 1. Download the original demo template in Settings, or inspect `fixtures/demo.json` and `fixtures/second-book.json`. Required book metadata: `bookId`, title, source/target language, content version. Entries require `entryId`, `orderKey`, expression and gloss. Examples require `exampleId`, prompt and reference answers. Chapter references must exist. IDs are namespaced with `bookId:`. Entry question IDs are `entryId:entry`; sentence question IDs equal example IDs. IDs never depend on mutable text, page number or display order. Entries without examples work as entry questions; the application does not fabricate sentences.

All banks are private browser data. Any coverage flag describes the imported file, not independent verification of a whole book. An imported legacy bank is explicitly marked partial and in need of source checking.

Chapter exercises are available under 章末练习 for a book with optional `exerciseSets`. Each set references a chapter and contains numbered questions and answers, with optional source and answer pages. Choice answers use option keys A–D. Fill-ins accept any listed variant with case and spacing normalized. Each submission is graded in the browser, records an attempt, and can be retried from the mistakes page. Chapter exercise attempts are separate from vocabulary and sentence review counts. Store book-specific exercises and answer keys in your private JSON, never in the application source or public fixtures.

## Migrate the prototype

Keep the original HTML and JSON unchanged as read-only reference inputs. Their root filenames are ignored by Git; `private-data/` is also ignored. Do not force-add these files.

1. In the old HTML's Settings, export the bank and the study backup.
2. Import `wortwerk-legacy-bank-p01-p33.json` into the new app. The adapter maps `e001` to `de-collocations-2017:e001`, `s1` to `de-collocations-2017:s1`, and `ve001` to `de-collocations-2017:e001:entry`. It retains original fields, exact answers and printed pages. It does not invent PDF page offsets.
3. Import the v3 backup. Its extras are validated and included, endpoint ranges become explicit membership, and the active queue, draft, mistakes and daily counters are retained. Historical aggregates remain aggregates; no synthetic attempts are generated. Node completion inferred from old daily summaries is labelled “旧版推导”. The original backup is retained inside the local full backup.
4. Early 102-question records are supported; missing history remains missing and historical mistake lower bounds are marked. Neither batches nor study dates are inferred.

Repeated import of the identical old backup is a no-op (canonical SHA-256 fingerprint). A different legacy snapshot for the same book is rejected to prevent double counting: restore a pre-migration full backup before choosing another snapshot. Migrate old history before starting new practice for that legacy book. Back up first. Old localStorage is never deleted. A new site cannot read the old HTML origin's storage; file export/import is the reliable path. The same-origin check in Settings is only a convenience.

## Back up and restore

Export a full JSON backup in Settings regularly. It includes your private banks, archived questions, task snapshots, attempts, manual decisions, legacy history, settings and current session. Store it privately. Importing a full backup validates it, previews the replacement and requires confirmation. Restore replaces the entire workspace rather than ambiguously combining events. Bank-only import merges by stable book/content IDs and preserves progress.

Removing content from an updated bank archives its questions. Historical tasks retain their original question/answer version, and old mistakes remain accessible. New entries inserted before an existing endpoint remain unlearned until you submit an answer for them. Undoing a batch revokes its learned membership and active review tasks, but retains real attempts and review-day activity. Submitting an answer again after revocation creates a new batch for that entry.

IndexedDB saves are transactional and revision-checked. A stale tab cannot overwrite a newer tab's data; refresh that tab before retrying. Save failures are visible. Browser storage is not a durable substitute for backups. This version has no offline app-shell/service-worker cache: once loaded, learning and persistence need no API or network, but reopening the site initially needs the static assets available from a server/cache.

## Counting and review semantics

- Basic means **yesterday's** new entries; a skipped calendar day yields zero. Advanced means all explicitly learned entries, including today.
- Each new batch creates D+0/1/3/6/14 nodes. Settings can change intervals for future batches. Dates are calendar dates, independent of DST-hour changes.
- A valid submitted sentence, even if wrong, counts toward due-node completion. One actual submission can cover several due/overdue nodes, all linked to the same event and actual date. Future nodes cannot complete early.
- The review heatmap counts unique submitted sentence IDs per actual local date within the learned range. Repeated submissions increment attempts only. Word attempts are separate. Blank text, drafts, skipping, and reveal do not count. Global and book views are available; older periods can be selected by the heatmap end date.
- Manual acceptance is a separate audit event. It leaves the automatic score and attempt intact, removes that attempt's counted error and marks it accepted. Successful correction leaves prior genuine mistakes in history.
- Scores use NFC-normalized, case-sensitive token edit distance, ignoring punctuation/whitespace. Best reference variant wins. Error categories are heuristics, not expert grammar analysis or semantic grading.

## GitHub Pages

The repo starts without a configured remote. No public deployment has been made.

1. Create/connect your own GitHub repository and review `git status --short` before committing. Run `npm run check:public`. Never add ignored textbooks, banks, backups or secrets.
2. Push code to `main`. In repository Settings → Pages, select **GitHub Actions** as source.
3. `.github/workflows/pages.yml` runs lint, typecheck, unit tests, Chromium desktop/mobile E2E, production build, and publication checks. Only `dist/` is uploaded. Pull requests test without deploying.
4. The deploy job uses GitHub's Pages environment and minimal Pages/OIDC permissions; its output provides the live URL.

The publication guard checks tracked private-data paths, obvious secret patterns and legacy bank serialization signatures in the built output. It is a defense alongside code review, not a general copyright/secret classifier. Do not place private materials in `public/`, `src/` or fixtures. There is no reason to configure API keys for Phase 1.

## Architecture and next phase

- `src/core/model.ts`: versioned runtime schemas, stable content/question model.
- `src/core/engine.ts`: pure state transitions/selectors; scheduler, batches, attempts and statistics.
- `src/core/dates.ts`, `scoring.ts`: calendar and transparent grading rules.
- `src/ingestion/`: synchronous JSON adapters and a resumable document adapter contract.
- `src/storage/`: IndexedDB repository, validated full restore and legacy migration.
- `src/app.tsx`: routing, import previews and serialized save coordinator.
- `src/features/`: separate library, practice, review, mistakes and settings components.
- `src/components/`: reusable heatmap and download helpers.
- `fixtures/`: only original synthetic materials.

Phase 2 is planned, not implemented: identify file/hash and text layer → page-scoped text/OCR extraction → deterministic parsing → validated bank draft → flagged-item preview/source checking → versioned merge. `DocumentJob` models page status, warnings and checkpoints; `DocumentAdapter` accepts cancellation and yields resumable progress. Add parsers incrementally (text PDF, CSV/TXT, DOCX, then scanned bilingual OCR), preserve provenance and printed/PDF page distinction, handle cross-page continuations, and report unresolved coverage. Never silently claim completion or generate replacement textbook sentences. Optional remote OCR/AI and cloud sync require separate explicit user choices; static Pages supplies no server runtime.

See `HANDOVER.md` for the implementation status and boundaries.
