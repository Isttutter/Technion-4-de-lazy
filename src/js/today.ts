// "היום": today's missions, a small suggested plan and imported deadlines, plus a calendar (.ics) export for the phone.
// Everything is stored in chrome.storage.local on this device only. Logic lives in planner_core.ts; the questionnaire
// and reminder settings in today_profile.ts. All untrusted text is set with textContent.
import {
	type Mission,
	SOURCE_LABEL,
	addDays,
	buildIcs,
	complete,
	daysUntil,
	deadlineEvents,
	edit,
	emptyProfile,
	localDay,
	missingSteps,
	missionEvents,
	newMission,
	postpone,
	reopen,
	snooze,
	suggestPlan,
	todayList,
} from "./planner_core";
import {showNext} from "./next_step";
import {$, btn, courseName, el, fmt, imported, msg, saveMissions, setRender, state, syncedAt, uid} from "./today_state";
import {fillReminderForm, openQuestionnaire, renderQuestionnaire, renderReminderStatus} from "./today_profile";
import {initAttendance} from "./today_attendance";

/* ---------------- render ---------------- */

function missionItem(m: Mission, kind: "active" | "snoozed" | "done") {
	const li = el("li", "", `td-item${m.done ? " td-done" : ""}`);
	const head = el("div", "", "td-line");
	head.append(el("b", m.title));
	const meta = [
		courseName(m.courseId),
		`${m.minutes} דק'`,
		m.date < localDay(Date.now()) && !m.done ? `תוכנן ל-${m.date}` : "",
		m.at ? `בשעה ${m.at}` : "",
		kind === "snoozed" ? `חוזר ב-${fmt(m.snoozedUntil)}` : "",
		m.source === "imported" ? "מהארגונית" : m.source === "suggested" ? "מהצעה" : "",
	].filter(Boolean);
	head.append(el("small", meta.join(" · ")));
	const row = el("div", "", "sl-row");
	if (kind === "done") row.append(btn("ביטול סימון", () => update(m.id, reopen(m)), `ביטול סימון: ${m.title}`));
	else {
		row.append(btn("✓ בוצע", () => done(m), `סימון כבוצע: ${m.title}`));
		row.append(btn("✎ עריכה", () => startEdit(m), `עריכה: ${m.title}`));
		row.append(
			btn("⏭ למחר", () => update(m.id, postpone(m, 1, Date.now()), "נדחה למחר."), `דחייה למחר: ${m.title}`)
		);
		if (kind === "active")
			row.append(
				btn(
					"⏰ בעוד שעה",
					() => update(m.id, snooze(m, 60, Date.now()), "יחזור בעוד שעה."),
					`נודניק לשעה: ${m.title}`
				)
			);
	}
	row.append(btn("🗑 הסרה", () => remove(m), `הסרה: ${m.title}`));
	li.append(head, row);
	return li;
}

function render() {
	const now = Date.now();
	$("today_date").textContent = new Date(now).toLocaleDateString("he-IL", {
		weekday: "long",
		day: "numeric",
		month: "long",
	});
	const list = todayList(state.missions, now);
	$("today_list").replaceChildren(...list.active.map((m) => missionItem(m, "active")));
	$("today_empty").hidden = list.active.length > 0;
	$("snoozed_box").hidden = !list.snoozed.length;
	$("snoozed_n").textContent = String(list.snoozed.length);
	$("snoozed_list").replaceChildren(...list.snoozed.map((m) => missionItem(m, "snoozed")));
	$("done_box").hidden = !list.doneToday.length;
	$("done_n").textContent = String(list.doneToday.length);
	$("done_list").replaceChildren(...list.doneToday.map((m) => missionItem(m, "done")));

	const items = imported(now);
	$("imp_note").textContent = syncedAt
		? `מהארגונית (סונכרן ${fmt(syncedAt)}) ומהמשימות שהוספת בה. המועדים כמו במערכת המקור; כדאי לבדוק שם לפני הגשה.`
		: items.length
			? 'מהמשימות שהוספת בארגונית. כדי לראות גם מטלות ממודל, WebWork ומדמ"ח, פתחו את הארגונית פעם אחת.'
			: 'עוד אין כאן מטלות. פתחו את הארגונית כדי לסנכרן מטלות ממודל, WebWork ומדמ"ח (לפי ההגדרות שלכם).';
	$("imp_list").replaceChildren(
		...items.slice(0, 12).map((it) => {
			const li = el("li", "", "td-item");
			const head = el("div", "", "td-line");
			const d = daysUntil(it.due, now);
			head.append(el("b", it.title));
			head.append(
				el(
					"small",
					[
						`${SOURCE_LABEL[it.sys]}`,
						it.course,
						`להגשה ${fmt(it.due)}${d <= 1 ? (d <= 0 ? " (היום)" : " (מחר)") : ""}`,
					]
						.filter(Boolean)
						.join(" · ")
				)
			);
			const has = state.missions.some((m) => m.ref === it.key && !m.done);
			const row = el("div", "", "sl-row");
			if (!has)
				row.append(
					btn(
						"+ משימה להיום",
						() => add({title: `לעבוד על: ${it.title}`, source: "imported", ref: it.key, minutes: 45}),
						`הוספה כמשימה: ${it.title}`
					)
				);
			else row.append(el("small", "✓ כבר ברשימה"));
			li.append(head, row);
			return li;
		})
	);

	const sugg = suggestPlan(state.profile, items, state.missions, now);
	$("plan_box").hidden = !sugg.length;
	$("plan_list").replaceChildren(
		...sugg.map((s) => {
			const li = el("li", "", "td-item");
			const head = el("div", "", "td-line");
			head.append(el("b", s.title), el("small", `${s.minutes} דק' · ${s.why}`));
			const row = el("div", "", "sl-row");
			row.append(
				btn(
					"+ להוסיף להיום",
					() =>
						add({
							title: s.title,
							courseId: s.courseId,
							minutes: s.minutes,
							source: "suggested",
							ref: s.ref,
						}),
					`הוספה: ${s.title}`
				)
			);
			li.append(head, row);
			return li;
		})
	);

	const missing = missingSteps(state.profile);
	$("first_box").hidden = !!state.profile && state.profile.status !== "skipped";
	$("q_state").textContent = !state.profile
		? "עוד לא ענית על השאלון."
		: state.profile.status === "skipped"
			? "דילגת על השאלון. אפשר לחזור אליו מתי שתרצה."
			: missing.length && state.profile.status !== "complete"
				? "חלק מהשאלון מולא. אפשר להשלים."
				: `התשובות נשמרו (${new Date(state.profile.updatedAt).toLocaleDateString("he-IL")}).`;
	renderReminderStatus();
}

