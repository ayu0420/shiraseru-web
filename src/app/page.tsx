'use client'

import { useState } from "react"
import { useRouter } from "next/navigation"
import Logo from "@/app/components/style/logo"
import url from "../utils/url"
import { loginUser } from "@/app/api/account"
import { subscribeToPushNotifications } from "@/utils/pushSubscriber"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function Login() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("") // 新しい送信時にエラーメッセージをリセット

    try {
      const response = await loginUser(email, password)

      if (response.status === 200) {
        const { access_token, user } = response.data

        // 認証情報をlocalStorageに保存
        localStorage.setItem("token", access_token)
        localStorage.setItem("device_id", user.device_id)
        localStorage.setItem("userName", user.name)
        localStorage.setItem("group_name", String(user.group_name))

        // Push購読登録（タイムアウト付き）
        try {
          // 非同期関数を即時実行
          const tryRegister = (async () => {
            // ブラウザがPush通知に対応しているか確認
            if ("Notification" in window && "serviceWorker" in navigator && "PushManager" in window) {
              console.log("[login] Push購読の登録を開始します...")
              // 通知登録のメインロジックを呼び出します
              await subscribeToPushNotifications()
              console.log("[login] Push購読の登録が成功しました。")
            } else {
              console.log("この環境はPush通知に対応していません。")
            }
          })()
          // 登録処理が1.5秒以上かかった場合はタイムアウトさせ、次の処理に進む
          await Promise.race([tryRegister, sleep(1500)])
        } catch (e) {
          // 購読登録に失敗してもログインフローは妨げない
          console.warn("Push通知の登録に失敗しました:", e)
        }

        // ユーザーグループに基づいてページを遷移
        if (user.group_name === 0) {
          router.push(url("/gyokyou/report"))
        } else {
          router.push(url("/ryousi/map-and-route"))
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "予期しないエラーが発生しました。")
    }
  }

  return (
    <div className="bg-gray-100 min-h-screen flex flex-col items-center justify-center px-4">
      <div className="top-2 flex flex-col items-center z-[100]">
        <Logo />
      </div>

      <div className="bg-white p-6 md:p-8 rounded-lg shadow-lg w-full max-w-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700">メールアドレス</label>
            <input type="email" id="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                   className="mt-1 w-full px-3 py-2 border rounded-md shadow-sm text-sm" />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">パスワード</label>
            <input type="password" id="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                   className="mt-1 w-full px-3 py-2 border rounded-md shadow-sm text-sm" />
          </div>

          {error && <p className="text-red-500 text-sm text-center">{error}</p>}

          <button type="submit" className="w-full bg-sky-500 text-white py-2 px-4 rounded-md shadow hover:bg-sky-600 text-sm">
            ログイン
          </button>
        </form>

        <div className="mt-4 text-center">
          <p className="text-sm text-gray-600">
            アカウントをお持ちでない方は{" "}
            <button type="button" onClick={() => router.push(url("/register"))}
                    className="text-sky-600 hover:underline font-medium">
              新規登録
            </button>
          </p>
        </div>
      </div>
    </div>
  )
}

