// Shared AI bits for extension pages (content scripts can't import, so ai_helper / panopto_study keep their own copies).

export type Provider = "claude" | "chatgpt" | "gemini" | "perplexity" | "copy";

/** The opt-in "about me" learning preamble, or "" when it's off/empty. Prepended only to study/summary prompts.
 * learn_core is imported dynamically so this module stays a dependency-free leaf for the unit tests. */
export async function loadLearnPreamble(): Promise<string> {
	try {
		const {learn_profile} = await chrome.storage.local.get({learn_profile: null});
		const {buildPreamble} = await import("./learn_core.js");
		return buildPreamble(learn_profile);
	} catch {
		return "";
	}
}

/** Display names and order for the AI provider picker, shared by the popup bar and any page that wants them. */
export const PROVIDER_NAME: Record<Provider, string> = {
	claude: "Claude",
	chatgpt: "ChatGPT",
	gemini: "Gemini",
	perplexity: "Perplexity",
	copy: "העתקה",
};
export const PROVIDER_KEYS = Object.keys(PROVIDER_NAME) as Provider[];

/**
 * A light "which AI fits this task" guide for the popup. These are rules of thumb, not hard truths — tapping one just
 * switches the shared provider. Every `to` must be a real provider (except "copy"), which a unit test checks.
 */
export const AI_ADVICE: {task: string; to: Provider; why: string}[] = [
	{task: "כתיבת קוד ותיקון באגים", to: "claude", why: "חזק בקוד ובהסברים צעד־אחר־צעד"},
	{task: "מתמטיקה והוכחות", to: "claude", why: "טוב בהסקה מסודרת שלב אחרי שלב"},
	{task: "סיכום מסמך או הרצאה ארוכים", to: "gemini", why: "חלון הקשר גדול לטקסט ארוך"},
	{task: "עובדות עדכניות עם מקורות", to: "perplexity", why: "מחזיר תשובות עם קישורי מקור"},
	{task: "ניתוח תמונה או דיאגרמה", to: "gemini", why: "מנתח תמונות היטב"},
	{task: "ניסוח מייל או הודעה", to: "chatgpt", why: "ניסוח טבעי וזורם"},
	{task: "רעיונות וסיעור מוחות", to: "chatgpt", why: "מגוון רעיונות מהר"},
];
export const asProvider = (v: unknown): Provider =>
	typeof v === "string" && (PROVIDER_KEYS as string[]).includes(v) ? (v as Provider) : "claude";

export const AI_URL: Record<Provider, ((q: string) => string) | null> = {
	claude: (q) => (q ? `https://claude.ai/new?q=${encodeURIComponent(q)}` : "https://claude.ai/new"),
	chatgpt: (q) => (q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : "https://chatgpt.com/"),
	gemini: () => "https://gemini.google.com/app",
	perplexity: (q) =>
		q ? `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` : "https://www.perplexity.ai/",
	copy: null,
};

/** Rules from the hebrew-rtl skill, so Hebrew documents the AI writes stay right-to-left. */
export const RTL_RULES = `כללי עברית מימין לשמאל (חובה בכל מסמך, אתר או קובץ שתיצור):
- HTML: <html dir="rtl" lang="he"> ו־text-align:right. עטוף כל מונח באנגלית, קוד, מספר או נוסחה בתוך טקסט עברי ב־<bdi> (או unicode-bidi:isolate). בלוקי קוד ונוסחאות מוצגות: direction:ltr.
- Markdown: בראש הקובץ frontmatter עם cssclasses: [hebrew-rtl]. כל שורת טקסט, כותרת או רשימה שמתחילה באנגלית, במספר, ב־\`קוד\` או ב־**מודגש** — פתח בתו RLM (U+200F). בלי RLM בתוך בלוקי קוד וב־frontmatter.
- טבלאות: העמודה הראשונה בצד ימין.
- Word / Google Docs: כיוון פסקה מימין לשמאל.`;

export const URL_PREFILL_MAX = 6000;
/** Gemini's chat link can't be prefilled, so the prompt only reaches it through the clipboard. */
export const canPrefill = (p: Provider) => p === "claude" || p === "chatgpt" || p === "perplexity";

export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const ta = document.createElement("textarea");
		ta.value = text;
		ta.style.cssText = "position:fixed;top:-9999px;opacity:0";
		document.body.appendChild(ta);
		ta.select();
		let ok = false;
		try {
			ok = document.execCommand("copy");
		} catch {
			/* ignore */
		}
		ta.remove();
		return ok;
	}
}

/** Copies the prompt and opens the chosen AI (prefilled when short enough). Returns a Hebrew status line.
 * Pass learning:true for study/summary handoffs to prepend the student's opt-in learning preamble (never for email). */
