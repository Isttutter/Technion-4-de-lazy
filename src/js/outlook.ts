// AI email writer for Outlook on the web (outlook.office.com / office365.com / live.com / cloud.microsoft).
//
// Adds a floating "✨ נסח תשובה" button. When clicked it captures the open email's text (your current selection, or a
// best-effort read of the reading pane) and shows it to you in an editable box — so you see exactly what will leave
// the browser — then, on a second explicit click, opens the AI you chose in the extension with a prompt to draft a
// reply in the tone you picked. The draft is written in the AI chat for you to copy back into Outlook.
// "📝 לשמור כטיוטה" opens html/outlook_draft.html, the optional Microsoft Graph flow that saves a real Outlook draft
// (draft-only, never sends; see outlook_graph.ts).
//
// Privacy: nothing is read or sent in the background. The email text goes to the AI provider ONLY when you press
// "נסח", and only the text shown in the box. No audio, no uploads, no analytics. Turn the whole thing off in
// Settings ("כותב המיילים ב-Outlook").
(async function () {
	const {outlook_writer} = (await chrome.storage.local.get({outlook_writer: true})) as {outlook_writer: boolean};
	if (!outlook_writer) return;
	if (window.top !== window) return; // skip iframes

	type Provider = "claude" | "chatgpt" | "gemini" | "perplexity" | "copy";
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
		// 1) The user's selection is the most reliable source and works whatever Outlook's markup is.
		const sel = (window.getSelection()?.toString() ?? "").trim();
		if (sel) return {subject, body: sel.slice(0, MAX)};
		// 2) Best-effort: a readable received-message body — never the reply editor or the signature being typed.
		const cands = Array.from(
			document.querySelectorAll<HTMLElement>(
				'[aria-label*="message body" i], [aria-label*="גוף ההודעה"], [role="document"], [id*="messagebody" i], [class*="allowTextSelection" i], [class*="ReadMsgBody" i]'
			)
		).filter((e) => !inEditable(e) && (e.innerText ?? "").trim().length > 40);
		const el = cands.sort((a, b) => (b.innerText?.length ?? 0) - (a.innerText?.length ?? 0))[0];
		return {subject, body: (el?.innerText ?? "").trim().slice(0, MAX)};
	}

	function buildInstruction(tone: string, instruction: string, where: "below" | "file"): string {
		const toneHe = tone === "formal" ? "רשמי ומכובד" : tone === "brief" ? "קצר וענייני" : "מנומס וידידותי";
		return (
			`נסח/י עבורי תשובה בעברית למייל ${where === "file" ? "שמצורף כקובץ טקסט" : "שמצורף למטה"}, בטון ${toneHe}.` +
			(instruction ? ` הנחיה נוספת: ${instruction}.` : "") +
			` כתוב/כתבי תשובה שלמה עם פנייה פותחת וסגירה מתאימה. היכן שחסר מידע, השאר/י סוגריים מרובעים למילוי.\n\n${RTL_RULES}`
		);
	}
	const emailText = (subject: string, body: string) =>
		`=== המייל שקיבלתי ===\nנושא: ${subject || "(ללא נושא)"}\n\n${body}`;
	const buildPrompt = (subject: string, body: string, tone: string, instruction: string) =>
		`${buildInstruction(tone, instruction, "below")}\n\n${emailText(subject, body)}`;

	let tone = "polite";

	function openPopover() {
		document.querySelector(".tsk-ow-pop")?.remove();
		const cap = captureEmail();
		const pop = document.createElement("div");
		pop.className = "tsk-ow-pop";
		pop.dir = "rtl";
		pop.innerHTML = `
			<div class="tsk-ow-h">✨ נסח תשובה למייל</div>
			<label class="tsk-ow-lbl">נושא</label>
			<input class="tsk-ow-subj" />
			<label class="tsk-ow-lbl">הטקסט שיישלח ל-AI (אפשר לערוך):<button type="button" class="tsk-ow-recap">↻ לכוד מהבחירה</button></label>
			<textarea class="tsk-ow-body" rows="6" placeholder="סמנו בעכבר את המייל שברצונכם להשיב לו ולחצו ↻, או הדביקו כאן"></textarea>
			<label class="tsk-ow-lbl">הנחיה (לא חובה), למשל "בקשו דחייה של שבוע"</label>
			<input class="tsk-ow-instr" placeholder="הנחיה חופשית" />
			<div class="tsk-ow-row"><span>טון:</span>
				<button type="button" data-t="formal">רשמי</button>
				<button type="button" data-t="polite">מנומס</button>
				<button type="button" data-t="brief">קצר</button>
			</div>
			<div class="tsk-ow-row tsk-ow-actions">
				<button type="button" class="tsk-ow-go"></button>
				<button type="button" class="tsk-ow-close">סגור</button>
			</div>
			<div class="tsk-ow-note" role="status" aria-live="polite"></div>
			<div class="tsk-ow-draft">
				<button type="button" class="tsk-ow-todraft">📝 לשמור תשובה כטיוטה ב-Outlook…</button>
				<small>פותח דף של התוסף שמתחבר לחשבון (בהסכמתך), קורא רק את המייל הזה כשתלחצו, ושומר טיוטה. לא שולח.</small>
			</div>`;
		document.body.appendChild(pop);
		const subjEl = pop.querySelector(".tsk-ow-subj") as HTMLInputElement;
		const bodyEl = pop.querySelector(".tsk-ow-body") as HTMLTextAreaElement;
		const instrEl = pop.querySelector(".tsk-ow-instr") as HTMLInputElement;
		const goBtn = pop.querySelector(".tsk-ow-go") as HTMLButtonElement;
		const note = pop.querySelector(".tsk-ow-note") as HTMLElement;
		subjEl.value = cap.subject;
		bodyEl.value = cap.body;

		// Re-read the current selection into the box — the reliable way to grab the exact email on any Outlook layout.
		(pop.querySelector(".tsk-ow-recap") as HTMLButtonElement).addEventListener("click", () => {
			const c = captureEmail();
			if (c.body) {
				bodyEl.value = c.body;
				if (c.subject) subjEl.value = c.subject;
				note.textContent = "✓ נלכד. בדקו שזה המייל הנכון ואז נסחו.";
			} else {
				note.textContent = "סמנו קודם בעכבר את גוף המייל (או הדביקו אותו בתיבה), ואז לחצו ↻.";
			}
		});

		const refresh = async () => {
			const {ai_provider} = (await chrome.storage.local.get({ai_provider: "claude"})) as {ai_provider: Provider};
			const prov: Provider = (["claude", "chatgpt", "gemini", "perplexity", "copy"] as Provider[]).includes(
				ai_provider
			)
				? ai_provider
				: "claude";
			goBtn.textContent = prov === "copy" ? "📋 העתק פרומפט" : `✨ נסח ב-${NAME[prov]}`;
			note.textContent =
				prov === "copy"
					? "הטקסט שלמעלה יועתק כפרומפט. שום דבר לא נשלח מהתוסף."
					: `בלחיצה: הטקסט שלמעלה יישלח ל-${NAME[prov]} כדי לנסח טיוטה. הטיוטה תיווצר בצ'אט — העתיקו אותה ל-Outlook. התוסף לא שולח את המייל.`;
			pop.querySelectorAll<HTMLElement>("[data-t]").forEach((b) =>
				b.classList.toggle("sel", b.dataset.t === tone)
			);
			return prov;
		};
		pop.querySelectorAll<HTMLElement>("[data-t]").forEach((b) =>
			b.addEventListener("click", () => {
				tone = b.dataset.t!;
				void refresh();
			})
		);
		goBtn.addEventListener("click", async () => {
			const prov = await refresh();
			if (!bodyEl.value.trim()) {
				note.textContent = "לא נלכד טקסט מהמייל. סמנו בעכבר את גוף המייל ולחצו ↻, או הדביקו אותו בתיבה.";
				bodyEl.focus();
				return;
			}
			const prompt = buildPrompt(subjEl.value, bodyEl.value, tone, instrEl.value.trim());
			const make = AI_URL[prov];
			// A long email doesn't fit in the chat link. Claude/ChatGPT get it as an attached .txt (the instruction
			// is prefilled), so it isn't left only on the clipboard.
			if (prompt.length > URL_PREFILL_MAX && (prov === "claude" || prov === "chatgpt")) {
				const instruction = buildInstruction(tone, instrEl.value.trim(), "file");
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
				note.textContent = r?.ok
					? `✓ נפתח ב-${NAME[prov]} עם ההוראה, והמייל מצורף כקובץ טקסט. העתיקו משם את הטיוטה ל-Outlook.`
					: "לא הצלחתי לפתוח את הצ'אט. נסו שוב.";
				return;
			}
			const copied = await copyText(prompt);
			if (!make) {
				note.textContent = copied ? "✓ הפרומפט הועתק — הדביקו בכל צ'אט AI" : "ההעתקה נכשלה";
				return;
			}
			const prefill = canPrefill(prov) && prompt.length <= URL_PREFILL_MAX;
			window.open(make(prefill ? prompt : ""), "_blank", "noopener");
			note.textContent = prefill
				? "✓ נפתח בצ'אט. העתיקו משם את הטיוטה ל-Outlook."
				: copied
					? `✓ הפרומפט הועתק — הדביקו (Ctrl/⌘+V) בצ'אט של ${NAME[prov]} שנפתח.`
					: "ההעתקה נכשלה — העתיקו ידנית מהתיבה למעלה.";
		});
		(pop.querySelector(".tsk-ow-close") as HTMLButtonElement).addEventListener("click", () => pop.remove());
		// Opens the drafts page. Nothing from the email is passed here: the background takes only the open message's
		// id from this tab's address, and the page reads it from the mailbox only when the user clicks there.
		(pop.querySelector(".tsk-ow-todraft") as HTMLButtonElement).addEventListener("click", async () => {
			const r = (await chrome.runtime.sendMessage({type: "tfdl_open_outlook_draft"}).catch(() => null)) as {
				ok?: boolean;
			} | null;
			if (!r?.ok) note.textContent = "לא הצלחתי לפתוח את דף הטיוטות. נסו מהחלון של התוסף.";
		});
		void refresh();
		bodyEl.focus();
	}

	function addButton() {
		if (document.getElementById("tsk-ow-btn")) return;
		const btn = document.createElement("button");
		btn.id = "tsk-ow-btn";
		btn.type = "button";
		btn.textContent = "✨ נסח תשובה";
		btn.title = "נסחו תשובה למייל עם AI (הטקסט נשלח רק בלחיצה, והמייל לא נשלח)";
		btn.addEventListener("click", openPopover);
		document.body.appendChild(btn);
	}

	addButton();
	// Outlook is a single-page app; keep the button present as the view changes.
	new MutationObserver(() => addButton()).observe(document.body, {childList: true, subtree: false});
})();
