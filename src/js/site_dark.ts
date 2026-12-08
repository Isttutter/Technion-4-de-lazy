// Dark mode for Technion sites that don't have one (Moodle & Panopto have their own).
// Filter-based, like Dark Reader's "filter" mode: invert the page, then re-invert media.
(async function () {
	if (/^moodle\d*\.technion\.ac\.il$/.test(location.hostname)) return;

	const STYLE_ID = "tsk-site-dark";
	const css = `
html { filter: invert(0.9) hue-rotate(180deg) !important; background: #fff !important; }
img, video, picture, canvas, iframe, embed, object, svg image,
[style*="background-image"], #tsk-ai-root {
	filter: invert(1) hue-rotate(180deg) !important;
}
`;

	const {sites_dark} = (await chrome.storage.local.get({sites_dark: "off"})) as {sites_dark: "off" | "on" | "auto"};
	const media = window.matchMedia("(prefers-color-scheme: dark)");

	function apply(mode: "off" | "on" | "auto") {
		const want = mode === "on" || (mode === "auto" && media.matches);
		const existing = document.getElementById(STYLE_ID);
		if (want && !existing) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = css;
			(document.head ?? document.documentElement).appendChild(style);
		} else if (!want && existing) existing.remove();
	}

	let mode = sites_dark;
	apply(mode);
	media.addEventListener("change", () => apply(mode));
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === "local" && changes.sites_dark) {
			mode = changes.sites_dark.newValue as typeof mode;
			apply(mode);
		}
	});
})();
