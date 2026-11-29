import { useEffect, useMemo, useState } from 'react'
import data from './data/linkedin-data.json'
import {
  sbEnabled,
  fetchDailyRows,
  fetchWeeklyRows,
  fetchPeople,
  patchInteraction,
  buildPeopleMap,
  mapInteractionToItem,
  splitDmItems,
  groupDays,
  mapWeeklyRow,
  latestWeeklyPlan,
  weekLabelFor,
  baghdadDate,
  baghdadLabel,
  todayBaghdadLabel,
  smartEnabled,
  fetchSmartRows,
  fetchSmartPeople,
  patchSmartInteraction,
  buildSmartPeopleMap,
  mapSmartInteractionToItem,
} from './supabase'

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
  // الأسبوع يبدأ السبت وينتهي الجمعة. أسبوع الشهر = الأسبوع (سبت–جمعة) الذي يقع
  // فيه التاريخ، ويُحسب من سبت أسبوع اليوم الأول من الشهر (وقد يكون من الشهر السابق).
  // مثال تشرين الثاني 2026 (1 منه أحد): السبت 21–الجمعة 27 أسبوع رابع، والسبت 28 أسبوع خامس.
  const d = new Date(dateStr + 'T12:00:00')
  const first = new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0)
  const backToSat = (first.getDay() + 1) % 7 // أيام الرجوع من اليوم الأول إلى سبت أسبوعه
  const firstSat = new Date(first)
  firstSat.setDate(1 - backToSat)
  const diffDays = Math.round((d - firstSat) / 86400000)
  return Math.floor(diffDays / 7) + 1
}
function weekRangeLabel(monthKey, weekNum) {
  // نطاق الأسبوع (سبت–جمعة) بصيغة: السبت 21 – الجمعة 27 تشرين الثاني
  const [y, m] = monthKey.split('-').map((v) => parseInt(v, 10))
  const first = new Date(y, m - 1, 1, 12, 0, 0)
  const backToSat = (first.getDay() + 1) % 7
  const sat = new Date(first)
  sat.setDate(1 - backToSat + (weekNum - 1) * 7)
  const fri = new Date(sat)
  fri.setDate(sat.getDate() + 6)
  const dayName = (dt) => AR_WEEKDAYS[dt.getDay()]
  const dayNum = (dt) => dt.getDate()
  const monthName = (dt) => AR_MONTHS[dt.getMonth()]
  const sameMonth = sat.getMonth() === fri.getMonth()
  const start = `${dayName(sat)} ${dayNum(sat)}${sameMonth ? '' : ' ' + monthName(sat)}`
  const end = `${dayName(fri)} ${dayNum(fri)} ${monthName(fri)}`
  return `${start} – ${end}`
}

// Fallback mode only (Supabase not configured / unreachable): local
// overrides kept in this browser, exactly as the first version did.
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

function DraftCard({ item, statusOverride, onSetStatus, onClearStatus, editNote, onSaveNote, live, saving }) {
  const status = statusOverride || item.status
  const [noteDraft, setNoteDraft] = useState(editNote || '')
  const [savedMsg, setSavedMsg] = useState(false)
  const isDraft = item.status === 'draft'

  function saveNote() {
    if (!noteDraft.trim()) return
    onSaveNote(item.id, noteDraft.trim())
    setSavedMsg(true)
    setTimeout(() => setSavedMsg(false), 4000)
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
        {item.engagement ? (
          <>
            <span>·</span>
            <span>{item.engagement}</span>
          </>
        ) : null}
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
            <button className="btn btn-approve" onClick={() => onSetStatus(item.id, 'approved')} disabled={status === 'approved' || saving}>
              ✓ أوافق على هذه المسودة
            </button>
            <button className="btn btn-reject" onClick={() => onSetStatus(item.id, 'rejected')} disabled={status === 'rejected' || saving}>
              ✕ أرفضها
            </button>
          </>
        ) : null}
        {statusOverride ? (
          <button className="btn btn-reset" onClick={() => onClearStatus(item.id)}>
            إعادة تعيين الحالة
          </button>
        ) : null}
        {saving ? <span className="publish-note">جارٍ الحفظ في Supabase…</span> : null}
        <span className="publish-note">
          {live
            ? 'الموافقة تُحفظ في Supabase فوراً — سامر يراها وينشر على LinkedIn بعدها. لا يُنشر أي شيء من هنا.'
            : 'الموافقة هنا محلية فقط (تُحفظ بهذا المتصفح) — Supabase غير متصل. النشر على LinkedIn يتم فقط بعد موافقتك، ويقوم به سامر.'}
        </span>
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
          <button className="btn btn-save" onClick={saveNote} disabled={saving}>حفظ الملاحظة</button>
        </div>
        {editNote ? <div className="saved-note">📝 ملاحظة التعديل المطلوبة: {editNote}</div> : null}
        {savedMsg ? (
          <div className="saved-ok">
            {live ? 'تم حفظ الملاحظة في Supabase — سامر يراها ويطبّقها.' : 'تم حفظ الملاحظة بهذا المتصفح — أخبر سامر بها ليطبّقها.'}
          </div>
        ) : null}
      </div>
    </article>
  )
}

/* ---------- بطاقة رسالة متابعة (DM) — نفس أزرار الموافقة/الرفض والحفظ ---------- */

