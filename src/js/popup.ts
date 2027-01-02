import {CommonPopup} from "./common_popup.js";
import {AI_ADVICE, PROVIDER_KEYS, PROVIDER_NAME, type Provider, asProvider} from "./ai_shared.js";
import {normalize, scoreItem} from "./search_match.js";
import {aliasesFor} from "./search_aliases.js";
import {resetBadge, reverseString, xorStrings} from "./utils.js";

function makeTabsClicky(tabs: NodeListOf<HTMLDivElement>, popup: HTMLDivElement[]) {
	for (let i = 0; i < tabs.length; i++) {
		tabs[i].addEventListener("click", () => {
			if (tabs[i].classList.contains("current")) return;
			for (let j = 0; j < tabs.length; j++) {
				tabs[j].className = j === i ? "tab current" : "tab";
				popup[j].style.display = j === i ? "block" : "none";
			}
		});
	}
}

async function setup() {
	const badgeColours = await chrome.action.getBadgeBackgroundColor({});
	if (badgeColours[0] === 215 && badgeColours[1] === 0 && badgeColours[2] === 34)
		// Error colours
		(document.getElementById("bus_error") as HTMLDivElement).style.display = "block";
	await resetBadge();

	const mainScreen = document.getElementById("tools_and_links") as HTMLDivElement,
		printScreen = document.getElementById("print") as HTMLDivElement,
		appsScreen = document.getElementById("apps") as HTMLDivElement;
	const screenTransitions = [
		{button: "gotoPrint", from: mainScreen, to: printScreen},
		{button: "gotoApps", from: mainScreen, to: appsScreen},
		{button: "returnFromPrint", from: printScreen, to: mainScreen},
		{button: "returnFromApps", from: appsScreen, to: mainScreen},
	];
	screenTransitions.forEach((linkObject) => {
		document.getElementById(linkObject.button)!.addEventListener("click", () => {
			linkObject.to.style.display = "block";
			linkObject.from.style.display = "none";
		});
	});

	const popup_window: chrome.windows.CreateData = {
			type: "popup",
			focused: true,
			state: "normal",
			url: "../html/organizer.html",
			height: Math.min(window.screen.height - 40, 720),
			width: Math.min(window.screen.width - 20, 1200),
			top: 0,
			left: 0,
		},
		toolLinks = (document.getElementById("tools_content") as HTMLDivElement).querySelectorAll("a");
	popup_window.top = parseInt(((window.screen.height - (popup_window.height as number)) / 2).toString());
	popup_window.left = parseInt(((window.screen.width - (popup_window.width as number)) / 2).toString());
	(document.getElementById("release_notes") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/release_notes.html"})
	);
	(document.getElementById("organizer") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.windows.create(popup_window)
	);
	(document.getElementById("calculator") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/calculator.html"})
	);
	(document.getElementById("slides") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/slides.html"})
	);
	(document.getElementById("video_study") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/video.html"})
	);
	// The account-based drafts page exists only in builds with a Microsoft app (config/outlook.json clientId).
	const outlookDraftLink = document.getElementById("outlook_draft") as HTMLAnchorElement;
	if (__OUTLOOK__.clientId)
		outlookDraftLink.addEventListener("click", () => chrome.tabs.create({url: "../html/outlook_draft.html"}));
	else outlookDraftLink.remove();
	(document.getElementById("today_view") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/today.html"})
	);
	(document.getElementById("focus_mode") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/focus.html"})
	);
	// Calm music lives in the study page so it keeps playing after the popup closes.
	(document.getElementById("calm_music") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/focus.html#calm"})
	);
	// The timer lives in the study page too, so it keeps counting after the popup closes.
	(document.getElementById("timer_btn") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/focus.html#timer"})
	);
	(document.getElementById("learn_profile_btn") as HTMLAnchorElement).addEventListener("click", () =>
		chrome.tabs.create({url: "../html/learn.html"})
	);
	// Tools that open an inner popup page (p_<id>.html). Matched by id, not position, so new items can't shift them.
	const innerPages = new Set(["cal_moodle", "cal_cs", "cal_webwork", "recordings", "buses", "food", "downloads"]);
	for (const link of Array.from(toolLinks)) {
		if (!innerPages.has(link.id)) continue;
		link.addEventListener("click", () => (window.location.href = `../html/p_${link.id}.html`));
	}

	const printTabs = (document.getElementById("print_tabs") as HTMLDivElement).querySelectorAll("div"),
		pages = [
			document.getElementById("single_page"),
			document.getElementById("double_page"),
			document.getElementById("quadruple_page"),
		] as HTMLDivElement[];
	decorateLinks();
	// The search box sits above the tabs, so look the tab bar and its two panes up by id.
	makeTabsClicky(document.querySelectorAll<HTMLDivElement>("#tabs > .tab"), [
		document.getElementById("tools_content") as HTMLDivElement,
		document.getElementById("links_content") as HTMLDivElement,
	]);
	makeTabsClicky(printTabs, pages);

	((document.getElementById("cant_login") as HTMLDivElement).querySelector("u") as HTMLElement).addEventListener(
		"click",
		async () => {
			try {
				await chrome.runtime.openOptionsPage();
			} catch (err) {
				console.error("TPP: failed to open options page", err);
				window.open("../html/options.html", "_blank");
			}
		}
	);

	const quick_login_toggle = document.getElementById("quick_login_toggle") as HTMLInputElement,
		mute_alerts_toggle = document.getElementById("mute_alerts_toggle") as HTMLInputElement;
	quick_login_toggle.addEventListener(
		"change",
		async () => await chrome.storage.local.set({quick_login: quick_login_toggle.checked})
	);
	mute_alerts_toggle.addEventListener(
		"change",
		async () => await chrome.storage.local.set({alerts_sound: mute_alerts_toggle.checked})
	);

	const storageData: StorageData = await chrome.storage.local.get({
		enable_login: false,
		quick_login: true,
		alerts_sound: true,
		email_preference: "gmail",
		moodle_cal_enabled: true,
		cal_seen: 0,
		cs_cal_enabled: false,
		uidn_arr: ["", ""],
		webwork_cal_enabled: false,
		dl_current: 0,
		username: "",
		email_server: true,
		custom_name: "",
		custom_link: "",
	});
	quick_login_toggle.checked = storageData.quick_login;
	mute_alerts_toggle.checked = storageData.alerts_sound;
	(document.getElementById("cant_login") as HTMLDivElement).style.display = storageData.enable_login
		? "none"
		: "block";
	(document.getElementById("cal_moodle") as HTMLAnchorElement).style.display =
		storageData.enable_login && storageData.moodle_cal_enabled && storageData.quick_login ? "block" : "none";
	(document.getElementById("cal_cs") as HTMLAnchorElement).style.display = storageData.cs_cal_enabled
		? "block"
		: "none";
	(document.getElementById("cal_webwork") as HTMLAnchorElement).style.display =
		storageData.enable_login && storageData.quick_login && storageData.webwork_cal_enabled ? "block" : "none";

	const calendarIDs = ["cal_moodle", "cal_cs", "cal_webwork"];
	for (let i = 0; i < calendarIDs.length; i++) {
		// noinspection JSBitwiseOperatorUsage
		if (storageData.cal_seen & (1 << i))
			(document.getElementById(calendarIDs[i]) as HTMLDivElement).className = "major hw";
	}

	if (storageData.dl_current !== 0)
		(document.getElementById("downloads") as HTMLAnchorElement).classList.add("active");

	const printerLinks = printScreen.querySelectorAll("a"),
		id = reverseString(xorStrings(`${storageData.uidn_arr[0]}`, storageData.uidn_arr[1])) || "הקלד מספר זהות כאן";
	const subj = encodeURIComponent(id),
		user = encodeURIComponent(`${storageData.username ?? ""}`);
	for (const printerLink of printerLinks) {
		const emailURL =
			storageData.email_preference === "gmail"
				? `https://mail.google.com/mail/u/0/?view=cm&fs=1&to=print.${printerLink.id}@campus.technion.ac.il&su=${subj}`
				: storageData.email_preference === "outlook"
					? `https://outlook.office.com/mail/deeplink/compose?login_hint=${user}@${storageData.email_server ? "campus." : ""}technion.ac.il&to=print.${printerLink.id}@campus.technion.ac.il&subject=${subj}`
					: `mailto:print.${printerLink.id}@campus.technion.ac.il?subject=${subj}`;
		printerLink.setAttribute("href", emailURL);
		if (id !== "הקלד מספר זהות כאן" && id !== "") continue;
		printerLink.addEventListener("click", async () => {
			try {
				await chrome.runtime.sendMessage({
					mess_t: "silent_notification",
					message:
						'מיד ייפתח חלון לשליחת מייל בהתאם לבחירתך. עלייך למלא מספר ת"ז בנושא ולצרף את הקבצים המבוקשים להדפסה.',
				});
			} catch (err) {
				console.error("TPP: failed to notify about printing", err);
			}
		});
	}

	const studentsLink = document.getElementById("UGS_Link") as HTMLAnchorElement,
		customLink = document.getElementById("custom_link") as HTMLAnchorElement;
	studentsLink.addEventListener("click", async () => {
		const loadingInterval = setInterval(() => {
			studentsLink.textContent = 7 > studentsLink.textContent.length ? `${studentsLink.textContent}.` : "טוען";
		}, 500);
		let authURL;
		try {
			authURL = (await fetch("https://students.technion.ac.il/auth/oidc/", {method: "HEAD"})).url;
		} catch {
			authURL = "https://students.technion.ac.il/auth/oidc/";
		}
		if (!storageData.enable_login || !storageData.quick_login) return;
		const urlParts = authURL.split("?");
		const urlParams = new URLSearchParams(urlParts[1]);
		urlParams.delete("prompt");
		urlParams.append(
			"login_hint",
			`${storageData.username}@${storageData.email_server ? "campus." : ""}technion.ac.il`
		);
		window.open(`${urlParts[0]}?${urlParams.toString()}`, "_blank");
		clearInterval(loadingInterval);
		studentsLink.textContent = "Students";
	});

	if (storageData.custom_name && storageData.custom_link) {
		customLink.textContent = storageData.custom_name;
		customLink.title = "קישור אישי שלכם! מעניין מה הוספתם...";
		customLink.setAttribute("href", storageData.custom_link);
	} else {
		customLink.textContent = "פנופטו";
		customLink.title = "מאגר קורסים מצולמים";
		customLink.setAttribute("href", "https://panoptotech.cloud.panopto.eu");
	}
}

