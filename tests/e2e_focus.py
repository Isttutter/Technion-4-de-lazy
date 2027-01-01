"""The study page (html/focus.html) timer + Spotify fallback, and the learning-profile page (html/learn.html),
in the built extension (dist/). All data here is invented; network is blocked.
Checks: timer presets/pause write chrome.storage; Spotify card shows the web-player fallback and (unconfigured build)
hides Connect; learning questionnaire saves a profile and previews the preamble; neither page throws.
Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_focus.py
"""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.environ.get("DIST", os.path.join(HERE, "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-focus-"), executable_path=CHROME, headless=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        eid = sw.url.split("/")[2]
        for pg0 in ctx.pages:
            if "welcome" in pg0.url:
                await pg0.close()
        store = lambda keys: sw.evaluate(f"chrome.storage.local.get({json.dumps(keys)})")

        # ---- focus.html ----
        fp = await ctx.new_page()
        ferrs = []
        fp.on("pageerror", lambda e: ferrs.append(str(e)))
        await fp.goto(f"chrome-extension://{eid}/html/focus.html")
        await fp.wait_for_selector("#timer_clock")

        # Timer: a preset starts a running countdown stored in chrome.storage.
        await fp.click("#timer_presets button[data-min='5']")
        await fp.wait_for_timeout(300)
        t = (await store(["timer"]))["timer"]
        ok("A_timer_preset_starts", t and t["running"] and t["durationMs"] == 5 * 60_000, t)
        ok("A_timer_clock_shows", (await fp.text_content("#timer_clock")).startswith("0"))
        await fp.click("#timer_pause")
        await fp.wait_for_timeout(300)
        t2 = (await store(["timer"]))["timer"]
        ok("A_timer_pause_stops", t2 and not t2["running"] and t2["remainingMs"] > 0, t2)
        # A custom length resets the remainder to it.
        await fp.fill("#timer_min", "30")
        await fp.dispatch_event("#timer_min", "change")
        await fp.wait_for_timeout(450)
        t3 = (await store(["timer"]))["timer"]
        ok("A_timer_custom_minutes", t3 and t3["durationMs"] == 30 * 60_000, t3)

        # Spotify: fallback links present; unconfigured build hides Connect and shows the hint.
        links = await fp.evaluate(
            "[...document.querySelectorAll('#sp_fallback a')].map(a => a.href)")
        ok("B_spotify_fallback_links",
           any("open.spotify.com" in u for u in links) and any("music.apple.com" in u for u in links), links)
        ok("B_spotify_connect_hidden_when_unconfigured", await fp.evaluate("document.getElementById('sp_connect').hidden"))
        ok("B_spotify_card_present", await fp.is_visible("#spotify"))

        ok("C_focus_no_page_errors", not ferrs, ferrs)

        # ---- learn.html ----
        lp = await ctx.new_page()
        lerrs = []
        lp.on("pageerror", lambda e: lerrs.append(str(e)))
        await lp.goto(f"chrome-extension://{eid}/html/learn.html")
        await lp.wait_for_selector("#lp_field")
        await lp.fill("#lp_field", "מדעי המחשב")
        await lp.fill("#lp_goal", "להצליח במתמ")
        await lp.check("#lp_styles input[value='steps']")
        await lp.dispatch_event("#learn_form", "input")
        await lp.wait_for_timeout(150)
        prev = await lp.text_content("#lp_preview")
        ok("D_learn_preview_updates", "מדעי המחשב" in prev and "להצליח במתמ" in prev, prev[:100])
        await lp.click("#lp_save")
        await lp.wait_for_timeout(200)
        prof = (await store(["learn_profile"]))["learn_profile"]
        ok("D_learn_saves_profile",
           prof and prof["field"] == "מדעי המחשב" and "steps" in prof["styles"] and prof["inject"] is True, prof)
        # Clearing wipes it.
        await lp.click("#lp_clear")
        await lp.wait_for_timeout(200)
        prof2 = (await store(["learn_profile"]))["learn_profile"]
        ok("D_learn_clear", prof2 and not prof2["field"] and not prof2["styles"], prof2)
        ok("E_learn_no_page_errors", not lerrs, lerrs)

        await ctx.close()

    print(json.dumps(R, ensure_ascii=False, indent=1))
    bad = [k for k, v in R.items() if not v["pass"]]
    print(("FAILED: " + ", ".join(bad)) if bad else f"PASSED {len(R)} / {len(R)}")
    sys.exit(1 if bad else 0)


asyncio.run(main())
