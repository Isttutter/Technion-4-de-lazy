// "Summarize this presentation" page: loads a Moodle PDF / PPTX / DOCX with the user's own login,
// extracts its text in the browser and hands it to the chosen AI with a ready prompt.
import {
	type Provider,
	RTL_RULES,
	copyText,
	notebookLmClaudeCodePrompt,
	openAIWithFiles,
	sendToAI,
	toBase64,
} from "./ai_shared";
import {type Extracted, MIME, UNIT_NAME, extractText, fetchFile, isTechnionUrl} from "./office_text";
const EXT: Record<Extracted["kind"], string> = {
	pdf: "pdf",
	pptx: "pptx",
	docx: "docx",
	epub: "epub",
	ipynb: "ipynb",
	text: "txt",
	html: "html",
	image: "png",
};
import {resolveTheme} from "./utils";
import {hideNext, showNext} from "./next_step";

const MAX_CHARS = 60000;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const params = new URLSearchParams(location.search);
const srcUrl = params.get("u") ?? "";
// Multi-file mode ("✨ סכם את כל הקבצים בנושא"): a JSON list of {u: url, t: title} from one Moodle topic.
let multi: {u: string; t: string}[] = [];
try {
	const m = JSON.parse(params.get("m") ?? "[]") as {u?: string; t?: string}[];
	if (Array.isArray(m)) multi = m.map((f) => ({u: String(f.u ?? ""), t: String(f.t ?? "")})).filter((f) => f.u);
} catch {
	multi = [];
}
let title = (params.get("t") ?? "").trim();

const settings = (await chrome.storage.local.get({ai_provider: "claude", ai_hebrew_rtl: true, theme: "auto"})) as {
	ai_provider: Provider;
	ai_hebrew_rtl: boolean;
	theme: "light" | "dark" | "auto";
};
resolveTheme(settings.theme);

