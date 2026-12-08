"""Regression test for formulas in AI-built study sites (the "red raw LaTeX in a green callout" bug).

Builds a Hebrew RTL page like the one in the bug report, with the exact <head> tags that every "build a study site"
prompt tells the AI to paste (src/math/math-rules.mjs). The KaTeX CDN address is answered from node_modules/katex
(same pinned version), so the Subresource Integrity hashes in the prompt are checked too. No other network access.
Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_math.py
"""
import asyncio, json, mimetypes, os, subprocess
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
KATEX_DIST = os.path.join(ROOT, "node_modules", "katex", "dist")
SITE = "https://study.test"
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


def node(js):
    return subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, check=True,
                          capture_output=True, text=True).stdout


HEAD = node('import {headTags} from "./src/math/math-rules.mjs"; process.stdout.write(headTags());')
VERSION = node('import {KATEX_VERSION} from "./src/math/math-rules.mjs"; process.stdout.write(KATEX_VERSION);')
# The callout from the bug report, verbatim (Unicode prime after a thin space), as bare TeX in a box.
CALLOUT = r"\vec r(t)=\vec V t+\vec r\,′(t),\qquad \vec v(t)=\vec V+\vec v\,′(t),\qquad \vec a(t)=\vec a\,′(t)"
PAGE = f"""<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>טרנספורמציית גלילאו</title>
{HEAD}
<style>.callout{{border:2px solid #3a7d55;background:#e8f3ec;padding:12px;border-radius:12px}}</style></head><body>
<h2>מקרה פרטי: טרנספורמציית גלילאו</h2>
<p id="mixed">אם מערכת הייחוס S′ נעה <b>במהירות קבועה</b> \\(\\vec V\\) ביחס ל־S, אז \\(\\vec A=\\frac{{d\\vec V}}{{dt}}=0\\) ו־\\(\\vec R(t)=\\vec V t\\):</p>
<div class="callout" id="callout">{CALLOUT}</div>
<div class="callout" id="delimited">\\[\\vec r(t)=\\vec V t+\\vec r\\,'(t),\\qquad \\dot{{x}}=\\frac{{dx}}{{dt}}\\]</div>
<p id="money">המחיר הוא 5$ וזה לא נוסחה.</p>
<pre id="code">\\vec r = \\frac{{a}}{{b}}</pre>
<div class="callout" id="broken">\\[\\frac{{a}}{{b\\]</div>
<div id="quiz"><button id="reveal" onclick="document.getElementById('answer').innerHTML='התשובה: \\\\(\\\\dot x = v\\\\)'">הצג תשובה</button>
<p id="answer"></p></div>
</body></html>"""

# Visible text that must never stay in a rendered math box: TeX commands (MathML annotations are hidden by KaTeX).
VISIBLE_TEX = r"""(sel) => { const el = document.querySelector(sel); const c = el.cloneNode(true);
  c.querySelectorAll('.katex-mathml').forEach(x => x.remove()); return c.textContent; }"""
RED = r"""() => [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 || e.classList.contains('katex-error'))
  .filter(e => /rgb\(204, 0, 0\)/.test(getComputedStyle(e).color)).map(e => e.textContent.slice(0, 40))"""


async def serve_katex(route):
    name = route.request.url.split(f"/katex@{VERSION}/dist/", 1)[1].split("?")[0]
    path = os.path.normpath(os.path.join(KATEX_DIST, name))
    if not path.startswith(os.path.normpath(KATEX_DIST)) or not os.path.isfile(path):
        return await route.fulfill(status=404)
    with open(path, "rb") as f:
        body = f.read()
    await route.fulfill(status=200, body=body, headers={
        "content-type": mimetypes.guess_type(path)[0] or "application/octet-stream",
        "access-control-allow-origin": "*"})


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, headless=True,
                                          args=["--host-resolver-rules=MAP * ~NOTFOUND"])
        ctx = await browser.new_context()
        await ctx.route(f"https://cdn.jsdelivr.net/npm/katex@{VERSION}/dist/**", serve_katex)
        await ctx.route(f"{SITE}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=PAGE))
        pg = await ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        await pg.goto(f"{SITE}/galileo.html")
        await pg.wait_for_selector("#callout .katex", timeout=10000)

        ok("A_katex_loaded_with_sri", await pg.evaluate("!!window.katex && !!window.TSKMath"))
        callout = await pg.evaluate(VISIBLE_TEX, "#callout")
        ok("B_screenshot_callout_rendered", await pg.locator("#callout .katex-display, #callout .katex").count() > 0
           and "\\vec" not in callout and "\\qquad" not in callout and "\\," not in callout, callout[:80])
        ok("C_callout_math_is_ltr", await pg.evaluate("getComputedStyle(document.querySelector('#callout .katex')).direction") == "ltr")
        ok("D_delimited_display_rendered", "\\" not in await pg.evaluate(VISIBLE_TEX, "#delimited")
           and await pg.locator("#delimited .katex-display").count() == 1)
        mixed = await pg.evaluate(VISIBLE_TEX, "#mixed")
        ok("E_mixed_hebrew_inline", await pg.locator("#mixed .katex").count() == 3 and "\\" not in mixed
           and "במהירות קבועה" in mixed and await pg.evaluate("document.getElementById('mixed').dir || getComputedStyle(document.getElementById('mixed')).direction") == "rtl",
           mixed[:80])
        ok("F_plain_dollar_and_code_untouched",
           await pg.locator("#money .katex").count() == 0 and await pg.locator("#code .katex").count() == 0
           and "\\frac" in await pg.text_content("#code"))
        broken = pg.locator("#broken .tex-fallback")
        ok("G_broken_tex_readable_not_red", await broken.count() == 1
           and await broken.evaluate("e => getComputedStyle(e).color !== 'rgb(204, 0, 0)' && e.title.length > 10"),
           await broken.get_attribute("title") if await broken.count() else None)
        ok("H_no_red_katex_errors", await pg.evaluate(RED) == [], await pg.evaluate(RED))
        await pg.click("#reveal")
        await pg.wait_for_selector("#answer .katex", timeout=5000)
        ok("I_math_added_later_rendered", "\\dot" not in await pg.evaluate(VISIBLE_TEX, "#answer"))
        ok("J_no_page_errors", errors == [], errors)

        # Without KaTeX (offline): the formula source stays readable, not red, with an explanation.
        off = await browser.new_context()
        await off.route(f"{SITE}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=PAGE))
        await off.route("https://cdn.jsdelivr.net/**", lambda r: r.abort())
        po = await off.new_page()
        await po.goto(f"{SITE}/galileo.html")
        await po.wait_for_selector("#callout[data-math]", timeout=10000)
        ok("K_offline_fallback_explains", await po.locator("#callout.tex-fallback").count() == 1
           and "KaTeX" in (await po.get_attribute("#callout", "title") or ""))

        print(json.dumps(R, ensure_ascii=False, indent=1))
        print("PASSED", sum(v["pass"] for v in R.values()), "/", len(R))
        await browser.close()


asyncio.run(main())
