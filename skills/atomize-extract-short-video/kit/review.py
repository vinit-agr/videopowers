"""Build the review page: SH/review/index.html, one phone-width column, and SH/review/files.json
(published path -> source file) for publishing the page with its previews."""
from __future__ import annotations

import html
import json
from pathlib import Path

import records as R

TEMPLATE = R.TEMPLATES / "review.html"


def esc(v) -> str:
    return html.escape(str(v if v is not None else ""), quote=True)


def _clip_html(sh: Path, c: dict, files: dict) -> str:
    cid = c.get("id", "")
    sc = c.get("scores") or {}
    why = sc.get("why") or {}
    fv = c.get("fresh_viewer") or {}
    gates = c.get("gates") or {}
    status = c.get("status", "")
    badge = {"approved": "ok", "dropped": "no"}.get(status, "")
    ap = c.get("approved") or {}
    status_txt = f"approved by {ap.get('by')} {ap.get('date')}" if status == "approved" and ap else status
    prev = c.get("preview")
    if prev and (Path(sh) / prev).is_file():
        files[prev] = (Path(sh) / prev).resolve().as_posix()
        media = f'<video src="../{esc(prev)}" controls playsinline preload="metadata"></video>'
    else:
        media = '<div class="nopreview">No preview yet</div>'
    joins = c.get("joins") or []
    jl = "".join(f"<li>skips {esc(j['skipped_s'])} s: \"...{esc(j['before'])}\" then \"{esc(j['after'])}...\". "
                 f"{esc(j.get('why', ''))}</li>" for j in joins)
    warns = ((gates.get("kit") or {}).get("warnings")) or []
    fails = ((gates.get("kit") or {}).get("fails")) or []
    cand = f" from {esc(c['candidate'])}" if c.get("candidate") and c.get("candidate") != cid else ""
    parts = [
        f'<article class="clip" id="{esc(cid)}">',
        f'<div class="head"><span class="cid">{esc(cid)}</span><span class="meta">{esc(c.get("topic", ""))}'
        f'{cand}, {esc(c.get("duration_s", ""))} s, {len(c.get("pieces") or [])} piece(s)</span>'
        f'<span class="badge {badge}">{esc(status_txt)}</span>'
        f'<span class="total">{esc(sc.get("total", ""))}<small>/15</small></span></div>',
        media,
        f'<p class="hook">{esc(c.get("hook_title", ""))}</p>',
        f'<div class="scores"><span>hook {esc(sc.get("hook", ""))}</span><span>keep watching {esc(sc.get("retain", ""))}'
        f'</span><span>payoff {esc(sc.get("reward", ""))}</span><span>fresh viewer {esc(fv.get("verdict") or "not run")}'
        f'</span></div>',
        "<dl>",
        f"<dt>Why it stands alone</dt><dd>{esc(c.get('why_alone', ''))}</dd>",
        f"<dt>Payoff</dt><dd>\"{esc(c.get('payoff', ''))}\"</dd>",
        f"<dt>What a fresh viewer took away</dt><dd>{esc(fv.get('learned') or 'not run')}"
        + (f"<br><small>{esc(fv['why'])}</small>" if fv.get("why") else "")
        + "".join(f"<br><small>noted: {esc(x)}</small>" for x in fv.get("concerns") or []) + "</dd>",
        f"<dt>Joins</dt><dd>{'<ol>' + jl + '</ol>' if jl else 'None: one piece.'}</dd>",
    ]
    if why:
        parts.append("<dt>Score reasons</dt><dd>" + "<br>".join(f"{esc(k)}: {esc(v)}" for k, v in why.items()) + "</dd>")
    if c.get("caveats"):
        parts.append("<dt>Check before making</dt><dd><ul>" + "".join(f"<li>{esc(x)}</li>" for x in c["caveats"])
                     + "</ul></dd>")
    if c.get("repeat_of"):
        parts.append(f"<dt>Close to an earlier clip</dt><dd>{esc(c['repeat_of'])}</dd>")
    if c.get("drop_reason"):
        parts.append(f"<dt>Dropped because</dt><dd>{esc(c['drop_reason'])}</dd>")
    parts.append("</dl>")
    for f in fails:
        parts.append(f'<p class="warn">fails now: {esc(f)}</p>')
    for w in warns:
        parts.append(f'<p class="warn">check: {esc(w)}</p>')
    parts.append('<details><summary>The words ([cut] marks a join)</summary>'
                 f'<p class="words">{esc(R.words_with_cuts(c))}</p></details>')
    parts.append("</article>")
    return "\n".join(parts)


