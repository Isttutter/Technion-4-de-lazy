# Representative Moodle 4.x (Boost) fixtures for testing the extension's Moodle theme.
# Invented content only — no real courses, people or student data. Base CSS approximates Boost's defaults.
BOOST = r'''
:root{--navbar-height:60px}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:.9375rem;color:#1d2125;background:#fff;line-height:1.5}
a{color:#0f6cbf}
h1,h2,h3,h4,h5{font-weight:700;margin:0 0 .5rem}
nav.navbar{position:fixed;top:0;left:0;right:0;height:60px;display:flex;align-items:center;gap:16px;padding:0 16px;background:#fff;box-shadow:0 2px 4px rgba(0,0,0,.08);z-index:1030}
.navbar-brand{font-weight:700;color:#1d2125;text-decoration:none}
.primary-navigation{display:flex;gap:4px}
.navbar .nav-link{color:#1d2125;padding:18px 8px;border-bottom:3px solid transparent;text-decoration:none;display:block}
.primary-navigation .nav-link.active{border-bottom-color:#0f6cbf}
.usermenu{margin-inline-start:auto}
.drawer{position:fixed;top:60px;height:calc(100vh - 60px);width:285px;background:#f8f9fa;overflow:auto;z-index:1000;visibility:hidden;transition:left .2s,right .2s}
.drawer.show{visibility:visible}
.drawerheader{display:flex;align-items:center;gap:8px;height:3rem;padding:0 .5rem}
.drawercontent{height:calc(100% - 3rem);overflow-y:auto;padding:0 .5rem}
[dir=rtl] .drawer-left{right:0;border-left:1px solid #dee2e6} [dir=ltr] .drawer-left{left:0;border-right:1px solid #dee2e6}
[dir=rtl] .drawer-right{left:0;width:315px;border-right:1px solid #dee2e6} [dir=ltr] .drawer-right{right:0;width:315px;border-left:1px solid #dee2e6}
#page{margin-top:60px;padding:1.25rem 1.5rem;min-height:calc(100vh - 60px)}
[dir=rtl] #page.show-drawer-left{margin-right:285px} [dir=ltr] #page.show-drawer-left{margin-left:285px}
[dir=rtl] #page.show-drawer-right{margin-left:315px} [dir=ltr] #page.show-drawer-right{margin-right:315px}
.breadcrumb{display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0;margin:0 0 .5rem;font-size:.875rem}
.breadcrumb-item+.breadcrumb-item::before{content:"/";padding-inline-end:6px;color:#6a737b}
.secondary-navigation{border-bottom:1px solid #dee2e6;margin-bottom:1rem}
.nav-tabs{display:flex;flex-wrap:wrap;gap:4px;list-style:none;padding:0;margin:0}
.nav-tabs .nav-link{display:block;padding:.5rem 1rem;border:1px solid transparent;border-radius:.5rem .5rem 0 0;text-decoration:none;color:#1d2125}
.nav-tabs .nav-link.active{border-color:#dee2e6 #dee2e6 #fff;background:#fff;color:#0f6cbf}
.card,.block{border:1px solid rgba(0,0,0,.125);border-radius:.5rem;background:#fff;margin-bottom:1rem}
.card-body{padding:1.25rem}
.card-title{font-size:1.05rem}
.btn{background-color:transparent;color:#1d2125;display:inline-block;padding:.375rem .75rem;border:1px solid transparent;border-radius:.5rem;font-size:.9375rem;line-height:1.5;cursor:pointer;text-decoration:none;font-family:inherit}
.btn-primary{background:#0f6cbf;color:#fff}
.btn-secondary{background:#ced4da;color:#1d2125}
.btn-link{background:none;color:#0f6cbf}
.form-control,.custom-select{display:block;width:100%;padding:.375rem .75rem;border:1px solid #8f959e;border-radius:.5rem;font:inherit;background:#fff;color:#1d2125}
.form-group{margin-bottom:1rem}
.input-group{display:flex}
.input-group .form-control{flex:1}
table.generaltable{width:100%;border-collapse:collapse;margin-bottom:1rem}
.generaltable th,.generaltable td{padding:.75rem;border-top:1px solid #dee2e6;text-align:start}
.alert{padding:.75rem 1.25rem;border:1px solid transparent;border-radius:.5rem;margin-bottom:1rem}
.alert-info{background:#cfe2f2;color:#083863}
.alert-warning{background:#fcefdc;color:#7d5a29}
.alert-success{background:#d7e6d6;color:#1c3f1a}
.badge{display:inline-block;padding:.25em .4em;font-size:75%;font-weight:700;border-radius:.5rem}
.bg-success,.badge-success{background:#357a32;color:#fff}
.bg-secondary,.badge-secondary{background:#ced4da;color:#1d2125}
.text-muted{color:#6a737b}
.text-danger{color:#ca3120}
ul.topics{padding:0;margin:0}
li.section{list-style:none;padding:0 0 1rem;border-bottom:1px solid #dee2e6;margin-bottom:1rem}
.sectionname{font-size:1.3rem}
ul.section{list-style:none;padding:0;margin:0}
.activity-item{display:flex;gap:12px;align-items:center;padding:.75rem;border:1px solid transparent;border-radius:.5rem}
.activityiconcontainer{flex:0 0 40px;width:40px;height:40px;border-radius:4px;display:flex;align-items:center;justify-content:center;background:#e1e5ea;color:#fff;font-weight:700}
.activityiconcontainer.content{background:#399be2} .activityiconcontainer.assessment{background:#f7634d} .activityiconcontainer.collaboration{background:#5b40ff}
.activityname a{text-decoration:none;font-weight:600}
.activity-dates{font-size:.8rem}
.list-group{padding:0;margin:0}
.list-group-item{display:block;padding:.75rem 1rem;border:1px solid rgba(0,0,0,.125);margin-top:-1px}
.course-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}
.dashboard-card .card-img-top{height:90px;border-radius:.5rem .5rem 0 0}
.courseindex-section-title{font-weight:700;padding:6px 8px;display:block}
.courseindex-item{display:block;padding:4px 8px 4px 20px;text-decoration:none;color:#1d2125}
.courseindex-item.pageitem{background:#e7f1fa}
#page-footer{background:#343a40;color:#fff;padding:24px;margin-top:2rem}
.tox{border:1px solid #ccc;border-radius:10px;overflow:hidden}
.tox .tox-toolbar{display:flex;gap:4px;padding:4px;background:#fff;border-bottom:1px solid #ccc}
.tox .btn{border-radius:3px;background:#eee;color:#222;padding:2px 8px}
.tox [contenteditable]{min-height:120px;padding:10px;background:#fff;color:#222}
.filemanager{border:1px dashed #8f959e;border-radius:4px;padding:16px;text-align:center}
.filemanager .btn{border-radius:3px}
.que{border:1px solid #cad0d7;border-radius:2px;background:#f8f9fa;padding:12px;margin-bottom:1rem}
.que .btn{border-radius:2px}
.que input[type=text]{border-radius:2px;border:1px solid #8f959e}
.empty-message{text-align:center;padding:24px}
'''

