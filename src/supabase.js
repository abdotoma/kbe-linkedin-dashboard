// Supabase client for the KBE CRM project (KBE LinkedIn dashboard).
//
// Reads drafts/approvals from linkedin_interactions and people from
// linkedin_people. Writes approvals (status + approved_at) and edit-note
// requests back to linkedin_interactions. No other table is touched.
// No DDL, no SQL, no RLS changes — Abdo manages RLS himself in Supabase.
//
// Credentials come ONLY from Vite env vars (set in Vercel → Project →
// Settings → Environment Variables):
//   VITE_SUPABASE_URL        e.g. https://hkcchriotbrbrpltqiyu.supabase.co
//   VITE_SUPABASE_ANON_KEY   the publishable (anon) key from Supabase
//                            Dashboard → Settings → API → Publishable key
// No key value is ever committed to this repo.
//
// Headers: ONLY `apikey` is sent. The project's own REST helper
// (custom.supabase-kbe-crm) verified that PostgREST rejects the new opaque
// publishable key in `Authorization: Bearer`; the Supabase gateway mints
// the anon session from the apikey header alone, and the helper's reads
// and writes work that way today. Do not add a Bearer header.

const SB_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const SB_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const sbEnabled = Boolean(SB_URL && SB_KEY)
const SB_REST = `${SB_URL}/rest/v1`

const INTERACTION_SELECT =
  'id,kind,post_author,post_text,post_text_ar,post_summary,post_url,our_draft,our_draft_ar,status,check_type,language,like_done,notes,research_notes,created_at,approved_at,published_at'

