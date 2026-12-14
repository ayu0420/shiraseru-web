import { NextResponse } from "next/server";

type Body = {
  device_id?: string;
  endpoint?: string;
  p256dh?: string;
  auth?: string;
};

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

    const d = data as Body;
    if (!d.device_id || !d.endpoint || !d.p256dh || !d.auth) {
      return NextResponse.json(
        { error: "device_id, endpoint, p256dh, auth は必須です" },
        { status: 400 }
      );
    }

    // バックエンドのベースURL（例: https://ezaki-lab.cloud）
    const base = (process.env.BACKEND_API_BASE || process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/$/, "");
    if (!base) {
      return NextResponse.json({ error: "BACKEND_API_BASE を環境変数に設定してください" }, { status: 500 });
    }

    // バックエンドの“あり得る”登録エンドポイント候補（404 を踏んだら次を試す）
    const candidates = [
      "/~shiraseru/api/notification/web/register",
      "/~shiraseru/api/notification/register_subscriptions", // 旧名の可能性
      "/api/notification/web/register",
      "/notification/register_subscriptions",
    ];

    let lastStatus = 0;
    let lastText = "";

    for (const path of candidates) {
      const url = `${base}${path}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(d),
        });
        lastStatus = res.status;
        lastText = await res.text().catch(() => "");

        // 404 は次候補へ、それ以外(2xx or 4xx/5xx)はそのまま返す
        if (res.status !== 404) {
          if (res.ok) {
            return NextResponse.json({ upstream: { url, status: res.status }, message: "ok" }, { status: 200 });
          } else {
            return NextResponse.json({ upstream: { url, status: res.status, body: lastText } }, { status: 502 });
          }
        }
      } catch (e) {
        lastText = String(e);
        lastStatus = 0;
      }
    }

    return NextResponse.json(
      { error: "すべての候補で 404/エラーでした", lastStatus, lastText },
      { status: 502 }
    );
  } catch (e) {
    console.error("[/api/push/register] error:", e);
    return NextResponse.json({ error: "proxy failed" }, { status: 500 });
  }
}
