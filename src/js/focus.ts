// Study mode: a Pomodoro timer and on-device dictation.
// Privacy: the timer stores only its settings + current phase (chrome.storage.local). Dictation runs only after the
// mic button is pressed, uses Chrome's on-device speech recognition only (processLocally), never falls back to a
// cloud recogniser, and keeps no audio — the Web Speech API returns text only.
import {
	type Pomo,
	PHASE_LABEL,
	POMO_ALARM,
	clampMin,
	advance,
	loadPomo,
	phaseMinutes,
	savePomo,
	POMO_DEFAULT,
} from "./pomo.js";
import {resolveTheme} from "./utils.js";
import {CalmMusic} from "./calm_music.js";
import * as spotify from "./spotify.js";
import {
	type TimerState,
	TIMER_ALARM,
	TIMER_DEFAULT,
	clampMinutes,
	fmtClock,
	isDone,
	loadTimer,
	remaining as timerRemaining,
	saveTimer,
} from "./timer.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const {theme} = (await chrome.storage.local.get({theme: "auto"})) as {theme: "light" | "dark" | "auto"};
resolveTheme(theme);

/* ---------------- Pomodoro ---------------- */
let pomo: Pomo = await loadPomo();
const fmt = (ms: number) => {
	const s = Math.max(0, Math.ceil(ms / 1000));
	return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const remaining = () => (pomo.running ? pomo.endsAt - Date.now() : pomo.remainingMs);

function render() {
	$("pomo_clock").textContent = fmt(remaining());
	$("pomo_phase").textContent =
		`${PHASE_LABEL[pomo.phase]}${pomo.round ? ` · סבב ${pomo.round + (pomo.phase === "work" ? 1 : 0)}` : ""}`;
	$("pomo_start").hidden = pomo.running;
	$("pomo_start").textContent = pomo.remainingMs < phaseMinutes(pomo) * 60_000 ? "המשך" : "התחלה";
	$("pomo_pause").hidden = !pomo.running;
	$<HTMLInputElement>("pomo_work").value = String(pomo.work);
	$<HTMLInputElement>("pomo_brk").value = String(pomo.brk);
	$<HTMLInputElement>("pomo_long").value = String(pomo.long);
	$<HTMLInputElement>("pomo_every").value = String(pomo.every);
	$<HTMLInputElement>("pomo_notify").checked = pomo.notify;
	document.title = `${pomo.running ? `${fmt(remaining())} · ` : ""}מצב לימוד`;
}

async function commit(p: Pomo) {
	pomo = p;
	render();
	await savePomo(p);
}

$("pomo_start").addEventListener("click", () =>
	commit({...pomo, running: true, endsAt: Date.now() + pomo.remainingMs})
);
$("pomo_pause").addEventListener("click", () =>
	commit({...pomo, running: false, remainingMs: Math.max(0, pomo.endsAt - Date.now()), endsAt: 0})
);
$("pomo_reset").addEventListener("click", () =>
	commit({...pomo, running: false, phase: "work", round: 0, endsAt: 0, remainingMs: pomo.work * 60_000})
);
$("pomo_skip").addEventListener("click", () => commit(advance(pomo, Date.now())));

for (const [id, key, lo, hi] of [
	["pomo_work", "work", 1, 180],
	["pomo_brk", "brk", 1, 60],
	["pomo_long", "long", 1, 90],
	["pomo_every", "every", 2, 12],
] as const) {
	$(id).addEventListener("change", () => {
		const v = clampMin($<HTMLInputElement>(id).value, lo, hi, POMO_DEFAULT[key]);
		const next: Pomo = {...pomo, [key]: v};
		// A stopped timer that hasn't started this phase picks up the new length right away.
		if (!next.running && pomo.remainingMs === phaseMinutes(pomo) * 60_000)
			next.remainingMs = phaseMinutes(next) * 60_000;
		void commit(next);
	});
}

$("pomo_notify").addEventListener("change", async () => {
	const want = $<HTMLInputElement>("pomo_notify").checked;
	await commit({...pomo, notify: want});
});

chrome.storage.onChanged.addListener((changes, area) => {
	if (area === "local" && changes.pomo) {
		pomo = {...POMO_DEFAULT, ...(changes.pomo.newValue as Partial<Pomo>)};
		render();
	}
});
// If the page was closed when the alarm should have fired and the worker hasn't caught up yet, just keep showing 00:00
// until it does; the alarm itself is the single source of truth for phase changes.
void chrome.alarms.get(POMO_ALARM);
setInterval(render, 500);
render();

/* ---------------- One-shot timer ---------------- */
let timer: TimerState = await loadTimer();

function renderTimer() {
	const left = timerRemaining(timer, Date.now());
	$("timer_clock").textContent = fmtClock(left);
	$("timer_start").hidden = timer.running;
	$("timer_start").textContent = !timer.running && timer.remainingMs < timer.durationMs ? "המשך" : "התחלה";
	$("timer_pause").hidden = !timer.running;
	$<HTMLInputElement>("timer_min").value = String(Math.round(timer.durationMs / 60_000));
	$<HTMLInputElement>("timer_label").value = timer.label;
	$<HTMLInputElement>("timer_notify").checked = timer.notify;
}

async function commitTimer(t: TimerState) {
	timer = t;
	renderTimer();
	await saveTimer(t);
}

$("timer_start").addEventListener("click", () => {
	// Fresh start when nothing is part-way through; otherwise resume the paused remainder.
	const base = timer.remainingMs > 0 && timer.remainingMs < timer.durationMs ? timer.remainingMs : timer.durationMs;
	void commitTimer({...timer, running: true, endsAt: Date.now() + base, remainingMs: base});
});
$("timer_pause").addEventListener("click", () =>
	commitTimer({...timer, running: false, remainingMs: Math.max(0, timer.endsAt - Date.now()), endsAt: 0})
);
$("timer_reset").addEventListener("click", () =>
	commitTimer({...timer, running: false, endsAt: 0, remainingMs: timer.durationMs})
);
$("timer_min").addEventListener("change", () => {
	const durationMs = clampMinutes($<HTMLInputElement>("timer_min").value);
	void commitTimer({...timer, durationMs, running: false, endsAt: 0, remainingMs: durationMs});
});
$("timer_label").addEventListener("change", () =>
	commitTimer({...timer, label: $<HTMLInputElement>("timer_label").value.trim().slice(0, 60)})
);
$("timer_notify").addEventListener("change", () =>
	commitTimer({...timer, notify: $<HTMLInputElement>("timer_notify").checked})
);
for (const b of document.querySelectorAll<HTMLButtonElement>("#timer_presets button"))
	b.addEventListener("click", () => {
		const durationMs = clampMinutes(b.dataset.min);
		void commitTimer({
			...timer,
			durationMs,
			running: true,
			endsAt: Date.now() + durationMs,
			remainingMs: durationMs,
		});
	});

chrome.storage.onChanged.addListener((changes, area) => {
	if (area === "local" && changes.timer) {
		timer = {...TIMER_DEFAULT, ...(changes.timer.newValue as Partial<TimerState>)};
		renderTimer();
	}
});
// The worker's alarm is the source of truth for completion; the page just reflects it and shows 00:00 meanwhile.
setInterval(() => {
	if (timer.running && isDone(timer, Date.now())) timer = {...timer, running: false, endsAt: 0, remainingMs: 0};
	renderTimer();
}, 500);
void chrome.alarms.get(TIMER_ALARM);
renderTimer();
if (location.hash === "#timer") $("timer_clock").closest(".sl-card")?.scrollIntoView();

/* ---------------- Spotify (optional; falls back to opening the web player) ---------------- */
{
	const box = $("spotify");
	const connected = $("sp_connected");
	const disconnected = $("sp_disconnected");
	const connectBtn = $<HTMLButtonElement>("sp_connect");
	const hint = $("sp_hint");
	const now = $("sp_now");
	let pollTimer: ReturnType<typeof setInterval> | null = null;

	const reason = (r?: string) =>
		r === "premium"
			? "נדרש חשבון Spotify Premium לשליטה. אפשר לפתוח את הנגן באתר למטה."
			: r === "no_device"
				? "אין מכשיר פעיל. פתח את Spotify (אפליקציה או אתר) ונגן משהו, ואז נסה שוב."
				: r === "auth"
					? "צריך להתחבר מחדש ל־Spotify."
					: "לא הצלחתי — נסה שוב, או פתח את הנגן באתר.";

	async function refreshNow() {
		const {track, result} = await spotify.nowPlaying();
		if (track) {
			now.textContent = `${track.isPlaying ? "▶️" : "⏸️"} ${track.title} — ${track.artist}`;
			$("sp_play").hidden = track.isPlaying;
			$("sp_pause").hidden = !track.isPlaying;
			if (track.volume !== null) $<HTMLInputElement>("sp_vol").value = String(track.volume);
			hint.textContent = "";
		} else {
			now.textContent = "לא מתנגן כלום כרגע.";
			if (!result.ok) hint.textContent = reason(result.reason);
		}
	}

	async function showState() {
		if (!spotify.isConfigured()) {
			// No publisher client ID in this build: only the open-web-player buttons work.
			connectBtn.hidden = true;
			hint.textContent = "שליטה מלאה ב־Spotify לא מוגדרת בגרסה הזו. הכפתורים למטה פותחים את הנגן באתר.";
			return;
		}
		const on = await spotify.isConnected();
		connected.hidden = !on;
		disconnected.hidden = on;
		connectBtn.hidden = on;
		if (on) {
			await refreshNow();
			if (!pollTimer) pollTimer = setInterval(() => void refreshNow(), 6000);
		} else if (pollTimer) {
			clearInterval(pollTimer);
			pollTimer = null;
		}
	}

	const act = async (fn: () => Promise<spotify.SpotifyResult>) => {
		const r = await fn();
		if (!r.ok) hint.textContent = reason(r.reason);
		else hint.textContent = "";
		await refreshNow();
	};

	connectBtn.addEventListener("click", async () => {
		hint.textContent = "נפתח חלון התחברות ל־Spotify…";
		const r = await spotify.connect();
		hint.textContent = r.ok ? "✓ מחובר" : r.msg === "permissions_declined" ? "ההרשאה נדחתה." : reason(r.reason);
		await showState();
	});
	$("sp_disconnect").addEventListener("click", async () => {
		await spotify.disconnect();
		await showState();
	});
	$("sp_play").addEventListener("click", () => void act(spotify.play));
	$("sp_pause").addEventListener("click", () => void act(spotify.pause));
	$("sp_next").addEventListener("click", () => void act(spotify.next));
	$("sp_prev").addEventListener("click", () => void act(spotify.previous));
	$("sp_vol").addEventListener(
		"change",
		() => void act(() => spotify.setVolume(Number($<HTMLInputElement>("sp_vol").value)))
	);

	void showState();
	if (location.hash === "#spotify") box.scrollIntoView();
}

/* ---------------- Dictation (on-device only) ---------------- */
type Avail = "available" | "downloadable" | "downloading" | "unavailable";
interface SRStatic {
	new (): SR;
	available?: (o: {langs: string[]; processLocally: boolean}) => Promise<Avail>;
	install?: (o: {langs: string[]; processLocally: boolean}) => Promise<boolean>;
}
interface SR extends EventTarget {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	processLocally?: boolean;
	start(): void;
	stop(): void;
	abort(): void;
	onresult:
		| ((e: {resultIndex: number; results: ArrayLike<ArrayLike<{transcript: string}> & {isFinal: boolean}>}) => void)
		| null;
	onerror: ((e: {error: string}) => void) | null;
	onend: (() => void) | null;
}
const w = window as unknown as {SpeechRecognition?: SRStatic; webkitSpeechRecognition?: SRStatic};
const SRC: SRStatic | undefined = w.SpeechRecognition ?? w.webkitSpeechRecognition;

const dStatus = (t: string) => ($("dict_status").textContent = t);
const mic = $<HTMLButtonElement>("dict_mic");
const install = $<HTMLButtonElement>("dict_install");
const text = $<HTMLTextAreaElement>("dict_text");
let rec: SR | null = null;
let base = ""; // text before the current session's interim results

const lang = () => $<HTMLSelectElement>("dict_lang").value;

/** Only on-device recognition is allowed. Anything we can't confirm as local stays disabled. */
async function checkLocal() {
	mic.disabled = true;
	install.hidden = true;
	if (!SRC) return dStatus("הדפדפן לא תומך בזיהוי דיבור. ההכתבה כבויה.");
	if (typeof SRC.available !== "function" || !("processLocally" in SRC.prototype)) {
		return dStatus(
			"הגרסה הזו של Chrome לא תומכת בזיהוי דיבור על המכשיר (נדרש Chrome 139 ומעלה). כדי לא לשלוח קול לשרת, ההכתבה כבויה."
		);
	}
	let a: Avail;
	try {
		a = await SRC.available({langs: [lang()], processLocally: true});
	} catch {
		a = "unavailable";
	}
	if (a === "available") {
		mic.disabled = false;
		dStatus("מוכן. זיהוי הדיבור רץ על המחשב שלך.");
	} else if (a === "downloadable") {
		install.hidden = false;
		dStatus(
			"צריך להוריד פעם אחת חבילת שפה לזיהוי מקומי. הלחיצה מורידה מודל דיבור מ־Google למחשב; הקול שלך לא נשלח."
		);
	} else if (a === "downloading") {
		dStatus("חבילת השפה בהורדה… נסה שוב בעוד רגע.");
		setTimeout(checkLocal, 4000);
	} else {
		dStatus("זיהוי דיבור על המכשיר לא זמין לשפה הזו במחשב הזה. כדי לא לשלוח קול לשרת, ההכתבה כבויה.");
	}
}

install.addEventListener("click", async () => {
	if (!SRC?.install) return;
	install.disabled = true;
	dStatus("מוריד חבילת שפה…");
	try {
		const ok = await SRC.install({langs: [lang()], processLocally: true});
		if (!ok) dStatus("ההורדה לא הצליחה. ההכתבה נשארת כבויה.");
	} catch {
		dStatus("ההורדה לא הצליחה. ההכתבה נשארת כבויה.");
	}
	install.disabled = false;
	await checkLocal();
});

function stop() {
	rec?.stop();
}

mic.addEventListener("click", () => {
	if (rec) return stop();
	if (!SRC) return;
	const r = new SRC();
	r.processLocally = true;
	if (r.processLocally !== true) return dStatus("לא ניתן לאשר זיהוי מקומי. ההכתבה לא הופעלה.");
	r.lang = lang();
	r.continuous = true;
	r.interimResults = true;
	base = text.value ? text.value.replace(/\s*$/, " ") : "";
	r.onresult = (e) => {
		let finals = "";
		let interim = "";
		for (let i = 0; i < e.results.length; i++) {
			const res = e.results[i];
			if (res.isFinal) finals += res[0].transcript;
			else interim += res[0].transcript;
		}
		text.value = base + finals + interim;
	};
	r.onerror = (e) => {
		dStatus(
			e.error === "not-allowed"
				? "אין הרשאת מיקרופון. אפשר לאשר אותה בסמל המנעול שליד הכתובת."
				: e.error === "language-not-supported"
					? "השפה לא נתמכת בזיהוי מקומי."
					: `ההכתבה נעצרה (${e.error}).`
		);
	};
	r.onend = () => {
		rec = null;
		mic.setAttribute("aria-pressed", "false");
		mic.textContent = "🎙️ התחל הכתבה";
		if (!/נעצרה|הרשאת|לא נתמכת/.test($("dict_status").textContent ?? "")) dStatus("ההכתבה נעצרה. המיקרופון סגור.");
	};
	try {
		r.start();
	} catch {
		return dStatus("לא ניתן להפעיל את ההכתבה.");
	}
	rec = r;
	mic.setAttribute("aria-pressed", "true");
	mic.textContent = "⏹️ עצור";
	dStatus("מקשיב… (על המכשיר)");
});

$("dict_lang").addEventListener("change", () => {
	stop();
	void checkLocal();
});
$("dict_copy").addEventListener("click", async () => {
	await navigator.clipboard.writeText(text.value);
	dStatus("הועתק.");
});
$("dict_clear").addEventListener("click", () => {
	text.value = "";
});
// Close the mic when the tab is hidden or closed: no background recording.
document.addEventListener("visibilitychange", () => {
	if (document.hidden) stop();
});
window.addEventListener("pagehide", stop);

void checkLocal();

/* ---------------- Calm study music ---------------- */
// Generated on this device (see calm_music.ts). Playback needs a click (browser autoplay rules), so opening the page
// from the popup's music shortcut scrolls here and highlights the play button rather than starting sound by itself.
const music = new CalmMusic();
const calmBtn = $("calm_play");
const calmStatus = (t: string) => ($("calm_status").textContent = t);
const savedCalm = (await chrome.storage.local.get({calm_vol: 50, calm_rain: false})) as {
	calm_vol: number;
	calm_rain: boolean;
};
$<HTMLInputElement>("calm_vol").value = String(savedCalm.calm_vol);
$<HTMLInputElement>("calm_rain").checked = savedCalm.calm_rain;
music.volume = savedCalm.calm_vol / 100;
music.rain = savedCalm.calm_rain;

calmBtn.addEventListener("click", async () => {
	if (music.playing) {
		calmBtn.setAttribute("aria-pressed", "false");
		calmBtn.textContent = "▶️ נגן ברצף";
		calmStatus("נעצר.");
		await music.stop();
		return;
	}
	try {
		await music.start();
		calmBtn.setAttribute("aria-pressed", "true");
		calmBtn.textContent = "⏸️ עצור";
		calmStatus("מתנגן ברצף… אפשר להשאיר את הלשונית פתוחה ברקע.");
	} catch {
		calmStatus("לא הצלחתי להפעיל את המוזיקה בדפדפן הזה.");
	}
});
$<HTMLInputElement>("calm_vol").addEventListener("input", (e) => {
	const v = Number((e.target as HTMLInputElement).value);
	music.volume = v / 100;
	void chrome.storage.local.set({calm_vol: v});
});
$<HTMLInputElement>("calm_rain").addEventListener("change", (e) => {
	const on = (e.target as HTMLInputElement).checked;
	music.rain = on;
	void chrome.storage.local.set({calm_rain: on});
});
if (location.hash === "#calm") {
	$("calm").scrollIntoView({block: "start"});
	calmBtn.focus();
	calmStatus("לחצו ▶️ כדי להתחיל את המוזיקה.");
}
