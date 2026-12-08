import {resetBadge, resolveTheme, reverseString, xorStrings} from "./utils.js";
import {TE_updateInfo} from "./service_worker.js";

function encryptDecrypt(inputStr: string): [string, string] {
	const originalChars = inputStr.split(""),
		randomChars = [],
		regex = /^[ -~]*$/,
		specialChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-=,.";
	for (let i = 0; i < originalChars.length; i++) {
		while (true) {
			randomChars[i] = specialChars.charAt(Math.floor(78 * Math.random()));
			originalChars[i] = String.fromCharCode(inputStr.charCodeAt(i) ^ randomChars[i].charCodeAt(0));
			if (regex.test(originalChars[i])) {
				break;
			}
		}
	}
	return [originalChars.join(""), randomChars.join("")];
}

async function saveData() {
	const username = (document.getElementById("username") as HTMLInputElement).value,
		password = (document.getElementById("password") as HTMLInputElement).value;
	let encryptionResult, encryptedString, encryptedSubstring;
	while (true) {
		encryptionResult = encryptDecrypt(reverseString(password));
		encryptedString = encryptionResult[0].toString();
		encryptedSubstring = encryptedString.substring(Math.floor(encryptedString.length / 2), encryptedString.length);
		encryptedString = encryptedString.substring(0, Math.floor(encryptedString.length / 2));
		encryptionResult = encryptionResult[1];
		if (
			reverseString(xorStrings(encryptedString + encryptedSubstring, encryptionResult)).toString() ===
			password.toString()
		)
			break;
	}
	const idn = (document.getElementById("idn") as HTMLInputElement).value,
		campus = (document.getElementById("campus") as HTMLOptionElement).selected,
		login = (document.getElementById("quick_login") as HTMLInputElement).checked,
		timings = (document.getElementById("allow_timings") as HTMLInputElement).checked,
		panopto = (document.getElementById("panopto_save") as HTMLInputElement).checked,
		webwork_keepalive = (document.getElementById("webwork_keepalive") as HTMLInputElement).checked,
		external = (document.getElementById("external_user") as HTMLInputElement).checked,
		hw_alerts = (document.getElementById("allow_hw_alerts") as HTMLInputElement).checked,
		notif_vol = parseFloat((document.getElementById("notification_volume") as HTMLSelectElement).value),
		moodle = (document.getElementById("moodle_cal_enabled") as HTMLInputElement).checked,
		cs = (document.getElementById("cs_cal_enabled") as HTMLInputElement).checked,
		cs_cal_pass = (document.getElementById("cs_cal_pass") as HTMLInputElement).value,
		webwork = (document.getElementById("webwork_cal_enabled") as HTMLInputElement).checked,
		customName = (document.getElementById("custom_name") as HTMLInputElement).value,
		customLink = (document.getElementById("custom_link") as HTMLInputElement).value,
		status_bar = document.getElementById("status") as HTMLDivElement,
		ai_helper = (document.getElementById("ai_helper") as HTMLInputElement).checked,
		ai_provider = (document.getElementById("ai_provider") as HTMLSelectElement).value,
		ai_redact_ids = (document.getElementById("ai_redact_ids") as HTMLInputElement).checked,
		ai_hebrew_rtl = (document.getElementById("ai_hebrew_rtl") as HTMLInputElement).checked,
		sap_nav = (document.getElementById("sap_nav") as HTMLInputElement).checked,
		sites_meta = (document.getElementById("sites_meta") as HTMLInputElement).checked,
		moodle_index_pos = (document.getElementById("moodle_index_pos") as HTMLSelectElement).value,
		mail_compose = (document.getElementById("mail_compose") as HTMLInputElement).checked,
		outlook_writer = (document.getElementById("outlook_writer") as HTMLInputElement).checked,
		sites_meta_off = Array.from(
			document.querySelectorAll<HTMLInputElement>("#sites_meta_sites input[data-site]:not(:checked)")
		).map((el) => el.dataset.site as string),
		sites_dark = (document.getElementById("sites_dark") as HTMLSelectElement).value;
	let email: string, theme: string;
	if ((document.getElementById("gmail") as HTMLInputElement).checked) email = "gmail";
	else if ((document.getElementById("outlook") as HTMLInputElement).checked) email = "outlook";
	else email = "program";
	if ((document.getElementById("light") as HTMLInputElement).checked) theme = "light";
	else if ((document.getElementById("dark") as HTMLInputElement).checked) theme = "dark";
	else theme = "auto";

	const loginEh = "" !== username && "" !== password,
		externalEh = external && "" !== password && "" !== idn;
	await chrome.storage.local.set({
		username: username,
		email_server: campus,
		phrase: encryptedSubstring,
		term: encryptedString,
		maor_p: encryptionResult,
		uidn_arr: encryptDecrypt(reverseString(idn)),
		email_preference: email,
		enable_login: loginEh,
		quick_login: login,
		allow_timings: timings,
		panopto_save: panopto,
		webwork_keepalive: webwork_keepalive,
		external_user: external,
		external_enable: externalEh,
		hw_alerts: hw_alerts,
		moodle_cal_enabled: moodle,
		cs_cal_enabled: cs,
		cs_cal_pass: cs_cal_pass,
		webwork_cal_enabled: webwork,
		notif_vol: notif_vol,
		theme: theme,
		custom_name: customName,
		custom_link: customLink,
		ai_helper: ai_helper,
		ai_provider: ai_provider,
		ai_redact_ids: ai_redact_ids,
		ai_hebrew_rtl: ai_hebrew_rtl,
		sap_nav: sap_nav,
		sites_meta: sites_meta,
		sites_meta_off: sites_meta_off,
		moodle_index_pos: moodle_index_pos as "side" | "top",
		mail_compose: mail_compose,
		outlook_writer: outlook_writer,
		sites_dark: sites_dark,
	});
	status_bar.textContent = "השינויים נשמרו.";
	setTimeout(() => (status_bar.textContent = ""), 2e3);

	if (moodle && loginEh && login) await TE_updateInfo();
	else await resetBadge();
}

