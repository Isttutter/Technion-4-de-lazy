// Study planner logic, with no chrome.* (unit-tested in tests/unit/planner_core.test.ts).
// Everything here works on data the student entered or chose, or on assignments the extension already imported
// (Moodle / CS / WebWork / the organizer's own items). It never invents assignments, deadlines or completed work, and
// it never judges the student: a suggestion says why it is there in plain facts ("due in 2 days, Moodle").

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // Sunday = 0, as in Date.getDay()
export type Block = "morning" | "noon" | "evening" | "night";
export type Course = {id: string; name: string; source: "moodle" | "manual"; help: boolean};
export type Exam = {id: string; title: string; courseId: string; date: string; kind: "exam" | "deadline"};
export type ReminderPrefs = {
	enabled: boolean;
	time: string; // "HH:MM", local time
	days: Weekday[];
	quietStart: string; // "HH:MM"; quiet hours may wrap past midnight
	quietEnd: string;
	snoozeMinutes: number;
};
export type Profile = {
	version: 1;
	status: "skipped" | "partial" | "complete";
	updatedAt: number;
	courses: Course[];
	exams: Exam[];
	minutes: number[]; // study minutes available per weekday, index = Weekday
	blocks: Block[];
	reminders: ReminderPrefs;
};
export type MissionSource = "manual" | "suggested" | "imported";
export type Mission = {
	id: string;
	title: string;
	courseId: string;
	minutes: number;
	date: string; // planned day, "YYYY-MM-DD" local
	at: string; // optional start time "HH:MM" ("" = none), used for the calendar export
	source: MissionSource;
	ref: string; // the imported item's key, or the suggestion's key
	done: boolean;
	doneAt: number;
	snoozedUntil: number;
	createdAt: number;
};
export type ImportSystem = "moodle" | "cs" | "webwork" | "ua";
export type ImportedItem = {key: string; title: string; course: string; due: number; sys: ImportSystem};
export type Suggestion = {key: string; title: string; courseId: string; minutes: number; why: string; ref: string};

export const SOURCE_LABEL: Record<ImportSystem, string> = {
	moodle: "מודל",
	cs: 'מדמ"ח',
	webwork: "WebWork",
	ua: "הארגונית (הוספת בעצמך)",
};
export const BLOCK_LABEL: Record<Block, string> = {morning: "בוקר", noon: "צהריים", evening: "ערב", night: "לילה"};
const DAY = 864e5;
const MAX_TITLE = 120;

/* ---------------- dates (local wall-clock; DST-safe because every step goes through new Date(y, m, d, h, min)) ---- */

const pad = (n: number) => String(n).padStart(2, "0");
export const localDay = (t: number | Date) => {
	const d = new Date(t);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const parseDay = (day: string) => {
	const [y, m, d] = day.split("-").map(Number);
	return {y, m: m - 1, d};
};
export const addDays = (day: string, n: number) => {
	const {y, m, d} = parseDay(day);
	return localDay(new Date(y, m, d + n));
};
const isHHMM = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** The local time `hhmm` on `day`, as a timestamp. */
export function at(day: string, hhmm: string): number {
	const {y, m, d} = parseDay(day);
	return new Date(y, m, d, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3))).getTime();
}
const weekday = (day: string) => {
	const {y, m, d} = parseDay(day);
	return new Date(y, m, d).getDay() as Weekday;
};
export const daysUntil = (due: number, now: number) => {
	const a = parseDay(localDay(now)),
		b = parseDay(localDay(due));
	return Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / DAY);
};

/* ---------------- profile ---------------- */

export const DEFAULT_REMINDERS: ReminderPrefs = {
	enabled: false,
	time: "18:00",
	days: [0, 1, 2, 3, 4],
	quietStart: "22:30",
	quietEnd: "08:00",
	snoozeMinutes: 30,
};

export function emptyProfile(now: number): Profile {
	return {
		version: 1,
		status: "partial",
		updatedAt: now,
		courses: [],
		exams: [],
		minutes: [0, 0, 0, 0, 0, 0, 0],
		blocks: [],
		reminders: {...DEFAULT_REMINDERS},
	};
}

