// Sends the website forms to the mail server (server/index.js).
// In development Vite forwards "/api/..." to http://localhost:5000 (see vite.config.ts).
// If your website and server are on different addresses, set  VITE_API_URL=https://your-server.com  in .env
const BASE = import.meta.env.VITE_API_URL ?? ''

export interface ApiResult {
  ok: boolean
  message: string
}

async function post(path: string, body: FormData | object): Promise<ApiResult> {
  try {
    const isForm = body instanceof FormData
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      body: isForm ? body : JSON.stringify(body),
      headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    })
    const data = (await res.json().catch(() => null)) as Partial<ApiResult> | null
    return { ok: res.ok && !!data?.ok, message: data?.message ?? (res.ok ? 'Done.' : 'Something went wrong. Please try again.') }
  } catch {
    return { ok: false, message: 'Could not reach the server. Please check your internet and try again.' }
  }
}

/** Job application / resume (FormData because it contains the resume file) */
export const submitApplication = (data: FormData) => post('/api/apply', data)

/** Home page "Send Message" form */
export const submitEnquiry = (data: Record<string, string>) => post('/api/enquiry', data)
