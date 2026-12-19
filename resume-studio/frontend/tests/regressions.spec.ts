import { test, expect, type BrowserContext, type Page } from "@playwright/test";

const API = process.env.API_URL ?? "http://127.0.0.1:8102/api";

const RESUME = {
  name: "Asha Sharma",
  email: "asha.sharma@email.com",
  phone: "+91 90000 00001",
  location: "Pune, Maharashtra",
  summary: "Product analyst with 4 years in fintech.",
  skills: ["SQL", "Python", "dbt"],
  experience: [{ title: "Product Analyst", company: "PayQ", dates: "2021 to present", bullets: ["Led migration of reporting to dbt, cutting refresh time 60%"] }],
  education: [{ degree: "B.Com", school: "Pune University", dates: "2019" }],
  projects: [], publications: [], certifications: [], courses: [], awards: [], languages: [], profiles: [],
};
const JD = "Senior Product Analyst, fintech. Must have SQL, Python, dbt, dashboards, stakeholder management, and product analytics at scale.";

async function signup(label = "reg"): Promise<string> {
  const r = await fetch(`${API}/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Regression User", email: `testuser-${label}-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`, password: "correct-horse-9" }),
  });
  if (!r.ok) throw new Error(`signup ${r.status}`);
  return ((await r.json()) as { token: string }).token;
}

async function authedPage(context: BrowserContext, token: string): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(({ tok }) => localStorage.setItem("hrbridge.auth_token", tok), { tok: token });
  return page;
}

test("public share renders resume content for a signed-out recipient", async ({ browser }) => {
  const token = await signup("share");
  const created = await fetch(`${API}/share`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ resume: RESUME, format_id: "bridge", theme_id: "hrbridge" }),
  });
  expect(created.ok).toBe(true);
  const { token: share } = (await created.json()) as { token: string };
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/share/${share}`);
  await expect(page.getByText("Asha Sharma").first()).toBeVisible({ timeout: 30000 });
  await expect(page).not.toHaveURL(/\/login/);
  await context.close();
});

test("skill caret toolbar does not crash and add below works", async ({ browser }) => {
  const token = await signup("skill");
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(({ resume, jd }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify(resume));
    localStorage.setItem("resume-builder.jd", jd);
  }, { resume: RESUME, jd: JD });
  await page.goto("/editor");
  await expect(page.locator('[data-rf="skills.0"]')).toBeVisible({ timeout: 30000 });
  await page.locator('[data-rf="skills.0"]').click();
  const toolbar = page.getByRole("toolbar", { name: /text formatting and section actions/i });
  await expect(toolbar).toBeVisible({ timeout: 15000 });
  await toolbar.getByRole("button", { name: /add below/i }).click();
  await expect.poll(async () => page.locator('[data-rf^="skills."]').count(), { timeout: 15000 }).toBe(4);
  expect(errors).toEqual([]);
  await context.close();
});

test("pasted Jobs post is scored using its actual description", async ({ browser }) => {
  const token = await signup("jobs");
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ resume }) => localStorage.setItem("resume-builder.resume", JSON.stringify(resume)), { resume: RESUME });
  await page.goto("/jobs");
  await expect(page.getByRole("heading", { name: /postings toolkit/i })).toBeVisible({ timeout: 30000 });
  await page.locator("textarea").first().fill(JD);
  await page.getByRole("button", { name: /score this post/i }).click();
  const card = page.locator("li").filter({ hasText: /Pasted post/ }).first();
  await expect(card).toBeVisible({ timeout: 30000 });
  const text = (await card.textContent()) ?? "";
  const score = Number(text.match(/(\d+)/)?.[1] ?? -1);
  expect(score).toBeGreaterThan(0);
  await context.close();
});

test("Score selection and JD travel to editor and Improve", async ({ browser }) => {
  const token = await signup("handoff");
  const other = { ...RESUME, name: "Selected Resume B" };
  const saved = await fetch(`${API}/library`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "Resume B", company: "SelectedCo", role: "Analyst", job_description: JD, resume: other }),
  });
  expect(saved.ok).toBe(true);
  const doc = (await saved.json()) as { id: string };
  const context = await browser.newContext();
  const page = await authedPage(context, token);
  await page.addInitScript(({ resume }) => {
    localStorage.setItem("resume-builder.resume", JSON.stringify({ ...resume, name: "Working Resume A" }));
    localStorage.setItem("resume-builder.jd", "short");
  }, { resume: RESUME });
  await page.goto("/score");
  const picker = page.locator("#tile-resume");
  await expect(picker).toBeVisible({ timeout: 30000 });
  await picker.selectOption(`account-${doc.id}`);
  await expect(page.locator("#tile-score-jd")).toHaveValue(JD);
  await page.getByRole("button", { name: /open in editor/i }).first().click();
  await expect(page).toHaveURL(/\/editor/);
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem("resume-builder.resume") || "{}").name)).toBe("Selected Resume B");
  await expect.poll(async () => page.evaluate(() => localStorage.getItem("resume-builder.jd"))).toBe(JD);
  await page.goto("/improve");
  await expect(page.getByRole("heading", { name: /fix list/i }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/paste the full job post first/i)).toHaveCount(0);
  await context.close();
});
