/* عيلة سعيدة — service worker: إشعارات + تخزين التطبيق للعمل أوفلاين */
try {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
} catch (e) { /* لو الاستيراد فشل (أول تحميل أوفلاين) التطبيق يفضل شغال من الكاش */ }

var CACHE = 'family-score-v18';
var SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* أي طلب API (فايربيز/جوجل) مايتخزنش أبداً — لازم يروح للشبكة */
function isApi(url) {
  return /firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations|googleapis\.com\/v1\/|fcmregistrations|firebase\.google\.com/.test(url);
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = req.url;
  if (isApi(url)) return; /* شبكة بس */

  /* فتح الصفحة نفسها: الشبكة الأول، ولو مفيش نت نرجّع النسخة المخزنة */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); }).catch(function () {});
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (r) {
          return r || caches.match('./') || new Response(
            '<!doctype html><meta charset="utf-8"><title>Happy Days</title>' +
            '<body style="font-family:Tahoma;direction:rtl;text-align:center;padding:40px">' +
            '<h2>التطبيق مش متخزن على الجهاز</h2><p>افتح التطبيق مرة واحدة والنت شغال، وبعدها هيشتغل أوفلاين.</p></body>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        });
      })
    );
    return;
  }

  /* ملفات ثابتة (التطبيق + سكربتات فايربيز): من الكاش فوراً وبعدها تحديث في الخلفية */
  event.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});

/* ---------- الإشعارات (زي الأول) ---------- */
var ROOT = '/family-score/';
var ICON = 'https://mohamed-hussien-eg.github.io/family-score/icon-192.png';

try {
  firebase.initializeApp({
    apiKey: 'AIzaSyAeKPzs4gzp_kNxIow3uu6awbaaL7CNVKQ',
    authDomain: 'family-score-673c3.firebaseapp.com',
    projectId: 'family-score-673c3',
    storageBucket: 'family-score-673c3.firebasestorage.app',
    messagingSenderId: '1036776256917',
    appId: '1:1036776256917:web:8b37d67b1b1d115103329c'
  });
  var messaging = firebase.messaging();
  messaging.onBackgroundMessage(function (payload) {
    var n = (payload && payload.notification) || {};
    var d = (payload && payload.data) || {};
    self.registration.showNotification(n.title || d.title || 'عيلة سعيدة', {
      body: n.body || d.body || 'الحق سجل نقطك عشان يتحسب لك شغل النهاردة ❤️',
      icon: ICON,
      badge: ICON,
      tag: d.tag || 'happy-days',
      data: { url: d.url || ROOT }
    });
  });
} catch (e) {}

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || ROOT;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf(ROOT) > -1) {
          try { list[i].navigate(url); } catch (e) {}
          return list[i].focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});
