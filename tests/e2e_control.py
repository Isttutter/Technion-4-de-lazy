"""The "let Claude control a tab" feature: what Claude may see and do once the shared tab leaves Technion, and risky form submits.

Loads the built extension (dist/) in Chromium, starts tests/fake_connector.mjs as a stand-in for the local Claude
connector (127.0.0.1 only), shares a Moodle tab served from invented fixture pages, and sends bridge commands.
Nothing reaches the network.

Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_control.py
"""
import asyncio, json, os, re, subprocess, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.environ.get("DIST", os.path.join(HERE, "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
MOODLE = "https://moodle26.technion.ac.il"
OFFSITE = "https://mail.example.org"
PORT, TOKEN = 17399, "test-pairing-code"
PAGE = """<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>קורס בדיקה</title><body>
<h1>קורס בדיקה</h1><p>תוכן לדוגמה.</p>
<form id="f" action="/mod/forum/delete.php" method="post"><input name="q" aria-label="TFDLFIELD"></form>
</body></html>"""
OFF = """<!doctype html><meta charset="utf-8"><title>PRIVATE-INBOX-TITLE</title><p>private mail</p>"""
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


async def main():
    conn = subprocess.Popen(["node", os.path.join(HERE, "fake_connector.mjs"), str(PORT), TOKEN],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    assert json.loads(conn.stdout.readline())["event"] == "listening"
    loop = asyncio.get_running_loop()

    async def send(cmd, args=None, timeout=8000):
        conn.stdin.write(json.dumps({"cmd": cmd, "args": args or {}, "timeout": timeout}) + "\n")
        conn.stdin.flush()
        return json.loads(await loop.run_in_executor(None, conn.stdout.readline))

    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-ctl-"), executable_path=CHROME, headless=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        eid = sw.url.split("/")[2]
        await ctx.route(f"{MOODLE}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=PAGE))
        await ctx.route(f"{OFFSITE}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=OFF))
        submitted = []
        ctx.on("request", lambda rq: submitted.append(rq.url) if rq.method == "POST" else None)
        await sw.evaluate(f"chrome.storage.local.set({{ai_control_token: '{TOKEN}', ai_control_port: {PORT}}})")

        tab = await ctx.new_page()
        await tab.goto(f"{MOODLE}/course/view.php?id=7")
        await tab.wait_for_timeout(800)
        tab_id = await sw.evaluate(f"chrome.tabs.query({{url: '{MOODLE}/*'}}).then(t => t[0].id)")
        ext = await ctx.new_page()
        await ext.goto(f"chrome-extension://{eid}/html/popup.html")
        shared = await ext.evaluate(f"chrome.runtime.sendMessage({{type: 'tfdl_share', tabId: {tab_id}}})")
        connected = json.loads(await loop.run_in_executor(None, conn.stdout.readline))
        ok("A_shares_and_connects", shared.get("ok") and connected.get("event") == "connected", [shared, connected])

        info = await send("tab_info")
        ok("B_tab_info_on_site", info.get("ok") and info["result"]["url"].startswith(MOODLE), info)

        # A form with no submit button whose action deletes something: Enter must ask the user first.
        page = (await send("read_page"))["result"]
        ref = int(re.search(r"\[#(\d+) textbox\(text\) \"TFDLFIELD\"", page).group(1))
        typed = await send("type_text", {"ref": ref, "text": "x", "press_enter": True}, timeout=2500)
        asking = await tab.evaluate("!!document.getElementById('tfdl-control-root')?.shadowRoot?.getElementById('ov')?.classList.contains('open')")
        ok("C_buttonless_risky_form_asks_first", typed.get("pending") and asking and not submitted,
           {"reply": typed, "dialog": asking, "posts": submitted})
        if asking:  # decline with the keyboard, as a keyboard user would: focus starts on "No", Escape refuses
            focused = await tab.evaluate("document.getElementById('tfdl-control-root').shadowRoot.activeElement?.id")
            role = await tab.evaluate("document.getElementById('tfdl-control-root').shadowRoot.querySelector('.card').getAttribute('role')")
            await tab.keyboard.press("Escape")
            await tab.wait_for_timeout(300)
            still = await tab.evaluate("document.getElementById('tfdl-control-root').shadowRoot.getElementById('ov').classList.contains('open')")
            ok("G_dialog_keyboard_safe_default", focused == "deny" and role == "alertdialog" and not still and not submitted,
               {"focused": focused, "role": role, "open_after_escape": still, "posts": submitted})

        # The user follows a link out of Technion in the shared tab.
        await tab.goto(f"{OFFSITE}/inbox")
        await tab.wait_for_timeout(500)
        info2 = await send("tab_info")
        ok("D_tab_info_hides_offsite", info2.get("ok") and "mail.example.org" not in json.dumps(info2)
           and "PRIVATE-INBOX-TITLE" not in json.dumps(info2), info2)
        await tab.bring_to_front()
        shot = await send("screenshot")
        ok("E_no_screenshot_offsite", shot.get("ok") is False and "image" not in json.dumps(shot)[:200], shot.get("error"))
        rp = await send("read_page")
        ok("F_no_read_offsite", rp.get("ok") is False and "mail.example.org" not in json.dumps(rp), rp.get("error"))

        print(json.dumps(R, ensure_ascii=False, indent=1))
        print("PASSED", sum(v["pass"] for v in R.values()), "/", len(R))
        await ctx.close()
    conn.stdin.close()
    conn.wait(timeout=5)


asyncio.run(main())
