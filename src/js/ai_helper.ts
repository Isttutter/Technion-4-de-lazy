// One-click "send this page to an AI" button for every Technion site.
// Self-contained content script (no imports) — content scripts are classic scripts.
(async function () {
	if (window.top !== window.self) return;
	if (document.getElementById("tsk-ai-root")) return;

	type ProviderKey = "claude" | "chatgpt" | "gemini" | "perplexity" | "copy";
	type Provider = {name: string; url: ((q: string) => string) | null};

	const MAX_CHARS = 60000;
	const URL_PREFILL_MAX = 6000;

	const PROVIDERS: Record<ProviderKey, Provider> = {
		claude: {
			name: "Claude",
			url: (q) => (q ? `https://claude.ai/new?q=${encodeURIComponent(q)}` : "https://claude.ai/new"),
		},
		chatgpt: {
			name: "ChatGPT",
			url: (q) => (q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : "https://chatgpt.com/"),
		},
		gemini: {name: "Gemini", url: () => "https://gemini.google.com/app"},
		perplexity: {
			name: "Perplexity",
			url: (q) =>
				q ? `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` : "https://www.perplexity.ai/",
		},
		copy: {name: "העתקה בלבד", url: null},
	};

	const PRESETS: [string, string][] = [
		["", "בלי הוראה – רק תוכן הדף"],
		["סכם לי את הדף הזה ותן רשימה של כל מה שאני צריך לעשות (דדליינים, הגשות, בחנים).", "סיכום + משימות"],
		["עזור לי לפתור את התרגיל הזה צעד אחר צעד. תסביר את הדרך, אל תיתן רק תשובה סופית.", "עזרה בתרגיל"],
		["הסבר לי את החומר בפשטות, כאילו אני רואה אותו בפעם הראשונה, ואז תן 3 שאלות תרגול.", "הסבר + תרגול"],
		["רשום כטבלה את כל הדדליינים, המבחנים ותאריכי ההגשה שמופיעים בדף.", "שליפת דדליינים"],
		["Translate this page to English and keep the structure.", "תרגום לאנגלית"],
		[
			`בנה מהתוכן הזה אתר לימוד אינטראקטיבי בקובץ HTML אחד (עברית, RTL): נושאים, נוסחאות עם KaTeX, דוגמאות פתורות ובוחן קצר בסוף.\n\n${__MATH_RULES__}`,
			"בניית אתר לימוד",
		],
		["צור מהתוכן הזה 20 כרטיסיות לחזרה מרווחת ובוחן של 10 שאלות עם פתרונות.", "כרטיסיות ובוחן"],
		["כתוב תסריט לסרטון הסבר של 2–3 דקות על התוכן הזה: סצנות, מה רואים בכל סצנה וטקסט קריינות.", "תסריט לסרטון"],
	];

	const settings = (await chrome.storage.local.get({
		ai_helper: true,
		ai_provider: "claude",
		ai_redact_ids: true,
		ai_preset: "",
		ai_hebrew_rtl: true,
	})) as {
		ai_helper: boolean;
		ai_provider: ProviderKey;
		ai_redact_ids: boolean;
		ai_preset: string;
		ai_hebrew_rtl: boolean;
	};
	const RTL_RULES = `כללי עברית מימין לשמאל (חובה בכל מסמך, אתר או קובץ שתיצור):
- HTML: <html dir="rtl" lang="he"> ו־text-align:right. עטוף כל מונח באנגלית, קוד, מספר או נוסחה בתוך טקסט עברי ב־<bdi> (או unicode-bidi:isolate). בלוקי קוד ונוסחאות מוצגות: direction:ltr.
- Markdown: בראש הקובץ frontmatter עם cssclasses: [hebrew-rtl]. כל שורת טקסט, כותרת או רשימה שמתחילה באנגלית, במספר, ב־\`קוד\` או ב־**מודגש** — פתח בתו RLM (U+200F). בלי RLM בתוך בלוקי קוד וב־frontmatter.
- טבלאות: העמודה הראשונה בצד ימין.
- Word / Google Docs: כיוון פסקה מימין לשמאל.`;
	// Presets that produce a document/site get the RTL rules; translation to English doesn't.
	const needsRtl = (instruction: string) => settings.ai_hebrew_rtl && /[\u0590-\u05FF]/.test(instruction);
	if (!settings.ai_helper) return;
	if (!(settings.ai_provider in PROVIDERS)) settings.ai_provider = "claude";

	/* ---------------- page → markdown-ish text ---------------- */
	const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "CANVAS", "TEMPLATE", "HEAD", "META", "LINK"]);
	const BLOCK =
		/^(P|DIV|SECTION|ARTICLE|LI|UL|OL|TR|DL|DT|DD|BLOCKQUOTE|FORM|FIELDSET|HEADER|FOOTER|NAV|MAIN|ASIDE)$/;
	const txt = (el: Element | null) => (el ? ((el as HTMLElement).innerText ?? el.textContent ?? "") : "");
	const clean = (s: string) => (s || "").replace(/[ \t\u00a0]+/g, " ").trim();

	function isHidden(el: Element): boolean {
		if (el.id === "tsk-ai-root") return true;
		if ((el as HTMLElement).hidden || el.getAttribute("aria-hidden") === "true") return true;
		const view = el.ownerDocument.defaultView;
		if (!view || !el.isConnected) return false;
		const cs = view.getComputedStyle(el);
		return cs.display === "none" || cs.visibility === "hidden";
	}

	function tableToMd(table: HTMLTableElement): string {
		const rows = [...table.rows].map((r) =>
			[...r.cells].map((c) => clean(txt(c)).replace(/\|/g, "\\|").replace(/\n+/g, " "))
		);
		if (!rows.length) return "";
		const w = Math.max(...rows.map((r) => r.length));
		rows.forEach((r) => {
			while (r.length < w) r.push("");
		});
		const line = (r: string[]) => `| ${r.join(" | ")} |`;
		return `\n${[line(rows[0]), line(rows[0].map(() => "---")), ...rows.slice(1).map(line)].join("\n")}\n`;
	}

	function formField(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
		let label = "";
		if (el.id) {
			try {
				label = txt(el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`));
			} catch {
				/* ignore */
			}
		}
		label = clean(
			label || el.getAttribute("aria-label") || (el as HTMLInputElement).placeholder || el.name || "field"
		);
		if (el instanceof HTMLSelectElement) {
			const opts = [...el.options].map((o) => (o.selected ? `**${clean(o.text)}**` : clean(o.text)));
			return `[select: ${label} → ${opts.join(" / ")}]`;
		}
		const type = (el as HTMLInputElement).type;
		if (type === "radio" || type === "checkbox") return (el as HTMLInputElement).checked ? "[x] " : "[ ] ";
		if (["hidden", "submit", "button", "password", "file", "image", "reset"].includes(type)) return "";
		return `[input: ${label} = "${el.value || ""}"]`;
	}

	function walk(node: Node, out: string[]): void {
		if (node.nodeType === Node.TEXT_NODE) {
			out.push(node.textContent ?? "");
			return;
		}
		if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
		if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
			node.childNodes.forEach((c) => walk(c, out));
			return;
		}
		const el = node as HTMLElement;
		const tag = el.tagName;
		// MathJax v2 / WeBWorK keep TeX in <script type="math/tex"> — emit it inline where it appears
		if (tag === "SCRIPT" && /^math\/tex/.test(el.getAttribute("type") ?? "")) {
			out.push(` $${el.textContent ?? ""}$ `);
			return;
		}
		if (SKIP.has(tag) || isHidden(el)) return;

		if (/^H[1-6]$/.test(tag)) {
			out.push(`\n\n${"#".repeat(+tag[1])} ${clean(txt(el))}\n`);
			return;
		}
		if (tag === "TABLE") return void out.push(tableToMd(el as HTMLTableElement));
		if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA")
			return void out.push(formField(el as HTMLInputElement));
		if (tag === "IMG") {
			const alt = (el as HTMLImageElement).alt?.trim();
			if (alt) out.push(`[image: ${alt}]`);
			return;
		}
		if (tag === "BR") return void out.push("\n");
		if (tag === "PRE") return void out.push(`\n\`\`\`\n${txt(el)}\n\`\`\`\n`);
		if (tag === "MATH") {
			const tex = el.getAttribute("alttext") || el.querySelector("annotation")?.textContent;
			if (tex) return void out.push(` $${tex}$ `);
		}
		if (tag === "IFRAME") {
			try {
				const d = (el as HTMLIFrameElement).contentDocument;
				if (d?.body) {
					out.push("\n[embedded frame]\n");
					walk(d.body, out);
					out.push("\n[/embedded frame]\n");
				}
			} catch {
				/* cross-origin */
			}
			return;
		}
		if (tag === "A") {
			const href = (el as HTMLAnchorElement).href;
			const t = clean(txt(el));
			if (href && !href.startsWith("javascript:") && t) return void out.push(`[${t}](${href})`);
		}
		const block = BLOCK.test(tag);
		if (block) out.push("\n");
		if (tag === "LI") out.push("- ");
		el.childNodes.forEach((c) => walk(c, out));
		if (block) out.push("\n");
	}

	const pickRoot = (): HTMLElement =>
		(document.querySelector(
			"#region-main, #page-content main, main, [role='main'], #problemMainForm, .course-content, #content, #main"
		) as HTMLElement) || document.body;

	function extract(useSelection: boolean): string {
		const sel = window.getSelection();
		const out: string[] = [];
		const root = pickRoot();
		if (useSelection && sel && !sel.isCollapsed && sel.toString().trim().length > 20) {
			for (let i = 0; i < sel.rangeCount; i++) walk(sel.getRangeAt(i).cloneContents(), out);
		} else {
			walk(root, out);
		}
		let text = out
			.join("")
			.replace(/[ \t]+\n/g, "\n")
			.replace(/\n{3,}/g, "\n\n")
			.trim();
		if (settings.ai_redact_ids) text = text.replace(/(?<!\d)\d{9}(?!\d)/g, "[ID]");
		return text;
	}

	function buildPrompt(instruction: string, useSelection: boolean): string {
		let body = extract(useSelection);
		let cut = "";
		if (body.length > MAX_CHARS) {
			body = body.slice(0, MAX_CHARS);
			cut = "\n\n[…page truncated…]";
		}
		const site = location.hostname.replace(".technion.ac.il", "");
		return (
			`${
				instruction ? `${instruction.trim()}${needsRtl(instruction) ? `\n\n${RTL_RULES}` : ""}\n\n` : ""
			}Below is content from a Technion website (${site}). Links are kept as [text](url).\n` +
			`**Page:** ${document.title}\n**URL:** ${location.href}\n\n---\n${body}${cut}`
		);
	}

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
	host.id = "tsk-ai-root";
	const root = host.attachShadow({mode: "open"});
	root.innerHTML = `
<style>
:host{all:initial;--a:#0866ff;--ah:#0059e6;--s:#fff;--s2:#f0f2f5;--p:#e4e6eb;--t:#050505;--m:#65676b;--d:#e4e6eb;--soft:#ebf5ff;--at:#0a5ad4;--sh:0 12px 28px rgb(0 0 0/20%),0 2px 4px rgb(0 0 0/10%)}
@media (prefers-color-scheme:dark){:host{--a:#1f6feb;--ah:#1a5fcc;--s:#242526;--s2:#3a3b3c;--p:#4e4f50;--t:#e4e6eb;--m:#b0b3b8;--d:#3e4042;--soft:#263951;--at:#6aa8ff;--sh:0 12px 28px rgb(0 0 0/50%),0 2px 4px rgb(0 0 0/30%)}}
*{box-sizing:border-box;font-family:"Segoe UI Historic","Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif}
.wrap{position:fixed;bottom:16px;left:16px;z-index:2147483646;direction:rtl}
.main{display:flex;align-items:center;gap:2px;border-radius:999px;overflow:hidden;background:var(--a);box-shadow:var(--sh);padding:2px}
.main button{border:0;background:transparent;color:#fff;font-weight:600;font-size:15px;cursor:pointer;padding:8px 14px;border-radius:999px;transition:background .1s}
.main button:hover{background:rgb(255 255 255/16%)}
.main button:focus-visible{outline:3px solid #fff;outline-offset:-4px}
:focus-visible{outline:3px solid var(--a);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
.main .side{padding:8px 10px;font-size:12px}
.main.ok{background:#15803d}.main.err{background:#c4122f}
.panel{display:none;position:absolute;bottom:52px;left:0;width:320px;background:var(--s);color:var(--t);border-radius:8px;box-shadow:var(--sh);padding:12px;font-size:14px}
.panel.open{display:block}
.row{margin-bottom:12px}
.lbl{font-weight:700;margin-bottom:6px;display:block;font-size:15px}
.ais{display:flex;flex-wrap:wrap;gap:6px}
.ais button{border:0;background:var(--p);border-radius:999px;padding:6px 12px;cursor:pointer;font-size:13px;font-weight:600;color:var(--t)}
.ais button:hover{filter:brightness(.96)}
.ais button.sel{background:var(--soft);color:var(--at)}
select,textarea{width:100%;font-size:14px;border:1px solid var(--d);border-radius:6px;padding:8px;background:var(--s);color:var(--t)}
select:focus,textarea:focus{outline:none;border-color:var(--a);box-shadow:0 0 0 2px color-mix(in srgb,var(--a) 25%,transparent)}
textarea{height:64px;resize:vertical}
label.chk{display:flex;gap:8px;align-items:center;margin:6px 0;cursor:pointer}
input[type=checkbox]{accent-color:var(--a);width:16px;height:16px}
.go{width:100%;padding:9px;border:0;border-radius:6px;color:#fff;font-size:15px;font-weight:600;cursor:pointer;background:var(--a)}
.go:hover{background:var(--ah)}
.share{width:100%;margin-top:8px;padding:9px;border-radius:6px;border:0;background:var(--p);color:var(--t);font-size:15px;font-weight:600;cursor:pointer}
.share:hover{filter:brightness(.96)}
.hint{color:var(--m);font-size:12px;margin-top:10px}
</style>
<div class="wrap">
 <div class="panel" id="panel" role="group" aria-label="אפשרויות שליחה ל־AI">
  <div class="row"><span class="lbl" id="ais_lbl">לשלוח אל</span><div class="ais" id="ais" role="group" aria-labelledby="ais_lbl"></div></div>
  <div class="row"><span class="lbl">הוראה מהירה</span><select id="preset" aria-label="הוראה מהירה"></select></div>
  <div class="row"><textarea id="custom" aria-label="שאלה משלך" placeholder="…או כתוב שאלה משלך (לא חובה)"></textarea></div>
  <div class="row">
   <label class="chk"><input type="checkbox" id="selOnly" checked> רק הטקסט המסומן (אם יש)</label>
   <label class="chk"><input type="checkbox" id="redact"> הסתרת מספרי זהות (9 ספרות)</label>
  </div>
  <button class="go" id="go">שלח</button>
  <button class="share" id="share">🤖 תן ל־Claude לשלוט בלשונית הזו</button>
  <div class="hint">קיצור מקלדת: Alt+A · אפשר לכבות את הכפתור בהגדרות התוסף</div>
 </div>
 <div class="main" id="main"><button id="send"></button><button class="side" id="caret" title="אפשרויות" aria-label="אפשרויות" aria-expanded="false" aria-controls="panel">▾</button><button class="side" id="hide" title="הסתר עד רענון" aria-label="הסתר עד רענון">✕</button></div>
</div>`;

	const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
	const panel = $("panel"),
		sendBtn = $<HTMLButtonElement>("send"),
		mainBar = $("main"),
		preset = $<HTMLSelectElement>("preset"),
		custom = $<HTMLTextAreaElement>("custom"),
		selOnly = $<HTMLInputElement>("selOnly"),
		redact = $<HTMLInputElement>("redact");

	for (const [v, t] of PRESETS) preset.add(new Option(t, v));
	preset.value = settings.ai_preset;
	redact.checked = settings.ai_redact_ids;

	let flashing = false;
	function paint() {
		const p = PROVIDERS[settings.ai_provider];
		if (!flashing) sendBtn.textContent = settings.ai_provider === "copy" ? "📋 העתק לבינה" : `✨ שאל את ${p.name}`;
		root.querySelectorAll<HTMLButtonElement>(".ais button").forEach((b) => {
			const on = b.dataset.k === settings.ai_provider;
			b.classList.toggle("sel", on);
			b.setAttribute("aria-pressed", String(on));
		});
	}
	(Object.keys(PROVIDERS) as ProviderKey[]).forEach((k) => {
		const b = document.createElement("button");
		b.textContent = PROVIDERS[k].name;
		b.dataset.k = k;
		b.addEventListener("click", () => {
			settings.ai_provider = k;
			void chrome.storage.local.set({ai_provider: k});
			paint();
		});
		$("ais").appendChild(b);
	});

	const caret = $("caret");
	const setOpen = (open: boolean) => {
		panel.classList.toggle("open", open);
		caret.setAttribute("aria-expanded", String(open));
	};
	caret.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
	// Escape closes the options and puts the keyboard back on the ▾ button.
	root.addEventListener("keydown", (e) => {
		if ((e as KeyboardEvent).key === "Escape" && panel.classList.contains("open")) {
			setOpen(false);
			caret.focus();
		}
	});
	$("share").addEventListener("click", async () => {
		setOpen(false);
		const r = (await chrome.runtime.sendMessage({type: "tfdl_share"})) as {ok: boolean; error?: string} | undefined;
		if (r?.ok) flash("🤖 הלשונית שותפה עם Claude");
		else flash(`⚠️ ${r?.error ?? "השיתוף נכשל"}`, false);
	});
	$("hide").addEventListener("click", () => host.remove());
	preset.addEventListener("change", () => {
		settings.ai_preset = preset.value;
		void chrome.storage.local.set({ai_preset: preset.value});
	});
	redact.addEventListener("change", () => {
		settings.ai_redact_ids = redact.checked;
		void chrome.storage.local.set({ai_redact_ids: redact.checked});
	});
	// keep the page's text selection when clicking the button
	host.addEventListener("mousedown", (e) => {
		const t = (e.composedPath()[0] as HTMLElement).tagName;
		if (!["TEXTAREA", "SELECT", "OPTION", "INPUT"].includes(t)) e.preventDefault();
	});

	function flash(msg: string, ok = true) {
		flashing = true;
		sendBtn.textContent = msg;
		mainBar.classList.add(ok ? "ok" : "err");
		setTimeout(() => {
			flashing = false;
			mainBar.classList.remove("ok", "err");
			paint();
		}, 1800);
	}

	/* ---------- a picture of the video right now ---------- */
	type Frame = {name: string; mime: string; b64: string};
	// UTF-8 → base64 (btoa alone throws on Hebrew), chunked so a long page doesn't overflow the call stack.
	function b64utf8(s: string): string {
		const bytes = new TextEncoder().encode(s);
		let bin = "";
		for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		return btoa(bin);
	}
	const mmss = (s: number) =>
		`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
	/** JPEG frames of the visible videos (Panopto shows screen + camera; the bigger one first). Null when the
	 * browser forbids reading the picture (a video from another site without permission). */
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
				// Skip an all-black (protected) frame so the visible-tab fallback runs.
				try {
					const px = ctx.getImageData(0, 0, c.width, c.height).data;
					let max = 0;
					for (let q = 0; q < px.length; q += 4 * 997) max = Math.max(max, px[q], px[q + 1], px[q + 2]);
					if (max < 10) continue;
				} catch {
					/* keep it */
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

	async function learnPreamble(): Promise<string> {
		try {
			return (await chrome.runtime.sendMessage({type: "tfdl_learn_preamble"}))?.text || "";
		} catch {
			return "";
		}
	}

	async function run() {
		const instruction = custom.value.trim() || settings.ai_preset;
		const prompt = (await learnPreamble()) + buildPrompt(instruction, selOnly.checked);
		const p = PROVIDERS[settings.ai_provider];
		setOpen(false);
		// Gemini's link can't carry a prompt, so it always goes through the clipboard.
		const prefill = !!p.url && settings.ai_provider !== "gemini" && prompt.length <= URL_PREFILL_MAX;
		// On a page with a video (Panopto, Zoom recordings…), send a picture of the current moment along with the text.
		const hasVideo = Array.from(document.querySelectorAll("video")).some((v) => v.videoWidth > 0);
		if (hasVideo) {
			const shot = await captureFrames();
			if (shot && (settings.ai_provider === "claude" || settings.ai_provider === "chatgpt")) {
				const full = `${prompt}\n\n[מצורפת תמונה של מה שרואים בסרטון ברגע ${mmss(shot.time)}.]`;
				await copy(full);
				await chrome.runtime.sendMessage({
					type: "tfdl_ai_files",
					provider: settings.ai_provider,
					prompt: full,
					files: shot.frames,
				});
				flash(`✅ נפתח ב־${p.name} עם תמונה מהסרטון`);
				return;
			}
			// Gemini / Perplexity / copy can't auto-attach: save the picture so the user can drag it in.
			if (shot) {
				for (const f of shot.frames) saveImage(f.name, f.b64, f.mime);
				const copied2 = await copy(prompt);
				if (p.url) {
					// Background opens the tab (chrome.tabs): after the awaits above, window.open is popup-blocked.
					await chrome.runtime.sendMessage({type: "tfdl_open_ai", provider: settings.ai_provider, prompt});
				}
				flash(
					p.url
						? `✅ נפתח ב־${p.name} — תמונה מהסרטון נשמרה בהורדות, גררו אותה לצ'אט`
						: `✅ ${copied2 ? "הועתק" : "לא הועתק"} — תמונה נשמרה בהורדות`
				);
				return;
			}
		}
		// Long page content overflows the chat URL and would otherwise only reach the clipboard. For Claude/ChatGPT,
		// attach it as a .txt file so one click delivers it (same bridge the video frame uses above).
		if (!prefill && (settings.ai_provider === "claude" || settings.ai_provider === "chatgpt")) {
			const site = location.hostname.replace(".technion.ac.il", "");
			const shortInstr =
				`${instruction.trim() ? `${instruction.trim()}${needsRtl(instruction) ? `\n\n${RTL_RULES}` : ""}\n\n` : ""}` +
				`תוכן הדף "${document.title}" מצורף כקובץ טקסט — בססו את התשובה עליו.`;
			const fileText =
				`Content from a Technion website (${site}). Links are [text](url).\n` +
				`Page: ${document.title}\nURL: ${location.href}\n\n---\n${extract(selOnly.checked)}`;
			await copy(shortInstr);
			const fname = `${
				(document.title || "דף")
					.replace(/[\\/:*?"<>|]+/g, " ")
					.trim()
					.slice(0, 80) || "דף"
			}.txt`;
			await chrome.runtime.sendMessage({
				type: "tfdl_ai_files",
				provider: settings.ai_provider,
				prompt: shortInstr,
				files: [{name: fname, mime: "text/plain;charset=utf-8", b64: b64utf8(fileText)}],
			});
			flash(`✅ נפתח ב־${p.name} עם תוכן הדף כקובץ`);
			return;
		}
		// Copy first (for the long/Gemini case that pastes), then let the background open the tab. window.open here
		// was blocked as a popup once the clipboard await had spent the user gesture — the cause of Gemini/Perplexity
		// "doing nothing" on click.
		const copied = await copy(prompt);
		if (!p.url) {
			flash(copied ? `✅ הועתק (${Math.round(prompt.length / 1000)}k תווים)` : "⚠️ ההעתקה נכשלה", copied);
			return;
		}
		if (!prefill && !copied) {
			flash("⚠️ ההעתקה נכשלה – נסה שוב", false);
			return;
		}
		await chrome.runtime.sendMessage({type: "tfdl_open_ai", provider: settings.ai_provider, prompt});
		flash(prefill ? `✅ נפתח ב־${p.name}` : `✅ הועתק! הדבק (Ctrl+V) ב־${p.name}`);
	}

	sendBtn.addEventListener("click", () => void run());
	$("go").addEventListener("click", () => void run());
	document.addEventListener(
		"keydown",
		(e) => {
			if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === "KeyA") {
				e.preventDefault();
				void run();
			}
		},
		true
	);
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area !== "local") return;
		if (changes.ai_helper && changes.ai_helper.newValue === false) host.remove();
		if (changes.ai_provider) {
			const next = changes.ai_provider.newValue as ProviderKey;
			settings.ai_provider = next in PROVIDERS ? next : "claude";
			paint();
		}
	});

	paint();
	(document.body ?? document.documentElement).appendChild(host);
})();
