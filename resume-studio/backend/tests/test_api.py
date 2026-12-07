"""Backend contract: parsing, ATS scoring, improvement, formats."""
import pytest
from fastapi.testclient import TestClient

from app.ats import score_ats, verdict_for
from app.improve import build_improvements
from app.main import app
from app.models import Resume
from app.parsers import parse_resume_text
from app.templates_catalog import recommend

client = TestClient(app)

_SUITE_EMAIL = "suite-runner@example.com"
_SUITE_PASSWORD = "correct-horse-9"


def _suite_token() -> str:
    """One shared account for the suite (not testuser-*, so per-test
    cleanup never deletes it mid-run). Signup is idempotent."""
    login = client.post("/api/auth/login", json={"email": _SUITE_EMAIL, "password": _SUITE_PASSWORD})
    if login.status_code == 200:
        return str(login.json()["token"])
    signup = client.post("/api/auth/signup", json={
        "name": "Suite Runner", "email": _SUITE_EMAIL, "password": _SUITE_PASSWORD,
    })
    assert signup.status_code == 200, signup.text
    return str(signup.json()["token"])


@pytest.fixture(autouse=True)
def _authenticate_all_requests(monkeypatch):
    """The API gates everything behind sign-in; tests ride as the suite
    user unless they pass an explicit Authorization header (empty for
    the anonymous-access tests)."""
    token = _suite_token()
    original_request = client.request

    def authed_request(method, url, **kwargs):
        headers = dict(kwargs.pop("headers", None) or {})
        headers.setdefault("Authorization", f"Bearer {token}")
        return original_request(method, url, headers=headers, **kwargs)

    monkeypatch.setattr(client, "request", authed_request)


ANON = {"Authorization": ""}

SAMPLE = """Asha Sharma
asha.sharma@email.com · +91 90000 00001 · Pune, Maharashtra

SUMMARY
Product analyst with 4 years in fintech. Skilled in SQL, Python and stakeholder management.

EXPERIENCE
Product Analyst at PayQ — 2021 to present
• Led migration of reporting to dbt, cutting refresh time 60%
• Built dashboards used by 40+ stakeholders
• Responsible for sprint planning

SKILLS
SQL, Python, dbt, Tableau, stakeholder management, Agile

EDUCATION
B.Com, Pune University (2019)
"""

JD = """Senior Product Analyst, fintech. Must have: SQL, Python, dbt,
stakeholder management, A/B testing. 4+ years. Agile team."""


def sample_resume() -> Resume:
    return parse_resume_text(SAMPLE)


def test_parse_finds_contact_and_sections():
    resume = sample_resume()
    assert resume.email == "asha.sharma@email.com"
    assert "90000" in resume.phone
    assert resume.name == "Asha Sharma"
    assert resume.location == "Pune, Maharashtra"
    assert set(resume.sections_found) >= {"summary", "experience", "skills", "education"}
    assert "SQL" in resume.skills
    assert resume.experience[0].title.startswith("Product Analyst")


def test_parse_docx_bytes():
    from io import BytesIO

    from docx import Document

    doc = Document()
    for line in SAMPLE.splitlines():
        doc.add_paragraph(line)
    buf = BytesIO()
    doc.save(buf)
    files = {"file": ("resume.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")}
    response = client.post("/api/resumes/upload", files=files)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["resume"]["email"] == "asha.sharma@email.com"
    assert body["resume"]["experience"][0]["bullets"]


def test_upload_rejects_legacy_doc():
    response = client.post("/api/resumes/upload", files={"file": ("old.doc", b"junk", "application/msword")})
    assert response.status_code == 422


def test_verdict_boundaries():
    # The ladder the whole studio keys off: 75+ strong, 50+ fair, else needs_work.
    # (A boundary mutation here — e.g. 75 -> 750 — must turn this red.)
    assert verdict_for(100) == "strong"
    assert verdict_for(75) == "strong"
    assert verdict_for(74) == "fair"
    assert verdict_for(50) == "fair"
    assert verdict_for(49) == "needs_work"
    assert verdict_for(0) == "needs_work"


def test_ats_scores_and_names_gaps():
    resume = sample_resume()
    result = score_ats(resume, JD)
    assert 0 <= result.score <= 100
    assert result.verdict in ("strong", "fair", "needs_work")
    assert {d.key for d in result.dimensions} == {"keywords", "skills", "sections", "experience", "impact", "format", "voice"}
    assert sum(d.weight for d in result.dimensions) == 100
    # "A/B testing" is in the JD but not the resume.
    assert any("a/b" in kw or "testing" in kw for kw in result.missing_keywords)
    assert "SQL" in result.matched_skills or "sql" in [k.lower() for k in result.matched_keywords]


def test_ats_empty_jd_scores_zero_keywords_not_crash():
    resume = sample_resume()
    result = score_ats(resume, "")
    assert result.score >= 0


def test_ats_voice_dimension_tracks_fingerprints():
    from app.ai_writing import check_ai_writing

    vague = sample_resume()
    vague.summary = "Passionate self-starter unlocking synergy across various dynamic teams."
    vague.experience[0].bullets = ["Responsible for various tasks across multiple teams."]
    vague_voice = {d.key: d for d in score_ats(vague, JD).dimensions}["voice"]
    assert vague_voice.score < 100, vague_voice.detail
    assert "1 of 1" in vague_voice.detail or "2 of 2" in vague_voice.detail, vague_voice.detail

    concrete = sample_resume()
    human_voice = {d.key: d for d in score_ats(concrete, JD).dimensions}["voice"]
    assert human_voice.score >= vague_voice.score
    assert check_ai_writing(concrete)["band"] in ("reads_human", "mixed")


def test_improve_flags_weak_bullet_and_missing_keyword():
    resume = sample_resume()
    scored = score_ats(resume, JD)
    plan = build_improvements(resume, JD, scored.missing_keywords)
    areas = [s.area for s in plan.suggestions]
    assert "Keywords" in areas
    assert any("Responsible for sprint planning" in s.what or "Bullets" == s.area for s in plan.suggestions)
    assert plan.quick_wins


def test_recommend_format_and_theme():
    resume = sample_resume()
    rec = recommend(resume, JD)
    assert rec.format_id in ("harvard", "xyz", "consulting", "hybrid", "federal", "bridge", "beacon", "meridian")
    assert rec.theme_id in ("professional", "modern", "minimal", "bold", "hrbridge", "bridge_blue", "gold_partner")
    assert rec.reasons


def test_score_endpoint_roundtrip():
    resume = sample_resume()
    response = client.post("/api/ats/score", json={"resume": resume.model_dump(), "job_description": JD})
    assert response.status_code == 200, response.text
    assert response.json()["score"] >= 0


def test_improve_endpoint_roundtrip():
    resume = sample_resume()
    response = client.post("/api/improve", json={"resume": resume.model_dump(), "job_description": JD})
    assert response.status_code == 200, response.text
    assert len(response.json()["suggestions"]) > 0


def test_formats_themes_and_render():
    from app.templates_catalog import FORMATS

    formats = client.get("/api/formats").json()["formats"]
    assert len(formats) == len(FORMATS)
    by_id = {f["id"]: f for f in formats}
    assert by_id["cascade"]["layout"] == "sidebar"
    assert by_id["cascade"]["ats_safe"] is False
    assert by_id["sydney"]["layout"] == "banner"
    assert by_id["sydney"]["ats_safe"] is True
    assert by_id["stanford"]["ats_safe"] is True
    assert by_id["vertex"]["ats_safe"] is False
    assert by_id["bridge"]["ats_safe"] is True
    assert by_id["beacon"]["layout"] == "banner"
    assert len(client.get("/api/themes").json()["themes"]) == 16
    resume = sample_resume()
    rendered = client.post("/api/render", json={"resume": resume.model_dump(), "format_id": "harvard", "theme_id": "minimal"})
    assert rendered.status_code == 200
    assert "Asha Sharma" in rendered.json()["html"]
    assert "B.Com" in rendered.json()["html"]
    docx = client.post("/api/export-docx", json={"resume": resume.model_dump(), "format_id": "xyz", "theme_id": "modern"})
    assert docx.status_code == 200
    assert docx.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert len(docx.content) > 5000


