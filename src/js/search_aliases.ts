// Bilingual search keywords for the popup's quick search, so an item is findable in both Hebrew and English (the
// visible labels are Hebrew; these add the English names and a few extra Hebrew synonyms). Keyed by element id for the
// tool rows, and by an href substring for the link rows. Missing items still match on their own label text.

const BY_ID: Record<string, string> = {
	claude_control: "claude control tab share שליטה לשונית",
	release_notes: "new whats new changelog updates bugs חדש עדכונים באגים",
	cal_moodle: "moodle assignments homework due מודל מטלות שיעורי בית",
	cal_cs: "cs computer science assignments מדמח מטלות מדעי המחשב",
	cal_webwork: "webwork assignments וובוורק מטלות",
	organizer: "organizer all tasks todo ארגונית מטלות משימות",
	calculator: "gpa calculator average grade מחשבון ממוצע ציונים",
	slides: "slides summary pdf powerpoint word book ai summarize מצגת סיכום תרגול ספר",
	video_study: "video lecture panopto quiz summary flashcards סרטון הרצאה בוחן סיכום כרטיסיות",
	outlook_draft: "outlook email mail draft reply אאוטלוק מייל טיוטה תשובה",
	today_view: "today tasks reminders plan calendar exams היום משימות תזכורות תכנון מבחנים",
	focus_mode: "focus study pomodoro timer dictation speech מצב לימוד פומודורו הכתבה ריכוז",
	learn_profile_btn: "learning profile questionnaire personalize ai פרופיל למידה שאלון התאמה",
	timer_btn: "timer countdown alarm טיימר ספירה לאחור התראה",
	calm_music: "calm music meditation focus rain spotify מוזיקה מרגיעה מדיטציה גשם ריכוז",
	recordings: "recorded course search lecture panopto חיפוש קורס מוקלט הרצאה",
	gotoPrint: "print printing טכניון הדפסה מדפסת",
	buses: "bus buses realtime אוטובוס אוטובוסים זמן אמת",
	food: "food restaurants open cafeteria מסעדות אוכל עסקים",
	downloads: "downloads manager הורדות מנהל",
	UGS_Link: "students main site סטודנטים אתר ראשי",
	gotoApps: "software apps licensed תוכנות רישיון",
};

// [substring of href, keywords]
const BY_HREF: [string, string][] = [
	["cheesefork", "cheesefork schedule timetable מזלגבינה מערכת שעות"],
	["grades.technion", "grades technion ציונים טכניוני"],
	["grades.cs", "grades cs computer science courses ציונים מדמח קורסים"],
	["outlook", "outlook email mail אאוטלוק מייל דוא״ל"],
	["panopto", "panopto recordings lectures פנופטו הקלטות הרצאות"],
	["zoom", "zoom meetings video זום פגישות"],
	["bookme", "bookme rooms study booking חדרי לימוד הזמנה"],
	["library", "library books ספרייה ספרים"],
	["calendars.technion", "academic calendar dates לוח שנה אקדמי תאריכים"],
	["arcgis", "map campus מפה קמפוס"],
	["phonebook", "phonebook directory contacts ספר טלפונים אנשי קשר"],
	["sport-tc", "sport gym fitness ספורט כושר חדר כושר"],
	["asat", "asat student union אסט אגודת סטודנטים"],
	["newuser", "account user management חשבון ניהול משתמש"],
	["ugportal", "undergraduate portal forms regulations פורטל הסמכה טפסים תקנונים"],
	["dean.technion", "dean students scholarships aid reserve דיקנט מלגות סיוע מילואים"],
	["miluim.idf", "reserve duty miluim idf army מילואים צבא צה״ל"],
	["kolzchut", "kol zchut rights כל זכות זכויות"],
	["behatsdaa", "behatsdaa benefits reserve בהצדעה הטבות מילואים"],
	["hvr.co.il", "hever benefits club חבר הטבות מועדון"],
	["inz.org", "disabled veterans idf נכי צהל ארגון"],
	["shikum.mod", "rehabilitation ministry defense study funding שיקום משרד הביטחון מימון לימודים"],
	["hachvana", "discharged soldiers grants deposit משוחררים מלגות פיקדון"],
	["diamonds4life", "diamonds for life forum יהלומים לחיים פורום יהלומי קרב"],
	["education.github", "github student pack copilot free גיטהאב סטודנט"],
	["jetbrains", "jetbrains ides student license רישיון סטודנט"],
	["office.com", "microsoft office word excel powerpoint אופיס וורד אקסל"],
	["azure", "azure cloud credit students ענן קרדיט"],
	[
		"oref.org.il",
		"oref home front command pikud haoref emergency alerts rocket siren shelter פיקוד העורף התרעות חירום אזעקה טיל מרחב מוגן",
	],
	["canishower", "can i shower safe siren alert time מקלחת אפשר להתקלח זמן התגוננות אזעקה חירום"],
];

/** English/Hebrew keywords for an item, by id then by href substring; "" when none. */
export function aliasesFor(el: {id?: string; href?: string}): string {
	if (el.id && BY_ID[el.id]) return BY_ID[el.id];
	const href = el.href ?? "";
	if (href) for (const [sub, kw] of BY_HREF) if (href.includes(sub)) return kw;
	return "";
}
