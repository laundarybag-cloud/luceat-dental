"""
Renders the Arabic discovery questionnaire as a print-ready HTML page.

Deliberately not a general Markdown parser — it handles exactly the
constructs that document uses, so the output can be styled for print
(answer rules that are actually writable, questions that do not split
across a page break) rather than coming out as generic Markdown HTML.

Typesetting is left to the browser: Arabic needs contextual letter shaping
and bidirectional layout, and a browser does both correctly, where a PDF
library would need reshaping and bidi bolted on by hand.

Usage: python scripts/md-to-html-ar.py <in.md> <out.html>
"""

import html
import re
import sys

src_path, out_path = sys.argv[1], sys.argv[2]

with open(src_path, encoding="utf-8") as fh:
    lines = fh.read().replace("\r\n", "\n").split("\n")

BLANK = re.compile(r"‎?_{6,}")


def inline(text: str) -> str:
    text = html.escape(text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    # A run of underscores is somewhere to write, so give it a real rule.
    text = BLANK.sub('<span class="blank"></span>', text)
    return text


# The PDF's own title comes from the document, not the script.
doc_title = next(
    (l[2:].strip() for l in lines if l.startswith("# ")), "أسئلة"
)

out: list[str] = []
in_list = False
# Each numbered question becomes one block that print keeps together.
in_q = False


def close_list():
    global in_list
    if in_list:
        out.append("</ul>")
        in_list = False


def close_q():
    global in_q
    if in_q:
        out.append("</section>")
        in_q = False


for raw in lines:
    line = raw.rstrip()

    if not line.strip():
        close_list()
        continue

    if line.startswith("# "):
        close_list()
        close_q()
        out.append(f"<h1>{inline(line[2:])}</h1>")
        continue

    if line.startswith("## "):
        close_list()
        close_q()
        out.append(f"<h2>{inline(line[3:])}</h2>")
        continue

    if line.strip() == "---":
        close_list()
        close_q()
        continue

    # "- [ ] item" — a tick box to fill in by hand
    m = re.match(r"^- \[ \] (.*)$", line)
    if m:
        if not in_list:
            out.append('<ul class="checks">')
            in_list = True
        out.append(f"<li>{inline(m.group(1))}</li>")
        continue

    if line.startswith("- "):
        if not in_list:
            out.append("<ul>")
            in_list = True
        out.append(f"<li>{inline(line[2:])}</li>")
        continue

    close_list()

    # A question opens with its number in bold: **١٢. ...**
    if re.match(r"^\*\*[٠-٩\d]+\.", line):
        close_q()
        out.append('<section class="q">')
        in_q = True
        flagged = "⚠️" in line
        cls = "qh flag" if flagged else "qh"
        out.append(f'<p class="{cls}">{inline(line)}</p>')
        continue

    out.append(f"<p>{inline(line)}</p>")

close_list()
close_q()
body = "\n".join(out)

page = f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>{html.escape(doc_title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page {{ size: A4; margin: 18mm 16mm; }}

  :root {{
    --ink: #16211c;
    --soft: #5b6b63;
    --line: #d7e0da;
    --forest: #1f5540;
    --flag: #9a6b00;
    --flag-bg: #fdf6e6;
  }}

  * {{ box-sizing: border-box; }}

  body {{
    margin: 0;
    font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif;
    font-size: 11.5pt;
    line-height: 1.75;
    color: var(--ink);
  }}

  h1 {{
    font-size: 19pt;
    font-weight: 700;
    color: var(--forest);
    margin: 0 0 4mm;
    padding-bottom: 3mm;
    border-bottom: 2px solid var(--forest);
  }}

  h2 {{
    font-size: 13.5pt;
    font-weight: 700;
    color: var(--forest);
    margin: 9mm 0 3mm;
    padding-bottom: 1.5mm;
    border-bottom: 1px solid var(--line);
    /* A heading alone at the foot of a page reads as a mistake. */
    break-after: avoid;
    break-inside: avoid;
  }}

  p {{ margin: 0 0 2.5mm; }}

  /* One question and its answer lines stay on the same page. */
  section.q {{
    break-inside: avoid;
    margin: 0 0 5mm;
    padding: 3mm 4mm 3mm 3mm;
    border-right: 3px solid var(--line);
    background: #fbfcfb;
  }}

  section.q .qh {{ font-size: 12pt; margin-bottom: 1.5mm; }}

  section.q.flag,
  .qh.flag {{ }}

  section.q:has(.flag) {{
    border-right-color: var(--flag);
    background: var(--flag-bg);
  }}

  ul {{ margin: 0 0 3mm; padding-inline-start: 6mm; }}
  li {{ margin-bottom: 1.5mm; }}

  ul.checks {{ list-style: none; padding-inline-start: 0; }}
  ul.checks li {{ margin-bottom: 3mm; }}
  ul.checks li::before {{
    content: "";
    display: inline-block;
    width: 4.5mm;
    height: 4.5mm;
    margin-inline-end: 2.5mm;
    vertical-align: -0.8mm;
    border: 1.2px solid var(--soft);
    border-radius: 1px;
  }}

  /* Somewhere to actually write the answer. */
  .blank {{
    display: inline-block;
    min-width: 55mm;
    border-bottom: 1px dotted #9aa9a1;
    vertical-align: baseline;
  }}

  strong {{ font-weight: 600; }}

  @media print {{
    body {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  }}
</style>
</head>
<body>
{body}
</body>
</html>
"""

with open(out_path, "w", encoding="utf-8") as fh:
    fh.write(page)

print(f"wrote {out_path} ({len(page)} chars, {body.count('<section')} questions)")
