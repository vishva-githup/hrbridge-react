"""Target-company profiles: how famous employers actually read resumes.

Everything here is public, widely published hiring guidance — not insider
information. Google's XYZ formula comes from Laszlo Bock's "Work Rules!";
consulting one-pagers reflect what McKinsey/BCG/Bain themselves tell
applicants (education first, scores included, a single page); banks and
Big-4 firms publish the same conservative one-page guidance; Amazon's
Leadership Principles and STAR bar-raisers are public; federal resumes
follow the public USAJOBS resume builder format.

Each profile carries: the format and theme it pairs with, the rules the
improver enforces for it, and the companies it covers (matched loosely —
"Google" also matches "Google DeepMind").
"""
from __future__ import annotations


class CompanyProfile:
    def __init__(
        self,
        key: str,
        label: str,
        aliases: list[str],
        format_id: str,
        theme_id: str,
        rules: list[str],
        tips: list[str],
    ):
        self.key = key
        self.label = label
        self.aliases = aliases
        self.format_id = format_id
        self.theme_id = theme_id
        self.rules = rules
        self.tips = tips


PROFILES = [
    CompanyProfile(
        key="google",
        label="Google / Alphabet",
        aliases=["google", "alphabet", "deepmind", "youtube"],
        format_id="xyz",
        theme_id="minimal",
        rules=["xyz_bullets", "metrics_everywhere", "no_objective"],
        tips=[
            "Google's own guidance is the XYZ formula: Accomplished [X], as measured by [Y], by doing [Z].",
            "Numbers in nearly every bullet; scope (users, revenue, team size) matters as much as results.",
            "No objective statement — start with impact, not intent.",
        ],
    ),
    CompanyProfile(
        key="consulting",
        label="MBB consulting (McKinsey / BCG / Bain style)",
        aliases=["mckinsey", "bcg", "bain", "consulting", "parthenon", "lek", "oliver wyman", "kearney"],
        format_id="consulting",
        theme_id="professional",
        rules=["education_first", "scores_visible", "one_page", "no_objective"],
        tips=[
            "Consulting resumes put education first, with scores (GPA/CGPA/percentage) on the page.",
            "One page, zero exceptions — recruiters spend under a minute on it.",
            "Bullets read like case outcomes: situation, action, quantified result.",
        ],
    ),
    CompanyProfile(
        key="it_services",
        label="Indian IT services & mass recruiters (TCS / Infosys / Wipro / HCLTech style)",
        aliases=["tcs", "tata consultancy", "infosys", "wipro", "hcl", "hcltech", "tech mahindra", "cognizant", "accenture india", "capgemini india", "it services", "mass recruiter"],
        format_id="harvard",
        theme_id="minimal",
        rules=["keyword_mirror", "skills_first", "scores_visible"],
        tips=[
            "Mass recruiters screen lakhs of applications on Naukri-style portals: exact keyword matches from the JD decide the first cut.",
            "Put a dense skills block near the top and keep one clean chronological history — training and project experience count.",
            "AMCAT / eLitmus / GATE-style test scores and a CGPA or percentage on the page help, especially for freshers.",
        ],
    ),
    CompanyProfile(
        key="india_startup",
        label="Indian startups & product companies (Flipkart / Zerodha style)",
        aliases=["flipkart", "zerodha", "cred", "swiggy", "zomato", "phonepe", "razorpay", "groww", "meesho", "indian startup", "growth-stage"],
        format_id="hybrid",
        theme_id="modern",
        rules=["impact_first", "metrics_everywhere"],
        tips=[
            "Indian product companies hire like global ones: scope, growth numbers and ownership beat tenure.",
            "Lead with impact metrics (users, revenue in Rs. or $, growth %) — early-stage startups especially reward zero-to-one proof.",
        ],
    ),
    CompanyProfile(
        key="india_bfsi_psu",
        label="Indian BFSI, Big-4 India & PSU / government",
        aliases=["sbi", "state bank of india", "bank of india", "hdfc", "icici", "axis bank", "indian bank", "psu", "upsc", "ssc", "ibps", "sarkari", "public sector india"],
        format_id="federal",
        theme_id="professional",
        rules=["keyword_mirror", "detail_heavy", "scores_visible"],
        tips=[
            "BFSI, Big-4 India and PSU hiring runs on eligibility keywords and complete detail: qualifications, percentages, certifications, exact dates.",
            "Keep CA / CS / CFA / FRM / actuarial stages explicit if you hold them — they are hard filters.",
        ],
    ),
    CompanyProfile(
        key="finance",
        label="Banking / Big-4 (Goldman-style)",
        aliases=["goldman", "morgan stanley", "jpmorgan", "jpmc", "citi", "bank", "deloitte", "pwc", "ey ", "kpmg", "finance", "blackrock", "sequoia"],
        format_id="harvard",
        theme_id="professional",
        rules=["one_page", "scores_visible", "conservative", "no_objective"],
        tips=[
            "Banks and Big-4 firms expect a conservative one-pager: GPA visible, no colour experiments.",
            "Internships and deal/engagement experience above everything else.",
        ],
    ),
    CompanyProfile(
        key="amazon",
        label="Amazon",
        aliases=["amazon", "aws"],
        format_id="xyz",
        theme_id="minimal",
        rules=["xyz_bullets", "star_stories", "metrics_everywhere"],
        tips=[
            "Amazon screens against its Leadership Principles — each bullet should evidence one (ownership, bias for action, dive deep).",
            "Bar-raisers expect STAR stories with hard numbers attached.",
        ],
    ),
    CompanyProfile(
        key="startup",
        label="Startups / product-led tech",
        aliases=["startup", "stripe", "airbnb", "instacart", "product-led", "y combinator", "yc-backed"],
        format_id="hybrid",
        theme_id="modern",
        rules=["impact_first", "scope_visible"],
        tips=[
            "Startups read for scope and speed: ship velocity, zero-to-one builds, wearing many hats.",
            "A short skills snapshot on top beats a wall of jobs.",
        ],
    ),
    CompanyProfile(
        key="healthcare",
        label="Healthcare & life sciences",
        aliases=["hospital", "nurse", "nursing", "doctor", "medical", "healthcare", "clinic", "pharma", "pharmaceutical", "biotech", "health system"],
        format_id="harvard",
        theme_id="professional",
        rules=["keyword_mirror", "detail_heavy", "scores_visible"],
        tips=[
            "Clinical hiring runs on credentials and keywords: license, specialty, certifications and systems (EMR) on page one.",
            "Detail the setting (bed count, unit, patient load) — it is how scope is read in this field.",
        ],
    ),
    CompanyProfile(
        key="education",
        label="Schools, colleges & edtech",
        aliases=["teacher", "teaching", "school", "professor", "tutor", "lecturer", "principal", "edtech", "education"],
        format_id="harvard",
        theme_id="professional",
        rules=["keyword_mirror", "scores_visible", "detail_heavy"],
        tips=[
            "Schools and edtech screen on subject, grades taught, board (CBSE/ICSE/State) and outcomes.",
            "Put certifications (B.Ed, TEFL) and board results or pass percentages up front.",
        ],
    ),
    CompanyProfile(
        key="legal",
        label="Law firms & legal",
        aliases=["law firm", "lawyer", "legal", "advocate", "litigation", "counsel", "paralegal", "cyril amarchand", "trilegal", "khaitan", "samvad"],
        format_id="consulting",
        theme_id="professional",
        rules=["one_page", "scores_visible", "keyword_mirror"],
        tips=[
            "Law mirrors consulting: education first, one page, zero ornament.",
            "Matters handled, jurisdictions admitted to, and billable-adjacent outcomes beat adjectives.",
        ],
    ),
    CompanyProfile(
        key="accounting",
        label="Accounting, audit & tax",
        aliases=["chartered accountant", "accountant", "accounting", "bookkeeping", "audit firm", "tally", "cpa firm"],
        format_id="consulting",
        theme_id="professional",
        rules=["one_page", "scores_visible", "keyword_mirror"],
        tips=[
            "Qualifications are the filter: CA / CPA / CMA / ACCA, attempts, and rank if you have one.",
            "Name the exact tools (Tally, GST filing, SAP) — keyword screens are literal here.",
        ],
    ),
    CompanyProfile(
        key="marketing",
        label="Marketing, brand & content",
        aliases=["marketing", "seo", "social media", "content marketing", "brand marketing", "growth marketing", "hubspot", "performance marketing"],
        format_id="hybrid",
        theme_id="modern",
        rules=["metrics_everywhere", "impact_first"],
        tips=[
            "Marketing is judged on numbers: reach, CTR, CAC, ROAS, followers grown.",
            "Link the portfolio, the campaign, the account — proof beats claims in this field.",
        ],
    ),
    CompanyProfile(
        key="sales",
        label="Sales & business development",
        aliases=["sales", "business development", "account executive", "sdr", "bdr", "inside sales", "field sales"],
        format_id="xyz",
        theme_id="bold",
        rules=["metrics_everywhere", "impact_first"],
        tips=[
            "Quota attainment, deal size and ramp time go at the top — this is the most numbers-driven field there is.",
            "Name the segment (SMB/mid-market/enterprise) and motion (inbound/outbound/channel).",
        ],
    ),
    CompanyProfile(
        key="hr",
        label="Human resources & recruiting",
        aliases=["human resources", "hr manager", "hr business partner", "recruiter", "recruiting", "recruitment", "talent acquisition", "people operations", "people team"],
        format_id="harvard",
        theme_id="professional",
        rules=["keyword_mirror", "scores_visible"],
        tips=[
            "HR screens for HRIS tools, labour-law knowledge and hiring scale (roles closed, time-to-fill, retention).",
            "Match the JD's exact terms: sourcing, onboarding, performance, payroll, compliance.",
        ],
    ),
    CompanyProfile(
        key="support",
        label="Customer support & BPO",
        aliases=["bpo", "kpo", "call center", "call centre", "customer support", "customer service", "teleperformance", "concentrix", "sutherland", "technical support"],
        format_id="harvard",
        theme_id="minimal",
        rules=["keyword_mirror", "metrics_everywhere"],
        tips=[
            "Bulk hiring runs on ATS keyword matches plus voice/process filters: name the queues, tools (Zendesk, Freshdesk, Salesforce) and languages.",
            "CSAT, AHT, SLA adherence and volumes handled are the metrics that move you up the pile.",
        ],
    ),
    CompanyProfile(
        key="design",
        label="Design (UX/UI/graphic)",
        aliases=["design", "ux design", "ui design", "product design", "figma", "dribbble", "behance", "graphic design", "fashion design", "interior design"],
        format_id="hybrid",
        theme_id="modern",
        rules=["impact_first"],
        tips=[
            "A portfolio link is mandatory — no portfolio, no interview. Put it in the header, not the footer.",
            "Describe outcomes (conversion lift, usability wins), not just deliverables (wireframes, mockups).",
        ],
    ),
    CompanyProfile(
        key="data",
        label="Data science & analytics",
        aliases=["data science", "data analyst", "data engineer", "machine learning", "analytics", "mu sigma", "fractal", "tiger analytics"],
        format_id="xyz",
        theme_id="modern",
        rules=["xyz_bullets", "metrics_everywhere"],
        tips=[
            "Every bullet wants business impact plus technique: model, data size, lift. Kaggle, GitHub and publications count as proof.",
            "Name the stack exactly (Python, SQL, dbt, Airflow, Tableau) — tools are keywords here.",
        ],
    ),
    CompanyProfile(
        key="core_engineering",
        label="Core engineering (mechanical/civil/electrical)",
        aliases=["mechanical", "civil engineer", "electrical engineer", "larsen", "tata motors", "tata steel", "siemens", "bosch", "core engineering", "manufacturing", "automobile"],
        format_id="harvard",
        theme_id="professional",
        rules=["keyword_mirror", "scores_visible", "detail_heavy"],
        tips=[
            "Core engineering values projects, internships, tools (AutoCAD, SolidWorks, STAAD, PLC) and GATE/PSU scores.",
            "Detail the plant, capacity, and standards (ISO, ASME, IS codes) — domain nouns are the keywords.",
        ],
    ),
    CompanyProfile(
        key="hospitality_retail",
        label="Hospitality & retail",
        aliases=["hotel", "marriott", "taj hotels", "retail", "dmart", "reliance retail", "restaurant", "hospitality", "starbucks", "resort"],
        format_id="harvard",
        theme_id="minimal",
        rules=["keyword_mirror", "impact_first"],
        tips=[
            "Properties and chains hire on role keywords plus service metrics: covers, occupancy, upsell, mystery-audit scores.",
            "Customer-facing polish matters — keep it to one clean page.",
        ],
    ),
    CompanyProfile(
        key="federal",
        label="Government / public sector (USAJOBS style)",
        aliases=["government", "federal", "usajobs", "public sector", "civil service"],
        format_id="federal",
        theme_id="minimal",
        rules=["keyword_mirror", "detail_heavy"],
        tips=[
            "Federal hiring is keyword matching against the questionnaire — mirror the posting's exact terms.",
            "Unlike the private sector, detail wins: duties, hours per week, supervisor context.",
        ],
    ),
]

GENERIC = CompanyProfile(
    key="generic",
    label="General private sector",
    aliases=[],
    format_id="hybrid",
    theme_id="modern",
    rules=[],
    tips=["No company-specific playbook matched — the hybrid format plus your industry theme is the safe default."],
)


def match_company(name: str | None) -> CompanyProfile:
    """Loose match, most-specific-alias wins.

    "State Bank of India" contains "bank" but matches the longer "state
    bank of india" alias — the longer the matched alias, the more specific
    the profile. Falls back to the generic profile.
    """
    needle = (name or "").strip().lower()
    if not needle:
        return GENERIC
    best: CompanyProfile | None = None
    best_len = -1
    for profile in PROFILES:
        for alias in profile.aliases:
            if (alias in needle or needle in alias) and len(alias) > best_len:
                best, best_len = profile, len(alias)
    return best if best is not None else GENERIC


def known_companies() -> list[dict[str, str]]:
    return [{"key": p.key, "label": p.label} for p in PROFILES]
