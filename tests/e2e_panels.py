"""Keyboard and screen-reader basics of the panels the extension adds to Technion pages: the floating AI button
(Moodle), the Panopto study panel and the "Claude wants to do something" confirm dialog.

Loads the built extension (dist/) in Chromium against invented fixture pages. All network access is blocked.
Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_panels.py
"""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.environ.get("DIST", os.path.join(HERE, "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
MOODLE = "https://moodle26.technion.ac.il"
PANOPTO = "https://panoptotech.cloud.panopto.eu"
PAGE = """<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>קורס בדיקה</title><body>
<main><h1>קורס בדיקה</h1><p>תוכן לדוגמה לבדיקה.</p></main></body></html>"""
VIEWER = """<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>הרצאה 1</title><body>
<video id="primaryVideo"></video></body></html>"""
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


# Contrast of a shadow-DOM element's text against its own (opaque) background, or white if transparent.
CONTRAST = r"""(el) => { const rgb = c => c.match(/[\d.]+/g).map(Number);
  const lum = ([r,g,b]) => { const f = x => (x/=255) <= .03928 ? x/12.92 : ((x+.055)/1.055)**2.4; return .2126*f(r)+.7152*f(g)+.0722*f(b); };
  const s = getComputedStyle(el); let bg = rgb(s.backgroundColor); if ((bg[3] ?? 1) === 0) bg = [255,255,255];
  const a = lum(rgb(s.color)), b = lum(bg); return +((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2); }"""


async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-panels-"), executable_path=CHROME, headless=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        await ctx.route(f"{MOODLE}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=PAGE))
        await ctx.route(f"{PANOPTO}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=VIEWER))
        await sw.evaluate("chrome.storage.local.set({ai_helper: true, ai_provider: 'claude'})")

        # ---- floating AI button on Moodle
        pg = await ctx.new_page()
        await pg.goto(f"{MOODLE}/course/view.php?id=7")
        await pg.wait_for_selector("#tsk-ai-root", state="attached", timeout=10000)
        caret = pg.locator("#tsk-ai-root").locator("#caret")
        hide = pg.locator("#tsk-ai-root").locator("#hide")
        ok("A_icon_buttons_have_names", await caret.get_attribute("aria-label") and await hide.get_attribute("aria-label"))
        await caret.focus()
        await pg.keyboard.press("Enter")
        opened = await caret.get_attribute("aria-expanded")
        panel_open = await pg.locator("#tsk-ai-root").locator("#panel").evaluate("e => e.classList.contains('open')")
        await pg.locator("#tsk-ai-root").locator("#preset").focus()
        await pg.keyboard.press("Escape")
        closed = await caret.get_attribute("aria-expanded")
        focus_back = await pg.evaluate("document.getElementById('tsk-ai-root').shadowRoot.activeElement?.id")
        ok("B_options_open_and_escape_closes", opened == "true" and panel_open and closed == "false" and focus_back == "caret",
           [opened, panel_open, closed, focus_back])
        pressed = await pg.evaluate("[...document.getElementById('tsk-ai-root').shadowRoot.querySelectorAll('#ais button')]"
                                    ".map(b => b.dataset.k + ':' + b.getAttribute('aria-pressed'))")
        ok("C_provider_buttons_report_selection",
           "claude:true" in pressed and sum(x.endswith(":true") for x in pressed) == 1, pressed)
        await caret.focus()
        ring = await caret.evaluate("e => { const s = getComputedStyle(e); return s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor; }")
        ok("D_focus_ring_visible_on_blue_bar", ring.startswith("solid 3px rgb(255, 255, 255)"), ring)
        main = pg.locator("#tsk-ai-root").locator("#main")
        ratios = {}
        for cls in ("ok", "err"):
            await main.evaluate(f"e => e.className = 'main {cls}'")
            ratios[cls] = await main.evaluate(CONTRAST.replace("getComputedStyle(el)", "getComputedStyle(el.querySelector('#send'))")
                                              .replace("let bg = rgb(s.backgroundColor)", "let bg = rgb(getComputedStyle(el).backgroundColor)"))
        ok("E_done_and_error_states_readable", all(r >= 4.5 for r in ratios.values()), ratios)
        sel = await pg.evaluate("""(() => { const b = document.getElementById('tsk-ai-root').shadowRoot.querySelector('#ais button.sel');
          const rgb = c => c.match(/[\\d.]+/g).map(Number);
          const lum = ([r,g,b]) => { const f = x => (x/=255) <= .03928 ? x/12.92 : ((x+.055)/1.055)**2.4; return .2126*f(r)+.7152*f(g)+.0722*f(b); };
          const s = getComputedStyle(b); const x = lum(rgb(s.color)), y = lum(rgb(s.backgroundColor));
          return +((Math.max(x,y)+.05)/(Math.min(x,y)+.05)).toFixed(2); })()""")
        ok("G_selected_ai_chip_readable", sel >= 4.5, sel)

        # ---- Panopto study panel
        pv = await ctx.new_page()
        await pv.goto(f"{PANOPTO}/Panopto/Pages/Viewer.aspx?id=00000000-0000-0000-0000-000000000001")
        await pv.wait_for_selector("#tfdl-study-root", state="attached", timeout=10000)
        open_btn = pv.locator("#tfdl-study-root").locator("#open")
        await open_btn.focus()
        await pv.keyboard.press("Enter")
        a1 = await open_btn.get_attribute("aria-expanded")
        await pv.keyboard.press("Escape")
        a2 = await open_btn.get_attribute("aria-expanded")
        st_role = await pv.locator("#tfdl-study-root").locator("#st").get_attribute("role")
        ok("F_study_panel_keyboard_and_status", a1 == "true" and a2 == "false" and st_role == "status", [a1, a2, st_role])
        nx = pv.locator("#tfdl-study-root").locator("#nx")
        nx_info = [await nx.get_attribute("role"), await nx.is_hidden(),
                   await pv.locator("#tfdl-study-root").locator("#nx_x").get_attribute("aria-label"),
                   await pv.locator("#tfdl-study-root").locator("#presets [data-key=summary]").count()]
        ok("H_next_step_hint_hidden_until_action_and_labelled", nx_info[0] == "status" and nx_info[1] and nx_info[2]
           and nx_info[3] == 1, nx_info)

        print(json.dumps(R, ensure_ascii=False, indent=1))
        print("PASSED", sum(v["pass"] for v in R.values()), "/", len(R))
        await ctx.close()


asyncio.run(main())