def test_page_sizes_and_hidden_sections():
    sizes = client.get("/api/page-sizes").json()["page_sizes"]
    by_id = {s["id"]: s for s in sizes}
    assert set(by_id) == {"A4", "Letter", "Legal", "A3"}
    assert by_id["A3"]["area_factor"] == 2.0
    assert by_id["A4"]["area_factor"] == 1.0

    resume = sample_resume()
    a4 = client.post("/api/render", json={"resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge", "page_size": "A4"})
    assert a4.status_code == 200, a4.text
    assert a4.json()["page_size"] == "A4"
    assert "max-width:800px" in a4.json()["html"]
    assert "@page { size: A4;" in a4.json()["html"]
    a3 = client.post("/api/render", json={"resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge", "page_size": "A3"})
    assert a3.status_code == 200, a3.text
    assert "max-width:1120px" in a3.json()["html"]

    bad = client.post("/api/render", json={"resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge", "page_size": "B5"})
    assert bad.status_code == 422
    bad_section = client.post("/api/render", json={
        "resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge", "hidden_sections": ["nope"],
    })
    assert bad_section.status_code == 422

    hidden = client.post("/api/render", json={
        "resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge",
        "hidden_sections": ["skills"],
    })
    assert hidden.status_code == 200, hidden.text
    assert hidden.json()["hidden_sections"] == ["skills"]
    assert ">Skills</h2>" not in hidden.json()["html"]
    assert "B.Com" in hidden.json()["html"]

    legal = client.post("/api/export-docx", json={"resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge", "page_size": "Legal"})
    assert legal.status_code == 200, legal.text
    from io import BytesIO

    from docx import Document

    section = Document(BytesIO(legal.content)).sections[0]
    assert round(section.page_width.mm, 1) == 215.9
    assert round(section.page_height.mm, 1) == 355.6

    fit_a4 = client.post("/api/fit-to-pages", json={"resume": resume.model_dump(), "job_description": JD, "target_pages": 1})
    fit_a3 = client.post("/api/fit-to-pages", json={
        "resume": resume.model_dump(), "job_description": JD, "target_pages": 1, "page_size": "A3",
    })
    assert fit_a4.status_code == 200 and fit_a3.status_code == 200
    assert fit_a3.json()["budget_chars"] == 2 * fit_a4.json()["budget_chars"]
    fit_hidden = client.post("/api/fit-to-pages", json={
        "resume": resume.model_dump(), "job_description": JD, "target_pages": 1, "hidden_sections": ["skills"],
    })
    assert fit_hidden.status_code == 200, fit_hidden.text
    assert fit_hidden.json()["resume"]["skills"] == []


def test_every_layout_renders_and_differs():
    from app.render import render_html

    resume = sample_resume()
    outs = {}
    for format_id in ["harvard", "sydney", "geneva", "oxford", "cascade", "enfold", "consulting", "hybrid", "federal", "xyz",
                      "stanford", "mit", "faang", "banking", "startup", "executive", "compact", "elegant", "vertex", "primo",
                      "bridge", "boardroom", "beacon", "meridian", "cornerstone", "pulse"]:
        html = render_html(resume, format_id, "minimal")
        assert "Asha Sharma" in html, format_id
        outs[format_id] = html
    # Layouts must actually differ, not just relabel the same page.
    assert outs["cascade"] != outs["harvard"]
    assert outs["enfold"] != outs["cascade"]
    assert outs["oxford"] != outs["sydney"]
    assert outs["geneva"] != outs["harvard"]


def test_portfolio_links_are_parsed():
    from app.parsers import parse_resume_text

    resume = parse_resume_text(
        "Asha Sharma\nasha@example.com\n+91 90000 00001\n"
        "linkedin.com/in/asha-sharma\nhttps://asha-sharma-portfolio.vercel.app\n"
        "\nSUMMARY\nProduct analyst.\n\nSKILLS\nSQL\n"
    )
    assert resume.linkedin == "linkedin.com/in/asha-sharma"
    assert "vercel.app" in resume.website
    # Email domains are not portfolios.
    plain = parse_resume_text("Asha Sharma\nasha.sharma@email.com\n+91 90000 00001\n\nSUMMARY\nAnalyst.\n")
    assert plain.website == ""
    assert plain.email == "asha.sharma@email.com"


def test_proof_profiles_are_parsed_and_rendered():
    from app.parsers import parse_resume_text
    from app.render import render_docx, render_html

    resume = parse_resume_text(
        "Asha Sharma\nasha@example.com\n+91 90000 00001\n"
        "github.com/ashadev\nleetcode.com/u/ashadev\nhackerrank.com/profile/ashadev\n"
        "https://asha-dev-portfolio.vercel.app\n"
        "\nSUMMARY\nProduct analyst.\n\nSKILLS\nSQL\n"
    )
    networks = {p.network: p for p in resume.profiles}
    assert networks["GitHub"].handle == "ashadev"
    assert networks["GitHub"].url == "https://github.com/ashadev"
    assert networks["LeetCode"].handle == "ashadev"
    assert networks["HackerRank"].handle == "ashadev"
    # Proof profiles do not leak into the website slot.
    assert "github" not in resume.website and "leetcode" not in resume.website
    assert "vercel.app" in resume.website

    html = render_html(resume, "bridge", "hrbridge")
    # Contact line is icon-only: handles survive in labels + print text, not as visible prose.
    assert 'aria-label="GitHub profile"' in html and 'aria-label="LeetCode profile"' in html
    assert "https://github.com/ashadev" in html
    assert ">GitHub: ashadev<" not in html and "github.com/ashadev<" not in html
    assert "https://github.com/ashadev" in html
    docx = render_docx(resume, "bridge", "hrbridge")
    assert len(docx) > 5000
    md = client.post("/api/export-markdown", json={"resume": resume.model_dump()}).json()["markdown"]
    assert "github.com/ashadev" in md


def test_improve_suggests_proof_links_for_builder_jobs():
    resume = sample_resume()
    assert resume.profiles == []
    body = client.post("/api/improve", json={
        "resume": resume.model_dump(),
        "job_description": "SDE role. Must have GitHub with open-source contributions and a portfolio.",
    })
    assert body.status_code == 200, body.text
    areas = [s["area"] for s in body.json()["suggestions"]]
    assert "Proof links" in areas


def test_recommend_matches_company_playbook():
    resume = sample_resume()
    rec = client.post("/api/recommend", json={"resume": resume.model_dump(), "job_description": JD, "company": "Google", "role": "Product Analyst"}).json()
    assert rec["format_id"] == "xyz"
    assert any("Google" in reason for reason in rec["reasons"])


def test_companies_endpoint_lists_profiles():
    body = client.get("/api/companies").json()
    keys = [c["key"] for c in body["companies"]]
    assert len(keys) >= 20, keys
    for required in ["google", "consulting", "it_services", "healthcare", "education",
                     "legal", "accounting", "marketing", "sales", "hr", "support",
                     "design", "data", "core_engineering", "hospitality_retail",
                     "india_startup", "india_bfsi_psu", "federal"]:
        assert required in keys, required


def test_every_profile_points_at_real_format_and_theme():
    from app import companies as companies_module
    from app.templates_catalog import FORMATS, THEMES

    format_ids = {f.id for f in FORMATS}
    theme_ids = {t.id for t in THEMES}

    for profile in companies_module.PROFILES:
        assert profile.format_id in format_ids, (profile.key, profile.format_id)
        assert profile.theme_id in theme_ids, (profile.key, profile.theme_id)
        assert profile.tips, profile.key


def test_indian_phone_formats_parse():
    from app.parsers import parse_resume_text

    for phone in ["+91 98765 43210", "09876543210", "+91-98765-43210"]:
        resume = parse_resume_text(f"Ravi Kumar\n{phone}\nravi@example.com")
        assert "98765" in resume.phone.replace(" ", ""), phone


def test_match_company_indian_profiles():
    from app.companies import match_company

    assert match_company("TCS").key == "it_services"
    assert match_company("Infosys Limited").key == "it_services"
    assert match_company("Flipkart").key == "india_startup"
    assert match_company("State Bank of India").key == "india_bfsi_psu"
    assert match_company("").key == "generic"


def test_match_company_all_major_fields():
    from app.companies import match_company

    cases = {
        "Apollo Hospitals nurse": "healthcare",
        "Delhi Public School teacher": "education",
        "Cyril Amarchand Mangaldas": "legal",
        "Chartered Accountant fresher": "accounting",
        "Social media manager": "marketing",
        "Inside sales executive": "sales",
        "Tech recruiter": "hr",
        "Teleperformance BPO": "support",
        "UX designer portfolio": "design",
        "Mu Sigma data analyst": "data",
        "Larsen civil site engineer": "core_engineering",
        "Taj Hotels front office": "hospitality_retail",
        "Goldman Sachs analyst": "finance",
        "McKinsey associate": "consulting",
    }
    for text, expected in cases.items():
        assert match_company(text).key == expected, (text, match_company(text).key)


def test_recommend_infosys_uses_harvard_minimal():
    resume = sample_resume()
    rec = client.post("/api/recommend", json={"resume": resume.model_dump(), "job_description": JD, "company": "Infosys", "role": "System Engineer"}).json()
    assert rec["format_id"] == "harvard"
    assert any("Naukri" in reason or "mass recruiter" in reason.lower() for reason in rec["reasons"])


def test_improve_with_company_adds_target_section():
    resume = sample_resume()
    body = client.post("/api/improve", json={"resume": resume.model_dump(), "job_description": JD, "company": "McKinsey"}).json()
    assert body["suggestions"][0]["area"].startswith("Target:")


