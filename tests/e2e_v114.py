"""v1.14 end-to-end checks: popup cleanup + charity links, calm music, Outlook draft insert (never sends),
"summarize all files in a topic", NotebookLM-through-Claude-Code handoff, inline AI pickers.
Runs against fixtures only (no real Technion / Outlook / AI sites). Usage: python3 tests/e2e_v113.py"""
import asyncio, json, os, shutil, sys, urllib.parse
from playwright.async_api import async_playwright

DIST = os.environ.get('DIST', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dist'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
PROFILE = '/tmp/prof-v114'
R = {}
def ok(name, cond, info=None):
    R[name] = {'pass': bool(cond), **({'info': info} if info is not None else {})}

def pdf(text):
    """A minimal one-page text PDF (pdf.js can extract it)."""
    stream = f"BT /F1 14 Tf 40 760 Td ({text}) Tj ET".encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out = b"%PDF-1.4\n"; offs = []
    for i, o in enumerate(objs, 1):
        offs.append(len(out)); out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    x = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, x)
    return out

M = 'https://moodle26.technion.ac.il'
COURSE = f'''<html dir="rtl"><head><title>פיזיקה 1מ - חורף - 01140071</title></head><body class="course-7">
<h1>פיזיקה 1מ</h1>
<ul><li class="section course-section" id="section-1">
 <div class="course-section-header"><h3 class="sectionname">תרגילי כיתה</h3></div>
 <ul>
  <li><a href="{M}/pluginfile.php/11/mod_resource/content/1/tirgul1.pdf">תרגיל כיתה 1 - חזרה מתמטית</a></li>
  <li><a href="{M}/pluginfile.php/12/mod_resource/content/1/tirgul2.pdf">תרגיל כיתה 2 - וקטורים</a></li>
 </ul>
</li></ul></body></html>'''

OUTLOOK = '''<!doctype html><html><head><title>Mail - Outlook</title></head><body>
<div role="main">
 <div role="heading">בקשה לקבלת הקלטות הקורס</div>
 <button aria-label="Reply" id="reply" onclick="window.__replyClicks=(window.__replyClicks||0)+1; if(!document.getElementById('ed')){const e=document.createElement('div');e.id='ed';e.contentEditable='true';e.setAttribute('role','textbox');e.setAttribute('aria-label','Message body');e.style.cssText='width:600px;height:300px';e.innerHTML='<div>Best,<br>Liad</div>';document.body.appendChild(e);}">Reply</button>
 <button aria-label="Send" id="send" onclick="window.__sent=true">Send</button>
 <div aria-label="Message body" role="document">שלום ליעד, קיבלתי את בקשתך להקלטות. אנא שלח את מספר הקורס ואת השבוע הרלוונטי ואבדוק מול צוות ההוראה.</div>
</div></body></html>'''

CLAUDE = '''<html><body><div id="chips"></div><div contenteditable="true"></div>
<input type="file" multiple style="display:none" onchange="for(const f of this.files){const d=document.createElement('div');d.className='chip';d.textContent=f.name+' | '+f.type;document.getElementById('chips').appendChild(d);if(f.name.endsWith('.txt'))f.text().then(t=>window.__txt=(window.__txt||'')+t)}"></body></html>'''


