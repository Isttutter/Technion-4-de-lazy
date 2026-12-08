// Pomodoro state machine shared by the study-mode page (focus.ts) and the service worker.
// State lives only in chrome.storage.local under "pomo": settings + the current phase. No history is kept.

export type PomoPhase = "work" | "break" | "long";
export interface Pomo {
	work: number; // minutes
	brk: number;
	long: number;
	every: number; // long break after this many work rounds
	notify: boolean;
	phase: PomoPhase;
	running: boolean;
	endsAt: number; // epoch ms, meaningful while running
	remainingMs: number; // meaningful while paused/stopped
	round: number; // work rounds finished in the current sitting (reset clears it)
}

export const POMO_ALARM = "tsk_pomo";
export const POMO_DEFAULT: Pomo = {
	work: 25,
	brk: 5,
	long: 15,
	every: 4,
	notify: false,
	phase: "work",
	running: false,
	endsAt: 0,
	remainingMs: 25 * 60_000,
	round: 0,
};

export const clampMin = (v: unknown, lo: number, hi: number, dflt: number) => {
	const n = Math.round(Number(v));
	return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

export const phaseMinutes = (p: Pomo, phase: PomoPhase = p.phase) =>
	phase === "work" ? p.work : phase === "break" ? p.brk : p.long;

export const PHASE_LABEL: Record<PomoPhase, string> = {work: "לימוד", break: "הפסקה", long: "הפסקה ארוכה"};

/** The phase that follows the current one (pure). */
export function nextPhase(p: Pomo): {phase: PomoPhase; round: number} {
	if (p.phase !== "work") return {phase: "work", round: p.round};
	const round = p.round + 1;
	return {phase: round % p.every === 0 ? "long" : "break", round};
}

/** Move to the next phase. If it was running, keep running from `now`. */
export function advance(p: Pomo, now: number): Pomo {
	const {phase, round} = nextPhase(p);
	const ms = phaseMinutes(p, phase) * 60_000;
	return {...p, phase, round, remainingMs: ms, endsAt: p.running ? now + ms : 0};
}

export async function loadPomo(): Promise<Pomo> {
	const {pomo} = (await chrome.storage.local.get({pomo: POMO_DEFAULT})) as {pomo: Partial<Pomo>};
	return {...POMO_DEFAULT, ...pomo};
}

export async function savePomo(p: Pomo) {
	await chrome.storage.local.set({pomo: p});
	await chrome.alarms.clear(POMO_ALARM);
	if (p.running) await chrome.alarms.create(POMO_ALARM, {when: Math.max(p.endsAt, Date.now() + 1000)});
}

/** Service worker side: the alarm fired, so finish the phase, notify if the user opted in, start the next one. */
export async function onPomoAlarm() {
	const p = await loadPomo();
	if (!p.running) return;
	const finished = p.phase;
	const next = advance(p, Date.now());
	await savePomo(next);
	if (p.notify) {
		const msg =
			finished === "work"
				? `סיימת סבב לימוד. עכשיו ${PHASE_LABEL[next.phase]} של ${phaseMinutes(next)} דק׳.`
				: `ההפסקה נגמרה. סבב לימוד של ${next.work} דק׳ מתחיל.`;
		await chrome.notifications.create(`tsk_pomo_${Date.now()}`, {
			type: "basic",
			title: "⏱️ פומודורו",
			iconUrl: chrome.runtime.getURL("icons/brand/icon-128.png"),
			message: msg,
		});
	}
}