function DmCard({ item, statusOverride, onSetStatus, onClearStatus, editNote, onSaveNote, live, saving }) {
  const status = statusOverride || item.status
  const [noteDraft, setNoteDraft] = useState(editNote || '')
  const [savedMsg, setSavedMsg] = useState(false)
  const isDraft = item.status === 'draft'
  const dmLang = /^[\u0600-\u06FF]/.test((item.draftText || '').trim()) ? 'ar' : 'en'

  function saveNote() {
    if (!noteDraft.trim()) return
    onSaveNote(item.id, noteDraft.trim())
    setSavedMsg(true)
    setTimeout(() => setSavedMsg(false), 4000)
  }

  return (
    <article className="card">
      <header className="card-head">
        <div>
          <h3>{item.author}</h3>
          <div className="card-meta">
            {item.company} {item.role ? `— ${item.role}` : ''}
          </div>
          <div className="card-topic">
            {item.dmStep ? `رسالة المتابعة ${item.dmStep} من 3` : 'رسالة متابعة'}
          </div>
        </div>
        <div className="card-side">
          <StatusBadge status={status} />
          <span className="kind-chip">💬 رسالة متابعة</span>
          {item.dmStep ? <span className="kind-chip">الرسالة {item.dmStep} من 3</span> : null}
        </div>
      </header>

      <div className="card-info">
        <span>{item.postedAgo}</span>
      </div>

      <div className="panels">
        <Panel title="نص الرسالة" cls="p-draft" text={item.draftText} lang={dmLang} />
        <Panel title="ترجمة الرسالة" cls="p-draft-ar" text={item.draftTextAr} lang="ar" />
      </div>

      {item.note ? <div className="item-note">📌 {item.note}</div> : null}
      {item.research ? <div className="item-research">🔍 {item.research}</div> : null}

      <div className="card-actions">
        {isDraft ? (
          <>
            <button className="btn btn-approve" onClick={() => onSetStatus(item.id, 'approved')} disabled={status === 'approved' || saving}>
              ✓ أوافق على إرسال هذه الرسالة
            </button>
            <button className="btn btn-reject" onClick={() => onSetStatus(item.id, 'rejected')} disabled={status === 'rejected' || saving}>
              ✕ أرفضها
            </button>
          </>
        ) : null}
        {statusOverride ? (
          <button className="btn btn-reset" onClick={() => onClearStatus(item.id)}>
            إعادة تعيين الحالة
          </button>
        ) : null}
        {saving ? <span className="publish-note">جارٍ الحفظ في Supabase…</span> : null}
        <span className="publish-note">
          {live
            ? 'الموافقة تُحفظ في Supabase فوراً — سامر يراها ويرسل الرسالة بموعدها. لا تُرسل أي رسالة من هنا.'
            : 'الموافقة هنا محلية فقط (تُحفظ بهذا المتصفح) — Supabase غير متصل. الإرسال يتم فقط بعد موافقتك، ويقوم به سامر.'}
        </span>
      </div>

      <div className="edit-note">
        <label>اطلب تعديلاً على هذه الرسالة:</label>
        <div className="edit-row">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="مثال: اختصرها، غيّر السؤال، اجعلها أبسط…"
          />
          <button className="btn btn-save" onClick={saveNote} disabled={saving}>حفظ الملاحظة</button>
        </div>
        {editNote ? <div className="saved-note">📝 ملاحظة التعديل المطلوبة: {editNote}</div> : null}
        {savedMsg ? (
          <div className="saved-ok">
            {live ? 'تم حفظ الملاحظة في Supabase — سامر يراها ويطبّقها.' : 'تم حفظ الملاحظة بهذا المتصفح — أخبر سامر بها ليطبّقها.'}
          </div>
        ) : null}
      </div>
    </article>
  )
}

/* ---------- الملخصات ---------- */

// One shared connection state for every view: 'loading' while the live
// rows are being fetched, 'live' once Supabase answers, 'fallback' only
// when Supabase is truly unreachable or the env vars are missing.
// (Before this fix the summary views had no loading state: while the
// fetch was still running they wrongly said "Supabase غير متصل".)
// The server's real error text (truncated): a database constraint error
// (e.g. a status value the database refuses) is not a connection problem,
// and the user must be able to tell the difference.
function serverErrorText(err) {
  return String((err && err.message) || err || '').slice(0, 220)
}

function liveSourceText(sbState) {
  if (sbState === 'loading') return 'جارٍ الاتصال بـ Supabase لجلب البيانات الحية…'
  if (sbState === 'live') return 'البيانات حية من Supabase (مسودات، خطة، موافقات).'
  return 'البيانات من الملف المحلي — Supabase غير متصل.'
}

function kbeStats(days, planPosts, overrides = {}) {
  const allItems = days.flatMap((d) => d.items)
  const st = (it) => overrides[it.id] || it.status
  const pending = allItems.filter((it) => st(it) === 'draft').length
  const published = allItems.filter((it) => st(it) === 'published').length
  const planApproved = planPosts.filter((p) => (overrides[p.id] || p.status) === 'approved').length
  return { total: allItems.length, pending, published, planTotal: planPosts.length, planApproved, connect: data.connectQueue.counts }
}

