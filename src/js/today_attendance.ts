// Attendance reminders UI on the "היום" page: a weekly list of class sessions, each pinging before it starts.
// Stored in chrome.storage.local (attendance_sessions) on this device only. All logic is in attendance_core.ts; the
// background scheduling in attendance_alarms.ts (it reschedules whenever attendance_sessions changes). Untrusted text
// is always set with textContent.
import {type ClassSession, nextAttendanceAlarm, sanitizeSessions} from "./attendance_core.js";
import {$, DAYS, btn, el, fmt, msg, uid} from "./today_state.js";

let sessions: ClassSession[] = [];

const save = async () => {
	await chrome.storage.local.set({attendance_sessions: sessions});
	// attendance_alarms reschedules on the storage change; this keeps the "next reminder" line fresh immediately.
	renderNext();
};

function dayNight(s: ClassSession) {
	const bits = [`יום ${DAYS[s.day]}`, s.start, s.lead > 0 ? `תזכורת ${s.lead} דק' לפני` : "תזכורת בזמן ההתחלה"];
	if (s.quiet) bits.push("שקט בשעות השקט");
	return bits.join(" · ");
}

function item(s: ClassSession) {
	const li = el("li", "", `td-item${s.enabled ? "" : " td-done"}`);
	const head = el("div", "", "td-line");
	head.append(el("b", s.course));
	li.append(head, el("div", dayNight(s), "sl-note"));
	const row = el("div", "", "sl-row");
	const toggle = btn(s.enabled ? "השהיה" : "הפעלה", async () => {
		s.enabled = !s.enabled;
		await save();
		render();
	});
	toggle.setAttribute("aria-pressed", String(s.enabled));
	const del = btn("מחיקה", async () => {
		sessions = sessions.filter((x) => x.id !== s.id);
		await save();
		render();
		msg(`✓ נמחק: ${s.course}`);
	});
	row.append(toggle, del);
	li.append(row);
	return li;
}

export function render() {
	const list = $("att_list");
	list.replaceChildren(...[...sessions].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)).map(item));
	$("att_empty").hidden = sessions.length > 0;
	renderNext();
}

function renderNext() {
	const line = $("a_next");
	const {at} = nextAttendanceAlarm(sessions, Date.now());
	line.textContent = at ? `התזכורת הבאה: ${fmt(at)}` : "אין תזכורות פעילות.";
}

async function add(e: Event) {
	e.preventDefault();
	const course = $<HTMLInputElement>("a_course").value.trim();
	const start = $<HTMLInputElement>("a_start").value;
	if (!course) return msg("כתבו שם קורס.", true);
	if (!start) return msg("בחרו שעת התחלה.", true);
	const raw = {
		id: uid(),
		course,
		day: Number($<HTMLSelectElement>("a_day").value),
		start,
		lead: Number($<HTMLInputElement>("a_lead").value),
		quiet: $<HTMLInputElement>("a_quiet").checked,
		enabled: true,
	};
	const clean = sanitizeSessions([...sessions, raw], uid);
	if (clean.length === sessions.length) return msg("לא ניתן להוסיף עוד שיעורים.", true);
	sessions = clean;
	await save();
	render();
	$<HTMLInputElement>("a_course").value = "";
	$<HTMLInputElement>("a_course").focus();
	msg(`✓ נוסף: ${course}`);
}

export async function initAttendance() {
	const stored = await chrome.storage.local.get({attendance_sessions: []});
	sessions = sanitizeSessions(stored.attendance_sessions, uid);
	const daySel = $<HTMLSelectElement>("a_day");
	daySel.replaceChildren(...DAYS.map((name, i) => new Option(name, String(i))));
	daySel.value = String(new Date().getDay());
	$("att_form").addEventListener("submit", add);
	$("a_test").addEventListener("click", async () => {
		await chrome.runtime.sendMessage({type: "tfdl_att_test"}).catch(() => null);
		msg("נשלחה תזכורת לניסיון (אם ההתראות מופעלות במחשב).");
	});
	render();
	if (location.hash === "#attendance") $("att_box").scrollIntoView();
	// Stay in step when another tab edits the list, or "erase everything" removes it.
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area !== "local" || !("attendance_sessions" in changes)) return;
		sessions = sanitizeSessions(changes.attendance_sessions.newValue ?? [], uid);
		render();
	});
}