async function loadData() {
	const storageData: StorageData = await chrome.storage.local.get({
		username: "",
		email_server: true,
		phrase: "",
		term: "",
		maor_p: "maor",
		uidn_arr: ["", ""],
		email_preference: "gmail",
		quick_login: true,
		allow_timings: false,
		panopto_save: true,
		webwork_keepalive: true,
		external_user: false,
		hw_alerts: true,
		moodle_cal_enabled: true,
		cs_cal_enabled: false,
		cs_cal_pass: "",
		webwork_cal_enabled: false,
		webwork_cal_courses: {},
		notif_vol: 1,
		theme: "light",
		custom_name: "",
		custom_link: "",
		ai_helper: true,
		ai_provider: "claude",
		ai_redact_ids: true,
		ai_hebrew_rtl: true,
		sap_nav: true,
		sites_meta: false,
		sites_meta_off: [],
		moodle_index_pos: "side",
		mail_compose: true,
		outlook_writer: true,
		sites_dark: "off",
	});

	const decryptedPassword = reverseString(xorStrings(storageData.term + storageData.phrase, storageData.maor_p)),
		decryptedID = reverseString(xorStrings(`${storageData.uidn_arr[0]}`, storageData.uidn_arr[1]));
	(document.getElementById("username") as HTMLInputElement).value = storageData.username;
	(document.getElementById("campus") as HTMLOptionElement).selected = storageData.email_server;
	(document.getElementById("technion") as HTMLOptionElement).selected = !storageData.email_server;
	(document.getElementById("password") as HTMLInputElement).value = decryptedPassword;
	(document.getElementById("quick_login") as HTMLInputElement).checked = storageData.quick_login;
	(document.getElementById("moodle_cal_enabled") as HTMLInputElement).checked = storageData.moodle_cal_enabled;
	(document.getElementById("allow_timings") as HTMLInputElement).checked = storageData.allow_timings;
	(document.getElementById("panopto_save") as HTMLInputElement).checked = storageData.panopto_save;
	(document.getElementById("webwork_keepalive") as HTMLInputElement).checked = storageData.webwork_keepalive;
	(document.getElementById("notification_volume") as HTMLInputElement).value = storageData.notif_vol.toString();
	(document.getElementById("try_vol") as HTMLElement).textContent = `נסה (${100 * storageData.notif_vol}%)`;
	(document.getElementById("idn") as HTMLInputElement).value = decryptedID;
	(document.getElementById("cs_cal_pass") as HTMLInputElement).value = storageData.cs_cal_pass;
	(document.getElementById("cs_cal_enabled") as HTMLInputElement).checked = storageData.cs_cal_enabled;
	(document.getElementById("cs_cal_div") as HTMLElement).style.marginRight = "20px !important";
	(document.getElementById("cs_cal_div") as HTMLElement).style.display = storageData.cs_cal_enabled
		? "block"
		: "none";
	(document.getElementById("webwork_cal_enabled") as HTMLInputElement).checked = storageData.webwork_cal_enabled;
	(document.getElementById("external_user") as HTMLInputElement).checked = storageData.external_user;
	(document.getElementById("allow_hw_alerts") as HTMLInputElement).checked = storageData.hw_alerts;
	(document.getElementById("custom_name") as HTMLInputElement).value = storageData.custom_name;
	(document.getElementById("custom_link") as HTMLInputElement).value = storageData.custom_link;
	(document.getElementById("ai_helper") as HTMLInputElement).checked = storageData.ai_helper;
	(document.getElementById("ai_provider") as HTMLSelectElement).value = storageData.ai_provider;
	(document.getElementById("ai_redact_ids") as HTMLInputElement).checked = storageData.ai_redact_ids;
	(document.getElementById("ai_hebrew_rtl") as HTMLInputElement).checked = storageData.ai_hebrew_rtl;
	(document.getElementById("sap_nav") as HTMLInputElement).checked = storageData.sap_nav;
	(document.getElementById("sites_meta") as HTMLInputElement).checked = storageData.sites_meta;
	(document.getElementById("moodle_index_pos") as HTMLSelectElement).value = storageData.moodle_index_pos;
	(document.getElementById("mail_compose") as HTMLInputElement).checked = storageData.mail_compose;
	(document.getElementById("outlook_writer") as HTMLInputElement).checked = storageData.outlook_writer;
	for (const el of Array.from(document.querySelectorAll<HTMLInputElement>("#sites_meta_sites input[data-site]")))
		el.checked = !storageData.sites_meta_off.includes(el.dataset.site as string);
	(document.getElementById("sites_dark") as HTMLSelectElement).value = storageData.sites_dark;
	switch (storageData.email_preference) {
		case "gmail":
			(document.getElementById("gmail") as HTMLInputElement).checked = true;
			break;
		case "outlook":
			(document.getElementById("outlook") as HTMLInputElement).checked = true;
			break;
		default:
			(document.getElementById("program") as HTMLInputElement).checked = true;
	}
	switch (storageData.theme) {
		case "light":
			(document.getElementById("light") as HTMLInputElement).checked = true;
			break;
		case "dark":
			(document.getElementById("dark") as HTMLInputElement).checked = true;
			break;
		default:
			(document.getElementById("auto") as HTMLInputElement).checked = true;
	}
	resolveTheme(storageData.theme);

	if (storageData.webwork_cal_enabled) {
		const webworkCoursesElement = document.getElementById("ww_current") as HTMLSpanElement,
			webworkCourseNames = Object.values(storageData.webwork_cal_courses).map((course) => course.name);
		webworkCoursesElement.style.display = "block";
		if (0 < webworkCourseNames.length)
			webworkCoursesElement.querySelector("span")!.textContent = webworkCourseNames.join(", ");
	}
}

