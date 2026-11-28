import { useMemo, useState } from 'react'
import data from './data/linkedin-data.json'

const STATUS_LABELS = {
  draft: { text: 'مسودة — بانتظار الموافقة', cls: 'badge-draft' },
  approved: { text: 'معتمدة', cls: 'badge-approved' },
  published: { text: 'منشورة', cls: 'badge-published' },
  skipped: { text: 'ملغاة — لم تُنشر', cls: 'badge-skipped' },
  rejected: { text: 'مرفوضة', cls: 'badge-rejected' },
}

const AR_MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول']
const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const WEEK_NAMES = ['الأسبوع الأول', 'الأسبوع الثاني', 'الأسبوع الثالث', 'الأسبوع الرابع', 'الأسبوع الخامس']

function monthKeyOf(dateStr) {
  return dateStr.slice(0, 7) // YYYY-MM
}
function monthLabelOf(monthKey) {
  const [y, m] = monthKey.split('-')
  return `${AR_MONTHS[parseInt(m, 10) - 1]} ${y}`
}
function weekOfMonth(dateStr) {
  return Math.ceil(parseInt(dateStr.slice(8, 10), 10) / 7) // 1..5
}
function weekdayOrder(dateStr) {
  // السبت أولاً (0) ثم الأحد (1) … الجمعة (6)
  return (new Date(dateStr + 'T12:00:00').getDay() + 1) % 7
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore */
  }
}

function StatusBadge({ status }) {
  const s = STATUS_LABELS[status] || STATUS_LABELS.draft
  return <span className={`badge ${s.cls}`}>{s.text}</span>
}

function Panel({ title, cls, text, note, lang }) {
  return (
    <div className={`panel ${cls}`}>
      <div className="panel-title">{title}</div>
      <div className="panel-body" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang === 'ar' ? 'ar' : 'en'}>
        {text}
      </div>
      {note ? <div className="panel-note">{note}</div> : null}
    </div>
  )
}

/* ---------- إرسال الموافقات إلى سامر بالإيميل ---------- */
/* التطبيق ثابت بلا خادم: الموافقات تُحفظ بالمتصفح فقط، وهذا الزر هو الطريقة الوحيدة لتصل إلى سامر — يبني رسالة إيميل بكل الموافقات والملاحظات. */

function dailyApprovalEntries(overrides, notes) {
  return data.days.flatMap((d) =>
    d.items
      .filter((it) => overrides[it.id] || notes[it.id])
      .map((it) => ({
        id: it.id,
        label: `${it.author} — ${it.topic}`,
        day: d.label,
        status: overrides[it.id] || null,
        note: notes[it.id] || '',
      }))
  )
}

function weeklyApprovalEntries(overrides, notes) {
  return data.weeklyPlan.posts
    .filter((p) => overrides[p.id] || notes[p.id])
    .map((p) => ({
      id: p.id,
      label: `بوست ${p.number} — ${p.topic}`,
      day: p.day,
      status: overrides[p.id] || null,
      note: notes[p.id] || '',
    }))
}

function SendApprovalsButton({ entries }) {
  if (!entries || entries.length === 0) {
    return (
      <button className="btn btn-send" disabled>
        📧 لا توجد موافقات أو ملاحظات بعد
      </button>
    )
  }
  const lines = entries.map((e) => {
    const st = e.status === 'approved' ? 'موافق ✅' : e.status === 'rejected' ? 'مرفوض ❌' : 'ملاحظة تعديل 📝'
    let line = `• [${st}] ${e.label} — ${e.day}`
    if (e.note) line += `\n    ملاحظة التعديل: ${e.note}`
    return line
  })
  const body = `مراجعة LinkedIn من لوحة عبدو:\n\n${lines.join('\n')}\n\n— أُرسلت من لوحة مراجعة LinkedIn (KBE)`
  const href = `mailto:abdofx2022@gmail.com?subject=${encodeURIComponent('موافقات LinkedIn من لوحة المراجعة')}&body=${encodeURIComponent(body)}`
  return (
    <a className="btn btn-send" href={href}>
      📧 أرسل الموافقات لسامر ({entries.length})
    </a>
  )
}

