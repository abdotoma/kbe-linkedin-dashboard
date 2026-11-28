import { useMemo, useState } from 'react'
import data from './data/linkedin-data.json'

const STATUS_LABELS = {
  draft: { text: 'مسودة — بانتظار الموافقة', cls: 'badge-draft' },
  approved: { text: 'معتمدة', cls: 'badge-approved' },
  published: { text: 'منشورة', cls: 'badge-published' },
  skipped: { text: 'ملغاة — لم تُنشر', cls: 'badge-skipped' },
  rejected: { text: 'مرفوضة', cls: 'badge-rejected' },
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
        <span className="publish-note">الموافقة هنا تُسجَّل محلياً فقط — النشر على LinkedIn يتم فقط بعد موافقتك، ويقوم به سامر.</span>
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
        {savedMsg ? <div className="saved-ok">تم حفظ الملاحظة بهذا المتصفح — أخبر سامر بها ليطبّقها ويعيد النشر.</div> : null}
      </div>
    </article>
  )
}

function DailyView({ overrides, onSetStatus, onClearStatus, notes, onSaveNote }) {
  const [filter, setFilter] = useState('all')
  const allItems = useMemo(() => data.days.flatMap((d) => d.items.map((it) => ({ ...it, day: d.date, dayLabel: d.label }))), [])
  const counts = useMemo(() => {
    const c = { all: allItems.length, draft: 0, published: 0, skipped: 0 }
    allItems.forEach((it) => {
      const s = overrides[it.id] || it.status
      if (s === 'draft' || s === 'approved' || s === 'rejected') c.draft += s === 'draft' ? 1 : 0
      if (s === 'published') c.published += 1
      if (s === 'skipped' || s === 'rejected') c.skipped += 1
    })
    return c
  }, [allItems, overrides])

  const pending = allItems.filter((it) => (overrides[it.id] || it.status) === 'draft')

  return (
    <div>
      <div className="stats-bar">
        <div className="stat"><strong>{allItems.length}</strong><span>بطاقة إجمالاً</span></div>
        <div className="stat stat-amber"><strong>{pending.length}</strong><span>بانتظار الموافقة</span></div>
        <div className="stat stat-teal"><strong>{counts.published}</strong><span>منشورة</span></div>
        <div className="stat stat-grey"><strong>{counts.skipped}</strong><span>ملغاة / مرفوضة</span></div>
        <div className="stat"><strong>{data.dailyLimits.draftsPerDay}</strong><span>حد المسودات اليومي</span></div>
        <div className="stat"><strong>{data.dailyLimits.publishedPerDay}</strong><span>حد المنشورات اليومي</span></div>
      </div>

      <div className="how-box">
        <strong>كيف تتم التعديلات؟</strong>
        <p>اكتب ملاحظة التعديل تحت أي مسودة، أو أخبر سامر بالمحادثة — سامر يحدّث ملف البيانات ويعيد النشر، فتظهر التعديلات هنا. الموافقة والملاحظات هنا تُحفظ في هذا المتصفح فقط، ولا تنشر شيئاً على LinkedIn.</p>
      </div>

      <div className="filters">
        <button className={filter === 'all' ? 'chip active' : 'chip'} onClick={() => setFilter('all')}>الكل ({allItems.length})</button>
        <button className={filter === 'draft' ? 'chip active' : 'chip'} onClick={() => setFilter('draft')}>بانتظار الموافقة ({pending.length})</button>
        <button className={filter === 'published' ? 'chip active' : 'chip'} onClick={() => setFilter('published')}>منشورة ({counts.published})</button>
        <button className={filter === 'skipped' ? 'chip active' : 'chip'} onClick={() => setFilter('skipped')}>ملغاة / مرفوضة ({counts.skipped})</button>
      </div>

      {data.days.map((day) => {
        const items = day.items.filter((it) => {
          const s = overrides[it.id] || it.status
          if (filter === 'all') return true
          if (filter === 'draft') return s === 'draft'
          if (filter === 'published') return s === 'published'
          if (filter === 'skipped') return s === 'skipped' || s === 'rejected'
          return true
        })
        if (items.length === 0) return null
        return (
          <section key={day.date} className="day-section">
            <h2>{day.label}</h2>
            <p className="day-summary">{day.summary}</p>
            {items.map((it) => (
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
        )
      })}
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
      {savedMsg ? <div className="saved-ok">تم حفظ الملاحظة بهذا المتصفح — أخبر سامر بها ليطبّقها ويعيد النشر.</div> : null}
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
  const [view, setView] = useState('daily')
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
        <button className={view === 'daily' ? 'tab active' : 'tab'} onClick={() => setView('daily')}>📅 العرض اليومي</button>
        <button className={view === 'weekly' ? 'tab active' : 'tab'} onClick={() => setView('weekly')}>🗓️ الخطة الأسبوعية</button>
        <button className={view === 'connect' ? 'tab active' : 'tab'} onClick={() => setView('connect')}>🤝 قائمة الإضافة</button>
      </nav>

      <main>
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