def build(sh: Path) -> Path:
    sh = Path(sh)
    inp = R.read_json(sh / "inputs.json", {}) or {}
    picks = R.load_picks(sh)
    check = R.read_json(sh / "check.json", {"results": []}) or {"results": []}
    cands = {c.get("id"): c for c in (R.read_json(sh / "candidates.json", {}) or {}).get("candidates", [])}
    out = sh / "review"
    out.mkdir(parents=True, exist_ok=True)
    files: dict[str, str] = {}

    def clip(cid):
        f = R.find_folder(sh, cid)
        return R.read_json(f / "clip.json", {}) if f else {}
    picks_html = "\n".join(_clip_html(sh, clip(c), files) for c in picks["picks"]) or "<p>No picks yet.</p>"
    backups_html = "\n".join(_clip_html(sh, clip(b), files) for b in picks["backups"]) or "<p>No backups.</p>"
    used = {R.candidate_of(picks, i) for i in picks["picks"] + picks["backups"]}
    used |= {R.candidate_of(picks, d["id"]) for d in picks.get("dropped", [])}
    rows = []
    for d in picks.get("dropped", []):
        rows.append(f"<tr><td>{esc(d['id'])}</td><td>{esc((clip(d['id']) or {}).get('hook_title', ''))}</td>"
                    f"<td>dropped: {esc(d.get('reason', ''))}</td></tr>")
    for r in check.get("results", []):
        if r["id"] in used:
            continue
        c = cands.get(r["id"], {})
        if r.get("pass"):
            why = "passed, not picked" + (f": {c['why_not']}" if c.get("why_not") else "")
        else:
            why = "; ".join(r.get("fails") or [])
        rows.append(f"<tr><td>{esc(r['id'])}</td><td>{esc(c.get('hook_title', ''))}</td><td>{esc(why)}</td></tr>")
    others = ("<table><tr><th>id</th><th>hook title</th><th>result and reason</th></tr>" + "".join(rows) + "</table>"
              if rows else "<p>None.</p>")
    ap = picks.get("approved")
    if ap and ap["by"] == "auto":
        status = f'<p class="status ok">Approved automatically on {esc(ap["date"])}: every passing pick was approved.</p>'
    elif ap:
        status = f'<p class="status ok">Approved by you on {esc(ap["date"])}.</p>'
    else:
        status = '<p class="status pending">Waiting for your review.</p>'
    note = f'<p class="note">{esc(picks["note"])}</p>' if picks.get("note") else ""
    first_b = picks["backups"][0] if picks["backups"] else "B1"
    first_p = picks["picks"][0] if picks["picks"] else "C01"
    howto = ("<p><b>How to approve.</b> Reply in chat, using the ids on this page.</p>"
             "<p>All good: <code>approve</code>.</p>"
             f"<p>Swap one: <code>drop {esc(first_p)}, use {esc(first_b)}</code>.</p>"
             f"<p>Change one: <code>{esc(first_p)}: start one sentence later</code>.</p>"
             "<p>The previews are rough drafts (480p, plain captions). The finished shorts come next.</p>")
    nav = "".join(f'<a href="#{esc(i)}">{esc(i)}</a>' for i in picks["picks"] + picks["backups"])
    nav += '<a href="#others">others</a>'
    page = TEMPLATE.read_text()
    vals = {"title": f"Shorts review: {inp.get('video', sh.parent.name)}",
            "lede": f"{len(picks['picks'])} picks, {len(picks['backups'])} backups, "
                    f"{len(check.get('results', []))} candidates checked. Run folder: {sh.name}"
                    + (" (test run)" if inp.get("test") else ""),
            "status": status, "note": note, "howto": howto, "nav": nav, "picks": picks_html,
            "backups": backups_html, "others": others}
    for k, v in vals.items():
        page = page.replace("{{" + k + "}}", v if k in ("status", "note", "howto", "nav", "picks", "backups", "others")
                            else esc(v))
    (out / "index.html").write_text(page)
    files["review/index.html"] = (out / "index.html").resolve().as_posix()
    (out / "files.json").write_text(json.dumps(files, indent=2) + "\n")
    return out / "index.html"
