// The optional questionnaire, export/erase, and desktop reminder settings of the "היום" page.
// Only answers that drive a visible feature are asked; nothing sensitive (no ID, passwords, health, grades).
import {
	type Block,
	type Course,
	type Profile,
	type Weekday,
	BLOCK_LABEL,
	emptyProfile,
	nextReminderAt,
	sanitizeProfile,
	suggestPlan,
} from "./planner_core";
import {hideNext, showNext} from "./next_step";
import {$, DAYS, btn, el, fmt, imported, moodleCourses, msg, rerender, saveProfile, state, uid} from "./today_state";

/* ---------------- questionnaire ---------------- */

let draft: Profile = state.profile ? structuredClone(state.profile) : emptyProfile(Date.now());

function courseOptions(select: HTMLSelectElement, courses: Course[]) {
	const keep = select.value;
	select.replaceChildren(new Option("—", ""), ...courses.map((c) => new Option(c.name, c.id)));
	select.value = courses.some((c) => c.id === keep) ? keep : "";
}

export function renderQuestionnaire() {
	const known = new Map<string, Course>();
	for (const c of moodleCourses) known.set(c.id, {id: c.id, name: c.name, source: "moodle", help: false});
	for (const c of draft.courses) known.set(c.id, c);
	$("q_moodle_note").textContent = moodleCourses.length
		? "סמנו את הקורסים שלכם מתוך הרשימה שהתוסף כבר מכיר מהמודל, ואת אלה שתרצו בהם עוד עזרה."
		: "התוסף עוד לא מכיר קורסים מהמודל (הם נטענים אחרי התחברות אוטומטית). אפשר להוסיף קורסים ידנית.";
	$("q_courses").replaceChildren(
		...[...known.values()].map((c) => {
			const li = el("li");
			const chosen = draft.courses.find((x) => x.id === c.id);
			const pick = el("input");
			pick.type = "checkbox";
			pick.id = `qc_${c.id}`;
			pick.checked = !!chosen;
			const lbl = el("label", ` ${c.name}${c.source === "moodle" ? " (מהמודל)" : ""}`);
			lbl.htmlFor = pick.id;
			lbl.prepend(pick);
			const help = el("input");
			help.type = "checkbox";
			help.id = `qh_${c.id}`;
			help.checked = !!chosen?.help;
			help.disabled = !chosen;
			const hl = el("label", " רוצה עוד עזרה בקורס הזה", "td-sub");
			hl.htmlFor = help.id;
			hl.prepend(help);
			pick.addEventListener("change", () => {
				draft.courses = pick.checked
					? [...draft.courses, {...c, help: false}]
					: draft.courses.filter((x) => x.id !== c.id);
				renderQuestionnaire();
			});
			help.addEventListener("change", () => {
				draft.courses = draft.courses.map((x) => (x.id === c.id ? {...x, help: help.checked} : x));
			});
			li.append(lbl, hl);
			return li;
		})
	);
	courseOptions($<HTMLSelectElement>("q_exam_course"), draft.courses);
	courseOptions($<HTMLSelectElement>("m_course"), state.profile?.courses ?? []);
	$("q_exams").replaceChildren(
		...draft.exams.map((ex) => {
			const li = el("li", "", "td-item");
			const line = el("div", "", "td-line");
			line.append(
				el("b", ex.title),
				el(
					"small",
					[
						ex.kind === "exam" ? "מבחן" : "דדליין",
						ex.date,
						draft.courses.find((c) => c.id === ex.courseId)?.name ?? "",
					]
						.filter(Boolean)
						.join(" · ")
				)
			);
			li.append(
				line,
				btn(
					"הסרה",
					() => {
						draft.exams = draft.exams.filter((x) => x.id !== ex.id);
						renderQuestionnaire();
					},
					`הסרה: ${ex.title}`
				)
			);
			return li;
		})
	);
	$("q_minutes").replaceChildren(
		...DAYS.map((name, d) => {
			const wrap = el("div", "", "td-day");
			const input = el("input");
			input.type = "number";
			input.min = "0";
			input.max = "720";
			input.step = "15";
			input.id = `qm_${d}`;
			input.value = String(draft.minutes[d]);
			input.addEventListener("change", () => (draft.minutes[d] = Number(input.value) || 0));
			const lbl = el("label", name);
			lbl.htmlFor = input.id;
			wrap.append(lbl, input);
			return wrap;
		})
	);
	$("q_blocks").replaceChildren(
		...(Object.keys(BLOCK_LABEL) as Block[]).map((b) => {
			const input = el("input");
			input.type = "checkbox";
			input.checked = draft.blocks.includes(b);
			input.addEventListener("change", () => {
				draft.blocks = input.checked ? [...draft.blocks, b] : draft.blocks.filter((x) => x !== b);
			});
			const lbl = el("label", ` ${BLOCK_LABEL[b]}`, "td-inline");
			lbl.prepend(input);
			return lbl;
		})
	);
}

