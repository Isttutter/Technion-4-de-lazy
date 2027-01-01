// "🎓 אתר לימוד לכל הקורס": collects every file and recording of a Moodle course, then either downloads them all,
// or builds a course pack (all text + transcripts + video links) and sends it to Claude/ChatGPT to build an e-learning site.
import {
	type AttachFile,
	type Provider,
	RTL_RULES,
	downloadBlob,
	openAIWithFiles,
	sendToAI,
	toBase64,
} from "./ai_shared";
import {extractText, fetchFile, isTechnionUrl, sniffKind} from "./office_text";
import {type Session, embedUrl, folderSessions, sessionTranscript, viewerUrl} from "./panopto_api";
import {resolveTheme, safePathPart} from "./utils";
import {hideNext, showNext} from "./next_step";

type Item = {kind: "file" | "folder" | "panopto"; url: string; name: string; section: string};
type Course = {title: string; url: string; items: Item[]; folders: {id: string; label: string}[]};
type Entry =
	| {type: "file"; url: string; name: string; section: string; el?: HTMLLabelElement; box?: HTMLInputElement}
	| {type: "video"; s: Session; section: string; el?: HTMLLabelElement; box?: HTMLInputElement};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const settings = (await chrome.storage.local.get({ai_provider: "claude", ai_hebrew_rtl: true, theme: "auto"})) as {
	ai_provider: Provider;
	ai_hebrew_rtl: boolean;
	theme: "light" | "dark" | "auto";
};
resolveTheme(settings.theme);

const status = (html: string, err = false) => {
	$("status").innerHTML = html;
	$("status").classList.toggle("err", err);
};
const msg = (text: string, err = false) => {
	$("msg").textContent = text;
	$("msg").classList.toggle("err", err);
};
const safe = (s: string) => safePathPart(s, "ללא שם", 90);

const key = new URLSearchParams(location.search).get("k") ?? "";
const course = ((await chrome.storage.session.get(key))[key] ?? null) as Course | null;
const entries: Entry[] = [];

/* ---------- collecting ---------- */
// A literal "%" in a file name ("50% off.pdf") makes decodeURIComponent throw, which used to empty the whole folder.
const decodeName = (x: string) => {
	try {
		return decodeURIComponent(x);
	} catch {
		return x;
	}
};
async function folderFiles(it: Item): Promise<Item[]> {
	try {
		const r = await fetch(it.url, {credentials: "include"});
		const doc = new DOMParser().parseFromString(await r.text(), "text/html");
		return Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href*='pluginfile.php']"))
			.map((a) => new URL(a.getAttribute("href")!, r.url).href)
			.filter(
				(u, i, all) =>
					all.indexOf(u) === i &&
					/\.(pdf|pptx|docx|epub|ipynb|txt|md|csv|tex|py|c|h|cc|cpp|hpp|java|js|ts|m|r|sql|html?|png|jpe?g|gif|webp)$/i.test(
						new URL(u).pathname
					)
			)
			.map((u) => ({
				kind: "file" as const,
				url: u,
				name: decodeName(new URL(u).pathname.split("/").pop() ?? ""),
				section: `${it.section} / ${it.name}`,
			}));
	} catch {
		return [];
	}
}

async function collect(c: Course) {
	$("title").textContent = c.title;
	document.title = `${c.title} | אתר לימוד`;
	const files: Item[] = [];
	for (const it of c.items) {
		if (it.kind === "file") files.push(it);
		else if (it.kind === "folder") files.push(...(await folderFiles(it)));
	}
	for (const f of files) entries.push({type: "file", url: f.url, name: f.name, section: f.section});

	const seen = new Set<string>();
	for (const folder of c.folders) {
		try {
			for (const s of await folderSessions(folder.id)) {
				if (seen.has(s.id)) continue;
				seen.add(s.id);
				entries.push({type: "video", s, section: `🎬 ${folder.label}`});
			}
		} catch {
			/* folder not reachable (not logged in to Panopto?) */
		}
	}
	for (const it of c.items.filter((i) => i.kind === "panopto")) {
		const id = /[?&]id=([0-9a-f-]{36})/i.exec(it.url)?.[1];
		if (!id || seen.has(id)) continue;
		seen.add(id);
		entries.push({type: "video", s: {id, title: it.name, date: "", mp4: ""}, section: it.section});
	}
}