async function setupPage() {
	const commonDOM = {
		try_vol: document.getElementById("try_vol") as HTMLAnchorElement,
		notification_volume: document.getElementById("notification_volume") as HTMLInputElement,
		cs_cal_enabled: document.getElementById("cs_cal_enabled") as HTMLInputElement,
		cs_cal_div: document.getElementById("cs_cal_div") as HTMLDivElement,
		entirePage: document.querySelector("html") as HTMLHtmlElement,
		light: document.getElementById("light") as HTMLInputElement,
		dark: document.getElementById("dark") as HTMLInputElement,
		auto: document.getElementById("auto") as HTMLInputElement,
	};

	document.getElementById("save")!.addEventListener("click", async () => await saveData());
	document.addEventListener("keypress", async (event) => event.key === "Enter" && (await saveData()));

	commonDOM.try_vol.addEventListener("click", async () => {
		const elem = document.createElement("audio");
		elem.setAttribute("preload", "auto");
		elem.setAttribute("autobuffer", "true");
		elem.volume = parseFloat(commonDOM.notification_volume.value);
		elem.src = chrome.runtime.getURL("resources/notification.mp3");
		await elem.play();
	});
	commonDOM.notification_volume.addEventListener("change", (event) => {
		commonDOM.try_vol.textContent = `נסה (${100 * parseFloat((event.target as HTMLInputElement).value)}%)`;
	});

	commonDOM.cs_cal_enabled.addEventListener("change", (event) => {
		commonDOM.cs_cal_div.style.marginRight = "20px !important";
		commonDOM.cs_cal_div.style.display = (event.target as HTMLInputElement).checked ? "block" : "none";
	});

	commonDOM.light.addEventListener(
		"change",
		(event) => (event.target as HTMLInputElement).checked && commonDOM.entirePage.removeAttribute("tplus")
	);
	commonDOM.dark.addEventListener(
		"change",
		(event) => (event.target as HTMLInputElement).checked && commonDOM.entirePage.setAttribute("tplus", "dm")
	);
	commonDOM.auto.addEventListener("change", (event) => {
		if (!(event.target as HTMLInputElement).checked) return;
		if (window.matchMedia("(prefers-color-scheme: dark)").matches) commonDOM.entirePage.setAttribute("tplus", "dm");
		else commonDOM.entirePage.removeAttribute("tplus");
	});
	window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
		if (commonDOM.auto.checked && event.matches) commonDOM.entirePage.setAttribute("tplus", "dm");
		else commonDOM.entirePage.removeAttribute("tplus");
	});

	await loadData();

	const extensionSize = ((await chrome.storage.local.getBytesInUse(null)) / 1000).toFixed(3),
		extensionVersion = chrome.runtime.getManifest().version;
	(document.getElementById("ext_version") as HTMLSpanElement).textContent += ` ${extensionVersion}`;
	(document.getElementById("storageVol") as HTMLSpanElement).textContent += ` ${extensionSize}kB`;
}