function DraftCard({ item, statusOverride, onSetStatus, onClearStatus, editNote, onSaveNote }) {
  const status = statusOverride || item.status
  const [noteDraft, setNoteDraft] = useState(editNote || '')
  const [savedMsg, setSavedMsg] = useState(false)
  const isDraft = item.status === 'draft'

  function saveNote() {
    onSaveNote(item.id, noteDraft.trim())
    setSavedMsg(true)
    setTimeout(() => setSavedMsg(false), 2500)
  }

  return (
    <article className="card">
      <header className="card-head">
        <div>
          <h3>
            {item.author}
            {item.authorEn && item.authorEn !== item.author ? (
              <span className="author-en"> · {item.authorEn}</span>
            ) : null}
          </h3>
          <div className="card-meta">
            {item.company} {item.role ? `— ${item.role}` : ''}
            {item.location && item.location !== '—' ? ` · ${item.location}` : ''}
          </div>
          <div className="card-topic">{item.topic}</div>
        </div>
        <div className="card-side">
          <StatusBadge status={status} />
          {item.kind === 'reply' ? <span className="kind-chip">رد على تعليق</span> : <span className="kind-chip">تعليق على بوست</span>}
          {item.likeDone ? <span className="kind-chip like-chip">👍 لايك</span> : null}
        </div>
      </header>

      <div className="card-info">
        <span>{item.postedAgo}</span>
        <span>·</span>
        <span>{item.engagement}</span>
        {item.link ? (
          <>
            <span>·</span>
            <a href={item.link} target="_blank" rel="noreferrer">فتح البوست على LinkedIn ↗</a>
          </>
        ) : null}
      </div>

      <div className="panels">
        <Panel title="١ — البوست (الأصل)" cls="p-post" text={item.postText} lang={item.postTextAr && /^[\u0600-\u06FF]/.test(item.postText.trim()) ? 'ar' : 'en'} note={item.postTextVerbatim === false ? 'ملخص موثّق — النص الكامل للبوست غير مسجّل حرفياً بالسجل المحلي.' : null} />
        <Panel title="٢ — ترجمة البوست" cls="p-post-ar" text={item.postTextAr} lang="ar" note={item.translationNote || null} />
        <Panel title="٣ — مسودتنا" cls="p-draft" text={item.draftText} lang={/^[\u0600-\u06FF]/.test(item.draftText.trim()) ? 'ar' : 'en'} />
        <Panel title="٤ — ترجمة المسودة" cls="p-draft-ar" text={item.draftTextAr} lang="ar" note={item.translationNoteDraft || null} />
      </div>

      {item.originalDraftText ? (
        <details className="orig-draft">
          <summary>المسودة الأولى قبل التعديل (أُلغيت)</summary>
          <div className="orig-body" dir="ltr">{item.originalDraftText}</div>
          {item.originalDraftTextAr ? <div className="orig-body">{item.originalDraftTextAr}</div> : null}
        </details>
      ) : null}

      {item.note ? <div className="item-note">📌 {item.note}</div> : null}
      {item.research ? <div className="item-research">🔍 {item.research}</div> : null}

      <div className="card-actions">
        {isDraft ? (
          <>
            <button className="btn btn-approve" onClick={() => onSetStatus(item.id, 'approved')} disabled={status === 'approved'}>
              ✓ أوافق على هذه المسودة
            </button>
            <button className="btn btn-reject" onClick={() => onSetStatus(item.id, 'rejected')} disabled={status === 'rejected'}>
              ✕ أرفضها
            </button>
          </>
        ) : null}
        {statusOverride ? (
          <button className="btn btn-reset" onClick={() => onClearStatus(item.id)}>
            إعادة تعيين الحالة
          </button>
        ) : null}
        <span className="publish-note">بعد الموافقة اضغط زر «أرسل الموافقات لسامر» بالأعلى لإرسالها إليه بالإيميل — النشر على LinkedIn يتم فقط بعد موافقتك، ويقوم به سامر.</span>
      </div>

      <div className="edit-note">
        <label>اطلب تعديلاً على هذه المسودة:</label>
        <div className="edit-row">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="مثال: اختصرها، غيّر السؤال، أضف تهنئة…"
          />
          <button className="btn btn-save" onClick={saveNote}>حفظ الملاحظة</button>
        </div>
        {editNote ? <div className="saved-note">📝 ملاحظة التعديل المطلوبة: {editNote}</div> : null}
        {savedMsg ? <div className="saved-ok">تم حفظ الملاحظة — اضغط زر «أرسل الموافقات لسامر» بالأعلى لإرسالها إلى سامر ليطبّقها.</div> : null}
      </div>
    </article>
  )
}

