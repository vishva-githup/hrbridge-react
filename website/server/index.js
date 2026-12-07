// MAIL SERVER: receives the website forms and sends the emails.
//   POST /api/apply    job application / resume (with file)
//   POST /api/enquiry  home page "Send Message" form
// Run:  npm run server     (or  npm run dev:all  to run website + server together)
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import multer from 'multer'
import { sendApplicationEmails, sendEnquiryEmails } from './mailer.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const app = express()
app.set('trust proxy', 1)
app.use(cors({ origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true }))
app.use(express.json({ limit: '100kb' }))

// ---------- helpers ----------
const MAX_MB = 5
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.(pdf|docx?)$/i.test(file.originalname)),
})
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max)
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
const isPhone = (v) => /^[+\d][\d\s-]{8,17}$/.test(v)
// HR BRIDGE LINK (merge): the Studio's ATS score, kept only if it is a number from 0 to 100
const atsScore = (v) => (Number.isFinite(Number(v)) && v !== '' && Number(v) >= 0 && Number(v) <= 100 ? String(Math.round(Number(v))) : '')

// very small rate limit: 10 submissions / 15 minutes / visitor
const hits = new Map()
function rateLimit(req, res, next) {
  const key = req.ip
  const recent = (hits.get(key) || []).filter((t) => Date.now() - t < 15 * 60 * 1000)
  if (recent.length >= 10) return res.status(429).json({ ok: false, message: 'Too many requests. Please try again in a few minutes.' })
  hits.set(key, [...recent, Date.now()])
  next()
}

// ---------- routes ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, mode: process.env.SMTP_HOST ? 'smtp' : 'preview' }))

app.post('/api/apply', rateLimit, (req, res) => {
  upload.single('resume')(req, res, async (err) => {
    try {
      if (err) return res.status(400).json({ ok: false, message: err.code === 'LIMIT_FILE_SIZE' ? `Resume must be under ${MAX_MB}MB.` : 'Could not read the file.' })
      const b = req.body
      if (b.botcheck) return res.json({ ok: true }) // hidden field filled = a robot. Pretend success.

      const data = {
        name: text(b.name, 100), email: text(b.email, 150).toLowerCase(), phone: text(b.phone, 20),
        experience: text(b.experience, 40), noticePeriod: text(b.noticePeriod, 40), currentCtc: text(b.currentCtc, 40),
        expectedCtc: text(b.expectedCtc, 40), jobRole: text(b.jobRole, 150), jobCode: text(b.jobCode, 40),
        // HR BRIDGE LINK (merge): extra details when the resume was built in the Resume Studio (PART 2)
        source: b.source === 'resume-studio' ? 'resume-studio' : 'website',
        atsScore: atsScore(b.atsScore),
        formatName: text(b.formatName, 80),
      }
      if (!data.name) return res.status(400).json({ ok: false, message: 'Please enter your full name.' })
      if (!isEmail(data.email)) return res.status(400).json({ ok: false, message: 'Please enter a valid email address.' })
      if (!isPhone(data.phone)) return res.status(400).json({ ok: false, message: 'Please enter a valid mobile number.' })
      if (!req.file) return res.status(400).json({ ok: false, message: 'Please upload your resume (PDF, DOC or DOCX, max 5MB).' })

      await sendApplicationEmails(data, req.file)
      res.json({ ok: true, message: 'Application received.' })
    } catch (e) {
      console.error('[apply] failed:', e)
      res.status(500).json({ ok: false, message: 'Sorry, we could not send your application. Please try again.' })
    }
  })
})

app.post('/api/enquiry', rateLimit, async (req, res) => {
  try {
    const b = req.body
    if (b.botcheck) return res.json({ ok: true })
    const data = {
      type: b.type === 'candidate' ? 'candidate' : 'recruiter', name: text(b.name, 100), email: text(b.email, 150).toLowerCase(),
      phone: text(b.phone, 20), company: text(b.company, 120), message: text(b.message, 2000),
    }
    if (!data.name) return res.status(400).json({ ok: false, message: 'Please enter your full name.' })
    if (!isEmail(data.email)) return res.status(400).json({ ok: false, message: 'Please enter a valid email address.' })
    if (!isPhone(data.phone)) return res.status(400).json({ ok: false, message: 'Please enter a valid phone number.' })
    await sendEnquiryEmails(data)
    res.json({ ok: true, message: 'Message received.' })
  } catch (e) {
    console.error('[enquiry] failed:', e)
    res.status(500).json({ ok: false, message: 'Sorry, we could not send your message. Please try again.' })
  }
})

// ---------- production: also serve the built website (npm run build first) ----------
const dist = path.join(here, '..', 'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.use((req, res, next) => (req.path.startsWith('/api') ? next() : res.sendFile(path.join(dist, 'index.html'))))
}

const port = Number(process.env.PORT || 5000)
app.listen(port, () => {
  console.log(`HR Bridge mail server running on http://localhost:${port}`)
  console.log(process.env.SMTP_HOST ? `Email mode: SMTP (${process.env.SMTP_HOST})` : 'Email mode: PREVIEW (emails are saved in server/outbox/). Add SMTP details in .env to send real emails.')
  console.log(`Organization email: ${process.env.ORG_EMAIL || '(ORG_EMAIL is empty! set it in .env)'}`)
})
