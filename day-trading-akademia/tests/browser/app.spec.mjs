import { test, expect } from "@playwright/test";

async function openApp(page, { tutorial = false, saved = null } = {}) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  if (!tutorial) await page.addInitScript((value) => {
    localStorage.setItem("tradecraft-academy-qa-v1", JSON.stringify(value));
  }, saved || { profile: {}, progress: {}, settings: { theme: "light", tutorialSeen: true } });
  await page.goto("/?qa=1");
  await expect.poll(() => page.evaluate(() => window.tradecraftReady)).toBe(true);
  await expect(page.locator("#boot-error")).toBeHidden();
  return errors;
}

test("az alkalmazás elindul, navigál és keres", async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('.main-nav [data-view-target="roadmap"]').click();
  await expect(page.locator("#page-title")).toHaveText("Roadmap");

  await page.keyboard.press("Control+K");
  await page.locator("#search-input").fill("delta cvd");
  await expect(page.locator("#search-results [data-result]").first()).toBeVisible();
  await page.locator("#search-input").press("Enter");
  await expect(page.locator("#view-lecke")).toBeVisible();
  await expect(page.locator("#page-title")).toContainText(/Delta|CVD/i);
  expect(errors).toEqual([]);
});

test("a teljes ZIP mentés letölthető", async ({ page }) => {
  const errors = await openApp(page);
  await page.locator("[data-open-settings]:visible").first().click();
  await expect(page.locator("#settings-dialog")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-data").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^tradecraft-teljes-mentes-\d{4}-\d{2}-\d{2}\.zip$/);
  expect(errors).toEqual([]);
});

test("a nézet nem lóg túl, és a sötét téma kapcsolható", async ({ page }) => {
  const errors = await openApp(page, { saved: { schemaVersion: 1, profile: {}, progress: {}, settings: { theme: "system", tutorialSeen: true } } });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator("[data-open-settings]:visible").first().click();
  await page.locator('#settings-form select[name="theme"]').selectOption("dark");
  await page.locator('#settings-form button[type="submit"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const widths = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);

  // A menüsor gyors témaváltója visszavált világosra, és el is menti.
  const toggle = page.locator("[data-theme-toggle]:visible");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("tradecraft-academy-qa-v1")).settings.theme);
  expect(saved).toBe("light");
  expect(errors).toEqual([]);
});

test("a modulvizsga elindítható és választ fed fel", async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('.main-nav [data-view-target="gyakorlas"]').click();
  await page.locator('[data-tab="practice:exam"]').click();
  await expect(page.locator("#exam-module option")).toHaveCount(6);
  await page.locator("[data-exam-start]").click();
  await expect(page.locator(".exam-question")).toBeVisible();
  await page.locator("[data-exam-reveal]").click();
  await expect(page.locator("[data-exam-grade]")).toHaveCount(2);
  await page.locator('[data-exam-grade="wrong"]').click();
  await page.locator('[data-tab="practice:mistakes"]').click();
  await expect(page.locator(".mistake-card")).toHaveCount(1);
  await expect(page.locator("#mistake-count")).toHaveText("1");
  expect(errors).toEqual([]);
});

test("az első indításos bemutató kiemel és továbblép", async ({ page }) => {
  const errors = await openApp(page, { tutorial: true });
  await expect(page.locator("#tutorial-card")).toBeVisible();
  await expect(page.locator("#tutorial-step")).toHaveText("1 / 7");
  await expect(page.locator("#tutorial-highlight")).toBeVisible();
  await expect(page.locator("#tutorial-back")).toBeHidden();
  await page.locator("#tutorial-next").click();
  await expect(page.locator("#tutorial-step")).toHaveText("2 / 7");
  await expect(page.locator("#page-title")).toHaveText("Roadmap");
  for (const [step, title] of [[3, "Tananyag"], [4, "Gyakorlás"], [5, "Napló"], [6, "Áttekintés"], [7, "Áttekintés"]]) {
    await expect(page.locator("#tutorial-card")).toBeVisible();
    await expect(page.locator("#tutorial-next")).toBeVisible();
    await page.locator("#tutorial-next").click();
    await expect(page.locator("#tutorial-step")).toHaveText(`${step} / 7`);
    await expect(page.locator("#page-title")).toHaveText(title);
  }
  await expect(page.locator("#tutorial-next")).toContainText("Kész");
  await page.locator("#tutorial-next").click();
  await expect(page.locator("#tutorial-card")).toBeHidden();
  expect(errors).toEqual([]);
});