$("q_add_course").addEventListener("click", () => {
	const name = $<HTMLInputElement>("q_new_course").value.trim();
	if (!name) return;
	draft.courses.push({id: `u${uid()}`, name: name.slice(0, 80), source: "manual", help: false});
	$<HTMLInputElement>("q_new_course").value = "";
	renderQuestionnaire();
});
$("q_add_exam").addEventListener("click", () => {
	const title = $<HTMLInputElement>("q_exam_title").value.trim();
	const date = $<HTMLInputElement>("q_exam_date").value;
	if (!title || !date) return msg("כתבו שם ותאריך.", true);
	draft.exams.push({
		id: `e${uid()}`,
		title: title.slice(0, 80),
		courseId: $<HTMLSelectElement>("q_exam_course").value,
		date,
		kind: $<HTMLSelectElement>("q_exam_kind").value === "deadline" ? "deadline" : "exam",
	});
	$<HTMLInputElement>("q_exam_title").value = "";
	renderQuestionnaire();
});
$("q_form").addEventListener("submit", async (e) => {
	e.preventDefault();
	const p = sanitizeProfile(
		{...draft, status: "complete", updatedAt: Date.now(), reminders: state.profile?.reminders ?? draft.reminders},
		Date.now()
	)!;
	await saveProfile(p);
	draft = structuredClone(p);
	renderQuestionnaire();
	rerender();
	msg("✓ התשובות נשמרו במכשיר הזה.");
	const sugg = suggestPlan(p, imported(), state.missions, Date.now());
	if (sugg.length)
		showNext("יש הצעה קטנה להיום לפי התשובות. בוחרים מה להוסיף, אם בכלל.", [
			{label: "להצעה", run: () => $("plan_list").querySelector<HTMLButtonElement>("button")?.focus()},
		]);
	else if (!p.reminders.enabled)
		showNext("אם תרצה תזכורת יומית במחשב או בטלפון, אפשר להגדיר אותה כאן.", [
			{label: "לתזכורות", run: () => $("r_on").focus()},
		]);
	else hideNext();
});
$("q_skip").addEventListener("click", async () => {
	const p = sanitizeProfile(
		{
			...(state.profile ?? emptyProfile(Date.now())),
			status: state.profile?.status === "complete" ? "complete" : "skipped",
			updatedAt: Date.now(),
		},
		Date.now()
	)!;
	await saveProfile(p);
	($("q_details") as HTMLDetailsElement).open = false;
	rerender();
	msg("דילגת על השאלון. אפשר לחזור אליו מתי שתרצה.");
	showNext("אפשר להתחיל ממשימה אחת שתוסיף בעצמך.", [{label: "משימה חדשה", run: () => $("m_title").focus()}]);
});
export const openQuestionnaire = () => {
	($("q_details") as HTMLDetailsElement).open = true;
	$("q_box").scrollIntoView({block: "start"});
	$("q_details").querySelector<HTMLElement>("summary")?.focus();
};
$("start_q").addEventListener("click", openQuestionnaire);
$("first_add").addEventListener("click", () => $("m_title").focus());
$("first_org").addEventListener(
	"click",
	() => void chrome.tabs.create({url: chrome.runtime.getURL("html/organizer.html")})
);

