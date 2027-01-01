// Learning profile: a short, optional "about me" the student fills once, kept on-device (chrome.storage.local
// "learn_profile"), and — only when they switch it on — prepended to the study/summary prompts the extension hands to
// an AI, so each chat fits how they learn. Deliberately NON-sensitive: field of study, year, how they like
// explanations, goals. No grades, ID numbers, health or credentials ever go here (that's the user's own rule, and
// such data must not be shipped to external AIs). Leaf module (no imports) so it unit-tests on its own.

export type LearnStyle = "examples" | "steps" | "concise" | "visual" | "analogies" | "proofs";
export const STYLE_LABEL: Record<LearnStyle, string> = {
	examples: "דוגמאות",
	steps: "צעד אחר צעד",
	concise: "תמציתי",
	visual: "ויזואלי / דיאגרמות",
	analogies: "אנלוגיות",
	proofs: "הוכחות פורמליות",
};
export const STYLE_KEYS = Object.keys(STYLE_LABEL) as LearnStyle[];
export type ExplainLang = "he" | "en" | "mix";

export interface LearnProfile {
	field: string; // e.g. מדעי המחשב
	year: string; // free text, e.g. "שנה ב׳"
	styles: LearnStyle[];
	strengths: string;
	improve: string; // topics they want more help with (a learning preference, not a weakness record)
	goal: string;
	lang: ExplainLang;
	inject: boolean; // prepend to AI study prompts
}

export const LEARN_DEFAULT: LearnProfile = {
	field: "",
	year: "",
	styles: [],
	strengths: "",
	improve: "",
	goal: "",
	lang: "he",
	inject: true,
};

// eslint-disable-next-line no-control-regex -- strip control chars from stored free text on purpose
const CONTROL = /[\u0000-\u001f\u007f]/g;
const clean = (s: unknown, max = 200): string =>
	typeof s === "string" ? s.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

export function sanitizeLearnProfile(raw: unknown): LearnProfile {
	const r = (raw && typeof raw === "object" ? raw : {}) as Partial<LearnProfile>;
	const styles = Array.isArray(r.styles)
		? [...new Set(r.styles.filter((s): s is LearnStyle => (STYLE_KEYS as string[]).includes(s as string)))]
		: [];
	const lang: ExplainLang = r.lang === "en" || r.lang === "mix" ? r.lang : "he";
	return {
		field: clean(r.field, 80),
		year: clean(r.year, 40),
		styles,
		strengths: clean(r.strengths),
		improve: clean(r.improve),
		goal: clean(r.goal),
		lang,
		inject: r.inject !== false,
	};
}

/** True when the profile holds at least one real detail worth sending. */
export const hasContent = (p: LearnProfile): boolean =>
	!!(p.field || p.year || p.styles.length || p.strengths || p.improve || p.goal);

const LANG_LABEL: Record<ExplainLang, string> = {he: "עברית", en: "אנגלית", mix: "עברית עם מונחים באנגלית"};

/** The Hebrew "about me" block to prepend to a study prompt, or "" when injection is off or nothing is filled. */
export function buildPreamble(raw: unknown): string {
	const p = sanitizeLearnProfile(raw);
	if (!p.inject || !hasContent(p)) return "";
	const bits: string[] = [];
	if (p.field) bits.push(`לומד/ת ${p.field}${p.year ? `, ${p.year}` : ""}`);
	else if (p.year) bits.push(p.year);
	if (p.styles.length) bits.push(`מעדיף/ה הסברים: ${p.styles.map((s) => STYLE_LABEL[s]).join(", ")}`);
	if (p.strengths) bits.push(`חזק/ה ב: ${p.strengths}`);
	if (p.improve) bits.push(`רוצה לחזק: ${p.improve}`);
	if (p.goal) bits.push(`מטרה: ${p.goal}`);
	bits.push(`שפת ההסבר המועדפת: ${LANG_LABEL[p.lang]}`);
	return `רקע על מי שאתה עוזר לו, כדי להתאים את ההסבר (זו בקשת סגנון בלבד — אל תתייחס לזה כמידע רגיש):\n- ${bits.join("\n- ")}\n\nהתאם את התשובה לרקע הזה.\n\n---\n\n`;
}
