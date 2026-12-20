/* Happy Days — إشعارات الصلاة + إشعار محمد بطلبات الأكواد
   بيشتغل من GitHub Actions كل ٥ دقايق.
   - إشعار صلاة بعد كل ميعاد بنص ساعة، لكل أفراد العيلة (أطفال وأدمن ومشرفين)
   - الآية بتتبدل عشوائي من ١٢ آية
   - إشعار فوري لمحمد لما حد يطلب كود
*/
import fs from 'fs';
import admin from 'firebase-admin';

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || fs.readFileSync('/tmp/sa.json', 'utf8'));
admin.initializeApp({ credential: admin.credential.cert(sa), projectId: 'family-score-673c3' });
const db = admin.firestore();
const msg = admin.messaging();

const APP = 'https://mohamed-hussien-eg.github.io/happy-days/';
/* عيلات متوقفة: مفيش أي إرسال تلقائي ليها (هابي فاميلي القديمة).
   هابي دايز وباقي العيلات زي ما هم. */
const SKIP_FAMILIES = ['saeeda'];
const DRY = process.env.DRY === '1';
const TZ = 'Africa/Cairo';
const CITY = { lat: 31.2001, lng: 29.9187, offset: 2 };
const NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const VERSES = [
  { t: 'وَأَقِيمُوا الصَّلَاةَ وَآتُوا الزَّكَاةَ', r: 'البقرة ٤٣' },
  { t: 'وَأَقِمِ الصَّلَاةَ لِذِكْرِي', r: 'طه ١٤' },
  { t: 'حَافِظُوا عَلَى الصَّلَوَاتِ وَالصَّلَاةِ الْوُسْطَى', r: 'البقرة ٢٣٨' },
  { t: 'وَاسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ', r: 'البقرة ٤٥' },
  { t: 'وَأَقِمِ الصَّلَاةَ طَرَفَيِ النَّهَارِ وَزُلَفًا مِّنَ اللَّيْلِ', r: 'هود ١١٤' },
  { t: 'وَأْمُرْ أَهْلَكَ بِالصَّلَاةِ وَاصْطَبِرْ عَلَيْهَا', r: 'طه ١٣٢' },
  { t: 'الَّذِينَ هُمْ عَلَى صَلَاتِهِمْ دَائِمُونَ', r: 'المعارج ٢٣' },
  { t: 'وَالَّذِينَ هُمْ عَلَى صَلَوَاتِهِمْ يُحَافِظُونَ', r: 'المؤمنون ٩' },
  { t: 'رَبِّ اجْعَلْنِي مُقِيمَ الصَّلَاةِ وَمِن ذُرِّيَّتِي', r: 'إبراهيم ٤٠' },
  { t: 'إِنَّ الصَّلَاةَ تَنْهَى عَنِ الْفَحْشَاءِ وَالْمُنكَرِ', r: 'العنكبوت ٤٥' },
  { t: 'قَدْ أَفْلَحَ الْمُؤْمِنُونَ الَّذِينَ هُمْ فِي صَلَاتِهِمْ خَاشِعُونَ', r: 'المؤمنون ١-٢' },
  { t: 'إِنَّ الصَّلَاةَ كَانَتْ عَلَى الْمُؤْمِنِينَ كِتَابًا مَّوْقُوتًا', r: 'النساء ١٠٣' }
];

/* ===== حساب مواعيد الصلاة (هيئة المساحة المصرية) ===== */
const dsin = (d) => Math.sin((d * Math.PI) / 180);
const dcos = (d) => Math.cos((d * Math.PI) / 180);
const dtan = (d) => Math.tan((d * Math.PI) / 180);
const darcsin = (x) => (Math.asin(x) * 180) / Math.PI;
const darccos = (x) => (Math.acos(x) * 180) / Math.PI;
const darctan2 = (y, x) => (Math.atan2(y, x) * 180) / Math.PI;
const darccot = (x) => (Math.atan(1 / x) * 180) / Math.PI;
const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}
function sun(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * dsin(g) + 0.02 * dsin(2 * g), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(darctan2(dcos(e) * dsin(L), dcos(L)) / 15, 24);
  let eqt = q / 15 - RA;
  if (eqt > 12) eqt -= 24;
  if (eqt < -12) eqt += 24;
  return { decl: darcsin(dsin(e) * dsin(L)), eqt };
}
function prayerTimesRaw(y, m, d) {
  const { lat, lng, offset } = CITY;
  const jd = julian(y, m, d) - lng / (15 * 24);
  const midDay = (th) => fix(12 - sun(jd + th / 24).eqt, 24);
  const angleTime = (angle, th, ccw) => {
    const decl = sun(jd + th / 24).decl;
    const noon = midDay(th);
    let c = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat));
    if (c > 1) c = 1;
    if (c < -1) c = -1;
    const tt = darccos(c) / 15;
    return noon + (ccw ? -tt : tt);
  };
  const asrTime = (factor, th) => {
    const decl = sun(jd + th / 24).decl;
    return angleTime(-darccot(factor + dtan(Math.abs(lat - decl))), th, false);
  };
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, maghrib: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    t.fajr = angleTime(19.5, t.fajr, true);
    t.sunrise = angleTime(0.833, t.sunrise, true);
    t.dhuhr = midDay(t.dhuhr);
    t.asr = asrTime(1, t.asr);
    t.sunset = angleTime(0.833, t.sunset, false);
    t.maghrib = t.sunset;
    t.isha = angleTime(17.5, t.isha, false);
  }
  const out = {};
  for (const k in t) out[k] = fix(t[k] + offset - lng / 15, 24);
  return out;
}
function todayCairo(now) {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [y, m, d] = s.split('-').map(Number);
  const raw = prayerTimesRaw(y, m, d);
  const out = { date: s, times: {} };
  for (const k in raw) out.times[k] = Date.UTC(y, m - 1, d, 0, 0, 0) + Math.round((raw[k] - CITY.offset) * 3600000);
  return out;
}

