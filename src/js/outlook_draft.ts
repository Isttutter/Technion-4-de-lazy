// Outlook drafts page: connect (explicit consent) → choose ONE email (explicit click) → see it as plain text → write a
// reply or a new email (optionally with AI help, showing exactly what goes to the AI) → review → save as a DRAFT.
// Nothing is ever sent: outlook_graph.ts allows only the read and draft endpoints and never requests Mail.Send.
// Tokens live in chrome.storage.session (memory only, cleared when the browser closes); content scripts can't read it.
import {
	type Account,
	type Message,
	type Tokens,
	DraftOnlyError,
	GraphError,
	OutlookClient,
	ReconnectError,
	WrongTenantError,
	configProblem,
	parseAddresses,
} from "./outlook_graph";
import {type Provider, RTL_RULES, sendToAI} from "./ai_shared";
import {resolveTheme} from "./utils";
import {hideNext, showNext} from "./next_step";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const {theme, ai_provider} = (await chrome.storage.local.get({theme: "auto", ai_provider: "claude"})) as {
	theme: "light" | "dark" | "auto";
	ai_provider: Provider;
};
resolveTheme(theme);

const GRAPH_ORIGIN = "https://graph.microsoft.com/*";
const PROVIDER_NAME: Record<Provider, string> = {
	claude: "Claude",
	chatgpt: "ChatGPT",
	gemini: "Gemini",
	perplexity: "Perplexity",
	copy: "הלוח (העתקה בלבד)",
};
const provider: Provider = ai_provider in PROVIDER_NAME ? ai_provider : "claude";
// The open email's id, passed by the Outlook button (only the id, never content). Read only on click.
const openMessageId = new URLSearchParams(location.search).get("mid") ?? "";

const msg = (text: string, err = false) => {
	$("msg").textContent = text;
	$("msg").classList.toggle("err", err);
};

function redirectUri(): string {
	try {
		return chrome.identity.getRedirectURL();
	} catch {
		return `https://${chrome.runtime.id}.chromiumapp.org/`;
	}
}

const store = {
	getTokens: async () => ((await chrome.storage.session.get("ol_tokens")).ol_tokens as Tokens | undefined) ?? null,
	setTokens: async (t: Tokens | null) =>
		t ? chrome.storage.session.set({ol_tokens: t}) : chrome.storage.session.remove("ol_tokens"),
	getAccount: async () => ((await chrome.storage.local.get("ol_account")).ol_account as Account | undefined) ?? null,
	setAccount: async (a: Account | null) =>
		a ? chrome.storage.local.set({ol_account: a}) : chrome.storage.local.remove("ol_account"),
};

let client: OutlookClient | null = null;
function getClient(): OutlookClient {
	client ??= new OutlookClient({
		config: __OUTLOOK__,
		redirectUri: redirectUri(),
		launchAuth: async (url, interactive) => {
			const r = await chrome.identity.launchWebAuthFlow({url, interactive});
			if (!r) throw new Error("no response");
			return r;
		},
		fetch: (...a) => fetch(...a),
		store,
	});
	return client;
}

