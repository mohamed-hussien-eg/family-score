/* عيلة سعيدة — service worker للإشعارات (Push) */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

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
  var title = n.title || d.title || 'عيلة سعيدة';
  var body = n.body || d.body || 'الحق سجل نقطك عشان يتحسب لك شغل النهاردة ❤️';
  self.registration.showNotification(title, {
    body: body,
    icon: '/family-score/icon-192.png',
    badge: '/family-score/icon-192.png',
    tag: d.tag || 'family-daily',
    data: { url: '/family-score/' }
  });
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || '/family-score/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf('/family-score/') > -1) return list[i].focus();
      }
      return clients.openWindow(url);
    })
  );
});