type Kind = Extracted["kind"];
type Material = "exercise" | "book" | "code" | "slides";
/** What the file is, in the AI prompt's words: noun, part name, and how to point at a place in it. */
const WHAT: Record<Kind, {what: string; part: string; loc: string}> = {
	pptx: {what: "מצגת PowerPoint", part: "שקף", loc: "מספרי השקפים"},
	pdf: {what: "קובץ PDF", part: "עמוד", loc: "מספרי העמודים"},
	docx: {what: "מסמך Word", part: "סעיף", loc: "הכותרות"},
	epub: {what: "ספר אלקטרוני", part: "פרק", loc: "מספרי הפרקים"},
	ipynb: {what: "מחברת Jupyter", part: "תא", loc: "מספרי התאים"},
	text: {what: "קובץ טקסט או קוד", part: "חלק", loc: "הכותרות או השורות"},
	html: {what: "דף או ספר מהמודל", part: "פרק", loc: "הכותרות"},
	image: {what: "תמונה", part: "חלק", loc: "האזורים בתמונה"},
};
function materialOf(kind: Kind, name: string): Material {
	if (kind === "ipynb" || (kind === "text" && /\.(py|c|h|cc|cpp|hpp|java|js|ts|m|r|sql|s|asm|v|vhd|sh)$/i.test(name)))
		return "code";
	if (
		/תרגול|תרגיל|גיליון|גליון|מטלה|שיעורי בית|פתרון|tirgul|tutorial|exercise|homework|\bhw\s*\d|sheet|assignment|recitation/i.test(
			name
		)
	)
		return "exercise";
	if (kind === "epub" || /ספר|פרק|book|chapter/i.test(name)) return "book";
	return "slides";
}
type Preset = {id: string; label: (w: (typeof WHAT)[Kind]) => string; prompt: (w: (typeof WHAT)[Kind]) => string};
const PRESETS: Preset[] = [
	{
		id: "summary",
		label: () => "📄 סיכום מסודר",
		prompt: (w) =>
			`זה חומר לימוד מקורס בטכניון (${w.what}). כתוב סיכום מסודר בעברית: כותרות לפי נושאים, כל ההגדרות, המשפטים והנוסחאות (ב־LaTeX), דוגמאות פתורות צעד אחר צעד, ובסוף רשימת הנקודות החשובות למבחן. ציין ליד כל נושא את ${w.loc} שלו.`,
	},
	{
		id: "solve",
		label: () => "✍️ פתרון מלא לכל התרגילים",
		prompt: () =>
			"זה תרגול או גיליון תרגילים מקורס בטכניון. עבור על כל שאלה בנפרד ופתור צעד אחר צעד: מה נתון, מה מבקשים, באיזה כלל או נוסחה משתמשים ולמה, החישוב המלא, והתשובה הסופית (עם יחידות). אם בחומר כבר יש פתרון — הסבר כל שלב שלו במקום לפתור מחדש, ותקן אם יש בו טעות. בסוף: אילו טכניקות חוזרות בתרגול הזה ואיך לזהות מתי להשתמש בהן.",
	},
	{
		id: "similar",
		label: () => "🔁 תרגילים דומים לאימון",
		prompt: () =>
			"צור 6 תרגילים חדשים באותו סגנון ורמת קושי כמו בחומר הזה (עם נתונים ומספרים אחרים), מהקל לקשה, כמו שהיו יכולים להופיע במבחן בטכניון. את הפתרונות המלאים צעד אחר צעד שים בסוף, מופרדים, כדי שאפשר יהיה לנסות לבד קודם.",
	},
	{
		id: "code",
		label: () => "💻 הסבר הקוד",
		prompt: () =>
			"הסבר את הקוד הזה ברמה של סטודנט למדעי המחשב בטכניון: מה כל חלק עושה ולמה, זרימת התוכנית, סיבוכיות זמן ומקום, באגים אפשריים ומקרי קצה, ואיך היו שואלים על זה במבחן (עם 3 שאלות ופתרונות).",
	},
	{
		id: "bypart",
		label: (w) => `🗂️ ${w.part} אחר ${w.part}`,
		prompt: (w) =>
			`עבור על החומר ${w.part} אחר ${w.part}. לכל ${w.part}: כותרת קצרה, 1–3 משפטים שמסבירים מה כתוב בו במילים פשוטות, ונוסחאות אם יש. אחד חלקים שממשיכים אותו רעיון.`,
	},
	{
		id: "flash",
		label: () => "🧠 כרטיסיות ובוחן",
		prompt: () =>
			"צור מהחומר 20 כרטיסיות (שאלה / תשובה קצרה) לחזרה מרווחת, ואחריהן בוחן של 10 שאלות אמריקאיות ו־3 שאלות פתוחות בסגנון מבחן, עם פתרונות מלאים בסוף.",
	},
	{
		id: "exam",
		label: () => "❓ שאלות מבחן אפשריות",
		prompt: () =>
			"לפי החומר, מה הכי סביר שיופיע במבחן? תן 8 שאלות בסגנון מבחן בטכניון (חישוב, הוכחה או הסבר), מהקלה לקשה, ואחרי כל אחת רמז ופתרון מלא.",
	},
	{
		id: "site",
		label: () => "🌐 אתר לימוד",
		prompt: () =>
			`בנה אתר לימוד אינטראקטיבי בקובץ HTML אחד מהחומר: ניווט לפי נושאים, נוסחאות עם KaTeX, דוגמאות פתורות, תרשים או סימולציה אחת שמסבירה את הרעיון המרכזי, ובוחן קצר בסוף עם בדיקת תשובות.\n\n${__MATH_RULES__}`,
	},
	{
		id: "video",
		label: () => "🎬 תסריט לסרטון",
		prompt: () =>
			"כתוב תסריט לסרטון הסבר של 2–3 דקות על הרעיון המרכזי בחומר: חלוקה לסצנות, מה רואים על המסך בכל סצנה, וטקסט קריינות בעברית פשוטה.",
	},
];
/** Which presets to show, most useful first, for each kind of material. */
const ORDER: Record<Material, string[]> = {
	exercise: ["solve", "similar", "summary", "exam", "flash", "bypart", "site"],
	book: ["summary", "bypart", "flash", "exam", "similar", "site", "video"],
	code: ["code", "summary", "exam", "similar", "flash"],
	slides: ["summary", "bypart", "flash", "exam", "similar", "site", "video"],
};
let firstPrompt = "";