/** Plain-language messages for the errors a student can hit. */
function explain(e: unknown): string {
	if (e instanceof DraftOnlyError) return "הפעולה נחסמה: התוסף רק קורא מייל שבחרת ושומר טיוטות, ולא שולח.";
	if (e instanceof WrongTenantError)
		return "החשבון הזה אינו חשבון טכניון, ולכן לא חוברנו. התחברו עם חשבון הסטודנט שלכם (‎@campus.technion.ac.il). שום דבר לא נשמר.";
	if (e instanceof ReconnectError)
		return e.message === "different account"
			? "הדפדפן מחובר עכשיו ל-Microsoft עם חשבון אחר. מטעמי פרטיות החיבור נותק; התחברו שוב עם החשבון שלכם."
			: "החיבור פג או בוטל. התחברו שוב כדי להמשיך.";
	if (e instanceof GraphError) {
		if (e.status === 403)
			return "ל-Microsoft אין הרשאה לפעולה הזו בחשבון שלך. ייתכן שהארגון (למשל הטכניון) חוסם אפליקציות חיצוניות.";
		if (e.status === 404) return "המייל לא נמצא. ייתכן שהוא נמחק או הועבר. בחרו מייל מהרשימה.";
		if (e.status === 429) return "יותר מדי בקשות ל-Microsoft. חכו דקה ונסו שוב.";
		return `Microsoft החזירה שגיאה (${e.status}${e.code ? `, ${e.code}` : ""}).`;
	}
	const s = e instanceof Error ? e.message : String(e);
	if (/AADSTS50020|AADSTS700016|not exist in tenant|wrong_tenant/i.test(s))
		return "אפשר להתחבר רק עם חשבון טכניון. התחברו עם חשבון הסטודנט שלכם (‎@campus.technion.ac.il).";
	if (/AADSTS65001|AADSTS90094|consent_required|admin/i.test(s))
		return 'הטכניון דורש שמנהל מערכת יאשר את האפליקציה לפני שסטודנטים יוכלו להתחבר. זה לא תלוי בך או בתוסף; עד שיאושר, אפשר להמשיך להשתמש בכפתור "✨ נסח תשובה" ב-Outlook.';
	if (/auth_cancelled|access_denied|did not approve|closed/i.test(s))
		return "ההתחברות לא הושלמה ושום דבר לא נשמר. אם חלון Microsoft הציג שגיאה, ודאו שהתחברתם עם חשבון הטכניון שלכם.";
	if (/AADSTS50011|redirect/i.test(s)) return "כתובת ההפניה לא רשומה באפליקציה ב-Microsoft (ראו OUTLOOK_SETUP).";
	return `משהו השתבש: ${s.slice(0, 200)}`;
}

/** After an error: one way forward, or nothing when there's no useful action (e.g. waiting for admin consent). */
function suggestRecovery(e: unknown) {
	const s = e instanceof Error ? e.message : String(e);
	const reconnect = {label: "התחברות מחדש", run: () => $("connect").click()};
	if (e instanceof WrongTenantError || /AADSTS50020|AADSTS700016|wrong_tenant/i.test(s))
		return showNext("להתחבר שוב, והפעם לבחור בחלון של Microsoft את חשבון הטכניון שלכם.", [reconnect]);
	if (e instanceof ReconnectError) return showNext("להתחבר שוב עם החשבון שלכם.", [reconnect]);
	if (e instanceof GraphError && e.status === 404)
		return showNext("לבחור מייל אחר מהרשימה.", [
			{label: "הצג מיילים אחרונים", run: () => $("list_recent").click()},
		]);
	if (/AADSTS65001|AADSTS90094|consent_required|admin/i.test(s))
		return showNext(
			'לבקש מהתמיכה של הטכניון לאשר את האפליקציה. עד אז אפשר לנסח תשובה עם כפתור "✨ נסח תשובה" ב-Outlook ולשמור אותה ידנית.'
		);
	hideNext();
}

/* ---------------- connection ---------------- */

async function renderConnection() {
	const problem = configProblem(__OUTLOOK__);
	$("cfg_box").hidden = !problem;
	$("conn_box").hidden = !!problem;
	if (problem) {
		$("redirect_uri").textContent = redirectUri();
		for (const id of ["pick_box", "msg_box", "compose_box", "review_box"]) $(id).hidden = true;
		return;
	}
	const account = await store.getAccount();
	const tokens = await store.getTokens();
	const connected = !!account && !!tokens;
	$("conn_status").textContent = connected
		? `✓ מחובר כ-${account.name || account.email} (${account.email})`
		: account
			? `החיבור של ${account.email} פג (מפתחות הגישה נמחקים כשסוגרים את הדפדפן). התחברו שוב.`
			: "לא מחובר.";
	$("connect").textContent = account ? "התחברות מחדש" : "התחברות ל-Outlook";
	$("connect").hidden = connected;
	$("disconnect").hidden = !account;
	$("revoke_note").hidden = !account;
	($("consent") as HTMLDetailsElement).open = !account;
	$("pick_box").hidden = !connected;
	$("read_open").hidden = !openMessageId;
	if (!connected) for (const id of ["msg_box", "compose_box", "review_box"]) $(id).hidden = true;
}