test("a lecke végéről kvízen és review-n át a következő leckére jut", async ({ page }) => {
  const errors = await openApp(page);
  await page.evaluate(() => { location.hash = "#lecke/delta-cvd"; });
  await expect(page.locator("#player-lesson-title")).toHaveText(/Delta/);
  await expect(page.locator(".navbar")).toBeHidden();

  // Lapozás: egy oldal látszik egyszerre, a Következő lép, az utolsó oldal a lecke végi menet.
  await expect(page.locator("#player-count")).toHaveText(/^1 \/ \d+$/);
  await expect(page.locator(".lesson-page:visible")).toHaveCount(1);
  await page.locator("#player-next").click();
  await expect(page.locator("#player-count")).toHaveText(/^2 \//);
  await page.locator('[data-sheet-open="lesson-toc-sheet"]').click();
  await page.locator("#lesson-toc [data-page-jump]").last().click();
  const flow = page.locator("#lesson-flow");
  await expect(flow).toBeVisible();
  await flow.locator('[data-flow="quiz"]').click();
  const topline = await flow.locator(".exam-topline span").first().textContent();
  const total = Number(topline.match(/\/ (\d+)/)[1]);
  for (let step = 0; step < total; step += 1) {
    if (await flow.locator("[data-flow-option]").count()) {
      await flow.locator("[data-flow-option]").first().click();
      await flow.locator('[data-flow="advance"]').click();
    } else {
      await flow.locator('[data-flow="reveal"]').click();
      await flow.locator('[data-flow-grade="wrong"]').click();
    }
  }
  await expect(flow.locator(".quiz-result__count")).toContainText(`/ ${total}`);
  await flow.locator("textarea").fill("A delta a kezdeményezőt mutatja, a hatást az ár dönti el.");
  await flow.locator('button[type="submit"]').click();
  await expect(flow.locator(".lesson-flow__saved")).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("tradecraft-academy-qa-v1")));
  expect(saved.progress["delta-cvd"].completed).toBe(true);
  expect(saved.lessonReviews).toHaveLength(1);
  expect(Object.values(saved.mistakes).some((item) => item.source === "lesson")).toBe(true);

  await flow.locator('[data-flow="next"]').click();
  await expect(page).toHaveURL(/#lecke\/footprint$/);
  await expect(page.locator("#player-count")).toHaveText(/^1 \//);

  // A modul leckéi az alsó sáv rács gombjával nyíló panelben.
  await page.locator('[data-sheet-open="lesson-module-sheet"]').click();
  const drawer = page.locator("#lesson-module-list");
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('[aria-current="page"]')).toContainText("Footprint");
  await expect(drawer.locator(".is-done")).toContainText("Delta");
  await drawer.locator('[data-open-lesson="delta-cvd"]').click();
  await expect(page).toHaveURL(/#lecke\/delta-cvd$/);
  await expect(page.locator("#lesson-module-sheet")).toBeHidden();
  await page.locator("#player-card").focus();
  await page.keyboard.press("End");
  await expect(flow).toBeVisible();
  await expect(flow).toContainText("A delta a kezdeményezőt mutatja");
  await page.locator("#lesson-back").click();
  await expect(page.locator(".navbar")).toBeVisible();
  const widths = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  expect(errors).toEqual([]);
});

test("a hiányzó statikus fájl 404 választ ad", async ({ request }) => {
  const response = await request.get("/nem-letezo-modul.js");
  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toContain("text/plain");
});