def test_custom_format_submit_list_upvote_and_render():
    from app.custom_formats import list_public_formats

    recipe = {
        "layout": "classic",
        "order": ["summary", "skills", "experience", "education"],
        "skills_style": "inline",
        "summary_title": "Profile",
        "compact": True,
    }
    # Private by default: no consent, no listing for everybody.
    private = client.post(
        "/api/formats/custom",
        json={"name": "t-private", "best_for": "Test", "description": "d", "recipe": recipe, "public": False},
        headers={"X-Client-Key": "test-owner-1"},
    )
    assert private.status_code == 200, private.text
    assert private.json()["public"] is False
    assert "custom_" in private.json()["id"]

    public = client.post(
        "/api/formats/custom",
        json={"name": "t-public", "best_for": "Test", "description": "d", "recipe": recipe, "public": True},
        headers={"X-Client-Key": "test-owner-1"},
    )
    assert public.status_code == 200, public.text
    public_id = public.json()["id"]

    listed = client.get("/api/formats").json()["formats"]
    assert any(f["id"] == public_id and f.get("community") for f in listed)
    assert not any(f["id"] == private.json()["id"] for f in listed)
    # Owner sees their own private draft.
    own = client.get("/api/formats", headers={"X-Client-Key": "test-owner-1"}).json()["formats"]
    assert any(f["id"] == private.json()["id"] for f in own)

    vote = client.post(f"/api/formats/custom/{public_id}/upvote", headers={"X-Client-Key": "test-voter-1"})
    assert vote.status_code == 200, vote.text
    assert vote.json()["duplicate"] is False
    again = client.post(f"/api/formats/custom/{public_id}/upvote", headers={"X-Client-Key": "test-voter-1"})
    assert again.json()["duplicate"] is True

    resume = sample_resume()
    rendered = client.post(
        "/api/render",
        json={"resume": resume.model_dump(), "format_id": public_id, "theme_id": "minimal"},
    )
    assert rendered.status_code == 200, rendered.text
    assert "Profile" in rendered.json()["html"]
    assert "Asha Sharma" in rendered.json()["html"]

    preview = client.post(
        "/api/render",
        json={"resume": resume.model_dump(), "format_id": "harvard", "theme_id": "minimal", "recipe": recipe},
    )
    assert preview.status_code == 200, preview.text
    assert "Profile" in preview.json()["html"]

    bad = client.post(
        "/api/formats/custom",
        json={"name": "t-bad", "best_for": "", "description": "", "recipe": {"layout": "nope"}, "public": False},
    )
    assert bad.status_code == 422
    assert len(list_public_formats()) >= 1


def test_tailor_apply_clarity_jd_decode():
    resume = sample_resume()
    tailored = client.post(
        "/api/tailor-apply",
        json={"resume": resume.model_dump(), "job_description": JD, "company": "PayQ", "role": "Product Analyst"},
    )
    assert tailored.status_code == 200, tailored.text
    body = tailored.json()
    assert body["changes"]
    assert body["recommendation"]["format_id"]
    # Honesty: proposed skills are only a reorder/respell of the originals.
    import re as _re

    def _canon(skills):
        return sorted(_re.sub(r"[^a-z0-9]", "", s.lower()) for s in skills)

    assert _canon(body["resume"]["skills"]) == _canon(resume.skills)
    empty = client.post("/api/tailor-apply", json={"resume": resume.model_dump(), "job_description": "  "})
    assert empty.status_code == 422

    buzzword_resume = sample_resume()
    buzzword_resume.summary = "Self-starter and hard worker driving synergy across teams."
    buzzword_resume.experience[0].bullets = ["Responsible for synergy and leveraging rockstar ninja outcomes across many different teams and stakeholders over a very long period of time without ever stopping to measure anything at all in any quarter or review cycle"]
    clarity = client.post("/api/clarity", json={"resume": buzzword_resume.model_dump()})
    assert clarity.status_code == 200, clarity.text
    codes = {f["code"] for issue in clarity.json()["issues"] for f in issue["flags"]}
    assert "buzzword" in codes, codes
    assert "long" in codes or "passive" in codes, codes

    decoded = client.post("/api/jd/decode", json={"job_description": JD + " Must have SQL. Plus: Docker. $120k. Remote."})
    assert decoded.status_code == 200, decoded.text
    assert decoded.json()["must_haves"]
    assert decoded.json()["logistics"]["work_mode"] == "remote"
    assert decoded.json()["logistics"]["salary_hint"] != ""
    empty_decode = client.post("/api/jd/decode", json={"job_description": "  "})
    assert empty_decode.status_code == 422


def test_cover_letter_interview_tailor_parser():
    resume = sample_resume()
    payload = {"resume": resume.model_dump(), "job_description": JD, "company": "PayQ", "role": "Product Analyst"}
    cover = client.post("/api/cover-letter", json=payload)
    assert cover.status_code == 200, cover.text
    assert "Product Analyst" in cover.json()["body"]
    prep = client.post("/api/interview-prep", json={"resume": resume.model_dump(), "job_description": JD})
    assert prep.status_code == 200, prep.text
    assert prep.json()["star_stories"]
    assert prep.json()["questions"]
    tailor = client.post("/api/tailor-check", json={"resume": resume.model_dump(), "job_description": JD})
    assert tailor.status_code == 200, tailor.text
    assert tailor.json()["requirements"]
    assert tailor.json()["coverage"] >= 0
    view = client.post("/api/ats/parser-view", json={"resume": resume.model_dump(), "job_description": JD})
    assert view.status_code == 200, view.text
    assert "Asha Sharma" in view.json()["text"] or "SQL" in view.json()["text"]
    empty_tailor = client.post("/api/tailor-check", json={"resume": resume.model_dump(), "job_description": ""})
    assert empty_tailor.status_code == 422


def test_ai_assist_falls_back_without_key():
    resume = sample_resume()
    body = client.post("/api/ai/assist", json={
        "resume": resume.model_dump(), "job_description": JD,
        "task": "review", "provider": "none",
    })
    assert body.status_code == 200, body.text
    data = body.json()
    assert data["mode"] == "rules"
    assert data["fixes"]
    # Providers list shows only what the admin enabled — never key material.
    from app import server_keys

    server_keys.ensure_rows()
    server_keys.set_row("openai", api_key="sk-test-server-key", enabled=True)
    providers = client.get("/api/ai/providers").json()
    assert any(p["id"] == "openai" for p in providers["providers"])
    assert "review" in providers["tasks"]
    openai = next(p for p in providers["providers"] if p["id"] == "openai")
    assert "key_hint" not in openai
    assert "api_key" not in openai
    assert "sk-test" not in str(openai)


def _gemini_native_payload(fixes_text: str):
    import json as jsonlib

    return jsonlib.dumps({
        "candidates": [{"content": {"parts": [{"text": fixes_text}], "role": "model"}}],
    }).encode()


class _FakeResp:
    def __init__(self, payload: bytes):
        self.payload = payload

    def read(self):
        return self.payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def _enable_gemini_server_key(api_key="AIza-server-key", base_url=""):
    from app import db as database
    from app import server_keys

    server_keys.ensure_rows()
    database.execute(
        "UPDATE ai_provider_keys SET api_key = %s, enabled = 1, base_url = %s, updated_at = %s"
        " WHERE provider = %s",
        (api_key, base_url, database.now(), "gemini"),
    )


def test_ai_assist_gemini_native_transport():
    import json as jsonlib
    from unittest.mock import patch

    import app.ai_provider as provider_mod

    _enable_gemini_server_key()
    seen: dict = {}

    def fake_urlopen(req, timeout=None):
        seen["url"] = req.full_url
        seen["headers"] = dict(req.headers)
        seen["body"] = jsonlib.loads(req.data.decode())
        content = '{"fixes": ["tighten the first bullet"], "summary": "S", "bullets": []}'
        return _FakeResp(_gemini_native_payload(content))

    resume = sample_resume()
    with patch("urllib.request.urlopen", side_effect=fake_urlopen):
        out = provider_mod.run_assist(
            resume, JD, task="review", provider="gemini", api_key="AIza-ignored-client-key",
            model="gemini-2.0-flash", base_url="https://generativelanguage.googleapis.com/v1beta",
        )
    assert out["mode"] == "ai"
    assert out["fixes"] == ["tighten the first bullet"]
    assert seen["url"].endswith("/models/gemini-2.0-flash:generateContent")
    assert seen["headers"].get("X-goog-api-key") == "AIza-server-key"
    assert "Authorization" not in seen["headers"]
    assert seen["body"]["generationConfig"]["responseMimeType"] == "application/json"


def test_ai_assist_gemini_openai_compat_passthrough():
    import json as jsonlib
    from unittest.mock import patch

    import app.ai_provider as provider_mod

    seen: dict = {}

    def fake_urlopen(req, timeout=None):
        seen["url"] = req.full_url
        seen["headers"] = dict(req.headers)
        body = jsonlib.dumps({"choices": [{"message": {"content": '{"fixes": ["x"], "summary": "", "bullets": []}'}}]}).encode()
        return _FakeResp(body)

    resume = sample_resume()
    _enable_gemini_server_key(base_url="https://generativelanguage.googleapis.com/v1beta/openai")
    with patch("urllib.request.urlopen", side_effect=fake_urlopen):
        out = provider_mod.run_assist(
            resume, JD, task="review", provider="gemini", api_key="AIza-ignored-client-key",
            model="gemini-2.0-flash",
            base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        )
    assert out["mode"] == "ai"
    assert seen["url"].endswith("/chat/completions")
    assert seen["headers"].get("Authorization") == "Bearer AIza-server-key"