async function sbGet(path) {
  const res = await fetch(`${SB_REST}/${path}`, {
    headers: { apikey: SB_KEY, Accept: 'application/json' },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Supabase GET ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

// PATCH one interaction row (status / notes). Returns the updated row.
export async function patchInteraction(id, patch) {
  const res = await fetch(
    `${SB_REST}/linkedin_interactions?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: SB_KEY,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(patch),
    },
  )
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Supabase PATCH ${res.status}: ${text.slice(0, 200)}`)
  }
  const rows = await res.json()
  return Array.isArray(rows) ? rows[0] : rows
}

// Daily drafts/replies: morning + evening + manual checks, newest first.
export function fetchDailyRows() {
  return sbGet(
    `linkedin_interactions?select=${INTERACTION_SELECT}` +
      '&check_type=in.(morning,evening,manual)&order=created_at.desc&limit=200',
  )
}

// Weekly plan posts (check_type=weekly). All of them; the caller keeps the
// most recent plan (rows created on the latest Baghdad date).
export function fetchWeeklyRows() {
  return sbGet(
    `linkedin_interactions?select=${INTERACTION_SELECT}` +
      '&check_type=eq.weekly&order=created_at.asc&limit=50',
  )
}

// People (company / role for the card header).
export function fetchPeople() {
  return sbGet('linkedin_people?select=name,company,role,profile_url&limit=200')
}

/* ---------- Baghdad dates (created_at is UTC; app time is Asia/Baghdad) ---------- */

const LOCALE = 'ar-LB-u-nu-latn' // Levantine month names, Western digits
const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Baghdad',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const labelFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: 'Asia/Baghdad',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: 'Asia/Baghdad',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})

export function baghdadDate(iso) {
  return dateFmt.format(new Date(iso)) // YYYY-MM-DD
}
export function baghdadLabel(isoOrDate) {
  const d = typeof isoOrDate === 'string' && isoOrDate.length === 10
    ? `${isoOrDate}T12:00:00`
    : isoOrDate
  return labelFmt.format(new Date(d))
}
export function baghdadDateTime(iso) {
  return dateTimeFmt.format(new Date(iso))
}
export function todayBaghdadLabel() {
  return labelFmt.format(new Date())
}

/* ---------- mapping Supabase rows → the card shape the app already renders ---------- */

export function normalizeName(name) {
  return (name || '')
    .toLowerCase()
    .replace(/[.\u0640]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// linkedin_people keyed by normalized name (exact match, else prefix match).
export function buildPeopleMap(people) {
  const map = {}
  ;(people || []).forEach((p) => {
    if (p && p.name) map[normalizeName(p.name)] = p
  })
  return map
}

export function findPerson(peopleMap, author) {
  const key = normalizeName(author)
  if (peopleMap[key]) return peopleMap[key]
  // Fallback: "Ahmed Safaa" (people) vs "Ahmed Safaa ALdubaisi" (post author).
  const keys = Object.keys(peopleMap)
  for (const k of keys) {
    if (key.startsWith(k) || k.startsWith(key)) return peopleMap[k]
  }
  return null
}

// Short card topic from a post_summary like
// "Name (role, company, city): the actual topic…" → the part after ": ".
function shortTopic(summary) {
  const text = (summary || '').trim()
  if (!text) return ''
  const m = text.match(/^[^:]{3,160}:\s*([\s\S]*)$/)
  const topic = m ? m[1].trim() : text
  return topic.length > 140 ? `${topic.slice(0, 140)}…` : topic
}

export function mapInteractionToItem(row, peopleMap) {
  const person = findPerson(peopleMap, row.post_author)
  const isAr = (row.language || '').toLowerCase().startsWith('ar')
  const rn =
    row.research_notes && typeof row.research_notes === 'object'
      ? row.research_notes
      : {}
  const sources = Array.isArray(rn.sources) ? rn.sources : []
  // DM follow-up drafts live in this same table with kind='comment'
  // (the DB check constraint rejects kind='dm'/'message'), so they are
  // detected only by the research_notes marker. They are never posts.
  const isDm = rn.kind === 'dm_followup'
  return {
    id: row.id,
    sbId: row.id,
    kind: row.kind || 'comment',
    isDm,
    dmStep: Number.isInteger(rn.sequence_step) ? rn.sequence_step : null,
    author: row.post_author || '—',
    authorEn: '',
    company: (person && person.company) || '—',
    role: (person && person.role) || '',
    location: '—',
    topic: shortTopic(row.post_summary),
    link: row.post_url || '',
    postedAgo: row.created_at ? `سُجّلت ${baghdadDateTime(row.created_at)}` : '',
    engagement: '',
    postText: row.post_text || '',
    postTextAr: row.post_text_ar || row.post_text || '',
    // The publishing draft stays in the post's language; the other language
    // is the translation shown alongside it.
    draftText: isAr
      ? row.our_draft_ar || row.our_draft || ''
      : row.our_draft || row.our_draft_ar || '',
    draftTextAr: isAr ? row.our_draft || '' : row.our_draft_ar || '',
    status: row.status || 'draft',
    likeDone: !!row.like_done,
    note: row.notes || '',
    research: rn.learned || '',
    researchSources: sources,
    createdAt: row.created_at,
    checkType: row.check_type,
  }
}

// Split mapped daily items into post/comment cards and DM follow-up
// drafts. DM rows are detected by the isDm flag (research_notes marker),
// never by the kind column, which the DB forces to 'comment'.
// DMs are listed newest first and never appear with the posts.
export function splitDmItems(items) {
  const posts = []
  const dms = []
  ;(items || []).forEach((it) => {
    if (!it) return
    if (it.isDm) dms.push(it)
    else posts.push(it)
  })
  dms.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  return { posts, dms }
}

// Group daily items by their Baghdad date, newest day first.
export function groupDays(items) {
  const byDate = {}
  items.forEach((it) => {
    const d = it.createdAt ? baghdadDate(it.createdAt) : '0000-00-00'
    if (!byDate[d]) byDate[d] = []
    byDate[d].push(it)
  })
  return Object.keys(byDate)
    .sort()
    .reverse()
    .map((date) => {
      const dayItems = byDate[date].sort((a, b) =>
        (a.createdAt || '').localeCompare(b.createdAt || ''),
      )
      const drafts = dayItems.filter((it) => it.status === 'draft').length
      const published = dayItems.filter((it) => it.status === 'published').length
      return {
        date,
        label: baghdadLabel(date),
        summary: `${dayItems.length} بطاقة · بانتظار الموافقة: ${drafts} · منشورة: ${published}`,
        items: dayItems,
      }
    })
}

/* ---------- weekly plan ---------- */

// "Weekly plan post 1 (Sun 29 Nov 2026, knowledge, carousel 5 slides): topic…"
const TYPE_LABELS = {
  knowledge: 'معرفي',
  'kbe solutions': 'حلول KBE',
  'market/engagement': 'سوق / تفاعل',
}
const FORMAT_LABELS = {
  'carousel 5 slides': 'كاروسيل / مستند (5 شرائح)',
  'image/infographic': 'صورة / إنفوغرافيك',
  'text + question': 'بوست نصي مع سؤال للجمهور',
}

function parseWeeklySummary(summary) {
  const m = (summary || '').match(
    /Weekly plan post\s*(\d+)\s*\(([^)]*)\)\s*:\s*([\s\S]*)$/,
  )
  if (!m) {
    return { number: null, dayRaw: '', typeRaw: '', formatRaw: '', topic: summary || '' }
  }
  const parts = m[2].split(',').map((s) => s.trim())
  return {
    number: parseInt(m[1], 10),
    dayRaw: parts[0] || '',
    typeRaw: parts[1] || '',
    formatRaw: parts.slice(2).join(', '),
    topic: (m[3] || '').trim(),
  }
}

function arabicDayLabel(dayRaw) {
  // "Sun 29 Nov 2026" → "الأحد 29 تشرين الثاني 2026"
  const d = new Date(`${dayRaw} 12:00:00`)
  if (Number.isNaN(d.getTime())) return dayRaw
  return labelFmt.format(d)
}

const EN_MONTHS = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
}

// "Sun 29 Nov 2026" → "2026-11-29" (parsed by hand: no timezone involved).
function parseDayRaw(dayRaw) {
  const m = (dayRaw || '').match(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/)
  if (!m || !EN_MONTHS[m[2]]) return null
  return `${m[3]}-${EN_MONTHS[m[2]]}-${m[1].padStart(2, '0')}`
}

export function mapWeeklyRow(row, index, extras) {
  const parsed = parseWeeklySummary(row.post_summary)
  const rn =
    row.research_notes && typeof row.research_notes === 'object'
      ? row.research_notes
      : {}
  const sources = Array.isArray(rn.sources) ? rn.sources : []
  const extra = extras || {}
  const slides = Array.isArray(rn.slides)
    ? rn.slides
    : Array.isArray(extra.slides)
      ? extra.slides
      : []
  return {
    id: row.id,
    sbId: row.id,
    number: parsed.number || index + 1,
    topic: parsed.topic,
    day: arabicDayLabel(parsed.dayRaw),
    dayDate: parseDayRaw(parsed.dayRaw),
    type: TYPE_LABELS[(parsed.typeRaw || '').toLowerCase()] || parsed.typeRaw || '—',
    language: (row.language || 'en') === 'ar' ? 'عربي' : 'إنجليزي',
    format: FORMAT_LABELS[(parsed.formatRaw || '').toLowerCase()] || parsed.formatRaw || '—',
    textEn: row.our_draft || '',
    textAr: row.our_draft_ar || '',
    slides,
    visual: rn.visual || extra.visual || null,
    hashtags: rn.hashtags || extra.hashtags || '',
    keywords: rn.keywords || extra.keywords || '',
    sources: sources.length ? sources.join('؛ ') : extra.sources || '',
    status: row.status || 'draft',
    createdAt: row.created_at,
  }
}

// Keep only the most recent plan: rows created on the latest Baghdad date.
export function latestWeeklyPlan(rows) {
  if (!rows || rows.length === 0) return []
  const dates = rows.map((r) => (r.created_at ? baghdadDate(r.created_at) : ''))
  const latest = dates.sort().reverse()[0]
  return rows
    .filter((r) => r.created_at && baghdadDate(r.created_at) === latest)
    .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
}

/* ---------- Smart Solar (separate Supabase project, Samer Smart Solar) ---------- */
//
// Same pattern as the KBE client above, pointed at the Smart Solar Iraq
// CRM Supabase project and Samer's own tables there:
//   samer_linkedin_interactions  (comments, replies, drafts, outreach)
//   samer_linkedin_people        (company / role / location for cards)
// Credentials come ONLY from Vite env vars (set in Vercel):
//   VITE_SMART_SUPABASE_URL        e.g. https://kbamauyiwrmqbbwhojnx.supabase.co
//   VITE_SMART_SUPABASE_ANON_KEY   the publishable (anon) key of that project
// No key value is ever committed to this repo. Headers: ONLY `apikey`,
// exactly like the KBE client.

const SMART_URL = (import.meta.env.VITE_SMART_SUPABASE_URL || '').replace(/\/$/, '')
const SMART_KEY = import.meta.env.VITE_SMART_SUPABASE_ANON_KEY || ''

export const smartEnabled = Boolean(SMART_URL && SMART_KEY)
const SMART_REST = `${SMART_URL}/rest/v1`

const SMART_SELECT =
  'id,person_id,kind,direction,post_url,post_author_name,post_text,post_text_ar,our_draft,our_draft_ar,our_final,language,status,like_done,research_notes,verification_note,approved_at,published_at,created_at'

async function smartGet(path) {
  const res = await fetch(`${SMART_REST}/${path}`, {
    headers: { apikey: SMART_KEY, Accept: 'application/json' },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Smart Supabase GET ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

// PATCH one samer_linkedin_interactions row (status / research_notes).
export async function patchSmartInteraction(id, patch) {
  const res = await fetch(
    `${SMART_REST}/samer_linkedin_interactions?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: SMART_KEY,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(patch),
    },
  )
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Smart Supabase PATCH ${res.status}: ${text.slice(0, 200)}`)
  }
  const rows = await res.json()
  return Array.isArray(rows) ? rows[0] : rows
}

// All Smart Solar interactions (comments, replies, drafts, outreach),
// newest first — grouped by Baghdad date by the caller, like KBE daily.
export function fetchSmartRows() {
  return smartGet(
    `samer_linkedin_interactions?select=${SMART_SELECT}&order=created_at.desc&limit=300`,
  )
}

export function fetchSmartPeople() {
  return smartGet(
    'samer_linkedin_people?select=id,full_name,company,role_title,location,linkedin_url&limit=300',
  )
}

export function buildSmartPeopleMap(people) {
  const map = {}
  ;(people || []).forEach((p) => {
    if (p && p.id) map[p.id] = p
  })
  return map
}

const SMART_STATUS = {
  draft_pending: 'draft',
  approved: 'approved',
  published: 'published',
  rejected: 'rejected',
  no_reply_needed: 'skipped',
  awaiting_reply: 'published',
}

export function mapSmartInteractionToItem(row, peopleById) {
  const person = (row.person_id && peopleById[row.person_id]) || null
  const isAr = (row.language || '').toLowerCase().startsWith('ar')
  const rn =
    row.research_notes && typeof row.research_notes === 'object'
      ? row.research_notes
      : {}
  const sources = Array.isArray(rn.sources) ? rn.sources : []
  const draft = row.our_final || row.our_draft || ''
  return {
    id: row.id,
    sbId: row.id,
    kind: row.kind || 'comment',
    author: row.post_author_name || (person && person.full_name) || '—',
    authorEn: '',
    company: (person && person.company) || '—',
    role: (person && person.role_title) || '',
    location: (person && person.location) || '—',
    topic: rn.topic || rn.summary || '',
    link: row.post_url || '',
    postedAgo: row.created_at ? `سُجّلت ${baghdadDateTime(row.created_at)}` : '',
    engagement: '',
    postText: row.post_text || '',
    postTextAr: row.post_text_ar || row.post_text || '',
    draftText: isAr ? row.our_draft_ar || draft : draft || row.our_draft_ar || '',
    draftTextAr: isAr ? draft : row.our_draft_ar || '',
    status: SMART_STATUS[row.status] || 'draft',
    likeDone: !!row.like_done,
    note: rn.dashboard_note || '',
    research: rn.learned || '',
    researchSources: sources,
    researchNotesRaw: rn,
    createdAt: row.created_at,
    checkType: 'smart',
  }
}

// Sunday–Saturday week label covering a Baghdad date, e.g.
// "الأحد 29 تشرين الثاني – السبت 5 كانون الأول 2026".
export function weekLabelFor(dateStr) {
  const base = new Date(`${dateStr}T12:00:00`)
  const day = base.getDay() // 0 = Sunday
  const start = new Date(base)
  start.setDate(base.getDate() - day)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  const startLabel = labelFmt.format(start).replace(/ \d{4}$/, '')
  const endLabel = labelFmt.format(end)
  return `${startLabel} – ${endLabel}`
}