def page(body_id, body_cls, title, main, dir='rtl', lang='he', drawers=True, extra_head=''):
    left = '''
<div class="drawer drawer-left show" id="theme_boost-drawers-courseindex" data-region="fixed-drawer">
  <div class="drawerheader"><button class="btn drawertoggle" aria-label="סגירת תוכן הקורס">✕</button></div>
  <div class="drawercontent"><nav id="courseindex" class="courseindex">
    <div class="courseindex-section"><a class="courseindex-section-title" href="#s0">כללי</a>
      <a class="courseindex-item" href="#a1">הודעות</a><a class="courseindex-item pageitem" href="#a2">סילבוס</a></div>
    <div class="courseindex-section"><a class="courseindex-section-title" href="#s1">שבוע 1: גבולות</a>
      <a class="courseindex-item" href="#a3">הרצאה 1 (PDF)</a><a class="courseindex-item" href="#a4">תרגול 1</a><a class="courseindex-item" href="#a5">מטלה 1</a></div>
    <div class="courseindex-section"><a class="courseindex-section-title" href="#s2">שבוע 2: נגזרות</a>
      <a class="courseindex-item" href="#a6">הרצאה 2 (PDF)</a><a class="courseindex-item" href="#a7">תרגול 2</a><a class="courseindex-item" href="#a8">בוחן תרגול</a></div>
    <div class="courseindex-section"><a class="courseindex-section-title" href="#s3">שבוע 3: אינטגרלים</a>
      <a class="courseindex-item" href="#a9">הרצאה 3 (PDF)</a><a class="courseindex-item" href="#a10">פורום שאלות</a></div>
  </nav></div>
</div>
<div class="drawer drawer-right show" id="theme_boost-drawers-blocks">
  <div class="drawerheader"><button class="btn drawertoggle" aria-label="סגירת בלוקים">✕</button></div>
  <div class="drawercontent"><aside id="block-region-side-pre" class="block-region">
    <section class="block card"><div class="card-body"><h5 class="card-title">אירועים קרובים</h5>
      <div class="text-muted small">אין אירועים קרובים</div></div></section>
  </aside></div>
</div>''' if drawers else ''
    pcls = 'drawers show-drawer-left show-drawer-right' if drawers else ''
    return f'''<!doctype html><html dir="{dir}" lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><style>{BOOST}</style>{extra_head}</head>
<body id="{body_id}" class="{body_cls}">
<div id="page-wrapper">
<nav class="navbar fixed-top navbar-light bg-white" aria-label="ניווט ראשי">
  <a class="navbar-brand" href="/">Moodle</a>
  <div class="primary-navigation"><a class="nav-link" href="/">בית</a><a class="nav-link active" href="/my/">לוח בקרה</a><a class="nav-link" href="/my/courses.php">הקורסים שלי</a></div>
  <div class="usermenu"><span class="usertext">סטודנט/ית לדוגמה</span></div>
</nav>
{left}
<div id="page" class="{pcls}" data-region="mainpage">
 <div id="topofscroll" class="main-inner">
  <header id="page-header"><div class="page-header-headings"><h1>{title.split(' - ')[0]}</h1></div>
   <ol class="breadcrumb"><li class="breadcrumb-item"><a href="/my/courses.php">הקורסים שלי</a></li><li class="breadcrumb-item">{title.split(' - ')[0]}</li></ol></header>
  <div id="region-main-box"><section id="region-main" aria-label="תוכן">{main}</section></div>
 </div>
 <footer id="page-footer"><div>Moodle · עמוד לדוגמה לבדיקות</div></footer>
</div></div></body></html>'''

