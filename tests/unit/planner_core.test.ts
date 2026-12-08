// Study planner: questionnaire/profile, imported-item sources, missions, suggestions, reminder schedule, .ics export.
// All course and assignment data here is invented.
import {test, beforeEach} from "node:test";
import assert from "node:assert/strict";
import {
	type Mission,
	type Profile,
	buildIcs,
	complete,
	deadlineEvents,
	edit,
	emptyProfile,
	importItems,
	inQuiet,
	localDay,
	missingSteps,
	missionEvents,
	newMission,
	nextReminderAt,
	postpone,
	sanitizeProfile,
	slotToNotify,
	snooze,
	snoozeUntil,
	suggestPlan,
	todayList,
} from "../../src/js/planner_core.ts";

beforeEach(() => {
	process.env.TZ = "Asia/Jerusalem";
});
const T = (s: string) => new Date(s).getTime(); // local time
let n = 0;
const ids = () => `m${++n}`;
const profile = (over: Partial<Profile> = {}): Profile => ({
	...emptyProfile(T("2026-12-01T10:00")),
	courses: [
		{id: "c1", name: "מבוא למדעי הבדיקה", source: "moodle", help: false},
		{id: "c2", name: "חדו״א לדוגמה", source: "manual", help: true},
	],
	minutes: [120, 120, 120, 120, 120, 0, 60],
	...over,
});

/* ---------- questionnaire / profile ---------- */

test("no profile or a skipped questionnaire: every step is still open, and nothing is suggested", () => {
	assert.deepEqual(missingSteps(null), ["courses", "time", "reminders"]);
	const skipped = {...emptyProfile(0), status: "skipped" as const};
	assert.deepEqual(missingSteps(skipped), ["courses", "time", "reminders"]);
	assert.deepEqual(suggestPlan(null, [], [], T("2026-12-08T09:00")), []);
	assert.deepEqual(suggestPlan(skipped, [], [], T("2026-12-08T09:00")), [], "no time chosen → no plan");
});

test("a partly answered questionnaire keeps what was answered", () => {
	const p = sanitizeProfile({status: "partial", courses: [{id: "c1", name: "קורס", source: "manual"}]}, 1)!;
	assert.deepEqual(missingSteps(p), ["time", "reminders"]);
	assert.equal(p.courses[0].help, false);
	assert.equal(p.reminders.enabled, false, "reminders are off until the student turns them on");
});

test("sanitizeProfile keeps only known fields, in range; editing and erasing work", () => {
	const p = sanitizeProfile(
		{
			status: "complete",
			password: "x",
			idNumber: "123456789",
			courses: [
				{id: "c1", name: "  קורס\u0007  ", source: "moodle", help: true, grade: 100},
				{id: "bad id!", name: "x"},
			],
			exams: [{id: "e1", title: "מבחן", courseId: "c1", date: "2026-13-99x", kind: "exam"}],
			minutes: [999, -5, 30, "a", 0, 0, 0],
			blocks: ["evening", "party"],
			reminders: {enabled: true, time: "25:00", days: [1, 9], snoozeMinutes: 1},
		},
		5
	)!;
	assert.equal("password" in p || "idNumber" in p, false);
	assert.deepEqual(p.courses, [{id: "c1", name: "קורס", source: "moodle", help: true}]);
	assert.deepEqual(p.exams, [], "an invalid date drops the exam");
	assert.deepEqual(p.minutes, [720, 0, 30, 0, 0, 0, 0]);
	assert.deepEqual(p.blocks, ["evening"]);
	assert.deepEqual([p.reminders.time, p.reminders.days, p.reminders.snoozeMinutes], ["18:00", [1], 5]);
	// edit: a changed answer replaces the old one; erase: no profile at all
	const edited = sanitizeProfile({...p, courses: [...p.courses, {id: "c9", name: "קורס חדש", source: "manual"}]}, 6)!;
	assert.equal(edited.courses.length, 2);
	assert.equal(sanitizeProfile(null, 7), null);
	assert.equal(sanitizeProfile("not an object", 7), null);
});

/* ---------- imported items keep their real source ---------- */