$("p_export").addEventListener("click", () => {
	const data = JSON.stringify(
		{exported: new Date().toISOString(), profile: state.profile, missions: state.missions},
		null,
		2
	);
	const a = el("a");
	a.href = URL.createObjectURL(new Blob([data], {type: "application/json"}));
	a.download = "technion-4-de-lazy-study-state.profile.json";
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 5000);
	msg("✓ הקובץ ירד. הוא נשאר אצלך; התוסף לא שולח אותו לשום מקום.");
});
$("p_erase").addEventListener("click", async () => {
	if (!confirm("למחוק את כל תשובות השאלון, המשימות, תזכורות השיעורים והגדרות התזכורות מהמכשיר הזה?")) return;
	await chrome.storage.local.remove([
		"planner_profile",
		"planner_missions",
		"planner_reminder",
		"attendance_sessions",
		"attendance_reminder",
	]);
	state.profile = null;
	state.missions = [];
	draft = emptyProfile(Date.now());
	renderQuestionnaire();
	fillReminderForm();
	rerender();
	hideNext();
	msg("נמחק. התזכורות כבויות.");
});

/* ---------------- reminders ---------------- */

export function fillReminderForm() {
	const r = (state.profile ?? emptyProfile(Date.now())).reminders;
	$<HTMLInputElement>("r_on").checked = r.enabled;
	$<HTMLInputElement>("r_time").value = r.time;
	$<HTMLInputElement>("r_qs").value = r.quietStart;
	$<HTMLInputElement>("r_qe").value = r.quietEnd;
	$<HTMLInputElement>("r_snooze").value = String(r.snoozeMinutes);
	$("r_days").replaceChildren(
		...DAYS.map((name, d) => {
			const input = el("input");
			input.type = "checkbox";
			input.value = String(d);
			input.checked = r.days.includes(d as Weekday);
			const lbl = el("label", ` ${name}`, "td-inline");
			lbl.prepend(input);
			return lbl;
		})
	);
}
export function renderReminderStatus() {
	const r = state.profile?.reminders;
	const next = r ? nextReminderAt(r, Date.now()) : 0;
	$("r_next").textContent = !r?.enabled
		? "התזכורות כבויות."
		: next
			? `התזכורת הבאה: ${fmt(next)}.`
			: "אין מתי להזכיר: בחרו לפחות יום אחד, ושעה שאינה בתוך שעות השקט.";
}
$("rem_form").addEventListener("submit", async (e) => {
	e.preventDefault();
	const base = state.profile ?? {...emptyProfile(Date.now()), status: "partial" as const};
	const days = [...$("r_days").querySelectorAll<HTMLInputElement>("input:checked")].map((i) => Number(i.value));
	const on = $<HTMLInputElement>("r_on").checked;
	const p = sanitizeProfile(
		{
			...base,
			updatedAt: Date.now(),
			reminders: {
				enabled: on,
				time: $<HTMLInputElement>("r_time").value,
				days,
				quietStart: $<HTMLInputElement>("r_qs").value,
				quietEnd: $<HTMLInputElement>("r_qe").value,
				snoozeMinutes: Number($<HTMLInputElement>("r_snooze").value),
			},
		},
		Date.now()
	)!;
	await saveProfile(p);
	draft.reminders = p.reminders;
	rerender();
	msg(on ? "✓ התזכורות נשמרו." : "התזכורות כבויות.");
	if (on)
		showNext("כדאי לבדוק שההתראה מגיעה (ושהמחשב לא חוסם התראות של הדפדפן).", [
			{label: "תזכורת לניסיון", run: () => $("r_test").focus()},
		]);
});
$("r_test").addEventListener("click", async () => {
	await chrome.runtime.sendMessage({type: "tfdl_plan_test"}).catch(() => null);
	msg("נשלחה תזכורת לניסיון. אם לא הופיעה, בדקו שהתראות של הדפדפן מותרות בהגדרות המחשב.");
});