/* ---------- الملخصات ---------- */

function kbeStats(overrides) {
  const allItems = data.days.flatMap((d) => d.items)
  const pending = allItems.filter((it) => (overrides[it.id] || it.status) === 'draft').length
  const published = allItems.filter((it) => (overrides[it.id] || it.status) === 'published').length
  const planApproved = data.weeklyPlan.posts.filter((p) => (overrides[p.id] || p.status) === 'approved').length
  return { total: allItems.length, pending, published, planTotal: data.weeklyPlan.posts.length, planApproved, connect: data.connectQueue.counts }
}

function HomeView({ overrides, goTo }) {
  const s = kbeStats(overrides)
  return (
    <div>
      <div className="summary-grid">
        <article className="card summary-card" onClick={() => goTo('kbe')} role="button" tabIndex={0}>
          <h2>📊 ملخص KBE</h2>
          <p className="day-summary">KBE Energy · LinkedIn · حساب ABDO TARRIS — البيانات من شغل سامر (المسودات، الخطة الأسبوعية، قائمة الإضافة).</p>
          <div className="stats-bar">
            <div className="stat stat-amber"><strong>{s.pending}</strong><span>مسودة بانتظار الموافقة</span></div>
            <div className="stat stat-teal"><strong>{s.published}</strong><span>تعليق منشور</span></div>
            <div className="stat"><strong>{s.planApproved} / {s.planTotal}</strong><span>بوستات الخطة المعتمدة</span></div>
            <div className="stat stat-green"><strong>{s.connect.sent}</strong><span>طلب إضافة مُرسل</span></div>
            <div className="stat"><strong>{s.connect.approved}</strong><span>معتمد للإرسال</span></div>
          </div>
          <span className="summary-link">فتح ملخص KBE ←</span>
        </article>

        <article className="card summary-card locked" onClick={() => goTo('smart')} role="button" tabIndex={0}>
          <h2>🔒 ملخص Smart Solar</h2>
          <p className="day-summary">ملف منفصل وحسّاس، يديره مارلي. سامر ممنوع يكتب أي شيء هنا — لا بيانات تُسجَّل من هذه اللوحة.</p>
          <div className="locked-note">هذا القسم للعرض فقط، ولا يحتوي على أي بيانات من سامر. أي تسوية تخص Smart Solar تتم خارج هذه اللوحة، ولا تُسجَّل أبداً بنظام Q Production.</div>
          <span className="summary-link">فتح ملخص Smart Solar ←</span>
        </article>
      </div>
      <p className="day-summary">اختر ملخصاً من الأعلى، أو انتقل مباشرة إلى: العرض اليومي (شهر ← أسبوع ← يوم)، الخطة الأسبوعية، أو قائمة الإضافة.</p>
    </div>
  )
}

