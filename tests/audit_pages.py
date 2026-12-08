"""Quality audit of the extension's own pages (popup, settings, about, study tools…), in light and dark, wide and narrow.

For every page it records: horizontal overflow, page errors, text below WCAG AA contrast, controls with no accessible
name, focusable controls with no visible focus ring, and the document direction/language. Screenshots go to SHOTS.
Loads the built extension (dist/); all network requests are blocked, nothing leaves the machine.

Run:  CHROME=<Chrome for Testing / Chromium> SHOTS=/tmp/audit python3 tests/audit_pages.py [page.html …]
Exit code 1 if any page has a finding.
"""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.environ.get("DIST", os.path.join(HERE, "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
SHOTS = os.environ.get("SHOTS", tempfile.mkdtemp(prefix="audit-"))
PAGES = sys.argv[1:] or ["popup.html", "options.html", "welcome.html", "p_about.html", "slides.html", "course.html",
                         "video.html", "focus.html", "organizer.html", "calculator.html", "p_buses.html", "p_food.html",
                         "p_downloads.html", "p_recordings.html", "p_cal_moodle.html", "p_cal_cs.html",
                         "p_cal_webwork.html", "release_notes.html", "outlook_draft.html", "today.html"]

AUDIT = r"""() => {
const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity !== 0 && !e.closest('[hidden],details:not([open]) > :not(summary)'); };
const rgb = c => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : [0,0,0,0]; };
const lum = ([r,g,b]) => { const f = x => (x/=255) <= .03928 ? x/12.92 : ((x+.055)/1.055)**2.4; return .2126*f(r)+.7152*f(g)+.0722*f(b); };
const blend = (top, bot) => { const a = top[3] ?? 1; return [0,1,2].map(i => top[i]*a + bot[i]*(1-a)); };
const bgOf = e => { const layers = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n);
    if (s.backgroundImage !== 'none') return null;  // gradient / image: can't judge
    const c = rgb(s.backgroundColor); if ((c[3] ?? 1) > 0) { layers.push(c); if ((c[3] ?? 1) >= 1) break; } }
  let out = [255,255,255]; for (const l of layers.reverse()) out = blend(l, out); return out; };
const label = e => (e.tagName.toLowerCase() + (e.id ? '#'+e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : '')).slice(0, 60);
const out = {contrast: [], unnamed: [], dir: document.documentElement.dir || getComputedStyle(document.documentElement).direction,
  lang: document.documentElement.lang, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth};
const seen = new Set();
for (const e of document.querySelectorAll('body *')) {
  if (!vis(e) || ['SCRIPT','STYLE','svg','path'].includes(e.tagName)) continue;
  const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  if (own) { const s = getComputedStyle(e); const bg = bgOf(e); if (bg) {
      const fg = blend(rgb(s.color), bg); const L1 = lum(fg), L2 = lum(bg); const cr = (Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
      const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
      const need = big ? 3 : 4.5; const key = label(e)+s.color+s.backgroundColor;
      if (cr < need && !seen.has(key) && !e.closest('[disabled],[aria-disabled=true]')) { seen.add(key);
        out.contrast.push({el: label(e), text: [...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').slice(0,40), ratio: +cr.toFixed(2), need}); } } }
  if (e.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=tab]')) {
    const name = (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.textContent || e.title || e.innerText || e.value || e.getAttribute('placeholder') || e.labels?.[0]?.innerText || e.querySelector('img[alt]')?.alt || '').trim();
    if (!name) out.unnamed.push(label(e)); }
}
out.contrast = out.contrast.slice(0, 12); out.unnamed = out.unnamed.slice(0, 12);
return out; }"""

FOCUS = r"""async () => {
const els = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex="0"]')]
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).slice(0, 25);
const bad = [];
for (const e of els) {
  e.blur(); const a = getComputedStyle(e); const before = [a.outlineStyle, a.outlineWidth, a.boxShadow, a.borderColor].join('|');
  e.focus({focusVisible: true}); if (document.activeElement !== e) continue;
  const b = getComputedStyle(e); const after = [b.outlineStyle, b.outlineWidth, b.boxShadow, b.borderColor].join('|');
  const ring = (b.outlineStyle !== 'none' && parseFloat(b.outlineWidth) > 0) || b.boxShadow !== 'none';
  if (!ring || before === after) bad.push((e.tagName.toLowerCase() + (e.id ? '#' + e.id : '')).slice(0, 40));
  e.blur(); }
return bad.slice(0, 10); }"""


async def main():
    os.makedirs(SHOTS, exist_ok=True)
    report = {}
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-audit-"), executable_path=CHROME, headless=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        eid = sw.url.split("/")[2]
        for theme in ("light", "dark"):
            await sw.evaluate(f"chrome.storage.local.set({{theme: '{theme}'}})")
            for name in PAGES:
                sizes = [(400, 600)] if name == "popup.html" else [(1280, 860), (320, 720)]
                for w, h in sizes:
                    pg = await ctx.new_page()
                    await pg.emulate_media(color_scheme=theme)
                    await pg.set_viewport_size({"width": w, "height": h})
                    errs = []
                    pg.on("pageerror", lambda e, errs=errs: errs.append(str(e)[:120]))
                    await pg.goto(f"chrome-extension://{eid}/html/{name}")
                    await pg.wait_for_timeout(700)
                    r = await pg.evaluate(AUDIT)
                    r["no_focus_ring"] = await pg.evaluate(FOCUS)
                    r["errors"] = errs
                    await pg.screenshot(path=os.path.join(SHOTS, f"{name[:-5]}-{theme}-{w}.png"), full_page=w > 320)
                    report[f"{name} {theme} {w}"] = r
                    await pg.close()
        await ctx.close()
    bad = 0
    for k, r in report.items():
        issues = {x: r[x] for x in ("contrast", "unnamed", "no_focus_ring", "errors") if r[x]}
        if r["overflow"] > 0:
            issues["overflow_px"] = r["overflow"]
        if r["dir"] != "rtl":
            issues["dir"] = r["dir"]
        if not r["lang"]:
            issues["lang"] = "missing"
        if issues:
            bad += 1
            print(k, json.dumps(issues, ensure_ascii=False))
    print(f"\n{len(report) - bad} / {len(report)} page views clean. Screenshots: {SHOTS}")
    sys.exit(1 if bad else 0)


asyncio.run(main())