const status = (html: string, err = false) => {
	const s = $("status");
	s.innerHTML = html;
	s.classList.toggle("err", err);
};
const msg = (text: string, err = false) => {
	const m = $("msg");
	m.textContent = text;
	m.classList.toggle("err", err);
};

/* Inline AI picker — saved to the same setting the whole extension uses. */
const PROVIDER_NAME: Record<Provider, string> = {
	claude: "Claude",
	chatgpt: "ChatGPT",
	gemini: "Gemini",
	perplexity: "Perplexity",
	copy: "העתקה",
};
{
	const box = $("prov");
	const keys = Object.keys(PROVIDER_NAME) as Provider[];
	if (!keys.includes(settings.ai_provider)) settings.ai_provider = "claude";
	const paint = () =>
		box.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
			b.classList.toggle("sel", b.dataset.k === settings.ai_provider);
			b.setAttribute("aria-pressed", String(b.dataset.k === settings.ai_provider));
		});
	for (const k of keys) {
		const b = document.createElement("button");
		b.type = "button";
		b.dataset.k = k;
		b.textContent = PROVIDER_NAME[k];
		b.addEventListener("click", () => {
			settings.ai_provider = k;
			void chrome.storage.local.set({ai_provider: k});
			paint();
		});
		box.appendChild(b);
	}
	paint();
}

let extracted: Extracted | null = null;
// The original file, so image-only slides can be sent to the AI as the file itself (Claude/ChatGPT read the pictures).
let fileBuf: ArrayBuffer | null = null;
let fileName = "";
let fileMode = false; // true when the file is (almost) only images, so there's no useful text to send
let isMulti = false; // several files of one Moodle topic, merged into one text