function render() {
	const list = $("list");
	list.textContent = "";
	const bySection = new Map<string, Entry[]>();
	for (const e of entries) bySection.set(e.section, [...(bySection.get(e.section) ?? []), e]);
	for (const [section, group] of bySection) {
		const sec = document.createElement("div");
		sec.className = "cr-sec";
		const h = document.createElement("h3");
		h.textContent = section;
		sec.appendChild(h);
		for (const e of group) {
			const label = document.createElement("label");
			label.className = "cr-item";
			const box = document.createElement("input");
			box.type = "checkbox";
			box.checked = true;
			const name = document.createElement("span");
			name.textContent = e.type === "file" ? `📄 ${e.name}` : `🎬 ${e.s.title}`;
			const note = document.createElement("small");
			note.textContent = e.type === "video" && e.s.date ? new Date(e.s.date).toLocaleDateString("he-IL") : "";
			label.append(box, name, note);
			e.el = label;
			e.box = box;
			sec.appendChild(label);
		}
		list.appendChild(sec);
	}
	const nf = entries.filter((e) => e.type === "file").length;
	const nv = entries.length - nf;
	$("sub").textContent = `${nf} קבצים · ${nv} הקלטות`;
	$("list_card").hidden = false;
	$("actions").hidden = false;
	status(
		entries.length
			? `נמצאו ${nf} קבצים ו־${nv} הקלטות. סמן מה לכלול ובחר מה לעשות.${
					nv ? "" : " לא נמצאו הקלטות — ודא שאתה מחובר לפנופטו, או שלקורס אין הקלטות."
				}`
			: "לא מצאתי קבצים או הקלטות בדף הקורס. גלול בדף הקורס כדי שכל הנושאים ייטענו ונסה שוב.",
		!entries.length
	);
}

const selected = () => entries.filter((e) => e.box?.checked);
const mark = (e: Entry, text: string, kind: "" | "done" | "fail" = "") => {
	if (!e.el) return;
	e.el.classList.remove("done", "fail");
	if (kind) e.el.classList.add(kind);
	(e.el.querySelector("small") as HTMLElement).textContent = text;
};
const bar = (v: number, max: number) => {
	const b = $<HTMLProgressElement>("bar");
	b.hidden = false;
	b.max = Math.max(1, max);
	b.value = v;
};
let busy = false;
function lock(on: boolean) {
	busy = on;
	for (const id of ["build", "summarize", "plan", "dl", "pack"]) $<HTMLButtonElement>(id).disabled = on;
}

/* ---------- download everything ---------- */
async function downloadAll() {
	const items = selected();
	const withVideos = $<HTMLInputElement>("with_videos").checked;
	const root = `Technion 4 de lazy/${safe(course!.title)}`;
	let ok = 0;
	let i = 0;
	for (const e of items) {
		bar(++i, items.length);
		try {
			if (e.type === "file" && !chrome.downloads) {
				// Safari (iPhone/iPad) has no downloads API: save each file the plain way, without folders.
				const {buf, name} = await fetchFile(e.url);
				downloadBlob(buf, safe(name || e.name), "application/octet-stream");
				mark(e, "✓ ירד", "done");
				ok++;
			} else if (e.type === "file") {
				const {buf, name} = await fetchFile(e.url);
				const url = URL.createObjectURL(new Blob([buf]));
				await chrome.downloads.download({
					url,
					filename: `${root}/${safe(e.section)}/${safe(name || e.name)}`,
					conflictAction: "uniquify",
				});
				setTimeout(() => URL.revokeObjectURL(url), 120000);
				mark(e, "✓ ירד", "done");
				ok++;
			} else if (withVideos && !chrome.downloads) {
				window.open(
					e.s.mp4 || `https://panoptotech.cloud.panopto.eu/Panopto/Podcast/Syndication/${e.s.id}.mp4`,
					"_blank"
				);
				mark(e, "⬇ נפתח", "done");
				ok++;
			} else if (withVideos) {
				const src = e.s.mp4 || `https://panoptotech.cloud.panopto.eu/Panopto/Podcast/Syndication/${e.s.id}.mp4`;
				await chrome.downloads.download({
					url: src,
					filename: `${root}/הקלטות/${safe(e.s.title)}.mp4`,
					conflictAction: "uniquify",
				});
				mark(e, "⬇ בהורדה", "done");
				ok++;
			}
		} catch (err) {
			mark(e, "✗ נכשל", "fail");
			console.warn(err);
		}
	}
	msg(
		`✓ ${ok} פריטים ירדו לתיקייה "${root}" בתיקיית ההורדות.${withVideos ? " סרטונים גדולים ממשיכים לרדת ברקע." : ""}`
	);
	if (ok) suggestAfter("files");
}

