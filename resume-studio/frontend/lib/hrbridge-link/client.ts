/* =====================================================================
   HR BRIDGE LINK  (merge glue)          Belongs to: PART 2 - Resume Studio
   ---------------------------------------------------------------------
   WHAT THIS FILE DOES
   Sends the finished application (form fields + the resume .docx file)
   to the HR Bridge website's mail server, which then emails:
     1) a thank-you mail to the candidate
     2) the application (with resume attached) to the HR Bridge team

   The browser calls  /hrbridge-api/apply  on THIS Studio. next.config.ts
   forwards it to the website's mail server (default http://127.0.0.1:5000).
   So there is no CORS setup and no extra address to remember.
   ===================================================================== */

export interface ApplicationFields {
  name: string;
  email: string;
  phone: string;
  experience: string;
  noticePeriod: string;
  currentCtc: string;
  expectedCtc: string;
  jobRole: string;
  jobCode: string;
  atsScore: number | null; // the Studio's ATS score for this resume + job (shown to the HR team)
  formatName: string; // e.g. "HRBridge Corporate"
}

export interface SendResult {
  ok: boolean;
  message: string;
}

export async function sendApplication(fields: ApplicationFields, resumeFile: File): Promise<SendResult> {
  const form = new FormData();
  form.append("name", fields.name);
  form.append("email", fields.email);
  form.append("phone", fields.phone);
  form.append("experience", fields.experience);
  form.append("noticePeriod", fields.noticePeriod);
  form.append("currentCtc", fields.currentCtc);
  form.append("expectedCtc", fields.expectedCtc);
  form.append("jobRole", fields.jobRole);
  form.append("jobCode", fields.jobCode);
  form.append("source", "resume-studio"); // tells the website server this came from the Studio
  if (fields.atsScore !== null) form.append("atsScore", String(fields.atsScore));
  form.append("formatName", fields.formatName);
  form.append("resume", resumeFile);

  try {
    const response = await fetch("/hrbridge-api/apply", { method: "POST", body: form });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
    if (response.ok && data?.ok) return { ok: true, message: data.message ?? "Application received." };
    return { ok: false, message: data?.message ?? "The application could not be sent. Please try again." };
  } catch {
    return {
      ok: false,
      message: "Could not reach the HR Bridge mail server. Check that it is running, then try again.",
    };
  }
}
