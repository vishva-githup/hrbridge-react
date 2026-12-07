# HR Bridge  +  Resume Studio   (merged project)

Two projects were merged. They stay in **two separate folders**, so you can always see which code belongs to which.
A small "glue" layer connects them, and every glue file is marked **HR BRIDGE LINK**.

```
  CANDIDATE opens a job on the website
        |
        v
 +--------------------------+     "Build my resume"      +---------------------------------+
 |  PART 1   website/       | -------------------------> |  PART 2   resume-studio/        |
 |  HR Bridge website       |                            |  Resume Studio                  |
 |  React + Vite            | <-- "Back to HR Bridge" -- |  Next.js screens + FastAPI      |
 |  + mail server (Express) |                            |  + PostgreSQL database          |
 +--------------------------+                            +---------------------------------+
        ^                                                              |
        +---- "Send application"  (resume .docx + candidate details) --+
              -> thank-you email to the candidate
              -> application email (resume attached) to the HR Bridge team
```

## 1. What is in each folder

| Folder | What it is | Language | Runs on |
|---|---|---|---|
| `website/` | **PART 1**: the HR Bridge website, jobs, blog, mail server. Your project, same as before. | React + TypeScript, Express | http://localhost:5173 (+ mail server :5000) |
| `resume-studio/frontend/` | **PART 2**: the Resume Studio screens (editor, formats, ATS score). | Next.js + TypeScript | http://localhost:3001 |
| `resume-studio/backend/` | **PART 2**: the Studio brain (reads resumes, scores, makes Word files). | Python FastAPI | http://127.0.0.1:8102 |
| PostgreSQL | **PART 2**: the Studio database (accounts, saved resumes). Runs in Docker. | - | 127.0.0.1:5434 |
| `scripts/`, `package.json`, `start-all.bat` | Helpers that install and start everything with one command. | Node.js | - |

Each part still has its own README: `website/README.md` and `resume-studio/README.md`.
**`MERGE-MAP.md`** lists every file that was added or changed to join them.

## 2. Run everything (3 steps)

You need: **Node.js 20+**, **Python 3.11+**, **Docker Desktop** (for the Studio database).

```
npm run setup      # ONCE: installs both parts (a few minutes)
npm run dev        # EVERY TIME: starts all 4 programs + the database
```
Windows: just double-click **`start-all.bat`**.
Then open **http://localhost:5173** . Press `Ctrl + C` to stop everything.

No Docker? Install PostgreSQL yourself, create database `resume_builder`, then set
`DATABASE_URL=postgresql://user:password@127.0.0.1:5432/resume_builder` before `npm run dev`.

## 3. How "apply" works now (step by step)

| # | What the candidate does | What happens | Code (all marked HR BRIDGE LINK) |
|---|---|---|---|
| 1 | Opens a job, clicks **Apply for this job** | A popup asks: **Build my resume** or **I already have a resume** | `website/src/hrbridge-link/StudioChoice.tsx`, `website/src/components/jobs/ApplyModal.tsx` |
| 2a | Picks *I already have a resume* | The old upload form, exactly as before | `ApplyModal.tsx` (unchanged form) |
| 2b | Picks **Build my resume** | Browser opens the Studio at `/apply` with the job's role, code and description | `website/src/hrbridge-link/studioConfig.ts` |
| 3 | Not signed in yet | Studio signup / login (free), then straight back to the job | `resume-studio/frontend/app/apply/page.tsx` |
| 4 | Chooses how to start | Blank resume, upload an old one, or continue the current one. The job description is loaded for the ATS score | `app/apply/page.tsx`, `lib/hrbridge-link/context.ts` |
| 5 | Edits the resume in the Studio | Normal Studio editor. A bar on top says **Applying to HR Bridge: Business Development [STS_2]** | `components/hrbridge-link/ApplyBar.tsx` |
| 6 | Clicks **Send application** | Popup asks name, email, phone, experience, notice period, CTC. The resume is exported as a **Word file** | `components/hrbridge-link/SendApplicationPanel.tsx` |
| 7 | (automatic) | The file + details go to the HR Bridge mail server | `lib/hrbridge-link/client.ts`, `next.config.ts` |
| 8 | (automatic) | **Email 1** thank-you to the candidate. **Email 2** to the HR team with the resume attached, the **ATS score** and a "Built with Resume Studio" badge | `website/server/index.js`, `mailer.js`, `templates/application-*.html` |