/** One study step after each finished action. AI actions are only focused here: the student presses them. */
const goTo = (id: string, label: string) => ({
	label,
	run: () => {
		$(id).scrollIntoView({block: "center"});
		$(id).focus();
	},
});
function suggestAfter(done: "files" | "pack" | "summary" | "plan" | "site") {
	const examDate = ($("exam_date") as HTMLInputElement).value;
	switch (done) {
		case "files":
			return showNext("הקבצים אצלך. כדי ללמוד מהם מהר, אפשר לבקש סיכום של כל החומר מה־AI שבחרת.", [
				goTo("summarize", "מעבר ל״סיכום של כל החומר״"),
			]);
		case "pack":
			return showNext("ב־NotebookLM: מחברת חדשה ← העלאת החבילה ← Studio, ושם סקירה קולית, סרטון או כרטיסיות.", [
				{label: "פתיחת NotebookLM", href: "https://notebooklm.google.com/"},
			]);
		case "summary":
			return showNext(
				examDate
					? "אחרי שתקרא את הסיכום: תוכנית למידה עד המבחן, לפי התאריך שבחרת."
					: "אחרי שתקרא את הסיכום: בחר את תאריך המבחן ובנה תוכנית למידה עד אליו.",
				[examDate ? goTo("plan", "מעבר ל״תוכנית למידה״") : goTo("exam_date", "בחירת תאריך מבחן")]
			);
		case "plan":
			return showNext("כדי לתרגל לפי התוכנית: אתר לימוד עם כרטיסיות, בחנים ומבחן מסכם.", [
				goTo("build", "מעבר ל״אתר לימוד מלא״"),
			]);
		case "site":
			return showNext(
				"כשהאתר מוכן בצ'אט, שמור אותו כקובץ HTML ופתח אותו בדפדפן. אפשר גם להוריד את הקבצים ללימוד בלי רשת.",
				[goTo("dl", "מעבר ל״הורד את כל הקבצים״")]
			);
	}
}