async def main():
    shutil.rmtree(PROFILE, ignore_errors=True)
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(PROFILE, executable_path=CHROME, headless=True,
            args=[f'--disable-extensions-except={DIST}', f'--load-extension={DIST}', '--headless=new',
                  '--autoplay-policy=no-user-gesture-required'],
            viewport={'width': 1200, 'height': 900}, permissions=['clipboard-read', 'clipboard-write'], accept_downloads=True)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker', timeout=15000)
        eid = sw.url.split('/')[2]
        errs = []
        external = []

        async def moodle(r):
            u = r.request.url
            if 'course/view.php' in u: return await r.fulfill(status=200, content_type='text/html; charset=utf-8', body=COURSE)
            if 'tirgul1.pdf' in u: return await r.fulfill(status=200, content_type='application/pdf', body=pdf('Tirgul one: limits and derivatives of polynomials'))
            if 'tirgul2.pdf' in u: return await r.fulfill(status=200, content_type='application/pdf', body=pdf('Tirgul two: vectors dot product and cross product'))
            await r.fulfill(status=204, body='')
        await ctx.route('https://*.technion.ac.il/**', lambda r: r.fulfill(status=204, body=''))
        await ctx.route(f'{M}/**', moodle)
        await ctx.route('https://outlook.cloud.microsoft/**', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=OUTLOOK))
        await ctx.route(lambda u: any(h in u for h in ['claude.ai', 'chatgpt.com', 'gemini.google', 'perplexity.ai', 'notebooklm']),
                        lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=CLAUDE))
        ctx.on('request', lambda rq: external.append(rq.url) if rq.url.startswith('http') and not any(
            h in rq.url for h in ['technion.ac.il', 'outlook.cloud.microsoft', 'claude.ai', 'chatgpt.com']) else None)  # AI sites: only after a click

        def watch(pg, tag):
            pg.on('pageerror', lambda e: errs.append(f'{tag}: {e}'))
            return pg

        # ---------- A. popup: socials gone, charity links + music shortcut present ----------
        pop = watch(await ctx.new_page(), 'popup')
        await pop.goto(f'chrome-extension://{eid}/html/popup.html'); await pop.wait_for_timeout(600)
        html = await pop.content()
        ok('A_instagram_button', 'instagram.com/liad_simchony' in html)
        jobs = await pop.evaluate("[...document.querySelectorAll('.tsk-social-jobs a')].map(a=>a.href)")
        ok('A_startup_jobs_line', jobs == ['https://www.linkedin.com/in/liad-simchony/'], jobs)
        ok('A_no_linkedin_button', await pop.evaluate("!document.querySelector('.tsk-social-btns a.li')"))
        links = await pop.evaluate("[...document.querySelectorAll('.tsk-charity a')].map(a=>[a.href,a.target,a.rel])")
        ok('A_charity_one_link', len(links) == 1 and all(l[1] == '_blank' and 'noopener' in l[2] for l in links), links)
        ok('A_charity_hosts', {urllib.parse.urlparse(l[0]).hostname for l in links} == {'secure.cardcom.solutions'})
        ok('A_charity_no_yedidim', not any('yedidim-inz' in (l[0] or '') for l in links), links)
        gr = await pop.evaluate("(() => { const a=[...document.querySelectorAll('#quick_links a')].find(x=>/gr/i.test(x.textContent)); return a ? [a.href, a.title] : null; })()")
        ok('A_grades_quicklink', gr is not None and gr[0] == 'https://grades.cs.technion.ac.il/', gr)
        ok('A_grades_no_token', gr is not None and 'COOKIE' not in gr[0], gr)
        ok('A_music_shortcut', await pop.evaluate("!!document.getElementById('calm_music')"))

        # AI provider bar: five buttons, click sets the shared ai_provider, and an external change is reflected.
        bar = await pop.evaluate("[...document.querySelectorAll('#ai_bar_btns button')].map(b=>b.dataset.k)")
        ok('A_ai_bar_providers', bar == ['claude', 'chatgpt', 'gemini', 'perplexity', 'copy'], bar)
        adv = await pop.evaluate("[...document.querySelectorAll('#ai_advice_list button')].length")
        ok('A_ai_advice_rows', adv >= 5, adv)
        ok('A_timer_button', await pop.evaluate("!!document.getElementById('timer_btn')"))
        ok('A_learn_profile_button', await pop.evaluate("!!document.getElementById('learn_profile_btn')"))
        await pop.click("#ai_bar_btns button[data-k='gemini']")
        await pop.wait_for_timeout(150)
        saved = await pop.evaluate("chrome.storage.local.get({ai_provider:'claude'}).then(r=>r.ai_provider)")
        sel = await pop.evaluate("document.querySelector('#ai_bar_btns button.sel')?.dataset.k")
        ok('A_ai_bar_click_sets_provider', saved == 'gemini' and sel == 'gemini', [saved, sel])
        await pop.evaluate("chrome.storage.local.set({ai_provider:'perplexity'})")
        await pop.wait_for_timeout(200)
        sel2 = await pop.evaluate("document.querySelector('#ai_bar_btns button.sel')?.dataset.k")
        ok('A_ai_bar_syncs_external', sel2 == 'perplexity', sel2)
        await pop.evaluate("chrome.storage.local.set({ai_provider:'claude'})")

        # Quick search: English query finds a Hebrew-labelled tool; a typo still finds it (with a "did you mean"
        # note); an English link query surfaces a link; nonsense shows "no results".
        async def search(term):
            await pop.fill("#tsk_search", term)
            await pop.wait_for_timeout(150)
        vis = lambda sel: pop.evaluate(f"(() => {{const e=document.querySelector({json.dumps(sel)}); return !!e && !e.classList.contains('tsk-filtered-out') && getComputedStyle(e).display!=='none';}})()")
        await search("moodle")
        ok('S_search_english_hits_hebrew_tool', await vis("#cal_moodle"))
        ok('S_search_no_results_hidden', await pop.evaluate("getComputedStyle(document.getElementById('tsk_no_results')).display==='none'"))
        await search("mooodle")
        ok('S_search_typo_still_finds', await vis("#cal_moodle"))
        ok('S_search_did_you_mean_shown', await pop.evaluate("getComputedStyle(document.getElementById('tsk_did_you_mean')).display!=='none'"))
        await search("home front command")
        ok('S_search_english_finds_oref', await pop.evaluate("[...document.querySelectorAll('#links_content a:not(.tsk-filtered-out)')].some(a => (a.getAttribute('href')||'').includes('oref.org.il'))"))
        await search("can i shower")
        ok('S_search_finds_canishower', await pop.evaluate("[...document.querySelectorAll('#links_content a:not(.tsk-filtered-out)')].some(a => (a.getAttribute('href')||'').includes('canishower'))"))
        await search("zzqqxnope")
        ok('S_search_nonsense_no_results', await pop.evaluate("getComputedStyle(document.getElementById('tsk_no_results')).display!=='none'"))
        await search("")
        await pop.close()

        # ---------- B. calm music: plays on click, stops, no network ----------
        n_ext = len(external)
        fo = watch(await ctx.new_page(), 'focus')
        await fo.goto(f'chrome-extension://{eid}/html/focus.html#calm'); await fo.wait_for_timeout(600)
        ok('B_hint_on_hash', 'לחצו' in await fo.inner_text('#calm_status'))
        await fo.click('#calm_play'); await fo.wait_for_timeout(1500)
        ok('B_playing', await fo.get_attribute('#calm_play', 'aria-pressed') == 'true' and 'מתנגן' in await fo.inner_text('#calm_status'),
           await fo.inner_text('#calm_status'))
        await fo.check('#calm_rain'); await fo.fill('#calm_vol', '30'); await fo.wait_for_timeout(300)
        saved = await sw.evaluate("chrome.storage.local.get(['calm_vol','calm_rain'])")
        ok('B_prefs_saved', saved.get('calm_rain') is True, saved)
        await fo.click('#calm_play'); await fo.wait_for_timeout(2000)
        ok('B_stopped', await fo.get_attribute('#calm_play', 'aria-pressed') == 'false')
        ok('B_no_network', len(external) == n_ext, external[n_ext:])
        await fo.close()

        # ---------- C. Outlook on outlook.cloud.microsoft: read + insert draft, never send ----------
        ol = watch(await ctx.new_page(), 'outlook')
        await ol.goto('https://outlook.cloud.microsoft/mail/inbox/id/1'); await ol.wait_for_timeout(1200)
        ok('C_button_on_cloud_host', await ol.evaluate("!!document.getElementById('tsk-ow-btn')"))
        await ol.click('#tsk-ow-btn'); await ol.wait_for_timeout(400)
        ok('C_reads_email', 'אישור רפואי' not in (b := await ol.evaluate("document.querySelector('.tsk-ow-body').value")) and 'מספר הקורס' in b, b[:60])
        ok('C_not_own_draft', 'Liad' not in b)
        ok('C_discloses', 'Claude' in await ol.inner_text('.tsk-ow-note'), await ol.inner_text('.tsk-ow-note'))
        await ol.click('.tsk-ow-pop button[data-p="chatgpt"]'); await ol.wait_for_timeout(300)
        ok('C_picker_saves', (await sw.evaluate("chrome.storage.local.get('ai_provider')")).get('ai_provider') == 'chatgpt')
        ok('C_disclosure_follows_picker', 'ChatGPT' in await ol.inner_text('.tsk-ow-note'))
        # .tsk-ow-go opens the AI tab through the background (chrome.tabs). The AI hosts are stubbed (see route above)
        # so the opened tab loads and keeps its URL instead of becoming a chrome-error page.
        async with ctx.expect_page() as ai_info:
            await ol.click('.tsk-ow-go')
        ai = await ai_info.value
        # The background's chrome.tabs.create navigates asynchronously (brief chrome-error transient first), so poll
        # until the tab settles on the chatgpt URL before reading it.
        for _ in range(20):
            if 'chatgpt.com' in ai.url: break
            await ol.wait_for_timeout(150)
        q = urllib.parse.unquote(ai.url)
        ok('C_prompt_to_ai', 'chatgpt.com' in ai.url and 'מספר הקורס' in q and 'Markdown' in q, ai.url[:80])
        await ai.close()
        draft = 'שלום,\nמספר הקורס הוא 01140071, שבוע 5.\nתודה, ליעד'
        await ol.fill('.tsk-ow-paste', draft)
        await ol.click('.tsk-ow-insert'); await ol.wait_for_timeout(1500)
        ed_text = await ol.evaluate("document.getElementById('ed')?.innerText||''")
        ok('C_reply_opened', await ol.evaluate("window.__replyClicks||0") == 1)
        ok('C_draft_inserted', '01140071' in ed_text and 'Liad' in ed_text, ed_text[:120])
        ok('C_never_sent', not await ol.evaluate("!!window.__sent"))
        ok('C_status_says_not_sent', 'לא שולח' in await ol.inner_text('.tsk-ow-note'))
        # new email mode → Outlook's compose deeplink (a new draft), still never sends
        await ol.click('.tsk-ow-pop button[data-m="new"]'); await ol.wait_for_timeout(200)
        await ol.fill('.tsk-ow-to', 'ta@technion.ac.il'); await ol.fill('.tsk-ow-subj', 'הארכה'); await ol.fill('.tsk-ow-paste', 'בקשה להארכה בתרגיל 3')
        async with ctx.expect_page() as nd_info:
            await ol.click('.tsk-ow-insert')
        nd = await nd_info.value
        ok('C_new_draft_deeplink', '/mail/deeplink/compose' in nd.url and 'ta%40technion' in nd.url, nd.url[:120])
        await nd.close()
        ok('C_still_never_sent', not await ol.evaluate("!!window.__sent"))
        await ol.close()
        await sw.evaluate("chrome.storage.local.set({ai_provider:'claude'})")

        # ---------- D. Moodle: summarize ALL files in a topic ----------
        co = watch(await ctx.new_page(), 'moodle')
        await co.goto(f'{M}/course/view.php?id=7'); await co.wait_for_timeout(1500)
        btn = await co.query_selector('.tsk-secsum-btn')
        ok('D_section_button', btn is not None and '(2)' in (await btn.inner_text() if btn else ''))
        async with ctx.expect_page() as sl_info:
            await btn.click()
        sl = watch(await sl_info.value, 'slides-multi')
        await sl.wait_for_load_state(); await sl.wait_for_timeout(4000)
        st = await sl.inner_text('#status')
        ok('D_all_extracted', 'מכל 2 הקבצים' in st, st)
        txt = await sl.evaluate("document.getElementById('text').textContent")
        ok('D_merged_text', '=== קובץ 1' in txt and '=== קובץ 2' in txt and 'derivatives' in txt and 'cross product' in txt, txt[:200])
        ok('D_no_single_file_button', await sl.evaluate("document.getElementById('attach').hidden"))
        ok('D_picker_present', await sl.evaluate("document.querySelectorAll('#prov button').length") == 5)

        # E. NotebookLM-through-Claude-Code handoff: downloads the text + copies a ready prompt
        async with sl.expect_download() as dl_info:
            await sl.click('#nlmcc')
        dl = await dl_info.value
        clip = await sl.evaluate('navigator.clipboard.readText()')
        ok('E_download', dl.suggested_filename.endswith('.txt'), dl.suggested_filename)
        ok('E_prompt', 'NotebookLM MCP connector' in clip and 'Video Overview' in clip and dl.suggested_filename in clip, clip[:160])

        # D2: a preset sends ONE .txt with both files to Claude
        await sl.locator('#presets button').first.click(); await sl.wait_for_timeout(1500)
        for c in [pg for pg in ctx.pages if 'claude.ai' in pg.url]:
            if await c.evaluate("!document.getElementById('chips')"): await c.goto(c.url)
        await sl.wait_for_timeout(7000)
        chips, sent = [], ''
        for c in [pg for pg in ctx.pages if 'claude.ai' in pg.url]:
            chips += await c.evaluate("[...document.querySelectorAll('.chip')].map(d=>d.textContent)")
            sent += await c.evaluate("window.__txt||''")
        ok('D_one_txt_to_ai', any('.txt' in c for c in chips) and 'derivatives' in sent and 'cross product' in sent, chips)

        # ---------- F. popup/options sanity: no page errors anywhere ----------
        ok('F_no_page_errors', not errs, errs)
        ok('F_no_unexpected_network', not [u for u in external if not u.startswith('chrome')], external[:5])
        await ctx.close()

    print(json.dumps(R, ensure_ascii=False, indent=1))
    passed = sum(v['pass'] for v in R.values())
    print(f'PASSED {passed} / {len(R)}')
    sys.exit(0 if passed == len(R) else 1)

asyncio.run(main())