test("imported items: only upcoming, not done, labelled with their real source, never duplicated", () => {
	const now = T("2026-12-08T09:00");
	const items = importItems(
		[
			{eventID: 1, name: "תרגיל 3", course: "מבוא למדעי הבדיקה", sys: "moodle", timestamp: T("2026-12-10T23:59")},
			{eventID: 1, name: "תרגיל 3", course: "מבוא למדעי הבדיקה", sys: "moodle", timestamp: T("2026-12-10T23:59")},
			{eventID: 2, name: "גיליון", course: "", sys: "webwork", timestamp: T("2026-12-08T20:00")},
			{eventID: 3, name: "הוגש", sys: "cs", timestamp: T("2026-12-09T10:00"), done: true},
			{eventID: 4, name: "עבר", sys: "moodle", timestamp: T("2026-12-07T10:00")},
			{eventID: 5, name: "רחוק", sys: "moodle", timestamp: T("2027-03-01T10:00")},
			{eventID: 6, name: "משהו", sys: "evil", timestamp: T("2026-12-09T10:00")},
			{eventID: 7, name: "שלי", sys: "ua", timestamp: T("2026-12-09T08:00")},
		],
		now
	);
	assert.deepEqual(
		items.map((i) => [i.key, i.sys, i.title]),
		[
			["webwork:2", "webwork", "גיליון"],
			["ua:7", "ua", "שלי"],
			["moodle:1", "moodle", "תרגיל 3"],
		]
	);
	assert.equal(items[2].due, T("2026-12-10T23:59"), "the due time is the source's, unchanged");
});

test("suggestions cite real items and the student's own answers, fit the chosen time, never repeat", () => {
	const now = T("2026-12-08T09:00"); // Tuesday: 120 minutes chosen
	const imported = importItems(
		[{eventID: 1, name: "תרגיל 3", course: "מבוא למדעי הבדיקה", sys: "moodle", timestamp: T("2026-12-09T23:59")}],
		now
	);
	const p = profile({exams: [{id: "e1", title: "מבחן בחדו״א", courseId: "c2", date: "2026-12-20", kind: "exam"}]});
	const s = suggestPlan(p, imported, [], now);
	assert.equal(s[0].ref, "moodle:1");
	assert.match(s[0].why, /למחר \(מודל, מבוא למדעי הבדיקה\)/);
	assert.equal(s[0].courseId, "c1");
	assert.ok(s.reduce((a, x) => a + x.minutes, 0) <= 120);
	// accepted → not suggested again; a full day → nothing more
	const accepted = newMission({title: s[0].title, source: "suggested", ref: s[0].ref, minutes: 120}, now, ids)!;
	assert.equal(
		suggestPlan(p, imported, [accepted], now).some((x) => x.ref === "moodle:1"),
		false
	);
	assert.deepEqual(suggestPlan(p, imported, [accepted], now), []);
	// Friday: no time chosen → no suggestions
	assert.deepEqual(suggestPlan(p, imported, [], T("2026-12-11T09:00")), []);
});

/* ---------- missions ---------- */

test("missions: complete, reopen-free postpone, snooze, edit", () => {
	const now = T("2026-12-08T09:00");
	const m = newMission({title: "  לסכם הרצאה 5 ", minutes: 40, courseId: "c1"}, now, ids)!;
	assert.equal(m.title, "לסכם הרצאה 5");
	assert.equal(m.date, "2026-12-08");
	assert.equal(newMission({title: "   "}, now, ids), null, "an empty mission isn't created");
	let list = todayList([m], now);
	assert.equal(list.active.length, 1);
	const sn = snooze(m, 30, now);
	list = todayList([sn], now);
	assert.deepEqual([list.active.length, list.snoozed.length], [0, 1]);
	assert.equal(todayList([sn], now + 31 * 6e4).active.length, 1, "back after the snooze");
	const pp = postpone(m, 1, now);
	assert.equal(pp.date, "2026-12-09");
	assert.equal(todayList([pp], now).active.length, 0);
	assert.equal(postpone({...m, date: "2026-12-01"}, 1, now).date, "2026-12-09", "never postponed into the past");
	const done = complete(m, now);
	assert.deepEqual([todayList([done], now).active.length, todayList([done], now).doneToday.length], [0, 1]);
	const e = edit(m, {title: "", minutes: 9999, date: "bad", at: "07:30"});
	assert.deepEqual([e.title, e.minutes, e.date, e.at], ["לסכם הרצאה 5", 600, "2026-12-08", "07:30"]);
});

/* ---------- reminder schedule ---------- */

const prefs = {
	enabled: true,
	time: "18:00",
	days: [0, 1, 2, 3, 4, 5, 6] as const,
	quietStart: "22:30",
	quietEnd: "08:00",
	snoozeMinutes: 30,
};
const P = {...prefs, days: [...prefs.days]} as Profile["reminders"];

test("next reminder: local wall-clock time, across the spring and autumn clock changes", () => {
	const spring = nextReminderAt(P, T("2026-03-26T19:00"));
	assert.equal(localDay(spring), "2026-03-27");
	assert.equal(new Date(spring).getHours(), 18);
	assert.equal(spring - T("2026-03-26T19:00"), 22 * 36e5, "23h of wall clock minus the skipped hour");
	const autumn = nextReminderAt(P, T("2026-10-24T19:00"));
	assert.equal(new Date(autumn).getHours(), 18);
	assert.equal(autumn - T("2026-10-24T19:00"), 24 * 36e5);
});