await setupPage();

// --- "Let Claude control a tab": pairing code & port (saved immediately) ---
async function setupClaudeControl() {
	const tokenInput = document.getElementById("ai_control_token") as HTMLInputElement | null;
	if (!tokenInput) return;
	const portInput = document.getElementById("ai_control_port") as HTMLInputElement,
		cmd = document.getElementById("claude_code_cmd") as HTMLElement;
	const newToken = () => {
		const bytes = crypto.getRandomValues(new Uint8Array(18));
		return Array.from(bytes, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
	};
	const data = (await chrome.storage.local.get({ai_control_token: "", ai_control_port: 17327})) as {
		ai_control_token: string;
		ai_control_port: number;
	};
	if (!data.ai_control_token) {
		data.ai_control_token = newToken();
		await chrome.storage.local.set({ai_control_token: data.ai_control_token});
	}
	const render = () => {
		tokenInput.value = data.ai_control_token;
		portInput.value = String(data.ai_control_port);
		cmd.textContent = `claude mcp add technion-4-de-lazy -e TFDL_TOKEN=${data.ai_control_token} -e TFDL_PORT=${data.ai_control_port} -- node /path/to/server/index.js`;
	};
	const changed = async () => {
		await chrome.storage.local.set({
			ai_control_token: data.ai_control_token,
			ai_control_port: data.ai_control_port,
		});
		render();
		await chrome.runtime.sendMessage({type: "tfdl_config_changed"}).catch(() => undefined);
	};
	render();
	(document.getElementById("copy_token") as HTMLInputElement).addEventListener("click", async (e) => {
		await navigator.clipboard.writeText(data.ai_control_token);
		const b = e.currentTarget as HTMLInputElement;
		b.value = "הועתק ✓";
		setTimeout(() => (b.value = "העתק"), 1500);
	});
	(document.getElementById("new_token") as HTMLInputElement).addEventListener("click", async () => {
		if (!confirm("ליצור קוד חדש? תצטרך להדביק אותו שוב בהגדרות המחבר ב־Claude Desktop.")) return;
		data.ai_control_token = newToken();
		await changed();
	});
	portInput.addEventListener("change", async () => {
		const p = Math.round(Number(portInput.value));
		if (p >= 1024 && p <= 65535) data.ai_control_port = p;
		await changed();
	});
}
void setupClaudeControl();
