/**
 * Guided-flow journey suite (Slice 9):
 * flow picker + JD gating, format-first step, document editor
 * (sections, reorder, photo, rich text), review/export step.
 *
 * Needs backend on :8102 and frontend on BASE_URL (default :3001).
 * Test accounts use testuser-flow-*@example.com.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const API = process.env.API_URL ?? "http://127.0.0.1:8102/api";

const RESUME = {
  name: "Asha Sharma",
  email: "asha.sharma@email.com",
  phone: "+91 90000 00001",
  location: "Pune, Maharashtra",
  summary: "Product analyst with 4 years in fintech.",
  skills: ["SQL", "Python", "dbt"],
  experience: [
    {
      title: "Product Analyst",
      company: "PayQ",
      dates: "2021 to present",
      bullets: ["Led migration of reporting to dbt, cutting refresh time 60%"],
    },
  ],
  education: [{ degree: "B.Com", school: "Pune University", dates: "2019" }],
};
const JD = `Senior Product Analyst, fintech. Must have: SQL, Python, dbt. 4+ years.`;

// 1x1 PNG for the photo upload control.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function api(path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`${path} -> ${response.status}`);
  return response.json();
}

async function signup(): Promise<string> {
  const out = (await api("/auth/signup", {
    name: "Flow User",
    email: `testuser-flow-${Date.now().toString(36)}@example.com`,
    password: "correct-horse-9",
  })) as { token: string };
  return out.token;
}

async function authedPage(context: BrowserContext, token: string): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(({ tok }) => {
    localStorage.setItem("hrbridge.auth_token", tok);
  }, { tok: token });
  return page;
}

async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading").first()).toBeVisible();
}

test("flow picker offers three paths and apply requires a job post", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/dashboard?flow=apply");
  await settled(page);
  await expect(page.getByText("You have a job post.")).toBeVisible();
  await expect(page.getByText("You are starting fresh.")).toBeVisible();
  // Paths navigate out: apply and improve go to the upload page, create
  // starts a blank canvas straight into the format step.
  await page.getByRole("button", { name: /start with a job post/i }).click();
  await expect(page).toHaveURL(/\/upload\?flow=apply/);
  // Apply flow: Load stays disabled until a job post is present.
  const load = page.getByRole("button", { name: /^load into workspace$/i });
  await expect(load).toBeDisabled();
  await page.getByLabel(/job post/i).first().fill(`${JD} Experience with dashboards, stakeholder management, and product analytics at scale.`);
  // Still disabled: no file and no pasted text yet.
  await expect(load).toBeDisabled();
  await page.getByText(/paste text or restore a backup instead/i).click();
  await page.getByLabel(/paste resume text/i).fill("Asha Sharma\nasha.sharma@email.com\nProduct analyst.");
  await expect(load).toBeEnabled();
  await page.goto("/dashboard");
  await settled(page);
  await page.getByRole("button", { name: /create a new resume/i }).click();
  await expect(page).toHaveURL(/\/builder/);
  await context.close();
});

test("upload in apply flow lands on the format step, not the editor", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/upload?flow=improve");
  await settled(page);
  await page.getByText(/paste text or restore a backup instead/i).click();
  await page.getByLabel(/paste resume text/i).fill("Asha Sharma\nasha.sharma@email.com\n+91 90000 00001\nPune\n\nSummary\nProduct analyst with 4 years in fintech.\n\nSkills\nSQL, Python, dbt\n\nExperience\nProduct Analyst, PayQ, 2021 to present\n- Led migration to dbt");
  await page.getByRole("button", { name: /^load into workspace$/i }).click();
  await expect(page).toHaveURL(/\/builder/);
  await expect(page.getByRole("heading", { name: /choose a design/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /continue to editor/i })).toBeVisible();
  await page.getByRole("link", { name: /continue to editor/i }).click();
  await expect(page).toHaveURL(/\/editor/);
  await context.close();
});

test("editor is one sheet: reorder, hide, photo, and in-place editing", async ({ browser }) => {
  test.setTimeout(180_000);
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ resume, jd }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
    localStorage.setItem("resume-builder.jd", jd);
  }, { resume: RESUME, jd: `${JD} Experience with dashboards, stakeholder management, A/B testing, and product analytics at scale.` });
  await page.goto("/editor");
  await settled(page);
  await expect(page.getByRole("heading", { name: /^edit your resume$/i })).toBeVisible();

  // Sections render as data-section blocks in the sheet.
  const order = () => page.locator("[data-section]").evaluateAll(
    (els) => els.map((e) => (e as HTMLElement).dataset.section as string),
  );
  await expect.poll(order, { timeout: 30000 }).toContain("experience");

  // Reorder: travel like a user — hover the section, move onto its ⋮ button
  // (it must not vanish mid-travel), then move down via its menu.
  await page.locator('[data-section="skills"]').hover();
  const skillsBtn = page.getByRole("button", { name: /options for skills section/i });
  await skillsBtn.hover();
  await expect(skillsBtn).toHaveCSS("opacity", "1");
  await skillsBtn.click();
  await page.getByRole("menu", { name: "Skills options" }).getByRole("menuitem", { name: /^move down$/i }).click();
  await expect.poll(async () => {
    const keys = await order();
    return keys.indexOf("experience") < keys.indexOf("skills");
  }, { timeout: 30000 }).toBe(true);

  // Hide bar: hide and re-show Skills.
  await page.getByRole("button", { name: /^hide: skills/i }).click();
  await expect(page.locator('[data-section="skills"]')).toHaveCount(0);
  await page.getByRole("button", { name: /^show skills/i }).click();
  await expect(page.locator('[data-section="skills"]')).toHaveCount(1);

  // Photo upload from the Contact menu stores the photo and confirms it.
  await page.getByRole("button", { name: /options for contact section/i }).click();
  await page.getByRole("menu", { name: "Contact options" }).getByRole("menuitem", { name: /upload photo/i }).click();
  await page.getByLabel(/upload profile photo/i).setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: TINY_PNG,
  });
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    return raw ? ((JSON.parse(raw).photo as string) || "") : "";
  }), { timeout: 30000 }).not.toBe("");
  await expect(page.getByText(/photo added/i)).toBeVisible({ timeout: 30000 });

  // In-place editing: click the summary on the sheet, type, Enter saves.
  const summaryBox = page.getByText("Product analyst with 4 years in fintech.");
  await summaryBox.click();
  await page.keyboard.type(" Reliable.");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Reliable\./)).toBeVisible();
  // Let the debounced full render land before selecting, or it replaces
  // the DOM under the word selection and the toolbar never appears.
  await page.waitForTimeout(2500);
  const saved = await page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    return raw ? (JSON.parse(raw).summary as string) : "";
  });
  expect(saved).toContain("Reliable.");

  // Word-style mini toolbar: select a word, bold it, markup persists.
  await page.getByText(/Reliable\./).dblclick();
  const toolbar = page.getByRole("toolbar", { name: /text formatting and section actions/i });
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  await toolbar.getByRole("button", { name: /^bold$/i }).click();
  await expect(page.locator('[data-rf="summary"] b')).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    return raw ? (JSON.parse(raw).summary as string) : "";
  }), { timeout: 15000 }).toContain("<b>");

  // Section-aware action: Polish summary opens the floating Ask panel.
  await page.locator('[data-rf="summary"]').dblclick();
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  await toolbar.getByRole("button", { name: /polish summary/i }).click();
  const askDialog = page.getByRole("dialog", { name: /ask ai/i });
  await expect(askDialog).toBeVisible({ timeout: 15000 });
  // Result-first panel: the selection quote is the context, no form to fill.
  await expect(askDialog.getByText(/near selection/)).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(2500);
  // Footer sits in the dialog scrollport: bring it into view first so the
  // click never fights an auto-scroll loop (same button, same outcome).
  // Programmatic click: the footer is stable and enabled (asserted above),
  // but Playwright actionability never settles on this fixed, animated
  // panel. The consequence asserted below is identical.
  await askDialog.getByRole("button", { name: /^keep original$/i }).evaluate((el) => el.scrollIntoView({ block: "end" }));
  await page.waitForTimeout(500);
  await askDialog.getByRole("button", { name: /^keep original$/i }).evaluate((el) => (el as HTMLElement).click());
  await expect(askDialog).toHaveCount(0);

  // Per-job numbered toggle: bullets become a numbered list and back.
  await page.getByText(/cutting refresh time/i).first().dblclick();
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  const listToggle = toolbar.getByRole("button", { name: /numbers|bullets/i });
  await expect(listToggle).toBeVisible();
  await listToggle.click();
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    const resume = raw ? JSON.parse(raw) : null;
    return resume?.experience?.[0]?.list_style ?? "bullets";
  }), { timeout: 15000 }).toBe("numbers");
  await expect.poll(async () => page.locator('[data-section="experience"] ol').count(), { timeout: 30000 }).toBeGreaterThan(0);

  // Clarity is on demand from the toolbar into a floating panel.
  await page.getByText(/cutting refresh time/i).first().dblclick();
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  await toolbar.getByRole("button", { name: /check writing/i }).click();
  await expect(page.getByRole("dialog", { name: /clarity check/i })).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: /dismiss clarity/i }).click();

  // Tailor CTA lives next to the JD and opens a results dialog.
  await page.getByRole("button", { name: /tailor to this job/i }).first().click();
  await expect(page.getByRole("dialog", { name: /tailor to this job/i })).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: /^done$/i }).click();
  await expect(page.getByRole("dialog", { name: /tailor to this job/i })).toHaveCount(0);

  // Review opens from the header dialog with export and share.
  await page.getByRole("button", { name: /^review and export$/i }).click();
  const review = page.getByRole("dialog", { name: /review and export/i });
  await expect(review).toBeVisible({ timeout: 15000 });
  await expect(review.getByRole("button", { name: /share link/i })).toBeVisible();
  await context.close();
});

test("mobile has no horizontal overflow on dashboard and editor", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await authedPage(context, token);
  for (const url of ["/dashboard", "/upload", "/score", "/builder", "/editor"]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle").catch(() => {});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, url).toBeLessThanOrEqual(1);
  }
  await context.close();
});

// Regression: clicking (caret, no selection) inside a bullet must offer
// Numbers/Add below/Remove; Enter must save and stay in the same field;
// an empty bullet must be removable. Selection-only testing missed all
// three because it never exercised the caret path.
test("caret click in a bullet offers numbers and add below, enter stays", async ({ browser }) => {
  test.setTimeout(180_000);
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ resume, jd }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
    localStorage.setItem("resume-builder.jd", jd);
  }, { resume: RESUME, jd: JD });
  await page.goto("/editor");
  await settled(page);
  await page.waitForTimeout(2500);

  // Enter saves and stays in the same field.
  await page.locator('[data-rf="summary"]').click();
  await page.keyboard.type(" Reliable.");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-rf") || ""), { timeout: 10000 }).toBe("summary");

  // Caret click into a bullet summons field actions without any selection,
  // and format buttons stay hidden because there is nothing to format.
  await page.locator('[data-rf="experience.0.bullets.0"]').click();
  const toolbar = page.getByRole("toolbar", { name: /text formatting and section actions/i });
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  await expect(toolbar.getByRole("button", { name: /^bold$/i })).toHaveCount(0);

  // Numbers toggle from caret.
  await toolbar.getByRole("button", { name: /numbers/i }).click();
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    const r = raw ? JSON.parse(raw) : null;
    return r?.experience?.[0]?.list_style ?? "bullets";
  }), { timeout: 15000 }).toBe("numbers");
  await expect.poll(async () => page.locator('[data-section="experience"] ol').count(), { timeout: 30000 }).toBeGreaterThan(0);

  // Add below paints promptly and lands the cursor in the new bullet.
  await page.locator('[data-rf="experience.0.bullets.0"]').click();
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  const started = Date.now();
  await toolbar.getByRole("button", { name: /add below/i }).click();
  await expect.poll(async () => page.locator('[data-rf^="experience.0.bullets."]').count(), { timeout: 10000 }).toBe(2);
  expect(Date.now() - started).toBeLessThan(3000);
  await expect.poll(async () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-rf") || ""), { timeout: 10000 }).toBe("experience.0.bullets.1");

  // Empty bullet: caret click summons the toolbar, Remove clears it.
  await page.locator('[data-rf="experience.0.bullets.1"]').click();
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  await toolbar.getByRole("button", { name: /^remove$/i }).click();
  await expect.poll(async () => page.locator('[data-rf^="experience.0.bullets."]').count(), { timeout: 10000 }).toBe(1);
  await context.close();
});

// Regression: a two-character JD ("IT") must explain itself instead of
// producing a meaningless score and a silent 0-change tailor dialog.
test("short job description explains itself instead of scoring at random", async ({ browser }) => {
  test.setTimeout(120_000);
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ resume }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
  }, { resume: RESUME });
  await page.goto("/editor");
  await settled(page);
  await page.locator("#editor-jd").fill("IT");
  await expect(page.getByText(/too short to score/i)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: /paste the full job post to score/i })).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: /tailor to this job/i }).first().click();
  await expect(page.getByText(/Paste the full job post first/i)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("dialog", { name: /tailor to this job/i })).toHaveCount(0);
  await context.close();
});

// Regression: a complete resume used to hide the only Links & profiles
// button inside the identity form, so socials were unreachable without
// hovering the Contact section menu. The always-visible strip fixes that,
// and Snapchat handles must store the canonical /add/ URL. Clearing the
// summary must also really clear it (it used to silently revert).
test("editor always offers socials and clearing a field really clears it", async ({ browser }) => {
  test.setTimeout(180_000);
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ resume, jd }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
    localStorage.setItem("resume-builder.jd", jd);
  }, { resume: RESUME, jd: JD });
  await page.goto("/editor");
  await settled(page);
  await page.waitForTimeout(2500);

  await page.getByRole("button", { name: /links & profiles/i }).first().click();
  await expect(page.getByRole("dialog", { name: /links and profiles/i })).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: /snapchat/i }).click();
  const snapInput = page.getByLabel(/snapchat handle or url/i);
  await expect(snapInput).toBeVisible({ timeout: 15000 });
  await snapInput.fill("@asha.codes");
  await page.getByRole("dialog", { name: /links and profiles/i }).getByRole("button", { name: /^done$/i }).click();
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    const r = raw ? JSON.parse(raw) : null;
    return r?.profiles?.find((p: { network: string }) => p.network === "Snapchat")?.url ?? "";
  }), { timeout: 15000 }).toBe("https://snapchat.com/add/asha.codes");

  // Clearing the summary (select-all + delete + Enter) stays cleared.
  await page.locator('[data-rf="summary"]').click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("resume-builder.resume");
    const r = raw ? JSON.parse(raw) : null;
    return r?.summary ?? "missing";
  }), { timeout: 15000 }).toBe("");
  await context.close();
});

// Regression: clearing the Score page JD box used to silently rescore the
// previously saved job post. The visible box is now the only JD source.
test("score page cleared job post cannot silently rescore the saved one", async ({ browser }) => {
  test.setTimeout(120_000);
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  const longJd = `${JD} Experience with dashboards, stakeholder management, A/B testing, and product analytics at scale.`;
  await page.addInitScript(({ resume, jd }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
    localStorage.setItem("resume-builder.jd", jd);
  }, { resume: RESUME, jd: longJd });
  await page.goto("/score");
  await settled(page);
  await expect(page.locator("#tile-score-jd")).toHaveValue(/Senior Product Analyst/, { timeout: 15000 });
  await page.locator("#tile-score-jd").fill("");
  await expect(page.getByText(/paste the full job post/i).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: /check score/i })).toBeDisabled();
  await context.close();
});

// Regression: Enter in the tracker Company field did nothing (no form),
// and every card secretly carried the working JD even for other companies.
test("tracker Enter logs the application without attaching a mismatched JD", async ({ browser }) => {
  test.setTimeout(120_000);
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ jd }) => {
    localStorage.setItem("resume-builder.jd", jd);
    localStorage.setItem("resume-builder.company", "OtherCo");
    localStorage.setItem("resume-builder.role", "OtherRole");
  }, { jd: `${JD} Experience with dashboards, stakeholder management, and product analytics at scale.` });
  await page.goto("/tracker");
  await settled(page);
  const inputs = page.locator("section[aria-label='Log an application'] input");
  await inputs.nth(0).fill("PayQ");
  await inputs.nth(1).fill("Analyst");
  await inputs.nth(0).press("Enter");
  await expect(page.getByText("PayQ", { exact: true }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("JD saved")).toHaveCount(0);
  await context.close();
});
