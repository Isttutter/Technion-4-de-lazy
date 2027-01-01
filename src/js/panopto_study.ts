// Panopto lecture page → study tools: download the video, extract the transcript, and turn it into study material
// (AI summary / study website / flashcards + quiz / video script), a NotebookLM source, or an advanced Lemo-Opuscar film.
// Self-contained content script (no imports).
(async function () {
	if (window.top !== window.self) return;
	const params = new URL(location.href).searchParams;
	const idKey = params.has("id") ? "deliveryId" : "tid";
	const id = params.get("id") ?? params.get("tid");
	if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
	if (document.getElementById("tfdl-study-root")) return;

	type Segment = {start: number; text: string};
	type Provider = "claude" | "chatgpt" | "gemini" | "perplexity" | "copy";

	const stored = (await chrome.storage.local.get({
		ai_provider: "claude",
		ai_hebrew_rtl: true,
	})) as {ai_provider: Provider; ai_hebrew_rtl: boolean};
	const {ai_hebrew_rtl} = stored;
	const PROVIDER_KEYS: Provider[] = ["claude", "chatgpt", "gemini", "perplexity", "copy"];
	const PROVIDER_NAME: Record<Provider, string> = {
		claude: "Claude",
		chatgpt: "ChatGPT",
		gemini: "Gemini",
		perplexity: "Perplexity",
		copy: "העתקה",
	};
	// Switchable right in the panel (inline picker); saved to the same setting the whole extension uses.
	let ai_provider: Provider = PROVIDER_KEYS.includes(stored.ai_provider) ? stored.ai_provider : "claude";
	// Same rules as the hebrew-rtl skill: keep Hebrew documents right-to-left even when a line starts in English.
	const RTL_RULES = ai_hebrew_rtl
		? `\n\nכללי עברית מימין לשמאל (חובה בכל מסמך, אתר או קובץ שתיצור):
- HTML: <html dir="rtl" lang="he"> ו־text-align:right. עטוף כל מונח באנגלית, קוד, מספר או נוסחה בתוך טקסט עברי ב־<bdi> (או unicode-bidi:isolate). בלוקי קוד ונוסחאות מוצגות: direction:ltr.
- Markdown: בראש הקובץ frontmatter עם cssclasses: [hebrew-rtl]. כל שורת טקסט, כותרת או רשימה שמתחילה באנגלית, במספר, ב־\`קוד\` או ב־**מודגש** — פתח בתו RLM (U+200F). בלי RLM בתוך בלוקי קוד וב־frontmatter.
- טבלאות: העמודה הראשונה בצד ימין.
- Word / Google Docs: כיוון פסקה מימין לשמאל.`
		: "";
	const RLM = "\u200F";
	const AI_URL: Record<Provider, ((q: string) => string) | null> = {
		claude: (q) => (q ? `https://claude.ai/new?q=${encodeURIComponent(q)}` : "https://claude.ai/new"),
		chatgpt: (q) => (q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : "https://chatgpt.com/"),
		gemini: () => "https://gemini.google.com/app",
		perplexity: (q) =>
			q ? `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` : "https://www.perplexity.ai/",
		copy: null,
	};

	const PRESETS: {key: string; label: string; prompt: string}[] = [
		{
			key: "summary",
			label: "📄 סיכום ההרצאה",
			prompt: "זה תמליל של הרצאה מהטכניון. כתוב סיכום מסודר בעברית: כותרות לפי נושאים, כל ההגדרות והנוסחאות (ב־LaTeX), הדוגמאות שנפתרו צעד אחר צעד, ונקודות שהמרצה הדגיש למבחן. ציין חותמות זמן [mm:ss] ליד כל נושא.",
		},
		{
			key: "site",
			label: "🌐 אתר לימוד",
			prompt: `בנה אתר לימוד אינטראקטיבי בקובץ HTML אחד (עברית, RTL) מההרצאה הזו: ניווט לפי נושאים, נוסחאות עם KaTeX, דוגמאות פתורות, סימולציה או תרשים אחד שמסביר את הרעיון המרכזי, ובוחן קצר בסוף עם בדיקת תשובות.\n\n${__MATH_RULES__}`,
		},
		{
			key: "cards",
			label: "🧠 כרטיסיות ובוחן",
			prompt: "צור מההרצאה: 20 כרטיסיות (שאלה / תשובה קצרה) לחזרה מרווחת, ואחריהן בוחן של 10 שאלות אמריקאיות ו־3 שאלות פתוחות בסגנון מבחן, עם פתרונות מלאים בסוף.",
		},
		{
			key: "script",
			label: "🎬 תסריט לסרטון הסבר",
			prompt: "כתוב תסריט לסרטון הסבר של 2–3 דקות על הרעיון המרכזי בהרצאה: חלוקה לסצנות, מה רואים על המסך בכל סצנה (אנימציה, נוסחה, תרשים), וטקסט קריינות בעברית פשוטה.",
		},
	];

	/* ---------------- Panopto data ---------------- */
	const fmt = (s: number) => {
		const m = Math.floor(s / 60),
			ss = Math.floor(s % 60);
		return `${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
	};

	// Panopto caption text carries inline markup — WebVTT tags (<c>, <i>, <v …>, inline timestamps <00:00:02.480>,
	// <br>) and HTML entities (&amp; &lt; &#39; numeric &#1488;). Left in, they litter the Hebrew transcript with "<"
	// and "&" gibberish. Strip the tags and decode the entities. (Mirrors caption_clean.ts, which content scripts
	// can't import.)
	const CAP_NAMED: Record<string, string> = {amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'"};
	const capCp = (n: number) => {
		try {
			return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
		} catch {
			return "";
		}
	};
	const capDecode = (s: string) =>
		s
			.replace(/&#x([0-9a-f]+);/gi, (_, h) => capCp(parseInt(h, 16)))
			.replace(/&#(\d+);/g, (_, d) => capCp(parseInt(d, 10)))
			.replace(/&([a-z0-9#]+);/gi, (m, n) => CAP_NAMED[n.toLowerCase()] ?? m);
	function cleanCaption(s: string | undefined | null): string {
		if (!s) return "";
		const out = capDecode(capDecode(s.replace(/<[^>]*>/g, " ")));
		return out.replace(/[ \t\u00a0]+/g, " ").trim();
	}

	function parseSrt(srt: string): Segment[] {
		const out: Segment[] = [];
		for (const block of srt.replace(/\r/g, "").split(/\n\n+/)) {
			const lines = block.split("\n");
			const ti = lines.findIndex((l) => l.includes("-->"));
			if (ti < 0) continue;
			const m = lines[ti].match(/(\d+):(\d+):(\d+)[,.](\d+)/);
			if (!m) continue;
			const text = cleanCaption(lines.slice(ti + 1).join(" "));
			if (text) out.push({start: +m[1] * 3600 + +m[2] * 60 + +m[3], text});
		}
		return out;
	}

	type Stream = {StreamUrl?: string; Name?: string};
	type Delivery = {
		SessionName?: string;
		PodcastStreams?: Stream[];
		Streams?: Stream[];
		AvailableCaptions?: {Language: number}[];
		AvailableLanguages?: number[];
		Timestamps?: {Caption?: string; Time?: number}[];
	};

	async function deliveryPost(extra: Record<string, string>): Promise<unknown> {
		const body = new URLSearchParams({[idKey]: id!, ...extra, responseType: "json"});
		const r = await fetch("/Panopto/Pages/Viewer/DeliveryInfo.aspx", {
			method: "POST",
			credentials: "include",
			headers: {accept: "application/json", "content-type": "application/x-www-form-urlencoded;charset=UTF-8"},
			body,
		});
		if (!r.ok) throw new Error(`HTTP ${r.status}`);
		return r.json();
	}

	let deliveryCache: Delivery | null | undefined;
	async function deliveryInfo(): Promise<Delivery | null> {
		if (deliveryCache !== undefined) return deliveryCache;
		try {
			const data = (await deliveryPost({isEmbed: "true"})) as {Delivery?: Delivery; ErrorCode?: number};
			deliveryCache = data.ErrorCode ? null : (data.Delivery ?? null);
		} catch {
			deliveryCache = null;
		}
		return deliveryCache;
	}

	function lectureTitle(): string {
		const t =
			document.querySelector("#title, .viewer-title, h1")?.textContent?.trim() ||
			document.title.replace(/\s*[-|]\s*Panopto.*$/i, "").trim();
		return t || `panopto-${id!.slice(0, 8)}`;
	}

	async function getTranscript(): Promise<{segments: Segment[]; source: string}> {
		const delivery = await deliveryInfo();
		// 1) Panopto's caption tracks (the same request the Panopto player makes)
		for (const c of delivery?.AvailableCaptions ?? []) {
			try {
				const rows = (await deliveryPost({getCaptions: "true", language: String(c.Language)})) as {
					Caption?: string;
					Time?: number;
				}[];
				const segs = (Array.isArray(rows) ? rows : [])
					.map((x) => ({start: Math.floor(x.Time ?? 0), text: cleanCaption(x.Caption)}))
					.filter((x) => x.text);
				if (segs.length) return {segments: segs, source: "כתוביות"};
			} catch {
				/* try the next language */
			}
		}
		// 2) SRT export
		const langs = [0, ...(delivery?.AvailableLanguages ?? []).filter((l) => l !== 0)];
		for (const lang of langs) {
			try {
				const r = await fetch(`/Panopto/Pages/Transcription/GenerateSRT.ashx?id=${id}&language=${lang}`, {
					credentials: "include",
				});
				if (!r.ok) continue;
				const segs = parseSrt(await r.text());
				if (segs.length) return {segments: segs, source: "כתוביות"};
			} catch {
				/* try next */
			}
		}
		// 3) Slide text / notes that Panopto indexes (no speech)
		const ts = (delivery?.Timestamps ?? [])
			.map((t) => ({start: Math.round(t.Time ?? 0), text: cleanCaption(t.Caption)}))
			.filter((t) => t.text);
		if (ts.length) return {segments: ts, source: "טקסט מהשקופיות"};
		return {segments: [], source: ""};
	}

	const transcriptText = (segs: Segment[]) =>
		segs.map((s) => `${ai_hebrew_rtl ? RLM : ""}[${fmt(s.start)}] ${s.text}`).join("\n");
	const safeName = (s: string) =>
		s
			.replace(/[\\/:*?"<>|]+/g, " ")
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 120);

	function saveFile(name: string, text: string) {
		const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], {type: "text/plain;charset=utf-8"}));
		const a = document.createElement("a");
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 10000);
	}

	function saveImage(name: string, b64: string, mime: string) {
		const bin = atob(b64);
		const arr = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
		const url = URL.createObjectURL(new Blob([arr], {type: mime}));
		const a = document.createElement("a");
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 10000);
	}

	// btoa() throws on Hebrew; encode as UTF-8 bytes first so the transcript survives as a real .txt attachment.
	const b64utf8 = (s: string): string => {
		const bytes = new TextEncoder().encode(s);
		let bin = "";
		for (const b of bytes) bin += String.fromCharCode(b);
		return btoa(bin);
	};
	const txtFile = (name: string, text: string): Frame => ({
		name,
		mime: "text/plain;charset=utf-8",
		b64: b64utf8(`\uFEFF${text}`),
	});
	const videoTime = () =>
		Array.from(document.querySelectorAll("video")).find((v) => v.videoWidth > 0)?.currentTime ?? 0;

	async function copy(text: string): Promise<boolean> {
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

	/* ---------------- UI ---------------- */
	const host = document.createElement("div");
	host.id = "tfdl-study-root";
	const root = host.attachShadow({mode: "open"});
	root.innerHTML = `
<style>
:host{all:initial;--a:#0866ff;--ah:#0059e6;--s:#fff;--s2:#f0f2f5;--p:#e4e6eb;--t:#050505;--m:#65676b;--d:#e4e6eb;--soft:#ebf5ff;--sh:0 12px 28px rgb(0 0 0/20%),0 2px 4px rgb(0 0 0/10%)}
@media (prefers-color-scheme:dark){:host{--a:#1f6feb;--ah:#1a5fcc;--s:#242526;--s2:#3a3b3c;--p:#4e4f50;--t:#e4e6eb;--m:#b0b3b8;--d:#3e4042;--soft:#263951}}
*{box-sizing:border-box;font-family:"Segoe UI Historic","Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif}
.wrap{position:fixed;top:64px;left:16px;z-index:2147483646;direction:rtl}
.pill{border:0;border-radius:999px;background:var(--a);color:#fff;font-weight:600;font-size:14px;padding:9px 16px;cursor:pointer;box-shadow:var(--sh)}
.pill:hover{background:var(--ah)}
.panel{display:none;margin-top:8px;width:340px;max-height:calc(100vh - 140px);overflow:auto;background:var(--s);color:var(--t);border-radius:8px;box-shadow:var(--sh);padding:12px;font-size:14px}
.panel.open{display:block}
h4{margin:6px 0 8px;font-size:15px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px}
button.b{border:0;border-radius:6px;background:var(--p);color:var(--t);font-weight:600;font-size:13px;padding:9px 8px;cursor:pointer;text-align:center}
button.b:hover{filter:brightness(.96)}
button.p{background:var(--a);color:#fff}button.p:hover{background:var(--ah);filter:none}
.full{grid-column:1/-1}
.st{color:var(--m);font-size:12px;min-height:18px;margin:4px 0 8px;line-height:1.5}
.st.err{color:#c4122f}.st.ok{color:#15803d}
@media (prefers-color-scheme:dark){.st.err{color:#ff7a8c}.st.ok{color:#5fd383}}
:focus-visible{outline:3px solid var(--a);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
hr{border:0;border-top:1px solid var(--d);margin:10px 0}
.help{background:var(--s2);border-radius:8px;padding:10px;font-size:12px;line-height:1.6;display:none}
.help.show{display:block}
.nx{position:relative;background:var(--soft);border-inline-start:3px solid var(--a);border-radius:8px;padding:8px 10px;padding-inline-end:30px;margin:0 0 8px;font-size:12px;line-height:1.5}
.nx[hidden]{display:none}.nx .b{margin-top:6px}
.nx-x{position:absolute;inset-block-start:4px;inset-inline-end:4px;border:0;background:none;color:var(--m);cursor:pointer;font-size:13px;width:24px;height:24px;border-radius:50%}
.prov{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 10px;align-items:center;font-size:12px;color:var(--m)}
.prov button{border:1px solid var(--d);border-radius:999px;background:var(--s2);color:var(--t);font-size:12px;font-weight:600;padding:4px 10px;cursor:pointer}
.prov button.sel{background:var(--a);border-color:var(--a);color:#fff}
code{display:inline-block;background:var(--soft);border-radius:4px;padding:2px 6px;margin:2px 0;direction:ltr;unicode-bidi:isolate;font-size:11px;word-break:break-all}
</style>
<div class="wrap">
 <button class="pill" id="open" aria-expanded="false" aria-controls="panel">📚 לימוד מההקלטה</button>
 <div class="panel" id="panel" role="region" aria-label="לימוד מההקלטה">
  <h4>הורדה</h4>
  <div class="row">
   <button class="b" id="dl_video">⬇ הורד סרטון (MP4)</button>
   <button class="b" id="dl_txt">📝 הורד תמליל</button>
  </div>
  <div class="st" id="st" role="status" aria-live="polite"></div>
  <div class="nx" id="nx" role="status" aria-live="polite" hidden><button class="nx-x" id="nx_x" type="button" aria-label="סגירת ההצעה">✕</button><b>הצעד הבא: </b><span id="nx_t"></span><br><button class="b" id="nx_go" type="button"></button></div>
  <hr>
  <h4>ללמוד עם AI</h4>
  <div class="prov" id="prov" role="group" aria-label="לאיזה AI לשלוח">AI:</div>
  <div class="row"><button class="b p full" id="now">📸 הסבר לי מה רואים עכשיו</button></div>
  <div class="row" id="presets"></div>
  <hr>
  <h4>סרטונים</h4>
  <div class="row">
   <button class="b p full" id="nlm">🎥 NotebookLM — סרטון/פודקאסט מההרצאה</button>
   <button class="b p full" id="nlmcc">🤖 סרטון ב־NotebookLM דרך Claude Code (אוטומטי)</button>
   <button class="b full" id="lemo">🎞️ סרטון מתקדם (Claude Code)</button>
  </div>
  <div class="help" id="help"></div>
 </div>
</div>`;
	const $ = <T extends HTMLElement>(i: string) => root.getElementById(i) as T;
	const provBox = root.getElementById("prov")!;
	const paintProv = () =>
		provBox.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
			b.classList.toggle("sel", b.dataset.k === ai_provider);
			b.setAttribute("aria-pressed", String(b.dataset.k === ai_provider));
		});
	for (const k of PROVIDER_KEYS) {
		const b = document.createElement("button");
		b.type = "button";
		b.dataset.k = k;
		b.textContent = PROVIDER_NAME[k];
		b.addEventListener("click", () => {
			ai_provider = k;
			void chrome.storage.local.set({ai_provider: k});
			paintProv();
		});
		provBox.appendChild(b);
	}
	paintProv();
	const st = $("st"),
		help = $("help");
	const status = (msg: string, kind: "" | "ok" | "err" = "") => {
		st.textContent = msg;
		st.className = `st ${kind}`;
	};
	// One optional next step after a finished action. The button only focuses the suggested control: nothing is sent
	// or downloaded until the student presses that control itself.
	let nextTarget: HTMLElement | null = null;
	const hideNext = () => {
		$("nx").hidden = true;
		nextTarget = null;
	};
	const showNext = (text: string, target: HTMLElement | null | undefined) => {
		if (!target) return hideNext();
		nextTarget = target;
		$("nx_t").textContent = text;
		$("nx_go").textContent = `מעבר ל״${target.textContent ?? ""}״`;
		$("nx").hidden = false;
	};
	$("nx_x").addEventListener("click", hideNext);
	$("nx").addEventListener("keydown", (e) => {
		if ((e as KeyboardEvent).key === "Escape") {
			e.stopPropagation();
			hideNext();
		}
	});
	$("nx_go").addEventListener("click", () => {
		const t = nextTarget;
		hideNext();
		t?.focus();
	});
	const presetButton = (key: string) => $("presets").querySelector<HTMLElement>(`[data-key="${key}"]`);
	const showHelp = (html: string) => {
		help.innerHTML = html;
		help.classList.add("show");
	};

	const openBtn = $("open");
	const setOpen = (open: boolean) => {
		$("panel").classList.toggle("open", open);
		openBtn.setAttribute("aria-expanded", String(open));
	};
	openBtn.addEventListener("click", () => setOpen(!$("panel").classList.contains("open")));
	// Escape closes the panel and puts the keyboard back on its button.
	root.addEventListener("keydown", (e) => {
		if ((e as KeyboardEvent).key === "Escape" && $("panel").classList.contains("open")) {
			setOpen(false);
			openBtn.focus();
		}
	});

	/* ---------- a picture of the video right now ---------- */
	type Frame = {name: string; mime: string; b64: string};
	const mmss = (s: number) =>
		`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
	/** JPEG frames of the visible videos (Panopto shows screen + camera; the bigger one first). Null when the
	 * browser forbids reading the picture (a video from another site without permission). */
	async function captureFrames(): Promise<{frames: Frame[]; time: number} | null> {
		const vids = Array.from(document.querySelectorAll("video"))
			.filter((v) => v.videoWidth > 0 && v.readyState >= 2)
			.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)
			.slice(0, 2);
		const frames: Frame[] = [];
		let time = 0;
		for (const [i, v] of vids.entries()) {
			try {
				const scale = Math.min(1, 1600 / v.videoWidth);
				const c = document.createElement("canvas");
				c.width = Math.round(v.videoWidth * scale);
				c.height = Math.round(v.videoHeight * scale);
				const ctx = c.getContext("2d")!;
				ctx.drawImage(v, 0, 0, c.width, c.height);
				const b64 = c.toDataURL("image/jpeg", 0.85).split(",")[1];
				// A protected player often draws an all-black frame (no error). Treat that as "couldn't capture" so
				// the visible-tab fallback runs instead.
				try {
					const s = ctx.getImageData(0, 0, c.width, c.height).data;
					let max = 0;
					for (let p = 0; p < s.length; p += 4 * 997) max = Math.max(max, s[p], s[p + 1], s[p + 2]);
					if (max < 10) continue;
				} catch {
					/* readable enough to export but not to sample — keep it */
				}
				if (!time) time = v.currentTime;
				frames.push({
					name: `frame-${mmss(v.currentTime).replace(":", "-")}${i ? "-2" : ""}.jpg`,
					mime: "image/jpeg",
					b64,
				});
			} catch {
				/* tainted video: can't read its pixels */
			}
		}
		if (frames.length) return {frames, time};
		// Fallback: a screenshot of the visible tab (works when Chrome allows it for this site).
		try {
			const r = (await chrome.runtime.sendMessage({type: "tfdl_capture_visible"})) as {b64?: string} | undefined;
			const t = vids[0]?.currentTime ?? 0;
			if (r?.b64)
				return {
					frames: [{name: `screen-${mmss(t).replace(":", "-")}.jpg`, mime: "image/jpeg", b64: r.b64}],
					time: t,
				};
		} catch {
			/* not allowed */
		}
		return null;
	}

	/** Opens the chosen AI with a SHORT instruction (prefilled into the chat URL) and the lecture material
	 * attached as real files — the transcript as a .txt and, when relevant, a frame of the video. This is what
	 * actually gets the script to Claude: a full transcript is far too long to prefill into a URL or paste
	 * reliably, so it travels as a file. Claude/ChatGPT get the files attached automatically; other AIs get them
	 * downloaded so the user can drag them in. */
	// The opt-in learning preamble, fetched from the background (one source of truth in learn_core).
	async function learnPreamble(): Promise<string> {
		try {
			return (await chrome.runtime.sendMessage({type: "tfdl_learn_preamble"}))?.text || "";
		} catch {
			return "";
		}
	}

	async function sendToAI(instruction: string, files: Frame[]) {
		instruction = (await learnPreamble()) + instruction;
		const make = AI_URL[ai_provider] ?? null;
		const list = files.slice(0, 5);
		const names = list.map((f) => f.name).join(", ") || "ללא קבצים";
		if (ai_provider === "claude" || ai_provider === "chatgpt") {
			await copy(instruction);
			await chrome.runtime.sendMessage({
				type: "tfdl_ai_files",
				provider: ai_provider,
				prompt: instruction,
				files: list,
			});
			status(
				`✓ נפתח ב${ai_provider === "claude" ? "Claude" : "ChatGPT"} ומצרף שם את הקבצים (${names}). בדקו בצ'אט שהם צורפו ולחצו שלח${
					instruction.length > 6000 ? " — ההוראה הועתקה, הדביקו (Ctrl/⌘+V)" : ""
				}`,
				"ok"
			);
			return;
		}
		// Gemini / Perplexity / copy: can't auto-attach — download the files to drag in, and prefill the instruction.
		for (const f of list) saveImage(f.name, f.b64, f.mime);
		const copied = await copy(instruction);
		if (make) {
			// Gemini's link can't carry a prompt, so it only reaches it through the clipboard.
			const prefill = ai_provider !== "gemini" && instruction.length <= 6000;
			// Open via the background (chrome.tabs), not window.open: the awaits above spend the user gesture, so
			// window.open would be blocked as a popup — which is why Gemini/Perplexity silently did nothing.
			await chrome.runtime.sendMessage({type: "tfdl_open_ai", provider: ai_provider, prompt: instruction});
			status(
				`✓ נפתח בצ'אט${prefill ? "" : copied ? " וההוראה הועתקה — הדביקו (Ctrl/⌘+V)" : ""}. שמרתי בהורדות: ${names} — גררו אותם לחלון הצ'אט. (ל-Claude/ChatGPT הם מצורפים אוטומטית)`,
				"ok"
			);
		} else {
			status(
				`${copied ? "✓ ההוראה הועתקה" : "לא הצלחתי להעתיק"}. שמרתי בהורדות: ${names} — גררו אותם לצ'אט והדביקו את ההוראה`,
				copied ? "ok" : "err"
			);
		}
	}

	let cached: {segments: Segment[]; source: string} | null = null;
	async function transcriptOrExplain(): Promise<string | null> {
		status("מחלץ תמליל…");
		cached ??= await getTranscript();
		if (!cached.segments.length) {
			status(
				"להקלטה הזו אין כתוביות בפנופטו, אז אין תמליל לחלץ. אפשר להוריד את הסרטון ולתמלל אותו ב־NotebookLM.",
				"err"
			);
			return null;
		}
		const words = cached.segments.reduce((n, s) => n + s.text.split(/\s+/).length, 0);
		status(`✓ תמליל מוכן (${cached.source}, ${cached.segments.length} קטעים, ~${words} מילים)`, "ok");
		return `# ${lectureTitle()}\n${location.href}\n\n${transcriptText(cached.segments)}`;
	}

	const isFile = (u: string) => /\.mp4(\?|$)/i.test(u);
	const isHls = (u: string) => /\.m3u8(\?|$)|\.panobf\d+/i.test(u);

	async function download(link: string, name: string) {
		await chrome.runtime.sendMessage({mess_t: "single_download", link, name});
	}

	$("dl_video").addEventListener("click", async () => {
		status("מחפש את קובץ הווידאו…");
		help.classList.remove("show");
		const base = safeName(lectureTitle());
		const delivery = await deliveryInfo();
		const podcast = delivery?.PodcastStreams?.[0]?.StreamUrl ?? "";
		const extra = (delivery?.Streams ?? []).filter((x) => x.StreamUrl && x.StreamUrl !== podcast);
		let started = false;
		// 1) The podcast stream: usually a plain MP4, available even when the download button is off.
		if (podcast && isFile(podcast)) {
			await download(podcast, `${base}.mp4`);
			started = true;
		} else if (!podcast || !isHls(podcast)) {
			// 2) Panopto's podcast download link (works when the lecturer allows downloads)
			const link = `${location.origin}/Panopto/Podcast/Syndication/${id}.mp4`;
			const head = await fetch(link, {method: "HEAD", credentials: "include"}).catch(() => null);
			if (head?.ok) {
				await download(link, `${base}.mp4`);
				started = true;
			}
		}
		// Extra camera / screen views
		const extraFiles = extra.filter((x) => isFile(x.StreamUrl!));
		if (started) {
			status(`⬇ ההורדה התחילה: ${base}.mp4`, "ok");
		} else if (podcast && isHls(podcast)) {
			await copy(podcast);
			status("ההקלטה זמינה רק כזרם (HLS), שהדפדפן לא יכול לשמור כקובץ. העתקתי את הקישור:", "err");
			showHelp(
				'אפשר להוריד אותו עם התוכנה החינמית <b>Panopto-Video-DL</b>: פותחים, מדביקים את הקישור ובוחרים תיקייה.<br><code>github.com/Panopto-Video-DL/Panopto-Video-DL</code><br>או עם ffmpeg:<br><code>ffmpeg -i "LINK" -c copy lecture.mp4</code>'
			);
		} else {
			status("לא נמצא קובץ וידאו להורדה בהקלטה הזו.", "err");
		}
		if (extraFiles.length) {
			if (!help.classList.contains("show")) help.innerHTML = "";
			else help.insertAdjacentHTML("beforeend", "<hr>");
			help.insertAdjacentHTML("beforeend", "<b>תצוגות נוספות בהקלטה (מצלמה / מסך):</b><br>");
			extraFiles.forEach((x, i) => {
				const b = document.createElement("button");
				b.className = "b";
				b.style.margin = "4px 0";
				const label =
					(x.Name ?? "")
						.replace(/-?(\d{8}T\d+Z)+((.)?(\w+))?/g, "")
						.replace(/_/g, " ")
						.trim() || `תצוגה ${i + 2}`;
				b.textContent = `⬇ ${label}`;
				b.addEventListener("click", () => void download(x.StreamUrl!, `${base} - ${safeName(label)}.mp4`));
				help.appendChild(b);
				help.appendChild(document.createElement("br"));
			});
			help.classList.add("show");
		}
	});

	$("dl_txt").addEventListener("click", async () => {
		const text = await transcriptOrExplain();
		if (!text) return;
		saveFile(`${safeName(lectureTitle())} - תמליל.txt`, text);
		showNext("התמליל אצלך. סיכום מסודר של ההרצאה עם AI חוסך את הקריאה של כולו.", presetButton("summary"));
	});

	for (const p of PRESETS) {
		const b = document.createElement("button");
		b.className = "b";
		b.textContent = p.label;
		b.dataset.key = p.key;
		b.addEventListener("click", async () => {
			hideNext();
			const ready = await transcriptOrExplain();
			if (!ready || !cached) return;
			const title = lectureTitle();
			let segs = cached.segments;
			const extra: Frame[] = [];
			let note = "";
			let suffix = "";
			// "Summary up to where I am": if the summary is requested while paused partway through, take the
			// script only up to that moment and add a snapshot of the screen there (the closest we can get to
			// "the video from the beginning to that moment" — the actual video can't be attached to the chat).
			const t = p.key === "summary" ? videoTime() : 0;
			const last = segs.length ? segs[segs.length - 1].start : 0;
			if (t > 15 && last && t < last - 15) {
				segs = segs.filter((s) => s.start <= t);
				suffix = ` עד ${mmss(t).replace(":", "-")}`;
				note = `\n\nהתמליל מצורף עד הרגע ${mmss(t)} בלבד — עד כאן הגעתי בהרצאה. מצורפת גם תמונת מסך מאותו רגע. סכם רק את מה שכוסה עד שם.`;
				const shot = await captureFrames();
				if (shot) extra.push(...shot.frames);
			}
			const body = `# ${title}\n${location.href}\n\n${transcriptText(segs)}`;
			const files = [txtFile(`${safeName(title)} - תמליל${suffix}.txt`, body), ...extra];
			const instruction = `${p.prompt}${RTL_RULES}\n\n(התמליל של ההרצאה "${title}" מצורף כקובץ טקסט${
				extra.length ? ", וגם תמונת מסך מהרגע שבו עצרתי" : ""
			} — בססו את התשובה עליו ולא על ידע כללי.)${note}`;
			await sendToAI(instruction, files);
			// Next: the following preset (summary → study site → cards …), only focused.
			const i = PRESETS.indexOf(p);
			const n = PRESETS[i + 1];
			if (n) showNext(`אחרי שתעבור על התשובה בצ'אט: ${n.label}.`, presetButton(n.key));
		});
		$("presets").appendChild(b);
	}

	$("now").addEventListener("click", async () => {
		status("מצלם את המסך…");
		const t = videoTime();
		const shot = await captureFrames();
		cached ??= await getTranscript();
		const near = cached.segments.filter((s) => Math.abs(s.start - t) <= 90);
		const prompt =
			`זו הקלטה של הרצאה בטכניון ("${lectureTitle()}"). עצרתי ברגע ${mmss(t)}.\n${
				shot
					? "מצורפת תמונת מסך של מה שרואים עכשיו. "
					: "לא הצלחתי לצלם את המסך (ייתכן שהסרטון מוגן) — הסתמך על התמליל. "
			}הסבר לי מה מוצג על המסך עכשיו (נוסחאות, תרשים, קוד או שקף): מה כל חלק אומר, ואם זו דוגמה או תרגיל — פתור והסבר צעד אחר צעד. ` +
			`בסוף תן 2 שאלות קצרות לבדוק שהבנתי, עם תשובות.${
				RTL_RULES
			}${near.length ? `\n\n---\nמה המרצה אומר סביב הרגע הזה:\n${transcriptText(near)}` : ""}`;
		await sendToAI(prompt, shot ? shot.frames : []);
	});

	$("nlm").addEventListener("click", async () => {
		const text = await transcriptOrExplain();
		if (!text) return;
		saveFile(`${safeName(lectureTitle())} - NotebookLM.txt`, text);
		await copy(text);
		const tab = window.open("https://notebooklm.google.com/", "_blank");
		if (tab) tab.opener = null;
		showHelp(
			'<b>ב־NotebookLM:</b><br>1. <b>Create new</b> (מחברת חדשה)<br>2. הוסף מקור: העלה את קובץ ה־txt שהורד, או <b>Copied text</b> והדבק<br>3. בחלונית <b>Studio</b>: <b>Video Overview</b> לסרטון, <b>Audio Overview</b> לפודקאסט, וגם כרטיסיות ובוחן<br><br>יש לך Claude Desktop עם המחבר? בקש מ־Claude: <i>"קח את התמליל מהלשונית וצור ממנו סרטון ב־NotebookLM"</i>.'
		);
	});

	// NotebookLM through Claude Code: download the transcript + copy a ready prompt for Claude Code in the terminal,
	// which builds the notebook and the Video Overview through its NotebookLM MCP connector. (A browser extension can't
	// open a terminal or reach MCP itself.) Kept in sync with notebookLmClaudeCodePrompt() in ai_shared.ts.
	$("nlmcc").addEventListener("click", async () => {
		const text = await transcriptOrExplain();
		if (!text) return;
		const title = lectureTitle();
		const file = `${safeName(title)} - תמליל.txt`;
		saveFile(file, text);
		const prompt = `Use my NotebookLM MCP connector to build study material from a Technion lecture recording.
1. Create a new NotebookLM notebook named "${title}".
2. Add the file "${file}" from my Downloads folder (~/Downloads) as a source. If Chrome renamed it (e.g. "… (1).txt"), use the newest matching file.
3. Wait until the source has finished processing.
4. In Studio, generate a Video Overview in Hebrew for a university student: the main ideas, then the worked examples, step by step.
5. When it is ready, give me the notebook link. Also offer an Audio Overview and flashcards.
If the NotebookLM connector is not set up in Claude Code yet, stop and tell me exactly how to add it — do not upload the file anywhere else.`;
		const ok = await copy(prompt);
		showHelp(
			'<b>NotebookLM דרך Claude Code:</b><br>התמליל ירד להורדות והבקשה הועתקה.<br>1. פתחו את הטרמינל והריצו: <code dir="ltr">cd ~/Downloads &amp;&amp; claude</code><br>2. הדביקו (⌘/Ctrl+V) ולחצו Enter — Claude Code ייצור מחברת ב־NotebookLM, יעלה את התמליל ויבנה סרטון.<br>צריך פעם אחת לחבר את מחבר NotebookLM ל־Claude Code; אם הוא לא מחובר, Claude יסביר איך.'
		);
		status(ok ? "✓ הבקשה ל־Claude Code הועתקה" : "ההעתקה נכשלה — נסו שוב", ok ? "ok" : "err");
	});

	$("lemo").addEventListener("click", async () => {
		const text = await transcriptOrExplain();
		if (!text) return;
		const file = `${safeName(lectureTitle())} - תמליל.txt`;
		saveFile(file, text);
		const prompt = `/lemo-opuscar:lemo-opuscar Make a 60-second explainer film that teaches the main idea of the lecture "${lectureTitle()}". Use the transcript in the file "${file}" (in my Downloads folder) as the only source for the content. Pick a style that suits a university physics/engineering explanation, show a storyboard first, and use Hebrew on-screen text (right-to-left, isolate English terms and numbers so they do not reorder the Hebrew).`;
		await copy(prompt);
		showHelp(
			`<b>סרטון מתקדם (Claude Code + Lemo-Opuscar):</b><br>הורדתי את התמליל והעתקתי בקשה מוכנה.<br>1. התקנה חד־פעמית בטרמינל:<br><code>claude plugin marketplace add lemomo-ai/lemo-opuscar</code><br><code>claude plugin install lemo-opuscar@lemolab</code><br>2. פתח <code>claude</code> בתיקיית ההורדות והדבק את הבקשה.<br>סרטון לוקח בערך 30–60 דקות ודורש Node 20+, ffmpeg 7+ ו־Python 3.11+.`
		);
		status("✓ הבקשה ל־Claude Code הועתקה", "ok");
	});

	(document.body ?? document.documentElement).appendChild(host);
})();
