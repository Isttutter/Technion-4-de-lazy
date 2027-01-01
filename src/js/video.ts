// "סרטון → חומר לימוד": take a downloaded lecture video (any video file), sample frames from it locally,
// and send them (with a transcript the user optionally adds) to Claude/ChatGPT for a summary, quiz, flashcards, etc.
// Nothing is uploaded or stored anywhere — frames are drawn in the browser and leave only when the user sends to AI.
import {type AttachFile, type Provider, RTL_RULES, copyText, openAIWithFiles, sendToAI} from "./ai_shared";
import {resolveTheme} from "./utils";
import {cleanCaption} from "./caption_clean";
import {hideNext, showNext} from "./next_step";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const settings = (await chrome.storage.local.get({ai_provider: "claude", ai_hebrew_rtl: true, theme: "auto"})) as {
	ai_provider: Provider;
	ai_hebrew_rtl: boolean;
	theme: "light" | "dark" | "auto";
};
resolveTheme(settings.theme);

const MAX_FRAMES = 8; // Claude/ChatGPT limit attachments; 8 frames across a lecture is plenty of context
const status = (html: string, err = false) => {
	$("status").innerHTML = html;
	$("status").classList.toggle("err", err);
};
const msg = (text: string, err = false) => {
	$("msg").textContent = text;
	$("msg").classList.toggle("err", err);
};
const mmss = (s: number) =>
	`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

let title = "";
let frames: AttachFile[] = [];
let transcript = "";
let duration = 0;

/** Parse an .srt / .vtt / plain transcript into timestamped lines. */
function parseTranscript(text: string): string {
	const t = text.replace(/\r/g, "");
	if (/-->/.test(t)) {
		const out: string[] = [];
		for (const block of t.split(/\n\n+/)) {
			const lines = block.split("\n");
			const ti = lines.findIndex((l) => l.includes("-->"));
			const m = ti >= 0 ? /(\d+):(\d+):(\d+)/.exec(lines[ti]) : null;
			if (!m) continue;
			const body = cleanCaption(lines.slice(ti + 1).join(" "));
			if (body) out.push(`[${mmss(+m[1] * 3600 + +m[2] * 60 + +m[3])}] ${body}`);
		}
		return out.join("\n");
	}
	return t.trim();
}

/** Draw `count` evenly spaced frames from the video element, as JPEGs. Runs entirely in the browser. */
async function sampleFrames(video: HTMLVideoElement, count: number): Promise<AttachFile[]> {
	const scale = Math.min(1, 1280 / (video.videoWidth || 1280));
	const c = document.createElement("canvas");
	c.width = Math.round((video.videoWidth || 1280) * scale);
	c.height = Math.round((video.videoHeight || 720) * scale);
	const ctx = c.getContext("2d")!;
	const out: AttachFile[] = [];
	const dur = video.duration && isFinite(video.duration) ? video.duration : 0;
	for (let i = 0; i < count; i++) {
		const time = dur ? (dur * (i + 0.5)) / count : 0;
		// Wait for the seek, but never hang: some videos/codecs don't fire "seeked" reliably.
		await new Promise<void>((resolve) => {
			let done = false;
			const finish = () => {
				if (done) return;
				done = true;
				video.removeEventListener("seeked", finish);
				resolve();
			};
			video.addEventListener("seeked", finish);
			video.currentTime = time;
			setTimeout(finish, 4000);
		});
		try {
			ctx.drawImage(video, 0, 0, c.width, c.height);
		} catch {
			continue; // frame not ready; skip it rather than abort
		}
		out.push({
			name: `frame-${mmss(time).replace(":", "-")}.jpg`,
			mime: "image/jpeg",
			b64: c.toDataURL("image/jpeg", 0.82).split(",")[1],
		});
		$<HTMLProgressElement>("bar").value = (i + 1) / count;
	}
	return out;
}

async function loadVideo(file: File) {
	title = file.name.replace(/\.\w+$/, "");
	$("title").textContent = title;
	const player = $<HTMLVideoElement>("player");
	player.src = URL.createObjectURL(file);
	player.hidden = false;
	$("drop").hidden = true;
	status("קורא את הסרטון וחותך תמונות… (הכול במחשב שלך)");
	$<HTMLProgressElement>("bar").hidden = false;
	await new Promise<void>((resolve, reject) => {
		player.addEventListener("loadedmetadata", () => resolve(), {once: true});
		player.addEventListener("error", () => reject(new Error("video")), {once: true});
	});
	duration = player.duration;
	try {
		frames = await sampleFrames(player, MAX_FRAMES);
	} catch {
		status("לא הצלחתי לחתוך תמונות מהסרטון. נסה קובץ וידאו אחר (למשל MP4).", true);
		return;
	}
	$<HTMLProgressElement>("bar").hidden = true;
	$("sub").textContent = `וידאו · ${mmss(duration)} · ${frames.length} תמונות`;
	showActions();
}

function showActions() {
	status(
		`✓ מוכן: ${frames.length} תמונות לאורך ${mmss(duration)}${
			transcript ? ", עם תמלול" : " (אפשר לגרור גם קובץ תמלול לדיוק רב יותר)"
		}. התמונות נשלחות ל־AI רק כשתבחר פעולה.`
	);
	$("detail").textContent =
		`${frames.length} תמונות מההרצאה${transcript ? `, ותמלול של ${transcript.length.toLocaleString("he-IL")} תווים` : ""} — יצורפו לצ'אט שייפתח.`;
	$("count").textContent = "מה יישלח ל־AI";
	$("work").hidden = false;
}