def test_gemini_providers_entry_uses_native_api():
    providers = client.get("/api/ai/providers").json()["providers"]
    gemini = next(p for p in providers if p["id"] == "gemini")
    assert gemini["default_base_url"] == "https://generativelanguage.googleapis.com/v1beta"
    assert gemini["default_model"].startswith("gemini-")


def test_opencode_console_transport_posts_chat_completions():
    import json as jsonlib
    from unittest.mock import patch

    import app.ai_provider as provider_mod
    from app import db as database
    from app import server_keys

    server_keys.ensure_rows()
    database.execute(
        "UPDATE ai_provider_keys SET api_key = %s, enabled = 1, base_url = %s, updated_at = %s"
        " WHERE provider = %s",
        ("oc-test-key", "https://opencode.ai/inference/openai/v1", database.now(), "opencode"),
    )
    seen: dict = {}

    def fake_urlopen(req, timeout=None):
        seen["url"] = req.full_url
        seen["headers"] = dict(req.headers)
        seen["body"] = jsonlib.loads(req.data.decode())
        content = '{"fixes": ["x"], "summary": "", "bullets": []}'
        body = jsonlib.dumps({"choices": [{"message": {"content": content}}]}).encode()
        return _FakeResp(body)

    resume = sample_resume()
    with patch("urllib.request.urlopen", side_effect=fake_urlopen):
        out = provider_mod.run_assist(
            resume, JD, task="review", provider="opencode", api_key="ignored-client-key",
            model="claude-haiku-5-5", base_url="https://opencode.ai/inference/openai/v1",
        )
    assert out["mode"] == "ai"
    assert seen["url"] == "https://opencode.ai/inference/openai/v1/chat/completions"
    assert seen["headers"].get("Authorization") == "Bearer oc-test-key"
    assert seen["body"]["model"] == "claude-haiku-5-5"
    assert seen["body"]["response_format"] == {"type": "json_object"}
    assert [m["role"] for m in seen["body"]["messages"]] == ["system", "user"]


def test_patterns_match_and_library():
    lib = client.get("/api/patterns/library").json()
    assert len(lib["patterns"]) >= 10
    matched = client.post("/api/patterns/match", json={"job_description": JD})
    assert matched.status_code == 200, matched.text
    assert len(matched.json()["patterns"]) == 3
    assert matched.json()["patterns"][0]["bullets"]
    empty = client.post("/api/patterns/match", json={"job_description": "  "})
    assert empty.status_code == 422


def test_parse_text_rejects_non_resume():
    statement = (
        "Monthly account statement. Opening balance Rs. 45,000. "
        "Deposits Rs. 12,000. Call customer care on 1800-123-4567. "
        "Interest credited Rs. 120. Closing balance Rs. 57,120."
    )
    bad = client.post("/api/resumes/parse-text", data={"text": statement})
    assert bad.status_code == 422, bad.text
    assert "resume" in bad.json()["detail"].lower()


INTEL_JD = """Senior Product Analyst, fintech. Must have: SQL, Python, dbt,
stakeholder management, A/B testing. 4+ years. Agile team. Own the funnel end to end.
Nice to have: Tableau. We are an equal opportunity employer offering great benefits."""


def test_jd_intel_report():
    body = client.post("/api/jd/intel", json={
        "job_description": INTEL_JD, "company": "Google", "role": "Product Analyst",
    })
    assert body.status_code == 200, body.text
    data = body.json()
    assert data["counts"]["must"] >= 2
    kinds = {r["kind"] for r in data["requirements"]}
    assert "must" in kinds and "nice" in kinds and "boilerplate" in kinds
    assert all(r["sources"] for r in data["requirements"] if r["kind"] != "implied")
    assert data["language_map"], "expected mirrored vocabulary"
    assert data["level"]["level"] == "senior"
    assert data["level"]["confidence"] in ("high", "medium")
    signals = {r["signal"] for r in data["risks"]}
    assert "experience_floor" in signals
    assert data["company"]["matched"] is True
    assert "sql" in data["team_brief"]["stack_terms"]
    assert isinstance(data["winning_profile"]["sample_size"], int)

    empty = client.post("/api/jd/intel", json={"job_description": "  "})
    assert empty.status_code == 200, empty.text
    assert empty.json()["counts"]["must"] == 0
    assert empty.json()["requirements"] == []


def test_career_graph_intake_voice_trail_strengths_gaps():
    resume = sample_resume()
    built = client.post("/api/career/graph", json={"resume": resume.model_dump()})
    assert built.status_code == 200, built.text
    graph = built.json()["graph"]
    assert graph["experiences"] and graph["skills"] and graph["stories"]
    assert built.json()["voice"]["bullet_count"] > 0

    fetched = client.get("/api/career/graph")
    assert fetched.status_code == 200
    assert fetched.json()["graph"]["experiences"][0]["title"]

    intake = client.post("/api/career/intake", json={"resume": resume.model_dump()}).json()
    assert intake["questions"], "the weak 'Responsible for…' bullet must earn a follow-up"
    assert all(set(q) >= {"target", "question", "why", "kind"} for q in intake["questions"])
    assert any(q["kind"] == "action" for q in intake["questions"])

    voice = client.post("/api/career/voice", json={"resume": resume.model_dump()}).json()["voice"]
    assert voice["avg_words"] > 0 and voice["top_verbs"]

    trails = client.post("/api/career/work-trail", json={"resume": resume.model_dump()}).json()["trails"]
    assert isinstance(trails, list)

    strengths = client.post("/api/career/hidden-strengths", json={"resume": resume.model_dump()}).json()["strengths"]
    assert isinstance(strengths, list)

    gaps = client.post("/api/career/gaps", json={
        "resume": resume.model_dump(), "job_description": JD, "company": "Google", "role": "Product Analyst",
    }).json()
    assert set(gaps["gaps"]) == {"addressable", "bridge", "never_claim"}
    assert isinstance(gaps["winning_sample"], int)


def _weak_resume() -> Resume:
    r = sample_resume()
    r.experience[0].bullets = [
        "Responsible for sprint planning",
        "Increased cross-functional synergy 500 percent overall last quarter consistently",
    ]
    return r


def test_match_rank_pick_variants_positioning_strategy_coherence():
    resume = sample_resume()
    payload = {"resume": resume.model_dump(), "job_description": JD, "role": "Product Analyst"}

    ranked = client.post("/api/match/rank-bullets", json=payload).json()
    assert ranked["ranked"], "every bullet gets a score"
    scores = [r["score"] for r in ranked["ranked"]]
    assert scores == sorted(scores, reverse=True)
    assert all("requirements" in r for r in ranked["ranked"])

    picked = client.post("/api/match/pick-for-pages", json={**payload, "max_bullets": 2}).json()
    assert picked["picked_count"] <= 2 and picked["total"] == len(ranked["ranked"])

    variants = client.post("/api/match/variants", json=payload).json()["variants"]
    assert variants and all(v["original"] and len(v["variants"]) >= 1 for v in variants)
    assert any(a in (v["angle"] for item in variants for v in item["variants"]) for a in ("outcome-first",))

    statement = client.post("/api/match/positioning", json=payload).json()
    assert statement["statement"] and isinstance(statement["basis"], list)

    strategy = client.post("/api/match/strategy", json=payload).json()
    assert sorted(strategy["order"]) == sorted(["summary", "skills", "experience", "projects", "education"])
    assert strategy["reasons"]

    coherence = client.post("/api/match/coherence", json={**payload, "role": "Data Scientist"}).json()
    assert coherence["dilute"] and "pull away" in coherence["verdict"]
    coherent = client.post("/api/match/coherence", json=payload).json()
    assert coherent["keep"] and "One story" in coherent["verdict"]


def test_quality_claims_screening_interview_outcomes():
    weak = _weak_resume()
    claims = client.post("/api/quality/claims", json={"resume": weak.model_dump(), "job_description": ""}).json()
    assert claims["checked"] == 2
    assert any(f["kind"] == "bare_number" for f in claims["flags"]), claims

    screening = client.post("/api/quality/screening", json={"resume": sample_resume().model_dump(), "job_description": JD}).json()
    assert len(screening["rounds"]) == 3
    assert screening["verdict"]

    readiness = client.post("/api/quality/interview-readiness", json={"resume": weak.model_dump(), "job_description": ""}).json()
    assert readiness["cards"]
    assert any(c["needs_prep"] for c in readiness["cards"]), "the 300% synergy bullet needs prep"
    assert all(c["questions"] for c in readiness["cards"])

    bad = client.post("/api/outcomes", json={"kind": "hired-tomorrow"})
    assert bad.status_code == 422
    assert client.post("/api/outcomes", json={"kind": "interview", "company": "PayQ", "format_id": "bridge"}).status_code == 200
    assert client.post("/api/outcomes", json={"kind": "rejected", "company": "Initech"}).status_code == 200
    summary = client.get("/api/outcomes/summary").json()
    assert summary["by_kind"].get("interview", 0) >= 1
    assert summary["by_kind"].get("rejected", 0) >= 1
    assert summary["by_format"]["bridge"]["applications"] >= 1


