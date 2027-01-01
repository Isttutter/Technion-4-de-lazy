/**
 * "Let Claude control this tab" — background half.
 *
 * The user shares exactly one tab. While it is shared, the service worker keeps a WebSocket open to the local
 * Claude bridge (ws://127.0.0.1:<port>, started by Claude Desktop / Claude Code) and runs the commands it receives
 * on that tab only. Page actions are executed by the ai_control.ts content script in the tab.
 */

import {safePathPart} from "./utils.js";
import {messageIdFromOutlookUrl} from "./outlook_graph.js";
import {buildPreamble} from "./learn_core.js";

type BridgeStatus = "off" | "connecting" | "connected" | "no_token" | "bad_token" | "waiting";
type SessionState = {tfdl_shared_tab: number; tfdl_status: BridgeStatus};
type BridgeCommand = {id: number; cmd: string; args?: Record<string, unknown>};

const ALLOWED_URL = /^https:\/\/(([a-z0-9-]+\.)*technion\.ac\.il|panoptotech\.cloud\.panopto\.eu)(\/|$)/i;
const PAGE_COMMANDS = new Set([
	"read_page",
	"click",
	"type_text",
	"select_option",
	"set_checked",
	"scroll",
	"lecture_transcript",
]);
const RECONNECT_ALARM = "tfdl_reconnect";

let socket: WebSocket | null = null;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let backoff = 2000;
let connecting = false; // lock: several triggers (share, alarm, SW start) may call connect() at once

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getState(): Promise<SessionState> {
	return (await chrome.storage.session.get({tfdl_shared_tab: -1, tfdl_status: "off"})) as SessionState;
}

async function getConfig(): Promise<{token: string; port: number}> {
	const c = (await chrome.storage.local.get({ai_control_token: "", ai_control_port: 17327})) as {
		ai_control_token: string;
		ai_control_port: number;
	};
	return {token: c.ai_control_token.trim(), port: Number(c.ai_control_port) || 17327};
}

async function setStatus(status: BridgeStatus) {
	await chrome.storage.session.set({tfdl_status: status});
	await notifyTab();
}

async function notifyTab(tabId?: number) {
	const state = await getState();
	const target = tabId ?? state.tfdl_shared_tab;
	if (target < 0) return;
	try {
		await chrome.tabs.sendMessage(
			target,
			{type: "tfdl_state", shared: state.tfdl_shared_tab === target, status: state.tfdl_status},
			{frameId: 0}
		);
	} catch {
		/* the page may still be loading — it asks for its state when it starts */
	}
}

/* ------------------------------------------------------------------ *
 * WebSocket to the local bridge
 * ------------------------------------------------------------------ */
function stopSocket() {
	clearInterval(pingTimer);
	clearTimeout(retryTimer);
	retryTimer = undefined;
	if (socket) {
		socket.onclose = null;
		socket.close();
		socket = null;
	}
}

async function connect() {
	if (connecting) return;
	connecting = true;
	try {
		await openSocket();
	} finally {
		connecting = false;
	}
}

async function openSocket() {
	const state = await getState();
	if (state.tfdl_shared_tab < 0) return;
	if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;

	const {token, port} = await getConfig();
	if (!token) {
		await setStatus("no_token");
		return;
	}
	if (state.tfdl_status !== "bad_token") await setStatus("connecting");

	let ws: WebSocket;
	try {
		ws = new WebSocket(`ws://127.0.0.1:${port}`);
	} catch {
		scheduleReconnect();
		return;
	}
	socket = ws;

	ws.onopen = () => ws.send(JSON.stringify({type: "hello", token, version: chrome.runtime.getManifest().version}));
	ws.onmessage = async (event) => {
		let msg: Record<string, unknown>;
		try {
			msg = JSON.parse(String(event.data));
		} catch {
			return;
		}
		if (msg.type === "hello_ok") {
			backoff = 2000;
			clearInterval(pingTimer);
			// Regular traffic also keeps the MV3 service worker alive while a tab is shared.
			pingTimer = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 20000);
			await setStatus("connected");
		} else if (msg.type === "hello_error") {
			await setStatus("bad_token");
		} else if (typeof msg.id === "number" && typeof msg.cmd === "string") {
			const reply = await runCommand(msg as unknown as BridgeCommand);
			if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({id: msg.id, ...reply}));
		}
	};
	ws.onerror = () => {
		/* onclose follows */
	};
	ws.onclose = async () => {
		if (socket !== ws) return; // an old, replaced socket — nothing to do
		socket = null;
		clearInterval(pingTimer);
		const s = await getState();
		if (s.tfdl_shared_tab < 0) return;
		if (s.tfdl_status !== "bad_token") await setStatus("waiting");
		scheduleReconnect();
	};
}

