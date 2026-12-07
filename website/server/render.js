// Tiny template engine for the email templates.
//   {{name}}    -> value is HTML-escaped (SAFE: a visitor cannot inject HTML into your email)
//   {{{html}}}  -> inserted as it is (only use for HTML that WE wrote, never for visitor text)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates')

export const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// ONE pass over the template, so text typed by a visitor can never be treated as a placeholder.
function fill(template, vars) {
  return template.replace(/\{\{\{\s*(\w+)\s*\}\}\}|\{\{\s*(\w+)\s*\}\}/g, (_m, raw, safe) =>
    raw ? String(vars[raw] ?? '') : escapeHtml(vars[safe]),
  )
}

// Renders templates/<name>.html inside templates/layout.html
export function renderEmail(name, vars) {
  const body = fill(fs.readFileSync(path.join(dir, `${name}.html`), 'utf8'), vars)
  const layout = fill(fs.readFileSync(path.join(dir, 'layout.html'), 'utf8'), vars)
  return layout.replace('%%CONTENT%%', () => body)
}

// "Label: value" table rows for the organization email
export function detailsRows(rows) {
  return rows
    .filter(([, value]) => String(value ?? '').trim() !== '')
    .map(
      ([label, value]) =>
        `<tr><td style="padding:10px 14px;background:#f1f6ff;border-bottom:1px solid #ffffff;width:38%;font-size:13px;color:#5b6475;font-weight:bold;">${escapeHtml(label)}</td>` +
        `<td style="padding:10px 14px;background:#f8faff;border-bottom:1px solid #ffffff;font-size:14px;color:#111111;">${escapeHtml(value)}</td></tr>`,
    )
    .join('')
}
