import admin from 'firebase-admin';

const LINK = 'https://mohamed-hussien-eg.github.io/family-score/';
const TITLE = 'عيلة سعيدة';
const BODY = 'الحق سجل نقطك عشان يتحسب لك شغل النهاردة ❤️';

function cairoParts(d) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  const parts = {};
  for (const p of fmt.formatToParts(d)) parts[p.type] = p.value;
  return parts;
}

const raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
if (!raw) {
  console.log('push not configured yet (no credentials) — skipping');
  process.exit(0);
}
const sa = JSON.parse(raw);
admin.initializeApp({ credential: admin.credential.cert(sa), projectId: sa.project_id });
const db = admin.firestore();

const now = new Date();
const p = cairoParts(now);
const dateKey = `${p.year}-${p.month}-${p.day}`;
const hour = Number(p.hour === '24' ? '0' : p.hour);

if (process.env.FORCE !== '1' && hour !== 20) {
  console.log(`Cairo time ${dateKey} ${p.hour}:${p.minute} — not 20:00, nothing to do`);
  process.exit(0);
}

const root = db.collection('families').doc('saeeda');
const sentRef = root.collection('reminderSent').doc(dateKey);
const sentSnap = await sentRef.get();
if (sentSnap.exists && process.env.FORCE !== '1') {
  console.log(`reminder for ${dateKey} already sent`);
  process.exit(0);
}

function hasActivity(logs, day) {
  const d = logs && logs[day];
  if (!d) return false;
  if (d.prayers && Object.keys(d.prayers).some((k) => !!d.prayers[k])) return true;
  if (Number(d.quran) > 0 || Number(d.sadaqa) > 0) return true;
  if (d.approvals && Object.keys(d.approvals).some((k) => d.approvals[k] === 'approved')) return true;
  if (d.chores && Object.keys(d.chores).some((k) => !!d.chores[k])) return true;
  return false;
}

const devicesSnap = await root.collection('devices').get();
if (devicesSnap.empty) {
  console.log('no devices registered yet');
  process.exit(0);
}

const membersSnap = await root.collection('members').get();
const logsByMember = {};
membersSnap.forEach((doc) => { logsByMember[doc.id] = (doc.data() || {}).logs || {}; });

let sent = 0, skipped = 0, cleaned = 0;
for (const doc of devicesSnap.docs) {
  const dev = doc.data() || {};
  const member = dev.member || '';
  const token = dev.token || doc.id;
  if (!token) continue;
  if (member && hasActivity(logsByMember[member], dateKey)) { skipped++; continue; }
  try {
    await admin.messaging().send({
      token,
      notification: { title: TITLE, body: BODY },
      webpush: {
        notification: { title: TITLE, body: BODY, icon: '/family-score/icon-192.png', tag: 'family-daily' },
        fcmOptions: { link: LINK }
      }
    });
    sent++;
  } catch (e) {
    const code = e && e.code ? String(e.code) : '';
    console.log(`send failed for ${member}: ${code}`);
    if (code.includes('registration-token-not-registered') || code.includes('invalid-argument')) {
      await doc.ref.delete().catch(() => {});
      cleaned++;
    }
  }
}

await sentRef.set({ at: admin.firestore.FieldValue.serverTimestamp(), sent, skipped, cleaned });
console.log(`done ${dateKey}: sent=${sent} skipped=${skipped} cleaned=${cleaned}`);
