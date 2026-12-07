# HR Bridge – React + TypeScript + Mail server (matches hrbridge.in)

## 1. Run on your computer
1. Install Node.js 20+ and VS Code
2. `npm install`
3. Copy `.env.example` to `.env` (see "Email setup" below)
4. `npm run dev:all`  -> website http://localhost:5173  +  mail server http://localhost:5000
   (only the website without emails: `npm run dev`)
5. `npm run build` makes the production website in `dist/`; `npm start` serves website + mail server together

## 2. EMAIL SETUP (step by step)
When a visitor submits a form, the mail server sends TWO emails:
| Form | Email 1 -> visitor | Email 2 -> your organization |
|---|---|---|
| Job page / resume popup | `application-thankyou.html` | `application-notify.html` (resume attached) |
| Home page "Send Message" | `enquiry-thankyou.html` | `enquiry-notify.html` |

1. Copy `.env.example` -> `.env`
2. `ORG_EMAIL=` the address that must receive the "new application" emails (comma separate for many)
3. PREVIEW MODE (default, `SMTP_HOST` empty): nothing is sent; each email is saved as an .html file in `server/outbox/`. Double-click it to see the design. Good for testing.
4. REAL SENDING: fill `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` in `.env`, restart the server.
   - Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_USER=you@gmail.com, SMTP_PASS=16-letter App Password
   - Company mail (cPanel/Zoho etc.): use the host/port/user/password they give you
5. Submit a form on the website and check the inbox (and the spam folder the first time).
Edit the email text/design: `server/templates/*.html` (layout.html = header/footer for all emails).
Never upload `.env` to GitHub.

## 2b. EDIT THE HOME PAGE (one section = one file)
Folder: `src/components/home/`. The heading, text, list items and images of a section are INSIDE its own file
(top of the file). There is no central content file. Open the file named after the heading and edit it.
| Section heading on the page | File |
|---|---|
| Building Exceptional Teams (top) | `Hero.tsx` |
| About HR Bridge | `AboutHRBridge.tsx` (the round ring = `RegisterBadge.tsx`) |
| Why Hiring Breaks | `WhyHiringBreaks.tsx` |
| How We Read a Mandate | `HowWeReadMandate.tsx` |
| The Hiring Problems We Solve | `HiringProblems.tsx` |
| Industry Hiring Is Not One Market | `IndustryHiring.tsx` |
| Every Search Has a Different Level of Complexity | `SearchComplexity.tsx` |
| Our Search Architecture | `SearchArchitecture.tsx` |
| Engagement Models | `EngagementModels.tsx` |
| Candidate Evaluation Framework | `CandidateEvaluation.tsx` |
| The Market HR Teams Are Hiring Into | `HiringMarket.tsx` |
| What Working With HR Bridge Looks Like | `WorkingWithHRBridge.tsx` |
| Beyond Recruitment | `BeyondRecruitment.tsx` |
| Frequently Asked Questions | `FAQ.tsx` |
| Have a Role That Needs a Better Search Strategy? | `SearchStrategyCTA.tsx` |
| Footer (address, phone, email, map) | `components/layout/Footer.tsx` |
| Menu | `components/layout/Header.tsx` |
Order of sections = order of lines in `src/pages/HomePage.tsx`.
Register Now ring: colour `--badge-color`, spin speed `.badge-text` (desktop.css, section "REGISTER NOW BADGE").

## 3. ADD / REMOVE A JOB (one file = one job)  `src/data/jobs/`
- Add: `npm run new:job -- "Sales Manager"` then edit the new file
- Job page URL = `/current-openings/<title-slug>` (example: `/current-openings/business-development/`). Same title twice? the code is added automatically.
- The "More Details" box on the job page appears only if you write those fields (level, shift, notice period...)
- Remove: delete the file (or `active: false`). All options: `_TEMPLATE.ts`

## 4. ADD / REMOVE A BLOG (one file = one blog)  `src/data/blogs/`
- Add: `npm run new:blog -- "Your Blog Title"`, replace cover image (`src/assets/blog/`), write the article
- Remove: delete the file (or `draft: true`)
- Recent Post sidebar shows the newest 5 (change `RECENT_POSTS_LIMIT` in `src/data/blogs/index.ts`)

## 5. CSS (3 files, loaded in this order)
- `src/styles/desktop.css`  main design (wider than 1024px)
- `src/styles/tablet.css`   changes for screens up to 1024px
- `src/styles/mobile.css`   changes for phones up to 700px
- `src/styles/fonts.css`    font files (Adver Gothic, Berlin Sans)

## 6. Folder map
- `src/pages/` Home, Jobs, JobDetail, Blog, BlogPost
- `src/components/home|jobs|blog|common|layout/`
- `src/data/` homeContent.ts, images.ts, categories.ts, jobs/, blogs/
- `src/helpers/` defineJob.ts, defineBlog.ts, markdown.ts
- `src/services/` jobService.ts (filters), apiService.ts (sends forms to the server)
- `server/` index.js (API), mailer.js, render.js, templates/ (email HTML)
- `scripts/` new-job.mjs, new-blog.mjs

## 7. Putting it online
The mail server needs Node hosting (Render, Railway, a VPS or cPanel "Node.js App"). Static-only hosting
(plain Netlify/Vercel static) cannot send emails. Set the same values from `.env` in the host's "Environment variables".

## 8. TROUBLESHOOTING
- **White blank page on a job page** (listing works): an OLD file from a previous version is still in your project.
  Delete these if they exist: `src/data/jobs.ts`, `src/data/blogPosts.ts`, `src/data/homeContent.ts`, `src/data/images.ts`,
  `src/styles/global.css|layout.css|home.css|jobs.css|blog.css`, and old files in `src/components/home/` (`About.tsx`, `Mandate.tsx`, `Problems.tsx`...).
  Easiest: unzip the new version into a NEW folder, run `npm install` and `npm run dev`.
- Open the browser console (F12 -> Console) to see the real error message. Pages now show an error box instead of a blank page.