def test_jd_intel_ai_dives_fall_back_without_provider():
    from app import db as database
    from app import server_keys

    server_keys.ensure_rows()
    database.execute("UPDATE ai_provider_keys SET enabled = 0", ())
    body = client.post("/api/jd/intel", json={
        "job_description": INTEL_JD, "company": "Google", "role": "Product Analyst",
    })
    assert body.status_code == 200, body.text
    assert body.json()["company_ai"] is None
    assert body.json()["team_ai"] is None


def test_jd_intel_ai_dives_use_server_key():
    import json as jsonlib
    from unittest.mock import patch

    from app import db as database
    from app import server_keys

    server_keys.ensure_rows()
    database.execute(
        "UPDATE ai_provider_keys SET api_key = %s, enabled = 1, model = %s, base_url = %s WHERE provider = %s",
        ("AIza-k", "gemini-2.0-flash", "https://generativelanguage.googleapis.com/v1beta", "gemini"),
    )
    company_canned = {"priorities": [{"label": "Funnel speed", "basis": "line 1"}],
                      "vocabulary": ["funnel"], "mirror_advice": ["Say funnel, not pipeline."],
                      "watch_outs": ["Needs SQL proof"]}
    team_canned = {"likely_concerns": ["Can they ship?"],
                   "questions_they_ask": [{"question": "Tell me about a funnel you owned.", "why": "Ownership probe"}],
                   "vocab_to_mirror": ["funnel"], "research_leads": ["Company eng blog"]}
    with patch("app.ai_provider._chat_json", side_effect=[company_canned, team_canned]) as m:
        body = client.post("/api/jd/intel", json={
            "job_description": INTEL_JD, "company": "Google", "role": "Product Analyst",
        })
    assert body.status_code == 200, body.text
    assert m.call_count == 2
    data = body.json()
    assert data["company_ai"]["powered_by"] == "gemini"
    assert data["company_ai"]["priorities"][0]["label"] == "Funnel speed"
    assert data["team_ai"]["questions_they_ask"][0]["question"].startswith("Tell me about")
    # The client never sees the key — only groundable text.
    dumped = jsonlib.dumps(data)
    assert "AIza-k" not in dumped


def test_share_and_markdown_roundtrip():
    resume = sample_resume()
    shared = client.post("/api/share", json={
        "resume": resume.model_dump(), "format_id": "bridge", "theme_id": "hrbridge",
    })
    assert shared.status_code == 200, shared.text
    token = shared.json()["token"]
    fetched = client.get(f"/api/share/{token}")
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["resume"]["name"] == "Asha Sharma"
    stats = client.get(f"/api/share/{token}/stats").json()
    assert stats["views"] >= 1
    md = client.post("/api/export-markdown", json={"resume": resume.model_dump()})
    assert md.status_code == 200, md.text
    assert "# Asha Sharma" in md.json()["markdown"]
    assert "## Experience" in md.json()["markdown"]


def test_answer_check_rules_fallback_and_ai_judge():
    """The checker never hardcodes the verdict: rules are the floor, the AI
    is the judge when a provider is enabled, and invented facts are dropped."""
    resume = sample_resume()
    payload = {
        "resume": resume.model_dump(),
        "question": "Tell me about a slow report you fixed.",
        "answer": ("At Northwind the weekly report took six hours, so I rebuilt it "
                   "in Tableau with fourteen SQL models. Reporting dropped from six "
                   "hours to forty minutes."),
        "job_description": JD,
        "company": "PayQ",
        "role": "Product Analyst",
        "provider": "none",
    }
    body = client.post("/api/interview/check-answer", json=payload)
    assert body.status_code == 200, body.text
    data = body.json()
    assert data["checker"] == "rules"
    assert 0 <= data["score"] <= 100
    assert {c["label"] for c in data["checks"]} >= {
        "Structure", "Evidence", "Ownership", "Job fit", "Length", "Clutter", "Pace", "Company fit",
    }
    assert data["outline"], "the candidate always gets beats, never a written answer"

    empty = client.post("/api/interview/check-answer", json={**payload, "answer": "  "})
    assert empty.status_code == 422

    # AI path: the model judges, but only verbatim resume facts survive.
    import json as jsonlib
    from unittest.mock import patch

    import app.ai_provider as provider_mod

    fake = {
        "score": 91,
        "verdict": "Strong answer, directly proves the claim.",
        "checks": [
            {"label": "Structure", "status": "pass", "detail": "Clear situation, action and result."},
            {"label": "Evidence", "status": "pass", "detail": "Two concrete numbers."},
            {"label": "Ownership", "status": "pass", "detail": "I-statements throughout."},
            {"label": "Job fit", "status": "warn", "detail": "Mentions SQL but not dbt."},
            {"label": "Length", "status": "pass", "detail": "Good length."},
            {"label": "Clutter", "status": "pass", "detail": "Clean."},
            {"label": "Pace", "status": "pass", "detail": "Easy to follow."},
            {"label": "Company fit", "status": "warn", "detail": "No PayQ tie-in."},
        ],
        "strengths": ["Concrete numbers"],
        "gaps": ["No company tie"],
        "next_steps": ["Name PayQ in one line."],
        "own_facts": [
            "Led migration of reporting to dbt, cutting refresh time 60%",
            "INVENTED FACT NOT IN RESUME",
        ],
        "outline": ["Situation", "Action", "Result"],
    }
    with patch.object(provider_mod, "_resolve", return_value={
        "provider": "openai", "api_key": "sk-x", "model": "gpt-4o-mini",
        "base_url": "https://api.openai.com/v1", "enabled": True,
    }), patch.object(provider_mod, "_chat_json", return_value=fake):
        judged = client.post("/api/interview/check-answer", json={**payload, "provider": "openai"})
    assert judged.status_code == 200, judged.text
    out = judged.json()
    assert out["checker"] == "ai"
    assert out["provider"] == "openai"
    assert out["score"] == 91
    assert "INVENTED" not in jsonlib.dumps(out), "the judge must never launder invented facts"
    assert any("dbt" in f for f in out["own_facts"]), "verbatim resume facts survive"


def test_interview_search_row_filters_spam_and_forums():
    from app import interview_bank as bank

    assert bank._search_row("x", "https://www.callbomberz.in/abc", "y") is None
    assert bank._search_row("x", "https://www.reddit.com/r/jobs/abc", "y") is None
    good = bank._search_row("Infosys questions", "https://intellipaat.com/blog/x", "infosys")
    assert good is not None and good["site"] == "intellipaat.com"


def test_account_email_password_change():
    import uuid as _uuid

    email = f"testuser-acct-{_uuid.uuid4().hex[:8]}@example.com"
    other = f"testuser-acct-{_uuid.uuid4().hex[:8]}@example.com"
    signup = client.post("/api/auth/signup", json={
        "name": "Acct User", "email": email, "password": "correct-horse-9",
    })
    assert signup.status_code == 200, signup.text
    token = signup.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Email change needs the current password.
    bad_pw = client.post("/api/auth/email", json={"new_email": other, "password": "wrong"},
                         headers=headers)
    assert bad_pw.status_code == 422
    bad_format = client.post("/api/auth/email", json={"new_email": "not-an-email", "password": "correct-horse-9"},
                             headers=headers)
    assert bad_format.status_code == 422
    moved = client.post("/api/auth/email", json={"new_email": other, "password": "correct-horse-9"},
                        headers=headers)
    assert moved.status_code == 200, moved.text
    assert moved.json()["email"] == other
    # Old email is dead, new email works.
    assert client.post("/api/auth/login", json={"email": email, "password": "correct-horse-9"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": other, "password": "correct-horse-9"}).status_code == 200
    # Duplicate email is refused.
    dupe = client.post("/api/auth/email", json={"new_email": other, "password": "correct-horse-9"},
                       headers=headers)
    assert dupe.status_code == 422

    # Display name changes without killing sessions.
    renamed = client.post("/api/auth/name", json={"name": "  Acct Renamed  "}, headers=headers)
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["name"] == "Acct Renamed"
    assert client.get("/api/auth/me", headers=headers).json()["name"] == "Acct Renamed"
    bad_name = client.post("/api/auth/name", json={"name": "   "}, headers=headers)
    assert bad_name.status_code == 422

    # Password change needs the current password too, then kills sessions.
    weak = client.post("/api/auth/password",
                       json={"current_password": "correct-horse-9", "new_password": "short"},
                       headers=headers)
    assert weak.status_code == 422
    wrong = client.post("/api/auth/password",
                        json={"current_password": "nope-nope-1", "new_password": "new-horse-10"},
                        headers=headers)
    assert wrong.status_code == 422
    rotated = client.post("/api/auth/password",
                          json={"current_password": "correct-horse-9", "new_password": "new-horse-10"},
                          headers=headers)
    assert rotated.status_code == 200, rotated.text
    # Old token is dead (sessions reaped); old password fails; new works.
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"email": other, "password": "correct-horse-9"}).status_code == 401
    fresh = client.post("/api/auth/login", json={"email": other, "password": "new-horse-10"})
    assert fresh.status_code == 200, fresh.text

    # Anonymous callers get 401, not a leak.
    assert client.post("/api/auth/email", json={"new_email": "x@y.zz", "password": "z"},
                       headers=ANON).status_code == 401
    assert client.post("/api/auth/password", json={"current_password": "a", "new_password": "b"},
                       headers=ANON).status_code == 401


