// "Let Claude control this tab" — page half. Self-contained content script (no imports).
// Runs commands sent by ai_bridge.ts for the one tab the user shared, shows a banner with a Stop button and asks the
// user before any risky action (submit / send / upload / finish / delete).
(function () {
	if (window.top !== window.self) return;
	if ((window as unknown as {__tfdlControl?: boolean}).__tfdlControl) return;
	(window as unknown as {__tfdlControl?: boolean}).__tfdlControl = true;

	type Status = "off" | "connecting" | "connected" | "no_token" | "bad_token" | "waiting";
	type Reply = {ok: boolean; result?: unknown; error?: string};

	const RISKY =
		/(submit|send|upload|finish|delete|remove|confirm|post|pay|הגש|הגשה|הגשת|שלח|שליחה|העלא|העלה|סיים|סיום|מחק|מחיקה|הסר|אשר|אישור|פרסם)/i;
	const INTERACTIVE =
		"a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=option], [contenteditable=''], [contenteditable=true], [onclick]";

	let refMap = new Map<number, HTMLElement>();
	let shared = false;
	let status: Status = "off";

	/* ---------------- banner (shadow DOM) ---------------- */
	const host = document.createElement("div");
	host.id = "tfdl-control-root";
	const root = host.attachShadow({mode: "open"});
	root.innerHTML = `
<style>
:host{all:initial;--a:#0866ff;--ah:#0059e6;--s:#fff;--s2:#f0f2f5;--p:#e4e6eb;--t:#050505;--m:#65676b;--d:#e4e6eb;--soft:#ebf5ff;--at:#0a5ad4;--sh:0 12px 28px rgb(0 0 0/20%),0 2px 4px rgb(0 0 0/10%)}
@media (prefers-color-scheme:dark){:host{--a:#1f6feb;--ah:#1a5fcc;--s:#242526;--s2:#3a3b3c;--p:#4e4f50;--t:#e4e6eb;--m:#b0b3b8;--d:#3e4042;--soft:#263951;--at:#6aa8ff;--sh:0 12px 28px rgb(0 0 0/50%),0 2px 4px rgb(0 0 0/30%)}}
*{box-sizing:border-box;font-family:"Segoe UI Historic","Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif}
.bar{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:10px;
 padding:6px 6px 6px 14px;border-radius:999px;color:var(--t);font-size:14px;font-weight:600;direction:rtl;
 background:var(--s);box-shadow:var(--sh);max-width:92vw;border:2px solid var(--a)}
.dot{width:10px;height:10px;border-radius:50%;background:#f7b928;flex:none}
.bar.connected .dot{background:#31a24c;box-shadow:0 0 0 4px rgb(49 162 76/25%);animation:p 1.6s infinite}
.bar.problem{border-color:#f7b928}
@keyframes p{50%{box-shadow:0 0 0 7px rgb(49 162 76/0%)}}
.msg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.act{font-weight:400;color:var(--m);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:30vw}
button{border:0;border-radius:6px;padding:7px 14px;font-weight:600;font-size:14px;cursor:pointer}
.stop{background:#c4122f;color:#fff;border-radius:999px}
.stop:hover{background:#a50f28}
:focus-visible{outline:3px solid var(--a);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
.ov{position:fixed;inset:0;z-index:2147483647;background:rgb(244 244 244/80%);display:none;align-items:center;justify-content:center}
@media (prefers-color-scheme:dark){.ov{background:rgb(0 0 0/60%)}}
.ov.open{display:flex}
.card{background:var(--s);color:var(--t);border-radius:8px;width:min(500px,92vw);direction:rtl;box-shadow:var(--sh);overflow:hidden}
.card h3{margin:0;padding:16px;font-size:20px;font-weight:700;text-align:center;border-bottom:1px solid var(--d)}
.card p{margin:0;padding:16px;line-height:1.5;font-size:15px}
.row{display:flex;gap:8px;justify-content:flex-start;padding:0 16px 16px}
.allow{background:var(--a);color:#fff;flex:1}.allow:hover{background:var(--ah)}
.deny{background:var(--p);color:var(--t);flex:1}
.hl{position:fixed;z-index:2147483646;pointer-events:none;border:3px solid var(--a);border-radius:8px;
 box-shadow:0 0 0 4px color-mix(in srgb,var(--a) 25%,transparent);transition:all .15s;display:none}
</style>
<div class="bar" id="bar" style="display:none">
 <span class="dot"></span><span class="msg" id="msg"></span><span class="act" id="act"></span>
 <button class="stop" id="stop">עצור</button>
</div>
<div class="hl" id="hl"></div>
<div class="ov" id="ov"><div class="card" role="alertdialog" aria-modal="true" aria-labelledby="ask_h" aria-describedby="ask">
 <h3 id="ask_h">🤖 Claude מבקש לבצע פעולה</h3>
 <p id="ask"></p>
 <div class="row"><button class="allow" id="allow">מאשר</button><button class="deny" id="deny">לא</button></div>
</div></div>`;
	const $ = (id: string) => root.getElementById(id) as HTMLElement;
	const bar = $("bar"),
		msgEl = $("msg"),
		actEl = $("act"),
		hl = $("hl");

	const STATUS_TEXT: Record<Status, string> = {
		off: "",
		connecting: "🤖 מתחבר ל־Claude…",
		waiting: "🤖 ממתין ל־Claude Desktop (פתח אותו)",
		connected: "🤖 Claude שולט בלשונית הזו",
		no_token: "🤖 חסר קוד חיבור – הגדרות התוסף",
		bad_token: "🤖 קוד החיבור לא תואם ל־Claude Desktop",
	};

	function render() {
		bar.style.display = shared ? "flex" : "none";
		bar.classList.toggle("connected", status === "connected");
		bar.classList.toggle("problem", status === "no_token" || status === "bad_token");
		msgEl.textContent = STATUS_TEXT[status] ?? "";
		if (!shared) hl.style.display = "none";
		if (shared && !host.isConnected) document.documentElement.appendChild(host);
	}

	$("stop").addEventListener("click", () => {
		shared = false;
		render();
		void chrome.runtime.sendMessage({type: "tfdl_stop"});
	});

	function showAction(text: string, el?: HTMLElement) {
		actEl.textContent = text ? `· ${text}` : "";
		if (el) {
			const r = el.getBoundingClientRect();
			Object.assign(hl.style, {
				display: "block",
				left: `${r.left - 4}px`,
				top: `${r.top - 4}px`,
				width: `${r.width + 8}px`,
				height: `${r.height + 8}px`,
			});
			setTimeout(() => (hl.style.display = "none"), 1200);
		}
	}

	function confirmWithUser(question: string): Promise<boolean> {
		return new Promise((resolve) => {
			const ov = $("ov");
			$("ask").textContent = question;
			const before = document.activeElement as HTMLElement | null;
			ov.classList.add("open");
			// Keyboard lands on "No" (the safe choice); Escape also says no; Tab stays inside the two buttons.
			$("deny").focus();
			ov.onkeydown = (e) => {
				if (e.key === "Escape") done(false);
				else if (e.key === "Tab") {
					e.preventDefault();
					($(root.activeElement?.id === "deny" ? "allow" : "deny") as HTMLButtonElement).focus();
				}
			};
			const done = (v: boolean) => {
				ov.classList.remove("open");
				clearTimeout(timer);
				$("allow").onclick = null;
				$("deny").onclick = null;
				ov.onkeydown = null;
				before?.focus?.({preventScroll: true});
				resolve(v);
			};
			const timer = setTimeout(() => done(false), 120000);
			$("allow").onclick = () => done(true);
			$("deny").onclick = () => done(false);
		});
	}

	/* ---------------- reading the page ---------------- */
	const clean = (s: string) => (s || "").replace(/[ \t\u00a0]+/g, " ").trim();
	const txt = (el: Element | null) => (el ? ((el as HTMLElement).innerText ?? el.textContent ?? "") : "");

	function visible(el: HTMLElement): boolean {
		if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
		const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
		if (cs && (cs.display === "none" || cs.visibility === "hidden")) return false;
		return true;
	}

	function labelOf(el: HTMLElement): string {
		const doc = el.ownerDocument;
		let label = el.getAttribute("aria-label") || "";
		if (!label && el.id) {
			try {
				label = txt(doc.querySelector(`label[for="${CSS.escape(el.id)}"]`));
			} catch {
				/* ignore */
			}
		}
		if (!label) label = txt(el.closest("label"));
		if (!label) label = (el as HTMLInputElement).placeholder || el.title || (el as HTMLInputElement).name || "";
		if (!label && el.tagName === "IMG") label = (el as HTMLImageElement).alt;
		if (!label) label = (el.querySelector("img") as HTMLImageElement | null)?.alt ?? "";
		return clean(label).slice(0, 120);
	}

	function describe(el: HTMLElement, n: number): string {
		const tag = el.tagName;
		const role = el.getAttribute("role");
		const text = clean(txt(el)).slice(0, 120);
		if (tag === "A") return `[#${n} link "${text || labelOf(el)}" → ${(el as HTMLAnchorElement).href}]`;
		if (tag === "SELECT") {
			const s = el as HTMLSelectElement;
			const opts = [...s.options].slice(0, 40).map((o) => (o.selected ? `*${clean(o.text)}*` : clean(o.text)));
			return `[#${n} select "${labelOf(el)}" options: ${opts.join(" / ")}${s.options.length > 40 ? " / …" : ""}]`;
		}
		if (tag === "TEXTAREA")
			return `[#${n} textarea "${labelOf(el)}" = "${clean((el as HTMLTextAreaElement).value).slice(0, 300)}"]`;
		if (tag === "INPUT") {
			const i = el as HTMLInputElement;
			const type = i.type;
			if (type === "checkbox" || type === "radio")
				return `[#${n} ${type} "${labelOf(el)}" ${i.checked ? "checked" : "unchecked"}]`;
			if (["submit", "button", "reset", "image"].includes(type))
				return `[#${n} button "${i.value || labelOf(el)}"]`;
			if (type === "file") return `[#${n} file-upload "${labelOf(el)}" (cannot be used by Claude)]`;
			if (type === "password") return `[#${n} password "${labelOf(el)}" (not available to Claude)]`;
			return `[#${n} textbox(${type}) "${labelOf(el)}" = "${clean(i.value).slice(0, 200)}"]`;
		}
		if (el.isContentEditable) return `[#${n} rich-text-editor "${labelOf(el)}" = "${text.slice(0, 300)}"]`;
		if (role === "checkbox" || role === "radio")
			return `[#${n} ${role} "${text || labelOf(el)}" ${el.getAttribute("aria-checked") === "true" ? "checked" : "unchecked"}]`;
		return `[#${n} ${role || (tag === "SUMMARY" ? "expander" : "button")} "${text || labelOf(el)}"]`;
	}

	function readPage(maxChars: number): string {
		refMap = new Map();
		let counter = 0;
		const out: string[] = [];
		const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "CANVAS", "TEMPLATE", "HEAD"]);
		const BLOCK =
			/^(P|DIV|SECTION|ARTICLE|LI|UL|OL|TR|DL|DT|DD|BLOCKQUOTE|FORM|FIELDSET|HEADER|FOOTER|NAV|MAIN|ASIDE|TABLE|H[1-6])$/;

		const walk = (node: Node) => {
			if (node.nodeType === Node.TEXT_NODE) {
				out.push(node.textContent ?? "");
				return;
			}
			if (node.nodeType !== Node.ELEMENT_NODE) return;
			const el = node as HTMLElement;
			const tag = el.tagName;
			if (el.id === "tfdl-control-root" || el.id === "tsk-ai-root") return;
			if (tag === "SCRIPT" && /^math\/tex/.test(el.getAttribute("type") ?? "")) {
				out.push(` $${el.textContent ?? ""}$ `);
				return;
			}
			if (SKIP.has(tag) || !visible(el)) return;
			if (tag === "IFRAME") {
				try {
					const d = (el as HTMLIFrameElement).contentDocument;
					if (d?.body) {
						out.push("\n[frame]\n");
						walk(d.body);
						out.push("\n[/frame]\n");
					}
				} catch {
					/* cross-origin frame */
				}
				return;
			}
			if (el.matches(INTERACTIVE) || el.isContentEditable) {
				// don't number every element inside a rich-text editor
				if (!(el.isContentEditable && el.parentElement?.isContentEditable)) {
					counter++;
					refMap.set(counter, el);
					out.push(` ${describe(el, counter)} `);
					if (tag !== "LABEL") return;
				}
			}
			if (/^H[1-6]$/.test(tag)) out.push(`\n\n${"#".repeat(+tag[1])} `);
			else if (BLOCK.test(tag)) out.push("\n");
			if (tag === "LI") out.push("- ");
			if (tag === "TD" || tag === "TH") out.push(" | ");
			if (tag === "BR") out.push("\n");
			el.childNodes.forEach(walk);
			if (BLOCK.test(tag)) out.push("\n");
		};

		walk(document.body);
		let text = out
			.join("")
			.replace(/[ \t]+\n/g, "\n")
			.replace(/[ \t]{2,}/g, " ")
			.replace(/\n{3,}/g, "\n\n")
			.trim();
		const header = `Page: ${document.title}\nURL: ${location.href}\nScroll: ${Math.round(window.scrollY)} / ${Math.max(0, document.documentElement.scrollHeight - innerHeight)} px\n\n`;
		if (text.length > maxChars)
			text = `${text.slice(0, maxChars)}\n\n[… truncated — ${text.length - maxChars} more characters]`;
		return header + text;
	}

	/* ---------------- acting ---------------- */
	function getRef(n: unknown): HTMLElement {
		const el = refMap.get(Number(n));
		if (!el || !el.isConnected) throw new Error(`Element #${n} is no longer on the page. Call read_page again.`);
		return el;
	}

	function riskyText(el: HTMLElement): string | null {
		const form = (el as HTMLButtonElement).form ?? el.closest("form");
		const words = [
			txt(el),
			(el as HTMLInputElement).value,
			el.getAttribute("aria-label"),
			el.title,
			el.getAttribute("name"),
			el.id,
		]
			.filter(Boolean)
			.join(" ");
		const isSubmit =
			(el.tagName === "BUTTON" && ((el as HTMLButtonElement).type || "submit") === "submit" && !!form) ||
			(el.tagName === "INPUT" && (el as HTMLInputElement).type === "submit");
		const shown =
			clean(txt(el) || (el as HTMLInputElement).value || el.getAttribute("aria-label") || el.title || "").slice(
				0,
				80
			) || "שליחה";
		if (RISKY.test(words) || (isSubmit && form && RISKY.test(`${form.action} ${form.id} ${form.name}`)))
			return shown;
		if (el.tagName === "A" && /logout|התנתק/i.test(`${words} ${(el as HTMLAnchorElement).href}`)) return "התנתקות";
		return null;
	}

	function fire(el: HTMLElement, type: string) {
		const Ctor = type.startsWith("pointer") ? PointerEvent : MouseEvent;
		el.dispatchEvent(new Ctor(type, {bubbles: true, cancelable: true, composed: true, view: window}));
	}

	function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
		const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
		Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
		el.dispatchEvent(new Event("input", {bubbles: true}));
		el.dispatchEvent(new Event("change", {bubbles: true}));
	}

	type PanoptoDelivery = {
		SessionName?: string;
		PodcastStreams?: {StreamUrl?: string}[];
		AvailableCaptions?: {Language: number}[];
		AvailableLanguages?: number[];
		Timestamps?: {Caption?: string; Time?: number}[];
	};

	function panoptoId(): {key: string; id: string} {
		const p = new URL(location.href).searchParams;
		const id = p.get("id") ?? p.get("tid");
		if (!location.hostname.endsWith("panopto.eu") || !id)
			throw new Error(
				"The shared tab is not a Panopto lecture page (Viewer.aspx?id=…). Open the recording first."
			);
		return {key: p.has("id") ? "deliveryId" : "tid", id};
	}

	async function panoptoPost(extra: Record<string, string>): Promise<unknown> {
		const {key, id} = panoptoId();
		const r = await fetch("/Panopto/Pages/Viewer/DeliveryInfo.aspx", {
			method: "POST",
			credentials: "include",
			headers: {accept: "application/json", "content-type": "application/x-www-form-urlencoded;charset=UTF-8"},
			body: new URLSearchParams({[key]: id, ...extra, responseType: "json"}),
		});
		if (!r.ok) throw new Error(`Panopto answered HTTP ${r.status}`);
		return r.json();
	}

	async function panoptoDelivery(): Promise<PanoptoDelivery> {
		const data = (await panoptoPost({isEmbed: "true"}).catch(() => ({}))) as {Delivery?: PanoptoDelivery};
		return data.Delivery ?? {};
	}

	// Strip inline caption tags (<c>, <i>, inline timestamps, <br>) and decode HTML entities so Hebrew captions
	// don't come through littered with "<" and "&" markup. (Mirrors caption_clean.ts; content scripts can't import.)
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
			.replace(/&#(\d+);/g, (_, dd) => capCp(parseInt(dd, 10)))
			.replace(/&([a-z0-9#]+);/gi, (m, n) => CAP_NAMED[n.toLowerCase()] ?? m);
	const cleanCaption = (s: string | undefined | null) =>
		s
			? capDecode(capDecode(s.replace(/<[^>]*>/g, " ")))
					.replace(/[ \t\u00a0]+/g, " ")
					.trim()
			: "";

	async function lectureTranscript(): Promise<string> {
		const {id} = panoptoId();
		const d = await panoptoDelivery();
		const title = d.SessionName || document.title;
		const mmss = (s: number) =>
			`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
		const head = (src: string) => `Lecture: ${title}\nURL: ${location.href}\nSource: ${src}\n\n`;
		for (const c of d.AvailableCaptions ?? []) {
			const rows = (await panoptoPost({getCaptions: "true", language: String(c.Language)}).catch(() => [])) as {
				Caption?: string;
				Time?: number;
			}[];
			const lines = (Array.isArray(rows) ? rows : [])
				.map((x) => ({t: x.Time ?? 0, c: cleanCaption(x.Caption)}))
				.filter((x) => x.c)
				.map((x) => `[${mmss(x.t)}] ${x.c}`);
			if (lines.length) return head("Panopto captions") + lines.join("\n");
		}
		for (const lang of [0, ...(d.AvailableLanguages ?? []).filter((l) => l !== 0)]) {
			const r = await fetch(`/Panopto/Pages/Transcription/GenerateSRT.ashx?id=${id}&language=${lang}`, {
				credentials: "include",
			}).catch(() => null);
			if (!r?.ok) continue;
			const lines: string[] = [];
			for (const block of (await r.text()).replace(/\r/g, "").split(/\n\n+/)) {
				const rows = block.split("\n");
				const ti = rows.findIndex((x) => x.includes("-->"));
				const m = ti >= 0 ? rows[ti].match(/(\d+):(\d+):(\d+)/) : null;
				const text = ti >= 0 ? cleanCaption(rows.slice(ti + 1).join(" ")) : "";
				if (m && text) lines.push(`[${mmss(+m[1] * 3600 + +m[2] * 60 + +m[3])}] ${text}`);
			}
			if (lines.length) return head("Panopto captions") + lines.join("\n");
		}
		const ts = (d.Timestamps ?? []).map((t) => ({t: t.Time ?? 0, c: cleanCaption(t.Caption)})).filter((t) => t.c);
		if (ts.length)
			return (
				head("slide text only (this recording has no captions)") +
				ts.map((t) => `[${mmss(t.t)}] ${t.c}`).join("\n")
			);
		throw new Error("This recording has no captions in Panopto, so there is no transcript to extract.");
	}

	async function lectureVideoUrl(): Promise<{url: string; kind: "mp4" | "hls" | "syndication"; title: string}> {
		const {id} = panoptoId();
		const d = await panoptoDelivery();
		const podcast = d.PodcastStreams?.[0]?.StreamUrl ?? "";
		const title = d.SessionName || document.title;
		if (/\.mp4(\?|$)/i.test(podcast)) return {url: podcast, kind: "mp4", title};
		if (/\.m3u8(\?|$)|\.panobf\d+/i.test(podcast)) return {url: podcast, kind: "hls", title};
		return {url: `${location.origin}/Panopto/Podcast/Syndication/${id}.mp4`, kind: "syndication", title};
	}

	async function run(cmd: string, args: Record<string, unknown>): Promise<Reply> {
		switch (cmd) {
			case "lecture_transcript":
				showAction("מחלץ תמליל");
				return {ok: true, result: await lectureTranscript()};
			case "lecture_video_url":
				return {ok: true, result: await lectureVideoUrl()};

			case "read_page":
				return {ok: true, result: readPage(Number(args.max_chars) || 40000)};

			case "click": {
				const el = getRef(args.ref);
				el.scrollIntoView({block: "center", inline: "nearest"});
				const risk = riskyText(el);
				showAction(`לוחץ על "${clean(txt(el) || labelOf(el)).slice(0, 40)}"`, el);
				if (risk && !(await confirmWithUser(`ללחוץ על "${risk}"? זו פעולה שעלולה להגיש, לשלוח או למחוק משהו.`)))
					return {ok: false, error: "The user declined this action. Ask them before trying again."};
				if ((el as HTMLInputElement).type === "file")
					return {ok: false, error: "File uploads must be done by the user."};
				el.focus({preventScroll: true});
				fire(el, "pointerdown");
				fire(el, "mousedown");
				fire(el, "pointerup");
				fire(el, "mouseup");
				el.click();
				return {ok: true, result: `Clicked #${args.ref}.`};
			}

			case "type_text": {
				const el = getRef(args.ref);
				const text = String(args.text ?? "");
				if ((el as HTMLInputElement).type === "password")
					return {ok: false, error: "Typing into password fields is not allowed. Ask the user to do it."};
				el.scrollIntoView({block: "center"});
				showAction("מקליד…", el);
				el.focus({preventScroll: true});
				if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
					setNativeValue(el, args.append ? el.value + text : text);
				} else if (el.isContentEditable) {
					if (!args.append) el.textContent = "";
					if (!el.ownerDocument.execCommand("insertText", false, text)) el.append(text);
					el.dispatchEvent(new Event("input", {bubbles: true}));
				} else return {ok: false, error: `Element #${args.ref} is not a text field.`};
				if (args.press_enter) {
					const opts = {key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true};
					const notCancelled = el.dispatchEvent(new KeyboardEvent("keydown", opts));
					el.dispatchEvent(new KeyboardEvent("keyup", opts));
					const form = (el as HTMLInputElement).form;
					if (notCancelled && form) {
						const btn = form.querySelector<HTMLElement>("[type=submit], button:not([type])");
						// A form with no submit button is still checked by its own action / id / name.
						const risk = btn
							? riskyText(btn)
							: RISKY.test(`${form.getAttribute("action") ?? ""} ${form.id} ${form.name}`)
								? "שליחה"
								: null;
						if (risk && !(await confirmWithUser(`לשלוח את הטופס ("${risk}")?`)))
							return {ok: false, error: "The user declined submitting the form."};
						form.requestSubmit();
					}
				}
				return {ok: true, result: `Typed ${text.length} characters into #${args.ref}.`};
			}

			case "select_option": {
				const el = getRef(args.ref);
				if (!(el instanceof HTMLSelectElement))
					return {ok: false, error: `Element #${args.ref} is not a dropdown.`};
				const want = clean(String(args.option ?? "")).toLowerCase();
				const opt =
					[...el.options].find(
						(o) => clean(o.text).toLowerCase() === want || o.value.toLowerCase() === want
					) ?? [...el.options].find((o) => clean(o.text).toLowerCase().includes(want));
				if (!opt)
					return {
						ok: false,
						error: `No option "${args.option}". Options: ${[...el.options].map((o) => clean(o.text)).join(" / ")}`,
					};
				showAction(`בוחר "${clean(opt.text)}"`, el);
				el.value = opt.value;
				el.dispatchEvent(new Event("input", {bubbles: true}));
				el.dispatchEvent(new Event("change", {bubbles: true}));
				return {ok: true, result: `Selected "${clean(opt.text)}".`};
			}

			case "set_checked": {
				const el = getRef(args.ref);
				const want = Boolean(args.checked);
				if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
					if (el.checked !== want) {
						showAction(want ? "מסמן" : "מבטל סימון", el);
						el.click();
					}
					return {ok: true, result: `#${args.ref} is now ${el.checked ? "checked" : "unchecked"}.`};
				}
				const role = el.getAttribute("role");
				if (role === "checkbox" || role === "radio") {
					if ((el.getAttribute("aria-checked") === "true") !== want) el.click();
					return {ok: true, result: `Toggled #${args.ref}.`};
				}
				return {ok: false, error: `Element #${args.ref} is not a checkbox or radio button.`};
			}

			case "scroll": {
				const d = String(args.direction);
				const h = window.innerHeight * 0.85;
				if (d === "top") window.scrollTo({top: 0});
				else if (d === "bottom") window.scrollTo({top: document.documentElement.scrollHeight});
				else window.scrollBy({top: d === "up" ? -h : h});
				showAction(d === "up" || d === "top" ? "גולל למעלה" : "גולל למטה");
				return {
					ok: true,
					result: `Scrolled ${d}. Now at ${Math.round(window.scrollY)} px. Call read_page to see the content.`,
				};
			}

			default:
				return {ok: false, error: `Unknown command ${cmd}`};
		}
	}

	/* ---------------- messaging ---------------- */
	chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
		if (message?.type === "tfdl_state") {
			shared = !!message.shared;
			status = message.status as Status;
			render();
			return;
		}
		if (message?.type !== "tfdl_cmd") return;
		if (!shared) {
			sendResponse({ok: false, error: "This tab is not shared."});
			return;
		}
		run(String(message.cmd), (message.args ?? {}) as Record<string, unknown>).then(sendResponse, (e) =>
			sendResponse({ok: false, error: e instanceof Error ? e.message : String(e)})
		);
		return true;
	});

	chrome.runtime
		.sendMessage({type: "tfdl_status"})
		.then((s: {shared: boolean; status: Status} | undefined) => {
			if (!s) return;
			shared = s.shared;
			status = s.status;
			render();
		})
		.catch(() => {
			/* extension reloaded */
		});
})();
