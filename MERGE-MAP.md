# MERGE MAP: exactly what was added or changed

Search for **`HR BRIDGE LINK`** in any editor to jump to every joining spot.
Everything not listed here is **exactly as it was** in the two original projects.

Legend: **NEW** = file added by the merge. **CHANGED** = original file with a few marked lines added.

---------------------------------------------------------------------------

## PART 1: `website/`   (original: hrbridge-react.zip)

### NEW files (2)
| File | Lines | What it does |
|---|---|---|
| `src/hrbridge-link/studioConfig.ts` | 47 | Knows the Studio address. Builds the link `…/apply?role=..&code=..&jd=..&back=..`. Turns a job into the plain-text description the Studio scores against. |
| `src/hrbridge-link/StudioChoice.tsx` | 46 | The first screen of the Apply popup: **Build my resume** or **I already have a resume**. |

### CHANGED files (small, marked `HR BRIDGE LINK`)
| File | Added | What changed |
|---|---|---|
| `src/components/jobs/ApplyModal.tsx` | +19 | New first step `choose` (shows StudioChoice) and a "Other ways to apply" back link. The original upload form below it is untouched. |
| `src/context/ResumeModalContext.tsx` | +1 | The job object can carry a `description`. |
| `src/pages/JobDetailPage.tsx` | +3 -1 | Passes the job description to the popup. |
| `src/styles/desktop.css` | +18 | New section **RESUME STUDIO LINK** at the end (choice cards). |
| `src/styles/tablet.css` | +3 | Same section, tablet. |
| `src/styles/mobile.css` | +4 | Same section, phone (cards stack). |
| `server/index.js` | +6 | `/api/apply` also accepts `source`, `atsScore`, `formatName`. |
| `server/mailer.js` | +14 -2 | Adds "Application source / ATS score / Resume format" rows and the Studio note / badge to the emails. |
| `server/templates/application-thankyou.html` | +3 | One line: "Your resume was built with the Resume Studio…". Empty for normal uploads. |
| `server/templates/application-notify.html` | +2 | Yellow badge "BUILT WITH RESUME STUDIO · ATS 82/100". Empty for normal uploads. |
| `.env.example` | +4 | `VITE_STUDIO_URL`. |

---------------------------------------------------------------------------

## PART 2: `resume-studio/`   (original: resume-builder-main_1.zip)

### NEW files (6)
| File | Lines | What it does |
|---|---|---|
| `frontend/app/apply/page.tsx` | 198 | **New page `/apply`**, the doorway. Remembers the job, forces signup/login if needed, offers *blank / upload / continue*, loads the job description, opens the editor. |
| `frontend/components/hrbridge-link/ApplyBar.tsx` | 101 | The "Applying to HR Bridge: <job>" bar with **Send application**. Hidden when not applying. |
| `frontend/components/hrbridge-link/SendApplicationPanel.tsx` | 229 | The popup that collects details, exports the resume as `.docx` and sends it. |
| `frontend/lib/hrbridge-link/context.ts` | 74 | Remembers the job in the browser. Only allows "Back" links to the website. |
| `frontend/lib/hrbridge-link/client.ts` | 61 | Sends the application to `/hrbridge-api/apply`. |
| `frontend/.env.local.example` | 10 | `NEXT_PUBLIC_HRBRIDGE_SITE_URL`, `HRBRIDGE_MAIL_API`. |

### CHANGED files (3, marked `HR BRIDGE LINK`)
| File | Added | What changed |
|---|---|---|
| `frontend/app/editor/page.tsx` | +15 | Imports `ApplyBar` and shows it under the page header. |
| `frontend/app/builder/page.tsx` | +10 | Same bar on the Format gallery page. |
| `frontend/next.config.ts` | +3 | One rewrite: `/hrbridge-api/*` -> website mail server. |

### NOT changed
The whole **backend** (`resume-studio/backend/`), the database, the docs, every other Studio page and component.

---------------------------------------------------------------------------

## ROOT (new, joins everything)
| File | What it does |
|---|---|
| `README.md` | Start here. |
| `MERGE-MAP.md` | This file. |
| `package.json` | Commands: `npm run setup`, `npm run dev`, `npm run check`. |
| `scripts/setup.mjs` | One-time install of both parts (works on Windows, Mac, Linux). |
| `scripts/dev-all.mjs` | Starts the website, mail server, Studio screens, Studio API and the database together. |
| `start-all.bat` | Windows double-click launcher. |
| `.gitignore` | Keeps `node_modules`, `.env`, build folders out of Git. |

---------------------------------------------------------------------------

## How to UN-merge (go back to two separate projects)
1. Delete the 2 files in `website/src/hrbridge-link/`, and remove the marked blocks in the 11 changed website files above (search `HR BRIDGE LINK`).
2. Delete `resume-studio/frontend/app/apply/`, both `hrbridge-link` folders in the Studio, and the marked lines in `editor/page.tsx`, `builder/page.tsx`, `next.config.ts`.
3. Each folder (`website/`, `resume-studio/`) then runs on its own, as before.