def test_auth_signup_login_me_logout():
    import uuid as _uuid

    email = f"testuser-auth-{_uuid.uuid4().hex[:8]}@example.com"
    signup = client.post("/api/auth/signup", json={
        "name": "Test User", "email": email, "password": "correct-horse-9",
    })
    assert signup.status_code == 200, signup.text
    assert signup.json()["user"]["email"] == email
    token = signup.json()["token"]
    assert token

    dup = client.post("/api/auth/signup", json={
        "name": "Test User", "email": email, "password": "correct-horse-9",
    })
    assert dup.status_code == 400

    bad = client.post("/api/auth/login", json={"email": email, "password": "wrong-pass"})
    assert bad.status_code == 401

    login = client.post("/api/auth/login", json={"email": email, "password": "correct-horse-9"})
    assert login.status_code == 200, login.text

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200, me.text
    assert me.json()["email"] == email

    anon = client.get("/api/auth/me", headers=ANON)
    assert anon.status_code == 401

    out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 200
    gone = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert gone.status_code == 401


def _auth_header(email: str, password: str = "correct-horse-9") -> dict:
    client.post("/api/auth/signup", json={"name": "Lib User", "email": email, "password": password})
    login = client.post("/api/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {login.json()['token']}"}


def test_library_crud_isolated_per_user():
    h1 = _auth_header("testuser-lib1@example.com")
    h2 = _auth_header("testuser-lib2@example.com")
    resume = sample_resume()

    assert client.get("/api/library", headers=ANON).status_code == 401

    created = client.post("/api/library", json={
        "name": "PayQ application", "company": "PayQ", "role": "Product Analyst",
        "job_description": JD, "resume": resume.model_dump(),
    }, headers=h1)
    assert created.status_code == 200, created.text
    doc = created.json()
    assert doc["score"] is not None and doc["verdict"]
    doc_id = doc["id"]

    assert client.get(f"/api/library/{doc_id}", headers=h2).status_code == 404

    listed = client.get("/api/library", headers=h1).json()
    assert any(d["id"] == doc_id for d in listed)
    assert client.get("/api/library", headers=h2).json() == []

    updated = client.put(f"/api/library/{doc_id}", json={"role": "Senior Product Analyst"}, headers=h1)
    assert updated.status_code == 200, updated.text
    assert updated.json()["role"] == "Senior Product Analyst"

    blank = client.post("/api/library", json={
        "name": "Blank canvas", "company": "", "role": "",
        "job_description": "", "resume": {"name": "New Grad"},
    }, headers=h1)
    assert blank.status_code == 200, blank.text
    assert blank.json()["score"] is None

    dup = client.post(f"/api/library/{doc_id}/duplicate", headers=h1)
    assert dup.status_code == 200, dup.text
    assert dup.json()["name"].endswith("(copy)")

    assert client.delete(f"/api/library/{doc_id}", headers=h1).status_code == 200
    assert client.get(f"/api/library/{doc_id}", headers=h1).status_code == 404


def test_ats_ai_review_rules_guidance_only():
    resume = sample_resume()
    body = client.post("/api/ats/ai-review", json={
        "resume": resume.model_dump(), "job_description": JD, "company": "Google",
    })
    assert body.status_code == 200, body.text
    data = body.json()
    assert data["mode"] == "rules"
    assert data["engine_score"] >= 0
    assert data["findings"]
    areas = {f["area"] for f in data["findings"]}
    assert areas <= {"format", "content", "relevance", "quality"}
    for finding in data["findings"]:
        assert finding["change_basis"], "every finding must say what to change"
        assert finding["severity"] in ("high", "medium", "low")
    # Engine score agrees with the plain ATS endpoint.
    scored = client.post("/api/ats/score", json={"resume": resume.model_dump(), "job_description": JD})
    assert data["engine_score"] == scored.json()["score"]


def test_community_crud_filter_upvote_and_redaction():
    h1 = _auth_header("testuser-comm1@example.com")
    h2 = _auth_header("testuser-comm2@example.com")
    resume = sample_resume()

    # Auth required to publish.
    assert client.post("/api/community", json={}).status_code in (401, 422)

    # Validation: company, role, story length, at least one change.
    bad = client.post("/api/community", json={
        "company": "", "role": "",
        "story": "short",
        "changes": [],
    }, headers=h1)
    assert bad.status_code == 422

    created = client.post("/api/community", json={
        "company": "Google", "role": "Product Analyst",
        "job_description": JD, "outcome": "hired",
        "story": "I mirrored the exact JD verbs in my bullets and moved skills above experience. Got the call in a week.",
        "changes": ["Mirrored JD verbs in every bullet", "Moved skills block above experience"],
        "tips": ["Keep one metric per bullet"],
        "resume": resume.model_dump(),
        "format_id": "bridge", "theme_id": "hrbridge",
    }, headers=h1)
    assert created.status_code == 200, created.text
    post = created.json()
    post_id = post["id"]
    # Author identity + contact details must never leak into the public copy.
    dumped = created.json()
    pub_resume = dumped["resume"]
    assert pub_resume.get("email", "") == ""
    assert pub_resume.get("phone", "") == ""
    assert pub_resume.get("name", "") == ""
    assert pub_resume.get("linkedin", "") == ""
    assert "asha.sharma@email.com" not in dumped["job_description"] + dumped["story"]
    assert dumped["format_id"] == "bridge"

    # Public listing + filters.
    listed = client.get("/api/community").json()
    assert any(p["id"] == post_id for p in listed)
    assert client.get("/api/community", params={"company": "goog"}).json()
    assert client.get("/api/community", params={"company": "Microsoft"}).json() == []
    assert all(p["company"] == "Google" for p in client.get("/api/community", params={"company": "Google"}).json())
    role_hits = client.get("/api/community", params={"role": "analyst"}).json()
    assert any(p["id"] == post_id for p in role_hits)
    q_hits = client.get("/api/community", params={"q": "dbt"}).json()
    assert any(p["id"] == post_id for p in q_hits)
    assert client.get("/api/community", params={"outcome": "hired"}).json()
    assert all(p["outcome"] == "hired" for p in client.get("/api/community", params={"outcome": "hired"}).json())

    detail = client.get(f"/api/community/{post_id}").json()
    assert detail["story"].startswith("I mirrored")
    assert detail["changes"] == ["Mirrored JD verbs in every bullet", "Moved skills block above experience"]

    # Upvotes: one per account, duplicates flagged.
    v1 = client.post(f"/api/community/{post_id}/upvote", headers=h2).json()
    assert v1 == {"ok": True, "duplicate": False}
    v2 = client.post(f"/api/community/{post_id}/upvote", headers=h2).json()
    assert v2["duplicate"] is True
    assert client.get(f"/api/community/{post_id}").json()["votes"] == 1

    # Only the author can delete.
    assert client.delete(f"/api/community/{post_id}", headers=h2).status_code in (403, 404)
    assert client.delete(f"/api/community/{post_id}", headers=h1).status_code == 200
    assert client.get(f"/api/community/{post_id}").status_code == 404