async function sendTo(tokens, title, body, link, tag) {
  if (!tokens.length) return { sent: 0 };
  if (DRY) { console.log('[DRY] would send:', JSON.stringify({ title, tag, tokens: tokens.length })); return { sent: 0, dry: true, bad: 0 }; }
  const res = await msg.sendEachForMulticast({
    tokens,
    notification: { title, body },
    webpush: {
      fcmOptions: { link },
      notification: { icon: APP + 'icon-192.png', badge: APP + 'icon-192.png', tag }
    },
    data: { url: link, title, body, tag }
  });
  const bad = [];
  res.responses.forEach((r, i) => {
    const c = (r.error && r.error.code) || '';
    if (c.indexOf('registration-token-not-registered') >= 0 || c.indexOf('invalid-argument') >= 0) bad.push(tokens[i]);
  });
  return { sent: res.successCount, failed: res.failureCount, bad: bad.length, badTokens: bad };
}

/* ===== ١) إشعارات الصلاة ===== */
async function prayerJob(now) {
  const t = todayCairo(now);
  const nowMs = now.getTime();
  /* تنبيهين لكل صلاة: عند الميعاد، وبعد نص ساعة «صليت؟»
     مفيش حد أعلى للوقت — العلامة (prayerSent) هي اللي بتمنع التكرار،
     فأي تشغيل متأخر بيبعت بدل ما يفوّت الميعاد. */
  /* نافذة السماح: ٤٥ دقيقة بعد الميعاد (بتغطي تأخير GitHub اللي بيوصل ~٣٥ دقيقة).
     بعد كده الميعاد يعتبر فات: بنسجّل العلامة من غير إرسال، عشان عمره ما يبعت
     «صلي الظهر» في وقت العشاء. */
  const WIN = 45 * 60000;
  const due = [];
  const stale = [];
  for (const pid of ORDER) {
    const at = t.times[pid];
    if (nowMs >= at) {
      if (nowMs < at + WIN) due.push({ pid, at, kind: 'at', base: pid });
      else stale.push(pid);
    }
    if (nowMs >= at + 30 * 60000) {
      if (nowMs < at + 30 * 60000 + WIN) due.push({ pid: pid + '-aft', at: at + 30 * 60000, kind: 'aft', base: pid });
      else stale.push(pid + '-aft');
    }
  }
  /* لو التشغيل اتأخر لدرجة إن «صليت؟» بقت مستحقة، منبعتش «حان الوقت» القديم معاها —
     تنبيه واحد هو الأحدث والأفيد. */
  const aftBases = {};
  for (const d of due) if (d.kind === 'aft') aftBases[d.base] = 1;
  for (let i = due.length - 1; i >= 0; i--) {
    if (due[i].kind === 'at' && aftBases[due[i].base]) due.splice(i, 1);
  }
  if (!due.length && !stale.length) return 'مفيش صلاة مستحقة';
  const fams = await db.collection('families').get();
  let sent = 0, famsN = 0;
  for (const fam of fams.docs) {
    if (SKIP_FAMILIES.indexOf(fam.id) >= 0) { console.log('[SKIP] family skipped:', fam.id); continue; }
    const data = fam.data() || {};
    famsN++;
    const membersSnap = await fam.ref.collection('members').get();
    const logged = {};
    membersSnap.forEach((m) => {
      const lg = (m.data() || {}).logs || {};
      const day = lg[t.date] || {};
      logged[m.id] = (day.prayers || {});
    });
    const devSnap = await fam.ref.collection('devices').get();
    for (const sp of stale) {
      const ref = fam.ref.collection('prayerSent').doc(t.date + '_' + sp);
      const ex = await ref.get();
      if (!ex.exists && !DRY) await ref.set({ date: t.date, prayer: sp, skipped: 'stale', sentAt: Date.now(), tokens: 0 });
    }
    for (const d of due) {
      const markerRef = fam.ref.collection('prayerSent').doc(t.date + '_' + d.pid);
      const mk = await markerRef.get();
      if (mk.exists) continue;
      const tokens = [];
      devSnap.forEach((doc) => {
        const v = doc.data() || {};
        if (!v.token) return;
        const mid = v.member || '';
        if (mid && logged[mid] && logged[mid][d.base]) return; /* سجلها خلاص */
        tokens.push(v.token);
      });
      if (tokens.length) {
        const v = VERSES[Math.floor(Math.random() * VERSES.length)];
        const link = APP + '?p=' + d.base + '&d=' + t.date;
        const title = d.kind === 'at' ? 'حان وقت صلاة ' + NAMES[d.base] : 'صليت ' + NAMES[d.base] + '؟';
        const body = d.kind === 'at'
          ? v.t + ' — ' + v.r + '\nوقت الصلاة دخل، سجلها في هابي ديز ❤️'
          : v.t + ' — ' + v.r + '\nصليت ' + NAMES[d.base] + '؟ سجلها ❤️';
        const r = await sendTo(tokens, title, body, link, d.kind === 'at' ? ('prayer-at-' + d.base) : ('prayer-aft-' + d.base));
        sent += r.sent;
        if (r.bad && r.badTokens && r.badTokens.length) {
          for (const bt of r.badTokens) {
            await fam.ref.collection('devices').doc(bt).delete().catch(() => {});
          }
        }
      }
      await markerRef.set({ date: t.date, prayer: d.pid, at: d.at, kind: d.kind, sentAt: Date.now(), tokens: tokens.length });
    }
  }
  return `صلوات مستحقة: ${due.map((x) => x.pid).join(',')} · عيلات: ${famsN} · إشعارات: ${sent}`;
}