new CommonPopup("", ["main"], document.title);
await setup();

// --- Quick search over tools & links: bilingual (Hebrew + English), typo-tolerant, with a "did you mean" fallback ---
function setupQuickSearch() {
	const input = document.getElementById("tsk_search") as HTMLInputElement | null;
	if (!input) return;
	const tabsBar = document.getElementById("tabs") as HTMLDivElement,
		tools = document.getElementById("tools_content") as HTMLDivElement,
		links = document.getElementById("links_content") as HTMLDivElement,
		noResults = document.getElementById("tsk_no_results") as HTMLDivElement,
		didYouMean = document.getElementById("tsk_did_you_mean") as HTMLDivElement;
	const items = [
		...tools.querySelectorAll<HTMLAnchorElement>(":scope > a"),
		...links.querySelectorAll<HTMLAnchorElement>(":scope > a"),
	];
	// Haystack = visible label + title + icon alt + bilingual alias keywords, so English queries and synonyms match.
	const haystack = new Map(
		items.map((a) => [
			a,
			`${a.textContent ?? ""} ${a.title} ${a.querySelector("img")?.alt ?? ""} ${aliasesFor({id: a.id, href: a.getAttribute("href") ?? ""})}`,
		])
	);
	let savedDisplay: [string, string] | null = null;

	const reset = () => {
		items.forEach((a) => a.classList.remove("tsk-filtered-out", "tsk-search-hit"));
		if (savedDisplay) [tools.style.display, links.style.display] = savedDisplay;
		savedDisplay = null;
		tabsBar.style.display = "";
		links.classList.remove("tsk-searching");
		noResults.style.display = "none";
		didYouMean.style.display = "none";
	};

	input.addEventListener("input", () => {
		if (!normalize(input.value)) return reset();
		if (!savedDisplay) savedDisplay = [tools.style.display, links.style.display];
		tabsBar.style.display = "none";
		links.classList.add("tsk-searching");
		tools.style.display = "block";
		links.style.display = "block";

		// Score every item (including ones hidden at rest, e.g. login-gated tools), keep the matches,
		// and remember whether any matched exactly (vs. only via typo-correction).
		const scored = items
			.map((a) => ({a, r: scoreItem(input.value, haystack.get(a) ?? "")}))
			.filter((x): x is {a: HTMLAnchorElement; r: {score: number; fuzzy: boolean}} => x.r !== null)
			.sort((x, y) => y.r.score - x.r.score);
		const keep = new Set(scored.map((x) => x.a));
		// A match is shown even if it was display:none at rest — the user searched for it on purpose;
		// .tsk-search-hit overrides the inline display so the item surfaces.
		for (const a of items) {
			a.classList.toggle("tsk-filtered-out", !keep.has(a));
			a.classList.toggle("tsk-search-hit", keep.has(a));
		}

		const anyExact = scored.some((x) => !x.r.fuzzy);
		noResults.style.display = scored.length ? "none" : "block";
		// When we only found approximate matches, say so instead of pretending it was an exact hit.
		didYouMean.style.display = scored.length && !anyExact ? "block" : "none";
	});
	input.addEventListener("keydown", (e) => {
		if (e.key === "Enter") {
			const first = items.find((a) => a.classList.contains("tsk-search-hit"));
			first?.click();
		} else if (e.key === "Escape" && input.value) {
			e.preventDefault();
			input.value = "";
			input.dispatchEvent(new Event("input"));
		}
	});
	input.focus();
}
setupQuickSearch();

