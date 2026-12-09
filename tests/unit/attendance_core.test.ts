// Attendance reminders: weekly class sessions and the pre-class notification schedule. All course data here is invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {
	type ClassSession,
	MAX_SESSIONS,
	nextAttendanceAlarm,
	nextReminderFor,
	sanitizeSession,
	sanitizeSessions,
	sessionsToNotify,
	slotKey,
	weekdayOf,
} from "../../src/js/attendance_core.ts";

let n = 0;
const makeId = () => `id${++n}`;
// A fixed local wall-clock instant: Sunday 2026-12-06, 09:00 local.
const SUN_9 = new Date(2026, 11, 6, 9, 0, 0).getTime();

const session = (over: Partial<ClassSession> = {}): ClassSession => ({
	id: "s1",
	course: "Algebra",
	day: 1, // Monday
	start: "10:00",
	lead: 15,
	quiet: false,
	enabled: true,
	...over,
});

test("weekdayOf matches Date.getDay", () => {
	assert.equal(weekdayOf("2026-12-06"), 0); // Sunday
	assert.equal(weekdayOf("2026-12-07"), 1); // Monday
});

test("sanitizeSession: rejects missing course / bad time / bad day", () => {
	assert.equal(sanitizeSession({course: "", start: "10:00", day: 1}, makeId), null);
	assert.equal(sanitizeSession({course: "x", start: "25:00", day: 1}, makeId), null);
	assert.equal(sanitizeSession({course: "x", start: "10:00", day: 9}, makeId), null);
	assert.equal(sanitizeSession("nope", makeId), null);
});

test("sanitizeSession: clamps lead, defaults enabled on, assigns id, strips control chars", () => {
	const s = sanitizeSession({course: "  C\u0007S  ", start: "08:30", day: 2, lead: 999}, makeId);
	assert.ok(s);
	assert.equal(s!.course, "C S");
	assert.equal(s!.lead, 180);
	assert.equal(s!.enabled, true);
	assert.match(s!.id, /^id/);
	const off = sanitizeSession({course: "x", start: "08:30", day: 2, enabled: false}, makeId);
	assert.equal(off!.enabled, false);
});

test("sanitizeSessions: caps count and dedupes ids", () => {
	const many = Array.from({length: MAX_SESSIONS + 10}, () => ({course: "c", start: "10:00", day: 1, id: "dup"}));
	const clean = sanitizeSessions(many, makeId);
	assert.equal(clean.length, MAX_SESSIONS);
	assert.equal(new Set(clean.map((s) => s.id)).size, MAX_SESSIONS);
});

test("nextReminderFor: fires lead minutes before the next matching weekday", () => {
	// Monday 10:00 class, 15 min lead -> Monday 2026-12-07 09:45 local.
	const t = nextReminderFor(session(), SUN_9);
	assert.equal(t, new Date(2026, 11, 7, 9, 45, 0).getTime());
});

test("nextReminderFor: disabled session never fires", () => {
	assert.equal(nextReminderFor(session({enabled: false}), SUN_9), 0);
});

test("nextReminderFor: a reminder already passed this week rolls to next week", () => {
	// Sunday 08:00 class with 0 lead; it's already 09:00 Sunday, so next is Sunday+7.
	const t = nextReminderFor(session({day: 0, start: "08:00", lead: 0}), SUN_9);
	assert.equal(t, new Date(2026, 11, 13, 8, 0, 0).getTime());
});

test("lead can push the reminder onto the previous calendar day", () => {
	// Monday 00:30 class, 60 min lead -> Sunday 2026-12-07 23:30.
	const t = nextReminderFor(session({day: 1, start: "00:30", lead: 60}), SUN_9);
	assert.equal(t, new Date(2026, 11, 6, 23, 30, 0).getTime());
});

test("nextAttendanceAlarm: picks the earliest across sessions and lists ties", () => {
	const a = session({id: "a", day: 1, start: "10:00", lead: 15}); // Mon 09:45
	const b = session({id: "b", day: 1, start: "09:45", lead: 0}); // Mon 09:45 (tie)
	const c = session({id: "c", day: 2, start: "08:00", lead: 0}); // Tue, later
	const {at, ids} = nextAttendanceAlarm([a, b, c], SUN_9);
	assert.equal(at, new Date(2026, 11, 7, 9, 45, 0).getTime());
	assert.deepEqual(ids.sort(), ["a", "b"]);
	assert.deepEqual(nextAttendanceAlarm([], SUN_9), {at: 0, ids: []});
});

test("sessionsToNotify: due at its slot, once, then suppressed by lastKey", () => {
	const s = session();
	const fireAt = nextReminderFor(s, SUN_9); // Mon 09:45
	const r = sessionsToNotify([s], fireAt, fireAt, "", "22:30", "08:00");
	assert.equal(r.due.length, 1);
	assert.equal(r.key, slotKey(fireAt));
	// Same slot again with lastKey set -> nothing.
	assert.equal(sessionsToNotify([s], fireAt, fireAt, r.key, "22:30", "08:00").due.length, 0);
});

test("sessionsToNotify: nothing when the fire is stale (computer slept)", () => {
	const s = session();
	const fireAt = nextReminderFor(s, SUN_9);
	const late = fireAt + 60 * 60000; // an hour late
	assert.equal(sessionsToNotify([s], fireAt, late, "", "22:30", "08:00").due.length, 0);
});

test("sessionsToNotify: quiet-hours session is held, non-quiet one still fires", () => {
	// A class at 07:00 with 0 lead, quiet 22:30..08:00 -> 07:00 is inside quiet.
	const quiet = session({id: "q", day: 1, start: "07:00", lead: 0, quiet: true});
	const loud = session({id: "l", day: 1, start: "07:00", lead: 0, quiet: false});
	const fireAt = nextReminderFor(quiet, SUN_9);
	const only = sessionsToNotify([quiet], fireAt, fireAt, "", "22:30", "08:00");
	assert.equal(only.due.length, 0);
	const both = sessionsToNotify([quiet, loud], fireAt, fireAt, "", "22:30", "08:00");
	assert.deepEqual(
		both.due.map((s) => s.id),
		["l"]
	);
});
