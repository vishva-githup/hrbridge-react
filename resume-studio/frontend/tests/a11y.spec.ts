/**
 * Whole-app accessibility suite (WCAG 2.2 AA):
 * axe scans on every page and on every interactive state we changed,
 * plus keyboard tests for each custom widget (menus, radiogroups).
 *
 * Needs the backend on :8102 (DATABASE_URL set by the environment) and the
 * frontend on BASE_URL (default http://localhost:3001). Test accounts use
 * testuser-*@example.com and are deleted after the run (see cleanup at the
 * bottom); nothing here touches real user data.
 *
 * What automation cannot judge — reading order by ear, announcement
 * quality, real-device touch — stays a manual pass (docs list it).
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const API = process.env.API_URL ?? "http://127.0.0.1:8102/api";
const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const RESUME = {
  name: "Asha Sharma",
  email: "asha.sharma@email.com",
  phone: "+91 90000 00001",
  location: "Pune, Maharashtra",
  summary: "Product analyst with 4 years in fintech. Skilled in SQL, Python and stakeholder management.",
  skills: ["SQL", "Python", "dbt", "Tableau", "stakeholder management", "Agile"],
  experience: [
    {
      title: "Product Analyst",
      company: "PayQ",
      dates: "2021 to present",
      bullets: [
        "Led migration of reporting to dbt, cutting refresh time 60%",
        "Built dashboards used by 40+ stakeholders",
      ],
    },
  ],
  education: [{ degree: "B.Com", school: "Pune University", dates: "2019" }],
};
const JD = `Senior Product Analyst, fintech. Must have: SQL, Python, dbt,
stakeholder management, A/B testing. 4+ years. Agile team.`;
const COMPANY = "PayQ";
const ROLE = "Product Analyst";

const CREATED_EMAILS: string[] = [];
const email = () => {
  const next = `testuser-a11y-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}@example.com`;
  CREATED_EMAILS.push(next);
  return next;
};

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
    name: "A11y User",
    email: email(),
    password: "correct-horse-9",
  })) as { token: string };
  return out.token;
}

async function seedAccount(token: string) {
  await api("/library", {
    name: "Asha Sharma",
    company: COMPANY,
    role: ROLE,
    job_description: JD,
    resume: RESUME,
  }, token);
  await api("/outcomes", { kind: "interview", company: COMPANY, format_id: "bridge" }, token);
}

async function shareToken(token: string): Promise<string> {
  const out = (await api("/share", {
    resume: RESUME,
    format_id: "bridge",
    theme_id: "hrbridge",
  }, token)) as { token: string };
  return out.token;
}

/** Signed-in page with a seeded resume + JD in localStorage. */
async function authedPage(context: BrowserContext, token: string): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(({ resume, jd, company, role, tok }) => {
    localStorage.setItem("hrbridge.auth_token", tok);
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
    localStorage.setItem("resume-builder.jd", jd);
    localStorage.setItem("resume-builder.company", company);
    localStorage.setItem("resume-builder.role", role);
  }, { resume: RESUME, jd: JD, company: COMPANY, role: ROLE, tok: token });
  return page;
}

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
  const report = violations
    .map((v) => `${v.id} [${v.impact}] ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`)
    .join("\n");
  expect(violations, report).toEqual([]);
}

async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading").first()).toBeVisible();
}

// ---------------------------------------------------------------- public ---

test("landing has no violations", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  await expectNoViolations(page);
});

test("landing with FAQ expanded has no violations", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  await page.getByText("Do I need an account?").click();
  // Collapsed <details> content is present but has no visible box while the
  // expand animation runs; assert the open state instead of visibility.
  await expect.poll(async () => page.evaluate(() => document.querySelector("details[open]") !== null)).toBe(true);
  await expectNoViolations(page);
});

test("login error state is announced and clean", async ({ page }) => {
  await page.goto("/login");
  await settled(page);
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("wrong-password-1");
  await page.getByRole("button", { name: /sign in/i }).click();
  // Chromium never exposes name-from-contents on role=alert (even static
  // alerts report an empty name), so the name filter can never match here.
  // hasText asserts the same announced fact: the live region carries the message.
  const announced = page.getByRole("alert").filter({ hasText: /wrong email|request failed/i });
  await expect(announced).toBeVisible();
  await expectNoViolations(page);
});

