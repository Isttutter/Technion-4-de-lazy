// ==UserScript==
// @name         Outlook → AI reply (Technion 4 de lazy)
// @name:he      ניסוח תשובה למייל ב-Outlook עם AI
// @namespace    https://github.com/liad-simchony/technion-4-de-lazy
// @version      1.0.0
// @description  Adds a button to Outlook on the web that reads the open email and opens Claude/ChatGPT with a ready prompt to draft a reply (Hebrew RTL). Nothing is sent until you click.
// @description:he  מוסיף כפתור ל-Outlook שקורא את המייל הפתוח ופותח את Claude/ChatGPT עם בקשה מוכנה לנסח תשובה בעברית. שום דבר לא נשלח עד שאתם לוחצים.
// @author       Liad Simchony
// @match        https://outlook.office.com/*
// @match        https://outlook.office365.com/*
// @match        https://outlook.live.com/*
// @match        https://outlook.cloud.microsoft/*
// @run-at       document-idle
// @grant        GM_setValue
// @grant        GM_getValue
// @noframes
// @license      GPL-3.0-or-later
// ==/UserScript==

/* What it does, and what it does NOT do:
 * - Reads the email ONLY when you press the button — your selection first, else a best-effort read of the reading
 *   pane. It never reads the reply editor or your signature, and never reads anything in the background.
 * - The text goes to the AI provider you pick ONLY when you press "נסח", and only the text shown in the editable box.
 * - No audio, no uploads, no analytics, no network calls of its own — it just opens the AI's own website with your
 *   text, exactly like pasting it yourself.
 */