const text = (s: unknown, max = MAX_TITLE) =>
	typeof s === "string"
		? s
				// eslint-disable-next-line no-control-regex -- strips control characters from stored text on purpose
				.replace(/[\u0000-\u001f\u007f]/g, " ")
				.trim()
				.slice(0, max)
		: "";
const id = (s: unknown) => (typeof s === "string" && /^[\w-]{1,40}$/.test(s) ? s : "");
const num = (v: unknown, min: number, max: number, dflt: number) =>
	typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt;

/** Accepts only the known fields, in range (storage can be edited or come from an older version). */
export function sanitizeProfile(raw: unknown, now: number): Profile | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Partial<Profile>;
	const p = emptyProfile(now);
	p.status = r.status === "skipped" || r.status === "complete" ? r.status : "partial";
	p.updatedAt = num(r.updatedAt, 0, 8.64e15, now);
	p.courses = (Array.isArray(r.courses) ? r.courses : [])
		.map((c) => ({
			id: id(c?.id),
			name: text(c?.name, 80),
			source: c?.source === "moodle" ? ("moodle" as const) : ("manual" as const),
			help: c?.help === true,
		}))
		.filter((c) => c.id && c.name)
		.slice(0, 20);
	p.exams = (Array.isArray(r.exams) ? r.exams : [])
		.map((e) => ({
			id: id(e?.id),
			title: text(e?.title, 80),
			courseId: id(e?.courseId),
			date: isDay(e?.date) ? e.date : "",
			kind: e?.kind === "deadline" ? ("deadline" as const) : ("exam" as const),
		}))
		.filter((e) => e.id && e.title && e.date)
		.slice(0, 30);
	if (Array.isArray(r.minutes) && r.minutes.length === 7) p.minutes = r.minutes.map((m) => num(m, 0, 720, 0));
	const blocks = Array.isArray(r.blocks) ? r.blocks : [];
	p.blocks = (Object.keys(BLOCK_LABEL) as Block[]).filter((b) => blocks.includes(b));
	const rem: Partial<ReminderPrefs> = r.reminders ?? {};
	p.reminders = {
		enabled: rem.enabled === true,
		time: isHHMM(rem.time) ? rem.time : DEFAULT_REMINDERS.time,
		days: Array.isArray(rem.days)
			? ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => rem.days!.includes(d))
			: [...DEFAULT_REMINDERS.days],
		quietStart: isHHMM(rem.quietStart) ? rem.quietStart : DEFAULT_REMINDERS.quietStart,
		quietEnd: isHHMM(rem.quietEnd) ? rem.quietEnd : DEFAULT_REMINDERS.quietEnd,
		snoozeMinutes: num(rem.snoozeMinutes, 5, 240, DEFAULT_REMINDERS.snoozeMinutes),
	};
	return p;
}

/** Which questionnaire steps still have no answer (drives "continue the questionnaire"). */
export function missingSteps(p: Profile | null): ("courses" | "time" | "reminders")[] {
	if (!p) return ["courses", "time", "reminders"];
	const out: ("courses" | "time" | "reminders")[] = [];
	if (!p.courses.length) out.push("courses");
	if (!p.minutes.some((m) => m > 0)) out.push("time");
	if (p.status !== "complete") out.push("reminders");
	return out;
}

/* ---------------- imported assignments ---------------- */

type CachedAssignment = {
	eventID: number;
	name: string;
	course?: string;
	sys: string;
	timestamp: number;
	done?: boolean;
};

