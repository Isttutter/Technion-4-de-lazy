// Formula rules that every "build a study site" prompt carries (src/math/math-rules.mjs, render-math.js).
// The browser half (rendering the bug report's callout) is tests/e2e_math.py.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {KATEX_SRI, KATEX_VERSION, headTags, mathRules, renderMathScript} from "../../src/math/math-rules.mjs";

const katexFile = (f: string) => readFileSync(new URL(`../../node_modules/katex/dist/${f}`, import.meta.url));
const sri = (b: Buffer) => `sha384-${createHash("sha384").update(b).digest("base64")}`;

type MathApi = {normalize: (s: string) => string; isBare: (s: string) => boolean};
function loadRenderer(): MathApi {
	const window: {TSKMath?: MathApi} = {};
	const document = {readyState: "loading", addEventListener: () => {}};
	vm.runInNewContext(renderMathScript(), {window, document});
	return window.TSKMath!;
}

test("the pinned KaTeX version and integrity hashes match the package used by the tests", () => {
	const pkg = JSON.parse(readFileSync(new URL("../../node_modules/katex/package.json", import.meta.url), "utf8"));
	assert.equal(pkg.version, KATEX_VERSION);
	assert.equal(sri(katexFile("katex.min.js")), KATEX_SRI.js);
	assert.equal(sri(katexFile("katex.min.css")), KATEX_SRI.css);
});

test("head tags load KaTeX from one pinned URL with integrity, then the renderer", () => {
	const h = headTags();
	assert.match(
		h,
		new RegExp(`katex@${KATEX_VERSION.replaceAll(".", "\\.")}/dist/katex\\.min\\.js" integrity="sha384-`)
	);
	assert.match(h, /crossorigin="anonymous"/);
	assert.ok(h.indexOf("katex.min.js") < h.indexOf("TSKMath"), "renderer comes after KaTeX");
	assert.doesNotMatch(h, /throwOnError:\s*false/);
	assert.doesNotMatch(h, /@latest|katex@\d+\/|katex\/dist/);
});

test("the renderer survives being pasted as one prompt line: no // comments", () => {
	assert.ok(!renderMathScript().includes("//"));
});

test("rules ask for delimiters and plain primes, and never for red error output", () => {
	const r = mathRules();
	assert.match(r, /\\\( \.\.\. \\\)/);
	assert.match(r, /\\\[ \.\.\. \\\]/);
	assert.match(r, /throwOnError:false/); // as a "don't"
	assert.match(r, /לא ′ או ’/);
});

test("normalize: the bug report's Unicode primes, thin spaces and direction marks", () => {
	const {normalize} = loadRenderer();
	assert.equal(normalize("\\vec r\\,′(t),\\qquad \\vec a\\,’(t)"), "\\vec r'(t),\\qquad \\vec a'(t)");
	assert.equal(normalize("\u200Fx″\u200E"), "x''");
	assert.equal(normalize("a\u00A0+\u00A0b"), "a + b");
});

test("isBare: TeX-only boxes yes; Hebrew, prose, delimited text, money no", () => {
	const {isBare} = loadRenderer();
	assert.equal(isBare("\\vec r(t)=\\vec V t+\\vec r\\,′(t),\\qquad \\vec a(t)=\\vec a\\,′(t)"), true);
	assert.equal(isBare("\\frac{dV}{dt}"), true);
	assert.equal(isBare("מהירות \\vec V"), false);
	assert.equal(isBare("\\(x\\) is inline"), false);
	assert.equal(isBare("The price is 5$"), false);
	assert.equal(isBare("C:\\Users\\name"), false);
});
