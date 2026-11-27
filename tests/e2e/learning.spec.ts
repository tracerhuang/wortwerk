import { test, expect } from "@playwright/test";
test("local import, check-in, practice, correction, reload, backup and restore", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "载入原创示例", exact: true }).click();
  await page
    .getByLabel("今天背到的最后词条")
    .selectOption("demo-everyday:e003");
  await expect(
    page.getByText("3 个词条 / 3 个例句", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "确认今日打卡" }).click();
  await page.getByRole("button", { name: "今日新增", exact: false }).click();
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
    page.getByRole("button", { name: "部分完成 · 待复习 →" }),
  ).toBeVisible();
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
  await page.getByLabel("今天背到的最后词条").selectOption("safe:e001");
  await page.getByRole("button", { name: "确认今日打卡" }).click();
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
  await page
    .getByLabel("今天背到的最后词条")
    .selectOption("demo-everyday:e001");
  await page.getByRole("button", { name: "确认今日打卡" }).click();
  await page.getByRole("button", { name: "今日新增", exact: false }).click();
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