// --- "Let Claude control the current tab" (Technion 4 de lazy) ---
async function setupClaudeControl() {
	const link = document.getElementById("claude_control") as HTMLAnchorElement | null;
	const label = document.getElementById("claude_control_text") as HTMLSpanElement | null;
	if (!link || !label) return;
	const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
	const STATUS: Record<string, string> = {
		connected: "מחובר ✅",
		connecting: "מתחבר…",
		waiting: "ממתין ל־Claude Desktop",
		no_token: "חסר קוד חיבור",
		bad_token: "קוד חיבור שגוי",
	};
	const refresh = async () => {
		const s = (await chrome.runtime.sendMessage({type: "tfdl_status", tabId: tab?.id})) as {
			shared: boolean;
			status: string;
			sharedTab: number;
		};
		if (s?.shared) label.textContent = `עצור את Claude בלשונית הזו (${STATUS[s.status] ?? s.status})`;
		else if (s && s.sharedTab >= 0) label.textContent = "העבר את השליטה של Claude ללשונית הזו";
		else label.textContent = "תן ל־Claude לשלוט בלשונית הנוכחית";
		return s;
	};
	await refresh();
	link.addEventListener("click", async () => {
		const s = await refresh();
		if (s?.shared) {
			await chrome.runtime.sendMessage({type: "tfdl_stop"});
		} else if (tab?.id !== undefined) {
			const r = (await chrome.runtime.sendMessage({type: "tfdl_share", tabId: tab.id})) as {
				ok: boolean;
				error?: string;
			};
			if (!r?.ok) {
				label.textContent = r?.error ?? "השיתוף נכשל";
				return;
			}
			const {ai_control_token} = (await chrome.storage.local.get({ai_control_token: ""})) as {
				ai_control_token: string;
			};
			if (!ai_control_token) {
				await chrome.runtime.openOptionsPage();
				return;
			}
		}
		await refresh();
	});
}
void setupClaudeControl();