const PRESETS: [string, string][] = [
	[
		"📄 סיכום ההרצאה",
		"אלה תמונות לאורך הרצאה מוקלטת מהטכניון (לפי הסדר הכרונולוגי), ותמלול אם צורף. כתוב סיכום מסודר בעברית: כותרות לפי נושאים, ההגדרות, המשפטים והנוסחאות (LaTeX), ודוגמאות פתורות צעד אחר צעד. ציין [mm:ss] ליד כל נושא לפי זמני התמונות.",
	],
	[
		"🧠 כרטיסיות ובוחן",
		"מההרצאה המצולמת הזו (תמונות + תמלול אם צורף) צור 20 כרטיסיות (שאלה/תשובה) לחזרה מרווחת, ואחריהן בוחן של 10 שאלות אמריקאיות ו־3 שאלות פתוחות בסגנון מבחן, עם פתרונות מלאים בסוף.",
	],
	[
		"❓ שאלות מבחן",
		"לפי ההרצאה המצולמת הזו, מה הכי סביר שיופיע במבחן בטכניון? תן 8 שאלות (חישוב, הוכחה או הסבר), מהקל לקשה, ואחרי כל אחת רמז ופתרון מלא.",
	],
	[
		"📝 תמליל משוחזר",
		"עבור על תמונות ההרצאה לפי הסדר ושחזר מה נלמד: לכל קטע זמן, מה הוצג על הלוח/המסך ומה הרעיון. אם צורף תמלול, שלב אותו. זה ישמש לי כסיכום קריא של ההרצאה.",
	],
	[
		"🌐 אתר לימוד",
		`בנה אתר לימוד אינטראקטיבי בקובץ HTML אחד מההרצאה המצולמת הזו: נושאים לפי סדר, נוסחאות עם KaTeX, דוגמאות פתורות, ובוחן קצר בסוף עם בדיקת תשובות.\n\n${__MATH_RULES__}`,
	],
];

async function send(instruction: string): Promise<boolean> {
	const prompt =
		`${instruction}${settings.ai_hebrew_rtl ? `\n\n${RTL_RULES}` : ""}` +
		(transcript ? `\n\n---\nתמלול ההרצאה:\n${transcript.slice(0, 50000)}` : "");
	const opened = await openAIWithFiles(
		prompt,
		settings.ai_provider,
		frames,
		(ok) =>
			ok
				? msg("✓ התמונות צורפו בצ'אט. עבור ללשונית של ה־AI ולחץ שלח.")
				: msg("לא הצלחתי לצרף אוטומטית — פתח את הצ'אט, גרור את התמונות ושלח.", true),
		{learning: true}
	);
	if (opened) {
		msg(`✓ פתחתי את ${settings.ai_provider === "claude" ? "Claude" : "ChatGPT"} ומצרף ${frames.length} תמונות…`);
		return true;
	}
	await copyText(prompt);
	const r = await sendToAI(prompt, settings.ai_provider, {learning: true});
	msg(r.ok ? "✓ ההוראה הועתקה. צרף ב־AI את התמונות שתשמור, או השתמש ב־Claude/ChatGPT לצירוף אוטומטי." : r.msg, !r.ok);
	return r.ok;
}

const presetButtons: HTMLButtonElement[] = [];
PRESETS.forEach(([label, instruction], i) => {
	const b = document.createElement("button");
	b.textContent = label;
	b.addEventListener("click", async () => {
		hideNext();
		// Next: the following preset (summary → cards → exam …). Only focused; the student decides to send it.
		const nb = presetButtons[i + 1];
		if ((await send(instruction)) && nb)
			showNext(`אחרי שתעבור על התשובה ב־AI: ${nb.textContent}.`, [
				{label: `מעבר ל״${nb.textContent}״`, run: () => nb.focus()},
			]);
	});
	presetButtons.push(b);
	$("presets").appendChild(b);
});

async function handle(file: File) {
	if (/^video\//.test(file.type) || /\.(mp4|webm|mkv|mov|m4v|ogg)$/i.test(file.name)) {
		await loadVideo(file);
	} else if (/\.(srt|vtt|txt)$/i.test(file.name)) {
		transcript = parseTranscript(await file.text());
		if (frames.length) showActions();
		else status("✓ התמלול נטען. עכשיו גרור גם את קובץ הווידאו.");
	} else {
		status("קובץ לא נתמך. גרור קובץ וידאו (MP4, WEBM…) או תמלול (.srt / .vtt / .txt).", true);
	}
}

const input = $<HTMLInputElement>("file");
input.addEventListener("change", () => {
	for (const f of Array.from(input.files ?? [])) void handle(f);
});
const drop = $("drop");
drop.addEventListener("dragover", (e) => {
	e.preventDefault();
	drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
	e.preventDefault();
	drop.classList.remove("over");
	for (const f of Array.from(e.dataTransfer?.files ?? [])) void handle(f);
});
