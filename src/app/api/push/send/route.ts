// Next.js Route Handler (App Router)
import { NextResponse } from "next/server";
import { sendPushNotification, type PushNotificationMessage } from "@/utils/sendPushNotification";

type ReqBody = {
  userID?: string; // = device_id
  message?: PushNotificationMessage;
  endpoint?: string;
  p256dh?: string;
  auth?: string;
};

function isMessage(v: unknown): v is PushNotificationMessage {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  return typeof m.title === "string" && typeof m.body === "string";
}

export async function POST(req: Request) {
  try {
    const ct = (req.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("application/json")) {
      return NextResponse.json({ error: "Content-Type: application/json を指定してください" }, { status: 400 });
    }

    const data: unknown = await req.json();
    if (!data || typeof data !== "object") {
      return NextResponse.json({ error: "JSON が不正です" }, { status: 400 });
    }

    const d = data as ReqBody;
    if (!d.userID || !isMessage(d.message)) {
      return NextResponse.json(
        { error: "userID, message.title, message.body は必須です" },
        { status: 400 }
      );
    }

    await sendPushNotification(d.userID, d.message, d.endpoint, d.p256dh, d.auth);
    return NextResponse.json({ message: "通知を送信しました" }, { status: 200 });
  } catch (e) {
    console.error("[/api/push/send] error:", e);
    return NextResponse.json({ error: "通知送信に失敗しました" }, { status: 500 });
  }
}