function KbeSummaryView({ overrides, goTo }) {
  const s = kbeStats(overrides)
  return (
    <div>
      <div className="week-head">
        <h2>ملخص KBE — LinkedIn</h2>
        <p>كل الأرقام هنا من بيانات KBE فقط (مسودات التعليقات، الخطة الأسبوعية، قائمة الإضافة). آخر تحديث للبيانات: {data.meta.updatedAt}</p>
      </div>
      <div className="stats-bar">
        <div className="stat"><strong>{s.total}</strong><span>بطاقة تعليق إجمالاً</span></div>
        <div className="stat stat-amber"><strong>{s.pending}</strong><span>مسودة بانتظار الموافقة</span></div>
        <div className="stat stat-teal"><strong>{s.published}</strong><span>تعليق منشور</span></div>
        <div className="stat"><strong>{s.planApproved} / {s.planTotal}</strong><span>بوستات الخطة المعتمدة</span></div>
        <div className="stat stat-green"><strong>{s.connect.sent}</strong><span>طلب إضافة مُرسل</span></div>
        <div className="stat"><strong>{s.connect.approved}</strong><span>معتمد للإرسال</span></div>
        <div className="stat"><strong>{s.connect.pending}</strong><span>بانتظار بقائمة الإضافة</span></div>
      </div>
      <div className="card-actions">
        <button className="btn btn-save" onClick={() => goTo('daily')}>العرض اليومي ←</button>
        <button className="btn btn-save" onClick={() => goTo('weekly')}>الخطة الأسبوعية ←</button>
        <button className="btn btn-save" onClick={() => goTo('connect')}>قائمة الإضافة ←</button>
      </div>
      <div className="how-box">
        <strong>الخطة الأسبوعية الحالية:</strong>
        <p>{data.weeklyPlan.week} — {data.weeklyPlan.summary}</p>
      </div>
    </div>
  )
}

function SmartSolarView() {
  return (
    <div>
      <div className="week-head">
        <h2>ملخص Smart Solar</h2>
        <p>قسم منفصل عن KBE تماماً.</p>
      </div>
      <div className="card">
        <div className="locked-note">
          🔒 هذا القسم مغلق أمام سامر: ممنوع كتابة أي شيء هنا، ولا تُعرض فيه أي بيانات من هذه اللوحة.
          ملف Smart Solar ملف منفصل وحسّاس يديره مارلي، وتسوياته لا تُسجَّل أبداً بنظام Q Production ولا تختلط ببيانات KBE.
        </div>
      </div>
    </div>
  )
}

/* ---------- العرض اليومي: شهر ← أسبوع ← أيام السبت إلى الخميس ---------- */

