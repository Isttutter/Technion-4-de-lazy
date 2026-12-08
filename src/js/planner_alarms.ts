// Study reminders in the background (imported by service_worker.ts). Opt-in, on this device only, no server.
// One alarm for the next reminder slot, recomputed from local wall-clock time on startup, on settings changes and
// every hour (so a time-zone or clock change moves it). Each slot notifies at most once (planner_reminder.lastKey),
// never inside quiet hours, and not hours late after the computer slept. Snooze is a separate one-shot alarm.
import {
	type Mission,
	type Profile,
	nextReminderAt,
	sanitizeProfile,
	slotToNotify,
	snoozeUntil,
	todayList,
} from "./planner_core.js";

export const PLAN_ALARM = "tfdl_plan_reminder";
export const PLAN_SNOOZE = "tfdl_plan_snooze";
export const PLAN_CHECK = "tfdl_plan_check";
const NOTE_ID = "tfdl_plan";

type ReminderState = {scheduledFor: number; lastKey: string};

async function load() {
	const s = await chrome.storage.local.get({
		planner_profile: null,
		planner_missions: [],
		planner_reminder: {scheduledFor: 0, lastKey: ""},
	});
	return {
		profile: sanitizeProfile(s.planner_profile, Date.now()) as Profile | null,
		missions: (Array.isArray(s.planner_missions) ? s.planner_missions : []) as Mission[],
		state: s.planner_reminder as ReminderState,
	};
}

/** (Re)creates the next reminder alarm, or removes it when reminders are off. Safe to call any number of times. */
export async function schedulePlanReminder(now = Date.now()) {
	const {profile, state} = await load();
	const next = profile ? nextReminderAt(profile.reminders, now) : 0;
	const existing = await chrome.alarms.get(PLAN_ALARM);
	if (!next) {
		if (existing) await chrome.alarms.clear(PLAN_ALARM);
		await chrome.alarms.clear(PLAN_CHECK);
		await chrome.alarms.clear(PLAN_SNOOZE);
		// After "erase everything" there is no profile: leave no reminder state behind either.
		if (profile) await chrome.storage.local.set({planner_reminder: {...state, scheduledFor: 0}});
		else await chrome.storage.local.remove("planner_reminder");
		return 0;
	}
	if (!existing || Math.abs(existing.scheduledTime - next) > 1000)
		await chrome.alarms.create(PLAN_ALARM, {when: next});
	if (!(await chrome.alarms.get(PLAN_CHECK))) await chrome.alarms.create(PLAN_CHECK, {periodInMinutes: 60});
	await chrome.storage.local.set({planner_reminder: {...state, scheduledFor: next}});
	return next;
}

function summary(missions: Mission[]) {
	const {active} = todayList(missions, Date.now());
	if (!active.length) return 'אין משימות פתוחות להיום. אפשר לבחור משימה בדף "היום".';
	const first = active[0].title;
	return active.length === 1 ? `משימה להיום: ${first}` : `${active.length} משימות להיום. הראשונה: ${first}`;
}

export async function showPlanNotification(test = false) {
	const {profile, missions} = await load();
	const snoozeMin = profile?.reminders.snoozeMinutes ?? 30;
	await chrome.notifications.clear(NOTE_ID);
	await chrome.notifications.create(NOTE_ID, {
		type: "basic",
		iconUrl: chrome.runtime.getURL("icons/brand/icon-128.png"),
		title: test ? "תזכורת לניסיון" : "תזכורת ללימודים",
		message: summary(missions),
		buttons: [{title: 'פתיחת "היום"'}, {title: `נודניק ${snoozeMin} דק'`}],
		priority: 0,
	});
}

export async function onPlanAlarm(alarm: chrome.alarms.Alarm) {
	const now = Date.now();
	const {profile, state} = await load();
	if (alarm.name === PLAN_CHECK) return void (await schedulePlanReminder(now));
	if (alarm.name === PLAN_SNOOZE) {
		if (profile?.reminders.enabled) await showPlanNotification();
		return;
	}
	// PLAN_ALARM
	const key = profile
		? slotToNotify(profile.reminders, state.scheduledFor || alarm.scheduledTime, now, state.lastKey)
		: "";
	if (key) {
		await chrome.storage.local.set({planner_reminder: {...state, lastKey: key}});
		await showPlanNotification();
	}
	await schedulePlanReminder(now + 1000);
}

const openToday = () => chrome.tabs.create({url: chrome.runtime.getURL("html/today.html")});

export function installPlanListeners() {
	chrome.notifications.onClicked.addListener((id) => {
		if (id !== NOTE_ID) return;
		void chrome.notifications.clear(NOTE_ID);
		void openToday();
	});
	chrome.notifications.onButtonClicked.addListener(async (id, button) => {
		if (id !== NOTE_ID) return;
		await chrome.notifications.clear(NOTE_ID);
		if (button === 0) return void (await openToday());
		const {profile} = await load();
		if (profile) await chrome.alarms.create(PLAN_SNOOZE, {when: snoozeUntil(profile.reminders, Date.now())});
	});
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "local" && "planner_profile" in changes) void schedulePlanReminder();
	});
	chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
		if (message?.type !== "tfdl_plan_test") return;
		void showPlanNotification(true).then(() => sendResponse({ok: true}));
		return true;
	});
	chrome.runtime.onStartup.addListener(() => void schedulePlanReminder());
	chrome.runtime.onInstalled.addListener(() => void schedulePlanReminder());
}
