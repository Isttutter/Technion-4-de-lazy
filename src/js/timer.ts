// A one-shot countdown timer, shared by the study-mode page (focus.ts) and the service worker, and separate from the
// Pomodoro cycle. State lives only in chrome.storage.local under "timer": the duration, an optional label, and whether
// it is running. No history is kept. The pure helpers (fmtClock / clampMinutes / remaining / isDone) carry no chrome.*
// so they unit-test on their own.

export interface TimerState {
	label: string; // optional name the user typed, e.g. "תרגיל 3"
	durationMs: number; // the length last set
	running: boolean;
	endsAt: number; // epoch ms, meaningful while running
	remainingMs: number; // meaningful while paused/stopped
	notify: boolean; // system notification when it finishes
}

export const TIMER_ALARM = "tsk_timer";
export const MAX_MIN = 1440; // 24h
export const TIMER_DEFAULT: TimerState = {
	label: "",
	durationMs: 10 * 60_000,
	running: false,
	endsAt: 0,
	remainingMs: 10 * 60_000,
	notify: true,
};

/** Minutes (number or string) clamped to [1, 1440] → ms; falls back to 10 min. */
export const clampMinutes = (v: unknown): number => {
	const n = Math.round(Number(v));
	return (Number.isFinite(n) ? Math.min(MAX_MIN, Math.max(1, n)) : 10) * 60_000;
};

/** "MM:SS", or "H:MM:SS" once an hour or more remains. Never negative. */
export const fmtClock = (ms: number): string => {
	const s = Math.max(0, Math.ceil(ms / 1000));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	const pad = (n: number) => String(n).padStart(2, "0");
	return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

export const remaining = (t: TimerState, now: number): number =>
	t.running ? Math.max(0, t.endsAt - now) : t.remainingMs;

export const isDone = (t: TimerState, now: number): boolean => t.running && now >= t.endsAt;

export async function loadTimer(): Promise<TimerState> {
	const {timer} = (await chrome.storage.local.get({timer: TIMER_DEFAULT})) as {timer: Partial<TimerState>};
	return {...TIMER_DEFAULT, ...timer};
}

export async function saveTimer(t: TimerState) {
	await chrome.storage.local.set({timer: t});
	await chrome.alarms.clear(TIMER_ALARM);
	if (t.running) await chrome.alarms.create(TIMER_ALARM, {when: Math.max(t.endsAt, Date.now() + 1000)});
}

/** Service-worker side: the countdown reached zero. Stop it and notify if the user opted in. */
export async function onTimerAlarm() {
	const t = await loadTimer();
	if (!t.running) return;
	await saveTimer({...t, running: false, endsAt: 0, remainingMs: 0});
	if (t.notify)
		await chrome.notifications.create(`tsk_timer_${Date.now()}`, {
			type: "basic",
			title: "⏲️ הטיימר נגמר",
			iconUrl: chrome.runtime.getURL("icons/brand/icon-128.png"),
			message: t.label ? `הזמן נגמר: ${t.label}` : "הזמן שהגדרת הסתיים.",
		});
}
