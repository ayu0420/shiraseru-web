// utils/registerSubscription.ts
// "use client" は呼び出す側のコンポーネントにつけてね（このファイルは純関数）

/** 結果型（ログ用途） */
export type RegisterResult = {
  ok: boolean;
  via: "next" | "backend" | "none";
  status?: number;
  error?: string;
};

/** VAPID公開鍵(base64url) → Uint8Array 変換 */
function urlBase64ToUint8Array(base64url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = typeof window !== "undefined" ? atob(base64) : "";
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** 権限を確保（すでに granted / denied ならそのまま返す） */
async function ensureNotificationPermission(): Promise<NotificationPermission> {
  if (Notification.permission === "default") {
    try {
      return await Notification.requestPermission();
    } catch {
      // 一部ブラウザで例外になる場合があるので握りつぶす
      return Notification.permission;
    }
  }
  return Notification.permission;
}

/**
 * Web Push 購読を取得して Next API に登録（→ バックエンドに転送）
 * - deviceId: 船デバイスのID（あなたの管理ID）
 */
export async function registerSubscription(deviceId: string): Promise<RegisterResult> {
  // 対応確認
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    console.log("[register] Push非対応環境");
    return { ok: false, via: "none", error: "unsupported" };
  }

  // 権限
  const perm = await ensureNotificationPermission();
  if (perm !== "granted") {
    console.warn("[register] 通知が許可されていません:", perm);
    return { ok: false, via: "none", error: "permission:" + perm };
  }

  // SW 準備（next-pwa が登録済み前提。未登録ならここで ready が待機する）
  const reg = await navigator.serviceWorker.ready;

  // 現在の購読を再利用 or 新規作成
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const pub = process.env.NEXT_PUBLIC_NOTIFICATION_PUBLIC_KEY;
    if (!pub) {
      console.warn("[register] NEXT_PUBLIC_NOTIFICATION_PUBLIC_KEY 未設定");
      return { ok: false, via: "none", error: "missing VAPID public key" };
    }
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(pub),
    });
    console.log("[register] new subscription created");
  }

  // JSON化
  const { endpoint, keys } = sub.toJSON();
  const p256dh = keys?.p256dh ?? "";
  const auth = keys?.auth ?? "";
  if (!endpoint || !p256dh || !auth) {
    console.warn("[register] 購読情報が不完全", { endpoint, p256dh, auth });
    return { ok: false, via: "none", error: "incomplete subscription" };
  }

  // 1) まず Next の自作APIに投げる（/app/api/push/register/route.ts）
  try {
    const r = await fetch("/api/push/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: deviceId, endpoint, p256dh, auth }),
    });
    const text = await r.text().catch(() => "");
    console.log("[register] next api", r.status, text);
    if (r.ok) return { ok: true, via: "next", status: r.status };
  } catch (e) {
    console.warn("[register] next api fetch error:", e);
  }

  // 2) フォールバック：バックエンドへ直POST（環境がある場合のみ）
  const base =
    (process.env.BACKEND_API_BASE || process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/$/, "");
  if (base) {
    const candidates = [
      "/~shiraseru/api/notification/web/register",
      "/~shiraseru/api/notification/register_subscriptions",
      "/api/notification/web/register",
      "/notification/register_subscriptions",
    ];
    for (const path of candidates) {
      try {
        const url = `${base}${path}`;
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ device_id: deviceId, endpoint, p256dh, auth }),
        });
        const text = await r.text().catch(() => "");
        console.log("[register] backend", r.status, url, text);
        if (r.ok) return { ok: true, via: "backend", status: r.status };
        if (r.status !== 404) break; // 404以外は候補を打ち切る
      } catch (e) {
        console.warn("[register] backend fetch error:", e);
      }
    }
  }

  return { ok: false, via: "none", error: "registration failed" };
}
