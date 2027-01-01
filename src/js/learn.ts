// The learning-profile questionnaire page. Reads/writes chrome.storage.local "learn_profile" only; the preamble it
// builds is the same one the study tools prepend (learn_core), shown here as a live preview so the student sees exactly
// what would be sent. Nothing leaves the device from this page.
import {
	type ExplainLang,
	type LearnProfile,
	type LearnStyle,
	LEARN_DEFAULT,
	STYLE_KEYS,
	STYLE_LABEL,
	buildPreamble,
	sanitizeLearnProfile,
} from "./learn_core.js";
import {resolveTheme} from "./utils.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const {theme} = (await chrome.storage.local.get({theme: "auto"})) as {theme: "light" | "dark" | "auto"};
resolveTheme(theme);

// Build the style checkboxes from the shared list.
const stylesBox = $("lp_styles");
for (const k of STYLE_KEYS) {
	const label = document.createElement("label");
	const cb = document.createElement("input");
	cb.type = "checkbox";
	cb.value = k;
	cb.className = "lp-style";
	label.append(cb, document.createTextNode(` ${STYLE_LABEL[k]}`));
	stylesBox.append(label);
}

function read(): LearnProfile {
	const styles = [...document.querySelectorAll<HTMLInputElement>(".lp-style:checked")].map(
		(c) => c.value as LearnStyle
	);
	const lang = (document.querySelector<HTMLInputElement>('input[name="lp_lang"]:checked')?.value ??
		"he") as ExplainLang;
	return sanitizeLearnProfile({
		field: $<HTMLInputElement>("lp_field").value,
		year: $<HTMLInputElement>("lp_year").value,
		styles,
		strengths: $<HTMLInputElement>("lp_strengths").value,
		improve: $<HTMLInputElement>("lp_improve").value,
		goal: $<HTMLInputElement>("lp_goal").value,
		lang,
		inject: $<HTMLInputElement>("lp_inject").checked,
	});
}

function fill(p: LearnProfile) {
	$<HTMLInputElement>("lp_field").value = p.field;
	$<HTMLInputElement>("lp_year").value = p.year;
	$<HTMLInputElement>("lp_strengths").value = p.strengths;
	$<HTMLInputElement>("lp_improve").value = p.improve;
	$<HTMLInputElement>("lp_goal").value = p.goal;
	$<HTMLInputElement>("lp_inject").checked = p.inject;
	for (const c of document.querySelectorAll<HTMLInputElement>(".lp-style"))
		c.checked = p.styles.includes(c.value as LearnStyle);
	const langEl = document.querySelector<HTMLInputElement>(`input[name="lp_lang"][value="${p.lang}"]`);
	if (langEl) langEl.checked = true;
}

function preview() {
	const text = buildPreamble(read());
	$<HTMLPreElement>("lp_preview").textContent = text || "(כלום לא יתווסף — או שלא מילאת פרטים, או שהתיבה כבויה)";
}

const stored = sanitizeLearnProfile((await chrome.storage.local.get({learn_profile: LEARN_DEFAULT})).learn_profile);
fill(stored);
preview();

$("learn_form").addEventListener("input", preview);
$("learn_form").addEventListener("submit", async (e) => {
	e.preventDefault();
	await chrome.storage.local.set({learn_profile: read()});
	$("lp_status").textContent = "✓ נשמר. הרקע יתווסף לצ'אטים של כלי הלימוד.";
});
$("lp_clear").addEventListener("click", async () => {
	fill(LEARN_DEFAULT);
	await chrome.storage.local.set({learn_profile: LEARN_DEFAULT});
	preview();
	$("lp_status").textContent = "נוקה.";
});
