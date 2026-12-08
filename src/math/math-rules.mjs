// Build-time text for every "build a study site" prompt: how the AI must write formulas, plus the exact <head> tags.
// vite.config.ts injects it as __MATH_RULES__ (content scripts can't import modules). Read in Node only.
//
// Why: AI-built sites put formulas in callouts/answers as bare TeX, or with Unicode primes (′ ’), or rendered KaTeX with
// throwOnError:false. KaTeX then shows the raw source in red (#cc0000), e.g. "\vec r\,′(t),\qquad …". The rules
// ask for delimiters, and render-math.js renders bare-TeX boxes, normalises primes and shows a readable non-red
// fallback instead. The generated site is a standalone file the student opens, so it loads KaTeX from jsDelivr,
// pinned to one version with Subresource Integrity (the extension itself loads nothing remote).
import {readFileSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

export const KATEX_VERSION = "0.19.1";
// sha384 of the npm package's dist files (checked equal to the jsDelivr copies; tests/unit/math_rules.test.ts).
export const KATEX_SRI = {
	css: "sha384-WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG",
	js: "sha384-a1WQdjRj162i159OYq041X6I4K8NenkrI09LlPmiHg0YOb7CR+wJOraXwK9abpnE",
};

const here = dirname(fileURLToPath(import.meta.url));

export const MATH_CSS =
	".math-d{display:block;direction:ltr;text-align:center;margin:.6em 0;overflow-x:auto;overflow-y:hidden}" +
	".math-i{direction:ltr;unicode-bidi:isolate}" +
	".tex-fallback{font-family:ui-monospace,Menlo,Consolas,monospace;color:inherit;background:rgba(127,127,127,.12);" +
	"border-radius:4px;padding:0 .3em;white-space:pre-wrap;cursor:help}";

/** The renderer script, minus its header comment (it travels inside prompts). */
export function renderMathScript() {
	return readFileSync(resolve(here, "render-math.js"), "utf8")
		.replace(/^\/\*[\s\S]*?\*\/\s*/, "")
		.trim();
}

export function headTags() {
	const base = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist`;
	return [
		`<link rel="stylesheet" href="${base}/katex.min.css" integrity="${KATEX_SRI.css}" crossorigin="anonymous">`,
		`<script defer src="${base}/katex.min.js" integrity="${KATEX_SRI.js}" crossorigin="anonymous"></script>`,
		`<style>${MATH_CSS}</style>`,
		`<script>\n${renderMathScript()}\n</script>`,
	].join("\n");
}

export function mathRules() {
	return `כללי נוסחאות (חובה, כדי שכל נוסחה תוצג כמתמטיקה ולא כקוד גולמי באדום):
- כל נוסחה עם מפרידים: בתוך משפט \\( ... \\), נוסחה בשורה נפרדת או בתיבה/מסגרת/תשובה \\[ ... \\]. לא $ בודד. אל תקרא בעצמך ל־katex.render ואל תשתמש ב־throwOnError:false.
- TeX תקני בלבד: גרש כ־' רגיל (x'(t), לא ′ או ’), \\vec{r}, \\dot{x}, \\frac{dV}{dt}, \\qquad. בלי תווי כיוון (RLM/LRM) בתוך נוסחה. מילים בעברית בתוך נוסחה: \\text{...}.
- נוסחאות שנוספות אחרי לחיצה (תשובות בבוחן) — כתוב אותן באותה צורה; הסקריפט מציג גם אותן.
- הדבק ב־<head> בדיוק את השורות האלה (KaTeX ${KATEX_VERSION} עם בדיקת שלמות, והסקריפט שמציג את הנוסחאות):
${headTags()}`;
}
