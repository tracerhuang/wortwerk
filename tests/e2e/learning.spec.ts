import { test, expect } from "@playwright/test";
import { exerciseDemo } from "../../fixtures/exercises";
test("local import, check-in, practice, correction, reload, backup and restore", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "载入原创示例", exact: true }).click();
  await expect(page.getByLabel("今天背到的最后词条")).toHaveCount(0);
  await page.getByRole("button", { name: "学习新词", exact: false }).click();
  await expect(page.locator("textarea")).toBeVisible();
  await expect(
    page.getByText("Guten Morgen, Mia!", { exact: true }),
  ).toHaveCount(0);
  await page.locator("textarea").fill("wrong");
  await expect(
    page.getByRole("button", { name: "提交答案", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await expect(page.locator(".score")).toContainText("0 / 100");
  await page.getByRole("button", { name: "自评通过", exact: true }).click();
  await expect(page.getByRole("heading", { name: "已自评通过" })).toBeVisible();
  await page.getByRole("button", { name: "下一题 →", exact: true }).click();
  await page.locator("textarea").fill("unfinished draft");
  await expect(
    page.getByRole("button", { name: "提交答案", exact: true }),
  ).toBeEnabled();
  await page.reload();
  expect(page.url()).toContain("/wortwerk/#practice");
  await expect(page.locator("textarea")).toHaveValue("unfinished draft");
  await page.getByRole("button", { name: "查看答案（不计量）" }).click();
  await expect(
    page.getByRole("heading", { name: "已查看答案 · 不计复习" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "复习计划", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await expect(
    page.locator("tbody tr").getByText("已完成", { exact: true }),
  ).toHaveCount(1);
  await page.getByRole("link", { name: "设置与数据", exact: true }).click();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出完整备份" }).click();
  const dl = await saved;
  const path = await dl.path();
  expect(path).toBeTruthy(); // Reopen in a fresh origin storage context by clearing through the existing DB transaction.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((r, j) => {
      const q = indexedDB.open("wortwerk-platform", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("workspace");
      q.onsuccess = () => r(q.result);
      q.onerror = () => j(q.error);
    });
    const tx = db.transaction("workspace", "readwrite");
    tx.objectStore("workspace").clear();
    await new Promise<void>((r) => {
      tx.oncomplete = () => r();
    });
    db.close();
  });
  await page.reload();
  await page.locator("input[type=file]").setInputFiles(path!);
  await expect(page.getByRole("dialog", { name: "导入预览" })).toBeVisible();
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  await expect(page.getByText("已迁移", { exact: false })).toHaveCount(0);
  await page.getByRole("link", { name: "默写练习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "已查看答案 · 不计复习" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "今日学习", exact: true }).click();
  await expect(
    page.locator(".stat").filter({ hasText: "今日复习" }).locator("strong"),
  ).toHaveText("1");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("imports a different-language book with no examples, and renders malicious content as text", async ({
  page,
}) => {
  await page.goto("./");
  const bank = {
    schemaVersion: 1,
    book: {
      bookId: "safe",
      title: "<img src=x onerror=alert(1)>",
      sourceLanguage: "zh",
      targetLanguage: "en",
      contentVersion: "1",
    },
    entries: [
      {
        entryId: "safe:e001",
        orderKey: "1",
        expression: "a word",
        gloss: "<script>alert(1)</script>",
        examples: [],
      },
    ],
  };
  await page.locator("input[type=file]").setInputFiles({
    name: "bank.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(bank)),
  });
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  await page.getByRole("link", { name: "学习资料", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "<img src=x onerror=alert(1)>",
      exact: true,
    }),
  ).toBeVisible();
  expect(await page.locator("main img, main script").count()).toBe(0);
  await page.getByLabel("选择书籍").selectOption("safe");
  await page.getByRole("link", { name: "今日学习", exact: true }).click();
  await page.getByRole("link", { name: "默写练习", exact: true }).click();
  await page.getByLabel("练习题型").selectOption("entry");
  await page.getByRole("button", { name: "开始自由练习", exact: true }).click();
  await page.locator("textarea").fill("a word");
  await expect(
    page.getByRole("button", { name: "提交答案", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await expect(page.locator(".score")).toHaveText("100 / 100");
});

test("corrects a historical mistake through the notebook while retaining its history", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "载入原创示例", exact: true }).click();
  await page.getByRole("link", { name: "学习资料", exact: true }).click();
  const entry = page
    .locator("details.entry")
    .filter({ has: page.getByText("Guten Morgen", { exact: true }) });
  await entry.locator("summary").click();
  await entry.getByRole("button", { name: "练习词条和例句" }).click();
  // The entry group also contains a word question. Select the sentence deterministically.
  const quiz = page.locator(".quiz");
  await expect(quiz.locator(".prompt")).toBeVisible();
  if (!(await quiz.getByRole("heading", { name: "早上好，米娅！" }).count())) {
    await quiz.getByRole("button", { name: "跳题", exact: true }).click();
  }
  await expect(quiz.locator(".prompt")).toHaveText("早上好，米娅！");
  await page.locator("textarea").fill("wrong");
  await expect(
    page.getByRole("button", { name: "提交答案", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await page.getByRole("link", { name: "错题本", exact: true }).click();
  await expect(page.locator(".mistake")).toHaveCount(1);
  await page.getByRole("button", { name: "重练这题", exact: true }).click();
  await page.locator("textarea").fill("Guten Morgen, Mia!");
  await expect(
    page.getByRole("button", { name: "提交答案", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await expect(page.locator(".score")).toHaveText("100 / 100");
  await page.getByRole("link", { name: "错题本", exact: true }).click();
  await expect(page.locator(".mistake")).toHaveCount(0);
  await page.getByLabel("状态", { exact: true }).selectOption("corrected");
  await expect(page.locator(".mistake")).toHaveCount(1);
  await expect(page.locator(".mistake .pill")).toContainText("错 1 次");
  await page.getByRole("link", { name: "今日学习", exact: true }).click();
  await page.screenshot({
    path: `test-results/wortwerk-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("entry groups continue in book order and ending the day clears the session", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "载入原创示例", exact: true }).click();
  await page.getByRole("link", { name: "学习资料", exact: true }).click();
  const entry = page
    .locator("details.entry")
    .filter({ has: page.getByText("Guten Morgen", { exact: true }) });
  await entry.locator("summary").click();
  await entry.getByRole("button", { name: "练习词条和例句" }).click();
  await expect(page.locator(".quiz .spread")).toContainText("1 / 2");
  await page.getByRole("button", { name: "跳题", exact: true }).click();
  await expect(page.locator(".quiz .spread")).toContainText("2 / 2");
  await page.getByRole("button", { name: "跳题", exact: true }).click();
  await expect(page.getByRole("button", { name: "继续下一组" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "继续下一组" }).click();
  await expect(page.locator(".prompt")).toHaveText(/^(茶|茶是温的。)$/);
  const answer =
    (await page.locator(".prompt").textContent()) === "茶"
      ? "der Tee"
      : "Der Tee ist warm.";
  await page.getByLabel("你的答案").fill(answer);
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await page.getByRole("button", { name: "下一题 →" }).click();
  await page.getByRole("button", { name: "跳题", exact: true }).click();
  await page.getByRole("button", { name: "结束今天的学习" }).click();
  await expect(
    page.locator(".stat").filter({ hasText: "今日新增" }).locator("strong"),
  ).toHaveText("1");
  await page.reload();
  await expect(page.getByRole("button", { name: /^继续练习/ })).toHaveCount(0);
});

test("imports chapter exercises and grades choices and accepted fill-in variants locally", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("link", { name: "章末练习", exact: true }).click();
  await expect(
    page.getByText("导入含章末练习的本地题库后，即可在这里答题。"),
  ).toBeVisible();
  await page.getByRole("link", { name: "设置与数据" }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "exercise-demo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exerciseDemo)),
  });
  await expect(page.getByRole("dialog")).toContainText("章末练习 2 题");
  await page.getByRole("button", { name: "确认导入" }).click();
  await page.getByRole("link", { name: "章末练习", exact: true }).click();
  await page.getByRole("button", { name: /选择题 1 题/ }).click();
  await expect(page.locator(".reference")).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(
    page.getByRole("button", { name: "提交答案", exact: true }),
  ).toBeDisabled();
  await page.getByRole("radio", { name: "A. warme", exact: true }).check();
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await expect(page.locator(".score")).toHaveText("0 / 100");
  await expect(page.locator(".reference")).toHaveText("B. warmen");
  await expect(page.getByText("原书答案 · p.9")).toBeVisible();
  await page.reload();
  await expect(page.locator(".score")).toHaveText("0 / 100");
  await page.getByRole("button", { name: "完成本轮" }).click();
  await expect(page.getByText("已提交 1 / 1 题 · 答对 0 题")).toBeVisible();
  await page.getByRole("link", { name: "章末练习", exact: true }).click();
  await page.getByRole("button", { name: /填空题 1 题/ }).click();
  await page.getByLabel("你的答案").fill(" ERSCHEINT ");
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await expect(page.locator(".score")).toHaveText("100 / 100");
  await page.getByRole("link", { name: "错题本" }).click();
  await expect(page.getByText("B. warmen")).toBeVisible();
  await page.getByRole("button", { name: "重练这题" }).click();
  await page.getByRole("radio", { name: "B. warmen" }).check();
  await page.getByRole("button", { name: "提交答案", exact: true }).click();
  await expect(page.locator(".score")).toHaveText("100 / 100");
});

test("filters library by exact printed page, including examples on another page", async ({
  page,
}) => {
  const bank = {
    ...exerciseDemo,
    entries: [
      {
        ...exerciseDemo.entries[0],
        sourceRef: { printedPage: 33, pdfPage: 39 },
        examples: [
          {
            exampleId: "demo-everyday:cross-page",
            prompt: "水很凉。",
            referenceAnswers: ["Das Wasser ist kühl."],
            sourceRef: { printedPage: 33, lastPrintedPage: 34, pdfPage: 39 },
          },
        ],
      },
      {
        ...exerciseDemo.entries[0],
        entryId: "demo-everyday:later",
        expression: "die Wolke",
        gloss: "云",
        sourceRef: { printedPage: 134, pdfPage: 140 },
      },
    ],
  };
  await page.goto("./#library");
  await expect(
    page.getByRole("heading", { name: "学习资料", exact: true }),
  ).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({
    name: "page-demo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(bank)),
  });
  await page.getByRole("button", { name: "确认导入" }).click();
  const printedPage = page.getByLabel("原书印刷页码");
  await printedPage.fill("３４");
  await expect(page.locator("details.entry")).toHaveCount(1);
  await expect(page.locator("details.entry summary")).toContainText(
    "das Wasser",
  );
  const entry = page.locator("details.entry");
  await expect(entry.getByText("水", { exact: true })).toBeHidden();
  await expect(entry.getByText("Das Wasser ist kühl.")).toBeHidden();
  await entry.locator("summary").click();
  await expect(entry.getByText("水", { exact: true })).toBeVisible();
  await expect(entry.getByText("Das Wasser ist kühl.")).toBeVisible();
  await expect(entry.getByText("水很凉。")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "显示答案", exact: true }),
  ).toHaveCount(0);

  await page.getByRole("searchbox", { name: "搜索资料" }).fill("云");
  await expect(page.getByText("未找到匹配的词条。")).toBeVisible();
  await printedPage.fill("134");
  await expect(page.locator("details.entry summary")).toContainText(
    "die Wolke",
  );
  await page.getByRole("searchbox", { name: "搜索资料" }).clear();
  await printedPage.fill("39");
  await expect(page.getByText("未找到匹配的词条。")).toBeVisible();
  await printedPage.clear();
  await expect(page.locator("details.entry")).toHaveCount(2);
});
