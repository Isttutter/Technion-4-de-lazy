"""The "היום" page (html/today.html) and its background reminders, in the built extension (dist/).

Invented courses and assignments only; all network access is blocked. Checks: first steps with no data, skipping the
questionnaire, imported items with their real source, answering/editing the questionnaire, suggestions → missions,
complete / snooze / postpone / remove, reminder alarm scheduling without duplicates, one notification per slot,
the calendar (.ics) export with alarms, JSON export and erase.
Run:  CHROME=<Chrome for Testing / Chromium> python3 tests/e2e_today.py
"""
import asyncio, json, os, sys, tempfile, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.environ.get("DIST", os.path.join(HERE, "..", "dist"))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
R = {}


def ok(name, cond, info=None):
    R[name] = {"pass": bool(cond), **({"info": info} if info is not None else {})}


async def poll(fn, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        v = await fn()
        if v:
            return v
        await asyncio.sleep(0.1)
    return await fn()


async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(prefix="prof-today-"), executable_path=CHROME, headless=True, accept_downloads=True,
            args=[f"--disable-extensions-except={DIST}", f"--load-extension={DIST}", "--headless=new",
                  "--host-resolver-rules=MAP * ~NOTFOUND"])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker", timeout=15000)
        eid = sw.url.split("/")[2]
        for pg0 in ctx.pages:  # the welcome tab opened on install
            if "welcome" in pg0.url:
                await pg0.close()
        url = f"chrome-extension://{eid}/html/today.html"
        store = lambda keys: sw.evaluate(f"chrome.storage.local.get({json.dumps(keys)})")

        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(url)
        await pg.wait_for_selector("#today_date:not(:empty)")
        ok("A_first_steps_without_data", await pg.is_visible("#first_box") and "עוד אין כאן מטלות" in await pg.text_content("#imp_note")
           and not await pg.is_visible("#plan_box"))

        # Skip the questionnaire: remembered, nothing else invented.
        await pg.click("#start_q")
        await pg.click("#q_skip")
        st = await store(["planner_profile"])
        ok("B_skip_is_remembered", st["planner_profile"]["status"] == "skipped" and await pg.is_visible("#first_box")
           and "דילגת" in await pg.text_content("#q_state"), st["planner_profile"]["status"])
        ok("B2_skip_offers_next_step", await pg.is_visible("#tsk-next") and "משימה" in await pg.text_content("#tsk-next"))

        # Invented Moodle courses and synced assignments, as the organizer would store them.
        now_ms = await pg.evaluate("Date.now()")
        day = 864e5
        await sw.evaluate(f"""chrome.storage.local.set({{
            moodle_cal_courses: {{"990001": "מבוא למדעי הבדיקה", "990002": "חדו\\"א לדוגמה"}},
            planner_imported: {{at: {now_ms}, items: [
                {{eventID: 11, name: "תרגיל בית 3", course: "מבוא למדעי הבדיקה", sys: "moodle", timestamp: {now_ms + day}}},
                {{eventID: 12, name: "גיליון 5", course: "חדו\\"א לדוגמה", sys: "webwork", timestamp: {now_ms + 3 * day}}},
                {{eventID: 13, name: "ישן", sys: "moodle", timestamp: {now_ms - 3 * day}}}]}},
            user_agenda: {{"77": {{name: "להחזיר ספר לספרייה", description: "", sys: "ua", done: false, timestamp: {now_ms + 2 * day}}}}}
        }})""")
        await pg.reload()
        await pg.wait_for_selector("#imp_list li")
        imp = await pg.locator("#imp_list li").all_text_contents()
        ok("C_imported_with_real_sources", len(imp) == 3 and "מודל" in imp[0] and "תרגיל בית 3" in imp[0]
           and any("WebWork" in x for x in imp) and any("הארגונית" in x and "ספר" in x for x in imp)
           and not any("ישן" in x for x in imp), imp)

        # Answer the questionnaire: courses from Moodle, help, a manual course, an exam, today's time.
        await pg.click("#start_q")
        await pg.check("#qc_m990001")
        await pg.check("#qc_m990002")
        await pg.check("#qh_m990002")
        await pg.fill("#q_new_course", "קורס שהוספתי")
        await pg.click("#q_add_course")
        await pg.fill("#q_exam_title", "מבחן מועד א")
        await pg.fill("#q_exam_date", await pg.evaluate("(() => { const d = new Date(Date.now() + 10*864e5); return d.toISOString().slice(0,10); })()"))
        await pg.click("#q_add_exam")
        wd = await pg.evaluate("new Date().getDay()")
        await pg.fill(f"#qm_{wd}", "120")
        await pg.click("#q_form button[type=submit]")
        prof = (await store(["planner_profile"]))["planner_profile"]
        names = sorted(c["name"] for c in prof["courses"])
        ok("D_questionnaire_saved", prof["status"] == "complete" and len(names) == 3 and "קורס שהוספתי" in names
           and prof["minutes"][wd] == 120 and len(prof["exams"]) == 1, [names, prof["minutes"]])
        # edit: untick the manual course and save again
        await pg.click("label:has-text('קורס שהוספתי') input")
        await pg.click("#q_form button[type=submit]")
        prof = (await store(["planner_profile"]))["planner_profile"]
        ok("D2_edit_profile", len(prof["courses"]) == 2 and any(c["help"] for c in prof["courses"] if c["name"].startswith("חדו")))
        ok("D3_no_sensitive_fields", not any(k in json.dumps(prof) for k in ("password", "uidn", "grade")))

        # Suggestions: real items, with the reason; accepting adds a mission and removes the suggestion.
        await pg.wait_for_selector("#plan_list li")
        sug = await pg.locator("#plan_list li").all_text_contents()
        ok("E_suggestion_cites_source", "תרגיל בית 3" in sug[0] and "מודל" in sug[0], sug)
        await pg.locator("#plan_list li").first.locator("button").click()
        await pg.wait_for_selector("#today_list li")
        tl = await pg.locator("#today_list li").all_text_contents()
        sug2 = await pg.locator("#plan_list li").all_text_contents() if await pg.is_visible("#plan_box") else []
        ok("E2_accept_adds_mission", "תרגיל בית 3" in tl[0] and "מהצעה" in tl[0] and not any("תרגיל בית 3" in x for x in sug2))

        # Manual missions: add, complete, snooze, postpone, remove.
        for t in ("לסכם הרצאה 5", "לפתור תרגול 2", "לקרוא פרק 4"):
            await pg.fill("#m_title", t)
            await pg.click("#m_save")
        await pg.click("#today_list li:has-text('לסכם הרצאה 5') button:has-text('בוצע')")
        await pg.click("#today_list li:has-text('לפתור תרגול 2') button:has-text('בעוד שעה')")
        await pg.click("#today_list li:has-text('לקרוא פרק 4') button:has-text('למחר')")
        ms = {m["title"]: m for m in (await store(["planner_missions"]))["planner_missions"]}
        tomorrow = await pg.evaluate("(() => { const d = new Date(); d.setDate(d.getDate()+1); return d.toLocaleDateString('en-CA'); })()")
        ok("F_complete_snooze_postpone", ms["לסכם הרצאה 5"]["done"] and ms["לפתור תרגול 2"]["snoozedUntil"] > now_ms
           and ms["לקרוא פרק 4"]["date"] == tomorrow and await pg.is_visible("#done_box") and await pg.is_visible("#snoozed_box"),
           [ms["לקרוא פרק 4"]["date"], tomorrow])
        await pg.click("#done_box summary")
        await pg.click("#done_list li:has-text('לסכם הרצאה 5') button:has-text('הסרה')")
        ok("F2_remove", "לסכם הרצאה 5" not in [m["title"] for m in (await store(["planner_missions"]))["planner_missions"]])

        # Reminders: one alarm, rescheduled not duplicated, cleared when off.
        hhmm = await pg.evaluate("(() => { const d = new Date(Date.now() + 2*3600e3); return d.toTimeString().slice(0,5); })()")
        await pg.check("#r_on")
        await pg.fill("#r_time", hhmm)
        await pg.fill("#r_qs", "00:00")
        await pg.fill("#r_qe", "00:00")
        for d in range(7):
            await pg.check(f"#r_days input[value='{d}']")
        await pg.click("#rem_form button[type=submit]")
        alarm = await poll(lambda: sw.evaluate("chrome.alarms.get('tfdl_plan_reminder')"))
        await pg.click("#rem_form button[type=submit]")
        await asyncio.sleep(0.3)
        alarms = await sw.evaluate("chrome.alarms.getAll().then(a => a.map(x => x.name))")
        ok("G_one_reminder_alarm", alarm and alarms.count("tfdl_plan_reminder") == 1 and "tfdl_plan_check" in alarms
           and "התזכורת הבאה" in await pg.text_content("#r_next"), alarms)

        # A slot notifies once: fire the alarm for the current slot twice.
        cur = await pg.evaluate("new Date().toTimeString().slice(0,5)")
        await pg.fill("#r_time", cur)
        await pg.click("#rem_form button[type=submit]")
        slot = await pg.evaluate("(() => { const d = new Date(); d.setSeconds(0, 0); return d.getTime(); })()")

        async def fire():
            await sw.evaluate("chrome.notifications.clear('tfdl_plan')")
            await sw.evaluate(f"""chrome.storage.local.get('planner_reminder').then(s => chrome.storage.local.set({{
                planner_reminder: {{...s.planner_reminder, scheduledFor: {slot}}}}})).then(() =>
                chrome.alarms.create('tfdl_plan_reminder', {{when: Date.now() + 300}}))""")
            await asyncio.sleep(2.5)
            return await sw.evaluate("chrome.notifications.getAll().then(n => Object.keys(n))")

        first, second = await fire(), await fire()
        last = (await store(["planner_reminder"]))["planner_reminder"]
        ok("H_slot_notifies_once", "tfdl_plan" in first and "tfdl_plan" not in second and last["lastKey"].endswith(cur)
           and last["scheduledFor"] > slot, [first, second, last])
        await sw.evaluate("chrome.notifications.clear('tfdl_plan')")
        await pg.click("#r_test")
        ok("H2_test_notification", "tfdl_plan" in await poll(lambda: sw.evaluate("chrome.notifications.getAll().then(n => Object.keys(n).join())")))

        # Calendar export for the phone.
        async with pg.expect_download() as dl:
            await pg.click("#ics_form button[type=submit]")
        ics = open(await (await dl.value).path(), encoding="utf-8", newline="").read()
        ok("I_ics_with_alarms", ics.startswith("BEGIN:VCALENDAR\r\n") and ics.rstrip().endswith("END:VCALENDAR")
           and ics.count("BEGIN:VEVENT") == ics.count("END:VEVENT") >= 4 and "BEGIN:VALARM" in ics and "TRIGGER:-PT15M" in ics
           and "הגשה: תרגיל בית 3" in ics.replace("\r\n ", "") and "לקרוא פרק 4" in ics.replace("\r\n ", ""), ics[:300])

        # Attendance reminders: add a weekly session via the form -> it stores and schedules a background alarm.
        await pg.fill("#a_course", "תרגול בדיקות")
        await pg.select_option("#a_day", "0")  # Sunday
        await pg.fill("#a_start", "10:00")
        await pg.fill("#a_lead", "20")
        await pg.click("#att_form button[type=submit]")
        await pg.wait_for_selector("#att_list li")
        await asyncio.sleep(0.4)
        sess = (await store(["attendance_sessions"]))["attendance_sessions"]
        alarms = await sw.evaluate("chrome.alarms.getAll().then(a => a.map(x => x.name))")
        ok("N_attendance_add_schedules", len(sess) == 1 and sess[0]["course"] == "תרגול בדיקות"
           and sess[0]["lead"] == 20 and sess[0]["day"] == 0 and "tfdl_att_reminder" in alarms, [sess, alarms])
        ok("N2_next_reminder_line", "התזכורת הבאה" in await pg.text_content("#a_next"))

        # It owns exactly one data key and never reads or writes any attendance record anywhere.
        keys = await sw.evaluate("chrome.storage.local.get(null).then(o => Object.keys(o))")
        stray = [k for k in keys if "attend" in k.lower() and k not in ("attendance_sessions", "attendance_reminder")]
        ok("N3_only_own_keys", "attendance_sessions" in keys and not stray, [keys, stray])

        # A test reminder can be fired without error (notification may be unavailable headless; must not throw).
        await pg.click("#a_test")
        await asyncio.sleep(0.2)

        # Disabling clears the alarm; deleting removes the session entirely.
        await pg.click("#att_list li .sl-row button:first-child")  # השהיה
        await asyncio.sleep(0.4)
        al2 = await sw.evaluate("chrome.alarms.getAll().then(a => a.map(x => x.name))")
        ok("O_disable_clears_alarm", "tfdl_att_reminder" not in al2, al2)
        await pg.click("#att_list li .sl-row button:last-child")  # מחיקה
        await asyncio.sleep(0.3)
        sess2 = (await store(["attendance_sessions"]))["attendance_sessions"]
        ok("P_delete_removes_session", sess2 == [] and await pg.is_visible("#att_empty"), sess2)

        # JSON export, then erase everything.
        async with pg.expect_download() as dj:
            await pg.click("#p_export")
        exported = json.load(open(await (await dj.value).path(), encoding="utf-8"))
        ok("J_export_json", exported["profile"]["status"] == "complete" and len(exported["missions"]) >= 3)
        # Re-add a session so the erase below can prove it clears attendance too.
        await pg.fill("#a_course", "שיעור לפני מחיקה")
        await pg.fill("#a_start", "09:00")
        await pg.click("#att_form button[type=submit]")
        await pg.wait_for_selector("#att_list li")

        await pg.click("#p_erase")
        await asyncio.sleep(0.6)
        st = await store(["planner_profile", "planner_missions", "planner_reminder", "attendance_sessions", "attendance_reminder"])
        alarms = await sw.evaluate("chrome.alarms.getAll().then(a => a.map(x => x.name))")
        ok("K_erase_removes_all_and_stops_reminders", st == {}
           and not any(a.startswith("tfdl_plan") or a.startswith("tfdl_att") for a in alarms)
           and await pg.is_visible("#first_box") and await pg.is_visible("#att_empty"), [st, alarms])

        unnamed = await pg.evaluate("[...document.querySelectorAll('button, input, select')].filter(e => !(e.getAttribute('aria-label') || e.labels?.length || e.textContent.trim() || e.closest('label'))).map(e => e.id || e.outerHTML.slice(0, 60))")
        ok("L_controls_named", not unnamed, unnamed)
        ok("M_no_page_errors", not errs, errs)

        print(json.dumps(R, ensure_ascii=False, indent=1))
        failed = [k for k, v in R.items() if not v["pass"]]
        print("PASSED", len(R) - len(failed), "/", len(R), failed or "")
        await ctx.close()
        sys.exit(1 if failed else 0)


asyncio.run(main())
