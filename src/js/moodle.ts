(async function () {
	async function main() {
		function create_element(
			elementType: string,
			parent: HTMLElement,
			classes: string,
			attributes: {[p: string]: string} = {},
			text: string = "",
			prepend: boolean = false
		) {
			const element = document.createElement(elementType);
			if (classes) element.className = classes;
			for (const attribute in attributes) element.setAttribute(attribute, attributes[attribute]);
			if (text) element.textContent = text;
			if (parent) {
				if (prepend) parent.prepend(element);
				else parent.append(element);
			}
			return element;
		}

		function create_download(parent: HTMLElement, courseID: number, isLight: number, linkText: string) {
			return create_element(
				"a",
				parent,
				isLight ? "tplus_download_light" : "tplus_download",
				{
					href: `https://${window.location.hostname}/blocks/material_download/download_materialien.php?courseid=${courseID}&ccsectid=${isLight}`,
				},
				linkText
			);
		}

		async function create_tp_buttons() {
			const container = create_element(
				"section",
				document.getElementById("block-region-side-pre")!,
				"block block_material_download card mb-3 tplus_block",
				{},
				"",
				true
			) as HTMLElement;
			const cardBody = create_element("div", container, "card-body") as HTMLDivElement;

			const cardTitle = create_element(
				"h5",
				cardBody,
				"card-title d-inline",
				{
					dir: "ltr",
					style: `background-image: url(${chrome.runtime.getURL("../icons/brand/logo.svg")});`,
				},
				"Technion"
			) as HTMLHeadingElement;
			create_element("sup", cardTitle, "", {}, "++");
			const main = create_element("div", cardBody, "card-text mt-3", {
				style: "display: grid; text-align: center; grid-row-gap: 0.5rem; padding-bottom: 1rem; border-bottom: 1px solid rgb(128,128,128,.3);",
			}) as HTMLDivElement;
			const isMainPage = window.location.href.endsWith(".ac.il/");

			const actionsContainer = create_element(
				"div",
				cardBody,
				`card-text mt-3 tplus_main_actions${isMainPage ? "" : " tplus_course_actions"}`
			) as HTMLDivElement;
			const darkModeContainer = create_element("div", actionsContainer, "custom-control custom-switch", {
				id: "tp_darkMode_switch",
				style: "text-align: right",
			}) as HTMLDivElement;
			const darkModeCheckbox = create_element("input", darkModeContainer, "custom-control-input", {
				id: "tp_darkMode_input",
				type: "checkbox",
			}) as HTMLInputElement;
			create_element(
				"label",
				darkModeContainer,
				"custom-control-label",
				{
					id: "tp_darkMode_label",
					for: "tp_darkMode_input",
				},
				"מצב לילה"
			);
			// Modern Moodle theme: flips only Moodle. If the global site theme is off, it is turned on with every
			// other site group switched off, so no other site changes look.
			const themeContainer = create_element("div", actionsContainer, "custom-control custom-switch", {
				id: "tp_modern_switch",
				style: "text-align: right",
			}) as HTMLDivElement;
			const themeCheckbox = create_element("input", themeContainer, "custom-control-input", {
				id: "tp_modern_input",
				type: "checkbox",
			}) as HTMLInputElement;
			create_element(
				"label",
				themeContainer,
				"custom-control-label",
				{id: "tp_modern_label", for: "tp_modern_input"},
				"✨ עיצוב מודרני"
			);
			const ALL_GROUPS = ["moodle", "panopto", "grades", "sap", "webwork", "cs", "other"];
			const syncThemeBox = async () => {
				const t = (await chrome.storage.local.get({sites_meta: false, sites_meta_off: []})) as {
					sites_meta: boolean;
					sites_meta_off: string[];
				};
				themeCheckbox.checked = t.sites_meta && !t.sites_meta_off.includes("moodle");
			};
			await syncThemeBox();
			themeCheckbox.addEventListener("change", async () => {
				const t = (await chrome.storage.local.get({sites_meta: false, sites_meta_off: []})) as {
					sites_meta: boolean;
					sites_meta_off: string[];
				};
				if (themeCheckbox.checked) {
					if (t.sites_meta)
						await chrome.storage.local.set({
							sites_meta_off: t.sites_meta_off.filter((g) => g !== "moodle"),
						});
					else
						await chrome.storage.local.set({
							sites_meta: true,
							sites_meta_off: ALL_GROUPS.filter((g) => g !== "moodle"),
						});
				} else {
					await chrome.storage.local.set({
						sites_meta_off: Array.from(new Set([...t.sites_meta_off, "moodle"])),
					});
				}
			});
			chrome.storage.onChanged.addListener((changes, area) => {
				if (area === "local" && (changes.sites_meta || changes.sites_meta_off)) void syncThemeBox();
			});
			const colourSliderContainer = create_element("div", actionsContainer, "", {
				id: "tp_colour_switcher",
			}) as HTMLDivElement;
			const customColourSwitch = create_element(
				"div",
				isMainPage ? colourSliderContainer : actionsContainer,
				"custom-control custom-switch",
				{
					id: "tp_custom_colour_switch",
				}
			) as HTMLDivElement;
			if (!isMainPage) actionsContainer.insertBefore(customColourSwitch, colourSliderContainer);
			const customColourCheckbox = create_element("input", customColourSwitch, "custom-control-input", {
				id: "tp_custom_colour_enabled",
				type: "checkbox",
			}) as HTMLInputElement;
			create_element(
				"label",
				customColourSwitch,
				"custom-control-label tplus_moodle_colour_label",
				{
					id: "tp_custom_colour_label",
					for: "tp_custom_colour_enabled",
				},
				"צבעי המודל"
			);
			if (isMainPage)
				create_element("span", colourSliderContainer, "tplus_colour_separator", {"aria-hidden": "true"});
			const colourSlider = create_element("input", colourSliderContainer, "", {
				id: "tp_colour_slider",
				type: "range",
				min: "0",
				max: "330",
				step: "30",
				"aria-label": "צבע משני",
			}) as HTMLInputElement;
			const customColour = create_element("input", colourSliderContainer, "", {
				id: "tp_custom_colour_input",
				type: "color",
				title: "צבע מותאם אישית",
			}) as HTMLInputElement;

			const storageData: StorageData = await chrome.storage.local.get({
				moodle_dark_mode: false,
				moodle_colour_angle: 120,
				moodle_custom_colour: "#86c232",
				moodle_colour_source: "default",
			});
			darkModeCheckbox.checked = storageData.moodle_dark_mode;
			colourSlider.value = storageData.moodle_colour_angle.toString();
			customColourCheckbox.checked = storageData.moodle_colour_source !== "default";
			customColour.value = storageData.moodle_custom_colour;
			let selectedColourSource = storageData.moodle_colour_source;
			darkModeCheckbox.addEventListener("change", async () => {
				await chrome.storage.local.set({moodle_dark_mode: darkModeCheckbox.checked});
				await chrome.runtime.sendMessage({mess_t: "TE_moodle_darkMode"});
			});
			colourSlider.addEventListener("change", async () => {
				const newAngle = parseInt(colourSlider.value);
				await chrome.storage.local.set({moodle_colour_angle: newAngle});
				if (customColourCheckbox.checked) {
					selectedColourSource = "preset";
					await chrome.storage.local.set({moodle_colour_source: "preset"});
				}
				await chrome.runtime.sendMessage({
					mess_t: "TE_moodle_preset_colour",
					angle: newAngle,
					source: customColourCheckbox.checked ? "preset" : "default",
				});
			});
			customColourCheckbox.addEventListener("change", async () => {
				selectedColourSource = customColourCheckbox.checked ? "preset" : "default";
				await chrome.storage.local.set({moodle_colour_source: selectedColourSource});
				await chrome.runtime.sendMessage({
					mess_t: "TE_moodle_custom_colour",
					colour: customColour.value,
					source: selectedColourSource,
				});
			});
			customColour.addEventListener("input", async () => {
				await chrome.storage.local.set({moodle_custom_colour: customColour.value});
				if (customColourCheckbox.checked) {
					selectedColourSource = "picker";
					await chrome.storage.local.set({moodle_colour_source: "picker"});
					await chrome.runtime.sendMessage({
						mess_t: "TE_moodle_custom_colour",
						colour: customColour.value,
						source: "picker",
					});
				}
			});
			let colorGradientString = "";
			for (let gradientStep = 0; gradientStep < 12; gradientStep++) {
				colorGradientString += `hsl(${82 + 30 * gradientStep}, 100%, 25%) ${(100 * gradientStep) / 12}% ${(100 * (gradientStep + 1)) / 12}%`;
				if (11 > gradientStep) colorGradientString += ", ";
			}
			colourSlider.style.backgroundImage = `linear-gradient(to left, ${colorGradientString}) !important`;
			return main;
		}

		if (window.location.href.split("?")[0].endsWith(".pdf")) {
			// PDF files
			return;
		} else if (window.location.href.endsWith(".ac.il/")) {
			// Moodle main page
			if (document.querySelector(".usermenu > .login")) return;

			const buttons = await create_tp_buttons();
			const parentNode = buttons.parentNode as HTMLHeadingElement,
				container = document.getElementById("coursecontentcollapseid15") as HTMLElement;
			parentNode.removeChild(buttons);
			container.prepend(parentNode.parentNode as Node);
			parentNode.style.padding = "8px";
			(
				parentNode
					.querySelector(".tplus_main_actions")!
					.appendChild(parentNode.querySelector("h5") as Node) as HTMLElement
			).style.flex = "0 0 200px";
			parentNode.querySelector(".tplus_main_actions")?.classList.remove("mt-3");

			const userCourses: {[key: string]: string} = {},
				courseNameRegex = /(?<cname>.+)\s-\s(?<cnum>[0-9]+)/,
				semesterRegex = / - (?:חורף|אביב|קיץ)/;

			const courses = document.querySelectorAll(".tilecontainer") as NodeListOf<HTMLDivElement>;

			for (const course of courses) {
				const nameElement = course.querySelector("figcaption h3") as HTMLHeadingElement;
				const nameMatch = nameElement.textContent.replace(semesterRegex, "").match(courseNameRegex);

				if (!nameMatch?.groups) continue;
				userCourses[nameMatch.groups.cnum.trim()] = nameMatch.groups.cname.trim();

				const downloadButtonContainer = document.createElement("div");
				nameElement.parentElement!.prepend(downloadButtonContainer);
				const courseMoodleID = parseInt((course.getAttribute("onClick") ?? "").split("?id=")[1]);
				const downloadElement = create_download(downloadButtonContainer, courseMoodleID, 0, "");
				downloadElement.style.backgroundImage = `url(${chrome.runtime.getURL("../icons/download.svg")})`;
			}
			if (Object.keys(userCourses).length > 0) await chrome.storage.local.set({moodle_cal_courses: userCourses});
		} else {
			const moodleNum = (
					Array.from(document.body.classList).find((cls) => cls.startsWith("course-")) ?? ""
				).split("-")[1],
				course = document.title.match(/(?<cname>.+)\s-\s(?<csemester>.+)\s-\s(?<cnum>[0-9]+)/),
				buttons = await create_tp_buttons();

			const course_num = course?.groups!.cnum.trim();
			if (course_num) {
				create_download(buttons, parseInt(moodleNum), 0, "הורדת כל הקבצים בקורס");
				const semester =
					{"חורף": "200", "אביב": "201", "קיץ": "202"}[course?.groups?.csemester as string] ?? "200";
				create_element(
					"a",
					buttons,
					"tplus_download",
					{
						href: `https://portalex.technion.ac.il/ovv/?sap-theme=sap_belize&sap-language=HE&sap-ui-language=HE#/details/2026/${semester}/SM/${course_num}`,
						target: "_blank",
					},
					"דף הקורס בסאפ"
				);
				const storageData: StorageData = await chrome.storage.local.get({videos_data: {}, videos_courses: []});
				const short_course_num = course_num.substring(1, 4) + course_num.substring(5, 8);
				const match = storageData.videos_courses.find((item) => item.join(" ").includes(short_course_num));
				const videoID = match?.[0];
				if (videoID && storageData.videos_data[videoID]) {
					const data = storageData.videos_data[videoID];
					for (let i = 0; i < data.length; i++) {
						let text: string;
						text = 1 < data.length ? `וידאו #${i + 1} ` : "וידאו ";
						text = 0 < data[i]["t"] ? ["הרצאה", "תרגול"][data[i]["t"] - 1] : text;
						text += "(פנופטו)";
						create_element(
							"a",
							buttons,
							"tplus_download",
							{
								href: `https://panoptotech.cloud.panopto.eu/Panopto/Pages/Sessions/List.aspx#folderID="${data[i]["l"]}"`,
								target: "_blank",
								title: data[i]?.["vn"] ?? short_course_num,
							},
							text
						);
					}
				}
			}
			for (const element of document.querySelectorAll(".section.main.clearfix")) {
				if (element.classList.contains("accesshide") || element.classList.contains("hidden")) continue;
				create_download(
					element.querySelector(".course-section-header") as HTMLElement,
					parseInt(moodleNum),
					parseInt((element.getAttribute("id") ?? "").split("section-")[1]),
					"הורדת כל הקבצים בנושא"
				).style.marginRight = "auto";
			}
		}
	}

	async function colourPage() {
		if (window.location.href.includes("pluginfile.php")) return;
		const themeProperties = (hueOffset: number, darkMode: boolean) =>
			darkMode
				? [
						["--a_color", `hsl(${80 + hueOffset}, 90%, 80%)`],
						["--a_hover_color", `hsl(${80 + hueOffset}, 90%, 45%)`],
						["--a_navlink", `hsl(${90 + hueOffset}, 80%, 85%)`],
						["--a_hover_navlink", `hsl(${90 + hueOffset}, 100%, 80%)`],
						["--navbar_bottom", `hsl(${82 + hueOffset}, 100%, 41%)`],
						["--navbar_bg", `hsl(${82 + hueOffset}, 100%, 25%)`],
						["--dark_bg", `hsl(${90 + hueOffset}, 100%, 10%)`],
						["--calendar_today", `hsla(${70 + hueOffset}, 100%, 20%, 0.5)`],
						["--navbar_text", "#fff"],
					]
				: [
						["--a_color", `hsl(${80 + hueOffset}, 75%, 28%)`],
						["--a_hover_color", `hsl(${80 + hueOffset}, 75%, 20%)`],
						["--a_navlink", `hsl(${90 + hueOffset}, 60%, 25%)`],
						["--a_hover_navlink", `hsl(${90 + hueOffset}, 70%, 18%)`],
						["--navbar_bottom", `hsl(${82 + hueOffset}, 70%, 58%)`],
						["--navbar_bg", `hsl(${82 + hueOffset}, 65%, 82%)`],
						["--dark_bg", `hsl(${90 + hueOffset}, 55%, 16%)`],
						["--calendar_today", `hsla(${70 + hueOffset}, 70%, 55%, 0.22)`],
						["--navbar_text", "#16253d"],
					];
		const customColourHue = (color: string) => {
			const red = parseInt(color.slice(1, 3), 16) / 255,
				green = parseInt(color.slice(3, 5), 16) / 255,
				blue = parseInt(color.slice(5, 7), 16) / 255,
				max = Math.max(red, green, blue),
				min = Math.min(red, green, blue),
				delta = max - min;
			if (!delta) return 0;
			const hue =
				max === red
					? ((green - blue) / delta) % 6
					: max === green
						? (blue - red) / delta + 2
						: (red - green) / delta + 4;
			return Math.round(hue * 60 + (hue < 0 ? 360 : 0)) - 80;
		};
		const storageData: StorageData = await chrome.storage.local.get({
			moodle_dark_mode: false,
			moodle_colour_angle: 120,
			moodle_custom_colour: "#86c232",
			moodle_colour_source: "default",
			theme: "light",
		});

		let darkModeEnabled = storageData.moodle_dark_mode;
		let customColourSource = storageData.moodle_colour_source;
		const theme = storageData.theme;
		const setColours = (angle: number, source: StorageData["moodle_colour_source"], color: string) => {
			const entirePage = document.documentElement;
			if (source === "default") {
				entirePage.removeAttribute("tplus-colours");
				themeProperties(angle, darkModeEnabled).forEach((property) =>
					entirePage.style.removeProperty(property[0])
				);
				return;
			}
			if (source === "picker" && !/^#[\da-f]{6}$/i.test(color)) {
				console.error("Ignoring invalid Moodle picker colour:", color);
				return;
			}
			const hue = source === "picker" ? customColourHue(color) : angle;
			entirePage.setAttribute("tplus-colours", source);
			themeProperties(hue, darkModeEnabled).forEach((property) =>
				entirePage.style.setProperty(property[0], property[1], "important")
			);
		};
		const setDarkMode = (darkModeEh: boolean, theme: StorageData["theme"]) => {
			const shouldEnableDarkMode =
				darkModeEh && (theme !== "auto" || window.matchMedia("(prefers-color-scheme: dark)").matches);
			if (shouldEnableDarkMode) document.documentElement.setAttribute("tplus-darkMode", "");
			else document.documentElement.removeAttribute("tplus-darkMode");
			const checkbox = document.getElementById("tp_darkMode_input") as HTMLInputElement;
			if (checkbox) checkbox.checked = darkModeEh;
		};
		setColours(storageData.moodle_colour_angle, customColourSource, storageData.moodle_custom_colour);
		setDarkMode(darkModeEnabled, theme);
		chrome.runtime.onMessage.addListener((message) => {
			switch (message.mess_t) {
				case "TE_moodle_darkMode":
					darkModeEnabled = !darkModeEnabled;
					setDarkMode(darkModeEnabled, theme);
					setColours(storageData.moodle_colour_angle, customColourSource, storageData.moodle_custom_colour);
					break;
				case "TE_moodle_preset_colour":
					storageData.moodle_colour_angle = message.angle;
					if (message.source) customColourSource = message.source;
					setColours(message.angle, customColourSource, storageData.moodle_custom_colour);
					const colorSlider = document.querySelector(
						"#tp_colour_switcher input[type=range]"
					) as HTMLInputElement;
					if (colorSlider) colorSlider.value = message.angle;
					break;
				case "TE_moodle_custom_colour":
					storageData.moodle_custom_colour = message.colour;
					customColourSource = message.source;
					setColours(storageData.moodle_colour_angle, customColourSource, storageData.moodle_custom_colour);
					break;
			}
		});
	}

	function handleLinkClicks() {
		const fileLinkEh = (url: URL) =>
			url.pathname.includes("/pluginfile.php/") ||
			url.pathname.includes("/mod/resource/view.php") ||
			url.searchParams.has("forcedownload");

		document.addEventListener(
			"click",
			(event: MouseEvent) => {
				if (event.button !== 0) return;
				if (!(event.target instanceof Element)) return;

				const link = event.target.closest<HTMLAnchorElement>("a[href]");
				if (!link) return;

				const popupUrl = link.getAttribute("onclick")?.match(/window\.open\(\s*(['"])([^'"]+)\1/)?.[2];

				const rawUrl = popupUrl ?? link.getAttribute("href");
				if (!rawUrl) return;

				const url = URL.parse(rawUrl, window.location.href);
				if (!url) return;

				if (popupUrl || fileLinkEh(url)) {
					url.searchParams.delete("forcedownload");

					event.preventDefault();
					event.stopImmediatePropagation();

					window.open(url.href, "_blank", "noopener");
					return;
				}

				const contentBlankLinkEh = link.target === "_blank" && Boolean(link.closest(".main-inner-wrapper"));
				const userNewTabRequestEh = event.ctrlKey || event.metaKey || event.shiftKey;

				if (contentBlankLinkEh && !userNewTabRequestEh) link.removeAttribute("target");
			},
			true
		);
	}

	/** A small switch in the course-index header: "side" (Moodle's layout) or "top" (a strip under the top bar).
	 * It only writes the preference; site_meta.ts applies it (html[tsk-mt-index]) and reverts it live. */
	async function setupIndexPosition() {
		const drawer = document.getElementById("theme_boost-drawers-courseindex");
		const header = drawer?.querySelector<HTMLElement>(".drawerheader");
		// Only offer the side/top toggle where there is a real course index to move. On Moodle variants whose index
		// is a different element, the standard drawer may be absent or empty — adding the button there would be dead.
		if (!drawer || !header || !drawer.querySelector(".courseindex") || header.querySelector(".tsk-index-pos"))
			return;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "tsk-index-pos";
		const render = (pos: string) => {
			const top = pos === "top";
			button.setAttribute("aria-pressed", String(top));
			button.textContent = top ? "⇆ לצד" : "⇅ למעלה";
			button.title = top ? "להחזיר את תוכן הקורס לצד" : "להעביר את תוכן הקורס לפס בראש העמוד";
			button.setAttribute("aria-label", button.title);
		};
		const {moodle_index_pos} = (await chrome.storage.local.get({moodle_index_pos: "side"})) as {
			moodle_index_pos: string;
		};
		render(moodle_index_pos);
		button.addEventListener("click", async () => {
			const next = button.getAttribute("aria-pressed") === "true" ? "side" : "top";
			render(next);
			await chrome.storage.local.set({moodle_index_pos: next});
		});
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area === "local" && changes.moodle_index_pos)
				render((changes.moodle_index_pos.newValue as string) ?? "side");
		});
		header.append(button);
	}

	/* ===================================================================
	 * Compose an email to a lecturer, from their address on the page.
	 * Reads the address + course (+ the lecturer's name from the table row), builds a Hebrew draft in the chosen
	 * tone, and opens it in Outlook's compose window. It NEVER sends — Outlook keeps it as a draft for the user to
	 * review and send. No data leaves the browser except the message the user themselves opens in their Outlook.
	 * =================================================================== */
	function tskEsc(s: string): string {
		const d = document.createElement("div");
		d.textContent = s;
		return d.innerHTML;
	}

	function tskMailDraft(purpose: string, tone: string, lecturer: string, course: string) {
		const name = lecturer ? ` ${lecturer}` : "";
		const greet = tone === "formal" ? `שלום רב${name},` : tone === "brief" ? `היי${name},` : `שלום${name},`;
		const intro = tone === "brief" ? "" : `אני לומד/ת בקורס "${course}".`;
		const lines: Record<string, string> = {
			general: "רציתי לשאול אותך לגבי [הנושא].",
			material: "יש לי שאלה על החומר: [פרטו את השאלה].",
			extension: "רציתי לבקש הארכה בהגשת [שם המטלה] בשל [הסיבה]. אשמח לדעת אם ניתן.",
			grade: "רציתי לברר לגבי הציון ב[שם המטלה/המבחן]. [פרטו].",
			meeting: "אשמח לתאם שעת קבלה או פגישה בנושא [הנושא]. מתי נוח לך?",
			thanks: "רציתי להודות לך על [פרטו].",
		};
		const close =
			tone === "formal"
				? '\n\nבברכה,\n[השם המלא שלך]\n[מספר ת"ז / מספר קורס אם נדרש]'
				: tone === "brief"
					? "\n\nתודה,\n[השם שלך]"
					: "\n\nתודה רבה,\n[השם שלך]";
		const subj: Record<string, string> = {
			general: "שאלה",
			material: "שאלה על החומר",
			extension: "בקשת הארכה",
			grade: "שאלה על ציון",
			meeting: "תיאום פגישה",
			thanks: "תודה",
		};
		return {
			subject: `${subj[purpose] ?? "פנייה"} - ${course}`,
			body: [greet, intro, lines[purpose] ?? lines.general].filter(Boolean).join("\n\n") + close,
		};
	}

	function tskLecturerName(el: Element): string {
		const tr = el.closest("tr");
		if (!tr) return "";
		for (const cell of Array.from(tr.children)) {
			if (cell === el || cell.contains(el)) continue;
			const t = (cell.textContent ?? "").replace(/\s+/g, " ").trim();
			if (t && !t.includes("@") && t.length <= 40 && !/^(מרצה|מתרגל|תרגול|תפקיד|אחרא)/.test(t)) return t;
		}
		return "";
	}

	function tskOpenMailPopover(anchor: HTMLElement, email: string, lecturer: string, course: string) {
		document.querySelector(".tsk-mailpop")?.remove();
		let tone = "polite";
		let purpose = "general";
		const pop = document.createElement("div");
		pop.className = "tsk-mailpop";
		pop.dir = "rtl";
		pop.innerHTML = `
			<div class="tsk-mailpop-h">✉️ מייל ל${tskEsc(lecturer || email)}</div>
			<div class="tsk-mailpop-row tsk-mailpop-purpose">
				<button type="button" data-p="general">שאלה כללית</button>
				<button type="button" data-p="material">שאלה על החומר</button>
				<button type="button" data-p="extension">בקשת הארכה</button>
				<button type="button" data-p="grade">שאלה על ציון</button>
				<button type="button" data-p="meeting">תיאום פגישה</button>
				<button type="button" data-p="thanks">תודה</button>
			</div>
			<div class="tsk-mailpop-row tsk-mailpop-tone"><span>טון:</span>
				<button type="button" data-t="formal">רשמי</button>
				<button type="button" data-t="polite">מנומס</button>
				<button type="button" data-t="brief">קצר</button>
			</div>
			<input class="tsk-mailpop-subj" aria-label="נושא" />
			<textarea class="tsk-mailpop-body" rows="8" aria-label="גוף ההודעה"></textarea>
			<div class="tsk-mailpop-row tsk-mailpop-actions">
				<button type="button" class="tsk-mailpop-open">פתח ב-Outlook</button>
				<button type="button" class="tsk-mailpop-copy">העתק</button>
				<button type="button" class="tsk-mailpop-close">סגור</button>
			</div>
			<div class="tsk-mailpop-note">המייל רק נוצר ב-Outlook, הוא לא נשלח. עברו עליו, מלאו את הסוגריים ושלחו בעצמכם.</div>`;
		document.body.appendChild(pop);
		const subjEl = pop.querySelector(".tsk-mailpop-subj") as HTMLInputElement;
		const bodyEl = pop.querySelector(".tsk-mailpop-body") as HTMLTextAreaElement;
		const regen = () => {
			const d = tskMailDraft(purpose, tone, lecturer, course);
			subjEl.value = d.subject;
			bodyEl.value = d.body;
			pop.querySelectorAll<HTMLElement>("[data-p]").forEach((b) =>
				b.classList.toggle("sel", b.dataset.p === purpose)
			);
			pop.querySelectorAll<HTMLElement>("[data-t]").forEach((b) =>
				b.classList.toggle("sel", b.dataset.t === tone)
			);
		};
		pop.querySelectorAll<HTMLElement>("[data-p]").forEach((b) =>
			b.addEventListener("click", () => {
				purpose = b.dataset.p!;
				regen();
			})
		);
		pop.querySelectorAll<HTMLElement>("[data-t]").forEach((b) =>
			b.addEventListener("click", () => {
				tone = b.dataset.t!;
				regen();
			})
		);
		(pop.querySelector(".tsk-mailpop-open") as HTMLButtonElement).addEventListener("click", () => {
			const q = new URLSearchParams({to: email, subject: subjEl.value, body: bodyEl.value});
			window.open(`https://outlook.office.com/mail/deeplink/compose?${q.toString()}`, "_blank", "noopener");
		});
		(pop.querySelector(".tsk-mailpop-copy") as HTMLButtonElement).addEventListener("click", () => {
			void navigator.clipboard.writeText(`${subjEl.value}\n\n${bodyEl.value}`);
		});
		(pop.querySelector(".tsk-mailpop-close") as HTMLButtonElement).addEventListener("click", () => pop.remove());
		const r = anchor.getBoundingClientRect();
		pop.style.top = `${window.scrollY + r.bottom + 6}px`;
		pop.style.insetInlineStart = `${Math.max(8, Math.min(window.innerWidth - 320, window.scrollX + r.left - 140))}px`;
		regen();
		bodyEl.focus();
	}

	function tskAddMailButton(email: string, host: Element, lecturer: string, course: string) {
		if (host.querySelector?.(".tsk-mailbtn")) return;
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "tsk-mailbtn";
		btn.textContent = "✉️ נסח מייל";
		btn.title = `נסחו מייל ל${lecturer || email} ופתחו אותו ב-Outlook (רק נוצר, לא נשלח)`;
		btn.setAttribute("aria-label", btn.title);
		btn.addEventListener("click", (e) => {
			e.preventDefault();
			tskOpenMailPopover(btn, email, lecturer, course);
		});
		if (host.tagName === "TD" || host.tagName === "LI") host.appendChild(btn);
		else host.insertAdjacentElement("afterend", btn);
	}

	async function tskSetupMailCompose() {
		const {mail_compose} = (await chrome.storage.local.get({mail_compose: true})) as {mail_compose: boolean};
		if (!mail_compose) return;
		const region = document.getElementById("region-main") ?? document.body;
		if (!region) return;
		const EMAIL = /[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)*technion\.ac\.il/i;
		const course = (
			document.querySelector("#page-header h1, .page-header-headings h1")?.textContent ?? document.title
		)
			.replace(/\s+/g, " ")
			.trim();
		// mailto links anywhere in the content
		for (const a of Array.from(region.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:"]'))) {
			if (a.dataset.tskMail) continue;
			const email = decodeURIComponent((a.getAttribute("href") ?? "").slice(7).split("?")[0]).trim();
			if (!EMAIL.test(email)) continue;
			a.dataset.tskMail = "1";
			tskAddMailButton(email, a, tskLecturerName(a), course);
		}
		// plain-text addresses inside contact-table cells / list items
		for (const el of Array.from(region.querySelectorAll<HTMLElement>("td, li"))) {
			if (el.dataset.tskMail || el.querySelector('a[href^="mailto:"]')) continue;
			const m = (el.textContent ?? "").match(EMAIL);
			if (!m) continue;
			el.dataset.tskMail = "1";
			tskAddMailButton(m[0], el, tskLecturerName(el), course);
		}
	}

	handleLinkClicks();
	await colourPage();
	// colourPage() awaits storage, so on a fast page "load" may already have fired: run now in that case.
	const onLoaded = () => {
		void setupIndexPosition();
		void tskSetupMailCompose();
		void main();
	};
	if (document.readyState === "complete") onLoaded();
	else window.addEventListener("load", onLoaded, {once: true});
})();
