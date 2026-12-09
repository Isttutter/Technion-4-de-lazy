"""Android tablet layout: browsers there open the toolbar popup as a full tab on a touch screen.
Checks that the popup fills the width and scrolls, that controls are finger-sized on touch screens, and that a mouse
(desktop) is unchanged. Usage: python3 tests/e2e_tablet.py   (env: DIST, CHROME)"""
import asyncio, json, os, shutil, sys
from playwright.async_api import async_playwright

DIST = os.environ.get("DIST", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
# How a touch tablet reports itself to CSS: (pointer: coarse), (hover: none).
TOUCH = "--blink-settings=primaryPointerType=2,availablePointerTypes=2,primaryHoverType=1,availableHoverTypes=1"
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


SMALL = """[...document.querySelectorAll('button,input,select')].filter(e => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.height < 44 && !['checkbox','radio','range','hidden'].includes(e.type);
}).length"""


async def measure(p, touch):
    prof = f"/tmp/prof-tablet-{int(touch)}"
    shutil.rmtree(prof, ignore_errors=True)
    args = [f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new"] + ([TOUCH] if touch else [])
    ctx = await p.chromium.launch_persistent_context(prof, executable_path=CHROME, headless=True, args=args,
                                                     viewport={"width": 800, "height": 1280})
    sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
    eid = sw.url.split("/")[2]
    errs, out = [], {}
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(f"chrome-extension://{eid}/html/popup.html")
    await pg.wait_for_timeout(900)
    out["coarse"] = await pg.evaluate("matchMedia('(pointer: coarse)').matches")
    out["wrapper_w"] = await pg.evaluate("Math.round(document.querySelector('.wrapper').getBoundingClientRect().width)")
    out["scrollable"] = await pg.evaluate(
        "document.scrollingElement.scrollHeight > innerHeight && getComputedStyle(document.documentElement).overflowY !== 'hidden'")
    out["small"] = {}
    for name in ["today", "focus", "slides"]:
        t = await ctx.new_page()
        t.on("pageerror", lambda e: errs.append(str(e)))
        await t.goto(f"chrome-extension://{eid}/html/{name}.html")
        await t.wait_for_timeout(700)
        out["small"][name] = await t.evaluate(SMALL)
    out["errs"] = errs
    await ctx.close()
    return out


async def main():
    async with async_playwright() as p:
        tab = await measure(p, True)
        desk = await measure(p, False)
    ok("tablet_reports_touch", tab["coarse"])
    ok("tablet_popup_fills_width", tab["wrapper_w"] >= 700, tab["wrapper_w"])
    ok("tablet_popup_scrolls", tab["scrollable"])
    ok("tablet_finger_sized_controls", all(v == 0 for v in tab["small"].values()), tab["small"])
    ok("desktop_popup_unchanged", (not desk["coarse"]) and desk["wrapper_w"] == 360 and not desk["scrollable"], desk["wrapper_w"])
    ok("no_page_errors", not tab["errs"] and not desk["errs"], tab["errs"] + desk["errs"])
    print(json.dumps(R, ensure_ascii=False, indent=1))
    passed = sum(v["pass"] for v in R.values())
    print(f"PASSED {passed} / {len(R)}")
    sys.exit(0 if passed == len(R) else 1)


asyncio.run(main())
