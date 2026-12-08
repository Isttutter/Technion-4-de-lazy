// Optional site theme for Technion sites (Moodle, Panopto, grades, WebWork, SAP, the CS sites…).
// A light, visual-only layer over the real site: colour, corner radius, soft cards and a visible focus ring.
// Rules:
//  - Off by default. A master switch plus a per-site switch in the settings; turning either off removes the
//    <style> element (or, on Moodle, the html[tsk-mt] attribute) at once, so it reverts without a reload.
//  - On the confirmed Moodle hosts the dedicated, fuller Moodle theme (css/moodle_theme.css) is used instead.
//  - It never moves, hides or resizes the site's controls (no display/position/visibility/size rules).
//  - The extension's own in-page widgets sit outside the themed scope (@scope … to …).
//  - Colours keep WCAG AA contrast against the site's own light or dark background.
//  - It adds no animation or transition, so there is nothing for prefers-reduced-motion to stop.
type SiteGroup = "moodle" | "panopto" | "grades" | "sap" | "webwork" | "cs" | "other";
// Keep in sync with the per-site checkboxes in options.html (data-site values).
function siteGroup(host: string): SiteGroup {
	if (/^moodle\d*\.technion\.ac\.il$/.test(host)) return "moodle";
	if (host.endsWith("panopto.eu")) return "panopto";
	if (/^grades(\.cs)?\.technion\.ac\.il$/.test(host)) return "grades";
	if (host === "portalex.technion.ac.il" || host.startsWith("students.")) return "sap";
	if (host.startsWith("webwork")) return "webwork";
	if (host.endsWith(".cs.technion.ac.il") || host === "cs.technion.ac.il") return "cs";
	return "other";
}

(async function () {
	const STYLE_ID = "tsk-site-meta";
	const group: SiteGroup = siteGroup(location.hostname);

	// Elements the theme must never touch: the extension's own widgets.
	const OWN = "#tsk-ai-root, #tfdl-control-root, #tfdl-study-root, .tsk-slides-btn, .tsk-course-btn";

	const css = `
@scope (html) to (${OWN}) {
:scope {
	--tskm-accent: #0a5ad4;          /* 6.2:1 on white */
	--tskm-accent-dark: #6aa8ff;     /* 7.4:1 on #18191a */
	--tskm-radius: 10px;
}
:scope { font-family: "Segoe UI", system-ui, -apple-system, "Noto Sans Hebrew", Arial, sans-serif; }

/* links: accent colour only; underline/weight stay the site's */
:where(a):not(.btn):not(.button):not([class*="btn-"]):not(.nav-link):not(.dropdown-item) { color: var(--tskm-accent); }
@media (prefers-color-scheme: dark) {
	:where(a):not(.btn):not(.button):not([class*="btn-"]):not(.nav-link):not(.dropdown-item) { color: var(--tskm-accent-dark); }
}
html.theme-dark :where(a):not(.btn):not(.button):not([class*="btn-"]):not(.nav-link):not(.dropdown-item) { color: var(--tskm-accent-dark); }

/* rounded corners only (no size changes). Purely cosmetic, so !important is safe here. */
:where(button, .btn, input[type="submit"], input[type="button"], .sapMBtn) { border-radius: var(--tskm-radius) !important; }
:where(input, select, textarea, .form-control, .sapMInputBaseInner) { border-radius: 8px !important; }

/* primary buttons: accent background, white text (6.2:1) */
:where(.btn-primary, input[type="submit"], .sapMBtnEmphasized) {
	background-color: var(--tskm-accent) !important;
	border-color: var(--tskm-accent) !important;
	color: #fff !important;
}

/* cards: soft rounded surfaces */
:where(
	.card, .block, .generalbox, .activity-item, .course-content .section,
	.panel, .well, .modal-content, .forumpost, .detail-pair, .sapMPanel
) {
	border-radius: var(--tskm-radius) !important;
	box-shadow: 0 1px 3px rgb(0 0 0 / 10%) !important;
}

/* always-visible keyboard focus */
:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
	outline: 3px solid var(--tskm-accent) !important;
	outline-offset: 2px !important;
}
@media (prefers-color-scheme: dark) {
	:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible { outline-color: var(--tskm-accent-dark) !important; }
}
}
`;

	// Moodle hosts that load the dedicated Moodle theme (css/moodle_theme.css via the Moodle content script in the
	// manifest). Keep in sync with that content_scripts entry. Anything else falls back to the light layer above.
	const MOODLE_HOSTS = new Set([
		"moodle24.technion.ac.il",
		"moodle25.technion.ac.il",
		"moodle26.technion.ac.il",
		"moodle2222.technion.ac.il",
		"moodle2223.technion.ac.il",
		"moodle2324.technion.ac.il",
	]);
	const dedicatedMoodle = MOODLE_HOSTS.has(location.hostname);
	// Pages where the Moodle theme and layout changes stay off entirely: login, quiz attempts and the assignment
	// submission editor. Decided from the URL at document_start, so there is no flash.
	const sensitive =
		/^\/login\//.test(location.pathname) ||
		/^\/mod\/quiz\/(attempt|summary|review|startattempt)\.php/.test(location.pathname) ||
		(location.pathname === "/mod/assign/view.php" &&
			/^(editsubmission|submit|savesubmission)$/.test(new URLSearchParams(location.search).get("action") ?? ""));

	function apply(on: boolean) {
		if (dedicatedMoodle) {
			// The dedicated theme is pure CSS keyed on this attribute: adding/removing it applies/reverts live.
			if (on && !sensitive) document.documentElement.setAttribute("tsk-mt", "");
			else document.documentElement.removeAttribute("tsk-mt");
			return;
		}
		const existing = document.getElementById(STYLE_ID);
		if (on && !existing) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = css;
			(document.head ?? document.documentElement).appendChild(style);
		} else if (!on && existing) {
			existing.remove();
		}
	}

	// Course-index position on Moodle ("side" = Moodle's own layout, "top" = a strip under the top bar).
	// Independent of the colour theme; CSS in moodle_theme.css keyed on html[tsk-mt-index="top"].
	function applyIndex(pos: string) {
		if (!dedicatedMoodle) return;
		if (pos === "top" && !sensitive) document.documentElement.setAttribute("tsk-mt-index", "top");
		else document.documentElement.removeAttribute("tsk-mt-index");
	}

	let state = (await chrome.storage.local.get({sites_meta: false, sites_meta_off: [], moodle_index_pos: "side"})) as {
		sites_meta: boolean;
		sites_meta_off: SiteGroup[];
		moodle_index_pos: string;
	};
	const enabled = () => state.sites_meta && !state.sites_meta_off.includes(group);
	apply(enabled());
	applyIndex(state.moodle_index_pos);
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "local" && changes.moodle_index_pos)
			applyIndex((changes.moodle_index_pos.newValue as string) ?? "side");
		if (area !== "local" || (!changes.sites_meta && !changes.sites_meta_off)) return;
		state = {
			...state,
			sites_meta: changes.sites_meta ? (changes.sites_meta.newValue as boolean) : state.sites_meta,
			sites_meta_off: changes.sites_meta_off
				? ((changes.sites_meta_off.newValue as SiteGroup[]) ?? [])
				: state.sites_meta_off,
		};
		apply(enabled());
	});
})();