function HomeView({ days, planPosts, sbState, overrides, goTo, smartDays, smartState }) {
  const s = kbeStats(days, planPosts, overrides)
  const smartItems = (smartDays || []).flatMap((d) => d.items)
  const smartPending = smartItems.filter((it) => it.status === 'draft').length
  const smartPublished = smartItems.filter((it) => it.status === 'published').length
  return (
    <div>
      <div className="summary-grid">
        <article className="card summary-card" onClick={() => goTo('kbe')} role="button" tabIndex={0}>
          <h2>📊 ملخص KBE</h2>
          <p className="day-summary">KBE Energy · LinkedIn · حساب ABDO TARRIS — {liveSourceText(sbState)}</p>
          <div className="stats-bar">
            <div className="stat stat-amber"><strong>{s.pending}</strong><span>مسودة بانتظار الموافقة</span></div>
            <div className="stat stat-teal"><strong>{s.published}</strong><span>تعليق منشور</span></div>
            <div className="stat"><strong>{s.planApproved} / {s.planTotal}</strong><span>بوستات الخطة المعتمدة</span></div>
            <div className="stat stat-green"><strong>{s.connect.sent}</strong><span>طلب إضافة مُرسل</span></div>
            <div className="stat"><strong>{s.connect.approved}</strong><span>معتمد للإرسال</span></div>
          </div>
          <span className="summary-link">فتح ملخص KBE ←</span>
        </article>

        <article className="card summary-card" onClick={() => goTo('smart')} role="button" tabIndex={0}>
          <h2>☀️ ملخص Smart Solar</h2>
          <p className="day-summary">Smart Solar Co · LinkedIn · سامر — {smartState === 'live' ? 'البيانات حية من قاعدة Smart Solar.' : 'قاعدة Smart Solar غير متصلة بعد.'}</p>
          <div className="stats-bar">
            <div className="stat stat-amber"><strong>{smartPending}</strong><span>مسودة بانتظار الموافقة</span></div>
            <div className="stat stat-teal"><strong>{smartPublished}</strong><span>منشورة / مُرسلة</span></div>
            <div className="stat"><strong>{smartItems.length}</strong><span>بطاقة إجمالاً</span></div>
          </div>
          <span className="summary-link">فتح ملخص Smart Solar ←</span>
        </article>
      </div>
      <p className="day-summary">اختر ملخصاً من الأعلى، أو انتقل مباشرة إلى:</p>
      <div className="filters">
        <button className="chip" onClick={() => goTo('daily')}>📅 العرض اليومي</button>
        <button className="chip" onClick={() => goTo('weekly')}>🗓️ الخطة الأسبوعية</button>
        <button className="chip" onClick={() => goTo('connect')}>🤝 قائمة الإضافة</button>
      </div>
    </div>
  )
}

/* ---------- قسم الرسائل (DM) داخل ملخص KBE — منفصل عن البوستات ---------- */

function MessagesSection({ dms, live, overrides, onSetStatus, onClearStatus, notes, onSaveNote, savingIds }) {
  const pending = dms.filter((it) => (overrides[it.id] || it.status) === 'draft').length
  return (
    <section className="day-section" id="messages">
      <h2>💬 الرسائل — رسائل المتابعة على LinkedIn</h2>
      <p className="day-summary">
        رسائل المتابعة (DM) للأشخاص الذين قبلوا طلب الإضافة — منفصلة تماماً عن التعليقات على البوستات، ولا تظهر معها أبداً.
        {dms.length ? ` ${dms.length} رسالة · ${pending} بانتظار الموافقة.` : ' لا توجد رسائل متابعة حالياً.'}
      </p>
      {dms.map((it) => (
        <DmCard
          key={it.id}
          item={it}
          statusOverride={overrides[it.id]}
          onSetStatus={onSetStatus}
          onClearStatus={onClearStatus}
          editNote={notes[it.id]}
          onSaveNote={onSaveNote}
          live={live}
          saving={!!savingIds[it.id]}
        />
      ))}
    </section>
  )
}

function KbeSummaryView({ days, planPosts, planWeek, sbState, overrides, goTo, dms, live, onSetStatus, onClearStatus, notes, onSaveNote, savingIds }) {
  const s = kbeStats(days, planPosts, overrides)
  const dmPending = (dms || []).filter((it) => (overrides[it.id] || it.status) === 'draft').length
  return (
    <div>
      <div className="week-head">
        <h2>ملخص KBE — LinkedIn</h2>
      </div>
      <div className="stats-bar">
        <div className="stat"><strong>{s.total}</strong><span>بطاقة تعليق إجمالاً</span></div>
        <div className="stat stat-amber"><strong>{s.pending}</strong><span>مسودة بانتظار الموافقة</span></div>
        <div className="stat stat-teal"><strong>{s.published}</strong><span>تعليق منشور</span></div>
        <div className="stat"><strong>{s.planApproved} / {s.planTotal}</strong><span>بوستات الخطة المعتمدة</span></div>
        <div className="stat stat-green"><strong>{s.connect.sent}</strong><span>طلب إضافة مُرسل</span></div>
        <div className="stat"><strong>{s.connect.approved}</strong><span>معتمد للإرسال</span></div>
        <div className="stat"><strong>{s.connect.pending}</strong><span>بانتظار بقائمة الإضافة</span></div>
        <div className="stat stat-amber"><strong>{dmPending}</strong><span>رسالة بانتظار الموافقة</span></div>
      </div>
      <div className="card-actions">
        <button className="btn btn-save" onClick={() => goTo('daily')}>العرض اليومي ←</button>
        <button className="btn btn-save" onClick={() => goTo('weekly')}>الخطة الأسبوعية ←</button>
        <button className="btn btn-save" onClick={() => goTo('connect')}>قائمة الإضافة ←</button>
        <button className="btn btn-save" onClick={() => document.getElementById('messages')?.scrollIntoView({ behavior: 'smooth' })}>الرسائل ↓</button>
      </div>
      <div className="how-box">
        <strong>الخطة الأسبوعية الحالية:</strong>
        <p>{planWeek.week} — {planWeek.summary}</p>
      </div>
      <MessagesSection
        dms={dms || []}
        live={live}
        overrides={overrides}
        onSetStatus={onSetStatus}
        onClearStatus={onClearStatus}
        notes={notes}
        onSaveNote={onSaveNote}
        savingIds={savingIds}
      />
    </div>
  )
}

