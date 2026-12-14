"use server";

/**
 * - any 不使用
 * - VAPID 初期化は一度だけ
 * - endpoint/p256dh/auth が無ければ（将来的に）外部APIから引けるように関数あり
 */

import webPush, { type PushSubscription } from "web-push";

export type PushNotificationMessage = {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  renotify?: boolean;
  actions?: Array<{ action: string; title: string }>;
  data?: Record<string, unknown>;
};

type SubRec = { endpoint: string; p256dh: string; auth: string };
type ApiResp = { subscription: SubRec };
type WebPushLikeError = Error & { statusCode?: number; body?: string; code?: string | number };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
function isSubscriptionResponse(v: unknown): v is ApiResp {
  if (!isRecord(v)) return false;
  const sub = (v as Record<string, unknown>)["subscription"];
  if (!isRecord(sub)) return false;
  const s = sub as Record<string, unknown>;
  return typeof s["endpoint"] === "string" && typeof s["p256dh"] === "string" && typeof s["auth"] === "string";
}
function isWebPushError(e: unknown): e is WebPushLikeError {
  return isRecord(e) && ("statusCode" in e || "body" in e || "code" in e || "message" in e);
}

/* ===== VAPID 初期化（一度だけ） ===== */
let vapidInitialized = false;
function ensureVapid(): void {
  if (vapidInitialized) return;
  const mail = process.env.NEXT_PUBLIC_MAIL_ADDRESS;
  const pub  = process.env.NEXT_PUBLIC_NOTIFICATION_PUBLIC_KEY;
  const priv = process.env.NEXT_PUBLIC_NOTIFICATION_PRIVATE_KEY;
  if (!mail || !pub || !priv) {
    throw new Error("VAPID env が不足: NEXT_PUBLIC_MAIL_ADDRESS / PUBLIC_KEY / PRIVATE_KEY");
  }
  webPush.setVapidDetails(`mailto:${mail}`, pub, priv);
  vapidInitialized = true;
}

/* ===== （任意）device_id から外部APIで購読取得する場合の関数 ===== */
async function fetchSubscriptionFromServer(deviceId: string): Promise<PushSubscription | null> {
  const base = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/$/, "");
  if (!base) return null; // 未設定なら使わない
  const url  = `${base}/~shiraseru/api/notification/web/subscription/${encodeURIComponent(deviceId)}`;

  const res = await fetch(url, { method: "GET", cache: "no-store" });
  if (!res.ok) return null;

  const json: unknown = await res.json();
  if (!isSubscriptionResponse(json)) return null;

  const sub = json.subscription;
  return { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } } as PushSubscription;
}

/* ===== 送信本体 ===== */
export const sendPushNotification = async (
  userId: string, // = device_id
  message: PushNotificationMessage,
  endpoint?: string,
  p256dh?: string,
  auth?: string
): Promise<void> => {
  try {
    ensureVapid();

    // 送信先サブスクリプション
    let pushSub: PushSubscription | null = null;
    if (endpoint && p256dh && auth) {
      pushSub = { endpoint, keys: { auth, p256dh } } as PushSubscription;
    } else {
      // （任意）バックエンドに保存してある場合に利用
      pushSub = await fetchSubscriptionFromServer(userId);
    }

    if (!pushSub) {
      console.log(`[sendPushNotification] no subscription for device_id=${userId}`);
      return;
    }

    // Payload
    const payload = JSON.stringify({
      title:    message.title ?? "しらせーる",
      body:     message.body  ?? "",
      url:      message.url   ?? "https://ezaki-lab.cloud/~shiraseru/",
      icon:     message.icon  ?? "/~shiraseru/icons/icon192.png",
      badge:    message.badge ?? "/~shiraseru/icons/icon192.png",
      tag:      message.tag   ?? "shiraseru",
      renotify: message.renotify ?? false,
      actions:  message.actions ?? [{ action: "open", title: "開く" }],
      data:     message.data ?? {},
    });

    await webPush.sendNotification(pushSub, payload);
    console.log(`successfully sent web push to ${userId}.`, message);

  } catch (e: unknown) {
    if (isWebPushError(e)) {
      const code = e.statusCode ?? e.code ?? "unknown";
      console.error(`[sendPushNotification] error device_id=${userId} code=${String(code)}`, e.body ?? e.message);
      // 410/404 の場合、失効処理（unregister）を呼ぶなどのリカバリをここに
    } else {
      console.error(`[sendPushNotification] unknown error device_id=${userId}`, e);
    }
  }
};