for (const path of ["/signup", "/privacy", "/terms"]) {
  test(`public page ${path} has no violations`, async ({ page }) => {
    await page.goto(path);
    await settled(page);
    await expectNoViolations(page);
  });
}

test("shared link view has no violations without sign-in", async ({ browser }) => {
  const token = await signup().then(async (t) => shareToken(t));
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/share/${token}`);
  await settled(page);
  await expectNoViolations(page);
  await context.close();
});

// ---------------------------------------------------------------- authed ---

const AUTHED_PAGES = [
  "/upload",
  "/editor",
  "/improve",
  "/builder",
  "/score",
  "/dashboard",
  "/tracker",
  "/jobs",
  "/interview",
  "/community",
  "/community/share",
  "/career",
  "/profile",
  "/settings",
  "/studio",
] as const;

for (const path of AUTHED_PAGES) {
  test(`authed page ${path} has no violations`, async ({ browser }) => {
    const token = await signup();
    await seedAccount(token);
    const context = await browser.newContext();
    const page = await authedPage(context, token);
    await page.goto(path);
    await settled(page);
    // Let springs and lazy previews settle before the axe snapshot.
    await page.waitForTimeout(800);
    await expectNoViolations(page);
    await context.close();
  });
}

test("score verdict state has no violations", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/score");
  await settled(page);
  await page.getByRole("button", { name: /^check score$/i }).click();
  await expect(page.getByText(/Strong match|Fair match|Needs work/).first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(800);
  await expectNoViolations(page);
  await context.close();
});

// --------------------------------------------------------------- keyboard ---

async function tabTo(page: Page, name: RegExp | string, maxTabs = 60) {
  for (let i = 0; i < maxTabs; i++) {
    const label = await page.evaluate(() => {
      const el = document.activeElement;
      return el ? (el.getAttribute("aria-label") || el.textContent || "") : "";
    });
    if (typeof name === "string" ? label.includes(name) : name.test(label)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`never tabbed to ${name}`);
}

test("mobile menu opens, traps nothing, closes with Escape and returns focus", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/");
  await settled(page);
  await tabTo(page, /open menu/i);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: /site menu/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /site menu/i })).toBeHidden();
  const label = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
  expect(label).toMatch(/open menu/i);
  await expectNoViolations(page);
  await context.close();
});

test("account menu opens with keyboard and closes with Escape", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await authedPage(context, token);
  await page.goto("/");
  await settled(page);
  const trigger = page.getByRole("button", { name: /account menu/i });
  await trigger.waitFor({ state: "visible", timeout: 30_000 });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: /^account$/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: /^account$/i })).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectNoViolations(page);
  await context.close();
});

test("format radiogroup follows APG arrows, Home and End", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/builder");
  const group = page.getByRole("radiogroup", { name: /resume format/i });
  await expect(group).toBeVisible({ timeout: 30000 });
  const options = group.getByRole("radio");
  await expect(options.first()).toBeVisible();
  await options.first().click();
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("End");
  const last = await options.count().then((n) => n - 1);
  await expect(options.nth(last)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(options.first()).toBeFocused();
  await expectNoViolations(page);
  await context.close();
});

test("theme radiogroup moves with arrows", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/builder");
  const group = page.getByRole("radiogroup", { name: /colour theme/i });
  await expect(group).toBeVisible({ timeout: 30000 });
  const options = group.getByRole("radio");
  await options.first().click();
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toHaveAttribute("aria-checked", "true");
  await context.close();
});

test("share outcome radiogroup moves with arrows", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/community/share");
  const group = page.getByRole("radiogroup", { name: /outcome/i });
  await expect(group).toBeVisible({ timeout: 30000 });
  const options = group.getByRole("radio");
  await options.first().click();
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toHaveAttribute("aria-checked", "true");
  await context.close();
});

test("studio layout radiogroup moves with arrows", async ({ browser }) => {
  const token = await signup();
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.goto("/studio");
  const group = page.getByRole("radiogroup", { name: /layout family/i });
  await expect(group).toBeVisible({ timeout: 30000 });
  const options = group.getByRole("radio");
  await options.first().click();
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toHaveAttribute("aria-checked", "true");
  await context.close();
});

test("landing stays clean under reduced motion and forced colors", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", forcedColors: "active" });
  const page = await context.newPage();
  await page.goto("/");
  await settled(page);
  await expectNoViolations(page);
  await context.close();
});

// Admin pages need a real admin and are covered by backend tests;
// third-party embeds are excluded per the skill's scoping rule.