function SmartSolarView({ days, live, smartState, smartError, overrides, onSetStatus, onClearStatus, notes, onSaveNote, savingIds, goTo }) {
  return (
    <div>
      <div className="week-head">
        <h2>ملخص Smart Solar — LinkedIn</h2>
        <p>تعليقات ومسودات سامر Smart Solar من قاعدة Smart Solar، بنفس نمط عرض KBE.</p>
      </div>
      {smartState === 'loading' ? (
        <div className="live-bar live-loading">جارٍ الاتصال بقاعدة Smart Solar لجلب المسودات الحية…</div>
      ) : smartState === 'live' ? (
        <div className="live-bar live-ok">✓ متصل بقاعدة Smart Solar — البيانات حية</div>
      ) : (
        <div className="live-bar live-warn">
          ⚠️ قاعدة Smart Solar غير متصلة. أضف VITE_SMART_SUPABASE_URL وVITE_SMART_SUPABASE_ANON_KEY في Vercel ثم أعد النشر لعرض البيانات الحية.
          {smartError ? <div className="live-err">{smartError}</div> : null}
        </div>
      )}
      {smartState === 'live' && smartError ? (
        <div className="live-bar live-error" role="alert">{smartError}</div>
      ) : null}
      {days && days.length ? (
        <DailyView
          days={days}
          live={live}
          overrides={overrides}
          onSetStatus={onSetStatus}
          onClearStatus={onClearStatus}
          notes={notes}
          onSaveNote={onSaveNote}
          savingIds={savingIds}
          goTo={goTo}
        />
      ) : smartState === 'live' ? (
        <div className="card"><p className="day-summary">لا بطاقات بعد في جداول سامر Smart Solar.</p></div>
      ) : null}
    </div>
  )
}

/* ---------- شريط حالة الاتصال بـ Supabase ---------- */

function LiveBar({ sbState, sbError }) {
  if (sbState === 'loading') {
    return <div className="live-bar live-loading">جارٍ الاتصال بـ Supabase لجلب المسودات الحية…</div>
  }
  if (sbState === 'live') {
    return <div className="live-bar live-ok">✓ متصل بـ Supabase — البيانات حية</div>
  }
  return (
    <div className="live-bar live-warn">
      ⚠️ Supabase غير متصل — تُعرض البيانات المحلية (ملف 28 تشرين الثاني). أضف مفتاح Supabase في Vercel (VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY) ثم أعد النشر لعرض البيانات الحية.
      {sbError ? <div className="live-err">{sbError}</div> : null}
    </div>
  )
}

/* ---------- العرض اليومي: تنقّل متدرج شهر ← أسبوع ← يوم ← منشورات ---------- */