function showWork(ex: Extracted, name: string) {
	extracted = ex;
	if (!title) title = name.replace(/\.\w{2,5}$/i, "");
	document.title = `${title} | סיכום עם AI`;
	$("title").textContent = title;
	const unit = UNIT_NAME[ex.kind];
	const single = ex.units <= 1 || ["docx", "text", "html", "image"].includes(ex.kind);
	$("sub").textContent =
		`${ex.kind.toUpperCase()}${single ? "" : ` · ${ex.units} ${unit}`}${name ? ` · ${name}` : ""}`;
	const textChars = ex.text.replace(/--- (שקף|עמוד|פרק) \S+ ---/g, "").replace(/\s/g, "").length;
	const mostlyImages = !single && ex.units > 0 && ex.emptyUnits / ex.units >= 0.5;
	fileMode = !isMulti && (ex.kind === "image" || textChars < 15 || mostlyImages);
	if (fileMode) {
		status(
			`🖼️ ${
				ex.kind === "image"
					? "זו תמונה"
					: textChars < 15
						? "אין בקובץ טקסט — הוא שמור כתמונות"
						: `ב־${ex.emptyUnits} מתוך ${ex.units} ${unit} אין טקסט (תמונות)`
			}. לכן נשלח ל־AI את <b>הקובץ עצמו</b>: Claude ו־ChatGPT קוראים גם תמונות, כתב יד, נוסחאות ותרשימים. בחר מה לעשות — הצ'אט ייפתח עם ההוראה והקובץ מצורף.`
		);
	} else {
		status(
			`✓ חולץ טקסט ${single ? "מהקובץ" : `מ־${ex.units - ex.emptyUnits} מתוך ${ex.units} ${unit}`}.${
				ex.emptyUnits && !single
					? ` ${ex.emptyUnits} ${unit} בלי טקסט (תמונות) לא ייכללו — אם הם חשובים, השתמש ב"📎 שלח את הקובץ עצמו".`
					: ""
			}`
		);
	}
	// Presets that fit this material (a tutorial gets "solve everything" first, code gets "explain the code").
	const w = WHAT[ex.kind];
	const order = ORDER[materialOf(ex.kind, `${title} ${name}`)];
	const box = $("presets");
	box.textContent = "";
	firstPrompt = "";
	hideNext();
	const buttons = new Map<string, HTMLButtonElement>();
	for (const id of order) {
		const p = PRESETS.find((x) => x.id === id)!;
		const prompt = p.prompt(w);
		if (!firstPrompt) firstPrompt = prompt;
		const b = document.createElement("button");
		b.textContent = p.label(w);
		b.addEventListener("click", async () => {
			hideNext();
			const ok = fileMode ? await sendFile(prompt) : await sendText(prompt);
			// Next: the following preset in this material's "most useful first" order. Only focused, never sent.
			const next = order[order.indexOf(id) + 1];
			const nb = next && buttons.get(next);
			if (ok && nb)
				showNext(`אחרי שתעבור על התשובה ב־AI: ${nb.textContent}.`, [
					{label: `מעבר ל״${nb.textContent}״`, run: () => nb.focus()},
				]);
		});
		buttons.set(id, b);
		box.appendChild(b);
	}
	$("work-title").textContent = fileMode ? "מה לעשות עם החומר? (הקובץ יישלח כמו שהוא)" : "מה לעשות עם החומר?";
	$("copy").hidden = fileMode;
	$("save").hidden = fileMode;
	$("textbox").hidden = fileMode;
	$("text").textContent = ex.text;
	$("count").textContent = `הטקסט שחולץ (${ex.text.length.toLocaleString("he-IL")} תווים)`;
	$("work").hidden = false;
}

function buildPrompt(instruction: string): string {
	if (!extracted) return "";
	let body = extracted.text;
	let cut = "";
	if (body.length > MAX_CHARS) {
		body = body.slice(0, MAX_CHARS);
		cut = "\n\n[…הטקסט קוצר…]";
	}
	const {what, part} = WHAT[extracted.kind];
	return (
		`${instruction}${settings.ai_hebrew_rtl ? `\n\n${RTL_RULES}` : ""}\n\n` +
		`זה הטקסט שחולץ מ${what} בשם "${title}". כל ${part} שהוא תמונה בלבד לא נכלל, אז אם משהו חסר — אמור זאת.\n\n---\n${body}${cut}`
	);
}