/* ---------------- state.missions ---------------- */

let editing: string | null = null;
async function add(fields: Partial<Mission> & {title: string}) {
	const m = newMission(fields, Date.now(), uid);
	if (!m) return msg("כתבו מה לעשות.", true);
	state.missions.push(m);
	await saveMissions();
	render();
	msg(`✓ נוסף: ${m.title}`);
}
async function update(id: string, next: Mission, note = "") {
	state.missions = state.missions.map((m) => (m.id === id ? next : m));
	await saveMissions();
	render();
	if (note) msg(note);
}
async function remove(m: Mission) {
	state.missions = state.missions.filter((x) => x.id !== m.id);
	await saveMissions();
	render();
	msg(`הוסר: ${m.title}`);
}
async function done(m: Mission) {
	await update(m.id, complete(m, Date.now()), `✓ בוצע: ${m.title}`);
	const next = todayList(state.missions, Date.now()).active[0];
	if (next)
		showNext(`המשימה הבאה ברשימה: ${next.title}.`, [
			{label: "מעבר אליה", run: () => $("today_list").querySelector<HTMLButtonElement>("button")?.focus()},
		]);
	else
		showNext("זהו להיום. אם תרצה, אפשר להכין משימה למחר.", [
			{label: "משימה למחר", run: () => prepareAdd(addDays(localDay(Date.now()), 1))},
		]);
}
function prepareAdd(day: string) {
	$<HTMLInputElement>("m_date").value = day;
	$("m_title").focus();
}
function startEdit(m: Mission) {
	editing = m.id;
	$<HTMLInputElement>("m_title").value = m.title;
	$<HTMLSelectElement>("m_course").value = m.courseId;
	$<HTMLInputElement>("m_minutes").value = String(m.minutes);
	$<HTMLInputElement>("m_date").value = m.date;
	$<HTMLInputElement>("m_at").value = m.at;
	$("m_save").textContent = "שמירת השינויים";
	$("m_cancel").hidden = false;
	$("m_title").focus();
}
function resetForm() {
	editing = null;
	$<HTMLFormElement>("add_form").reset();
	$<HTMLInputElement>("m_date").value = localDay(Date.now());
	$("m_save").textContent = "הוספה";
	$("m_cancel").hidden = true;
}
$("m_cancel").addEventListener("click", resetForm);
$("add_form").addEventListener("submit", async (e) => {
	e.preventDefault();
	const f = {
		title: $<HTMLInputElement>("m_title").value,
		courseId: $<HTMLSelectElement>("m_course").value,
		minutes: Number($<HTMLInputElement>("m_minutes").value),
		date: $<HTMLInputElement>("m_date").value,
		at: $<HTMLInputElement>("m_at").value,
	};
	if (editing) {
		const m = state.missions.find((x) => x.id === editing);
		if (m) await update(m.id, edit(m, f), "✓ נשמר.");
	} else await add({...f, source: "manual"});
	resetForm();
});

/* ---------------- phone: calendar export ---------------- */

$("ics_form").addEventListener("submit", (e) => {
	e.preventDefault();
	const now = Date.now();
	const today = localDay(now),
		until = addDays(today, 7);
	const prefs = (state.profile ?? emptyProfile(now)).reminders;
	const alarm = Number($<HTMLSelectElement>("x_alarm").value);
	const events = [
		...($<HTMLInputElement>("x_missions").checked
			? missionEvents(
					state.missions.filter((m) => m.date >= today && m.date <= until),
					prefs,
					courseName,
					[alarm]
				)
			: []),
		...($<HTMLInputElement>("x_deadlines").checked ? deadlineEvents(imported(now)) : []),
	];
	if (!events.length) return msg("אין מה לייצא: אין משימות ל־7 הימים הקרובים או מועדי הגשה.", true);
	const a = el("a");
	a.href = URL.createObjectURL(new Blob([buildIcs(events, now)], {type: "text/calendar;charset=utf-8"}));
	a.download = `technion-4-de-lazy-${today}.ics`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 5000);
	msg(`✓ ירד קובץ יומן עם ${events.length} אירועים והתראות.`);
	showNext("מעבירים את הקובץ לטלפון ופותחים אותו שם. אחרי שינויים כאן צריך להוריד קובץ חדש.", [
		{
			label: "איך מייבאים",
			run: () => {
				const d = $("ics_box").querySelector("details")!;
				d.open = true;
				d.querySelector("summary")?.focus();
			},
		},
	]);
});

/* ---------------- start ---------------- */

$<HTMLInputElement>("m_date").value = localDay(Date.now());
renderQuestionnaire();
fillReminderForm();
void initAttendance();
setRender(render);
render();
if (new URLSearchParams(location.search).get("q") === "1") openQuestionnaire();
// Snoozes end and days change while the page is open.
setInterval(render, 60_000);
