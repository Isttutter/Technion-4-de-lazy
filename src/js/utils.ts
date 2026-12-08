function reverseString(str: string): string {
	return str.split("").reverse().join("");
}

function xorStrings(str1: string, str2: string): string {
	return str1
		.split("")
		.map((_, i) => String.fromCharCode(str1.charCodeAt(i) ^ str2.charCodeAt(i)))
		.join("");
}

async function resetBadge() {
	const badgeColours = await chrome.action.getBadgeBackgroundColor({}),
		badgeText = await chrome.action.getBadgeText({});
	if (badgeColours[0] === 164 && badgeColours[1] === 127 && badgeColours[2] === 0 && badgeText === "!")
		// Warning colours
		await chrome.action.setBadgeText({text: ""});
}

function resolveTheme(theme: string): void {
	const entirePage = document.documentElement;
	if (theme === "dark" || (theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches))
		entirePage.setAttribute("tplus", "dm");
	else entirePage.removeAttribute("tplus");
}

async function calculateBuses(stationID: number): Promise<BusArrival[]> {
	const url = `https://curlbus.app/${stationID}`;
	const res = await fetch(url, {headers: {"Accept": "application/json"}});
	const rawBuses: BusVisit[] = (await res.json())["visits"][stationID];

	const now = Date.now();
	const busArrivals: BusArrival[] = rawBuses.map((bus) => {
		const etaMs = new Date(bus.eta.replace(" ", "T")).getTime();
		return {
			lineNumber: bus.line_name,
			destination: bus.static_info?.route?.destination?.name?.HE || "",
			timeInMinutes: Math.max(0, Math.floor((etaMs - now) / 60000)),
		};
	});

	busArrivals.sort((a, b) => a.timeInMinutes - b.timeInMinutes);
	const seenLines = new Set<string>();
	return busArrivals.map((arrival) => {
		const key = `${arrival.lineNumber}-${arrival.destination}`;
		const firstEh = !seenLines.has(key);
		seenLines.add(key);
		return {...arrival, firstEh: firstEh};
	});
}

/** One folder or file name that Chrome's downloads API accepts. Chrome refuses ("Invalid filename") a part that starts
 * with a dot or a space, ends with a dot, a space or "~", or is a reserved Windows name (CON, NUL, COM1…). */
function safePathPart(s: string, fallback = "קובץ", max = 120): string {
	let t = s
		.replace(/[\\/:*?"<>|]+/g, " ")
		.replace(/\p{Cc}+/gu, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, max)
		.replace(/^[.\s]+/, "")
		.replace(/[.\s~]+$/, "");
	if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(t)) t = `_${t}`;
	return t || fallback;
}

/** A relative download path ("folder/sub/file.pdf") with every part made safe; ".." parts can't climb out. */
function safePath(p: string): string {
	return p
		.split(/[\\/]+/)
		.filter(Boolean)
		.map((part) => safePathPart(part))
		.join("/");
}

export {reverseString, xorStrings, resetBadge, resolveTheme, calculateBuses, safePathPart, safePath};