If the candidate opens the Studio on its own (not from a job), **nothing changes** in the Studio: the apply bar is hidden.

## 4. Settings (where to change what)

| Setting | File | Default | Meaning |
|---|---|---|---|
| `ORG_EMAIL` | `website/.env` | sathish@hrbridge.in | Who receives the application emails |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | `website/.env` | empty (preview mode) | Real email sending. Empty = emails are saved as HTML in `website/server/outbox/` |
| `VITE_STUDIO_URL` | `website/.env` | http://localhost:3001 | Where the website sends candidates to build a resume |
| `NEXT_PUBLIC_HRBRIDGE_SITE_URL` | `resume-studio/frontend/.env.local` | http://localhost:5173 | The website address. Used for "Back to HR Bridge" (only this address is allowed) |
| `HRBRIDGE_MAIL_API` | `resume-studio/frontend/.env.local` | http://127.0.0.1:5000 | Where the Studio sends applications (the website's mail server) |
| `DATABASE_URL` | environment | postgresql://dev:dev@127.0.0.1:5434/resume_builder | The Studio database |

`npm run setup` creates `website/.env` and `resume-studio/frontend/.env.local` for you.
Studio AI features and extra settings: see `resume-studio/docs/`.

## 5. How to tell which code is which

* Folder names: `website/` = PART 1, `resume-studio/` = PART 2.
* Joining code lives in folders named **`hrbridge-link`** (3 of them) plus the page `resume-studio/frontend/app/apply/`.
* In VS Code press `Ctrl + Shift + F` and search **`HR BRIDGE LINK`**. Every place that was added to join the two parts shows up.
* To check nothing else changed: `MERGE-MAP.md`.

## 6. Putting it online

Three things must be online and know each other's address:

| What | Hosting type | Set these |
|---|---|---|
| Website (`website/`, `npm run build`) | static hosting (Vercel, Netlify...) | `VITE_STUDIO_URL` = Studio address |
| Mail server (`website/server`) | **Node.js hosting** (Render, Railway, VPS) | `ORG_EMAIL`, `SMTP_*` |
| Resume Studio (frontend + backend + PostgreSQL) | Node + Python hosting + database | `NEXT_PUBLIC_HRBRIDGE_SITE_URL` = website address, `HRBRIDGE_MAIL_API` = mail server address |

Deployment notes for the Studio itself: `resume-studio/docs/deployment.md`.

## 7. If something does not work

| Problem | Reason / fix |
|---|---|
| "Open Resume Studio" shows "site can't be reached" | The Studio is not running. Run `npm run dev` and wait for `studio-web` to say "Ready". |
| Studio login or save errors | The database is not running. Start Docker Desktop, run `npm run dev` again. |
| "Could not reach the HR Bridge mail server" when sending | The mail server (port 5000) is not running, or `HRBRIDGE_MAIL_API` is wrong. |
| "Back to HR Bridge" opens the job list, not the job | `NEXT_PUBLIC_HRBRIDGE_SITE_URL` is not exactly the website address (check `http`/`https` and the port). |
| Emails never arrive | Preview mode: set the `SMTP_*` values in `website/.env`, restart. Until then open the files in `website/server/outbox/`. |
| `npm run setup` fails at Python | Install Python 3.11+ (tick "Add to PATH" on Windows) and run it again. |
| First Studio page is slow | Normal in development. The first visit compiles the page. |

## 8. Decisions you should know about

* **The two parts were not rewritten into one.** Resume Studio is a Next.js + Python + PostgreSQL product, the website is Vite + React. Keeping them side by side avoids breaking either one. The Studio **backend was not changed at all**.
* **Candidates need a free Studio account** to build a resume. That is how the Studio protects private resumes. If you later want "apply without an account", that is one change in the Studio login rules. Ask before doing it.
* **The resume goes to HR Bridge as a Word (.docx) file**, in the format and theme the candidate picked. PDF in the Studio is print-based, so it is not used for automatic sending.

## 9. Checks that were run

* Resume Studio backend tests: 64 passed (unchanged code).
* Resume Studio frontend: `tsc` and `eslint` clean.
* Website: `npm run build` passes.
* Full journey tested in a browser: job page -> Apply -> Build my resume -> Studio signup -> login -> blank resume -> Send application -> both emails created (resume `.docx` attached).
* Run the main checks again any time: `npm run check`.
