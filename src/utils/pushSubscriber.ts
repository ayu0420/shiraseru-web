import { postSubscription } from "@/app/api/notifications";

/**
 * VAPID公開鍵をUint8Arrayに変換するヘルパー関数
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

/**
 * Web Pushの購読処理を開始する
 */
export const subscribeToPushNotifications = async () => {
  // 2. ユーザーが既に通知をブロックしていないか確認
  if (Notification.permission === "denied") {
    throw new Error(
      "通知がブロックされています。ブラウザの設定を変更してください。"
    );
  }

  // ブラウザがPush通知に対応しているかチェック
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("お使いのブラウザはプッシュ通知に対応していません。");
  }

  // VAPID公開鍵を.env.localから読み込む
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) {
    throw new Error("VAPID公開鍵が設定されていません。");
  }

  // Service Workerを登録
  const registration = await navigator.serviceWorker.register("/~shiraseru/sw.js");

  // Push購読を要求
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  });

  const subscriptionData = subscription.toJSON();

  // 1. localStorageから認証トークンを取得
  const token = localStorage.getItem("token");
  if (!token) {
    throw new Error("認証されていません。ログインしてください。");
  }

  // バックエンドAPIに送信
  if (subscriptionData.endpoint && subscriptionData.keys) {
    // 1. postSubscriptionにトークンを渡す
    await postSubscription(
      {
        endpoint: subscriptionData.endpoint,
        keys: subscriptionData.keys as { p256dh: string; auth: string; },
      },
      token
    );
  } else {
    throw new Error("購読情報が正しく取得できませんでした。");
  }
};