SECONDARY = '''<div class="secondary-navigation"><ul class="nav-tabs"><li><a class="nav-link active" href="#">קורס</a></li><li><a class="nav-link" href="#">משתתפים</a></li><li><a class="nav-link" href="#">ציונים</a></li><li><a class="nav-link" href="#">עוד</a></li></ul></div>'''

def activity(icon, kind, name, href, dates='', badge=''):
    return f'''<li class="activity"><div class="activity-item">
<div class="activityiconcontainer {kind}">{icon}</div>
<div><div class="activityname"><a class="aalink" href="{href}"><span class="instancename">{name}</span></a></div>
{f'<div class="activity-dates text-muted">{dates}</div>' if dates else ''}{badge}</div></div></li>'''

CONTACT_TABLE = (
    '<table class="generaltable"><thead><tr><th>שם</th><th>כתובת מייל</th><th>תפקיד</th><th>שעת קבלה</th></tr></thead><tbody>'
    '<tr><td>ד"ר חנה מרטיסקאינו</td><td>hannam@technion.ac.il</td><td>מרצה אחראית</td><td>יום ב 13:30-14:20, בניין פיזיקה</td></tr>'
    '<tr><td>ד"ר אורן שפיר</td><td><a href="mailto:orenshafir@technion.ac.il">orenshafir@technion.ac.il</a></td><td>מרצה</td><td>יום ד 16:30</td></tr>'
    '</tbody></table>'
)
COURSE_MAIN = SECONDARY + CONTACT_TABLE + '''
<div class="alert alert-info" role="alert">שימו לב: שעת הקבלה השבוע עוברת ליום רביעי.</div>
<ul class="topics">
<li class="section course-section main clearfix" id="section-0"><div class="course-section-header"><h3 class="sectionname">כללי</h3></div>
<div class="summarytext"><p>ברוכים הבאים לקורס. כל החומרים מתעדכנים כאן.</p></div>
<ul class="section">''' + activity('📣','collaboration','הודעות הקורס','#a1') + activity('📄','content','סילבוס (PDF)','#a2', badge='<span class="badge bg-success">בוצע</span>') + '''</ul></li>
<li class="section course-section main clearfix" id="section-1"><div class="course-section-header"><h3 class="sectionname">שבוע 1: גבולות</h3></div>
<ul class="section">''' + activity('📄','content','הרצאה 1: גבולות של סדרות','#a3') + activity('📄','content','Tutorial 1 — limits (English)','#a4') + activity('📝','assessment','מטלה 1','#a5', 'פתיחה: יום ראשון · הגשה עד: יום חמישי 23:59', '<span class="badge bg-secondary">לא הוגש</span>') + '''</ul></li>
<li class="section course-section main clearfix" id="section-2"><div class="course-section-header"><h3 class="sectionname">שבוע 2: נגזרות</h3></div>
<ul class="section">''' + activity('📄','content','הרצאה 2: נגזרות','#a6') + activity('✅','assessment','בוחן תרגול','#a8','זמין עד סוף הסמסטר') + '''</ul></li>
</ul>
<div id="tsk-ai-root"><button class="btn btn-primary" id="own-btn">✨ שאל AI</button></div>'''