function saveTxt() {
	if (!extracted) return;
	const url = URL.createObjectURL(
		new Blob([String.fromCharCode(0xfeff) + extracted.text], {type: "text/plain;charset=utf-8"})
	);
	const a = document.createElement("a");
	a.href = url;
	a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 100) || "חומר"} - טקסט.txt`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function downloadOriginal(): string {
	if (!fileBuf || !extracted) return "";
	const base = (fileName || title).replace(/[\\/:*?"<>|]+/g, " ").trim() || "חומר";
	const name = /\.\w{2,5}$/.test(base) ? base : `${base}.${EXT[extracted.kind]}`;
	const ext = extracted.kind;
	const url = URL.createObjectURL(new Blob([fileBuf], {type: MIME[ext]}));
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 30000);
	return name;
}

/** Sends the file itself: opens Claude/ChatGPT with the instruction and attaches the file there automatically.
 * Other AIs (or if attaching fails) get a download + "drag it in". */
async function sendFile(instruction: string): Promise<boolean> {
	if (!fileBuf || !extracted) return false;
	const prompt =
		`${instruction}${settings.ai_hebrew_rtl ? `\n\n${RTL_RULES}` : ""}\n\n` +
		`הקובץ "${title}" (${WHAT[extracted.kind].what}) מצורף. חלק גדול ממנו שמור כתמונות, אז קרא אותו ישירות — כולל הטקסט שבתוך התמונות, כתב יד, הנוסחאות והתרשימים. אם חלק לא קריא, אמור זאת.`;
	const provider = settings.ai_provider;
	const ext = extracted.kind;
	const base = (fileName || title).replace(/[\\/:*?"<>|]+/g, " ").trim() || "חומר";
	const fname = /\.\w{2,5}$/.test(base) ? base : `${base}.${EXT[ext]}`;
	const opened = await openAIWithFiles(
		prompt,
		provider,
		[
			{
				name: fname,
				mime:
					ext === "image"
						? /\.jpe?g$/i.test(fname)
							? "image/jpeg"
							: /\.gif$/i.test(fname)
								? "image/gif"
								: /\.webp$/i.test(fname)
									? "image/webp"
									: "image/png"
						: MIME[ext],
				b64: toBase64(fileBuf),
			},
		],
		(ok) =>
			ok
				? msg("✓ הקובץ צורף בצ'אט. עבור ללשונית של ה־AI ולחץ שלח.")
				: msg("לא הצלחתי לצרף אוטומטית — הקובץ ירד לתיקיית ההורדות. גרור אותו לחלון הצ'אט ושלח.", true),
		{learning: true}
	);
	if (opened) {
		msg(`✓ פתחתי את ${provider === "claude" ? "Claude" : "ChatGPT"} עם ההוראה ומצרף לשם את "${fname}"…`);
		return true;
	}
	const name = downloadOriginal();
	const r = await sendToAI(prompt, provider, {learning: true});
	msg(r.ok ? `✓ הקובץ "${name}" ירד לתיקיית ההורדות וההוראה הועתקה. גרור את הקובץ לחלון הצ'אט ושלח.` : r.msg, !r.ok);
	return r.ok;
}

/** Sends the extracted TEXT to the AI. For Claude/ChatGPT the whole text rides along as an attached .txt file, so
 * it reaches the chat on one click however long it is (a long lecture overflows the URL and would otherwise only
 * land on the clipboard). Other AIs, which we can't auto-attach to, get the full prompt copied + the .txt
 * downloaded to drag in. */
async function sendText(instruction: string): Promise<boolean> {
	if (!extracted) return false;
	const {what, part} = WHAT[extracted.kind];
	const rtl = settings.ai_hebrew_rtl ? `\n\n${RTL_RULES}` : "";
	const shortInstruction =
		`${instruction}${rtl}\n\n` +
		`הטקסט המלא שחולץ מ${what} בשם "${title}" מצורף כקובץ טקסט — בססו את התשובה עליו ולא על ידע כללי. (כל ${part} שהוא תמונה בלבד לא נכלל, אז אם משהו חסר אמרו זאת.)`;
	const provider = settings.ai_provider;
	const txtName = `${(title || "חומר").replace(/[\\/:*?"<>|]+/g, " ").slice(0, 100)} - טקסט.txt`;
	const bytes = new TextEncoder().encode(`\uFEFF${extracted.text}`);
	const file = {name: txtName, mime: "text/plain;charset=utf-8", b64: toBase64(bytes.buffer)};
	const opened = await openAIWithFiles(
		shortInstruction,
		provider,
		[file],
		(ok) =>
			ok
				? msg("✓ קובץ הטקסט צורף בצ'אט. עבור ללשונית של ה־AI ולחץ שלח.")
				: msg("לא הצלחתי לצרף אוטומטית — קובץ הטקסט ירד להורדות. גרור אותו לחלון הצ'אט ושלח.", true),
		{learning: true}
	);
	if (opened) {
		msg(`✓ פתחתי את ${provider === "claude" ? "Claude" : "ChatGPT"} עם ההוראה ומצרף את קובץ הטקסט…`);
		return true;
	}
	// Gemini / Perplexity / copy: no auto-attach — download the .txt and send the full prompt (prefilled or copied).
	saveTxt();
	const r = await sendToAI(buildPrompt(instruction), provider, {learning: true});
	msg(r.ok ? `${r.msg}. בנוסף קובץ הטקסט ירד להורדות — אפשר לגרור אותו לצ'אט במקום להדביק.` : r.msg, !r.ok);
	return r.ok;
}

