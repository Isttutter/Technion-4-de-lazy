// AI email assistant for Outlook on the web (outlook.office.com / office365.com / live.com / cloud.microsoft).
//
// A floating "✨ עוזר מיילים" button opens a small panel with two modes:
//   • "תשובה למייל" — captures the open email (your selection, or a best-effort read of the reading pane) into an
//     editable box, so you see exactly what will leave the browser, and asks the AI you pick to draft a reply.
//   • "מייל חדש" — you describe the email you want (to whom, about what) and the AI drafts it.
// When the AI has written the draft, copy it and press "📥 הכנס לטיוטה ב-Outlook": the text is placed into Outlook's
// reply box (opening the reply if needed) or into a new prefilled draft. The extension NEVER presses Send — you
// review the draft in Outlook and send it yourself.
// "📝 לשמור תשובה כטיוטה ב-Outlook דרך החשבון" opens html/outlook_draft.html, the optional Microsoft Graph flow that
// saves a real Outlook draft (draft-only, never sends; see outlook_graph.ts).
//
// Privacy: nothing is read or sent in the background. Email text goes to the AI provider ONLY when you press "נסח",
// and only the text shown in the box. The clipboard is read only when you press "הכנס" with the paste box empty.
// No uploads of its own, no analytics. Turn it off in Settings ("כותב המיילים ב-Outlook").
(async function () {
	const {outlook_writer} = (await chrome.storage.local.get({outlook_writer: true})) as {outlook_writer: boolean};
	if (!outlook_writer) return;
	if (window.top !== window) return; // skip iframes

	type Provider = "claude" | "chatgpt" | "gemini" | "perplexity" | "copy";
	const PROVIDERS: Provider[] = ["claude", "chatgpt", "gemini", "perplexity", "copy"];
	// Kept in sync with ai_shared.ts (content scripts can't import it).
	const AI_URL: Record<Provider, ((q: string) => string) | null> = {
		claude: (q) => (q ? `https://claude.ai/new?q=${encodeURIComponent(q)}` : "https://claude.ai/new"),
		chatgpt: (q) => (q ? `https://chatgpt.com/?q=${encodeURIComponent(q)}` : "https://chatgpt.com/"),
		gemini: () => "https://gemini.google.com/app",
		perplexity: (q) =>
			q ? `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}` : "https://www.perplexity.ai/",
		copy: null,
	};
	const NAME: Record<Provider, string> = {
		claude: "Claude",
		chatgpt: "ChatGPT",
		gemini: "Gemini",
		perplexity: "Perplexity",
		copy: "העתקה",
	};
	// A chat link can only carry about this much text; longer prompts travel as an attached .txt instead.
	const URL_PREFILL_MAX = 6000;
	// How much of the email is captured into the box (the box shows exactly what will be sent).
	const MAX = 20000;
	// Gemini's chat link can't be prefilled, so its prompt always goes through the clipboard.
	const canPrefill = (p: Provider) => p === "claude" || p === "chatgpt" || p === "perplexity";
	// Kept in sync with RTL_RULES in ai_shared.ts.
	const RTL_RULES = `כללי עברית מימין לשמאל (חובה בכל מסמך, אתר או קובץ שתיצור):
- HTML: <html dir="rtl" lang="he"> ו־text-align:right. עטוף כל מונח באנגלית, קוד, מספר או נוסחה בתוך טקסט עברי ב־<bdi> (או unicode-bidi:isolate). בלוקי קוד ונוסחאות מוצגות: direction:ltr.
- Markdown: בראש הקובץ frontmatter עם cssclasses: [hebrew-rtl]. כל שורת טקסט, כותרת או רשימה שמתחילה באנגלית, במספר, ב־\`קוד\` או ב־**מודגש** — פתח בתו RLM (U+200F). בלי RLM בתוך בלוקי קוד וב־frontmatter.
- טבלאות: העמודה הראשונה בצד ימין.
- Word / Google Docs: כיוון פסקה מימין לשמאל.`;
	// btoa() throws on Hebrew; encode as UTF-8 bytes first.
	const b64utf8 = (t: string): string => {
		let bin = "";
		for (const b of new TextEncoder().encode(t)) bin += String.fromCharCode(b);
		return btoa(bin);
	};
	// Email-specific output rules: plain text so the draft pastes cleanly into Outlook, correct RTL Hebrew.
	const EMAIL_RULES =
		"\n\nכללי פלט: כתוב/כתבי בעברית תקנית מימין לשמאל. החזר/י רק את גוף המייל כטקסט רגיל — בלי Markdown, בלי כוכביות ובלי הסברים לפני או אחרי — כדי שאפשר יהיה להדביק אותו ישירות ל-Outlook. מונחים באנגלית, מספרים וכתובות השאר/י כמו שהם.";

	async function copyText(t: string): Promise<boolean> {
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
	function inEditable(e: Element): boolean {
		return (
			e.closest('[contenteditable="true"], [role="textbox"], textarea, input, .tsk-ow-pop, #tsk-ow-btn') != null
		);
	}

	function captureEmail(): {subject: string; body: string} {
		const subjEl = document.querySelector<HTMLElement>(
			'[role="main"] [role="heading"], [aria-label^="Subject"], [aria-label^="נושא"]'
		);
		const subject = (subjEl?.textContent ?? document.title.replace(/\s*[-|–].*$/, "")).replace(/\s+/g, " ").trim();
		// 1) The user's selection is the most reliable source and works whatever Outlook's markup is — but not a
		//    selection inside the reply editor (that's your own draft/signature, not the email you're answering).
		const s = window.getSelection();
		const anchor = s?.anchorNode instanceof Element ? s.anchorNode : (s?.anchorNode?.parentElement ?? null);
		const sel = (s?.toString() ?? "").trim();
		if (sel && !(anchor && inEditable(anchor))) return {subject, body: sel.slice(0, MAX)};
		// 2) Best-effort: a readable received-message body — never the reply editor or the signature being typed.
		const cands = Array.from(
			document.querySelectorAll<HTMLElement>(
				'[aria-label*="message body" i], [aria-label*="גוף ההודעה"], [role="document"], [id*="messagebody" i], [class*="allowTextSelection" i], [class*="ReadMsgBody" i]'
			)
		).filter((e) => !inEditable(e) && (e.innerText ?? "").trim().length > 40);
		const el = cands.sort((a, b) => (b.innerText?.length ?? 0) - (a.innerText?.length ?? 0))[0];
		return {subject, body: (el?.innerText ?? "").trim().slice(0, MAX)};
	}

	const toneHe = (t: string) => (t === "formal" ? "רשמי ומכובד" : t === "brief" ? "קצר וענייני" : "מנומס וידידותי");

	function replyInstruction(tone: string, instruction: string, where: "below" | "file"): string {
		const what = where === "file" ? "שמצורף כקובץ טקסט" : "שמצורף למטה";
		const extra = instruction ? ` הנחיה נוספת: ${instruction}.` : "";
		return `נסח/י עבורי תשובה בעברית למייל ${what}, בטון ${toneHe(tone)}.${extra} כתוב/כתבי תשובה שלמה עם פנייה פותחת וסגירה מתאימה. היכן שחסר מידע, השאר/י סוגריים מרובעים למילוי.${EMAIL_RULES}\n\n${RTL_RULES}`;
	}
	const emailText = (subject: string, body: string) =>
		`=== המייל שקיבלתי ===\nנושא: ${subject || "(ללא נושא)"}\n\n${body}`;
	const replyPrompt = (subject: string, body: string, tone: string, instruction: string) =>
		`${replyInstruction(tone, instruction, "below")}\n\n${emailText(subject, body)}`;

	function newMailPrompt(to: string, subject: string, what: string, tone: string): string {
		const who = to ? ` הנמען: ${to}.` : "";
		const subj = subject ? ` נושא המייל: ${subject}.` : "";
		return `נסח/י עבורי מייל חדש בעברית, בטון ${toneHe(tone)}.${who}${subj}\nמה המייל צריך לומר: ${what}\nכתוב/כתבי מייל שלם עם פנייה פותחת וסגירה מתאימה. היכן שחסר מידע, השאר/י סוגריים מרובעים למילוי.${EMAIL_RULES}\n\n${RTL_RULES}`;
	}

	/* ---------- putting a draft into Outlook (never sends) ---------- */

	const escapeHTML = (s: string) =>
		s.replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]!);

	function findComposeEditor(): HTMLElement | null {
		const eds = Array.from(
			document.querySelectorAll<HTMLElement>(
				'[contenteditable="true"][role="textbox"], div[contenteditable="true"]'
			)
		).filter((e) => {
			if (e.closest(".tsk-ow-pop")) return false;
			const r = e.getBoundingClientRect();
			const label = (e.getAttribute("aria-label") ?? "").toLowerCase();
			// The message body is the big editor; skip one-line fields like To/Subject.
			return r.width > 200 && r.height > 60 && !/subject|נושא|^to$|אל/.test(label);
		});
		// Prefer the one Outlook labels as the message body; otherwise the largest.
		return (
			eds.find((e) => /message body|גוף ההודעה/i.test(e.getAttribute("aria-label") ?? "")) ??
			eds.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0] ??
			null
		);
	}

	function findReplyButton(): HTMLElement | null {
		const btns = Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"], [role="menuitem"]'));
		return (
			btns.find((b) => {
				const l = `${b.getAttribute("aria-label") ?? ""} ${b.title ?? ""} ${b.textContent ?? ""}`.trim();
				// "Reply" / "השב" — but never "Reply all", "Forward" or anything that sends.
				return /^(reply|השב|השבה)\b/i.test(l) && !/all|לכולם|send|שלח/i.test(l);
			}) ?? null
		);
	}

	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

	async function waitForEditor(ms = 4000): Promise<HTMLElement | null> {
		const end = Date.now() + ms;
		while (Date.now() < end) {
			const e = findComposeEditor();
			if (e) return e;
			await sleep(150);
		}
		return null;
	}

	/** Inserts the draft at the top of the editor (above the quoted thread/signature). Returns true on success. */
	function insertIntoEditor(ed: HTMLElement, text: string): boolean {
		ed.focus();
		const sel = window.getSelection();
		if (sel) {
			const r = document.createRange();
			r.setStart(ed, 0);
			r.collapse(true);
			sel.removeAllRanges();
			sel.addRange(r);
		}
		const html = text
			.replace(/\r\n/g, "\n")
			.split("\n")
			.map((l) => `<div dir="rtl">${l.trim() ? escapeHTML(l) : "<br>"}</div>`)
			.join("");
		// execCommand goes through the editor's own input pipeline, so Outlook registers and autosaves the draft.
		let ok: boolean;
		try {
			ok = document.execCommand("insertHTML", false, `${html}<div><br></div>`);
		} catch {
			ok = false;
		}
		if (!ok) {
			try {
				ok = document.execCommand("insertText", false, `${text}\n\n`);
			} catch {
				ok = false;
			}
		}
		return (
			ok &&
			(ed.innerText ?? "").includes(
				text
					.split("\n")
					.find((l) => l.trim())
					?.trim()
					.slice(0, 20) ?? ""
			)
		);
	}

	function openNewDraft(to: string, subject: string, body: string) {
		// Encode with encodeURIComponent so a space becomes %20. URLSearchParams encodes spaces as "+", and Outlook's
		// compose deeplink renders that "+" literally — a plus between every word in the subject and the body.
		const parts: string[] = [];
		if (to) parts.push(`to=${encodeURIComponent(to)}`);
		if (subject) parts.push(`subject=${encodeURIComponent(subject)}`);
		parts.push(`body=${encodeURIComponent(body)}`);
		// Outlook's own compose deeplink: opens a NEW DRAFT, prefilled. It does not send anything.
		window.open(`${location.origin}/mail/deeplink/compose?${parts.join("&")}`, "_blank", "noopener");
	}

	/* ---------- the panel ---------- */

	let tone = "polite";
	let mode: "reply" | "new" = "reply";

	function openPopover() {
		document.querySelector(".tsk-ow-pop")?.remove();
		const cap = captureEmail();
		const pop = document.createElement("div");
		pop.className = "tsk-ow-pop";
		pop.dir = "rtl";
		pop.setAttribute("role", "dialog");
		pop.setAttribute("aria-label", "עוזר מיילים");
		pop.innerHTML = `
			<div class="tsk-ow-h">✨ עוזר מיילים</div>
			<div class="tsk-ow-row tsk-ow-modes" role="tablist">
				<button type="button" data-m="reply" role="tab">↩️ תשובה למייל</button>
				<button type="button" data-m="new" role="tab">🆕 מייל חדש</button>
			</div>
			<div class="tsk-ow-sec" data-sec="new">
				<label class="tsk-ow-lbl">אל (לא חובה)</label>
				<input class="tsk-ow-to" dir="ltr" placeholder="name@technion.ac.il" />
			</div>
			<label class="tsk-ow-lbl">נושא</label>
			<input class="tsk-ow-subj" />
			<div class="tsk-ow-sec" data-sec="reply">
				<label class="tsk-ow-lbl">המייל שקיבלת (יישלח ל-AI, אפשר לערוך):<button type="button" class="tsk-ow-recap">↻ לכוד מהבחירה</button></label>
				<textarea class="tsk-ow-body" rows="5" placeholder="סמנו בעכבר את המייל שברצונכם להשיב לו ולחצו ↻, או הדביקו כאן"></textarea>
			</div>
			<label class="tsk-ow-lbl tsk-ow-instr-lbl"></label>
			<input class="tsk-ow-instr" />
			<div class="tsk-ow-row"><span>טון:</span>
				<button type="button" data-t="formal">רשמי</button>
				<button type="button" data-t="polite">מנומס</button>
				<button type="button" data-t="brief">קצר</button>
			</div>
			<div class="tsk-ow-row"><span>AI:</span>
				${PROVIDERS.map((p) => `<button type="button" data-p="${p}">${NAME[p]}</button>`).join("")}
			</div>
			<div class="tsk-ow-row tsk-ow-actions">
				<button type="button" class="tsk-ow-go"></button>
				<button type="button" class="tsk-ow-close">סגור</button>
			</div>
			<div class="tsk-ow-note" role="status" aria-live="polite"></div>
			<div class="tsk-ow-step2">
				<label class="tsk-ow-lbl">2. הטיוטה מה-AI (העתיקו מהצ'אט והדביקו כאן — או השאירו ריק ונקרא מהלוח):</label>
				<textarea class="tsk-ow-paste" rows="4" placeholder="הדביקו כאן את הטיוטה שה-AI כתב"></textarea>
				<div class="tsk-ow-row tsk-ow-actions">
					<button type="button" class="tsk-ow-insert">📥 הכנס לטיוטה ב-Outlook</button>
				</div>
				<div class="tsk-ow-fine">התוסף לא שולח את המייל — הוא רק כותב טיוטה. בדקו ושלחו בעצמכם.</div>
			</div>
			${
				// Only in builds with a Microsoft app (config/outlook.json clientId); otherwise "📥" above does the job.
				__OUTLOOK__.clientId
					? `<div class="tsk-ow-draft">
				<button type="button" class="tsk-ow-todraft">📝 לשמור תשובה כטיוטה ב-Outlook דרך החשבון…</button>
				<small>פותח דף של התוסף שמתחבר לחשבון (בהסכמתך), קורא רק את המייל הזה כשתלחצו, ושומר טיוטה. לא שולח.</small>
			</div>`
					: ""
			}`;
		document.body.appendChild(pop);
		const $ = <T extends HTMLElement>(s: string) => pop.querySelector(s) as T;
		const toEl = $<HTMLInputElement>(".tsk-ow-to");
		const subjEl = $<HTMLInputElement>(".tsk-ow-subj");
		const bodyEl = $<HTMLTextAreaElement>(".tsk-ow-body");
		const instrEl = $<HTMLInputElement>(".tsk-ow-instr");
		const instrLbl = $<HTMLElement>(".tsk-ow-instr-lbl");
		const goBtn = $<HTMLButtonElement>(".tsk-ow-go");
		const note = $<HTMLElement>(".tsk-ow-note");
		const draftEl = $<HTMLTextAreaElement>(".tsk-ow-paste");
		subjEl.value = cap.subject;
		bodyEl.value = cap.body;
		if (!cap.body && !findReplyButton() && !findComposeEditor()) mode = "new";

		let prov: Provider = "claude";
		let noteIsStatus = false;
		const paint = () => {
			pop.querySelectorAll<HTMLElement>("[data-sec]").forEach((s) => (s.hidden = s.dataset.sec !== mode));
			pop.querySelectorAll<HTMLElement>("[data-m]").forEach((b) => {
				b.classList.toggle("sel", b.dataset.m === mode);
				b.setAttribute("aria-selected", String(b.dataset.m === mode));
			});
			pop.querySelectorAll<HTMLElement>("[data-t]").forEach((b) =>
				b.classList.toggle("sel", b.dataset.t === tone)
			);
			pop.querySelectorAll<HTMLElement>("[data-p]").forEach((b) =>
				b.classList.toggle("sel", b.dataset.p === prov)
			);
			instrLbl.textContent =
				mode === "new" ? "1. מה המייל צריך לומר?" : '1. הנחיה (לא חובה), למשל "בקשו דחייה של שבוע"';
			instrEl.placeholder = mode === "new" ? "למשל: לבקש מהמתרגל הארכה בתרגיל 3 בגלל מילואים" : "הנחיה חופשית";
			goBtn.textContent = prov === "copy" ? "📋 העתק פרומפט" : `✨ נסח ב-${NAME[prov]}`;
			// Say up front exactly what leaves the browser, and where to (replaced by status messages after a click).
			if (!noteIsStatus)
				note.textContent =
					prov === "copy"
						? "בלחיצה: הפרומפט יועתק ללוח. שום דבר לא נשלח מהתוסף, והמייל לא נשלח."
						: `בלחיצה על "נסח": ${mode === "reply" ? "הנושא והמייל שבתיבה" : "הנושא וההנחיה"} יישלחו ל-${NAME[prov]} כדי לנסח טיוטה. התוסף לא שולח את המייל.`;
		};
		void chrome.storage.local.get({ai_provider: "claude"}).then((r) => {
			const p = (r as {ai_provider: Provider}).ai_provider;
			prov = PROVIDERS.includes(p) ? p : "claude";
			paint();
		});

		pop.querySelectorAll<HTMLElement>("[data-m]").forEach((b) =>
			b.addEventListener("click", () => {
				mode = b.dataset.m as "reply" | "new";
				noteIsStatus = false;
				paint();
			})
		);
		pop.querySelectorAll<HTMLElement>("[data-t]").forEach((b) =>
			b.addEventListener("click", () => {
				tone = b.dataset.t!;
				paint();
			})
		);
		pop.querySelectorAll<HTMLElement>("[data-p]").forEach((b) =>
			b.addEventListener("click", () => {
				prov = b.dataset.p as Provider;
				void chrome.storage.local.set({ai_provider: prov}); // same setting the whole extension uses
				paint();
			})
		);

		// Re-read the current selection into the box — the reliable way to grab the exact email on any Outlook layout.
		$<HTMLButtonElement>(".tsk-ow-recap").addEventListener("click", () => {
			const c = captureEmail();
			if (c.body) {
				bodyEl.value = c.body;
				if (c.subject) subjEl.value = c.subject;
				noteIsStatus = true;
				note.textContent = "✓ נלכד. בדקו שזה המייל הנכון ואז נסחו.";
			} else {
				noteIsStatus = true;
				note.textContent = "סמנו קודם בעכבר את גוף המייל (או הדביקו אותו בתיבה), ואז לחצו ↻.";
			}
		});

		goBtn.addEventListener("click", async () => {
			let prompt: string;
			if (mode === "reply") {
				if (!bodyEl.value.trim()) {
					noteIsStatus = true;
					note.textContent = "לא נלכד טקסט מהמייל. סמנו בעכבר את גוף המייל ולחצו ↻, או הדביקו אותו בתיבה.";
					bodyEl.focus();
					return;
				}
				prompt = replyPrompt(subjEl.value, bodyEl.value, tone, instrEl.value.trim());
			} else {
				if (!instrEl.value.trim()) {
					noteIsStatus = true;
					note.textContent = "כתבו בשורה אחת מה המייל צריך לומר.";
					instrEl.focus();
					return;
				}
				prompt = newMailPrompt(toEl.value.trim(), subjEl.value.trim(), instrEl.value.trim(), tone);
			}
			// A long email doesn't fit in the chat link. Claude/ChatGPT get it as an attached .txt (the instruction is
			// prefilled), so it isn't left only on the clipboard.
			if (mode === "reply" && prompt.length > URL_PREFILL_MAX && (prov === "claude" || prov === "chatgpt")) {
				const instruction = replyInstruction(tone, instrEl.value.trim(), "file");
				await copyText(instruction);
				const r = (await chrome.runtime
					.sendMessage({
						type: "tfdl_ai_files",
						provider: prov,
						prompt: instruction,
						files: [
							{
								name: "המייל לתשובה.txt",
								mime: "text/plain;charset=utf-8",
								b64: b64utf8(`\uFEFF${emailText(subjEl.value, bodyEl.value)}`),
							},
						],
					})
					.catch(() => null)) as {ok?: boolean} | null;
				noteIsStatus = true;
				note.textContent = r?.ok
					? `✓ נפתח ב-${NAME[prov]} עם ההוראה, והמייל מצורף כקובץ טקסט. כשהטיוטה מוכנה — העתיקו אותה, חזרו לכאן ולחצו 📥.`
					: "לא הצלחתי לפתוח את הצ'אט. נסו שוב.";
				return;
			}
			const copied = await copyText(prompt);
			const make = AI_URL[prov];
			if (!make) {
				noteIsStatus = true;
				note.textContent = copied ? "✓ הפרומפט הועתק — הדביקו בכל צ'אט AI" : "ההעתקה נכשלה";
				return;
			}
			const prefill = canPrefill(prov) && prompt.length <= URL_PREFILL_MAX;
			// Open via the background (chrome.tabs): after the awaited copy above, window.open is popup-blocked, so
			// Gemini/Perplexity silently did nothing. The background opens only the fixed AI hosts.
			await chrome.runtime.sendMessage({type: "tfdl_open_ai", provider: prov, prompt});
			noteIsStatus = true;
			note.textContent = `${
				prefill
					? `✓ נפתח ב-${NAME[prov]}.`
					: copied
						? `✓ הפרומפט הועתק — הדביקו (Ctrl/⌘+V) בצ'אט של ${NAME[prov]} שנפתח.`
						: "ההעתקה נכשלה — העתיקו ידנית מהתיבה למעלה."
			} כשהטיוטה מוכנה — העתיקו אותה, חזרו לכאן ולחצו 📥.`;
			draftEl.focus({preventScroll: true});
		});

		$<HTMLButtonElement>(".tsk-ow-insert").addEventListener("click", async () => {
			let text = draftEl.value.trim();
			if (!text) {
				// Read the clipboard only on this explicit click, and only when the paste box is empty.
				try {
					text = (await navigator.clipboard.readText()).trim();
				} catch {
					text = "";
				}
				if (text) draftEl.value = text;
			}
			if (!text) {
				noteIsStatus = true;
				note.textContent = "אין טיוטה להכניס. העתיקו את התשובה מה-AI והדביקו אותה בתיבה למעלה.";
				draftEl.focus();
				return;
			}
			if (mode === "new") {
				openNewDraft(toEl.value.trim(), subjEl.value.trim(), text);
				noteIsStatus = true;
				note.textContent = "✓ נפתחה טיוטה חדשה ב-Outlook עם הטקסט. בדקו ושלחו בעצמכם — התוסף לא שולח.";
				return;
			}
			let ed = findComposeEditor();
			if (!ed) {
				const reply = findReplyButton();
				if (reply) {
					reply.click(); // opens a reply DRAFT — this never sends
					ed = await waitForEditor();
				}
			}
			if (ed && insertIntoEditor(ed, text)) {
				noteIsStatus = true;
				note.textContent = "✓ הטיוטה נכנסה לתיבת התשובה. בדקו ושלחו בעצמכם — התוסף לא שולח.";
				return;
			}
			const copied = await copyText(text);
			noteIsStatus = true;
			note.textContent = copied
				? "לא מצאתי את תיבת התשובה. פתחו 'השב' ב-Outlook והדביקו (Ctrl/⌘+V) — הטיוטה כבר בלוח."
				: "לא מצאתי את תיבת התשובה. פתחו 'השב' והדביקו את הטיוטה ידנית.";
		});

		// Opens the drafts page. Nothing from the email is passed here: the background takes only the open message's
		// id from this tab's address, and the page reads it from the mailbox only when the user clicks there.
		pop.querySelector<HTMLButtonElement>(".tsk-ow-todraft")?.addEventListener("click", async () => {
			const r = (await chrome.runtime.sendMessage({type: "tfdl_open_outlook_draft"}).catch(() => null)) as {
				ok?: boolean;
			} | null;
			if (!r?.ok) {
				noteIsStatus = true;
				note.textContent = "לא הצלחתי לפתוח את דף הטיוטות. נסו מהחלון של התוסף.";
			}
		});
		$<HTMLButtonElement>(".tsk-ow-close").addEventListener("click", () => pop.remove());
		pop.addEventListener("keydown", (e) => {
			if (e.key === "Escape") pop.remove();
		});
		paint();
		(mode === "new" ? instrEl : bodyEl).focus();
	}

	function addButton() {
		if (document.getElementById("tsk-ow-btn")) return;
		const btn = document.createElement("button");
		btn.id = "tsk-ow-btn";
		btn.type = "button";
		btn.textContent = "✨ עוזר מיילים";
		btn.title = "קריאה וניסוח מיילים עם AI — הטקסט נשלח רק בלחיצה, והמייל לא נשלח אף פעם";
		// mousedown keeps the user's text selection alive (a click would clear it before we read it).
		btn.addEventListener("mousedown", (e) => e.preventDefault());
		btn.addEventListener("click", () => {
			if (document.querySelector(".tsk-ow-pop")) document.querySelector(".tsk-ow-pop")!.remove();
			else openPopover();
		});
		document.body.appendChild(btn);
	}

	addButton();
	// Outlook is a single-page app; keep the button present as the view changes.
	new MutationObserver(() => addButton()).observe(document.body, {childList: true, subtree: false});
})();
