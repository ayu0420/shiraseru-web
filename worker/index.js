// プッシュ受信
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = {};
  }

  const title = data.title || "新しいアクションがありました";
  const options = {
    body: data.body || "詳細はクリックして確認してください",
    icon: data.icon || "/~shiraseru/icons/icon192.png",
    badge: data.badge || "/~shiraseru/icons/icon192.png",
    tag: data.tag || "shiraseru",
    renotify: !!data.renotify,
    actions: data.actions || [{ action: "open", title: "開く" }],
    data: {
      url: data.url || "https://ezaki-lab.cloud/~shiraseru/",
      ...(data.data || {}),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// クリック時
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url =
    (event.notification.data && event.notification.data.url) ||
    "https://ezaki-lab.cloud/~shiraseru/";

  event.waitUntil(
    (async () => {
      const windowClients = await clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      // 既存タブがあればフォーカス（URLが違えばnavigate）
      for (const client of windowClients) {
        if ("focus" in client) {
          try {
            await client.focus();
            if ("navigate" in client && client.url !== url) {
              await client.navigate(url);
            }
            return;
          } catch (_e) {
            // 失敗したら次へ
          }
        }
      }
      // なければ新規で開く
      if (clients.openWindow) {
        await clients.openWindow(url);
      }
    })()
  );
});

// SW ライフサイクル（正しいイベント名）
self.addEventListener("install", (event) => {
  // すぐ新SWに切り替えたい時は有効化
  self.skipWaiting();
  // console.log("installed");
});

self.addEventListener("activate", (event) => {
  // 既存ページを即このSWの制御下に
  event.waitUntil(self.clients.claim());
  // console.log("activated");
});