DASH_MAIN = '''
<section class="block block_timeline card"><div class="card-body"><h5 class="card-title">ציר זמן</h5>
<div class="input-group simplesearchform"><input class="form-control" type="search" placeholder="חיפוש לפי סוג פעילות או שם"><button class="btn btn-secondary">חיפוש</button></div>
<div data-region="event-list-content"><h5 data-region="event-list-content-date">יום חמישי</h5>
<ul class="list-group">
<li class="list-group-item" data-region="event-list-item"><a href="#">מטלה 1 מוגשת עד</a> · <span class="text-muted">חדו״א 1מ</span> <span class="text-danger">באיחור</span></li>
<li class="list-group-item" data-region="event-list-item"><a href="#">בוחן תרגול נסגר</a> · <span class="text-muted">פיזיקה 1מ</span></li>
</ul></div></div></section>
<section class="block block_myoverview card"><div class="card-body"><h5 class="card-title">סקירת הקורסים</h5>
<div class="course-grid">
''' + ''.join(f'''<div class="card dashboard-card"><div class="card-img-top" style="background:{bg}"></div><div class="card-body"><a class="coursename" href="#">{n}</a><div class="text-muted small">{sem}</div><span class="badge bg-secondary">{p}% הושלם</span></div></div>''' for n,sem,p,bg in [
 ('חדו״א 1מ','חורף',40,'linear-gradient(135deg,#7a8bd6,#b3a6e8)'),('פיזיקה 1מ','חורף',15,'linear-gradient(135deg,#5fb0a6,#9ed3c2)'),('Introduction to Programming (English)','Winter',70,'linear-gradient(135deg,#d6a07a,#e8c8a6)'),('אלגברה 1מ1','חורף',0,'linear-gradient(135deg,#a07ad6,#d0b3e8)')]) + '''
</div><div class="empty-message text-muted" data-region="empty-message">אין קורסים מוסתרים</div></div></section>'''