/* ===== ٢) إشعار محمد بطلبات الأكواد ===== */
async function gateJob(now) {
  const q = await db.collection('gateRequests').where('status', '==', 'pending').limit(20).get();
  if (q.empty) return 'مفيش طلبات أكواد';
  const devSnap = await db.collection('adminDevices').get();
  const tokens = [];
  devSnap.forEach((d) => { if ((d.data() || {}).token) tokens.push(d.data().token); });
  let sent = 0;
  for (const doc of q.docs) {
    const v = doc.data() || {};
    if (v.notified === true) continue;
    if (tokens.length) {
      const body = (v.name || 'حد') + ' طلب كود تفعيل' + (v.email ? ' — ' + v.email : '');
      const r = await sendTo(tokens, 'طلب كود جديد', body, APP + '?gate=1', 'gate-req');
      sent += r.sent;
    }
    await doc.ref.set({ notified: true, notifiedAt: Date.now() }, { merge: true });
  }
  return `طلبات: ${q.size} · إشعارات: ${sent}`;
}

/* ===== ٣) تنبيه القرآن بعد العشا بساعة ===== */
async function quranJob(now) {
  const t = todayCairo(now);
  const isha = t.times.isha;
  const nowMs = now.getTime();
  if (!isha || nowMs < isha + 60 * 60000) return 'مفيش تنبيه قرآن مستحق';
  if (nowMs >= isha + 60 * 60000 + 45 * 60000) return 'وقت تنبيه القرآن فات';
  const fams = await db.collection('families').get();
  let sent = 0;
  for (const fam of fams.docs) {
    if (SKIP_FAMILIES.indexOf(fam.id) >= 0) { console.log('[SKIP] family skipped:', fam.id); continue; }
    const markerRef = fam.ref.collection('prayerSent').doc(t.date + '_quran');
    const mk = await markerRef.get();
    if (mk.exists) continue;
    const membersSnap = await fam.ref.collection('members').get();
    const logged = {};
    membersSnap.forEach((m) => {
      const lg = (m.data() || {}).logs || {};
      logged[m.id] = ((lg[t.date] || {}).quran) || 0;
    });
    const devSnap = await fam.ref.collection('devices').get();
    const tokens = [];
    devSnap.forEach((doc) => {
      const v = doc.data() || {};
      if (!v.token) return;
      const mid = v.member || '';
      if (mid && logged[mid] > 0) return;
      tokens.push(v.token);
    });
    if (tokens.length) {
      const r = await sendTo(tokens, 'قرآن النهاردة', 'لسه فاضل وقت تقرا صفحة أو اتنين وتحسب نقط ❤️', APP, 'quran');
      sent += r.sent;
    }
    if (!DRY) await markerRef.set({ date: t.date, prayer: 'quran', sentAt: Date.now(), tokens: tokens.length });
  }
  return 'تنبيه قرآن · إشعارات: ' + sent;
}

const now = new Date();
console.log('now UTC:', now.toISOString(), '| Cairo:', new Intl.DateTimeFormat('en-GB', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(now));
console.log('prayer:', await prayerJob(now));
console.log('quran:', await quranJob(now));
console.log('gate:', await gateJob(now));
process.exit(0);
