import { sendPushNotification, type PushNotificationMessage } from "@/utils/sendPushNotification";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    // Content-Type チェック（charset 付きも許可）
    const ct = req.headers.get("content-type") || "";
    if (!ct.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "無効なContent-Typeです。application/jsonを使用してください。" },
        { status: 400 }
      );
    }

    const data: unknown = await req.json();

    // --- ざっくり型ガード ---
    if (!data || typeof data !== "object") {
      return NextResponse.json({ error: "JSONが不正です。" }, { status: 400 });
    }

    const d = data as {
      userID?: string;
      message?: PushNotificationMessage;
      endpoint?: string;
      p256dh?: string;
      auth?: string;
    };

    // userID & message は必須
    if (!d.userID || !d.message || typeof d.message.title !== "string" || typeof d.message.body !== "string") {
      return NextResponse.json(
        { error: "必要なデータが不足しています（userID, message.title, message.body 必須）。" },
        { status: 400 }
      );
    }

    // endpoint/p256dh/auth は任意（無ければサーバ側のDBから取得して送信）
    await sendPushNotification(d.userID, d.message, d.endpoint, d.p256dh, d.auth);

    return NextResponse.json({ message: "通知を送信しました" }, { status: 200 });
  } catch (error) {
    console.error("Error sending notification:", error);
    return NextResponse.json({ error: "通知の送信に失敗しました" }, { status: 500 });
  }
}
