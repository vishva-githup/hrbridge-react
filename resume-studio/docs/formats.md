# Formats

`backend/app/templates_catalog.py` + `render.py`. The catalog is data, not
code: counts, names, and `best_for` lines always come from
`GET /api/formats` and `/api/themes` — never hardcoded in the UI.

## Model

- Each format: id, name, description, `best_for`, `ats_safe` flag, layout
  (`sidebar`, `banner`, `grid`, `columns`, …), recipe for the renderer.
- `ats_safe` set: single-column, standard headings, real text layer.
  Creative set: labeled as such wherever shown — the user chooses knowingly.
- `recommend`: JD + company playbook + resume shape → format + theme + reasons.

## Rendering & export

- `POST /api/render` → HTML used by `DocPreview` (lazy, cached per
  format+theme) and by the editor's live preview.
- `POST /api/export-docx` → clean DOCX; what the preview shows is what the
  file carries. `POST /export-markdown` for plain-text pipelines.
- `POST /fit-to-pages` keeps one-page formats honest; hidden sections and
  page sizes are explicit (`GET /page-sizes`).

## Community formats

Submit (`POST /formats/custom`), import, upvote, admin export/delete.
Votes and recipes are public data; nothing invented about popularity.
