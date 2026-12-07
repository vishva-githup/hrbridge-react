// HOME PAGE = all sections stacked in the same order as hrbridge.in.
// Each section is ONE file in src/components/home/ named after its heading.
// To reorder or hide a section, move or delete one line below.
//
//   Section heading                                   File
//   ------------------------------------------------  ----------------------------
//   (top of page) Building Exceptional Teams...       Hero.tsx
//   About HR Bridge                                   AboutHRBridge.tsx   (+ RegisterBadge.tsx = the ring)
//   Why Hiring Breaks                                 WhyHiringBreaks.tsx
//   How We Read a Mandate                             HowWeReadMandate.tsx
//   The Hiring Problems We Solve                      HiringProblems.tsx
//   Industry Hiring Is Not One Market                 IndustryHiring.tsx
//   Every Search Has a Different Level of Complexity  SearchComplexity.tsx
//   Our Search Architecture                           SearchArchitecture.tsx
//   Engagement Models                                 EngagementModels.tsx
//   Candidate Evaluation Framework                    CandidateEvaluation.tsx
//   The Market HR Teams Are Hiring Into               HiringMarket.tsx
//   What Working With HR Bridge Looks Like            WorkingWithHRBridge.tsx
//   Beyond Recruitment                                BeyondRecruitment.tsx
//   Frequently Asked Questions                        FAQ.tsx
//   Have a Role That Needs a Better Search Strategy?  SearchStrategyCTA.tsx
import AboutHRBridge from '../components/home/AboutHRBridge'
import BeyondRecruitment from '../components/home/BeyondRecruitment'
import CandidateEvaluation from '../components/home/CandidateEvaluation'
import EngagementModels from '../components/home/EngagementModels'
import FAQ from '../components/home/FAQ'
import Hero from '../components/home/Hero'
import HiringMarket from '../components/home/HiringMarket'
import HiringProblems from '../components/home/HiringProblems'
import HowWeReadMandate from '../components/home/HowWeReadMandate'
import IndustryHiring from '../components/home/IndustryHiring'
import SearchArchitecture from '../components/home/SearchArchitecture'
import SearchComplexity from '../components/home/SearchComplexity'
import SearchStrategyCTA from '../components/home/SearchStrategyCTA'
import WhyHiringBreaks from '../components/home/WhyHiringBreaks'
import WorkingWithHRBridge from '../components/home/WorkingWithHRBridge'

export default function HomePage() {
  return (
    <main>
      <Hero />
      <AboutHRBridge />
      <WhyHiringBreaks />
      <HowWeReadMandate />
      <HiringProblems />
      <IndustryHiring />
      <SearchComplexity />
      <SearchArchitecture />
      <EngagementModels />
      <CandidateEvaluation />
      <HiringMarket />
      <WorkingWithHRBridge />
      <BeyondRecruitment />
      <FAQ />
      <SearchStrategyCTA />
    </main>
  )
}