function DailyView({ days, live, overrides, onSetStatus, onClearStatus, notes, onSaveNote, savingIds, goTo }) {
  const [filter, setFilter] = useState('all')
  // المستوى الحالي: أشهر فقط ← أسابيع الشهر ← أيام الأسبوع ← منشورات اليوم
  const [level, setLevel] = useState('months') // months | weeks | days | posts
  const [month, setMonth] = useState(null)
  const [week, setWeek] = useState(null)
  const [day, setDay] = useState(null)

  const allDays = days

  const months = useMemo(() => {
    const set = new Set(allDays.map((d) => monthKeyOf(d.date)))
    return [...set].sort().reverse() // الأحدث أولاً
  }, [allDays])

  const daysInMonth = useMemo(
    () => (month ? allDays.filter((d) => monthKeyOf(d.date) === month) : []),
    [month, allDays],
  )
  const weeksInMonth = useMemo(() => {
    const set = new Set(daysInMonth.map((d) => weekOfMonth(d.date)))
    return [...set].sort((a, b) => a - b) // الأول ← الخامس
  }, [daysInMonth])

  const daysInWeek = useMemo(() => {
    if (!month || !week) return []
    return allDays
      .filter((d) => monthKeyOf(d.date) === month && weekOfMonth(d.date) === week)
      .sort((a, b) => a.date.localeCompare(b.date)) // زمني: السبت أولاً … الجمعة آخراً
  }, [month, week, allDays])

  const selectedDay = daysInWeek.find((d) => d.date === day) || null
  const dayItems = selectedDay ? selectedDay.items : []

  function countItems(items) {
    const c = { all: items.length, draft: 0, published: 0, skipped: 0 }
    items.forEach((it) => {
      const s = overrides[it.id] || it.status
      if (s === 'draft') c.draft += 1
      if (s === 'published') c.published += 1
      if (s === 'skipped' || s === 'rejected') c.skipped += 1
    })
    return c
  }

  // الإحصاءات حسب المستوى الذي أنت فيه
  const scopeItems =
    level === 'posts' ? dayItems
    : level === 'days' ? daysInWeek.flatMap((d) => d.items)
    : level === 'weeks' ? daysInMonth.flatMap((d) => d.items)
    : allDays.flatMap((d) => d.items)
  const counts = countItems(scopeItems)
  const scopeLabel =
    level === 'posts' ? (selectedDay ? `يوم ${selectedDay.label}` : '')
    : level === 'days' ? `${WEEK_NAMES[week - 1]} — ${month ? monthLabelOf(month) : ''}`
    : level === 'weeks' ? (month ? monthLabelOf(month) : '')
    : 'كل الأشهر'
  const pending = scopeItems.filter((it) => (overrides[it.id] || it.status) === 'draft')

  function openMonth(m) { setMonth(m); setWeek(null); setDay(null); setLevel('weeks') }
  function openWeek(w) { setWeek(w); setDay(null); setLevel('days') }
  function openDay(dateStr) { setDay(dateStr); setLevel('posts') }
  function goMonths() { setLevel('months') }
  function goWeeks() { setLevel('weeks') }
  function goDays() { setLevel('days') }

  const dayLabel = (d) => `${AR_WEEKDAYS[new Date(d.date + 'T12:00:00').getDay()]} ${parseInt(d.date.slice(8, 10), 10)}`

  return (
    <div>
      <div className="crumbs">
        <button onClick={() => goTo && goTo('home')}>الملخصات</button>
        <span className="crumb-sep">/</span>
        <button onClick={goMonths}>التعليقات والردود</button>
        {level !== 'months' && month ? (
          <>
            <span className="crumb-sep">/</span>
            <button onClick={goWeeks}>{monthLabelOf(month)}</button>
          </>
        ) : null}
        {level !== 'months' && level !== 'weeks' && week ? (
          <>
            <span className="crumb-sep">/</span>
            <button onClick={goDays}>{WEEK_NAMES[week - 1]}</button>
          </>
        ) : null}
        {level === 'posts' && selectedDay ? (
          <>
            <span className="crumb-sep">/</span>
            <span className="crumb-now">{selectedDay.label}</span>
          </>
        ) : null}
        {level === 'months' ? <><span className="crumb-sep">/</span><span className="crumb-now">الأشهر</span></> : null}
        {level === 'weeks' ? <><span className="crumb-sep">/</span><span className="crumb-now">الأسابيع</span></> : null}
        {level === 'days' ? <><span className="crumb-sep">/</span><span className="crumb-now">الأيام</span></> : null}
      </div>

      <h2 className="scope-title">{scopeLabel}</h2>

      <div className="stats-bar">
        <div className="stat"><strong>{counts.all}</strong><span>بطاقات</span></div>
        <div className="stat stat-amber"><strong>{pending.length}</strong><span>بانتظار الموافقة</span></div>
        <div className="stat stat-teal"><strong>{counts.published}</strong><span>منشورة</span></div>
        <div className="stat stat-grey"><strong>{counts.skipped}</strong><span>ملغاة / مرفوضة</span></div>
        {level === 'posts' ? (
          <>
            <div className="stat"><strong>{data.dailyLimits.draftsPerDay}</strong><span>حد المسودات اليومي</span></div>
            <div className="stat"><strong>{data.dailyLimits.publishedPerDay}</strong><span>حد المنشورات اليومي</span></div>
          </>
        ) : null}
      </div>

      {level === 'months' ? (
        <div>
          <div className="level-title">اختر الشهر</div>
          <div className="level-list">
            {months.map((m) => {
              const c = countItems(allDays.filter((d) => monthKeyOf(d.date) === m).flatMap((d) => d.items))
              return (
                <button key={m} className="level-row" onClick={() => openMonth(m)}>
                  <span>
                    <span className="t">{monthLabelOf(m)}</span>
                    <span className="s">{c.all} بطاقة · {c.draft} بانتظار الموافقة · {c.published} منشورة</span>
                  </span>
                  <span className="chev">‹</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {level === 'weeks' ? (
        <div>
          <div className="level-title">اختر الأسبوع</div>
          <div className="level-list">
            {weeksInMonth.map((w) => {
              const c = countItems(allDays.filter((d) => monthKeyOf(d.date) === month && weekOfMonth(d.date) === w).flatMap((d) => d.items))
              return (
                <button key={w} className="level-row" onClick={() => openWeek(w)}>
                  <span>
                    <span className="t">{WEEK_NAMES[w - 1]}</span>
                    <span className="s">{weekRangeLabel(month, w)} · {c.all} بطاقة · {c.draft} بانتظار الموافقة</span>
                  </span>
                  <span className="chev">‹</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {level === 'days' ? (
        <div>
          <div className="level-title">اختر اليوم</div>
          <div className="level-list">
            {daysInWeek.map((d) => {
              const c = countItems(d.items)
              return (
                <button key={d.date} className="level-row" onClick={() => openDay(d.date)}>
                  <span>
                    <span className="t">{dayLabel(d)}</span>
                    <span className="s">{c.all} بطاقة · {c.draft} بانتظار الموافقة · {c.published} منشورة</span>
                  </span>
                  <span className="chev">‹</span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {level === 'posts' && selectedDay ? (
        <div>
          <div className="filters">
            <button className={filter === 'all' ? 'chip active' : 'chip'} onClick={() => setFilter('all')}>الكل ({counts.all})</button>
            <button className={filter === 'draft' ? 'chip active' : 'chip'} onClick={() => setFilter('draft')}>بانتظار الموافقة ({pending.length})</button>
            <button className={filter === 'published' ? 'chip active' : 'chip'} onClick={() => setFilter('published')}>منشورة ({counts.published})</button>
            <button className={filter === 'skipped' ? 'chip active' : 'chip'} onClick={() => setFilter('skipped')}>ملغاة / مرفوضة ({counts.skipped})</button>
          </div>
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
                  live={live}
                  saving={!!savingIds[it.id]}
                />
              ))}
          </section>
        </div>
      ) : null}
      {level === 'posts' && !selectedDay ? (
        <p className="day-summary">لا توجد بطاقات بهذا اليوم.</p>
      ) : null}
    </div>
  )
}

function WeeklyView({ plan, live, overrides, onSetStatus, onClearStatus, notes, onSaveNote, savingIds }) {
  return (
    <div>
      <div className="week-head">
        <h2>الخطة الأسبوعية — {plan.week}</h2>
        <p>{plan.summary}</p>
        <p className="week-meta">أُعدّت بتاريخ {plan.preparedOn} · كل البوستات بالإنجليزي · مسودات للموافقة بالأرقام (1، 2، 3)</p>
      </div>
      {plan.posts.map((post) => {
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
                <div className="slides-title">الشرائح ({post.slides.length}):</div>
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
            {post.hashtags ? (
              <div className="tags-block">
                <div><strong>الهاشتاغات المقترحة:</strong> <span dir="ltr">{post.hashtags}</span></div>
                {post.keywords ? <div><strong>الكلمات المفتاحية للبحث:</strong> {post.keywords}</div> : null}
              </div>
            ) : null}
            {post.sources ? <div className="item-research">🔍 المصادر: {post.sources}</div> : null}

            <div className="card-actions">
              <button className="btn btn-approve" onClick={() => onSetStatus(post.id, 'approved')} disabled={status === 'approved' || !!savingIds[post.id]}>
                ✓ أوافق على بوست {post.number}
              </button>
              <button className="btn btn-reject" onClick={() => onSetStatus(post.id, 'rejected')} disabled={status === 'rejected' || !!savingIds[post.id]}>
                ✕ أرفضه
              </button>
              {overrides[post.id] ? (
                <button className="btn btn-reset" onClick={() => onClearStatus(post.id)}>إعادة تعيين الحالة</button>
              ) : null}
              {savingIds[post.id] ? <span className="publish-note">جارٍ الحفظ في Supabase…</span> : null}
              <span className="publish-note">
                {live
                  ? 'الموافقة تُحفظ في Supabase فوراً — سامر يراها. النشر يتم فقط بعد موافقتك على النص النهائي حرفياً.'
                  : 'الموافقة هنا محلية فقط (تُحفظ بهذا المتصفح) — Supabase غير متصل. النشر يتم فقط بعد موافقتك على النص النهائي حرفياً.'}
              </span>
            </div>

            <div className="edit-note">
              <label>اطلب تعديلاً على هذا البوست:</label>
              <EditNoteInput id={post.id} value={notes[post.id] || ''} onSave={onSaveNote} live={live} saving={!!savingIds[post.id]} />
              {notes[post.id] ? <div className="saved-note">📝 ملاحظة التعديل المطلوبة: {notes[post.id]}</div> : null}
              {post.note ? <div className="item-note">📌 {post.note}</div> : null}
            </div>
          </article>
        )
      })}
    </div>
  )
}

function EditNoteInput({ id, value, onSave, live, saving }) {
  const [text, setText] = useState(value)
  const [savedMsg, setSavedMsg] = useState(false)
  return (
    <div>
      <div className="edit-row">
        <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="مثال: غيّر العنوان، أضف هاشتاغ، اختصر الشريحة 3…" />
        <button className="btn btn-save" onClick={() => { if (!text.trim()) return; onSave(id, text.trim()); setSavedMsg(true); setTimeout(() => setSavedMsg(false), 4000) }} disabled={saving}>حفظ الملاحظة</button>
      </div>
      {savedMsg ? (
        <div className="saved-ok">
          {live ? 'تم حفظ الملاحظة في Supabase — سامر يراها ويطبّقها.' : 'تم حفظ الملاحظة بهذا المتصفح — أخبر سامر بها ليطبّقها.'}
        </div>
      ) : null}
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
  // Fallback-only local overrides (used only when Supabase is unreachable).
  const [overrides, setOverrides] = useState(() => loadJson('kbe-li-status', {}))
  const [notes, setNotes] = useState(() => loadJson('kbe-li-notes', {}))

  // Live Supabase data (null = not loaded / fallback to the JSON file).
  const [liveDays, setLiveDays] = useState(null)
  const [liveDms, setLiveDms] = useState(null)
  const [livePlan, setLivePlan] = useState(null)
  const [sbState, setSbState] = useState(sbEnabled ? 'loading' : 'fallback')
  const [sbError, setSbError] = useState('')
  const [savingIds, setSavingIds] = useState({})

  // Smart Solar live data (separate Supabase project; no local fallback).
  const [smartDays, setSmartDays] = useState(null)
  const [smartState, setSmartState] = useState(smartEnabled ? 'loading' : 'fallback')
  const [smartError, setSmartError] = useState('')
  const [smartOverrides, setSmartOverrides] = useState(() => loadJson('smart-li-status', {}))
  const [smartNotes, setSmartNotes] = useState(() => loadJson('smart-li-notes', {}))
  const [smartSavingIds, setSmartSavingIds] = useState({})
  const smartLive = smartState === 'live'

  const live = sbState === 'live'
  const days = liveDays || data.days
  // DM follow-up drafts live apart from the posts (split at load time, so
  // they never appear in the daily/posts lists or their counts).
  const dms = liveDms || []
  const plan = livePlan || {
    week: data.weeklyPlan.week,
    summary: data.weeklyPlan.summary,
    preparedOn: data.weeklyPlan.preparedOn,
    posts: data.weeklyPlan.posts,
  }

  useEffect(() => {
    if (!sbEnabled) return
    let cancelled = false
    async function load() {
      try {
        const [dailyRows, weeklyRows, people] = await Promise.all([
          fetchDailyRows(),
          fetchWeeklyRows(),
          fetchPeople(),
        ])
        if (cancelled) return
        const peopleMap = buildPeopleMap(people)
        const items = dailyRows.map((r) => mapInteractionToItem(r, peopleMap))
        // DM follow-ups are detected by the research_notes marker and kept
        // apart from the post/comment cards (see splitDmItems).
        const { posts: postItems, dms: dmItems } = splitDmItems(items)
        setLiveDays(groupDays(postItems))
        setLiveDms(dmItems)
        const planRows = latestWeeklyPlan(weeklyRows)
        const extras = data.weeklyExtras || {}
        const posts = planRows.map((r, i) => ({
          ...mapWeeklyRow(r, i, extras[r.id] || {}),
          note: r.notes || '',
        }))
        const lastDate = planRows.length
          ? baghdadDate(planRows[planRows.length - 1].created_at)
          : null
        const types = [...new Set(posts.map((p) => p.type))].join('، ')
        // The plan's week comes from the posts' own days (Sun 29 Nov – Sat 5 Dec),
        // not from the day the plan was prepared.
        const maxDayDate = posts.reduce(
          (max, p) => (p.dayDate && (!max || p.dayDate > max) ? p.dayDate : max),
          null,
        )
        setLivePlan({
          week: maxDayDate ? weekLabelFor(maxDayDate) : data.weeklyPlan.week,
          summary: `${posts.length} بوستات: ${types} — كلها بالإنجليزي، مسودات للموافقة.`,
          preparedOn: lastDate ? baghdadLabel(lastDate) : data.weeklyPlan.preparedOn,
          posts,
        })
        setSbState('live')
      } catch (err) {
        if (cancelled) return
        console.error('Supabase load failed, using local data:', err)
        setSbError(`خطأ الاتصال: ${err.message || err}`)
        setSbState('fallback')
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!smartEnabled) return
    let cancelled = false
    async function loadSmart() {
      try {
        const [rows, people] = await Promise.all([fetchSmartRows(), fetchSmartPeople()])
        if (cancelled) return
        const peopleById = buildSmartPeopleMap(people)
        const items = rows.map((r) => mapSmartInteractionToItem(r, peopleById))
        setSmartDays(groupDays(items))
        setSmartState('live')
      } catch (err) {
        if (cancelled) return
        console.error('Smart Supabase load failed:', err)
        setSmartError(`خطأ الاتصال: ${err.message || err}`)
        setSmartState('fallback')
      }
    }
    loadSmart()
    return () => {
      cancelled = true
    }
  }, [])

  function setSmartSaving(id, on) {
    setSmartSavingIds((prev) => {
      const next = { ...prev }
      if (on) next[id] = true
      else delete next[id]
      return next
    })
  }

  async function setSmartStatus(id, status) {
    if (!smartLive) {
      const next = { ...smartOverrides, [id]: status }
      setSmartOverrides(next)
      saveJson('smart-li-status', next)
      return
    }
    setSmartSaving(id, true)
    setSmartError('')
    try {
      const patch = { status }
      if (status === 'approved') patch.approved_at = new Date().toISOString()
      await patchSmartInteraction(id, patch)
      setSmartDays((prev) =>
        prev.map((d) => ({
          ...d,
          items: d.items.map((it) => (it.id === id ? { ...it, status } : it)),
        })),
      )
    } catch (err) {
      console.error('Smart Supabase PATCH failed:', err)
      setSmartError(`تعذّر حفظ الموافقة في قاعدة Smart Solar — ${serverErrorText(err)}`)
    } finally {
      setSmartSaving(id, false)
    }
  }

  function clearSmartStatus(id) {
    const next = { ...smartOverrides }
    delete next[id]
    setSmartOverrides(next)
    saveJson('smart-li-status', next)
  }

  async function saveSmartNote(id, text) {
    if (!smartLive) {
      const next = { ...smartNotes }
      if (text) next[id] = text
      else delete next[id]
      setSmartNotes(next)
      saveJson('smart-li-notes', next)
      return
    }
    const stamp = todayBaghdadLabel()
    let found = null
    ;(smartDays || []).forEach((d) => {
      const it = d.items.find((x) => x.id === id)
      if (it) found = it
    })
    const current = (found && found.note) || ''
    const newNote = current ? `${current}\n[${stamp}] ${text}` : `[${stamp}] ${text}`
    setSmartSaving(id, true)
    setSmartError('')
    try {
      await patchSmartInteraction(id, {
        research_notes: { ...((found && found.researchNotesRaw) || {}), dashboard_note: newNote },
      })
      setSmartDays((prev) =>
        prev.map((d) => ({
          ...d,
          items: d.items.map((it) =>
            it.id === id
              ? { ...it, note: newNote, researchNotesRaw: { ...(it.researchNotesRaw || {}), dashboard_note: newNote } }
              : it,
          ),
        })),
      )
    } catch (err) {
      console.error('Smart Supabase PATCH (note) failed:', err)
      setSmartError(`تعذّر حفظ الملاحظة في قاعدة Smart Solar — ${serverErrorText(err)}`)
    } finally {
      setSmartSaving(id, false)
    }
  }

  function findLiveItem(id) {
    if (liveDays) {
      for (const d of liveDays) {
        const it = d.items.find((x) => x.id === id)
        if (it) return { kind: 'day', item: it }
      }
    }
    if (liveDms) {
      const it = liveDms.find((x) => x.id === id)
      if (it) return { kind: 'dm', item: it }
    }
    if (livePlan) {
      const p = livePlan.posts.find((x) => x.id === id)
      if (p) return { kind: 'plan', item: p }
    }
    return null
  }

  function setSaving(id, on) {
    setSavingIds((prev) => {
      const next = { ...prev }
      if (on) next[id] = true
      else delete next[id]
      return next
    })
  }

  async function setStatus(id, status) {
    const found = live ? findLiveItem(id) : null
    if (found) {
      setSaving(id, true)
      setSbError('')
      // The database check constraint on linkedin_interactions.status does
      // NOT accept 'rejected' (a PATCH with it fails with 23514), so a
      // rejection is stored as 'skipped' — the accepted value that also
      // means "not published" — with a marker appended to the row's notes
      // in the SAME single PATCH. The card keeps showing "مرفوضة" via the
      // local display-only override below (the stored status stays 'skipped').
      const isReject = status === 'rejected'
      const storedStatus = isReject ? 'skipped' : status
      let newNotes = null
      if (isReject) {
        const stamp = todayBaghdadLabel()
        const current = found.item.note || ''
        newNotes = current
          ? `${current}\n[${stamp}] رفضها عبدو من التطبيق`
          : `[${stamp}] رفضها عبدو من التطبيق`
      }
      try {
        const patch = { status: storedStatus }
        if (status === 'approved') patch.approved_at = new Date().toISOString()
        if (isReject) patch.notes = newNotes
        await patchInteraction(id, patch)
        // Display-only override: the card keeps the "مرفوضة" badge and the
        // ملغاة/مرفوضة filter counts it, while the stored status is 'skipped'.
        if (isReject) {
          const nextOverrides = { ...overrides, [id]: 'rejected' }
          setOverrides(nextOverrides)
          saveJson('kbe-li-status', nextOverrides)
        }
        const apply = (it) =>
          it.id === id
            ? { ...it, status: storedStatus, note: isReject ? newNotes : it.note }
            : it
        if (found.kind === 'day') {
          setLiveDays((prev) =>
            prev.map((d) => ({
              ...d,
              items: d.items.map(apply),
            })),
          )
        } else if (found.kind === 'dm') {
          setLiveDms((prev) => (prev ? prev.map(apply) : prev))
        } else {
          setLivePlan((prev) =>
            prev
              ? { ...prev, posts: prev.posts.map(apply) }
              : prev,
          )
        }
      } catch (err) {
        console.error('Supabase PATCH failed:', err)
        setSbError(`تعذّر حفظ الموافقة في Supabase — ${serverErrorText(err)}`)
      } finally {
        setSaving(id, false)
      }
      return
    }
    // Fallback mode: local override only.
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

  async function saveNote(id, text) {
    const found = live ? findLiveItem(id) : null
    if (found) {
      setSaving(id, true)
      setSbError('')
      const stamp = todayBaghdadLabel()
      const current = found.item.note || ''
      const newNotes = current ? `${current}\n[${stamp}] ${text}` : `[${stamp}] ${text}`
      try {
        await patchInteraction(id, { notes: newNotes })
        if (found.kind === 'day') {
          setLiveDays((prev) =>
            prev.map((d) => ({
              ...d,
              items: d.items.map((it) => (it.id === id ? { ...it, note: newNotes } : it)),
            })),
          )
        } else if (found.kind === 'dm') {
          setLiveDms((prev) =>
            prev ? prev.map((it) => (it.id === id ? { ...it, note: newNotes } : it)) : prev,
          )
        } else {
          setLivePlan((prev) =>
            prev
              ? { ...prev, posts: prev.posts.map((p) => (p.id === id ? { ...p, note: newNotes } : p)) }
              : prev,
          )
        }
      } catch (err) {
        console.error('Supabase PATCH (note) failed:', err)
        setSbError(`تعذّر حفظ الملاحظة في Supabase — ${serverErrorText(err)}`)
      } finally {
        setSaving(id, false)
      }
      return
    }
    // Fallback mode: local note only.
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
          <a href={data.meta.profileUrl} target="_blank" rel="noreferrer">بروفايل عبدو على LinkedIn ↗</a>
        </div>
      </header>

      <nav className="tabs">
        <button className={view === 'home' ? 'tab active' : 'tab'} onClick={() => setView('home')}>🏠 الملخصات</button>
        <button className={view === 'kbe' ? 'tab active' : 'tab'} onClick={() => setView('kbe')}>📊 ملخص KBE</button>
        <button className={view === 'smart' ? 'tab active' : 'tab'} onClick={() => setView('smart')}>☀️ ملخص Smart Solar</button>
      </nav>

      {/* One shared connection bar for every view (was only inside the
          Daily/Weekly views, so the summaries showed a stale fallback). */}
      <LiveBar sbState={sbState} sbError={sbError} />
      {/* A failed save must be visible even while connected: a constraint
          error is not a connection problem, so the server's text is shown. */}
      {sbError ? <div className="live-bar live-error" role="alert">{sbError}</div> : null}

      <main>
        {(view === 'weekly' || view === 'connect') ? (
          <div className="crumbs">
            <button onClick={() => setView('home')}>الملخصات</button>
          </div>
        ) : null}
        {view === 'home' ? (
          <HomeView days={days} planPosts={plan.posts} sbState={sbState} overrides={overrides} goTo={setView} smartDays={smartDays} smartState={smartState} />
        ) : null}
        {view === 'kbe' ? (
          <KbeSummaryView
            days={days}
            planPosts={plan.posts}
            planWeek={plan}
            sbState={sbState}
            overrides={overrides}
            goTo={setView}
            dms={dms}
            live={live}
            onSetStatus={setStatus}
            onClearStatus={clearStatus}
            notes={notes}
            onSaveNote={saveNote}
            savingIds={savingIds}
          />
        ) : null}
        {view === 'smart' ? (
          <SmartSolarView
            days={smartDays}
            live={smartLive}
            smartState={smartState}
            smartError={smartError}
            overrides={smartOverrides}
            onSetStatus={setSmartStatus}
            onClearStatus={clearSmartStatus}
            notes={smartNotes}
            onSaveNote={saveSmartNote}
            savingIds={smartSavingIds}
            goTo={setView}
          />
        ) : null}
        {view === 'daily' ? (
          <DailyView
            days={days}
            live={live}
            overrides={overrides}
            onSetStatus={setStatus}
            onClearStatus={clearStatus}
            notes={notes}
            onSaveNote={saveNote}
            savingIds={savingIds}
            goTo={setView}
          />
        ) : null}
        {view === 'weekly' ? (
          <WeeklyView
            plan={plan}
            live={live}
            overrides={overrides}
            onSetStatus={setStatus}
            onClearStatus={clearStatus}
            notes={notes}
            onSaveNote={saveNote}
            savingIds={savingIds}
          />
        ) : null}
        {view === 'connect' ? <ConnectView /> : null}
      </main>

    </div>
  )
}
