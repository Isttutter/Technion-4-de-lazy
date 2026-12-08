import {CommonPopup} from "./common_popup.js";

new CommonPopup("אודות", ["about"], document.title);

if (__BRAND__.repo) {
	const link = document.getElementById("repo_link") as HTMLAnchorElement;
	link.href = __BRAND__.repo;
	link.textContent = __BRAND__.repo.replace(/^https?:\/\//, "");
	(document.getElementById("repo_line") as HTMLElement).style.display = "";
}

// Full terms shipped inside the extension.
const terms = document.getElementById("terms_link") as HTMLAnchorElement | null;
if (terms) terms.href = chrome.runtime.getURL("resources/DISCLAIMER.md");