function DailyView({ overrides, onSetStatus, onClearStatus, notes, onSaveNote }) {
  const [filter, setFilter] = useState('all')

  const allDays = data.days
  const latestDate = useMemo(() => [...allDays].sort((a, b) => a.date.localeCompare(b.date)).pop()?.date, [allDays])

  const months = useMemo(() => {
    const set = new Set(allDays.map((d) => monthKeyOf(d.date)))
    return [...set].sort().reverse() // الأحدث أولاً
  }, [allDays])
  const [month, setMonth] = useState(months[0])

  const weeksInMonth = useMemo(() => {
    const set = new Set(allDays.filter((d) => monthKeyOf(d.date) === month).map((d) => weekOfMonth(d.date)))
    return [...set].sort((a, b) => a - b)
  }, [month, allDays])
  const [week, setWeek] = useState(null)
  const activeWeek = week && weeksInMonth.includes(week) ? week : weeksInMonth[weeksInMonth.length - 1]

  const daysInWeek = useMemo(() => {
    return allDays
      .filter((d) => monthKeyOf(d.date) === month && weekOfMonth(d.date) === activeWeek)
      .sort((a, b) => weekdayOrder(a.date) - weekdayOrder(b.date))
  }, [month, activeWeek, allDays])

  // يوم واحد فقط في كل مرة — الافتراضي: اليوم الأحدث في البيانات (اليوم)
  const [day, setDay] = useState(latestDate)
  const selectedDay = daysInWeek.find((d) => d.date === day) || daysInWeek[0] || null
  const dayItems = selectedDay ? selectedDay.items : []
  const counts = useMemo(() => {
    const c = { all: dayItems.length, draft: 0, published: 0, skipped: 0 }
    dayItems.forEach((it) => {
      const s = overrides[it.id] || it.status
      if (s === 'draft') c.draft += 1
      if (s === 'published') c.published += 1
      if (s === 'skipped' || s === 'rejected') c.skipped += 1
    })
    return c
  }, [dayItems, overrides])

  const pending = dayItems.filter((it) => (overrides[it.id] || it.status) === 'draft')

  function firstDayOf(monthKey, weekNum) {
    const days = allDays
      .filter((d) => monthKeyOf(d.date) === monthKey && weekOfMonth(d.date) === weekNum)
      .sort((a, b) => weekdayOrder(a.date) - weekdayOrder(b.date))
    return days.length ? days[0].date : null
  }

  function pickMonth(m) {
    const weeks = [...new Set(allDays.filter((d) => monthKeyOf(d.date) === m).map((d) => weekOfMonth(d.date)))].sort((a, b) => a - b)
    const w = weeks[weeks.length - 1]
    setMonth(m)
    setWeek(w)
    setDay(firstDayOf(m, w))
  }

  function pickWeek(w) {
    setWeek(w)
    setDay(firstDayOf(month, w))
  }

  return (
    <div>
      <div className="stats-bar">
        <div className="stat"><strong>{counts.all}</strong><span>بطاقة بهذا اليوم</span></div>
        <div className="stat stat-amber"><strong>{pending.length}</strong><span>بانتظار الموافقة</span></div>
        <div className="stat stat-teal"><strong>{counts.published}</strong><span>منشورة</span></div>
        <div className="stat stat-grey"><strong>{counts.skipped}</strong><span>ملغاة / مرفوضة</span></div>
        <div className="stat"><strong>{data.dailyLimits.draftsPerDay}</strong><span>حد المسودات اليومي</span></div>
        <div className="stat"><strong>{data.dailyLimits.publishedPerDay}</strong><span>حد المنشورات اليومي</span></div>
      </div>

      <div className="send-bar">
        <SendApprovalsButton entries={dailyApprovalEntries(overrides, notes)} />
        <span className="send-hint">اضغط الزر بعد كل موافقة أو ملاحظة، فيُرسل كل شيء إلى سامر بالإيميل فوراً — وإلا فلن يرى موافقاتك.</span>
      </div>

      <div className="how-box">
        <strong>كيف تتم التعديلات؟</strong>
        <p>اكتب ملاحظة التعديل تحت أي مسودة، ثم اضغط زر «أرسل الموافقات لسامر» بالأعلى — فيرسل موافقاتك وملاحظاتك إلى سامر بالإيميل، فيطبّقها ويعيد النشر. لا يُنشر أي شيء على LinkedIn من هنا.</p>
      </div>

      <div className="nav-level">
        <span className="nav-label">الشهر:</span>
        <div className="filters">
          {months.map((m) => (
            <button key={m} className={month === m ? 'chip active' : 'chip'} onClick={() => pickMonth(m)}>{monthLabelOf(m)}</button>
          ))}
        </div>
      </div>

      <div className="nav-level">
        <span className="nav-label">الأسبوع:</span>
        <div className="filters">
          {weeksInMonth.map((w) => (
            <button key={w} className={activeWeek === w ? 'chip active' : 'chip'} onClick={() => pickWeek(w)}>{WEEK_NAMES[w - 1]}</button>
          ))}
        </div>
      </div>

      <div className="nav-level">
        <span className="nav-label">اليوم:</span>
        <div className="filters day-tabs">
          {daysInWeek.map((d) => (
            <button
              key={d.date}
              className={selectedDay && d.date === selectedDay.date ? 'chip day-tab active' : 'chip day-tab'}
              onClick={() => setDay(d.date)}
            >
              {AR_WEEKDAYS[new Date(d.date + 'T12:00:00').getDay()]} {parseInt(d.date.slice(8, 10), 10)}
            </button>
          ))}
        </div>
      </div>

      <div className="filters">
        <button className={filter === 'all' ? 'chip active' : 'chip'} onClick={() => setFilter('all')}>الكل ({counts.all})</button>
        <button className={filter === 'draft' ? 'chip active' : 'chip'} onClick={() => setFilter('draft')}>بانتظار الموافقة ({pending.length})</button>
        <button className={filter === 'published' ? 'chip active' : 'chip'} onClick={() => setFilter('published')}>منشورة ({counts.published})</button>
        <button className={filter === 'skipped' ? 'chip active' : 'chip'} onClick={() => setFilter('skipped')}>ملغاة / مرفوضة ({counts.skipped})</button>
      </div>

      {selectedDay ? (
        <section className="day-section">
          <h2>{selectedDay.label}</h2>
          <p className="day-summary">{selectedDay.summary}</p>
          {dayItems
            .filter((it) => {
              const s = overrides[it.id] || it.status
              if (filter === 'all') return true
              if (filter === 'draft') return s === 'draft'
              if (filter === 'published') return s === 'published'
              if (filter === 'skipped') return s === 'skipped' || s === 'rejected'
              return true
            })
            .map((it) => (
              <DraftCard
                key={it.id}
                item={it}
                statusOverride={overrides[it.id]}
                onSetStatus={onSetStatus}
                onClearStatus={onClearStatus}
                editNote={notes[it.id]}
                onSaveNote={onSaveNote}
              />
            ))}
        </section>
      ) : (
        <p className="day-summary">لا توجد أيام بهذا الأسبوع في البيانات.</p>
      )}
    </div>
  )
}