$("connect").addEventListener("click", async () => {
	msg("");
	// Asked on this click only: the sign-in window permission and access to graph.microsoft.com.
	const granted = await chrome.permissions
		.request({permissions: ["identity"], origins: [GRAPH_ORIGIN]})
		.catch(() => false);
	if (!granted) return msg("בלי ההרשאה הזו אי אפשר להתחבר. שום דבר לא השתנה.", true);
	client = null; // chrome.identity exists only now
	try {
		$("connect").setAttribute("disabled", "");
		msg("נפתח חלון ההתחברות של Microsoft…");
		const a = await getClient().connect();
		msg(`✓ מחובר כ-${a.email}.`);
		showNext(
			openMessageId
				? "לקרוא את המייל שפתוח עכשיו ב-Outlook, או לבחור מייל אחר מהרשימה."
				: "לבחור מייל שתרצו לענות עליו, או לכתוב מייל חדש.",
			[
				...(openMessageId ? [{label: "קרא את המייל הפתוח", run: () => $("read_open").click()}] : []),
				{label: "הצג מיילים אחרונים", run: () => $("list_recent").click()},
				{label: "מייל חדש", run: () => $("new_mail").click()},
			]
		);
	} catch (e) {
		msg(explain(e), true);
		suggestRecovery(e);
	} finally {
		$("connect").removeAttribute("disabled");
		await renderConnection();
	}
});

$("disconnect").addEventListener("click", async () => {
	if (client) await client.disconnect();
	else {
		await store.setTokens(null);
		await store.setAccount(null);
	}
	current = null;
	await chrome.permissions.remove({permissions: ["identity"], origins: [GRAPH_ORIGIN]}).catch(() => false);
	client = null;
	$("recent_list").replaceChildren();
	hideNext();
	msg("נותקת. מפתחות הגישה והחשבון נמחקו מהמכשיר הזה.");
	await renderConnection();
});

async function guarded<T>(fn: () => Promise<T>): Promise<T | undefined> {
	try {
		return await fn();
	} catch (e) {
		msg(explain(e), true);
		if (e instanceof ReconnectError) await renderConnection();
		suggestRecovery(e);
		return undefined;
	}
}

/* ---------------- choosing and reading one email ---------------- */

let current: Message | null = null;
const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleString("he-IL") : "");
const who = (p: {name: string; address: string}) => (p.name ? `${p.name} <${p.address}>` : p.address);

async function readMessage(id: string) {
	msg("קורא את המייל שבחרת…");
	const m = await guarded(() => getClient().getMessage(id));
	if (!m) return;
	current = m;
	// Untrusted content: shown only through textContent, never as HTML.
	$("msg_from").textContent = who(m.from);
	$("msg_to").textContent = [...m.to, ...m.cc].map(who).join(", ");
	$("msg_date").textContent = fmtDate(m.received);
	$("msg_subject").textContent = m.subject || "(ללא נושא)";
	$("msg_body").textContent = m.body || "(המייל ריק)";
	$("msg_box").hidden = false;
	setMode("reply");
	msg("✓ זה המייל שנקרא. בדקו שזה הנכון, ואז כתבו את הטיוטה.");
	suggestReplyKind(m);
}

$("read_open").addEventListener("click", () => readMessage(openMessageId));
$("list_recent").addEventListener("click", async () => {
	msg("טוען את רשימת המיילים (נושא, שולח ותאריך בלבד)…");
	const list = await guarded(() => getClient().listRecent(15));
	if (!list) return;
	const ul = $("recent_list");
	ul.replaceChildren(
		...list.map((s) => {
			const li = document.createElement("li");
			const b = document.createElement("button");
			b.type = "button";
			b.dir = "auto";
			b.textContent = s.subject || "(ללא נושא)";
			const small = document.createElement("small");
			small.textContent = `${who(s.from)} · ${fmtDate(s.received)}`;
			b.append(small);
			b.addEventListener("click", () => readMessage(s.id));
			li.append(b);
			return li;
		})
	);
	msg(list.length ? `✓ ${list.length} מיילים. בחרו אחד כדי לקרוא אותו.` : "תיבת הדואר הנכנס ריקה.");
});
$("new_mail").addEventListener("click", () => {
	hideNext();
	current = null;
	$("msg_box").hidden = true;
	setMode("new");
	$("to").focus();
});

