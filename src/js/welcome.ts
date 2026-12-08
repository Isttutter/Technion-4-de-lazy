// First-run welcome page: three setup steps, what the extension does, and sharing.
import {resolveTheme} from "./utils";

const {theme} = (await chrome.storage.local.get({theme: "auto"})) as {theme: "light" | "dark" | "auto"};
resolveTheme(theme);
document.getElementById("open_options")?.addEventListener("click", () => chrome.runtime.openOptionsPage());