function WeeklyView({ overrides, onSetStatus, onClearStatus, notes, onSaveNote }) {
  return (
    <div>
      <div className="week-head">
        <h2>الخطة الأسبوعية — {data.weeklyPlan.week}</h2>
        <p>{data.weeklyPlan.summary}</p>
        <p className="week-meta">أُعدّت بتاريخ {data.weeklyPlan.preparedOn} · كل البوستات بالإنجليزي · مسودات للموافقة بالأرقام (1، 2، 3)</p>
      </div>
      <div className="send-bar">
        <SendApprovalsButton entries={weeklyApprovalEntries(overrides, notes)} />
        <span className="send-hint">اضغط الزر بعد كل موافقة أو ملاحظة، فيُرسل كل شيء إلى سامر بالإيميل فوراً — وإلا فلن يرى موافقاتك.</span>
      </div>
      {data.weeklyPlan.posts.map((post) => {
        const status = overrides[post.id] || post.status
        return (
          <article key={post.id} className="card week-card">
            <header className="card-head">
              <div>
                <h3>بوست {post.number} — {post.topic}</h3>
                <div className="card-meta">{post.day} · {post.type} · اللغة: {post.language} · الصيغة: {post.format}</div>
              </div>
              <StatusBadge status={status} />
            </header>

            <div className="week-texts">
              <div className="week-col week-en">
                <div className="panel-title">النص الإنجليزي</div>
                <div className="panel-body" dir="ltr" lang="en">{post.textEn}</div>
              </div>
              <div className="week-col week-ar">
                <div className="panel-title">الترجمة العربية</div>
                <div className="panel-body" dir="rtl" lang="ar">{post.textAr}</div>
              </div>
            </div>

            {post.slides && post.slides.length > 0 ? (
              <div className="slides">
                <div className="slides-title">الشرائح (5):</div>
                {post.slides.map((s, i) => (
                  <div key={i} className="slide">
                    <strong>شريحة {i + 1}</strong>
                    <div dir="ltr" lang="en">{s.en}</div>
                    <div dir="rtl" lang="ar">{s.ar}</div>
                  </div>
                ))}
              </div>
            ) : null}

            {post.visual ? <div className="item-note">🖼️ {post.visual}</div> : null}
            <div className="tags-block">
              <div><strong>الهاشتاغات المقترحة:</strong> <span dir="ltr">{post.hashtags}</span></div>
              <div><strong>الكلمات المفتاحية للبحث:</strong> {post.keywords}</div>
            </div>
            <div className="item-research">🔍 المصادر: {post.sources}</div>

            <div className="card-actions">
              <button className="btn btn-approve" onClick={() => onSetStatus(post.id, 'approved')} disabled={status === 'approved'}>
                ✓ أوافق على بوست {post.number}
              </button>
              <button className="btn btn-reject" onClick={() => onSetStatus(post.id, 'rejected')} disabled={status === 'rejected'}>
                ✕ أرفضه
              </button>
              {overrides[post.id] ? (
                <button className="btn btn-reset" onClick={() => onClearStatus(post.id)}>إعادة تعيين الحالة</button>
              ) : null}
              <span className="publish-note">النشر يتم فقط بعد موافقتك على النص النهائي حرفياً.</span>
            </div>

            <div className="edit-note">
              <label>اطلب تعديلاً على هذا البوست:</label>
              <EditNoteInput id={post.id} value={notes[post.id] || ''} onSave={onSaveNote} />
              {notes[post.id] ? <div className="saved-note">📝 ملاحظة التعديل المطلوبة: {notes[post.id]}</div> : null}
            </div>
          </article>
        )
      })}
    </div>
  )
}