// --- AI provider bar: pick which AI the extension's tools (summaries, email, video…) hand off to. It writes the one
// shared `ai_provider` setting every feature already reads, so switching here changes them all, live. ---
async function setupProviderBar() {
	const box = document.getElementById("ai_bar_btns");
	if (!box) return;
	let current = asProvider((await chrome.storage.local.get({ai_provider: "claude"})).ai_provider);
	const paint = () =>
		box.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
			const on = b.dataset.k === current;
			b.classList.toggle("sel", on);
			b.setAttribute("aria-pressed", String(on));
		});
	for (const k of PROVIDER_KEYS) {
		const b = document.createElement("button");
		b.type = "button";
		b.dataset.k = k;
		b.textContent = PROVIDER_NAME[k];
		b.addEventListener("click", () => {
			current = k;
			void chrome.storage.local.set({ai_provider: k});
			paint();
		});
		box.appendChild(b);
	}
	paint();
	// Reflect changes made elsewhere (a feature page, options, another popup) without needing a reopen.
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area !== "local" || !changes.ai_provider) return;
		current = asProvider(changes.ai_provider.newValue as Provider);
		paint();
	});
}
void setupProviderBar();

// "Which AI for this task" guide: render the advice rows; tapping one switches the shared provider (the bar above
// re-paints via the storage change). Advice is rules of thumb, not a ranking.
function setupAiAdvisor() {
	const list = document.getElementById("ai_advice_list");
	if (!list) return;
	for (const a of AI_ADVICE) {
		const li = document.createElement("li");
		const b = document.createElement("button");
		b.type = "button";
		const task = document.createElement("span");
		task.className = "tsk-advice-task";
		task.textContent = a.task;
		const rec = document.createElement("span");
		rec.className = "tsk-advice-rec";
		rec.textContent = `${PROVIDER_NAME[a.to]} · ${a.why}`;
		b.append(task, rec);
		b.title = `העבר ל־${PROVIDER_NAME[a.to]}`;
		b.addEventListener("click", () => void chrome.storage.local.set({ai_provider: a.to}));
		li.append(b);
		list.append(li);
	}
}
setupAiAdvisor();

