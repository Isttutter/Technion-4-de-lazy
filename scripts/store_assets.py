"""Chrome Web Store images from the real built extension: no mock-ups, no personal data, no network.

    npm run build
    CHROME=<Chrome for Testing or Chromium> python3 scripts/store_assets.py      # -> docs/store/

Screenshots are 1280x800 (the store's required size) of the extension's own pages in a fresh profile with no saved
login. The popup is narrower than 1280, so its real screenshot is centred on a plain background with a caption.
The small promo tile (440x280) is drawn from the bundled logo and the extension name. Review every image before
uploading: they show exactly what this build shows.
"""
import asyncio, base64, os, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
DIST = os.environ.get("DIST", os.path.join(ROOT, "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
OUT = os.environ.get("OUT", os.path.join(ROOT, "docs", "store"))

PAGES = [  # (file, caption) — full extension pages, captured at 1280x800
    ("welcome.html", "screenshot-1-welcome.png"),
    ("slides.html", "screenshot-3-ai-summary.png"),
    ("focus.html", "screenshot-4-study-mode.png"),
    ("calculator.html", "screenshot-5-gpa.png"),
]
FRAME = """<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><body style="margin:0;width:{w}px;height:{h}px;
display:flex;align-items:center;justify-content:center;gap:48px;background:#f0f2f5;font-family:'Segoe UI',system-ui,
'Noto Sans Hebrew',Arial,sans-serif;color:#050505">{inner}</body></html>"""


def data_url(path):
    with open(path, "rb") as f:
        return "data:image/png;base64," + base64.b64encode(f.read()).decode()


async def main():
    if not os.path.exists(os.path.join(DIST, "manifest.json")):
        sys.exit(f"Build first: {DIST}/manifest.json not found")
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-store-"), executable_path=CHROME, headless=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        eid = sw.url.split("/")[2]
        await sw.evaluate("chrome.storage.local.set({theme: 'light'})")

        for name, out in PAGES:
            pg = await ctx.new_page()
            await pg.set_viewport_size({"width": 1280, "height": 800})
            await pg.goto(f"chrome-extension://{eid}/html/{name}")
            await pg.wait_for_timeout(800)
            await pg.screenshot(path=os.path.join(OUT, out))
            await pg.close()
            print("✓", out)

        # The popup, real size, centred with a caption.
        pg = await ctx.new_page()
        await pg.set_viewport_size({"width": 400, "height": 680})
        await pg.goto(f"chrome-extension://{eid}/html/popup.html")
        await pg.wait_for_timeout(800)
        raw = os.path.join(tempfile.mkdtemp(), "popup.png")
        await pg.screenshot(path=raw)
        await pg.close()
        pg = await ctx.new_page()
        await pg.set_viewport_size({"width": 1280, "height": 800})
        caption = ("<div style='max-width:420px'><div style='font-size:40px;font-weight:800;line-height:1.2'>"
                   "כל הכלים במקום אחד</div><div style='font-size:22px;color:#65676b;margin-top:12px;line-height:1.5'>"
                   "מטלות, הקלטות, סיכומים עם AI, מחשבון ממוצע וקישורים שימושיים — מהחלון של התוסף.</div></div>")
        img = f"<img src='{data_url(raw)}' style='height:680px;border-radius:12px;box-shadow:0 12px 28px rgb(0 0 0/20%)'>"
        await pg.set_content(FRAME.format(w=1280, h=800, inner=caption + img))
        await pg.screenshot(path=os.path.join(OUT, "screenshot-2-popup.png"))
        print("✓ screenshot-2-popup.png")

        # Small promo tile 440x280.
        logo = data_url(os.path.join(DIST, "icons", "brand", "icon-128.png"))
        tile = (f"<img src='{logo}' style='width:96px;height:96px'><div><div style='font-size:30px;font-weight:800;"
                f"line-height:1.2'>Technion 4 de lazy</div><div style='font-size:17px;color:#65676b;margin-top:6px'>"
                f"כל מה שסטודנט בטכניון צריך</div></div>")
        await pg.set_viewport_size({"width": 440, "height": 280})
        await pg.set_content(FRAME.format(w=440, h=280, inner=tile).replace("gap:48px", "gap:20px"))
        await pg.screenshot(path=os.path.join(OUT, "promo-small-440x280.png"))
        print("✓ promo-small-440x280.png")
        await ctx.close()


asyncio.run(main())
