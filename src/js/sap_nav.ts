// "🧭 ניווט ב־SAP": a small guide for the Technion SAP student portal (portalex).
// Lists common tasks; for each one it can click through the portal menus for you ("הובל אותי"),
// shows the path in words, and links to the official guide. Self-contained content script (no imports).
(async function () {
	if (window.top !== window.self) return;
	if (document.getElementById("tsk-sapnav-root")) return;
	const {sap_nav} = (await chrome.storage.local.get({sap_nav: true})) as {sap_nav: boolean};
	if (!sap_nav) return;

	type Task = {
		title: string;
		keys: string;
		path?: string[]; // labels to click, in order, inside the portal
		steps: string; // the path in words (HTML)
		links?: [string, string][];
	};
	const UG = "https://ugportal.technion.ac.il";
	const TASKS: Task[] = [
		{
			title: "📚 רישום לקורסים",
			keys: "רישום הרשמה קורס מקצוע קבוצה הזמנה קטלוג",
			path: ["קמפוס", "קטלוג קורסים מקוון"],
			steps: "קמפוס ← <b>קטלוג קורסים מקוון</b> ← מחפשים את המקצוע ← שומרים אותו ב<b>פריטים שנבחרו</b> ← בלשונית פריטים שנבחרו לוחצים <b>הרשם למקצוע</b> ← בוחרים קבוצה ← <b>הזמן</b>. אפשר לשמור מקצועות מראש, עוד לפני שחלון הרישום נפתח.",
			links: [
				[
					"מדריך הרישום הרשמי (PDF)",
					`${UG}/wp-content/uploads/2024/08/עזר-לסטודנט-קטלוג-מקוון-ורישום-לקורסים-31.7.24.pdf`,
				],
				["מידע על מועדי הרישום", `${UG}/?p=13307`],
			],
		},
		{
			title: "🗓️ הקורסים שלי והזמנות",
			keys: "הקורסים שלי מערכת שעות ביטול הסרה עריכה הזמנה",
			path: ["קמפוס", "הקורסים שלי"],
			steps: "קמפוס ← <b>הקורסים שלי</b>: רואים מה נרשמת אליו, עוקבים אחרי ההזמנה, משנים קבוצה או מבטלים רישום.",
		},
		{
			title: "📝 הגשת בקשה (ערעור, מועד מיוחד, מילואים…)",
			keys: "בקשה בקשות ערעור מועד מיוחד דחייה מילואים התאמות גיליון ציונים",
			path: ["קמפוס", "הבקשות שלי"],
			steps: "קמפוס ← <b>הבקשות שלי</b> ← הכפתור הקטן בפינה ליצירת <b>בקשה חדשה</b> ← בוחרים את סוג הבקשה וממלאים. שם גם רואים את הסטטוס של בקשות קודמות.",
			links: [
				[
					"מדריך: בקשה לגיליון ציונים (PDF)",
					"https://ece.technion.ac.il/wp-content/uploads/2026/01/הגשת-בקשה-לגיליון-ציונים-במערכת-סאפ-.pdf",
				],
			],
		},
		{
			title: "📦 הורדת כל המסמכים מהבקשות שלי",
			keys: "הורדה להוריד קבצים מסמכים תעודת ציונים אישור zip בקשות download files",
			steps: "פותחים את <b>הבקשות שלי</b> ולוחצים למטה על <b>📦 כל הקבצים של הבקשה</b>, או על <b>🗂️ הקבצים מכל הבקשות</b>. הכול נשמר בקובץ <bdi>ZIP</bdi> אחד.",
			links: [
				[
					"פתח את הבקשות שלי",
					"https://portalex.technion.ac.il/sap/bc/ui5_ui5/sap/her_myrequest/index.html?sap-language=HE",
				],
			],
		},
		{
			title: "📄 אישור לימודים / גיליון ציונים רשמי",
			keys: "אישור לימודים גיליון ציונים תעודה מסמך רשמי",
			steps: "את האישורים הרשמיים מוציאים באתר שירותי הסטודנטים: <b>Transcripts and Certificates</b> (אישורים וגיליונות).",
			links: [["שירותי הסטודנטים", "https://students.technion.ac.il/"]],
		},
		{
			title: "🧾 כרטיס נבחן ומועדי בחינות",
			keys: "בחינה בחינות מועד כרטיס נבחן חדר",
			steps: "באתר שירותי הסטודנטים: <b>Exams Card</b> (כרטיס נבחן) — כל הבחינות הקרובות, מועדים וחדרים.",
			links: [["שירותי הסטודנטים", "https://students.technion.ac.il/"]],
		},
		{
			title: "💯 ציונים וסריקות בחינות",
			keys: "ציון ציונים סריקה מחברת בחינה",
			steps: "ציונים וסריקות של מחברות הבחינה נמצאים באתר הציונים, בדף של כל קורס.",
			links: [["אתר הציונים", "https://grades.technion.ac.il/"]],
		},
		{
			title: "📖 כל המדריכים הרשמיים ל־SAP",
			keys: "מדריך עזרה הדרכה sap",
			steps: "הלימודים לתואר ראשון מרכזים את כל מדריכי SAP: רישום, בקשות, ציונים ועוד.",
			links: [["מדריכי SAP לסטודנטים", `${UG}/en/training-aids-for-sap-program/`]],
		},
	];

	/* ---------- finding portal elements, including inside same-origin iframes ---------- */
	const norm = (s: string | null | undefined) => (s ?? "").replace(/[\s\u00a0]+/g, " ").trim();
	function docs(root: Document = document, out: Document[] = []): Document[] {
		out.push(root);
		for (const f of Array.from(root.querySelectorAll("iframe, frame")) as HTMLIFrameElement[]) {
			try {
				if (f.contentDocument) docs(f.contentDocument, out);
			} catch {
				/* cross-origin frame */
			}
		}
		return out;
	}
	const visible = (el: Element) => {
		const r = (el as HTMLElement).getBoundingClientRect?.();
		return !!r && r.width > 0 && r.height > 0;
	};
	const CLICKABLE =
		"a, button, [role=tab], [role=button], [role=link], [role=menuitem], [role=treeitem], li, span, div";
	function findByLabel(label: string): HTMLElement | null {
		const want = norm(label);
		let best: HTMLElement | null = null;
		for (const d of docs()) {
			for (const el of Array.from(d.querySelectorAll<HTMLElement>(CLICKABLE))) {
				if (el.closest("#tsk-sapnav-root")) continue;
				const own = norm(el.getAttribute("aria-label")) || norm(el.getAttribute("title")) || norm(el.innerText);
				if (own !== want || !visible(el)) continue;
				// Prefer the innermost match that is (or sits in) something clickable.
				const target =
					el.closest<HTMLElement>("a, button, [role=tab], [role=button], [role=link], [role=menuitem]") ?? el;
				if (!best || best.contains(target)) best = target;
			}
		}
		return best;
	}
	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
	async function waitFor(label: string, ms = 9000): Promise<HTMLElement | null> {
		const end = Date.now() + ms;
		while (Date.now() < end) {
			const el = findByLabel(label);
			if (el) return el;
			await sleep(350);
		}
		return null;
	}
	function flash(el: HTMLElement) {
		const prev = el.style.outline;
		el.style.outline = "3px solid #0866ff";
		el.scrollIntoView({block: "center", behavior: "smooth"});
		setTimeout(() => (el.style.outline = prev), 2500);
	}

	/* ---------- UI ---------- */
	const host = document.createElement("div");
	host.id = "tsk-sapnav-root";
	host.style.cssText = "all:initial;position:fixed;bottom:16px;right:16px;z-index:2147483646";
	const root = host.attachShadow({mode: "open"});
	root.innerHTML = `
<style>
:host{--a:#0866ff;--bg:#fff;--t:#050505;--m:#65676b;--s:#f0f2f5;--b:#e4e6eb}
@media (prefers-color-scheme:dark){:host{--bg:#242526;--t:#e4e6eb;--m:#b0b3b8;--s:#3a3b3c;--b:#3e4042}}
.panel{font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
.fab{all:unset;font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif;cursor:pointer;background:var(--a);color:#fff;font-weight:700;font-size:14px;padding:10px 16px;border-radius:999px;box-shadow:0 6px 18px rgb(0 0 0/25%)}
.panel{display:none;position:absolute;bottom:52px;right:0;width:360px;max-height:70vh;overflow:auto;background:var(--bg);color:var(--t);border-radius:12px;box-shadow:0 12px 28px rgb(0 0 0/25%);direction:rtl;text-align:right}
.panel.open{display:block}
.hd{position:sticky;top:0;background:var(--bg);padding:12px 14px 8px;border-bottom:1px solid var(--b)}
.hd b{font-size:15px}
input{box-sizing:border-box;width:100%;margin-top:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--b);background:var(--s);color:var(--t);font:inherit;font-size:13.5px}
.task{border-bottom:1px solid var(--b);padding:10px 14px}
.task summary{cursor:pointer;font-weight:600;font-size:14px;list-style:none}
.task summary::-webkit-details-marker{display:none}
.steps{font-size:13px;line-height:1.7;color:var(--t);margin:8px 0}
.row{display:flex;flex-wrap:wrap;gap:6px}
.go{all:unset;cursor:pointer;background:var(--a);color:#fff;font-size:12.5px;font-weight:600;padding:5px 12px;border-radius:999px}
.lnk{all:unset;cursor:pointer;background:var(--s);color:var(--t);font-size:12.5px;padding:5px 12px;border-radius:999px}
.msg{font-size:12.5px;color:var(--m);margin-top:6px;min-height:1em}
.ft{padding:10px 14px;font-size:12px;color:var(--m);line-height:1.6}
.hide{display:none}
</style>
<div class="panel" id="panel">
  <div class="hd"><b>🧭 ניווט ב־SAP</b><input id="q" placeholder="מה אתה מחפש? (רישום, בקשה, אישור…)" /></div>
  <div id="list"></div>
  <div class="ft">"הובל אותי" לוחץ בשבילך על התפריטים בפורטל. אם הוא לא מוצא משהו, הוא מסמן איפה לחפש.<br>לא מוצא? כפתור ה־AI בפינה השנייה שולח את המסך ל־Claude כדי שיסביר, ועם המחבר של Claude Desktop הוא יכול גם ללחוץ בשבילך.</div>
</div>
<button class="fab" id="fab">🧭 ניווט ב־SAP</button>`;
	const $ = (id: string) => root.getElementById(id) as HTMLElement;
	const list = $("list");

	for (const t of TASKS) {
		const d = document.createElement("details");
		d.className = "task";
		d.dataset.keys = `${t.title} ${t.keys}`;
		const links = (t.links ?? [])
			.map(
				([label, url]) =>
					`<a class="lnk" href="${encodeURI(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`
			)
			.join("");
		d.innerHTML = `<summary>${t.title}</summary><div class="steps">${t.steps}</div><div class="row">${
			t.path ? '<button class="go">הובל אותי</button>' : ""
		}${links}</div><div class="msg"></div>`;
		const msg = d.querySelector(".msg") as HTMLElement;
		d.querySelector(".go")?.addEventListener("click", async () => {
			for (const label of t.path ?? []) {
				msg.textContent = `מחפש את "${label}"…`;
				const el = await waitFor(label);
				if (!el) {
					msg.textContent = `לא מצאתי את "${label}" במסך הזה. ודא שאתה מחובר לפורטל ובדף הראשי, ולחץ עליו בעצמך.`;
					return;
				}
				flash(el);
				el.click();
				await sleep(900);
			}
			msg.textContent = "✓ הגעת. המשך לפי השלבים למעלה.";
		});
		list.appendChild(d);
	}

	$("q").addEventListener("input", () => {
		const q = norm(($("q") as HTMLInputElement).value).toLowerCase();
		for (const d of Array.from(list.children) as HTMLElement[]) {
			d.classList.toggle(
				"hide",
				!!q && !q.split(" ").every((w) => (d.dataset.keys ?? "").toLowerCase().includes(w))
			);
		}
	});
	$("fab").addEventListener("click", () => $("panel").classList.toggle("open"));

	(document.body ?? document.documentElement).appendChild(host);
})();