/** Links tab: bundled icons or a local initial badge (no third-party icon requests),
 * and "Title – details" labels become a bold title with a small subtitle. */
function decorateLinks() {
	for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("#links_content > a[href^='http']"))) {
		const img = a.querySelector<HTMLImageElement>(".img_container img");
		// Icons: never fetched from a third party. Technion links keep the extension's bundled SVG; every other
		// site gets a coloured initial (colour derived from the host name so it stays stable).
		if (img && !img.dataset.orig) {
			const orig = img.getAttribute("src") ?? "";
			img.dataset.orig = orig;
			img.alt = "";
			if (/bookmark\.svg/.test(orig)) {
				let host: string;
				try {
					host = new URL(a.href).hostname.replace(/^www\./, "");
				} catch {
					host = "?";
				}
				let h = 0;
				for (const ch of host) h = (h * 31 + ch.charCodeAt(0)) % 360;
				const badge = document.createElement("span");
				badge.className = "tsk-initial";
				badge.setAttribute("aria-hidden", "true");
				badge.style.background = `hsl(${h} 60% 38%)`;
				const name = a.querySelector(".tsk-tile-t")?.textContent?.trim() || a.textContent?.trim() || host;
				badge.textContent = (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
				(img.closest(".img_container") ?? img).replaceWith(badge);
			}
		}
		if (a.querySelector(".tsk-tile-text")) continue;
		const textNodes = Array.from(a.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
		const label = textNodes
			.map((n) => n.textContent ?? "")
			.join(" ")
			.replace(/\s+/g, " ")
			.trim();
		if (!label) continue;
		const [titleText, ...rest] = label.split(/\s+[–-]\s+/);
		for (const n of textNodes) n.remove();
		const box = document.createElement("span");
		box.className = "tsk-tile-text";
		const t = document.createElement("span");
		t.className = "tsk-tile-t";
		t.textContent = titleText;
		box.appendChild(t);
		if (rest.length) {
			const s = document.createElement("span");
			s.className = "tsk-tile-s";
			s.textContent = rest.join(" – ");
			box.appendChild(s);
		}
		a.appendChild(box);
	}
}