$("copy").addEventListener("click", async () => {
	if (!extracted) return;
	msg((await copyText(extracted.text)) ? "✓ הטקסט הועתק" : "ההעתקה נכשלה", false);
});
$("save").addEventListener("click", saveTxt);
$("attach").addEventListener("click", () => sendFile(firstPrompt));
$("nlm").addEventListener("click", async () => {
	if (!extracted) return;
	if (fileMode) {
		const name = downloadOriginal();
		window.open("https://notebooklm.google.com/", "_blank", "noopener");
		msg(`✓ הקובץ "${name}" ירד. ב־NotebookLM: מחברת חדשה ← הוסף מקור ← העלה את הקובץ ← Studio.`);
		return;
	}
	saveTxt();
	await copyText(extracted.text);
	window.open("https://notebooklm.google.com/", "_blank", "noopener");
	msg("✓ הטקסט הורד והועתק. ב־NotebookLM: מחברת חדשה ← הוסף מקור (העלאה או Copied text) ← Studio.");
});

$("nlmcc").addEventListener("click", async () => {
	if (!extracted) return;
	let file: string;
	if (fileMode) file = downloadOriginal();
	else {
		saveTxt();
		file = `${title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 100) || "חומר"} - טקסט.txt`;
	}
	const kindEn: Record<Kind, string> = {
		pptx: "slide deck",
		pdf: "PDF",
		docx: "Word document",
		epub: "e-book",
		ipynb: "Jupyter notebook",
		text: "text/code file",
		html: "Moodle page",
		image: "image",
	};
	const what = isMulti ? "course topic (several files merged into one text file)" : kindEn[extracted.kind];
	const ok = await copyText(notebookLmClaudeCodePrompt(title || "Study material", file, what));
	msg(
		ok
			? `✓ "${file}" ירד והבקשה ל־Claude Code הועתקה. בטרמינל: cd ~/Downloads && claude ← הדביקו ← Enter.`
			: "ההעתקה נכשלה — נסו שוב.",
		!ok
	);
});

async function handleBuffer(buf: ArrayBuffer, name: string) {
	status("מחלץ טקסט…");
	try {
		fileBuf = buf.slice(0); // pdf.js transfers (detaches) the buffer it reads, so keep our own copy
		fileName = name;
		showWork(await extractText(buf, name), name);
	} catch (e) {
		const unsupported = String(e).includes("unsupported");
		status(
			unsupported
				? "הפורמט הזה לא נתמך. אפשר PDF, PPTX, DOCX, EPUB, מחברת Jupyter, קבצי טקסט וקוד, דפי HTML ותמונות. קובץ PPT או DOC ישן? פתח ושמור בשם כ־PPTX/DOCX או PDF."
				: `לא הצלחתי לקרוא את הקובץ (${String(e)}).`,
			true
		);
		$("drop").hidden = false;
	}
}

// Manual fallback: pick or drop a file.
const drop = $("drop");
const input = $<HTMLInputElement>("file");
input.addEventListener("change", async () => {
	const f = input.files?.[0];
	if (f) await handleBuffer(await f.arrayBuffer(), f.name);
});
drop.addEventListener("dragover", (e) => {
	e.preventDefault();
	drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", async (e) => {
	e.preventDefault();
	drop.classList.remove("over");
	const f = e.dataTransfer?.files?.[0];
	if (f) await handleBuffer(await f.arrayBuffer(), f.name);
});