function scheduleReconnect() {
	if (retryTimer) return;
	retryTimer = setTimeout(() => {
		retryTimer = undefined;
		void connect();
	}, backoff);
	backoff = Math.min(backoff * 2, 30000);
}

/* ------------------------------------------------------------------ *
 * Sharing
 * ------------------------------------------------------------------ */
async function share(tabId: number): Promise<{ok: boolean; error?: string}> {
	const tab = await chrome.tabs.get(tabId).catch(() => null);
	if (!tab?.url || !ALLOWED_URL.test(tab.url))
		return {ok: false, error: "אפשר לשתף רק לשונית של אתר טכניוני (מודל, וובוורק, Webcourse, פנופטו…)."};
	const prev = (await getState()).tfdl_shared_tab;
	await chrome.storage.session.set({tfdl_shared_tab: tabId});
	if (prev >= 0 && prev !== tabId) await notifyTab(prev);
	await chrome.alarms.create(RECONNECT_ALARM, {periodInMinutes: 0.5});
	backoff = 2000;
	stopSocket();
	await chrome.storage.session.set({tfdl_status: "connecting"});
	await notifyTab(tabId);
	void connect();
	return {ok: true};
}

async function stopSharing() {
	const prev = (await getState()).tfdl_shared_tab;
	await chrome.storage.session.set({tfdl_shared_tab: -1, tfdl_status: "off"});
	await chrome.alarms.clear(RECONNECT_ALARM);
	stopSocket();
	if (prev >= 0) await notifyTab(prev);
}

/* ------------------------------------------------------------------ *
 * Commands
 * ------------------------------------------------------------------ */
async function waitForLoad(tabId: number, timeout = 20000) {
	const end = Date.now() + timeout;
	await sleep(150);
	while (Date.now() < end) {
		const t = await chrome.tabs.get(tabId).catch(() => null);
		if (!t) return;
		if (t.status === "complete") return;
		await sleep(250);
	}
}

async function sendToPage(tabId: number, cmd: string, args: Record<string, unknown>) {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return (await chrome.tabs.sendMessage(tabId, {type: "tfdl_cmd", cmd, args}, {frameId: 0})) as {
				ok: boolean;
				result?: unknown;
				error?: string;
			};
		} catch {
			// content script not ready yet (page still loading) — wait and retry
			await waitForLoad(tabId);
			await sleep(400);
		}
	}
	return {ok: false, error: "The page did not respond. It may not be a Technion page — call get_tab_info."};
}

/** A tab's address and title as Claude may see them: only on Technion / Panopto pages. */
function shownTab(t: chrome.tabs.Tab): {url: string; title: string} {
	return t.url && ALLOWED_URL.test(t.url)
		? {url: t.url, title: t.title ?? ""}
		: {url: "(a non-Technion page — not shown)", title: ""};
}