function EditNoteInput({ id, value, onSave }) {
  const [text, setText] = useState(value)
  const [savedMsg, setSavedMsg] = useState(false)
  return (
    <div>
      <div className="edit-row">
        <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="مثال: غيّر العنوان، أضف هاشتاغ، اختصر الشريحة 3…" />
        <button className="btn btn-save" onClick={() => { onSave(id, text.trim()); setSavedMsg(true); setTimeout(() => setSavedMsg(false), 2500) }}>حفظ الملاحظة</button>
      </div>
      {savedMsg ? <div className="saved-ok">تم حفظ الملاحظة — اضغط زر «أرسل الموافقات لسامر» بالأعلى لإرسالها إلى سامر ليطبّقها.</div> : null}
    </div>
  )
}

function ConnectView() {
  const q = data.connectQueue
  const c = q.counts
  return (
    <div>
      <div className="week-head">
        <h2>قائمة الإضافة على LinkedIn</h2>
        <p>{q.rule}</p>
        <p className="week-meta">المصدر: {q.source}</p>
      </div>

      <div className="stats-bar">
        <div className="stat"><strong>{c.total}</strong><span>إجمالي الصفوف</span></div>
        <div className="stat stat-teal"><strong>{c.sent}</strong><span>أُرسلت</span></div>
        <div className="stat stat-grey"><strong>{c.skipped}</strong><span>مستبعدة</span></div>
        <div className="stat"><strong>{c.pendingRequests}</strong><span>طلب معلّق أصلاً</span></div>
        <div className="stat stat-amber"><strong>{c.pending}</strong><span>بانتظار</span></div>
        <div className="stat stat-green"><strong>{c.approved}</strong><span>معتمدة للإرسال</span></div>
        <div className="stat"><strong>{c.awaiting}</strong><span>بانتظار التحقق/الموافقة</span></div>
      </div>

      <div className="schedule-box">📅 <strong>جدول الإرسال:</strong> {q.schedule}</div>

      {q.batches.map((b) => (
        <section key={b.name} className="batch">
          <h3>{b.name}</h3>
          <p className="day-summary">{b.approval}</p>
          <table className="qtable">
            <thead><tr><th>#</th><th>الاسم</th><th>الشركة</th><th>الدور</th><th>ملاحظة</th><th>البروفايل</th></tr></thead>
            <tbody>
              {b.people.map((p) => (
                <tr key={p.num}>
                  <td>{p.num}</td>
                  <td>{p.name}</td>
                  <td>{p.company}</td>
                  <td>{p.role}</td>
                  <td>{p.note}</td>
                  <td>{p.url ? <a href={p.url} target="_blank" rel="noreferrer">LinkedIn ↗</a> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      <section className="batch">
        <h3>طلبات معلّقة أصلاً — لا يُعاد إرسالها</h3>
        <table className="qtable">
          <thead><tr><th>#</th><th>الاسم</th><th>الشركة</th><th>الدور</th></tr></thead>
          <tbody>
            {q.pendingRequests.map((p) => (
              <tr key={p.num}><td>{p.num}</td><td>{p.name}</td><td>{p.company}</td><td>{p.role}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="batch">
        <h3>مستبعدة — لا تُرسل إلا بتفاصيل إضافية من عبدو</h3>
        <table className="qtable">
          <thead><tr><th>#</th><th>الاسم</th><th>الشركة</th><th>السبب</th></tr></thead>
          <tbody>
            {q.skipped.map((p) => (
              <tr key={p.num}><td>{p.num}</td><td>{p.name}</td><td>{p.company}</td><td>{p.reason}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="batch">
        <h3>أُرسلت ({q.sent.length})</h3>
        <table className="qtable">
          <thead><tr><th>#</th><th>الاسم</th><th>الشركة</th><th>متى</th></tr></thead>
          <tbody>
            {q.sent.map((p) => (
              <tr key={p.num}><td>{p.num}</td><td>{p.name}</td><td>{p.company}</td><td>{p.when}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="batch">
        <h3>بانتظار التحقق والموافقة ({q.awaiting.length})</h3>
        <table className="qtable">
          <thead><tr><th>#</th><th>الاسم</th><th>الشركة</th></tr></thead>
          <tbody>
            {q.awaiting.map((p) => (
              <tr key={p.num}><td>{p.num}</td><td>{p.name}</td><td>{p.company}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

export default function App() {
  const [view, setView] = useState('home')
  const [overrides, setOverrides] = useState(() => loadJson('kbe-li-status', {}))
  const [notes, setNotes] = useState(() => loadJson('kbe-li-notes', {}))

  function setStatus(id, status) {
    const next = { ...overrides, [id]: status }
    setOverrides(next)
    saveJson('kbe-li-status', next)
  }
  function clearStatus(id) {
    const next = { ...overrides }
    delete next[id]
    setOverrides(next)
    saveJson('kbe-li-status', next)
  }
  function saveNote(id, text) {
    const next = { ...notes }
    if (text) next[id] = text
    else delete next[id]
    setNotes(next)
    saveJson('kbe-li-notes', next)
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>لوحة مراجعة LinkedIn</h1>
          <p className="subtitle">KBE Energy · حساب ABDO TARRIS · طاقة شمسية — السعودية والعراق</p>
        </div>
        <div className="header-meta">
          <span>آخر تحديث للبيانات: {data.meta.updatedAt}</span>
          <a href={data.meta.profileUrl} target="_blank" rel="noreferrer">بروفايل عبدو على LinkedIn ↗</a>
        </div>
      </header>

      <nav className="tabs">
        <button className={view === 'home' ? 'tab active' : 'tab'} onClick={() => setView('home')}>🏠 الملخصات</button>
        <button className={view === 'kbe' ? 'tab active' : 'tab'} onClick={() => setView('kbe')}>📊 ملخص KBE</button>
        <button className={view === 'smart' ? 'tab active' : 'tab'} onClick={() => setView('smart')}>🔒 ملخص Smart Solar</button>
        <button className={view === 'daily' ? 'tab active' : 'tab'} onClick={() => setView('daily')}>📅 العرض اليومي</button>
        <button className={view === 'weekly' ? 'tab active' : 'tab'} onClick={() => setView('weekly')}>🗓️ الخطة الأسبوعية</button>
        <button className={view === 'connect' ? 'tab active' : 'tab'} onClick={() => setView('connect')}>🤝 قائمة الإضافة</button>
      </nav>

      <main>
        {view === 'home' ? (
          <HomeView overrides={overrides} goTo={setView} />
        ) : null}
        {view === 'kbe' ? (
          <KbeSummaryView overrides={overrides} goTo={setView} />
        ) : null}
        {view === 'smart' ? (
          <SmartSolarView />
        ) : null}
        {view === 'daily' ? (
          <DailyView overrides={overrides} onSetStatus={setStatus} onClearStatus={clearStatus} notes={notes} onSaveNote={saveNote} />
        ) : null}
        {view === 'weekly' ? (
          <WeeklyView overrides={overrides} onSetStatus={setStatus} onClearStatus={clearStatus} notes={notes} onSaveNote={saveNote} />
        ) : null}
        {view === 'connect' ? <ConnectView /> : null}
      </main>

      <footer className="app-footer">
        <p>قاعدة ثابتة: لا يُنشر أي تعليق أو بوست أو لايك بدون موافقة عبدو الصريحة على النص النهائي حرفياً. هذه اللوحة للمراجعة فقط.</p>
        <p>البيانات من: {data.meta.sources.join(' · ')}</p>
      </footer>
    </div>
  )
}