/** Reply or reply-all, from the recipients only (never from the content). */
async function suggestReplyKind(m: Message) {
	const me = ((await store.getAccount())?.email ?? "").toLowerCase();
	const sender = m.from.address.toLowerCase();
	const others = [...m.to, ...m.cc].filter((p) => {
		const a = p.address.toLowerCase();
		return a && a !== me && a !== sender;
	});
	const write = {label: "לכתיבת התשובה", run: () => $("body").focus()};
	if (others.length)
		showNext(
			`במייל יש עוד ${others.length === 1 ? "נמען אחד" : `${others.length} נמענים`} מלבדך ומלבד השולח. אם התשובה נוגעת לכולם, בחרו "תשובה לכולם"; אחרת "תשובה לשולח" (מסומן).`,
			[{label: "תשובה לכולם", run: () => (setMode("replyAll"), $("body").focus())}, write]
		);
	else showNext(`רק את/ה והשולח במייל, אז "תשובה לשולח" מתאימה. כתבו את התשובה ובדקו אותה לפני השמירה.`, [write]);
}

/* ---------------- composing ---------------- */

type Mode = "reply" | "replyAll" | "new";
let mode: Mode = "reply";
function setMode(m: Mode) {
	mode = current ? m : "new";
	document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((r) => {
		r.checked = r.value === mode;
		r.disabled = !current && r.value !== "new";
	});
	$("new_fields").hidden = mode !== "new";
	$("reply_info").textContent =
		mode === "new" || !current
			? ""
			: `התשובה תישמר כטיוטה ל-${mode === "replyAll" ? "כל המשתתפים" : who(current.from)}, בנושא "RE: ${current.subject}".`;
	$("compose_box").hidden = false;
	$("review_box").hidden = true;
	$("result_box").hidden = true;
	refreshAIPrompt();
}
document
	.querySelectorAll<HTMLInputElement>('input[name="mode"]')
	.forEach((r) => r.addEventListener("change", () => setMode(r.value as Mode)));

const TEMPLATES: Record<string, (name: string) => string> = {
	formal: (n) => `שלום ${n || "רב"},\n\n\n\nבברכה,\n[שם מלא]`,
	polite: (n) => `היי${n ? ` ${n}` : ""},\n\nתודה על המייל.\n\n\nתודה רבה,\n[שם]`,
	brief: (n) => `שלום${n ? ` ${n}` : ""},\n\n\n\n[שם]`,
};
let tone = "polite";
document.querySelectorAll<HTMLButtonElement>("[data-t]").forEach((b) =>
	b.addEventListener("click", () => {
		tone = b.dataset.t ?? "polite";
		document
			.querySelectorAll<HTMLButtonElement>("[data-t]")
			.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
		const body = $<HTMLTextAreaElement>("body");
		const tpl = TEMPLATES[tone]((mode !== "new" && current?.from.name.split(" ")[0]) || "");
		// Never overwrite what the user wrote without asking.
		if (body.value.trim() && !confirm("להחליף את מה שכתוב בתיבה בתבנית?")) return;
		body.value = tpl;
		body.focus();
		refreshAIPrompt();
	})
);

/* ---------------- optional AI help: shows exactly what will be shared ---------------- */

$("ai_name").textContent = PROVIDER_NAME[provider];
$("ai_send").textContent = provider === "copy" ? "📋 העתקה ללוח" : `שליחה ל-${PROVIDER_NAME[provider]}`;
let promptEdited = false;
$("ai_prompt").addEventListener("input", () => (promptEdited = true));
$("ai_instr").addEventListener("input", () => {
	promptEdited = false;
	refreshAIPrompt();
});
function refreshAIPrompt() {
	if (promptEdited) return;
	const toneHe = tone === "formal" ? "רשמי ומכובד" : tone === "brief" ? "קצר וענייני" : "מנומס וידידותי";
	const instr = $<HTMLInputElement>("ai_instr").value.trim();
	const draft = $<HTMLTextAreaElement>("body").value.trim();
	const parts = [
		mode !== "new" && current
			? `נסח/י עבורי תשובה בעברית למייל שלמטה, בטון ${toneHe}.`
			: `נסח/י עבורי מייל בעברית, בטון ${toneHe}.`,
		instr ? `הנחיה נוספת: ${instr}.` : "",
		"כתוב/כתבי טקסט שלם עם פנייה וסגירה. היכן שחסר מידע, השאר/י סוגריים מרובעים למילוי. החזר/י רק את גוף המייל.",
		RTL_RULES,
		draft ? `=== הטיוטה שלי עד עכשיו ===\n${draft}` : "",
		mode !== "new" && current
			? `=== המייל שקיבלתי ===\nמאת: ${current.from.name || current.from.address}\nנושא: ${current.subject}\n\n${current.body}`
			: `נושא: ${$<HTMLInputElement>("subject").value}`,
	];
	$<HTMLTextAreaElement>("ai_prompt").value = parts.filter(Boolean).join("\n\n");
}
$("body").addEventListener("change", refreshAIPrompt);
$("ai_box").addEventListener("toggle", refreshAIPrompt);
$("ai_send").addEventListener("click", async () => {
	const text = $<HTMLTextAreaElement>("ai_prompt").value.trim();
	if (!text) return msg("אין מה לשלוח.", true);
	const r = await sendToAI(text, provider);
	msg(`${r.msg} — העתיקו את הטיוטה מהצ'אט לתיבת התוכן כאן, ובדקו אותה לפני השמירה.`, !r.ok);
});