/* ---------- course pack ---------- */
const RLM = "\u200F";
/** hebrew-rtl content layer: an RLM before every line that starts with an English letter, digit or markup. */
const rtlLines = (md: string) =>
	md
		.split("\n")
		.map((l, i, all) => {
			const inFront = all.slice(0, i).filter((x) => x === "---").length === 1;
			if (inFront || l === "---" || !l.trim()) return l;
			const m = /^(\s*(?:#{1,6}\s+|[-*+]\s+|\d+\.\s+)?)(.*)$/.exec(l)!;
			return /^[A-Za-z0-9`*_[]/.test(m[2]) && !m[2].startsWith("[http") ? `${m[1]}${RLM}${m[2]}` : l;
		})
		.join("\n");

type Pack = {md: string; attach: AttachFile[]; files: number; videos: number; withText: number};
const MAX_ATTACH_BYTES = 25 * 1024 * 1024;
const MAX_ATTACH_FILES = 10;

async function buildPack(): Promise<Pack> {
	const items = selected();
	const out: string[] = [
		"---",
		"cssclasses: [hebrew-rtl]",
		"---",
		`# ${course!.title}`,
		"",
		`חבילת קורס שנוצרה על ידי Technion 4 de lazy מתוך ${course!.url}`,
		"",
	];
	const attach: AttachFile[] = [];
	let attachBytes = 0;
	let files = 0;
	let videos = 0;
	let withText = 0;
	let i = 0;
	let lastSection = "";
	for (const e of items) {
		bar(++i, items.length);
		if (e.section !== lastSection) {
			out.push(`## ${e.section}`, "");
			lastSection = e.section;
		}
		if (e.type === "file") {
			mark(e, "קורא…");
			try {
				const {buf, name} = await fetchFile(e.url);
				const copy = buf.slice(0);
				const ex = await extractText(buf, name);
				const chars = ex.text.replace(/--- (שקף|עמוד) \S+ ---/g, "").replace(/\s/g, "").length;
				const images = chars < 15 || (ex.kind !== "docx" && ex.emptyUnits / Math.max(1, ex.units) >= 0.5);
				out.push(`### 📄 ${e.name}`, "");
				if (images && attach.length < MAX_ATTACH_FILES && attachBytes + copy.byteLength <= MAX_ATTACH_BYTES) {
					const kind = sniffKind(copy, name) ?? "pdf";
					const fname = /\.\w{2,5}$/i.test(name)
						? name
						: `${safe(e.name)}.${kind === "image" ? "png" : kind}`;
					attach.push({
						name: fname,
						mime:
							kind === "pdf"
								? "application/pdf"
								: kind === "image"
									? "image/png"
									: "application/octet-stream",
						b64: toBase64(copy),
					});
					attachBytes += copy.byteLength;
					out.push(`[השקפים שמורים כתמונות — הקובץ "${fname}" מצורף בנפרד. קרא אותו ישירות.]`, "");
					mark(e, "📎 יצורף כקובץ", "done");
				} else if (images) {
					out.push("[השקפים שמורים כתמונות ולא נכנסו לחבילה — אין להם טקסט.]", "");
					mark(e, "⚠ תמונות בלבד", "fail");
				} else {
					out.push(ex.text, "");
					withText++;
					mark(e, "✓ טקסט", "done");
				}
				files++;
			} catch {
				out.push(`### 📄 ${e.name}`, "", "[לא הצלחתי לטעון את הקובץ]", "");
				mark(e, "✗ נכשל", "fail");
			}
		} else {
			mark(e, "מתמלל…");
			const t = await sessionTranscript(e.s.id).catch(() => ({text: "", source: ""}));
			out.push(
				`### 🎬 ${e.s.title}`,
				"",
				`- צפייה: ${viewerUrl(e.s.id)}`,
				`- הטמעה (iframe): ${embedUrl(e.s.id)}`,
				""
			);
			out.push(t.text ? `תמליל (${t.source}):\n${t.text}` : "[אין תמליל להקלטה הזו]", "");
			mark(e, t.text ? "✓ תמליל" : "⚠ בלי תמליל", t.text ? "done" : "fail");
			videos++;
		}
	}
	const md = out.join("\n");
	return {md: settings.ai_hebrew_rtl ? rtlLines(md) : md, attach, files, videos, withText};
}

const SUMMARY_PROMPT = (title: string, attached: number) =>
	`זה כל חומר הלימוד של "${title}" מהטכניון: חבילה מצורפת (course-pack.md) עם הטקסט של כל הקבצים והתמלילים של ההקלטות${
		attached ? `, ועוד ${attached} קבצים מצורפים ששמורים כתמונות (קרא אותם ישירות)` : ""
	}.

כתוב סיכום מסודר בעברית של כל החומר, לפי סדר הנושאים:
1. לכל נושא: ההגדרות, המשפטים והנוסחאות (LaTeX), ודוגמה פתורה צעד אחר צעד. ציין מאיזה קובץ או הקלטה (עם [mm:ss]) כל דבר מגיע.
2. לתרגולים ולגיליונות תרגילים: פתרון מלא לכל תרגיל, צעד אחר צעד.
3. בסוף: דף נוסחאות מרוכז, ורשימת הנקודות החשובות למבחן.
אל תמציא חומר שלא מופיע בחבילה. אם הסיכום ארוך מדי לתשובה אחת, סכם את שלושת הנושאים הראשונים ושאל אם להמשיך.`;

function examDays(): {date: string; days: number} | null {
	const v =
		document.getElementById("exam_date") instanceof HTMLInputElement ? $<HTMLInputElement>("exam_date").value : "";
	if (!v) return null;
	const days = Math.ceil((new Date(`${v}T09:00`).getTime() - Date.now()) / 86400000);
	return {date: new Date(`${v}T09:00`).toLocaleDateString("he-IL"), days};
}
const PLAN_PROMPT = (title: string, attached: number) => {
	const ex = examDays();
	const when = ex
		? ex.days > 0
			? `המבחן ב־${ex.date}, בעוד ${ex.days} ימים (כולל היום).`
			: "המבחן היום או שכבר עבר — תן תוכנית חזרה מרוכזת ל־24 השעות הקרובות."
		: "לא צוין תאריך — הנח שנשארו 10 ימים.";
	return `זה כל חומר הלימוד של "${title}" מהטכניון: חבילה מצורפת (course-pack.md) עם הטקסט של הקבצים והתמלילים של ההקלטות${
		attached ? `, ועוד ${attached} קבצים מצורפים ששמורים כתמונות (קרא אותם ישירות)` : ""
	}. ${when}

בנה לי תוכנית למידה יומית ריאלית למבחן, לסטודנט שגם עובד ועייף:
1. טבלה: יום ← אילו נושאים, כמה זמן, ומה בדיוק לעשות (לקרוא איזה קובץ, לצפות באיזו הקלטה עם [mm:ss], אילו תרגילים לפתור).
2. סדר לפי חשיבות למבחן ולפי מה שבונה על מה. שים את הנושאים הכבדים מוקדם, והשאר את היומיים האחרונים לחזרה ולמבחנים קודמים.
3. לכל יום: 3 שאלות בדיקה קצרות עם תשובות בסוף, כדי לדעת אם הנושא נסגר.
4. בסוף: דף נוסחאות מרוכז ורשימת "אם אין לי זמן — מה חובה לדעת".
אל תמציא חומר שלא מופיע בחבילה.`;
};

const SITE_PROMPT = (title: string, attached: number) =>
	`בנה אתר e-learning מלא לקורס "${title}" מהטכניון, בקובץ HTML אחד, מתוך חבילת הקורס המצורפת (course-pack.md)${
		attached ? ` ו־${attached} הקבצים הנוספים שמצורפים (מצגות ששמורות כתמונות — קרא אותן ישירות)` : ""
	}.

דרישות:
1. מודול לכל נושא לפי סדר הקורס. בכל מודול: סיכום ברור, כל ההגדרות, המשפטים והנוסחאות (KaTeX), ודוגמאות פתורות צעד אחר צעד.
2. סרטונים: בכל מודול הטמע את הקלטות הפנופטו הרלוונטיות עם iframe לכתובת "הטמעה" שבחבילה (צפייה דורשת התחברות לפנופטו), ומתחת לכל סרטון רשימת רגעים חשובים מהתמליל [mm:ss] שלחיצה עליהם קופצת לנקודה (הוסף &start=<שניות> לכתובת ההטמעה).
3. תרגול: כרטיסיות לחזרה ובוחן אמריקאי עם בדיקה והסבר בכל מודול, ומבחן מסכם לכל הקורס בסגנון מבחן בטכניון.
4. אתר נוח: ניווט צדדי, חיפוש בכל התוכן, סימון "סיימתי" ומעקב התקדמות (localStorage), מצב כהה, מותאם לנייד.
5. אל תמציא חומר שלא מופיע בחבילה. אם משהו חסר או לא קריא — כתוב זאת במקום המתאים.
6. אם החומר ארוך מדי לתשובה אחת: בנה את מבנה האתר המלא ואת 3 המודולים הראשונים, ושאל אם להמשיך למודולים הבאים.

${__MATH_RULES__}`;

async function build(forAI: boolean, kind: "site" | "summary" | "plan" = "site") {
	if (busy || !course) return;
	lock(true);
	try {
		hideNext();
		msg("אוסף טקסט מהקבצים ותמלילים מההקלטות… זה יכול לקחת כמה דקות בקורס גדול.");
		const pack = await buildPack();
		const packName = `${safe(course.title)} - course-pack.md`;
		if (!forAI) {
			downloadBlob(pack.md, packName, "text/markdown;charset=utf-8");
			for (const a of pack.attach)
				downloadBlob(
					Uint8Array.from(atob(a.b64), (c) => c.charCodeAt(0)),
					a.name,
					a.mime
				);
			msg(
				`✓ חבילת הקורס ירדה (${pack.files} קבצים, ${pack.videos} הקלטות). ב־NotebookLM: מחברת חדשה ← העלה את החבילה${
					pack.attach.length ? " ואת המצגות שירדו" : ""
				} ← Studio (Video Overview, Audio Overview, כרטיסיות ובוחן).`
			);
			suggestAfter("pack");
			return;
		}
		const prompt = `${(kind === "site" ? SITE_PROMPT : kind === "plan" ? PLAN_PROMPT : SUMMARY_PROMPT)(course.title, pack.attach.length)}${settings.ai_hebrew_rtl ? `\n\n${RTL_RULES}` : ""}`;
		const files: AttachFile[] = [
			{
				name: packName,
				mime: "text/markdown",
				b64: toBase64(new TextEncoder().encode(pack.md).buffer as ArrayBuffer),
			},
			...pack.attach,
		];
		const opened = await openAIWithFiles(
			prompt,
			settings.ai_provider,
			files,
			(ok) =>
				msg(
					ok
						? `✓ החבילה צורפה בצ'אט. עבור ללשונית של ה־AI ולחץ שלח${kind === "site" ? " — האתר ייבנה שם" : ""}.`
						: "לא הצלחתי לצרף אוטומטית — הקבצים ירדו. גרור אותם לחלון הצ'אט ושלח.",
					!ok
				),
			{learning: true}
		);
		if (opened) {
			suggestAfter(kind);
			msg(
				`✓ פתחתי את ${settings.ai_provider === "claude" ? "Claude" : "ChatGPT"} ומצרף את חבילת הקורס${
					pack.attach.length ? ` ועוד ${pack.attach.length} קבצים` : ""
				}…`
			);
		} else {
			downloadBlob(pack.md, packName, "text/markdown;charset=utf-8");
			const r = await sendToAI(prompt, settings.ai_provider, {learning: true});
			msg(r.ok ? "✓ החבילה ירדה וההוראה הועתקה. העלה את החבילה לצ'אט ושלח." : r.msg, !r.ok);
			if (r.ok) suggestAfter(kind);
		}
	} finally {
		lock(false);
	}
}

/* ---------- wire up ---------- */
$("build").addEventListener("click", () => void build(true));
$("summarize").addEventListener("click", () => void build(true, "summary"));
$("plan").addEventListener("click", () => void build(true, "plan"));
$("pack").addEventListener("click", () => void build(false));
$("dl").addEventListener("click", async () => {
	if (busy) return;
	lock(true);
	try {
		await downloadAll();
	} finally {
		lock(false);
	}
});
$("all").addEventListener("click", () => entries.forEach((e) => e.box && (e.box.checked = true)));
$("none").addEventListener("click", () => entries.forEach((e) => e.box && (e.box.checked = false)));

if (!course || !isTechnionUrl(course.url)) {
	status('לא נמצאו נתוני קורס. פתח דף קורס במודל ולחץ שם על "🎓 אתר לימוד לכל הקורס".', true);
} else {
	await collect(course);
	render();
}