ASSIGN_MAIN = SECONDARY + '''
<h2>מצב ההגשה</h2>
<div class="alert alert-warning">ההגשה נסגרת בעוד יומיים ו־3 שעות.</div>
<table class="generaltable"><tbody>
<tr><th>מצב ההגשה</th><td>טרם הוגשו קבצים</td></tr>
<tr><th>מצב הציון</th><td>לא נבדק</td></tr>
<tr><th>תאריך הגשה</th><td>יום חמישי, 23:59</td></tr>
<tr><th>זמן שנותר</th><td class="text-danger">2 ימים 3 שעות</td></tr>
</tbody></table>
<a class="btn btn-primary" href="/mod/assign/view.php?id=5&action=editsubmission">הוספת הגשה</a> <button class="btn btn-secondary">ביטול</button>
<div class="modal-content" style="margin-top:24px;max-width:420px"><div class="modal-header"><h5>אישור</h5></div><div class="card-body">לשלוח את ההגשה לבדיקה?</div></div>'''

FORUM_MAIN = '''
<h2>תשובה בפורום</h2>
<div class="form-group"><label for="subj">נושא</label><input class="form-control" id="subj" type="text" value="שאלה על תרגיל 2"></div>
<div class="tox tox-tinymce" id="editor"><div class="tox-toolbar"><button class="btn tox-tbtn" id="tox-bold">B</button><button class="btn tox-tbtn">I</button><input type="text" id="tox-input" value="12pt"></div>
<div contenteditable="true" id="tox-body"><p id="tox-p">כתבו כאן את התשובה…</p></div></div>
<div class="filemanager" id="fm"><button class="btn btn-secondary" id="fm-btn">הוספת קובץ</button><p>אפשר לגרור קבצים לכאן</p></div>
<button class="btn btn-primary" id="post">פרסום בפורום</button>'''

QUESTION_MAIN = '''<div class="que" id="q1"><div class="qtext">כמה זה 2+2?</div><input type="text" id="q-input" value=""><button class="btn btn-secondary" id="q-btn">בדיקה</button></div>
<button class="btn btn-primary" id="outside">סגירת התצוגה המקדימה</button>'''

QUIZ_MAIN = '''<div class="que"><div class="qtext">שאלה 1</div><input type="text"></div><button class="btn btn-primary" id="next">העמוד הבא</button>'''
LOGIN_MAIN = '''<div class="card"><div class="card-body"><h2>התחברות</h2><input class="form-control" type="text" placeholder="שם משתמש"><button class="btn btn-primary" id="login">כניסה</button></div></div>'''

def pages():
    return {
        '/my/': page('page-my-index','pagelayout-mydashboard','לוח בקרה', DASH_MAIN, drawers=False),
        '/course/view.php?id=7': page('page-course-view-topics','path-course path-course-view course-7','חדו״א 1מ - חורף - 01040099', COURSE_MAIN),
        '/course/view.php?id=8': page('page-course-view-topics','path-course path-course-view course-8','Data Structures - Winter - 02340099', COURSE_MAIN.replace('שבוע','Week'), dir='ltr', lang='en'),
        '/mod/assign/view.php?id=5': page('page-mod-assign-view','path-mod path-mod-assign','מטלה 1', ASSIGN_MAIN),
        '/mod/assign/view.php?id=5&action=editsubmission': page('page-mod-assign-editsubmission','path-mod path-mod-assign','הגשת מטלה 1', FORUM_MAIN),
        '/mod/forum/post.php?reply=3': page('page-mod-forum-post','path-mod path-mod-forum','פורום שאלות', FORUM_MAIN),
        '/question/bank/previewquestion/preview.php?id=1': page('page-question-preview','path-question','תצוגה מקדימה', QUESTION_MAIN, drawers=False),
        '/mod/quiz/attempt.php?attempt=1': page('page-mod-quiz-attempt','path-mod path-mod-quiz','בוחן', QUIZ_MAIN),
        '/login/index.php': page('page-login-index','pagelayout-login','התחברות', LOGIN_MAIN, drawers=False),
    }