/* ---------------- review, then create the draft ---------------- */

type Pending = {mode: Mode; to: string[]; subject: string; text: string; messageId: string};
let pending: Pending | null = null;

$("review").addEventListener("click", () => {
	const text = $<HTMLTextAreaElement>("body").value;
	if (!text.trim()) return msg("תוכן הטיוטה ריק.", true);
	let to: string[] = [];
	let subject = "";
	if (mode === "new") {
		const a = parseAddresses($<HTMLInputElement>("to").value);
		if (a.bad.length) return msg(`כתובת לא תקינה: ${a.bad.join(", ")}`, true);
		to = a.ok;
		subject = $<HTMLInputElement>("subject").value.trim();
	} else if (!current) return msg("בחרו קודם מייל להשיב עליו.", true);
	pending = {mode, to, subject, text, messageId: current?.id ?? ""};
	$("rv_mode").textContent = mode === "new" ? "מייל חדש" : mode === "replyAll" ? "תשובה לכולם" : "תשובה לשולח";
	$("rv_to").textContent =
		mode === "new"
			? to.join(", ") || "(בלי נמענים — אפשר להוסיף ב-Outlook)"
			: mode === "replyAll"
				? "כל המשתתפים במייל המקורי"
				: who(current!.from);
	$("rv_subject").textContent = mode === "new" ? subject || "(ללא נושא)" : `RE: ${current!.subject}`;
	$("rv_body").textContent = text;
	$("rv_quote_note").hidden = mode === "new";
	$("compose_box").hidden = true;
	$("review_box").hidden = false;
	$("result_box").hidden = true;
	hideNext();
	msg("");
	$("create").focus();
});
$("back").addEventListener("click", () => {
	pending = null;
	$("review_box").hidden = true;
	$("compose_box").hidden = false;
	$("body").focus();
});

$("create").addEventListener("click", async () => {
	const p = pending;
	if (!p) return;
	$("create").setAttribute("disabled", "");
	msg("שומר טיוטה ב-Outlook…");
	const r = await guarded(() =>
		p.mode === "new"
			? getClient().createNewDraft({to: p.to, subject: p.subject, text: p.text})
			: getClient().createReplyDraft(p.messageId, p.text, p.mode === "replyAll")
	);
	$("create").removeAttribute("disabled");
	if (!r) return;
	pending = null;
	$("review_box").hidden = true;
	const link = $<HTMLAnchorElement>("open_draft");
	if (r.webLink) link.href = r.webLink;
	$("result_box").hidden = !r.webLink;
	msg(
		`✓ הטיוטה נשמרה בתיקיית "טיוטות". היא לא נשלחה.${r.webLink ? "" : " פתחו את Outlook ← טיוטות כדי לראות אותה."}`
	);
	showNext(
		r.webLink
			? "לפתוח את הטיוטה ב-Outlook, לבדוק אותה ולשלוח משם בעצמכם כשתרצו. התוסף לא ישלח אותה."
			: "לפתוח את Outlook ← טיוטות, לבדוק את הטיוטה ולשלוח משם בעצמכם כשתרצו.",
		[{label: "טיוטה נוספת", run: startOver}]
	);
	if (r.webLink) link.focus();
});

/** Back to choosing an email; the saved draft stays in Outlook. */
function startOver() {
	current = null;
	for (const id of ["msg_box", "compose_box", "review_box"]) $(id).hidden = true;
	$("result_box").hidden = true;
	$<HTMLTextAreaElement>("body").value = "";
	msg("");
	$("list_recent").focus();
}

await renderConnection();