/** Upcoming, not-done items from the organizer's last sync and the student's own organizer items, as they are. */
export function importItems(cached: CachedAssignment[], now: number, horizonDays = 21): ImportedItem[] {
	const from = at(localDay(now), "00:00");
	const to = now + horizonDays * DAY;
	const seen = new Set<string>();
	const out: ImportedItem[] = [];
	for (const a of cached) {
		if (!a || a.done || typeof a.timestamp !== "number" || a.timestamp < from || a.timestamp > to) continue;
		const sys = (["moodle", "cs", "webwork", "ua"] as const).find((s) => s === a.sys);
		if (!sys) continue;
		const key = `${sys}:${a.eventID}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push({key, title: text(a.name) || "(ללא שם)", course: text(a.course ?? "", 80), due: a.timestamp, sys});
	}
	return out.sort((a, b) => a.due - b.due);
}

/* ---------------- missions ---------------- */

export function newMission(
	fields: Partial<Mission> & {title: string},
	now: number,
	makeId: () => string
): Mission | null {
	const title = text(fields.title);
	if (!title) return null;
	return {
		id: makeId(),
		title,
		courseId: id(fields.courseId),
		minutes: num(fields.minutes, 5, 600, 30),
		date: isDay(fields.date) ? fields.date : localDay(now),
		at: isHHMM(fields.at) ? fields.at : "",
		source: fields.source === "imported" || fields.source === "suggested" ? fields.source : "manual",
		ref: text(fields.ref ?? "", 80),
		done: false,
		doneAt: 0,
		snoozedUntil: 0,
		createdAt: now,
	};
}

export const complete = (m: Mission, now: number): Mission => ({...m, done: true, doneAt: now, snoozedUntil: 0});
export const reopen = (m: Mission): Mission => ({...m, done: false, doneAt: 0});
/** Moves the mission to a later day (never earlier than today). */
export const postpone = (m: Mission, days: number, now: number): Mission => {
	const today = localDay(now);
	const base = m.date > today ? m.date : today;
	return {...m, date: addDays(base, Math.max(1, Math.round(days))), snoozedUntil: 0};
};
export const snooze = (m: Mission, minutes: number, now: number): Mission => ({
	...m,
	snoozedUntil: now + Math.max(1, Math.round(minutes)) * 6e4,
});
export function edit(m: Mission, fields: Partial<Pick<Mission, "title" | "minutes" | "date" | "at" | "courseId">>) {
	const title = fields.title === undefined ? m.title : text(fields.title);
	return {
		...m,
		title: title || m.title,
		minutes: fields.minutes === undefined ? m.minutes : num(fields.minutes, 5, 600, m.minutes),
		date: fields.date !== undefined && isDay(fields.date) ? fields.date : m.date,
		at: fields.at === undefined ? m.at : isHHMM(fields.at) ? fields.at : "",
		courseId: fields.courseId === undefined ? m.courseId : id(fields.courseId),
	};
}

/** Today's list: planned for today or earlier and not done; snoozed ones come back when the snooze ends. */
export function todayList(missions: Mission[], now: number) {
	const today = localDay(now);
	const open = missions.filter((m) => !m.done && m.date <= today);
	return {
		active: open.filter((m) => m.snoozedUntil <= now),
		snoozed: open.filter((m) => m.snoozedUntil > now),
		doneToday: missions.filter((m) => m.done && localDay(m.doneAt) === today),
	};
}

/* ---------------- suggested plan ---------------- */

const dueWords = (days: number) =>
	days <= 0 ? "להיום" : days === 1 ? "למחר" : days === 2 ? "בעוד יומיים" : `בעוד ${days} ימים`;

/**
 * At most `max` small suggestions that fit what's left of today's chosen time. Sources, in order: imported items due
 * within a week, then the student's own exams/deadlines within three weeks, then courses they asked help with.
 * Nothing is suggested without time chosen for today, and nothing already planned is suggested again.
 */
export function suggestPlan(
	profile: Profile | null,
	imported: ImportedItem[],
	missions: Mission[],
	now: number,
	max = 3
): Suggestion[] {
	if (!profile) return [];
	const today = localDay(now);
	const planned = todayList(missions, now).active.reduce((n, m) => n + m.minutes, 0);
	let left = profile.minutes[weekday(today)] - planned;
	const taken = new Set(missions.filter((m) => !m.done || localDay(m.doneAt) === today).map((m) => m.ref));
	const courseByName = (name: string) =>
		profile.courses.find((c) => name && (c.name.includes(name) || name.includes(c.name)))?.id ?? "";
	const out: Suggestion[] = [];
	const push = (s: Suggestion) => {
		if (out.length >= max || taken.has(s.ref) || left < 15) return;
		const minutes = Math.min(s.minutes, left);
		out.push({...s, minutes});
		taken.add(s.ref);
		left -= minutes;
	};
	for (const it of imported) {
		const d = daysUntil(it.due, now);
		if (d > 7) break;
		push({
			key: `imp:${it.key}`,
			ref: it.key,
			title: `לעבוד על: ${it.title}`,
			courseId: courseByName(it.course),
			minutes: d <= 2 ? 60 : 45,
			why: `הגשה ${dueWords(d)} (${SOURCE_LABEL[it.sys]}${it.course ? `, ${it.course}` : ""})`,
		});
	}
	const exams = profile.exams
		.filter((e) => e.date >= today && daysUntil(at(e.date, "12:00"), now) <= 21)
		.sort((a, b) => a.date.localeCompare(b.date));
	for (const e of exams) {
		const d = daysUntil(at(e.date, "12:00"), now);
		push({
			key: `exam:${e.id}:${today}`,
			ref: `exam:${e.id}:${today}`,
			title: e.kind === "exam" ? `חזרה לקראת ${e.title}` : `להתקדם ב: ${e.title}`,
			courseId: e.courseId,
			minutes: 45,
			why: `${e.kind === "exam" ? "מבחן" : "דדליין"} ${dueWords(d)} (הוספת בשאלון)`,
		});
	}
	for (const c of profile.courses.filter((x) => x.help)) {
		push({
			key: `help:${c.id}:${today}`,
			ref: `help:${c.id}:${today}`,
			title: `תרגול ב${c.name}`,
			courseId: c.id,
			minutes: 30,
			why: "סימנת שתרצה עוד עזרה בקורס הזה",
		});
	}
	return out;
}

/* ---------------- reminders ---------------- */

/** Is local time `hhmm` inside quiet hours [start, end)? Handles ranges that wrap past midnight. */
export function inQuiet(hhmm: string, start: string, end: string): boolean {
	const t = minutesOf(hhmm),
		s = minutesOf(start),
		e = minutesOf(end);
	if (s === e) return false;
	return s < e ? t >= s && t < e : t >= s || t < e;
}

/** The next reminder strictly after `now`, or 0 when reminders are off or have no usable day/time. */
export function nextReminderAt(prefs: ReminderPrefs, now: number): number {
	if (!prefs.enabled || !prefs.days.length || inQuiet(prefs.time, prefs.quietStart, prefs.quietEnd)) return 0;
	const today = localDay(now);
	for (let i = 0; i < 8; i++) {
		const day = addDays(today, i);
		if (!prefs.days.includes(weekday(day))) continue;
		const t = at(day, prefs.time);
		if (t > now) return t;
	}
	return 0;
}

/** One key per scheduled slot ("2026-12-08 18:00"), so a slot is never notified twice. */
export const slotKey = (prefs: ReminderPrefs, firesFor: number) => `${localDay(firesFor)} ${prefs.time}`;

/**
 * When an alarm fires: the slot it belongs to, or "" if it must not notify (off, quiet hours now, already notified,
 * or more than `staleMinutes` late, e.g. the computer was asleep — a late reminder is noise).
 */
export function slotToNotify(
	prefs: ReminderPrefs,
	scheduledFor: number,
	now: number,
	lastKey: string,
	staleMinutes = 90
): string {
	if (!prefs.enabled || !scheduledFor || now < scheduledFor - 6e4 || now - scheduledFor > staleMinutes * 6e4)
		return "";
	const d = new Date(now);
	if (inQuiet(`${pad(d.getHours())}:${pad(d.getMinutes())}`, prefs.quietStart, prefs.quietEnd)) return "";
	const key = slotKey(prefs, scheduledFor);
	return key === lastKey ? "" : key;
}

/** A snooze end that respects quiet hours: if it would land inside them, it moves to the end of quiet hours. */
export function snoozeUntil(prefs: ReminderPrefs, now: number): number {
	const t = now + prefs.snoozeMinutes * 6e4;
	const d = new Date(t);
	if (!inQuiet(`${pad(d.getHours())}:${pad(d.getMinutes())}`, prefs.quietStart, prefs.quietEnd)) return t;
	const day = localDay(t);
	const end = at(day, prefs.quietEnd);
	return end > t ? end : at(addDays(day, 1), prefs.quietEnd);
}

/* ---------------- calendar export (RFC 5545) ---------------- */

const icsText = (s: string) =>
	s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsUtc = (t: number) =>
	new Date(t)
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d{3}/, "");
/** Folds lines longer than 75 octets (UTF-8), never inside a multi-byte character. */
function fold(line: string): string {
	const enc = new TextEncoder();
	if (enc.encode(line).length <= 75) return line;
	const parts: string[] = [];
	let cur = "",
		size = 0;
	for (const ch of line) {
		const n = enc.encode(ch).length;
		if (size + n > (parts.length ? 74 : 75)) {
			parts.push(cur);
			cur = "";
			size = 0;
		}
		cur += ch;
		size += n;
	}
	parts.push(cur);
	return parts.join("\r\n ");
}

export type IcsEvent = {uid: string; title: string; start: number; minutes: number; note: string; alarms: number[]};

/** Missions (and optionally imported deadlines) as calendar events with alarms, in UTC so no time-zone table is needed. */
export function missionEvents(
	missions: Mission[],
	prefs: ReminderPrefs,
	courseName: (id: string) => string,
	alarmMinutes: number[] = [15]
): IcsEvent[] {
	return missions
		.filter((m) => !m.done)
		.map((m) => ({
			uid: `mission-${m.id}@technion-4-de-lazy`,
			title: m.title,
			start: at(m.date, m.at || prefs.time),
			minutes: m.minutes,
			note: [
				courseName(m.courseId) && `קורס: ${courseName(m.courseId)}`,
				m.source === "imported"
					? "מטלה שיובאה מהארגונית"
					: m.source === "suggested"
						? "הצעה שקיבלת"
						: "משימה שהוספת",
				"נוצר בתוסף Technion 4 de lazy. עדכון בתוסף לא משנה את היומן: ייבא שוב קובץ חדש.",
			]
				.filter(Boolean)
				.join("\n"),
			alarms: alarmMinutes,
		}));
}

export function deadlineEvents(items: ImportedItem[], alarmMinutes: number[] = [24 * 60, 120]): IcsEvent[] {
	return items.map((it) => ({
		uid: `deadline-${it.key.replace(/[^\w-]/g, "-")}@technion-4-de-lazy`,
		title: `הגשה: ${it.title}`,
		start: it.due,
		minutes: 0,
		note: `מקור: ${SOURCE_LABEL[it.sys]}${it.course ? `\nקורס: ${it.course}` : ""}\nבדוק את המועד המדויק במערכת המקור.`,
		alarms: alarmMinutes,
	}));
}

export function buildIcs(events: IcsEvent[], now: number, calName = "Technion 4 de lazy — משימות"): string {
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Technion 4 de lazy//Study planner//HE",
		"CALSCALE:GREGORIAN",
		"METHOD:PUBLISH",
		`X-WR-CALNAME:${icsText(calName)}`,
	];
	for (const e of events) {
		lines.push(
			"BEGIN:VEVENT",
			`UID:${e.uid}`,
			`DTSTAMP:${icsUtc(now)}`,
			`DTSTART:${icsUtc(e.start)}`,
			`DTEND:${icsUtc(e.start + Math.max(e.minutes, 0) * 6e4)}`,
			`SUMMARY:${icsText(e.title)}`,
			`DESCRIPTION:${icsText(e.note)}`,
			"TRANSP:TRANSPARENT"
		);
		for (const a of e.alarms)
			lines.push(
				"BEGIN:VALARM",
				"ACTION:DISPLAY",
				`DESCRIPTION:${icsText(e.title)}`,
				`TRIGGER:-PT${Math.max(0, Math.round(a))}M`,
				"END:VALARM"
			);
		lines.push("END:VEVENT");
	}
	lines.push("END:VCALENDAR");
	return `${lines.map(fold).join("\r\n")}\r\n`;
}
