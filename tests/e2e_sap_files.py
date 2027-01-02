"""SAP "הבקשות שלי": one click saves every document of a request (or of all requests) as one ZIP.

Loads the built extension (dist/) in Chromium against an invented copy of the SAP service. Nothing reaches the network.
Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_sap_files.py
"""
import asyncio, io, json, os, re, tempfile, zipfile
from urllib.parse import unquote
from playwright.async_api import async_playwright

DIST = os.environ.get("DIST", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
O = "https://portalex.technion.ac.il"
APP = f"{O}/sap/bc/ui5_ui5/sap/her_myrequest/index.html?sap-language=HE"
SVC = "/sap/opu/odata/sap/PIQ_REQUEST_SRV/"
PAGE = "<!doctype html><html dir=rtl><meta charset=utf-8><title>My Requests</title><body><h1>הבקשות שלי</h1></body></html>"
R, calls, mode = {}, [], {"v": "ok"}
FILES = {"a1": b"%PDF-hebrew" * 50, "a2": b"%PDF-english" * 70, "up": b"my upload", "b1": b"%PDF-other"}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


def doc(i, name, key="DocumentName"):
    return {"__metadata": {"uri": f"{O}{SVC}Doc('{i}')"}, key: name, "MimeType": "application/pdf"}


def req(d):
    return {"__metadata": {"uri": f"{O}{SVC}RequestSet(AppId='1',ContextId='PIQ_X',DecisionId='{d}',FormSubmId='9')"},
            "DecisionId": d, "ContextDesc": "בקשה: לאישור", "Field03": "Nov 17, 2026"}


async def service(route):
    url = unquote(route.request.url)
    calls.append((route.request.method, url))
    if "her_myrequest" in url:
        return await route.fulfill(content_type="text/html; charset=utf-8", body=PAGE)
    if mode["v"] == "login":
        return await route.fulfill(content_type="text/html", body="<form>login</form>")
    m = re.search(r"Doc\('(\w+)'\)/\$value", url)
    if m:
        if mode["v"] == "broken" and m[1] == "a2":
            return await route.fulfill(status=500, body="x")
        return await route.fulfill(content_type="application/pdf", body=FILES[m[1]])
    if "/GenDocSet" in url:
        res = ([doc("a1", "תעודת ציונים.pdf"), doc("a2", "תעודת ציונים.pdf")] if "'111'" in url
               else [doc("b1", "../אישור/לימודים.pdf")] if "'222'" in url else [])
    elif "/RequiredDocSet" in url:
        res = [doc("up", "צירוף.pdf", "FileName"), doc("zz", "", "FileName")] if "'111'" in url else []
    else:
        res = [req("111"), req("222"), req("333")] if "AppId eq '01'" in url else []
    await route.fulfill(content_type="application/json", body=json.dumps({"d": {"results": res}}))


async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-sapf-"), executable_path=CHROME, headless=True, accept_downloads=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        if not ctx.service_workers:
            await ctx.wait_for_event("serviceworker", timeout=15000)
        await ctx.route(f"{O}/**", service)
        pg = await ctx.new_page()
        await pg.goto(APP + "#/RequestSet/1/PIQ_X/111/9/0000000053/0007/Nov%2017,%202026")
        ui = pg.locator("#tsk-sapfiles-root")
        await ui.locator("#one").wait_for(timeout=10000)

        async def grab(button):
            async with pg.expect_download(timeout=15000) as d:
                await ui.locator(button).click()
            dl = await d.value
            z = zipfile.ZipFile(io.BytesIO(open(await dl.path(), "rb").read()))
            return dl.suggested_filename, z, {n: z.read(n) for n in z.namelist()}

        name, z, got = await grab("#one")
        ok("A_one_request_zip_has_exact_files", z.testzip() is None and name == "technion-request-111.zip" and got == {
            "תעודת ציונים.pdf": FILES["a1"], "תעודת ציונים (2).pdf": FILES["a2"], "קבצים שצירפתי/צירוף.pdf": FILES["up"]},
           [name, list(got)])
        ok("B_reports_success", "נשמרו 3 קבצים" in await ui.locator("#msg").inner_text())

        name, z, got = await grab("#all")
        d1, d2 = "2026-11-17 בקשה לאישור 111/", "2026-11-17 בקשה לאישור 222/"
        ok("C_all_requests_in_folders", z.testzip() is None and set(got) == {
            d1 + "תעודת ציונים.pdf", d1 + "תעודת ציונים (2).pdf", d1 + "קבצים שצירפתי/צירוף.pdf", d2 + "אישור לימודים.pdf"},
           [name, list(got)])

        mode["v"] = "broken"
        _, _, got = await grab("#one")
        ok("D_partial_failure_is_reported", len(got) == 2 and "2 מתוך 3" in await ui.locator("#msg").inner_text(),
           await ui.locator("#msg").inner_text())
        mode["v"] = "login"
        await ui.locator("#one").click()
        await pg.wait_for_timeout(800)
        ok("E_expired_login_is_explained", "ההתחברות" in await ui.locator("#msg").inner_text())
        mode["v"] = "ok"
        await pg.evaluate("location.hash = '#/RequestSet/1/PIQ_X/333/9/x'")
        await pg.wait_for_timeout(200)
        await ui.locator("#one").click()
        await pg.wait_for_timeout(800)
        ok("F_request_without_files", "לא נמצאו קבצים" in await ui.locator("#msg").inner_text())
        await pg.evaluate("location.hash = '#/RequestSet/1/X/1%27)%20or%20(/9/x'")
        await pg.wait_for_timeout(200)
        ok("G_no_request_button_for_odd_address", await ui.locator("#one").is_hidden() and await ui.locator("#all").is_visible())
        ok("H_read_only", {m for m, _ in calls} == {"GET"})
        boxes = [await pg.locator(s).bounding_box() for s in ("#tsk-sapfiles-root", "#tsk-sapnav-root")]
        ok("I_does_not_cover_nav_button", boxes[0]["y"] + boxes[0]["height"] <= boxes[1]["y"], boxes)
        await pg.evaluate("location.hash = '#/RequestSet/1/PIQ_X/111/9/x'")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path="/tmp/sapfiles.png")
        fr = await ctx.new_page()
        await ctx.route(f"{O}/irj/portal/external", lambda r: r.fulfill(content_type="text/html", body=f"<iframe src='{APP}#/RequestSet/1/PIQ_X/111/9/x' width=900 height=500></iframe>"))
        await fr.goto(f"{O}/irj/portal/external")
        await fr.frame_locator("iframe").locator("#tsk-sapfiles-root #one").wait_for(timeout=10000)
        ok("J_works_inside_the_portal_frame", True)
        print(json.dumps(R, ensure_ascii=False, indent=1))
        print("PASSED", sum(v["pass"] for v in R.values()), "/", len(R))
        await ctx.close()


asyncio.run(main())
