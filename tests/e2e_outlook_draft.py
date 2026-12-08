"""Outlook drafts page (html/outlook_draft.html) against a fake Microsoft Graph. No real Microsoft traffic.

Two builds are checked:
  1. the normal build (no client id)  -> the page says "not configured" and makes no request at all;
  2. a test build with a fake client id -> explicit read, edit, review, create draft, never a send endpoint.

    npx vite build                                          # 1 -> dist/
    TFDL_OUT_DIR=.test-dist TFDL_MS_CLIENT_ID=00000000-0000-4000-8000-000000000000 \\
        npx vite build --mode development                   # 2 -> .test-dist/
    CHROME=<Chrome for Testing> python3 tests/e2e_outlook_draft.py
"""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.environ.get("DIST", os.path.join(HERE, "..", "dist"))
TEST_DIST = os.environ.get("TEST_DIST", os.path.join(HERE, "..", ".test-dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
MID = "AAMkAGI2TG93AAAtestMessageId0001="
R = {}


def ok(n, c, info=None):
    R[n] = {"pass": bool(c), **({"info": info} if info is not None else {})}


async def launch(p, dist):
    ctx = await p.chromium.launch_persistent_context(
        tempfile.mkdtemp(prefix="prof-oldraft-"), executable_path=CHROME, headless=True,
        args=[f"--disable-extensions-except={dist}", f"--load-extension={dist}", "--headless=new",
              # Tests must never reach real services.
              "--host-resolver-rules=MAP login.microsoftonline.com ~NOTFOUND, MAP claude.ai ~NOTFOUND, MAP chatgpt.com ~NOTFOUND"],
        viewport={"width": 1100, "height": 900})
    sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
    return ctx, sw, sw.url.split("/")[2]


async def unconfigured(p):
    ctx, sw, eid = await launch(p, DIST)
    reqs = []
    ctx.on("request", lambda rq: reqs.append(rq.url) if "microsoft" in rq.url else None)
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(f"chrome-extension://{eid}/html/outlook_draft.html")
    await pg.wait_for_timeout(500)
    ok("U1_not_configured_shown", await pg.is_visible("#cfg_box") and not await pg.is_visible("#conn_box"))
    ok("U2_redirect_uri_shown", f"{eid}.chromiumapp.org" in await pg.text_content("#redirect_uri"))
    ok("U3_no_microsoft_requests", not reqs, reqs[:3])
    ok("U4_no_page_errors", not errs, errs[:3])
    await ctx.close()


async def configured(p):
    if not os.path.exists(os.path.join(TEST_DIST, "manifest.json")):
        ok("C0_test_build_present", False, f"build {TEST_DIST} first (see docstring)")
        return
    ctx, sw, eid = await launch(p, TEST_DIST)
    graph = []
    sends = []

    async def fake_graph(route):
        rq = route.request
        graph.append((rq.method, rq.url, rq.post_data))
        path = rq.url.split("graph.microsoft.com/v1.0", 1)[-1].split("?")[0]
        if "/send" in path.lower():
            sends.append(rq.url)
        hdr = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*",
               "Access-Control-Allow-Methods": "GET, POST", "Content-Type": "application/json"}
        if rq.method == "OPTIONS":
            return await route.fulfill(status=204, headers=hdr)
        if path == "/me/mailFolders/inbox/messages":
            body = {"value": [{"id": MID, "subject": "שאלה על תרגיל 3",
                               "from": {"emailAddress": {"name": "Test Lecturer", "address": "lecturer@example.test"}},
                               "receivedDateTime": "2026-12-01T10:00:00Z"}]}
        elif path.endswith("/createReply"):
            body = {"id": "DRAFT1", "webLink": "https://outlook.office.com/mail/drafts/id/DRAFT1"}
        elif path.startswith("/me/messages/"):
            body = {"id": MID, "subject": "שאלה על תרגיל 3",
                    "from": {"emailAddress": {"name": "Test Lecturer", "address": "lecturer@example.test"}},
                    "toRecipients": [{"emailAddress": {"name": "Student", "address": "student@example.test"}}],
                    "ccRecipients": [{"emailAddress": {"name": "Test TA", "address": "ta@example.test"}}],
                    "receivedDateTime": "2026-12-01T10:00:00Z",
                    "body": {"contentType": "text", "content": "שלום,\n<img src=x onerror=window.__pwned=1> מתי ההגשה?"},
                    "webLink": "https://outlook.office.com/mail/inbox/id/x"}
        else:
            return await route.fulfill(status=404, headers=hdr, body='{"error":{"code":"NotFound"}}')
        await route.fulfill(status=200, headers=hdr, body=json.dumps(body))

    await ctx.route("https://graph.microsoft.com/**", fake_graph)
    # A signed-in session, as connect() leaves it (tokens in session memory, account in local storage).
    await sw.evaluate("""Promise.all([
        chrome.storage.session.set({ol_tokens:{access:'FAKE-ACCESS',refresh:'FAKE-REFRESH',expiresAt:Date.now()+3600e3}}),
        chrome.storage.local.set({ol_account:{name:'Test Student',email:'student@example.test'}, ai_provider:'claude'})])""")
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(f"chrome-extension://{eid}/html/outlook_draft.html?mid={MID}")
    await pg.wait_for_timeout(600)
    ok("C1_connected_shown", "student@example.test" in await pg.text_content("#conn_status"))
    ok("C2_no_read_on_load", not graph, graph[:2])
    ok("C3_open_email_button", await pg.is_visible("#read_open"))
    # Picker: subjects only, then an explicit click reads one message.
    await pg.click("#list_recent")
    await pg.wait_for_selector("#recent_list button")
    lst = graph[-1][1]
    ok("C4_list_has_no_bodies", "body" not in lst.split("$select=")[-1].lower(), lst)
    await pg.click("#recent_list button")
    # (wait_for_function is blocked by the extension page's CSP, so poll with evaluate)
    for _ in range(50):
        if "מתי ההגשה" in (await pg.text_content("#msg_body") or ""):
            break
        await pg.wait_for_timeout(100)
    ok("C5_message_shown_as_text", await pg.evaluate("!window.__pwned && !document.querySelector('#msg_body img')"))
    ok("C6_from_shown", "lecturer@example.test" in await pg.text_content("#msg_from"))
    # Next step: another recipient (the TA) -> reply-all is suggested, but "reply" stays selected until the user picks.
    nxt = await pg.text_content("#tsk-next") if await pg.is_visible("#tsk-next") else ""
    mode = await pg.evaluate("document.querySelector('input[name=mode]:checked').value")
    ok("C6b_next_suggests_reply_all_without_choosing", "תשובה לכולם" in nxt and mode == "reply", [nxt[:90], mode])
    await pg.keyboard.press("Tab")
    await pg.focus("#tsk-next button.sl-btn")
    await pg.keyboard.press("Escape")
    ok("C6c_next_dismissed_with_escape", not await pg.is_visible("#tsk-next"))
    # Edit, review, then create.
    draft = "שלום,\nההגשה ביום חמישי?\nתודה,\nסטודנט"
    await pg.fill("#body", draft)
    await pg.click("#review")
    ok("C7_review_shows_exact_text", await pg.text_content("#rv_body") == draft)
    ok("C8_nothing_created_before_confirm", not any(m == "POST" for m, _, _ in graph))
    await pg.click("#back")
    await pg.fill("#body", draft + "\n(נערך)")
    await pg.click("#review")
    await pg.click("#create")
    await pg.wait_for_selector("#result_box:not([hidden])", timeout=5000)
    posts = [(u, d) for m, u, d in graph if m == "POST"]
    ok("C9_one_createReply", len(posts) == 1 and posts[0][0].endswith("/createReply"), [u for u, _ in posts])
    sent = json.loads(posts[0][1]) if posts else {}
    ok("C10_draft_is_edited_text", sent.get("message", {}).get("body", {}).get("content") == draft + "\n(נערך)")
    ok("C11_open_draft_link", (await pg.get_attribute("#open_draft", "href") or "").startswith("https://outlook.office.com/"))
    ok("C12_no_send_endpoint", not sends, sends)
    nxt = await pg.text_content("#tsk-next") if await pg.is_visible("#tsk-next") else ""
    ok("C12b_next_after_save_never_sends", "טיוטה נוספת" in nxt and "לא ישלח" in nxt, nxt[:120])
    # AI help shows exactly what would be shared before anything is sent.
    await pg.evaluate("document.getElementById('compose_box').hidden=false; document.getElementById('ai_box').open=true")
    await pg.wait_for_timeout(100)
    prompt = await pg.input_value("#ai_prompt")
    ok("C13_ai_prompt_preview", "מתי ההגשה" in prompt and "Claude" in await pg.text_content("#ai_name"))
    await pg.click("#tsk-next button:has-text('טיוטה נוספת')")
    await pg.wait_for_timeout(100)
    ok("C12c_another_draft_starts_over", not await pg.is_visible("#compose_box") and await pg.is_visible("#pick_box")
       and len([1 for m, _, _ in graph if m == "POST"]) == 1)
    # Disconnect removes the session.
    await pg.click("#disconnect")
    await pg.wait_for_timeout(400)
    st = await sw.evaluate("Promise.all([chrome.storage.session.get('ol_tokens'), chrome.storage.local.get('ol_account')])")
    ok("C14_disconnect_clears", not st[0] and not st[1], st)
    ok("C15_picker_hidden_after_disconnect", not await pg.is_visible("#pick_box"))
    ok("C16_no_page_errors", not errs, errs[:3])
    await ctx.close()


async def main():
    async with async_playwright() as p:
        await unconfigured(p)
        await configured(p)
    print(json.dumps(R, ensure_ascii=False, indent=1))
    failed = [k for k, v in R.items() if not v["pass"]]
    print("FAILED:" if failed else "ALL PASS", failed or "")
    sys.exit(1 if failed else 0)


asyncio.run(main())
