import asyncio, json, os, tempfile
from playwright.async_api import async_playwright
DIST = os.environ.get("DIST", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
OUTLOOK = "https://outlook.office.com"
EMAIL_HTML = """<!doctype html><html lang="he"><head><meta charset="utf-8"><title>בקשת מלגה - Outlook</title></head>
<body><div role="main">
<div role="heading" aria-level="2">בקשת מלגה לשנה הבאה</div>
<div aria-label="Message body"><p>שלום ישראל,</p>
<p>קיבלנו את בקשתך. כדי להשלים את הטיפול נדרש שתשלח אישור לימודים עדכני עד סוף השבוע.</p>
<p>בברכה,<br>משרד המלגות</p></div>
<!-- the reply editor + the user's own signature: the capture must NOT read this -->
<div role="textbox" contenteditable="true" aria-label="Message body, press Alt+F10">
<p>בברכה, ישראל ישראלי, סטודנט, 050-0000000 CBCB_SIGNATURE_MARKER</p></div>
</div></body></html>"""
R = {}
def ok(n, c, info=None):
    R[n] = {"pass": bool(c), **({"info": info} if info is not None else {})}

# The AI sites resolve to nothing: a chat tab the extension opens with chrome.tabs.create isn't caught by
# ctx.route, so without this it would load the real site. Tests must never reach real services.
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-outlook-"), executable_path=CHROME, headless=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new", "--host-resolver-rules=MAP claude.ai ~NOTFOUND, MAP chatgpt.com ~NOTFOUND, MAP gemini.google.com ~NOTFOUND, MAP www.perplexity.ai ~NOTFOUND, MAP notebooklm.google.com ~NOTFOUND"],
            viewport={"width": 1200, "height": 820})
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        eid = sw.url.split("/")[2]
        external = []
        await ctx.route(f"{OUTLOOK}/**", lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body=EMAIL_HTML))
        # stub the AI sites so the compose window doesn't hit the network
        for h in ("https://claude.ai/**", "https://chatgpt.com/**", "https://www.perplexity.ai/**", "https://gemini.google.com/**"):
            await ctx.route(h, lambda r: r.fulfill(status=200, content_type="text/html; charset=utf-8", body="<!doctype html><title>ai stub</title>"))
        ctx.on("request", lambda rq: external.append(rq.url) if not (
            rq.url.startswith(OUTLOOK) or rq.url.startswith("chrome-extension://") or rq.url.startswith("data:")
            or any(a in rq.url for a in ("claude.ai", "chatgpt.com", "perplexity.ai", "gemini.google.com", "google", "gstatic"))) else None)
        errs = []
        async def open_():
            pg = await ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(f"{OUTLOOK}/mail/inbox"); await pg.wait_for_timeout(800); return pg

        await sw.evaluate("chrome.storage.local.set({outlook_writer:true, ai_provider:'claude'})")
        pg = await open_()
        ok("A_button_present", await pg.evaluate("!!document.getElementById('tsk-ow-btn')"))
        await pg.evaluate("document.getElementById('tsk-ow-btn').click()")
        await pg.wait_for_timeout(200)
        ok("B_popover_opens", await pg.evaluate("!!document.querySelector('.tsk-ow-pop')"))
        ok("B_subject_captured", "מלגה" in await pg.evaluate("document.querySelector('.tsk-ow-subj').value"),
           await pg.evaluate("document.querySelector('.tsk-ow-subj').value"))
        ok("B_body_captured", "אישור לימודים" in await pg.evaluate("document.querySelector('.tsk-ow-body').value"),
           (await pg.evaluate("document.querySelector('.tsk-ow-body').value"))[:60])
        ok("B_discloses_target", "Claude" in await pg.evaluate("document.querySelector('.tsk-ow-note').textContent"),
           await pg.evaluate("document.querySelector('.tsk-ow-note').textContent"))
        # tone
        await pg.evaluate("document.querySelector('.tsk-ow-pop [data-t=formal]').click()")
        await pg.wait_for_timeout(100)
        ok("C_tone_selectable", await pg.evaluate("document.querySelector('.tsk-ow-pop [data-t=formal]').classList.contains('sel')"))
        # go -> opens the AI with the email text in the prompt
        before = set(id(x) for x in ctx.pages)
        await pg.evaluate("document.querySelector('.tsk-ow-go').click()")
        await pg.wait_for_timeout(1000)
        new_pages = [x for x in ctx.pages if id(x) not in before]
        url = next((x.url for x in new_pages if "claude.ai" in x.url), "")
        from urllib.parse import unquote
        dec = unquote(url)
        ok("D_opens_ai_with_email", "claude.ai" in url and "אישור לימודים" in dec and "נסח" in dec, {"url": url[:80], "has_body": "אישור לימודים" in dec})
        ok("D_source_stayed", pg.url.startswith(OUTLOOK))  # Outlook page itself not navigated / nothing sent
        for x in new_pages:
            try: await x.close()
            except Exception: pass
        # toggle off -> no button
        await sw.evaluate("chrome.storage.local.set({outlook_writer:false})")
        pg2 = await open_()
        ok("E_toggle_off", not await pg2.evaluate("!!document.getElementById('tsk-ow-btn')"))
        # H: with no selection, capture must take the received message, not the reply editor / signature
        await sw.evaluate("chrome.storage.local.set({outlook_writer:true, ai_provider:'claude'})")
        pg3 = await open_()
        await pg3.evaluate("document.getElementById('tsk-ow-btn').click()")
        await pg3.wait_for_timeout(200)
        b = await pg3.evaluate("document.querySelector('.tsk-ow-body').value")
        ok("H_ignores_compose_editor", "אישור לימודים" in b and "CBCB_SIGNATURE_MARKER" not in b, b[:60])
        # I: selecting text and pressing re-capture uses the selection
        await pg3.evaluate("const r=document.createRange(); r.selectNodeContents(document.querySelector('[aria-label=\"Message body\"]')); const s=getSelection(); s.removeAllRanges(); s.addRange(r);")
        await pg3.evaluate("document.querySelector('.tsk-ow-recap').click()")
        await pg3.wait_for_timeout(100)
        ok("I_recapture_from_selection", "אישור לימודים" in await pg3.evaluate("document.querySelector('.tsk-ow-body').value"))
        # J: empty body -> the compose button warns and opens nothing
        await pg3.evaluate("getSelection().removeAllRanges(); document.querySelector('.tsk-ow-body').value='';")
        before3 = set(id(x) for x in ctx.pages)
        await pg3.evaluate("document.querySelector('.tsk-ow-go').click()")
        await pg3.wait_for_timeout(500)
        opened3 = [x for x in ctx.pages if id(x) not in before3]
        ok("J_empty_guard_no_send", len(opened3) == 0 and "לא נלכד" in await pg3.evaluate("document.querySelector('.tsk-ow-note').textContent"))
        # K: the prompt carries the Hebrew RTL rules
        ok("K_prompt_has_rtl_rules", "כללי עברית מימין לשמאל" in dec)
        # L: Gemini can't be prefilled -> the note must say the prompt was copied, not that it's in the chat
        await sw.evaluate("chrome.storage.local.set({ai_provider:'gemini'})")
        pg4 = await open_()
        await pg4.evaluate("document.getElementById('tsk-ow-btn').click()"); await pg4.wait_for_timeout(300)
        await pg4.evaluate("document.querySelector('.tsk-ow-go').click()"); await pg4.wait_for_timeout(600)
        n4 = await pg4.evaluate("document.querySelector('.tsk-ow-note').textContent")
        ok("L_gemini_says_paste", "הועתק" in n4 and "Gemini" in n4, n4)
        # M: a long email goes to Claude as an attached .txt (kept in session storage), not only the clipboard
        await sw.evaluate("chrome.storage.local.set({ai_provider:'claude'})")
        pg5 = await open_()
        await pg5.evaluate("document.getElementById('tsk-ow-btn').click()"); await pg5.wait_for_timeout(300)
        await pg5.evaluate("document.querySelector('.tsk-ow-body').value = 'שורה ארוכה במייל. '.repeat(600)")
        before5 = set(id(x) for x in ctx.pages)
        await pg5.evaluate("document.querySelector('.tsk-ow-go').click()"); await pg5.wait_for_timeout(1200)
        new5 = [x for x in ctx.pages if id(x) not in before5]
        url5 = unquote(next((x.url for x in new5 if "claude.ai" in x.url), ""))
        stored = await sw.evaluate("chrome.storage.session.get(null).then(o => Object.keys(o).filter(k => k.startsWith('tfdl_pf_')).map(k => o[k].files.map(f => f.name)))")
        n5 = await pg5.evaluate("document.querySelector('.tsk-ow-note').textContent")
        ok("M_long_email_attached", "מצורף כקובץ טקסט" in url5 and "שורה ארוכה" not in url5 and "מצורף כקובץ" in n5,
           {"url": url5[:90], "stored": stored, "note": n5})
        for x in new5:
            try: await x.close()
            except Exception: pass
        # O: new-mail deeplink must encode spaces as %20, never "+". Outlook's compose deeplink renders a literal
        #    "+" between every word otherwise (the bug the user hit in both subject and body).
        pg6 = await open_()
        await pg6.evaluate("document.getElementById('tsk-ow-btn').click()"); await pg6.wait_for_timeout(300)
        await pg6.evaluate("document.querySelector('.tsk-ow-modes [data-m=new]').click()"); await pg6.wait_for_timeout(100)
        await pg6.evaluate("document.querySelector('.tsk-ow-to').value = 'prof@technion.ac.il'")
        await pg6.evaluate("document.querySelector('.tsk-ow-subj').value = 'שאלה בקורס פיזיקה 1'")
        await pg6.evaluate("document.querySelector('.tsk-ow-paste').value = 'שלום רב, זו שורה עם רווחים רבים בין המילים. תודה'")
        before6 = set(id(x) for x in ctx.pages)
        await pg6.evaluate("document.querySelector('.tsk-ow-insert').click()"); await pg6.wait_for_timeout(700)
        new6 = [x for x in ctx.pages if id(x) not in before6]
        raw6 = next((x.url for x in new6 if "deeplink/compose" in x.url), "")
        qs6 = raw6.split("?", 1)[1] if "?" in raw6 else ""
        ok("O_new_draft_no_plus_for_space", bool(qs6) and "%20" in qs6 and "+" not in qs6, raw6[:120])
        dec6 = unquote(raw6)
        ok("O_new_draft_spaces_intact", "רווחים רבים בין המילים" in dec6 and "פיזיקה 1" in dec6, dec6[-140:])
        for x in new6:
            try: await x.close()
            except Exception: pass

        # N: "save as draft through the account". Builds without a Microsoft app ID (the store build) must not show
        #    it at all; builds with one open the drafts page with only the open message's id, reading nothing itself.
        mid = "AAQkADAwATM0MDAAMS1iNmIyLTBjNzctMDACLTAwCgAQAJ3x"
        pg6 = await ctx.new_page(); pg6.on("pageerror", lambda e: errs.append(str(e)))
        await pg6.goto(f"{OUTLOOK}/mail/inbox/id/{mid}"); await pg6.wait_for_timeout(800)
        await pg6.evaluate("document.getElementById('tsk-ow-btn').click()"); await pg6.wait_for_timeout(200)
        has_draft = await pg6.evaluate("!!document.querySelector('.tsk-ow-todraft')")
        mf = json.load(open(os.path.join(DIST, "manifest.json"), encoding="utf-8"))
        asks_identity = "identity" in mf.get("optional_permissions", [])
        if not has_draft:
            ok("N_no_draft_button_without_app", not asks_identity and not any(
                h.startswith("https://graph.microsoft.com/") for h in mf.get("optional_host_permissions", [])),
               {"optional": mf.get("optional_permissions"), "hosts": mf.get("optional_host_permissions")})
            ok("N_insert_still_there", await pg6.evaluate("!!document.querySelector('.tsk-ow-insert')"), "")
        else:
            before6 = set(id(x) for x in ctx.pages)
            await pg6.evaluate("document.querySelector('.tsk-ow-todraft').click()"); await pg6.wait_for_timeout(1000)
            new6 = [x for x in ctx.pages if id(x) not in before6]
            url6 = next((x.url for x in new6 if "outlook_draft.html" in x.url), "")
            ok("N_draft_page_opens_with_id_only", asks_identity and url6.startswith(
                f"chrome-extension://{eid}/html/outlook_draft.html?mid=") and unquote(url6.split("mid=", 1)[1]) == mid, url6)
            for x in new6:
                try: await x.close()
                except Exception: pass
        ok("N_no_graph_traffic", not any("graph.microsoft.com" in u for u in external), [u for u in external if "graph" in u])
        ok("F_no_stray_external", not external, external[:5])
        ok("G_no_page_errors", not errs, errs[:5])
        print(json.dumps(R, ensure_ascii=False, indent=1))
        print("PASSED", sum(v["pass"] for v in R.values()), "/", len(R))
        await ctx.close()
asyncio.run(main())