async function runCommand({cmd, args = {}}: BridgeCommand): Promise<{ok: boolean; result?: unknown; error?: string}> {
	const {tfdl_shared_tab: tabId} = await getState();
	if (tabId < 0) return {ok: false, error: "The user stopped sharing the tab."};
	const tab = await chrome.tabs.get(tabId).catch(() => null);
	if (!tab) {
		await stopSharing();
		return {ok: false, error: "The shared tab was closed."};
	}

	try {
		switch (cmd) {
			case "tab_info": {
				// Off-site pages (the user followed a link out of Technion) aren't shown to Claude, not even their address.
				return {ok: true, result: {...shownTab(tab), loading: tab.status !== "complete", visible: tab.active}};
			}

			case "navigate": {
				const url = String(args.url ?? "");
				if (!ALLOWED_URL.test(url))
					return {
						ok: false,
						error: "Only https Technion sites (*.technion.ac.il) and Technion Panopto are allowed.",
					};
				await chrome.tabs.update(tabId, {url});
				await waitForLoad(tabId);
				const t = await chrome.tabs.get(tabId);
				return {ok: true, result: shownTab(t)};
			}

			case "go_back": {
				await chrome.tabs.goBack(tabId);
				await waitForLoad(tabId);
				const t = await chrome.tabs.get(tabId);
				return {ok: true, result: shownTab(t)};
			}

			case "download_video": {
				const u = new URL(tab.url ?? "about:blank");
				if (
					!ALLOWED_URL.test(u.href) ||
					!u.hostname.endsWith("panopto.eu") ||
					!(u.searchParams.get("id") ?? u.searchParams.get("tid"))
				)
					return {ok: false, error: "The shared tab is not a Panopto lecture page (Viewer.aspx?id=…)."};
				const info = await sendToPage(tabId, "lecture_video_url", {});
				if (!info.ok) return info;
				const v = info.result as {url: string; kind: string; title: string};
				if (v.kind === "hls")
					return {
						ok: false,
						error:
							"This recording is only available as an HLS stream (.m3u8), which the browser cannot save as one file. " +
							`Stream URL: ${v.url} — the user can download it with the free Panopto-Video-DL app ` +
							'(github.com/Panopto-Video-DL/Panopto-Video-DL) or with: ffmpeg -i "<url>" -c copy lecture.mp4',
					};
				const name = `${safePathPart(v.title || "lecture", "lecture", 100)}.mp4`;
				const downloadId = await chrome.downloads.download({url: v.url, filename: name, saveAs: false});
				return {
					ok: true,
					result: `Download started in the user's browser (id ${downloadId}): ${name} → their Downloads folder.`,
				};
			}

			case "screenshot": {
				// Same rule as every page command: only while the shared tab is on a Technion / Panopto page.
				if (!tab.url || !ALLOWED_URL.test(tab.url))
					return {ok: false, error: "The shared tab is now on a non-Technion page. Use navigate."};
				if (!tab.active)
					return {
						ok: false,
						error: "The shared tab is not the visible tab in its window. Ask the user to switch to it, or use read_page.",
					};
				let dataUrl: string;
				try {
					dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {format: "jpeg", quality: 70});
				} catch {
					return {
						ok: false,
						error:
							"Chrome only allows screenshots when the user shared this tab from the extension's toolbar button " +
							"(not from the button on the page). Use read_page instead, or ask the user to re-share it from the toolbar.",
					};
				}
				return {ok: true, result: {image: dataUrl.split(",")[1], mimeType: "image/jpeg"}};
			}

			default: {
				if (!PAGE_COMMANDS.has(cmd)) return {ok: false, error: `Unknown command: ${cmd}`};
				if (!tab.url || !ALLOWED_URL.test(tab.url))
					return {
						ok: false,
						error: "The shared tab is now on a non-Technion page. Use navigate.",
					};
				const urlBefore = tab.url;
				const reply = await sendToPage(tabId, cmd, args);
				if (reply.ok && (cmd === "click" || cmd === "type_text")) {
					await sleep(600);
					const t = await chrome.tabs.get(tabId).catch(() => null);
					if (t && (t.status !== "complete" || t.url !== urlBefore)) {
						await waitForLoad(tabId);
						const after = await chrome.tabs.get(tabId).catch(() => null);
						const shown = after ? shownTab(after) : {url: "(unknown)", title: ""};
						return {
							ok: true,
							result: `${String(reply.result)}\nThe page changed → now at ${shown.url} ("${shown.title}"). Call read_page to see it.`,
						};
					}
				}
				return reply;
			}
		}
	} catch (e) {
		return {ok: false, error: e instanceof Error ? e.message : String(e)};
	}
}

/* ------------------------------------------------------------------ *
 * Wiring — background context only (some pages import the service worker module for its helpers)
 * ------------------------------------------------------------------ */
const IS_BACKGROUND = typeof document === "undefined" || location.pathname.includes("_generated_background_page");