(function () {
	"use strict";
	if (window.top !== window) return;

	const MAX = 6000; // URLs longer than this won't prefill reliably, so we copy instead.
	const RTL =
		"\n\nכתוב/כתבי את התשובה בעברית תקנית מימין לשמאל. עטוף/עטפי כל מונח באנגלית, מספר או כתובת בתוך משפט עברי כך שלא יהפוך את סדר המילים.";

	const PROVIDERS = {
		claude: {
			name: "Claude",
			url: (q) => (q ? "https://claude.ai/new?q=" + encodeURIComponent(q) : "https://claude.ai/new"),
		},
		chatgpt: {
			name: "ChatGPT",
			url: (q) => (q ? "https://chatgpt.com/?q=" + encodeURIComponent(q) : "https://chatgpt.com/"),
		},
		gemini: {name: "Gemini", url: () => "https://gemini.google.com/app"},
		perplexity: {
			name: "Perplexity",
			url: (q) =>
				q ? "https://www.perplexity.ai/search?q=" + encodeURIComponent(q) : "https://www.perplexity.ai/",
		},
		copy: {name: "העתקה בלבד", url: null},
	};

	const get = (k, d) => {
		try {
			return typeof GM_getValue === "function"
				? GM_getValue(k, d)
				: (JSON.parse(localStorage.getItem("tsk_" + k) ?? "null") ?? d);
		} catch {
			return d;
		}
	};
	const set = (k, v) => {
		try {
			if (typeof GM_setValue === "function") GM_setValue(k, v);
			else localStorage.setItem("tsk_" + k, JSON.stringify(v));
		} catch {
			/* ignore */
		}
	};

	async function copyText(t) {
		try {
			await navigator.clipboard.writeText(t);
			return true;
		} catch {
			const ta = document.createElement("textarea");
			ta.value = t;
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

	// Never read the compose editor, a text box, or our own UI — only the received message.
	function inEditable(e) {
		return (
			e.closest('[contenteditable="true"], [role="textbox"], textarea, input, .tsk-ow-pop, #tsk-ow-btn') != null
		);
	}

	function captureEmail() {
		const subjEl = document.querySelector(
			'[role="main"] [role="heading"], [aria-label^="Subject"], [aria-label^="נושא"]'
		);
		const subject = (subjEl?.textContent ?? document.title.replace(/\s*[-|–].*$/, "")).replace(/\s+/g, " ").trim();
		// 1) The selection is the most reliable source and works whatever Outlook's markup is.
		const sel = (window.getSelection()?.toString() ?? "").trim();
		if (sel) return {subject, body: sel.slice(0, MAX)};
		// 2) Best-effort: a readable received-message body — never the reply editor or the signature being typed.
		const cands = Array.from(
			document.querySelectorAll(
				'[aria-label*="message body" i], [aria-label*="גוף ההודעה"], [role="document"], [id*="messagebody" i], [class*="allowTextSelection" i], [class*="ReadMsgBody" i]'
			)
		).filter((e) => !inEditable(e) && (e.innerText ?? "").trim().length > 40);
		const el = cands.sort((a, b) => (b.innerText?.length ?? 0) - (a.innerText?.length ?? 0))[0];
		return {subject, body: (el?.innerText ?? "").trim().slice(0, MAX)};
	}

	function buildPrompt(subject, body, tone, instruction) {
		const toneHe = tone === "formal" ? "רשמי ומכובד" : tone === "brief" ? "קצר וענייני" : "מנומס וידידותי";
		return (
			`נסח/י עבורי תשובה בעברית למייל שמצורף למטה, בטון ${toneHe}.` +
			(instruction ? ` הנחיה נוספת: ${instruction}.` : "") +
			" כתוב/כתבי תשובה שלמה עם פנייה פותחת וסגירה מתאימה. היכן שחסר מידע, השאר/י סוגריים מרובעים [כך] למילוי." +
			RTL +
			`\n\n=== המייל שקיבלתי ===\nנושא: ${subject || "(ללא נושא)"}\n\n${body || "(לא נלכד טקסט — סמנו את גוף המייל ונסו שוב, או הדביקו אותו למעלה)"}`
		);
	}

	function injectStyle() {
		if (document.getElementById("tsk-ow-style")) return;
		const s = document.createElement("style");
		s.id = "tsk-ow-style";
		s.textContent = `
#tsk-ow-btn{position:fixed;bottom:22px;left:22px;z-index:2147483646;border:0;border-radius:999px;background:#0866ff;color:#fff;font:600 14px/1 system-ui,"Segoe UI",sans-serif;padding:12px 18px;cursor:pointer;box-shadow:0 8px 24px rgb(0 0 0/25%);direction:rtl}
#tsk-ow-btn:hover{background:#0059e6}
.tsk-ow-pop{position:fixed;bottom:74px;left:22px;z-index:2147483647;width:360px;max-width:92vw;max-height:80vh;overflow:auto;background:#fff;color:#111;border-radius:12px;box-shadow:0 16px 48px rgb(0 0 0/30%);padding:14px;direction:rtl;font:14px system-ui,"Segoe UI",sans-serif}
@media (prefers-color-scheme:dark){.tsk-ow-pop{background:#242526;color:#e4e6eb}.tsk-ow-pop input,.tsk-ow-pop textarea{background:#3a3b3c;color:#e4e6eb;border-color:#4e4f50}}
.tsk-ow-h{font-weight:700;font-size:15px;margin-bottom:8px}
.tsk-ow-lbl{display:flex;align-items:center;gap:8px;justify-content:space-between;font-size:12px;color:#65676b;margin:8px 0 3px}
.tsk-ow-pop input,.tsk-ow-pop textarea{width:100%;box-sizing:border-box;border:1px solid #d0d2d6;border-radius:8px;padding:8px;font:13px system-ui;direction:rtl}
.tsk-ow-pop textarea{resize:vertical}
.tsk-ow-row{display:flex;align-items:center;gap:6px;margin-top:10px;flex-wrap:wrap}
.tsk-ow-row>span{font-size:12px;color:#65676b}
.tsk-ow-row button{border:1px solid #d0d2d6;background:#f0f2f5;border-radius:999px;padding:6px 12px;font:600 13px system-ui;cursor:pointer;color:#111}
.tsk-ow-row button.on{background:#0866ff;color:#fff;border-color:#0866ff}
.tsk-ow-recap{border:1px solid #0866ff!important;background:#ebf5ff!important;color:#0866ff!important;border-radius:999px;padding:3px 9px;font:600 11px system-ui;cursor:pointer}
.tsk-ow-actions{justify-content:space-between;margin-top:14px}
.tsk-ow-go{flex:1;background:#0866ff!important;color:#fff!important;border:0!important}
.tsk-ow-close{background:transparent!important;border:0!important;color:#65676b!important}
.tsk-ow-note{font-size:12px;color:#65676b;margin-top:8px;line-height:1.5;min-height:16px}
.tsk-ow-note.err{color:#e41e3f}`;
		document.documentElement.appendChild(s);
	}

	let tone = get("tone", "polite");
	let provider = get("provider", "claude");

	function openPopover() {
		document.querySelector(".tsk-ow-pop")?.remove();
		const cap = captureEmail();
		const providerBtns = Object.keys(PROVIDERS)
			.map(
				(k) =>
					`<button type="button" data-p="${k}"${k === provider ? ' class="on"' : ""}>${PROVIDERS[k].name}</button>`
			)
			.join("");
		const pop = document.createElement("div");
		pop.className = "tsk-ow-pop";
		pop.dir = "rtl";
		pop.innerHTML = `
			<div class="tsk-ow-h">✨ נסח תשובה למייל</div>
			<label class="tsk-ow-lbl">נושא</label>
			<input class="tsk-ow-subj" />
			<label class="tsk-ow-lbl">הטקסט שיישלח ל-AI (אפשר לערוך)<button type="button" class="tsk-ow-recap">↻ לכוד מהבחירה</button></label>
			<textarea class="tsk-ow-body" rows="6" placeholder="סמנו בעכבר את המייל שברצונכם להשיב לו ולחצו ↻, או הדביקו כאן"></textarea>
			<label class="tsk-ow-lbl">הנחיה (לא חובה), למשל "בקשו דחייה של שבוע"</label>
			<input class="tsk-ow-instr" placeholder="הנחיה חופשית" />
			<div class="tsk-ow-row tsk-ow-tone"><span>טון:</span>
				<button type="button" data-t="formal">רשמי</button>
				<button type="button" data-t="polite">מנומס</button>
				<button type="button" data-t="brief">קצר</button>
			</div>
			<div class="tsk-ow-row tsk-ow-prov"><span>שליחה אל:</span>${providerBtns}</div>
			<div class="tsk-ow-row tsk-ow-actions">
				<button type="button" class="tsk-ow-go"></button>
				<button type="button" class="tsk-ow-close">סגור</button>
			</div>
			<div class="tsk-ow-note"></div>`;
		document.body.appendChild(pop);

		const subjEl = pop.querySelector(".tsk-ow-subj");
		const bodyEl = pop.querySelector(".tsk-ow-body");
		const instrEl = pop.querySelector(".tsk-ow-instr");
		const goBtn = pop.querySelector(".tsk-ow-go");
		const note = pop.querySelector(".tsk-ow-note");
		subjEl.value = cap.subject;
		bodyEl.value = cap.body;

		const paint = () => {
			pop.querySelectorAll(".tsk-ow-tone button").forEach((b) => b.classList.toggle("on", b.dataset.t === tone));
			pop.querySelectorAll(".tsk-ow-prov button").forEach((b) =>
				b.classList.toggle("on", b.dataset.p === provider)
			);
			goBtn.textContent = provider === "copy" ? "✂️ העתק הוראה" : `✨ נסח ב-${PROVIDERS[provider].name}`;
		};
		paint();

		pop.querySelector(".tsk-ow-recap").addEventListener("click", () => {
			const c = captureEmail();
			if (c.body) {
				bodyEl.value = c.body;
				if (c.subject) subjEl.value = c.subject;
				note.className = "tsk-ow-note";
				note.textContent = "✓ נלכד מהבחירה.";
			} else {
				note.className = "tsk-ow-note err";
				note.textContent = "לא נמצא טקסט נבחר — סמנו את גוף המייל בעכבר ונסו שוב.";
			}
		});
		pop.querySelectorAll(".tsk-ow-tone button").forEach((b) =>
			b.addEventListener("click", () => {
				tone = b.dataset.t;
				set("tone", tone);
				paint();
			})
		);
		pop.querySelectorAll(".tsk-ow-prov button").forEach((b) =>
			b.addEventListener("click", () => {
				provider = b.dataset.p;
				set("provider", provider);
				paint();
			})
		);
		pop.querySelector(".tsk-ow-close").addEventListener("click", () => pop.remove());

		goBtn.addEventListener("click", async () => {
			const body = bodyEl.value.trim();
			if (!body) {
				note.className = "tsk-ow-note err";
				note.textContent = "אין טקסט לשלוח. סמנו את המייל ולחצו ↻, או הדביקו טקסט למעלה.";
				return;
			}
			const prompt = buildPrompt(subjEl.value.trim(), body, tone, instrEl.value.trim());
			const copied = await copyText(prompt);
			const make = PROVIDERS[provider].url;
			if (!make) {
				note.className = "tsk-ow-note";
				note.textContent = copied ? "✓ ההוראה הועתקה — הדביקו בכל צ'אט." : "ההעתקה נכשלה.";
				return;
			}
			const tab = window.open(make(prompt.length <= MAX ? prompt : ""), "_blank", "noopener");
			if (tab) tab.opener = null;
			note.className = "tsk-ow-note";
			note.textContent =
				prompt.length <= MAX
					? `✓ נפתח ב-${PROVIDERS[provider].name} עם הבקשה מוכנה. בדקו ולחצו שלח.`
					: `✓ נפתח ב-${PROVIDERS[provider].name}. הבקשה ארוכה, אז העתקתי אותה — הדביקו (Ctrl/⌘+V) ושלחו.`;
		});
	}

	function ensureButton() {
		if (document.getElementById("tsk-ow-btn")) return;
		injectStyle();
		const btn = document.createElement("button");
		btn.id = "tsk-ow-btn";
		btn.type = "button";
		btn.textContent = "✨ נסח תשובה";
		btn.title = "קרא את המייל הפתוח ונסח תשובה עם AI";
		btn.addEventListener("click", () => {
			const existing = document.querySelector(".tsk-ow-pop");
			if (existing) existing.remove();
			else openPopover();
		});
		(document.body ?? document.documentElement).appendChild(btn);
	}

	// Outlook is a single-page app that rebuilds the DOM as you move between mail; keep the button present.
	ensureButton();
	const mo = new MutationObserver(() => {
		if (!document.getElementById("tsk-ow-btn")) ensureButton();
	});
	if (document.body) mo.observe(document.body, {childList: true, subtree: true});
})();