test("next reminder follows a time-zone change (the schedule is local time, recomputed)", () => {
	const now = Date.UTC(2026, 5, 1, 10, 0);
	const il = nextReminderAt(P, now);
	process.env.TZ = "Europe/London";
	const uk = nextReminderAt(P, now);
	assert.equal(new Date(uk).getHours(), 18);
	assert.equal(uk - il, 2 * 36e5);
});

test("next reminder: off, no days, chosen days only, a time inside quiet hours", () => {
	assert.equal(nextReminderAt({...P, enabled: false}, T("2026-12-08T09:00")), 0);
	assert.equal(nextReminderAt({...P, days: []}, T("2026-12-08T09:00")), 0);
	const sunOnly = nextReminderAt({...P, days: [0]}, T("2026-12-08T09:00")); // Tue → Sun 13th
	assert.equal(localDay(sunOnly), "2026-12-13");
	assert.equal(nextReminderAt({...P, time: "23:00"}, T("2026-12-08T09:00")), 0);
	assert.ok(
		inQuiet("23:00", "22:30", "08:00") && inQuiet("07:59", "22:30", "08:00") && !inQuiet("08:00", "22:30", "08:00")
	);
});

test("a slot notifies once: duplicate alarms, late wake-ups and quiet hours are dropped", () => {
	const slot = T("2026-12-08T18:00");
	const key = slotToNotify(P, slot, slot + 5e3, "");
	assert.equal(key, "2026-12-08 18:00");
	assert.equal(slotToNotify(P, slot, slot + 9e3, key), "", "second alarm for the same slot");
	assert.equal(slotToNotify(P, slot, slot + 3 * 36e5, ""), "", "computer asleep for hours: no stale reminder");
	assert.equal(slotToNotify({...P, enabled: false}, slot, slot, ""), "");
	const night = T("2026-12-08T22:00");
	assert.equal(slotToNotify({...P, time: "22:00"}, night, T("2026-12-08T22:45"), ""), "", "now inside quiet hours");
});

test("snooze respects quiet hours", () => {
	assert.equal(snoozeUntil(P, T("2026-12-08T18:00")), T("2026-12-08T18:30"));
	assert.equal(snoozeUntil(P, T("2026-12-08T22:15")), T("2026-12-09T08:00"));
	assert.equal(snoozeUntil(P, T("2026-12-09T02:00")), T("2026-12-09T08:00"));
});

/* ---------- calendar export ---------- */

test(".ics export: valid structure, alarms, escaping, folding, no done missions", () => {
	const now = T("2026-12-08T09:00");
	const missions: Mission[] = [
		newMission(
			{title: "חזרה; פרק 2, סעיף\\3", minutes: 45, date: "2026-12-09", at: "17:30", courseId: "c1"},
			now,
			ids
		)!,
		complete(newMission({title: "בוצע"}, now, ids)!, now),
		newMission({title: "בלי שעה"}, now, ids)!,
	];
	const deadlines = importItems(
		[{eventID: 9, name: "תרגיל 4", sys: "moodle", timestamp: T("2026-12-10T23:59")}],
		now
	);
	const ics = buildIcs(
		[
			...missionEvents(missions, P, (id) => (id === "c1" ? "מבוא למדעי הבדיקה" : ""), [10]),
			...deadlineEvents(deadlines),
		],
		now
	);
	const lines = ics.split("\r\n");
	assert.equal(lines[0], "BEGIN:VCALENDAR");
	assert.equal(lines.at(-2), "END:VCALENDAR");
	assert.ok(ics.endsWith("\r\n") && !/[^\r]\n/.test(ics), "CRLF line endings only");
	assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3, "the done mission is left out");
	assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, (ics.match(/END:VEVENT/g) ?? []).length);
	assert.match(ics, /SUMMARY:חזרה\\; פרק 2\\, סעיף\\\\3/);
	assert.match(ics, /DTSTART:20261209T153000Z/, "17:30 Israel time = 15:30 UTC");
	assert.match(ics, /DTSTART:20261208T160000Z/, "no time → the reminder time (18:00)");
	assert.match(ics, /TRIGGER:-PT10M/);
	assert.match(ics, /TRIGGER:-PT1440M/);
	assert.match(ics, /SUMMARY:הגשה: תרגיל 4/);
	assert.match(ics, /מקור: מודל/);
	assert.equal(new Set(ics.match(/^UID:.*$/gm)).size, 3, "unique, stable UIDs");
	for (const l of ics.split("\r\n")) assert.ok(new TextEncoder().encode(l).length <= 75, `folded: ${l}`);
	// folding is reversible
	assert.match(ics.replace(/\r\n /g, ""), /DESCRIPTION:קורס: מבוא למדעי הבדיקה\\nמשימה שהוספת\\n/);
});