if (IS_BACKGROUND)
	chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
		if (typeof message?.type !== "string" || !message.type.startsWith("tfdl_")) return;
		(async () => {
			switch (message.type) {
				case "tfdl_share": {
					const tabId = typeof message.tabId === "number" ? message.tabId : sender.tab?.id;
					return tabId === undefined ? {ok: false, error: "no tab"} : share(tabId);
				}
				case "tfdl_stop":
					await stopSharing();
					return {ok: true};
				case "tfdl_status": {
					const s = await getState();
					const tabId = typeof message.tabId === "number" ? message.tabId : sender.tab?.id;
					return {
						shared: tabId !== undefined && s.tfdl_shared_tab === tabId,
						status: s.tfdl_status,
						sharedTab: s.tfdl_shared_tab,
					};
				}
				case "tfdl_config_changed": {
					const s = await getState();
					if (s.tfdl_shared_tab >= 0) {
						stopSocket();
						backoff = 2000;
						await chrome.storage.session.set({tfdl_status: "connecting"});
						void connect();
					}
					return {ok: true};
				}
				case "tfdl_open_slides": {
					// From the Moodle "✨ סכם" button: open the slides summary page next to the Moodle tab.
					const u = String(message.url ?? "");
					if (!/^https:\/\/([a-z0-9-]+\.)*technion\.ac\.il\//i.test(u)) return {ok: false, error: "bad url"};
					const q = new URLSearchParams({u, t: String(message.title ?? "").slice(0, 200)});
					await chrome.tabs.create({
						url: chrome.runtime.getURL(`html/slides.html?${q}`),
						index: sender.tab ? sender.tab.index + 1 : undefined,
						openerTabId: sender.tab?.id,
					});
					return {ok: true};
				}
				case "tfdl_open_slides_multi": {
					// From the Moodle "✨ סכם את כל הקבצים בנושא" button: summarize several files of one topic together.
					const raw = Array.isArray(message.files) ? (message.files as {u?: unknown; t?: unknown}[]) : [];
					const files = raw
						.map((f) => ({u: String(f.u ?? ""), t: String(f.t ?? "").slice(0, 200)}))
						.filter((f) => /^https:\/\/([a-z0-9-]+\.)*technion\.ac\.il\//i.test(f.u))
						.slice(0, 40);
					if (!files.length) return {ok: false, error: "no files"};
					const q = new URLSearchParams({
						m: JSON.stringify(files),
						t: String(message.title ?? "").slice(0, 200),
					});
					await chrome.tabs.create({
						url: chrome.runtime.getURL(`html/slides.html?${q}`),
						index: sender.tab ? sender.tab.index + 1 : undefined,
						openerTabId: sender.tab?.id,
					});
					return {ok: true};
				}
				case "tfdl_capture_visible": {
					// Fallback when a video's pixels can't be read directly. Only for Technion / Panopto tabs.
					const u = sender.tab?.url ?? "";
					if (
						!/^https:\/\/(([a-z0-9-]+\.)*technion\.ac\.il|panoptotech\.cloud\.panopto\.eu)\//i.test(u) ||
						!sender.tab
					)
						return {ok: false};
					try {
						const data = await chrome.tabs.captureVisibleTab(sender.tab.windowId, {
							format: "jpeg",
							quality: 85,
						});
						return {ok: true, b64: data.split(",")[1]};
					} catch {
						return {ok: false};
					}
				}
				case "tfdl_ai_files": {
					// From a content script (e.g. "Ask Claude" on a lecture video): open the chat with the prompt and keep
					// the files (a frame of the video) until ai_attach.ts in that tab picks them up.
					const provider = message.provider === "chatgpt" ? "chatgpt" : "claude";
					const files = Array.isArray(message.files) ? message.files.slice(0, 5) : [];
					const q = String(message.prompt ?? "");
					const base = provider === "claude" ? "https://claude.ai/new" : "https://chatgpt.com/";
					const url = q && q.length <= 6000 ? `${base}?q=${encodeURIComponent(q)}` : base;
					const tab = await chrome.tabs.create({url, index: sender.tab ? sender.tab.index + 1 : undefined});
					if (tab.id !== undefined) {
						const entry = {files, until: Date.now() + 180000};
						pendingFiles.set(tab.id, entry);
						// The service worker can be stopped while the chat tab loads (or a login redirect runs), which
						// empties pendingFiles; keep a copy in session storage (memory only, cleared with the browser).
						await chrome.storage.session.set({[`tfdl_pf_${tab.id}`]: entry}).catch(() => undefined);
					}
					return {ok: true};
				}
				case "tfdl_learn_preamble": {
					// Content-script study tools ask for the opt-in learning preamble; one source of truth (learn_core).
					const {learn_profile} = await chrome.storage.local.get({learn_profile: null});
					return {text: buildPreamble(learn_profile)};
				}
				case "tfdl_open_ai": {
					// From a content script (floating "Ask AI", Panopto) for providers we can't auto-attach to.
					// The background opens the tab so the popup blocker can't swallow it after the content script's
					// awaits — the slides/video pages hit the same bug and open via chrome.tabs directly. Only the
					// four fixed AI hosts are ever opened, and a prompt rides along only when short enough to prefill.
					const AIH: Record<string, (q: string) => string> = {
						claude: (q) =>
							q ? `https://claude.ai/new?q=${encodeURIComponent(q)}` : "https://claude.ai/new",
						chatgpt: (q) =>
							q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : "https://chatgpt.com/",
						gemini: () => "https://gemini.google.com/app",
						perplexity: (q) =>
							q
								? `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}`
								: "https://www.perplexity.ai/",
					};
					const make = AIH[String(message.provider)];
					if (!make) return {ok: false, error: "bad provider"};
					const q = String(message.prompt ?? "");
					await chrome.tabs.create({
						url: make(q && q.length <= 6000 ? q : ""),
						index: sender.tab ? sender.tab.index + 1 : undefined,
						openerTabId: sender.tab?.id,
					});
					return {ok: true};
				}
				case "tfdl_open_outlook_draft": {
					// From the Outlook "✨ נסח תשובה" panel: open the drafts page. Only the open message's id travels
					// (taken from the Outlook tab's own address); the page reads nothing until the user clicks.
					const mid = sender.tab?.url ? messageIdFromOutlookUrl(sender.tab.url) : null;
					await chrome.tabs.create({
						url: chrome.runtime.getURL(
							`html/outlook_draft.html${mid ? `?mid=${encodeURIComponent(mid)}` : ""}`
						),
						index: sender.tab ? sender.tab.index + 1 : undefined,
						openerTabId: sender.tab?.id,
					});
					return {ok: true};
				}
				case "tfdl_open_course": {
					// From the Moodle "🎓 אתר לימוד לכל הקורס" button: keep the course's item list and open the builder.
					const c = message.course;
					if (!c || !/^https:\/\/([a-z0-9-]+\.)*technion\.ac\.il\//i.test(String(c.url ?? "")))
						return {ok: false, error: "bad course"};
					const key = `course_${Date.now()}`;
					await chrome.storage.session.set({[key]: c});
					await chrome.tabs.create({
						url: chrome.runtime.getURL(`html/course.html?k=${key}`),
						index: sender.tab ? sender.tab.index + 1 : undefined,
						openerTabId: sender.tab?.id,
					});
					return {ok: true};
				}
				default:
					return {ok: false, error: "unknown message"};
			}
		})().then(sendResponse, (e) => sendResponse({ok: false, error: String(e)}));
		return true;
	});

// Files waiting for a chat tab opened by tfdl_ai_files (answered to ai_attach.ts in that tab). Extension pages answer
// "tsk_attach_get" themselves; the service worker answers its own "tsk_attach_get_bg", so the two never race.
const pendingFiles = new Map<number, {files: unknown[]; until: number}>();
async function takePending(tabId: number): Promise<{files: unknown[]; until: number} | null> {
	const key = `tfdl_pf_${tabId}`;
	let p = pendingFiles.get(tabId) ?? null;
	if (!p) {
		const got = (await chrome.storage.session.get(key).catch(() => ({}))) as Record<string, unknown>;
		p = (got[key] as {files: unknown[]; until: number} | undefined) ?? null;
		if (p) pendingFiles.set(tabId, p);
	}
	if (p && Date.now() > p.until) {
		await dropPending(tabId);
		return null;
	}
	return p;
}
async function dropPending(tabId: number) {
	pendingFiles.delete(tabId);
	await chrome.storage.session.remove(`tfdl_pf_${tabId}`).catch(() => undefined);
}
if (IS_BACKGROUND)
	chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
		const tabId = sender.tab?.id;
		if (tabId === undefined) return;
		if (message?.type === "tsk_attach_get_bg") {
			takePending(tabId).then(
				(p) => sendResponse(p ? {files: p.files} : null),
				() => sendResponse(null)
			);
			return true;
		}
		if (message?.type === "tsk_attach_done" && message.ok) void dropPending(tabId);
	});

if (IS_BACKGROUND)
	chrome.tabs.onRemoved.addListener(async (tabId) => {
		void dropPending(tabId);
		if ((await getState()).tfdl_shared_tab === tabId) await stopSharing();
	});

if (IS_BACKGROUND)
	chrome.alarms.onAlarm.addListener((alarm) => {
		if (alarm.name === RECONNECT_ALARM) void connect();
	});

// Service worker (re)started while a tab is shared → reconnect.
if (IS_BACKGROUND) void connect();
