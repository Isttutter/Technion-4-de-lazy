import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from moodle_fx import pages
DIST=os.environ.get('DIST', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dist'))
CHROME=os.environ.get('CHROME', '/usr/bin/google-chrome')
SHOTS=os.environ.get('SHOTS', '/tmp/moodle-shots'); os.makedirs(SHOTS, exist_ok=True)
H='https://moodle26.technion.ac.il'
PAGES=pages()
R={}
def ok(name, cond, info=None):
    R[name]={'pass':bool(cond), **({'info':info} if info is not None else {})}

LUM='''(()=>{const p=s=>{const m=s.match(/[\\d.]+/g).map(Number);return m};const L=c=>{const v=c.slice(0,3).map(x=>{x/=255;return x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
window.__cr=(a,b)=>{const x=L(p(a)),y=L(p(b));return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};})()'''

# The AI sites resolve to nothing: a chat tab the extension opens with chrome.tabs.create isn't caught by
# ctx.route, so without this it would load the real site. Tests must never reach real services.
async def main():
    async with async_playwright() as p:
        ctx=await p.chromium.launch_persistent_context(tempfile.mkdtemp(prefix='prof-moodle-'),executable_path=CHROME,headless=True,
            args=[f'--disable-extensions-except={DIST}',f'--load-extension={DIST}','--headless=new', '--host-resolver-rules=MAP claude.ai ~NOTFOUND, MAP chatgpt.com ~NOTFOUND, MAP gemini.google.com ~NOTFOUND, MAP www.perplexity.ai ~NOTFOUND, MAP notebooklm.google.com ~NOTFOUND'],viewport={'width':1280,'height':860})
        sw=ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker',timeout=15000)
        eid=sw.url.split('/')[2]
        external=[]
        async def route(r):
            u=r.request.url; path=u[len(H):] if u.startswith(H) else None
            if path in PAGES: return await r.fulfill(status=200,content_type='text/html; charset=utf-8',body=PAGES[path])
            return await r.fulfill(status=204,body='')
        await ctx.route('https://*.technion.ac.il/**', lambda r: r.fulfill(status=204, body=''))
        await ctx.route(f'{H}/**', route)
        # outlook.office.com is a user-initiated compose window (the mail feature), not a background request
        await ctx.route('https://outlook.office.com/**', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!doctype html><title>outlook stub</title>'))
        ctx.on('request', lambda rq: external.append(rq.url) if not (rq.url.startswith(H) or rq.url.startswith('chrome-extension://') or rq.url.startswith('data:') or 'technion.ac.il' in rq.url or 'outlook.office.com' in rq.url) else None)
        errs=[]
        async def open_(path, w=1280, h=860):
            pg=await ctx.new_page(); await pg.set_viewport_size({'width':w,'height':h})
            pg.on('pageerror',lambda e:errs.append(f'{path}: {e}'))
            await pg.goto(H+path); await pg.wait_for_timeout(900); await pg.evaluate(LUM); return pg
        cs=lambda sel,prop: f"getComputedStyle(document.querySelector('{sel}')).{prop}"
        async def snapshot_layout(pg):
            return await pg.evaluate('''()=>[...document.querySelectorAll('#region-main *, nav.navbar *, .drawer *')].filter(e=>!e.closest('.tsk-index-pos,.tplus_block')).map(e=>{const s=getComputedStyle(e);return [e.tagName,e.id,s.display,s.position,s.visibility,s.order,e.textContent.length]})''')

        # ---------- A. default: theme off, nothing changes ----------
        c=await open_('/course/view.php?id=7')
        ok('A_default_off', not await c.evaluate("document.documentElement.hasAttribute('tsk-mt')") and
           await c.evaluate(cs('body','backgroundColor'))=='rgb(255, 255, 255)')
        ok('A_index_side_default', not await c.evaluate("document.documentElement.hasAttribute('tsk-mt-index')"))
        ok('A_no_generic_layer_on_moodle', not await c.evaluate("!!document.getElementById('tsk-site-meta')"))
        base_layout=await snapshot_layout(c)
        await c.screenshot(path=SHOTS+'/mt_course_off.png')
        # ---------- B. enable live (no reload) ----------
        await sw.evaluate("chrome.storage.local.set({sites_meta:true, sites_meta_off:[]})"); await c.wait_for_timeout(400)
        ok('B_live_on', await c.evaluate("document.documentElement.hasAttribute('tsk-mt')"))
        ok('B_page_wash', await c.evaluate(cs('body','backgroundColor'))=='rgb(244, 242, 251)')
        ok('B_section_card', await c.evaluate(cs('li.section','borderTopLeftRadius'))=='14px' and
           await c.evaluate(cs('li.section','backgroundColor'))=='rgb(255, 255, 255)')
        ok('B_pill_tabs', await c.evaluate(cs('.nav-tabs .nav-link.active','borderTopLeftRadius'))=='999px' and
           await c.evaluate(cs('.nav-tabs .nav-link.active','backgroundColor'))=='rgb(236, 239, 253)')
        ok('B_alert_accent_edge', await c.evaluate(cs('.alert','borderRightWidth'))=='4px')  # RTL: inline-start = right
        ok('B_badge_pill', await c.evaluate(cs('.badge','borderTopLeftRadius'))=='999px')
        nbg=await c.evaluate(cs('nav.navbar','backgroundColor'))
        ok('B_navbar_light_surface', ('255, 255, 255' in nbg) or nbg.startswith('color(') or nbg.startswith('oklab'), nbg)
        ok('B_index_current_item', await c.evaluate(cs('.courseindex-item.pageitem','backgroundColor'))=='rgb(236, 239, 253)')
        ok('B_extension_block_present', await c.evaluate("!!document.getElementById('tp_modern_input')"))
        # boundaries: extension panel untouched
        ok('B_own_panel_untouched', await c.evaluate(cs('#own-btn','backgroundColor'))=='rgb(15, 108, 191)' and
           await c.evaluate(cs('#own-btn','borderTopLeftRadius'))=='8px')
        # layout invariants: same display/position/visibility/order and text for every element
        on_layout=await snapshot_layout(c)
        diff=[(a,b) for a,b in zip(base_layout,on_layout) if a!=b]
        ok('B_no_layout_or_content_changes', len(base_layout)==len(on_layout) and not diff, diff[:5])
        # contrast on rendered pairs
        crs=await c.evaluate('''()=>{const g=(s,p)=>getComputedStyle(document.querySelector(s))[p];
          return {body:__cr(g('body','color'),g('body','backgroundColor')), muted:__cr(g('.activity-dates','color'),'rgb(255,255,255)'),
          link:__cr(g('.breadcrumb a','color'),g('body','backgroundColor')), section:__cr(g('.instancename','color'),g('li.section','backgroundColor')),
          tab:__cr(g('.nav-tabs .nav-link.active','color'),g('.nav-tabs .nav-link.active','backgroundColor'))}}''')
        ok('B_contrast_AA_light', all(v>=4.5 for v in crs.values()), {k:round(v,2) for k,v in crs.items()})
        # focus ring
        await c.focus('.activityname a'); await c.keyboard.press('Shift+Tab'); await c.keyboard.press('Tab')
        f=await c.evaluate("(()=>{const e=document.activeElement,s=getComputedStyle(e);return [e.tagName,s.outlineStyle,s.outlineWidth]})()")
        ok('B_focus_visible', f[1]=='solid' and f[2]=='3px', f)
        await c.screenshot(path=SHOTS+'/mt_course_on.png')
        # reduced motion
        await c.emulate_media(reduced_motion='reduce'); await c.wait_for_timeout(100)
        ok('B_reduced_motion', await c.evaluate(cs('.btn','transitionDuration')) in ('0s',))
        await c.emulate_media(reduced_motion='no-preference')
        # ---------- C. index position: top, live, reversible ----------
        btn=await c.query_selector('#theme_boost-drawers-courseindex .drawerheader .tsk-index-pos')
        ok('C_index_button_present', btn is not None and await btn.get_attribute('aria-pressed')=='false')
        side_rect=await c.evaluate("(()=>{const r=document.getElementById('theme_boost-drawers-courseindex').getBoundingClientRect();return [r.top,r.width,r.height]})()")
        async def real_click(el):
            b=await el.bounding_box(); await c.mouse.click(b['x']+b['width']/2, b['y']+b['height']/2)
        await real_click(btn); await c.wait_for_timeout(400)
        top_rect=await c.evaluate("(()=>{const r=document.getElementById('theme_boost-drawers-courseindex').getBoundingClientRect();return [r.top,r.width,r.height]})()")
        st=await sw.evaluate("chrome.storage.local.get('moodle_index_pos')")
        pad=await c.evaluate(cs('#page','paddingTop'))
        ok('C_index_top', st.get('moodle_index_pos')=='top' and await c.evaluate("document.documentElement.getAttribute('tsk-mt-index')")=='top'
           and abs(top_rect[0]-60)<2 and top_rect[1]>=1270 and top_rect[2]<300 and float(pad[:-2])>=150, {'side':side_rect,'top':top_rect,'pad':pad})
        bt=await c.evaluate("document.getElementById('theme_boost-drawers-blocks').getBoundingClientRect().top")
        ok('C_blocks_drawer_below_strip', bt>=top_rect[0]+top_rect[2]-1, {'blocks_top':bt})
        # all index links still present & visible (nothing hidden)
        vis=await c.evaluate("[...document.querySelectorAll('#courseindex a')].map(a=>{const r=a.getBoundingClientRect();return r.width>0&&r.height>0})")
        ok('C_index_items_all_visible', all(vis) and len(vis)==14, len(vis))
        # main content doesn't sit under the strip
        mt=await c.evaluate("document.querySelector('#page-header h1').getBoundingClientRect().top")
        ok('C_content_below_strip', mt>=top_rect[0]+top_rect[2]-1, {'h1_top':mt,'strip_bottom':top_rect[0]+top_rect[2]})
        await c.screenshot(path=SHOTS+'/mt_course_index_top.png')
        btn=await c.query_selector('#theme_boost-drawers-courseindex .tsk-index-pos')
        await real_click(btn); await c.wait_for_timeout(400)
        back=await c.evaluate("(()=>{const r=document.getElementById('theme_boost-drawers-courseindex').getBoundingClientRect();return [r.top,r.width,r.height]})()")
        ok('C_index_back_to_side', back==side_rect and not await c.evaluate("document.documentElement.hasAttribute('tsk-mt-index')"), back)
        # works without the colour theme too
        await sw.evaluate("chrome.storage.local.set({moodle_index_pos:'top', sites_meta_off:['moodle']})"); await c.wait_for_timeout(400)
        ok('C_index_top_independent_of_theme', await c.evaluate("document.documentElement.getAttribute('tsk-mt-index')")=='top' and
           not await c.evaluate("document.documentElement.hasAttribute('tsk-mt')"))
        # guard: a course-index drawer with NO .courseindex content must NOT become an empty top strip
        await sw.evaluate("chrome.storage.local.set({moodle_index_pos:'top', sites_meta_off:[]})"); await c.wait_for_timeout(300)
        before_h=await c.evaluate("document.getElementById('theme_boost-drawers-courseindex').getBoundingClientRect().height")
        await c.evaluate("document.querySelector('#theme_boost-drawers-courseindex .courseindex').classList.remove('courseindex')")
        await c.wait_for_timeout(200)
        r=await c.evaluate("(()=>{const x=document.getElementById('theme_boost-drawers-courseindex').getBoundingClientRect();return [Math.round(x.top),Math.round(x.width),Math.round(x.height)]})()")
        # with no .courseindex the guard must keep it a narrow, tall SIDE drawer (not a full-width short top strip)
        ok('C_no_empty_strip_without_courseindex', r[1] < 500 and r[2] > 400, {'rect':r,'before_h':before_h})
        await c.evaluate("document.querySelector('#theme_boost-drawers-courseindex nav, #theme_boost-drawers-courseindex [class]').classList.add('courseindex')")
        await sw.evaluate("chrome.storage.local.set({moodle_index_pos:'side', sites_meta_off:[]})"); await c.wait_for_timeout(300)
        # ---------- D. live off restores Moodle exactly ----------
        await sw.evaluate("chrome.storage.local.set({sites_meta_off:['moodle']})"); await c.wait_for_timeout(400)
        ok('D_live_off', not await c.evaluate("document.documentElement.hasAttribute('tsk-mt')") and
           await c.evaluate(cs('body','backgroundColor'))=='rgb(255, 255, 255)' and await c.evaluate(cs('li.section','borderTopLeftRadius'))=='0px')
        # in-Moodle switch: re-enables Moodle only
        await c.click('label[for=tp_modern_input]'); await c.wait_for_timeout(400)
        st=await sw.evaluate("chrome.storage.local.get(['sites_meta','sites_meta_off'])")
        ok('D_switch_on_moodle_only', st['sites_meta'] and 'moodle' not in st['sites_meta_off'] and await c.evaluate("document.documentElement.hasAttribute('tsk-mt')"), st)
        await c.click('label[for=tp_modern_input]'); await c.wait_for_timeout(300)
        st=await sw.evaluate("chrome.storage.local.get(['sites_meta_off'])")
        ok('D_switch_off', 'moodle' in st['sites_meta_off'] and not await c.evaluate("document.documentElement.hasAttribute('tsk-mt')"))
        # master off + switch on → other sites stay off
        await sw.evaluate("chrome.storage.local.set({sites_meta:false, sites_meta_off:[]})"); await c.wait_for_timeout(300)
        await c.click('label[for=tp_modern_input]'); await c.wait_for_timeout(400)
        st=await sw.evaluate("chrome.storage.local.get(['sites_meta','sites_meta_off'])")
        ok('D_switch_from_master_off_keeps_others_off', st['sites_meta'] and sorted(st['sites_meta_off'])==sorted(['panopto','grades','sap','webwork','cs','other']), st)
        # ---------- E. sensitive pages stay untouched ----------
        for path,name in [('/mod/quiz/attempt.php?attempt=1','quiz'),('/login/index.php','login'),('/mod/assign/view.php?id=5&action=editsubmission','assign_edit')]:
            pg=await open_(path)
            ok(f'E_off_on_{name}', not await pg.evaluate("document.documentElement.hasAttribute('tsk-mt')") and
               await pg.evaluate(cs('.btn-primary','backgroundColor'))=='rgb(15, 108, 191)')
            await pg.close()
        # ---------- F. editors / file pickers / questions keep their own look ----------
        fpg=await open_('/mod/forum/post.php?reply=3')
        ok('F_theme_on_forum', await fpg.evaluate("document.documentElement.hasAttribute('tsk-mt')"))
        ok('F_editor_untouched', await fpg.evaluate(cs('#tox-bold','borderTopLeftRadius'))=='3px' and
           await fpg.evaluate(cs('#tox-input','borderTopLeftRadius'))=='0px' and
           await fpg.evaluate(cs('#tox-p','color'))=='rgb(34, 34, 34)', [await fpg.evaluate(cs('#tox-bold','borderTopLeftRadius')),await fpg.evaluate(cs('#tox-input','borderTopLeftRadius'))])
        ok('F_filepicker_untouched', await fpg.evaluate(cs('#fm-btn','borderTopLeftRadius'))=='3px')
        ok('F_primary_btn', await fpg.evaluate(cs('#post','backgroundColor'))=='rgb(43, 63, 209)' and
           await fpg.evaluate("__cr(getComputedStyle(document.querySelector('#post')).color, getComputedStyle(document.querySelector('#post')).backgroundColor)")>=4.5)
        ok('F_outside_styled', await fpg.evaluate(cs('#post','borderTopLeftRadius'))=='999px' and await fpg.evaluate(cs('#subj','borderTopLeftRadius'))=='10px')
        await fpg.screenshot(path=SHOTS+'/mt_forum_editor.png', full_page=True)
        qpg=await open_('/question/bank/previewquestion/preview.php?id=1')
        ok('F_question_untouched', await qpg.evaluate(cs('#q-btn','borderTopLeftRadius'))=='2px' and
           await qpg.evaluate(cs('#q-input','borderTopLeftRadius'))=='2px' and await qpg.evaluate(cs('#outside','borderTopLeftRadius'))=='999px')
        await qpg.close()
        # ---------- G. dashboard, assignment, LTR, narrow ----------
        d=await open_('/my/')
        ok('G_dash_cards', await d.evaluate(cs('.dashboard-card','borderTopLeftRadius'))=='14px')
        ok('G_dash_overdue_color', await d.evaluate(cs('[data-region=event-list-item] .text-danger','color'))=='rgb(163, 54, 31)')
        ok('G_search_pill', await d.evaluate(cs('.simplesearchform .form-control','borderTopLeftRadius'))=='999px')
        await d.screenshot(path=SHOTS+'/mt_dashboard.png', full_page=True)
        a=await open_('/mod/assign/view.php?id=5')
        ok('G_table_header', await a.evaluate(cs('.generaltable th','backgroundColor'))=='rgb(248, 247, 253)' and await a.evaluate(cs('.generaltable th','fontWeight'))=='700')
        ok('G_dialog', await a.evaluate(cs('.modal-content','borderTopLeftRadius'))=='18px')
        ok('G_warning_alert', await a.evaluate(cs('.alert-warning','backgroundColor'))=='rgb(255, 246, 224)')
        await a.screenshot(path=SHOTS+'/mt_assign.png', full_page=True)
        l=await open_('/course/view.php?id=8')
        ok('G_ltr_alert_edge_left', await l.evaluate(cs('.alert','borderLeftWidth'))=='4px' and await l.evaluate(cs('.alert','borderRightWidth'))=='1px')
        await l.screenshot(path=SHOTS+'/mt_course_ltr.png')
        n=await open_('/course/view.php?id=7', 420, 820)
        await n.evaluate("document.querySelectorAll('.drawer').forEach(d=>d.classList.remove('show')); document.getElementById('page').classList.remove('show-drawer-left','show-drawer-right')")
        ov=await n.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        await sw.evaluate("chrome.storage.local.set({sites_meta_off:['moodle']})"); await n.wait_for_timeout(300)
        ov_off=await n.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        await sw.evaluate("chrome.storage.local.set({sites_meta_off:[]})"); await n.wait_for_timeout(300)
        ok('G_narrow_no_new_overflow', ov<=ov_off, {'on':ov,'off':ov_off})
        await n.screenshot(path=SHOTS+'/mt_course_narrow.png')
        # ---------- H. dark mode (Moodle's own night mode) ----------
        await sw.evaluate("chrome.storage.local.set({moodle_dark_mode:true})")
        k=await open_('/course/view.php?id=7')
        ok('H_dark_attr', await k.evaluate("document.documentElement.hasAttribute('tplus-darkMode') && document.documentElement.hasAttribute('tsk-mt')"))
        ok('H_dark_page', await k.evaluate(cs('body','backgroundColor'))=='rgb(15, 17, 34)', await k.evaluate(cs('body','backgroundColor')))
        crs=await k.evaluate('''()=>{const g=(s,p)=>getComputedStyle(document.querySelector(s))[p];
          return {body:__cr(g('body','color'),g('body','backgroundColor')), section:__cr(g('.instancename','color'),g('li.section','backgroundColor')),
          muted:__cr(g('.activity-dates','color'),g('li.section','backgroundColor')), tab:__cr(g('.nav-tabs .nav-link.active','color'),g('.nav-tabs .nav-link.active','backgroundColor')), index:__cr(g('.courseindex-item.pageitem','color'),g('.courseindex-item.pageitem','backgroundColor'))}}''')
        ok('H_contrast_AA_dark', all(v>=4.5 for v in crs.values()), {k_:round(v,2) for k_,v in crs.items()})
        await k.screenshot(path=SHOTS+'/mt_course_dark.png')
        # The submission editor keeps the colour theme off, so Moodle's classic night mode applies there: its grey
        # secondary buttons ("ביטול", "הוספת קובץ") used to get near-white text when custom colours were off.
        e=await open_('/mod/assign/view.php?id=5&action=editsubmission')
        btn=await e.evaluate("(()=>{const b=document.querySelector('#fm-btn');const s=getComputedStyle(b);return __cr(s.color,s.backgroundColor)})()")
        ok('H_classic_dark_secondary_button_AA', btn>=4.5, round(btn,2))
        await sw.evaluate("chrome.storage.local.set({moodle_dark_mode:false})")
        # ---------- I. custom-colour feature ON + modern theme ON: theme is the single skin, no clash ----------
        # (reproduces the reported bug: gold .course-section-header bars + stranded white download buttons)
        await sw.evaluate("chrome.storage.local.set({moodle_colour_source:'preset', moodle_colour_angle:120, sites_meta:true, sites_meta_off:[]})")
        u=await open_('/course/view.php?id=7')
        ok('I_colours_and_theme_both_on', await u.evaluate("document.documentElement.hasAttribute('tplus-colours') && document.documentElement.hasAttribute('tsk-mt')"))
        # the download buttons the extension injects into the section headers
        ndl=await u.evaluate("document.querySelectorAll('.course-section-header a.tplus_download, .course-section-header a.tplus_download_light').length")
        ok('I_download_buttons_injected', ndl>=2, ndl)
        # the gold bar is gone: section header is transparent, not the colour feature's solid --navbar_bg
        hdr_bg=await u.evaluate(cs('.course-section-header','backgroundColor'))
        ok('I_section_header_not_gold', hdr_bg in ('rgba(0, 0, 0, 0)','transparent'), hdr_bg)
        # download button now a soft accent pill, readable, not a stranded white chip
        dl=lambda prop: f"getComputedStyle(document.querySelector('.course-section-header a.tplus_download, .course-section-header a.tplus_download_light')).{prop}"
        ok('I_download_button_pill', await u.evaluate(dl('borderTopLeftRadius'))=='999px' and await u.evaluate(dl('backgroundColor'))=='rgb(236, 239, 253)', [await u.evaluate(dl('borderTopLeftRadius')), await u.evaluate(dl('backgroundColor'))])
        ok('I_download_button_contrast', await u.evaluate("__cr(("+dl('color')+"),("+dl('backgroundColor')+"))")>=4.5, await u.evaluate("__cr(("+dl('color')+"),("+dl('backgroundColor')+"))"))
        # the modern theme now owns the navbar too (no half-themed gold bar on top)
        nb=await u.evaluate(cs('nav.navbar','backgroundColor'))
        ok('I_navbar_is_modern', ('255, 255, 255' in nb) or nb.startswith('color(') or nb.startswith('oklab'), nb)
        # content links are the modern accent, not the colour feature's green
        lk=await u.evaluate("(()=>{const a=document.querySelector('#region-main .activityname a, #region-main a');return a?getComputedStyle(a).color:''})()")
        ok('I_links_modern_accent', lk=='rgb(43, 63, 209)', lk)
        # section body is still the clean card
        ok('I_section_still_card', await u.evaluate(cs('li.section','backgroundColor'))=='rgb(255, 255, 255)' and await u.evaluate(cs('li.section','borderTopLeftRadius'))=='14px')
        await u.screenshot(path=SHOTS+'/mt_colours_plus_theme.png')
        # turning the modern theme off restores the colour feature's look (nothing permanently overridden)
        await sw.evaluate("chrome.storage.local.set({sites_meta_off:['moodle']})"); await u.wait_for_timeout(400)
        hdr_off=await u.evaluate(cs('.course-section-header','backgroundColor'))
        ok('I_theme_off_restores_colour_feature', not await u.evaluate("document.documentElement.hasAttribute('tsk-mt')") and hdr_off not in ('rgba(0, 0, 0, 0)','transparent'), hdr_off)
        await sw.evaluate("chrome.storage.local.set({moodle_colour_source:'default', sites_meta_off:[]})")
        # ---------- J. options page control ----------
        o=await ctx.new_page(); o.on('pageerror',lambda e:errs.append('options: '+str(e)))
        await o.goto(f'chrome-extension://{eid}/html/options.html'); await o.wait_for_timeout(500)
        await o.select_option('#moodle_index_pos','top'); await o.click('#save'); await o.wait_for_timeout(400)
        ok('J_options_saves_index_pos', (await sw.evaluate("chrome.storage.local.get('moodle_index_pos')")).get('moodle_index_pos')=='top')
        await o.select_option('#moodle_index_pos','side'); await o.click('#save'); await o.wait_for_timeout(300)
        for w in (420, 1000):
            await o.set_viewport_size({'width':w,'height':900})
            await o.evaluate("document.getElementById('sites_meta_sites').scrollIntoView({block:'center'})"); await o.wait_for_timeout(200)
            ov=await o.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ok(f'J_options_no_overflow_{w}', ov<=1, ov)
            await o.screenshot(path=SHOTS+f'/mt_options_{w}.png')
        # ---------- M. compose-email button (drafts to Outlook, never sends) ----------
        await sw.evaluate("chrome.storage.local.set({sites_meta_off:[], sites_meta:true})")
        em=await open_('/course/view.php?id=7')
        nbtn=await em.evaluate("document.querySelectorAll('.tsk-mailbtn').length")
        ok('M_buttons_on_each_email', nbtn==2, nbtn)  # one plain-text td, one mailto anchor
        await em.evaluate("document.querySelector('.tsk-mailbtn').click()")
        await em.wait_for_timeout(200)
        ok('M_popover_opens', await em.evaluate("!!document.querySelector('.tsk-mailpop')"))
        ok('M_lecturer_in_header', await em.evaluate("/מרטיסקאינו|שפיר/.test(document.querySelector('.tsk-mailpop-h').textContent)"),
           await em.evaluate("document.querySelector('.tsk-mailpop-h').textContent"))
        ok('M_draft_prefilled', await em.evaluate("document.querySelector('.tsk-mailpop-subj').value.length>5 && document.querySelector('.tsk-mailpop-body').value.includes('שלום')"))
        body1=await em.evaluate("document.querySelector('.tsk-mailpop-body').value")
        await em.evaluate("document.querySelector('.tsk-mailpop [data-p=extension]').click()")
        await em.wait_for_timeout(100)
        body2=await em.evaluate("document.querySelector('.tsk-mailpop-body').value")
        ok('M_purpose_changes_body', body1!=body2 and 'הארכה' in body2, body2[:40])
        await em.evaluate("document.querySelector('.tsk-mailpop [data-t=formal]').click()")
        await em.wait_for_timeout(100)
        ok('M_tone_changes_greeting', 'שלום רב' in await em.evaluate("document.querySelector('.tsk-mailpop-body').value"))
        # the compose button opens a real Outlook tab (captured at the context level, stubbed above)
        before=set(id(p) for p in ctx.pages)
        await em.evaluate("document.querySelector('.tsk-mailpop-open').click()")
        await em.wait_for_timeout(1000)
        new_pages=[p for p in ctx.pages if id(p) not in before]
        url=next((p.url for p in new_pages if 'outlook.office.com' in p.url), '')
        ok('M_opens_outlook_compose', 'outlook.office.com/mail/deeplink/compose' in url
           and ('hannam%40technion.ac.il' in url or 'hannam@technion.ac.il' in url) and 'subject=' in url and 'body=' in url, {'url':url[:110],'n':len(new_pages)})
        ok('M_draft_not_sent', url!='' and '/sendmail' not in url.lower() and 'deeplink/compose' in url)  # compose = draft, no send endpoint
        for p in new_pages:
            try:
                await p.close()
            except Exception:
                pass
        ok('M_source_page_untouched', em.url.startswith(H+'/course/view.php'))
        # toggle off -> no buttons
        await sw.evaluate("chrome.storage.local.set({mail_compose:false})")
        em2=await open_('/course/view.php?id=7')
        ok('M_toggle_off_no_buttons', await em2.evaluate("document.querySelectorAll('.tsk-mailbtn').length")==0)
        await sw.evaluate("chrome.storage.local.set({mail_compose:true})")
        ok('K_no_external_requests', not external, external[:5])
        ok('L_no_page_errors', not errs, errs[:6])
        print(json.dumps(R, ensure_ascii=False, indent=1))
        print('PASSED', sum(v['pass'] for v in R.values()), '/', len(R))
        await ctx.close()
asyncio.run(main())