/** Fetches every file of a Moodle topic, extracts the text, and shows them as ONE material (one .txt for the AI). */
async function loadMulti(list: {u: string; t: string}[]) {
	drop.hidden = true;
	const parts: string[] = [];
	const failed: string[] = [];
	const kinds = new Map<Kind, number>();
	let units = 0;
	let empty = 0;
	for (let i = 0; i < list.length; i++) {
		const f = list[i];
		status(`מחלץ טקסט מקובץ ${i + 1} מתוך ${list.length}: ${f.t || "קובץ"}…`);
		if (!isTechnionUrl(f.u)) {
			failed.push(f.t || f.u);
			continue;
		}
		try {
			const {buf, name} = await fetchFile(f.u);
			const ex = await extractText(buf, name);
			const text = ex.text.trim();
			if (!text || ex.kind === "image") {
				failed.push(`${f.t || name} (תמונות בלבד)`);
				continue;
			}
			kinds.set(ex.kind, (kinds.get(ex.kind) ?? 0) + 1);
			units += ex.units;
			empty += ex.emptyUnits;
			parts.push(`=== קובץ ${parts.length + 1}: ${f.t || name} ===\n${text}`);
		} catch (e) {
			failed.push(`${f.t || "קובץ"}${String(e).includes("login") ? " (צריך להתחבר למודל)" : ""}`);
		}
	}
	if (!parts.length) {
		status(
			`לא הצלחתי לחלץ טקסט מאף קובץ בנושא${failed.length ? `: ${failed.join(", ")}` : ""}. ודא שאתה מחובר למודל ונסה שוב.`,
			true
		);
		drop.hidden = false;
		return;
	}
	const kind = [...kinds.entries()].sort((a, b) => b[1] - a[1])[0][0];
	const header = `${parts.length} קבצים מהנושא "${title || "נושא במודל"}" — כל קובץ מתחיל בשורת === קובץ N ===.\n\n`;
	isMulti = true;
	showWork({text: header + parts.join("\n\n"), units, kind, emptyUnits: empty}, `${parts.length} קבצים`);
	$("attach").hidden = true; // there's no single original file to send
	if (failed.length)
		status(
			`✓ חולץ טקסט מ־${parts.length} מתוך ${list.length} קבצים. דילגתי על: ${failed.join(", ")}. בחר מה לעשות — כל הקבצים יישלחו יחד כקובץ טקסט אחד.`
		);
	else status(`✓ חולץ טקסט מכל ${parts.length} הקבצים בנושא. בחר מה לעשות — הם יישלחו יחד כקובץ טקסט אחד.`);
}

if (multi.length) {
	await loadMulti(multi.slice(0, 40));
} else if (!srcUrl) {
	status("בחר קובץ מהמחשב (מצגת, PDF, תרגול, ספר, מחברת או קוד), או לחץ על ✨ סכם ליד חומר במודל.");
	drop.hidden = false;
} else if (!isTechnionUrl(srcUrl)) {
	status("הכתובת הזו לא מאתר של הטכניון, אז לא טענתי אותה. אפשר לבחור את הקובץ מהמחשב.", true);
	drop.hidden = false;
} else {
	try {
		const {buf, name} = await fetchFile(srcUrl);
		await handleBuffer(buf, name);
	} catch (e) {
		const why = String(e);
		status(
			why.includes("login")
				? "נראה שאתה לא מחובר למודל. התחבר במודל ולחץ שוב על ✨ סכם — או הורד את הקובץ וגרור אותו לכאן."
				: why.includes("nofile")
					? "לא מצאתי קובץ בפריט הזה במודל. אם זה קישור לאתר אחר, פתח אותו ישירות. אפשר גם להוריד את הקובץ ולגרור לכאן."
					: `לא הצלחתי לטעון את הקובץ (${why}). הורד אותו וגרור לכאן.`,
			true
		);
		drop.hidden = false;
	}
}
