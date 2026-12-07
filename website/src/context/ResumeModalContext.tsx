// A tiny "global switch" so ANY button on the site can open the resume popup:
//   const { openResume } = useResume()
//   openResume()                                         -> general resume popup (visitor picks a role)
//   openResume({ title: 'Accountant', code: 'HRB1001' })  -> popup for one job (code + role are filled and locked)
import { createContext, useContext } from 'react'

export interface ResumeJob {
  title: string
  code: string
  description?: string // plain-text job description, handed to the Resume Studio (HR BRIDGE LINK)
}

export interface ResumeContextValue {
  openResume: (job?: ResumeJob) => void
}

export const ResumeContext = createContext<ResumeContextValue>({ openResume: () => {} })
export const useResume = () => useContext(ResumeContext)
