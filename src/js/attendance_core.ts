// Attendance reminders: weekly class sessions the student enters, each pinging a set number of minutes before it
// starts ("class soon — head over"). No chrome.* and no imports here, so it is a leaf that unit-tests on its own
// (tests/unit/attendance_core.test.ts). It only reminds the student to show up to sessions they typed in themselves;
// it never reads, marks or changes any attendance record anywhere, and talks to no server. Times are local
// wall-clock and DST-safe: every step builds a Date field by field (the same approach as planner_core).

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // Sunday = 0, as in Date.getDay()

/* ---------------- local-time helpers (DST-safe; mirror planner_core) ---------------- */
const localDay = (t: number | Date) => {
	const d = new Date(t);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const parseDay = (day: string) => day.split("-").map(Number) as [number, number, number];
const addDays = (day: string, n: number) => {
	const [y, m, d] = parseDay(day);
	return localDay(new Date(y, m - 1, d + n));
};
/** The local time `hhmm` on `day`, as a timestamp. */
const at = (day: string, hhmm: string) => {
	const [y, m, d] = parseDay(day);
	return new Date(y, m - 1, d, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3))).getTime();
};
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** Is local time `hhmm` inside quiet hours [start, end)? Handles ranges that wrap past midnight. */
export function inQuiet(hhmm: string, start: string, end: string): boolean {
	const t = minutesOf(hhmm),
		s = minutesOf(start),
		e = minutesOf(end);
	if (s === e) return false;
	return s < e ? t >= s && t < e : t >= s || t < e;
}

export type ClassSession = {
	id: string;
	course: string; // free text the student typed
	day: Weekday; // Sunday = 0, as in Date.getDay()
	start: string; // "HH:MM", local — when the session begins
	lead: number; // minutes before start to remind (0..180)
	quiet: boolean; // suppress the reminder inside the planner's quiet hours
	enabled: boolean;
};

export const MAX_SESSIONS = 40;
const MAX_COURSE = 80;
const MIN = 6e4;

const pad = (n: number) => String(n).padStart(2, "0");
const isHHMM = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isId = (s: unknown) => typeof s === "string" && /^[\w-]{1,40}$/.test(s);
const cleanText = (s: unknown, max = MAX_COURSE) =>
	typeof s === "string"
		? s
				// eslint-disable-next-line no-control-regex -- strips control characters from stored text on purpose
				.replace(/[\u0000-\u001f\u007f]/g, " ")
				.trim()
				.slice(0, max)
		: "";
const clampLead = (v: unknown) =>
	typeof v === "number" && Number.isFinite(v) ? Math.min(180, Math.max(0, Math.round(v))) : 15;
export const weekdayOf = (day: string): Weekday => {
	const [y, m, d] = day.split("-").map(Number);
	return new Date(y, m - 1, d).getDay() as Weekday;
};

/** One sanitized session, or null if it has no course name or no valid start time. */
export function sanitizeSession(raw: unknown, makeId: () => string): ClassSession | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Partial<ClassSession>;
	const course = cleanText(r.course);
	if (!course || !isHHMM(r.start)) return null;
	const day = typeof r.day === "number" && r.day >= 0 && r.day <= 6 ? (Math.round(r.day) as Weekday) : null;
	if (day === null) return null;
	return {
		id: isId(r.id) ? (r.id as string) : makeId(),
		course,
		day,
		start: r.start,
		lead: clampLead(r.lead),
		quiet: r.quiet === true,
		enabled: r.enabled !== false, // default on
	};
}

/** Accepts only well-formed sessions (storage can be hand-edited or come from an older build); capped and deduped. */
export function sanitizeSessions(raw: unknown, makeId: () => string): ClassSession[] {
	const arr = Array.isArray(raw) ? raw : [];
	const out: ClassSession[] = [];
	const seenIds = new Set<string>();
	for (const item of arr) {
		const s = sanitizeSession(item, makeId);
		if (!s) continue;
		while (seenIds.has(s.id)) s.id = makeId();
		seenIds.add(s.id);
		out.push(s);
		if (out.length >= MAX_SESSIONS) break;
	}
	return out;
}

/** The timestamp a session's reminder should fire strictly after `now`, or 0 if it never should (disabled, or quiet). */
export function nextReminderFor(s: ClassSession, now: number): number {
	if (!s.enabled) return 0;
	const today = localDay(now);
	for (let i = 0; i < 8; i++) {
		const day = addDays(today, i);
		if (weekdayOf(day) !== s.day) continue;
		const fireAt = at(day, s.start) - s.lead * MIN;
		if (fireAt > now) return fireAt;
	}
	return 0;
}

/** The earliest reminder across all sessions strictly after `now`: {at, ids}. at is 0 when nothing is scheduled. */
export function nextAttendanceAlarm(sessions: ClassSession[], now: number): {at: number; ids: string[]} {
	let best = 0;
	for (const s of sessions) {
		const t = nextReminderFor(s, now);
		if (t && (!best || t < best)) best = t;
	}
	if (!best) return {at: 0, ids: []};
	const ids = sessions.filter((s) => nextReminderFor(s, now) === best).map((s) => s.id);
	return {at: best, ids};
}

/** One key per fired minute, so the same slot is never notified twice. */
export const slotKey = (firesFor: number) => String(Math.round(firesFor / MIN));

/** Minutes from the reminder to the session start — what the notification says ("in 15 min"). */
export const leadOf = (s: ClassSession) => s.lead;

/**
 * When the alarm fires: the sessions whose reminder is due at `scheduledFor`, plus a dedupe key. Empty when it must
 * not notify — more than `staleMinutes` late (the computer slept), already notified this slot, or quiet hours and the
 * session opted into quiet. `quietStart`/`quietEnd` come from the planner's reminder prefs so both features agree.
 */
export function sessionsToNotify(
	sessions: ClassSession[],
	scheduledFor: number,
	now: number,
	lastKey: string,
	quietStart: string,
	quietEnd: string,
	staleMinutes = 20
): {key: string; due: ClassSession[]} {
	const none = {key: "", due: [] as ClassSession[]};
	if (!scheduledFor || now < scheduledFor - MIN || now - scheduledFor > staleMinutes * MIN) return none;
	const key = slotKey(scheduledFor);
	if (key === lastKey) return none;
	const due = sessions.filter((s) => {
		if (!s.enabled) return false;
		// The class day is the day of (reminder + lead); a reminder can sit on the previous calendar day.
		const classDay = localDay(scheduledFor + s.lead * MIN);
		if (weekdayOf(classDay) !== s.day) return false;
		const fireAt = at(classDay, s.start) - s.lead * MIN;
		return Math.abs(fireAt - scheduledFor) <= MIN;
	});
	if (!due.length) return none;
	const d = new Date(now);
	const nowHHMM = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	const audible = due.filter((s) => !(s.quiet && inQuiet(nowHHMM, quietStart, quietEnd)));
	return audible.length ? {key, due: audible} : none;
}
