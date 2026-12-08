/* Math renderer for AI-built study sites. The extension puts this script, verbatim, into every "build a study site"
prompt (see src/math/math-rules.mjs), so generated sites render formulas the same way everywhere. Needs KaTeX loaded
first. Renders \( \), \[ \], $$ $$ and boxes whose whole text is bare TeX; re-renders content added later (quiz
answers); keeps math LTR inside Hebrew; on failure shows readable, non-red source with the reason. Tested by
tests/e2e_math.py with the same KaTeX version. Keep it small: it travels inside prompts. No "//" comments. */
(function () {
	var HE = /[\u0590-\u05FF]/;
	var SKIP = "SCRIPT,STYLE,TEXTAREA,CODE,PRE,NOSCRIPT,INPUT,SELECT,OPTION";
	function normalize(s) {
		return String(s)
			.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
			.replace(/\u00A0/g, " ")
			.replace(/\u2033/g, "''")
			.replace(/[\u2032\u2019\u02B9\u00B4]/g, "'")
			.replace(/\\[,;:! ]\s*(?=')/g, "")
			.trim();
	}
	function isBare(t) {
		t = String(t).trim();
		return (
			t.length > 2 &&
			t.length < 3000 &&
			!HE.test(t) &&
			!/\$\$|\\\(|\\\[/.test(t) &&
			/\\[A-Za-z]{2,}/.test(t) &&
			/[=^_{}]|\\(vec|frac|dot|hat|sqrt|sum|int|partial|cdot|qquad|quad|left|mathbf|mathrm|lim|infty)\b/.test(t)
		);
	}
	function draw(el, tex, display) {
		var K = window.katex;
		el.classList.add(display ? "math-d" : "math-i");
		try {
			if (!K) throw new Error("KaTeX לא נטען (אין חיבור לאינטרנט?)");
			K.render(normalize(tex), el, {displayMode: display, throwOnError: true, strict: "ignore"});
		} catch (e) {
			el.textContent = tex;
			el.classList.add("tex-fallback");
			el.title = `לא הצלחתי להציג את הנוסחה, אז מוצג המקור שלה: ${(e && e.message) || e}`;
		}
		el.setAttribute("dir", "ltr");
		el.setAttribute("data-math", "1");
	}
	var RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
	function inText(node) {
		var s = node.nodeValue,
			m,
			last = 0,
			frag = document.createDocumentFragment();
		RE.lastIndex = 0;
		while ((m = RE.exec(s))) {
			if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
			var span = document.createElement("span");
			draw(span, m[1] || m[2] || m[3], m[3] === undefined);
			frag.appendChild(span);
			last = RE.lastIndex;
		}
		if (!last) return;
		if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
		node.parentNode.replaceChild(frag, node);
	}
	function render(root) {
		if (!root || root.nodeType !== 1 || root.closest("[data-math],.katex")) return;
		var all = [root].concat([].slice.call(root.querySelectorAll("*")));
		all.forEach(function (el) {
			if (el.closest("[data-math],.katex") || SKIP.indexOf(el.tagName) >= 0) return;
			if (el.hasAttribute("data-tex")) return draw(el, el.getAttribute("data-tex"), !el.matches("span,b,i,em"));
			if (!el.children.length && isBare(el.textContent)) draw(el, el.textContent, el.tagName !== "SPAN");
		});
		var w = document.createTreeWalker(root, 4),
			n,
			list = [];
		while ((n = w.nextNode())) {
			var p = n.parentNode;
			if (RE.test(n.nodeValue) && !p.closest("[data-math],.katex") && !p.closest(SKIP.toLowerCase()))
				list.push(n);
			RE.lastIndex = 0;
		}
		list.forEach(inText);
	}
	window.TSKMath = {normalize: normalize, isBare: isBare, render: render};
	function start() {
		render(document.body);
		new MutationObserver(function (ms) {
			ms.forEach(function (m) {
				[].forEach.call(m.addedNodes, function (x) {
					if (x.nodeType === 3 && x.parentNode) render(x.parentNode);
					else render(x);
				});
			});
		}).observe(document.body, {childList: true, subtree: true});
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
	else start();
})();