export async function sendToAI(
	prompt: string,
	provider: Provider,
	opts?: {learning?: boolean}
): Promise<{ok: boolean; msg: string}> {
	if (opts?.learning) prompt = (await loadLearnPreamble()) + prompt;
	const copied = await copyText(prompt);
	const make = AI_URL[provider] ?? null;
	if (!make) return {ok: copied, msg: copied ? "✓ הועתק — הדבק בכל צ'אט AI" : "ההעתקה נכשלה"};
	const prefill = canPrefill(provider) && prompt.length <= URL_PREFILL_MAX;
	// Open with chrome.tabs.create, not window.open: by this point we've awaited the clipboard write, so the user
	// gesture is spent and window.open would be swallowed by the popup blocker — which is exactly why Gemini and
	// Perplexity (the providers that reach here instead of openAIWithFiles) silently did nothing on click.
	await chrome.tabs.create({url: make(prefill ? prompt : "")});
	if (prefill) return {ok: true, msg: "✓ נפתח בצ'אט"};
	return copied
		? {
				ok: true,
				msg: canPrefill(provider)
					? "✓ הטקסט ארוך, אז העתקתי אותו — הדבק (Ctrl/⌘+V) בצ'אט שנפתח ושלח"
					: "✓ העתקתי את הטקסט — הדבק (Ctrl/⌘+V) בצ'אט שנפתח ושלח",
			}
		: {ok: false, msg: "ההעתקה נכשלה — העתק את הטקסט ידנית מלמטה"};
}

/* ---------- Sending files to Claude / ChatGPT ----------
 * claude.ai and chatgpt.com can't receive a file through a link, so we open the chat tab with the prompt and the
 * ai_attach.ts content script there asks this page for the files and attaches them to the chat box. */
export type AttachFile = {name: string; mime: string; b64: string};
// One entry per chat tab, so opening a second chat before the first has attached doesn't take its files away.
const pendingAttach = new Map<number, {files: AttachFile[]; until: number; onDone: (ok: boolean) => void}>();
let listening = false;

export function toBase64(buf: ArrayBuffer): string {
	const bytes = new Uint8Array(buf);
	let s = "";
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

function listen() {
	if (listening) return;
	listening = true;
	chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
		const tabId = sender.tab?.id;
		const p = tabId === undefined ? undefined : pendingAttach.get(tabId);
		if (tabId === undefined || !p) return;
		if (Date.now() > p.until) {
			pendingAttach.delete(tabId);
			return;
		}
		if (message?.type === "tsk_attach_get") {
			// Kept until the tab reports success, so a reload or a login redirect can still pick it up.
			sendResponse({files: p.files});
		} else if (message?.type === "tsk_attach_done") {
			if (message.ok) pendingAttach.delete(tabId);
			p.onDone(!!message.ok);
		}
	});
}

/** Opens Claude/ChatGPT with the prompt and attaches the files there. Returns false for AIs we can't attach to. */
export async function openAIWithFiles(
	prompt: string,
	provider: Provider,
	files: AttachFile[],
	onDone: (ok: boolean) => void,
	opts?: {learning?: boolean}
): Promise<boolean> {
	if (provider !== "claude" && provider !== "chatgpt") return false;
	if (opts?.learning) prompt = (await loadLearnPreamble()) + prompt;
	listen();
	await copyText(prompt);
	const make = AI_URL[provider] as (q: string) => string;
	const tab = await chrome.tabs.create({url: make(prompt.length <= URL_PREFILL_MAX ? prompt : "")});
	if (tab.id !== undefined) pendingAttach.set(tab.id, {files, until: Date.now() + 180000, onDone});
	return true;
}

export function downloadBlob(data: BlobPart, name: string, mime: string) {
	const url = URL.createObjectURL(new Blob([data], {type: mime}));
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Prompt for Claude Code (in the user's terminal) to build a NotebookLM notebook + Video Overview through its
 * NotebookLM MCP connector. The extension only prepares this text and downloads the source file — it can't open a
 * terminal or talk to MCP itself. Kept in sync with the copy inside panopto_study.ts (content scripts can't import). */
export function notebookLmClaudeCodePrompt(notebook: string, file: string, kind: string): string {
	return `Use my NotebookLM MCP connector to build study material from a Technion ${kind}.
1. Create a new NotebookLM notebook named "${notebook}".
2. Add the file "${file}" from my Downloads folder (~/Downloads) as a source. If Chrome renamed it (e.g. "… (1).txt"), use the newest matching file.
3. Wait until the source has finished processing.
4. In Studio, generate a Video Overview in Hebrew for a university student: the main ideas, then the worked examples, step by step.
5. When it is ready, give me the notebook link. Also offer an Audio Overview and flashcards.
If the NotebookLM connector is not set up in Claude Code yet, stop and tell me exactly how to add it — do not upload the file anywhere else.`;
}
