"""Batch downloads: a file that can't start must not stall the rest, and awkward names must still download.

Loads the built extension (dist/) in Chromium, sends a "multi_download" batch whose first file has a name Chrome
rejects, and checks that the next file still downloads. Moodle is served locally (invented content); nothing reaches
the network.

Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_downloads.py
"""
import asyncio, json, os, tempfile
from playwright.async_api import async_playwright

DIST = os.environ.get("DIST", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
MOODLE = "https://moodle26.technion.ac.il"
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


async def main():
    async with async_playwright() as p:
        dl_dir = tempfile.mkdtemp(prefix="dl-")
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-dl-"), executable_path=CHROME, headless=True, accept_downloads=True,
            downloads_path=dl_dir,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        await ctx.route(f"{MOODLE}/**", lambda r: r.fulfill(
            status=200, headers={"content-type": "text/plain", "content-disposition": "attachment"}, body="fixture file"))
        # First batch can't start (unknown source → invalid link); the next batch must still download, including
        # names Chrome would refuse as-is (a folder ending with ".", a leading dot, a reserved name, "..").
        bad = {"sys": 9, "sub_pre": "", "list": [{"u": "1&a", "n": "x/broken.txt"}]}
        chunk = {"sys": 0, "sub_pre": "", "list": [
            {"u": "1&b", "n": "Technion 4 de lazy/פרק 3./second.txt"},
            {"u": "1&c", "n": "Technion 4 de lazy/../.hidden/CON.txt"},
        ]}
        # Sent from an extension page, like the Moodle/Panopto pages do.
        page = await ctx.new_page()
        eid = sw.url.split("/")[2]
        await page.goto(f"chrome-extension://{eid}/html/popup.html")
        await page.evaluate("c => chrome.runtime.sendMessage({mess_t: 'multi_download', chunk: c})", bad)
        await page.evaluate("c => chrome.runtime.sendMessage({mess_t: 'multi_download', chunk: c})", chunk)
        found = []
        for _ in range(40):
            # Playwright takes over the actual saving (random names, then "interrupted"), so check what was requested.
            found = await sw.evaluate("chrome.downloads.search({}).then(d => d.map(x => [x.url.split('=').pop(), x.state]))")
            if {"1&b", "1&c"} <= {u for u, _ in found}:
                break
            await page.wait_for_timeout(250)
        urls = {u for u, _ in found}
        ok("A_next_batch_downloads_after_a_failed_one", "1&b" in urls and "1&a" not in urls, found)
        ok("C_awkward_names_are_made_safe", "1&c" in urls, found)
        for _ in range(40):
            state = await sw.evaluate("chrome.storage.local.get({dl_queue: [], dl_current: 0})")
            if state["dl_current"] == 0 and not state["dl_queue"]:
                break
            await page.wait_for_timeout(250)
        ok("B_queue_drains", state["dl_current"] == 0 and not state["dl_queue"], state)
        print(json.dumps(R, ensure_ascii=False, indent=1))
        print("PASSED", sum(v["pass"] for v in R.values()), "/", len(R))
        await ctx.close()


asyncio.run(main())
