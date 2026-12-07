// Sends the emails. Two modes:
//   SMTP_HOST filled  -> real emails are sent
//   SMTP_HOST empty   -> PREVIEW MODE: each email is saved in server/outbox/ as an .html file
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'
import { detailsRows, renderEmail } from './render.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const outbox = path.join(here, 'outbox')
const logo = { filename: 'logo.jpg', path: path.join(here, 'assets', 'logo.jpg'), cid: 'hrbridge-logo' }

const env = () => process.env
const clean = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim() // stops email-header injection
const orgList = () => (env().ORG_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean)
const now = () => new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

let transporter = null
function getTransporter() {
  if (!env().SMTP_HOST) return null
  transporter ??= nodemailer.createTransport({
    host: env().SMTP_HOST,
    port: Number(env().SMTP_PORT || 587),
    secure: Number(env().SMTP_PORT) === 465,
    auth: env().SMTP_USER ? { user: env().SMTP_USER, pass: env().SMTP_PASS } : undefined,
  })
  return transporter
}

async function deliver(mail) {
  const t = getTransporter()
  if (t) return t.sendMail(mail)
  // ---- preview mode ----
  fs.mkdirSync(outbox, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safe = clean(mail.to).replace(/[^a-z0-9@.]+/gi, '_').slice(0, 40)
  const base = path.join(outbox, `${stamp}__${safe}`)
  // show the logo inside the saved preview (the real email uses an attached image)
  const logoData = `data:image/jpeg;base64,${fs.readFileSync(logo.path).toString('base64')}`
  fs.writeFileSync(`${base}.html`, mail.html.replace('cid:hrbridge-logo', logoData))
  fs.writeFileSync(`${base}.txt`, `TO: ${mail.to}\nREPLY-TO: ${mail.replyTo || '-'}\nSUBJECT: ${mail.subject}\nATTACHMENTS: ${(mail.attachments || []).map((a) => a.filename).join(', ') || '-'}\n`)
  console.log(`[mail:preview] "${mail.subject}" -> ${mail.to}  (saved: ${path.relative(process.cwd(), base)}.html)`)
  return { preview: true }
}

function common() {
  return {
    siteUrl: env().SITE_URL || 'https://hrbridge.in',
    sitePhone: env().SITE_PHONE || '',
    orgEmail: orgList()[0] || '',
    year: String(new Date().getFullYear()),
    submittedAt: now(),
  }
}

// ---------------- JOB APPLICATION (job page + floating resume button) ----------------
export async function sendApplicationEmails(d, file) {
  const jobTitle = clean(d.jobRole) || 'General Application'
  const jobCode = clean(d.jobCode)
  // HR BRIDGE LINK (merge): resumes built in the Resume Studio get a small note / badge in the emails.
  const fromStudio = d.source === 'resume-studio'
  const studioNote = fromStudio
    ? '<p style="margin:0 0 18px 0;font-size:14px;line-height:1.7;color:#222222;">Your resume was built with the <b style="color:#0249ac;">HR Bridge Resume Studio</b>' + (d.atsScore ? ` and scored <b>${d.atsScore}/100</b> against this job` : '') + '.</p>'
    : ''
  const sourceBadge = fromStudio
    ? '<p style="margin:0 0 16px 0;"><span style="display:inline-block;background:#ffd929;color:#0249ac;font-size:12px;font-weight:bold;letter-spacing:.5px;padding:5px 12px;border-radius:999px;">BUILT WITH RESUME STUDIO' + (d.atsScore ? ` &middot; ATS ${d.atsScore}/100` : '') + '</span></p>'
    : ''
  const vars = { ...common(), ...d, jobTitle, jobCode, jobLine: jobCode ? `${jobTitle} (${jobCode})` : jobTitle, studioNote, sourceBadge }
  const attachment = file ? [{ filename: file.originalname, content: file.buffer }] : []

  // 1) Thank-you email to the CANDIDATE
  await deliver({
    from: env().MAIL_FROM, to: clean(d.email),
    subject: `Thank you for applying – ${jobTitle} | HR Bridge`,
    html: renderEmail('application-thankyou', { ...vars, subject: 'Thank you for applying' }),
    attachments: [logo],
  })

  // 2) Notification email to the ORGANIZATION (with the resume attached)
  await deliver({
    from: env().MAIL_FROM, to: orgList().join(', '), replyTo: clean(d.email),
    subject: `New Job Application: ${jobTitle}${jobCode ? ` (${jobCode})` : ''} – ${clean(d.name)}`,
    html: renderEmail('application-notify', {
      ...vars, subject: 'New job application',
      detailsTable: detailsRows([
        ['Job role', jobTitle], ['Job code', jobCode], ['Full name', d.name], ['Email', d.email], ['Mobile number', d.phone],
        ['Experience', d.experience], ['Notice period (months)', d.noticePeriod], ['Current CTC', d.currentCtc],
        ['Expected CTC', d.expectedCtc], ['Resume', file ? file.originalname : 'Not attached'],
        // HR BRIDGE LINK (merge): only filled when the application came from the Resume Studio
        ['Application source', fromStudio ? 'HR Bridge Resume Studio' : 'Website upload form'],
        ['ATS score for this job', d.atsScore ? `${d.atsScore} / 100` : ''], ['Resume format', fromStudio ? d.formatName : ''],
        ['Submitted on', vars.submittedAt],
      ]),
    }),
    attachments: [logo, ...attachment],
  })
}

// ---------------- ENQUIRY (home page "Send Message" form) ----------------
export async function sendEnquiryEmails(d) {
  const vars = { ...common(), ...d, kind: d.type === 'candidate' ? 'Candidate' : 'Recruiter' }

  await deliver({
    from: env().MAIL_FROM, to: clean(d.email),
    subject: 'Thank you for contacting HR Bridge',
    html: renderEmail('enquiry-thankyou', { ...vars, subject: 'Thank you for contacting us' }),
    attachments: [logo],
  })

  await deliver({
    from: env().MAIL_FROM, to: orgList().join(', '), replyTo: clean(d.email),
    subject: `New ${vars.kind} Enquiry – ${clean(d.name)}`,
    html: renderEmail('enquiry-notify', {
      ...vars, subject: 'New enquiry',
      detailsTable: detailsRows([
        ['Enquiry type', vars.kind], ['Full name', d.name], ['Email', d.email], ['Phone', d.phone],
        ['Company', d.company], ['Message', d.message], ['Submitted on', vars.submittedAt],
      ]),
    }),
    attachments: [logo],
  })
}