def _admin_headers(monkeypatch) -> dict:
    """Bootstrap a real admin via env (idempotent) and log in."""
    import os

    from app import auth as auth_mod

    email = "testadmin@example.com"
    password = "admin-pass-9"
    monkeypatch.setenv("ADMIN_EMAIL", email)
    monkeypatch.setenv("ADMIN_PASSWORD", password)
    auth_mod.ensure_admin()
    login = client.post("/api/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    assert login.json()["user"]["is_admin"] is True
    return {"Authorization": f"Bearer {login.json()['token']}"}


def test_admin_gates_anonymous_and_non_admin(monkeypatch):
    assert client.get("/api/admin/overview", headers=ANON).status_code == 401
    assert client.get("/api/admin/overview").status_code == 403  # suite user is not admin
    admin = _admin_headers(monkeypatch)
    assert client.get("/api/admin/overview", headers=admin).status_code == 200


def test_admin_providers_masked_crud(monkeypatch):
    admin = _admin_headers(monkeypatch)
    listed = client.get("/api/admin/providers", headers=admin).json()["providers"]
    ids = {p["provider"] for p in listed}
    assert {"openai", "gemini", "anthropic"} <= ids
    for p in listed:
        assert "api_key" not in p, "raw keys must never leave the server"
    updated = client.put("/api/admin/providers/openai", headers=admin, json={
        "api_key": "sk-test-admin-key-1234", "model": "gpt-4o-mini", "enabled": True,
    }).json()
    assert updated["configured"] is True
    assert updated["key_hint"].endswith("1234")
    assert "sk-test-admin-key-1234" not in str(updated)
    assert updated["model"] == "gpt-4o-mini"
    bad = client.put("/api/admin/providers/nope", headers=admin, json={"enabled": True})
    assert bad.status_code == 422


def test_admin_users_promote_demote_guards(monkeypatch):
    import uuid as _uuid

    admin = _admin_headers(monkeypatch)
    admin_me = client.get("/api/auth/me", headers=admin).json()
    users = client.get("/api/admin/users", headers=admin).json()
    assert users["total"] >= 1
    assert any(u["email"] == "suite-runner@example.com" for u in users["users"])

    fresh = client.post("/api/auth/signup", json={
        "name": "Promote Me", "email": f"testuser-promote-{_uuid.uuid4().hex[:8]}@example.com", "password": "correct-horse-9",
    }).json()["user"]
    assert fresh["is_admin"] is False
    promoted = client.patch(f"/api/admin/users/{fresh['id']}", headers=admin, json={"is_admin": True}).json()
    assert promoted["is_admin"] is True
    demoted = client.patch(f"/api/admin/users/{fresh['id']}", headers=admin, json={"is_admin": False}).json()
    assert demoted["is_admin"] is False
    # Cannot remove your own admin access...
    self_demote = client.patch(f"/api/admin/users/{admin_me['id']}", headers=admin, json={"is_admin": False})
    assert self_demote.status_code == 422
    # ...and cannot demote the last remaining admin (only this admin now).
    last = client.patch(f"/api/admin/users/{admin_me['id']}", headers=admin, json={"is_admin": False})
    assert last.status_code == 422


def test_admin_job_posts_crud_and_match(monkeypatch):
    admin = _admin_headers(monkeypatch)
    resume = sample_resume()
    created = client.post("/api/admin/job-posts", headers=admin, json={
        "title": "Widget Engineer", "company": "Initech", "field": "tech",
        "description": "Must have: TPS reports, staplers. Python a plus.",
        "must_skills": ["TPS reports"], "active": True,
    })
    assert created.status_code == 200, created.text
    post_id = created.json()["id"]
    assert created.json()["must_skills"] == ["TPS reports"]

    matched = client.post("/api/jobs/match", headers=admin, json={
        "resume": resume.model_dump(), "posts": [],
    }).json()
    assert any("Widget Engineer" in p["title"] for p in matched["posts"])

    updated = client.put(f"/api/admin/job-posts/{post_id}", headers=admin, json={
        "title": "Widget Engineer", "company": "Initech", "field": "tech",
        "description": "Must have: TPS reports.", "must_skills": [], "active": False,
    })
    assert updated.json()["active"] is False
    listed = client.get("/api/admin/job-posts?active_only=true", headers=admin).json()["posts"]
    assert all(p["id"] != post_id for p in listed)
    assert client.delete(f"/api/admin/job-posts/{post_id}", headers=admin).json() == {"ok": True}


def test_admin_events_and_requests_feed(monkeypatch):
    admin = _admin_headers(monkeypatch)
    resume = sample_resume()
    fb = client.post("/api/ai/feedback", headers=admin, json={
        "kind": "keyword_added", "key": "sql", "positive": True,
    })
    assert fb.status_code == 200, fb.text
    events = client.get("/api/admin/events?kind=keyword_added", headers=admin).json()
    assert events["total"] >= 1
    assert any(e["key"] == "sql" and e["email"] == "testadmin@example.com" for e in events["events"])
    reqs = client.get("/api/admin/requests?limit=5", headers=admin).json()
    assert reqs["total"] >= 1
    assert any(r["path"].startswith("/api/") for r in reqs["requests"])
    overview = client.get("/api/admin/overview", headers=admin).json()
    assert overview["users"] >= 1
    assert overview["feedback_events"] >= 1


def test_community_feeds_ai_guidance():
    h1 = _auth_header("testuser-comm3@example.com")
    resume = sample_resume()
    created = client.post("/api/community", json={
        "company": "Google", "role": "Product Analyst",
        "job_description": JD, "outcome": "hired",
        "story": "Rewrote every bullet in XYZ shape with the JD's exact verbs and it worked within days of applying.",
        "changes": ["Rewrote bullets in XYZ shape"],
        "tips": ["Put the metric first in every bullet"],
        "resume": resume.model_dump(),
    }, headers=h1)
    assert created.status_code == 200, created.text

    # Rules assist picks up peer tactics without an AI key.
    assist = client.post("/api/ai/assist", json={
        "resume": resume.model_dump(), "job_description": JD, "task": "review",
        "provider": "none", "company": "Google", "role": "Product Analyst",
    }).json()
    assert assist["mode"] == "rules"
    assert assist.get("community"), "expected matched community evidence"
    peer = assist["community"][0]
    assert peer["company"] == "Google"
    assert any("Google" in fix for fix in assist["fixes"]), assist["fixes"]

    # Rules ATS review surfaces the same evidence as a finding.
    review = client.post("/api/ats/ai-review", json={
        "resume": resume.model_dump(), "job_description": JD, "company": "Google", "role": "Product Analyst",
    }).json()
    assert review["mode"] == "rules"
    assert review.get("community"), "expected community evidence on the review"
    assert any(f.get("location", "").startswith("Community") for f in review["findings"])
    # Unrelated company gets no peer evidence.
    lonely = client.post("/api/ats/ai-review", json={
        "resume": resume.model_dump(), "job_description": JD, "company": "Initech", "role": "TPS Engineer",
    }).json()
    assert lonely.get("community", []) == [] or all(
        "Initech" not in (f.get("location", "") or "") for f in lonely["findings"]
    )

def test_profile_defaults_roundtrip_and_isolation():
    import uuid as _uuid

    suffix = _uuid.uuid4().hex[:8]
    h1 = _auth_header(f"testuser-prof1-{suffix}@example.com")
    h2 = _auth_header(f"testuser-prof2-{suffix}@example.com")
    assert client.get("/api/auth/profile", headers=ANON).status_code == 401
    fresh = client.get("/api/auth/profile", headers=h1).json()
    assert fresh["phone"] == "" and fresh["experience"] == []
    body = {
        "phone": "+91 90000 00001", "location": "Pune, Maharashtra",
        "website": "https://example.dev", "linkedin": "https://linkedin.com/in/asha",
        "summary": "Product analyst with 4 years in fintech.",
        "skills": ["SQL", "Python"],
        "experience": [{"title": "Product Analyst", "company": "PayQ", "dates": "2021 to present", "bullets": ["Led dbt migration"]}],
        "education": [{"degree": "B.Com", "school": "Pune University", "dates": "2019"}],
        "certifications": ["dbt Fundamentals"],
    }
    saved = client.put("/api/auth/profile", json=body, headers=h1)
    assert saved.status_code == 200, saved.text
    assert saved.json()["phone"] == "+91 90000 00001"
    assert saved.json()["experience"][0]["company"] == "PayQ"
    reread = client.get("/api/auth/profile", headers=h1).json()
    assert reread["linkedin"] == "https://linkedin.com/in/asha"
    assert reread["skills"] == ["SQL", "Python"]
    other = client.get("/api/auth/profile", headers=h2).json()
    assert other["phone"] == "" and other["experience"] == []
    bad = client.put("/api/auth/profile", json={"phone": "x" * 500}, headers=h1)
    assert bad.status_code == 422

def test_ai_writing_bands_and_verbatim_quotes():
    from app.ai_writing import check_ai_writing

    vague = sample_resume()
    vague.summary = "Passionate self-starter unlocking seamless synergy across various dynamic teams."
    vague.experience[0].bullets = ["Responsible for various tasks across multiple teams and stakeholders."]
    out = check_ai_writing(vague)
    assert out["band"] == "reads_ai_assisted", out["band"]
    signals = {f["signal"] for f in out["flags"]}
    assert "cliche" in signals, signals
    assert "generic_opener" in signals or "hedge" in signals, signals
    assert out["counts"]["flagged"] > 0
    # Every quote is verbatim from the resume — nothing invented.
    haystack = (vague.summary + " " + " ".join(vague.experience[0].bullets)).lower()
    for flag in out["flags"]:
        if flag["section"] != "Whole resume":
            assert flag["quote"].lower() in haystack, flag["quote"]

    concrete = sample_resume()
    human = check_ai_writing(concrete)
    assert human["band"] in ("reads_human", "mixed"), (human["band"], human["flags"])
    assert human["counts"]["flagged"] <= human["counts"]["checked"]

    empty = sample_resume()
    empty.summary = ""
    empty.experience = []
    empty.projects = []
    assert check_ai_writing(empty)["band"] == "too_short"


def test_ai_writing_endpoint_falls_back_to_rules():
    resume = sample_resume()
    vague = sample_resume()
    vague.summary = "Passionate dynamic ninja driving synergy across various teams."
    vague.experience[0].bullets = ["Responsible for stuff across multiple teams."]
    res = client.post("/api/content/ai-writing", json={"resume": vague.model_dump(), "provider": "none"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["band"] == "reads_ai_assisted", body["band"]
    assert body["checker"] == "rules"
    assert body["flags"], "vague resume must flag lines"
    assert body["counts"]["flagged"] > 0
    res2 = client.post("/api/content/ai-writing", json={"resume": resume.model_dump(), "provider": "none"})
    assert res2.status_code == 200, res2.text
    assert res2.json()["checker"] == "rules"
    assert res2.json()["band"] in ("reads_human", "mixed")

def test_ai_writing_model_tells_and_em_dashes():
    from app.ai_writing import check_ai_writing

    resume = sample_resume()
    resume.summary = "Engineer delving into the tapestry of distributed systems."
    resume.experience[0].bullets = [
        "Led migration of reporting to dbt, cutting refresh time 60% — owned the rollout — and trained analysts — across three teams.",
        "Built dashboards used by 40+ stakeholders — self-serve from day one.",
    ]
    out = check_ai_writing(resume)
    tells = [f for f in out["flags"] if f["signal"] == "model_tell"]
    assert tells, [f["signal"] for f in out["flags"]]
    assert {m for f in tells for m in f["models"]} >= {"gpt", "claude"}, tells
    assert out["families"]["gpt"] >= 1 and out["families"]["claude"] >= 1, out["families"]
    # Tells quote the resume verbatim — never invented.
    haystack = (resume.summary + " " + " ".join(resume.experience[0].bullets)).lower()
    for flag in tells:
        if flag["section"] != "Whole resume":
            assert flag["quote"].lower() in haystack, flag["quote"]

    # En-dashes in date ranges must NOT trip the em-dash flag.
    clean = sample_resume()
    clean.experience[0].dates = "2021 – present"
    assert not [f for f in check_ai_writing(clean)["flags"]
                if f["signal"] == "model_tell" and "em-dash" in f["quote"].lower()]

    res = client.post("/api/content/ai-writing", json={"resume": resume.model_dump(), "provider": "none"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["families"]["gpt"] >= 1, body["families"]
    assert any(f["signal"] == "model_tell" for f in body["flags"])

def test_rendered_lists_carry_explicit_bullets():
    from app.models import Resume
    from app.render import render_html

    resume = Resume(
        name="Asha Sharma", email="a@x.com",
        summary="Product analyst.",
        skills=["SQL"],
        experience=[{"title": "Analyst", "company": "PayQ", "dates": "2021", "bullets": ["Cut refresh time 60%"]}],
        education=[{"degree": "B.Com", "school": "Pune", "dates": "2019"}],
        certifications=["dbt Fundamentals"], courses=["Agile 101"], awards=["Top Analyst"],
    )
    # App CSS resets strip list markers, so the renderer must declare them
    # inline — otherwise the live preview shows marker-less blobs.
    for format_id in ("harvard", "sydney", "geneva", "oxford", "bridge", "ledger"):
        html = render_html(resume, format_id, "minimal")
        assert "list-style-type:disc" in html, format_id
        assert "Cut refresh time 60%" in html, format_id

def test_pdf_diagnose_names_failure_modes():
    from io import BytesIO

    from pypdf import PdfWriter

    buf = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    writer.write(buf)
    blank = buf.getvalue()

    res = client.post("/api/resumes/diagnose", files={"file": ("scan.pdf", blank, "application/pdf")})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["readable"] is False
    assert body["pages"] == 1
    assert body["kind"] == "image_pdf"
    assert "Word" in body["message"]

    garbage = client.post("/api/resumes/diagnose", files={"file": ("x.pdf", b"not a pdf at all", "application/pdf")})
    assert garbage.status_code == 200, garbage.text
    assert garbage.json()["pages"] == 0

    other = client.post("/api/resumes/diagnose", files={"file": ("r.docx", b"PK fake", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert other.status_code == 200, other.text
    assert other.json()["kind"] == "other"


def test_upload_reports_pages_and_words():
    resume = sample_resume()
    res = client.post("/api/ats/score", json={"resume": resume.model_dump(), "job_description": JD})
    assert res.status_code == 200, res.text
    from io import BytesIO

    from docx import Document

    doc = Document()
    for line in SAMPLE.splitlines():
        doc.add_paragraph(line)
    buf = BytesIO()
    doc.save(buf)
    up = client.post("/api/resumes/upload", files={"file": ("resume.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert up.status_code == 200, up.text
    assert up.json()["words"] > 20

DESIGNER_RESUME = """SELVARAJAN J A
Strategic Human Capital Leader

About
A Strategic Human Capital Leader with proven expertise in Talent Management
and Development, HR Operations, and Organization Development, driving
business transformation through innovation and talent agility every day.

Strengths & Skills
Strategic Human Capital Management, Talent Discovery & Acquisition,
Succession Planning, Learning & Development, Performance Management

Certifications
Certified L&D Professional (CLDP) from Aon HR

Career Responsibilities
Senior Manager - Human Capital
Illumine Industries Private Limited, Chennai
2024 - Present
Talent Discovery & Acquisition: Led end-to-end talent acquisition strategies resulting in a 18% reduction in time-to-hire.
Organization Design: Spearheaded career architecture redesign for 800+ employees.

Manager - Talent & Organization Development
Congruent Solutions, Chennai
2021 to 2024
Business Partnership: Furnished data-driven insights enhancing planning.

Corporate Experience
Apr 2019 - May 2021
Assistant Manager - Human Resources,
L&T Construction, Chennai

Academic Chronicle
B.Tech. (Computer Science and Engineering)
Kalasalingam University, Virudhunagar District.
2013

ja.selvarajan@gmail.com
+91 9944 342 873
Chennai, India
"""


def test_designer_resume_with_custom_headings_parses():
    from app.parsers import parse_resume_text

    resume = parse_resume_text(DESIGNER_RESUME)
    # Contact found even though it sits at the bottom of the extraction.
    assert resume.email == "ja.selvarajan@gmail.com"
    assert "9944" in resume.phone
    # Custom headings map to real sections.
    assert len(resume.summary.split()) > 10
    assert any("Succession" in s for s in resume.skills), resume.skills
    assert len(resume.experience) >= 2, [(j.title, j.company) for j in resume.experience]
    first = resume.experience[0]
    assert "Senior Manager" in first.title, first.title
    assert "Illumine" in first.company, first.company
    assert any("18%" in b for b in first.bullets), first.bullets
    assert any("L&T" in j.company for j in resume.experience), [j.company for j in resume.experience]
    assert any("B.Tech" in e.degree for e in resume.education), [e.degree for e in resume.education]

    res = client.post("/api/resumes/parse-text", data={"text": DESIGNER_RESUME})
    assert res.status_code == 200, res.text
    assert res.json()["resume"]["email"] == "ja.selvarajan@gmail.com"


def test_letter_spaced_pdf_extraction_parses():
    # Designer PDFs render per-character spacing, so pypdf hands us single
    # letters ("S E L V A R A J A N   J   A"). The parser must collapse
    # those lines or contact, headings and phones all miss.
    from app.parsers import normalize_spaced_lines, parse_resume_text

    assert normalize_spaced_lines("S E L V A R A J A N   J   A") == "SELVARAJAN J A"
    assert normalize_spaced_lines("A b o u t") == "About"
    assert normalize_spaced_lines("2 0 2 1") == "2021"
    plain = "Led end-to-end hiring resulting in growth."
    assert normalize_spaced_lines(plain) == plain

    spaced = (
        "S E L V A R A J A N   J   A\n"
        "A b o u t\n"
        "A Strategic Human Capital Leader with proven expertise in Talent Management\n"
        "and Development, HR Operations, and Organization Development here daily.\n"
        "C a r e e r   R e s p o n s i b i l i t i e s\n"
        "Senior Manager - Human Capital\n"
        "Illumine Industries Private Limited, Chennai\n"
        "2024 - Present\n"
        "Talent Discovery & Acquisition: Led end-to-end hiring resulting in a 18% cut.\n"
        "j a . s e l v a r a j a n @ g m a i l . c o m\n"
        "+ 9 1   9 9 4 4   3 4 2   8 7 3\n"
    )
    resume = parse_resume_text(spaced)
    assert resume.email == "ja.selvarajan@gmail.com", resume.email
    assert resume.phone == "+91 9944 342 873", resume.phone
    assert "SELVARAJAN" in resume.name, resume.name
    assert len(resume.experience) >= 1
    assert any("18%" in b for j in resume.experience for b in j.bullets)
    assert "S E L V A R A J A N" not in (resume.raw_text or "")
