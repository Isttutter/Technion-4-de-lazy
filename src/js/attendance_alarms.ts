// Attendance reminders in the background (imported by service_worker.ts). Opt-in, this device only, no server.
// One alarm for the next session reminder, recomputed from local wall-clock on startup, on settings changes and every
// hour (so a time-zone or clock change moves it). Each slot notifies at most once (attendance_reminder.lastKey) and
// not long after it was due (the computer slept). It only pings the student to attend sessions they typed in; it
// never touches any attendance record.
import {type ClassSession, nextAttendanceAlarm, sanitizeSessions, sessionsToNotify} from "./attendance_core.js";
import {DEFAULT_REMINDERS, sanitizeProfile} from "./planner_core.js";

export const ATT_ALARM = "tfdl_att_reminder";
export const ATT_CHECK = "tfdl_att_check";
const NOTE_ID = "tfdl_att";

type ReminderState = {scheduledFor: number; lastKey: string};

async function load() {
	const s = await chrome.storage.local.get({
		attendance_sessions: [],
		attendance_reminder: {scheduledFor: 0, lastKey: ""},
		planner_profile: null,
	});
	const profile = sanitizeProfile(s.planner_profile, Date.now());
	return {
		sessions: sanitizeSessions(s.attendance_sessions, () => crypto.randomUUID().slice(0, 12)),
		state: s.attendance_reminder as ReminderState,
		quietStart: profile?.reminders.quietStart ?? DEFAULT_REMINDERS.quietStart,
		quietEnd: profile?.reminders.quietEnd ?? DEFAULT_REMINDERS.quietEnd,
	};
}

/** (Re)creates the next attendance alarm, or removes it when no session is scheduled. Safe to call repeatedly. */
export async function scheduleAttendanceReminder(now = Date.now()) {
	const {sessions, state} = await load();
	const next = nextAttendanceAlarm(sessions, now).at;
	const existing = await chrome.alarms.get(ATT_ALARM);
	if (!next) {
		if (existing) await chrome.alarms.clear(ATT_ALARM);
		await chrome.alarms.clear(ATT_CHECK);
		if (sessions.length) await chrome.storage.local.set({attendance_reminder: {...state, scheduledFor: 0}});
		else await chrome.storage.local.remove("attendance_reminder");
		return 0;
	}
	if (!existing || Math.abs(existing.scheduledTime - next) > 1000)
		await chrome.alarms.create(ATT_ALARM, {when: next});
	if (!(await chrome.alarms.get(ATT_CHECK))) await chrome.alarms.create(ATT_CHECK, {periodInMinutes: 60});
	await chrome.storage.local.set({attendance_reminder: {...state, scheduledFor: next}});
	return next;
}

function message(due: ClassSession[]): string {
	if (due.length === 1) {
		const s = due[0];
		const when = s.lead > 0 ? `בעוד ${s.lead} דק' (${s.start})` : `עכשיו (${s.start})`;
		return `שיעור ${when}: ${s.course}`;
	}
	const names = due
		.slice(0, 3)
		.map((s) => `${s.course} (${s.start})`)
		.join(", ");
	return `${due.length} שיעורים מתחילים בקרוב: ${names}`;
}

export async function showAttendanceNotification(due: ClassSession[], test = false) {
	await chrome.notifications.clear(NOTE_ID);
	await chrome.notifications.create(NOTE_ID, {
		type: "basic",
		iconUrl: chrome.runtime.getURL("icons/brand/icon-128.png"),
		title: test ? "תזכורת נוכחות לניסיון" : "תזכורת נוכחות",
		message: test ? "כך תיראה תזכורת לפני שיעור." : message(due),
		priority: 1,
	});
}

export async function onAttendanceAlarm(alarm: chrome.alarms.Alarm) {
	const now = Date.now();
	if (alarm.name === ATT_CHECK) return void (await scheduleAttendanceReminder(now));
	// ATT_ALARM
	const {sessions, state, quietStart, quietEnd} = await load();
	const {key, due} = sessionsToNotify(
		sessions,
		state.scheduledFor || alarm.scheduledTime,
		now,
		state.lastKey,
		quietStart,
		quietEnd
	);
	if (key && due.length) {
		await chrome.storage.local.set({attendance_reminder: {...state, lastKey: key}});
		await showAttendanceNotification(due);
	}
	await scheduleAttendanceReminder(now + 1000);
}

const openToday = () => chrome.tabs.create({url: chrome.runtime.getURL("html/today.html#attendance")});

export function installAttendanceListeners() {
	chrome.notifications.onClicked.addListener((id) => {
		if (id !== NOTE_ID) return;
		void chrome.notifications.clear(NOTE_ID);
		void openToday();
	});
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "local" && "attendance_sessions" in changes) void scheduleAttendanceReminder();
	});
	chrome.runtime.onMessage.addListener((m, _sender, sendResponse) => {
		if (m?.type !== "tfdl_att_test") return;
		void showAttendanceNotification([], true).then(() => sendResponse({ok: true}));
		return true;
	});
	chrome.runtime.onStartup.addListener(() => void scheduleAttendanceReminder());
	chrome.runtime.onInstalled.addListener(() => void scheduleAttendanceReminder());
}
