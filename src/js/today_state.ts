// Shared state and small DOM helpers of the "היום" page (today.ts, today_profile.ts).
import {type ImportedItem, type Mission, type Profile, importItems, sanitizeProfile} from "./planner_core";
import {resolveTheme} from "./utils";

export const $ = <T extends HTMLElement = HTMLElement>(i: string) => document.getElementById(i) as T;
export const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const uid = () => crypto.randomUUID().slice(0, 12);
export const msg = (t: string, err = false) => {
	$("msg").textContent = t;
	$("msg").classList.toggle("err", err);
};

export const stored = await chrome.storage.local.get({
	theme: "auto",
	planner_profile: null,
	planner_missions: [],
	planner_imported: {at: 0, items: []},
	user_agenda: {},
	moodle_cal_courses: {},
});
resolveTheme(stored.theme as "light" | "dark" | "auto");
export const state: {profile: Profile | null; missions: Mission[]} = {
	profile: sanitizeProfile(stored.planner_profile, Date.now()),
	missions: Array.isArray(stored.planner_missions) ? (stored.planner_missions as Mission[]) : [],
};
export const syncedAt = (stored.planner_imported as {at: number}).at;
export const moodleCourses = Object.entries(stored.moodle_cal_courses as Record<string, string>)
	.filter(([, n]) => typeof n === "string" && n.trim())
	.map(([num, name]) => ({id: `m${num.replace(/\W/g, "")}`.slice(0, 40), name: name.trim().slice(0, 80)}));

/** Imported = the organizer's last sync + the student's own organizer items (always current, from storage). */
export function imported(now = Date.now()): ImportedItem[] {
	const synced = ((stored.planner_imported as {items: unknown[]}).items ?? []) as Parameters<typeof importItems>[0];
	const own = Object.entries(stored.user_agenda as Record<string, HWAssignment>).map(([k, a]) => ({
		...a,
		eventID: Number(k),
		sys: "ua",
	}));
	return importItems([...synced.filter((a) => a.sys !== "ua"), ...own], now);
}

export const saveMissions = async () => chrome.storage.local.set({planner_missions: state.missions});
export async function saveProfile(p: Profile) {
	state.profile = p;
	await chrome.storage.local.set({planner_profile: p});
}
export const courseName = (id: string) => state.profile?.courses.find((c) => c.id === id)?.name ?? "";
export const fmt = (t: number) =>
	new Date(t).toLocaleString("he-IL", {
		weekday: "short",
		day: "numeric",
		month: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, txt = "", cls = "") => {
	const e = document.createElement(tag);
	if (txt) e.textContent = txt;
	if (cls) e.className = cls;
	return e;
};
export const btn = (label: string, onClick: () => void, aria = "") => {
	const b = el("button", label, "sl-btn td-small");
	b.type = "button";
	if (aria) b.setAttribute("aria-label", aria);
	b.addEventListener("click", onClick);
	return b;
};

/** The page's main render, set by today.ts (the forms module calls it after saving). */
let renderHook = () => {};
export const setRender = (fn: () => void) => (renderHook = fn);
export const rerender = () => renderHook();
