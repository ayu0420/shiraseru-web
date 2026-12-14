// await axios.post(`${apiUrl}/users/register`, {
//   fleet_name: fleetName,
//   email,
//   password
// })


'use client'

import { useState } from "react"
import { useRouter } from "next/navigation"
import Logo from "@/app/components/style/logo"
import url from "../../utils/url"
import { registerUser } from "@/app/api/account"

export default function Register() {
  const router = useRouter()
  const [groupName, setGroupName] = useState("")
  const [fleetName, setFleetName] = useState("")
  const [fleetTypes, setFleetTypes] = useState("")
  const [device_id, setDeviceID] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(""); setSuccess("");

    const payload = {
      group_name: groupName.trim(),
      name: fleetName.trim(),
      fleet_types: fleetTypes.trim(), 
      device_id: device_id.trim(),
      email: email.trim(),
      password,
    }

    // 必須チェック
    if (Object.values(payload).some(v => v === "")) {
      setError("すべての項目を入力してください。"); return
    }
    if (password !== confirmPassword) {
      setError("パスワードが一致しません。"); return
    }

    try {
      await registerUser(payload)
      setSuccess("登録が完了しました。ログイン画面に移動します。")
      setTimeout(() => router.push(url("/")), 1200)
    } catch (err) {
      setError(err instanceof Error ? err.message : "予期しないエラーが発生しました。")
    }
  }

  return (
    <div className="bg-gray-100 min-h-screen flex flex-col items-center justify-center px-4 z-50">
      <header className="absolute mt-2">
        <Logo />
      </header>

      <div className="bg-white p-6 md:p-8 rounded-lg shadow-lg w-full max-w-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="groupName" className="block text-sm font-medium text-gray-700">
              船団名
            </label>
            <input
              type="text"
              id="groupName"
              name="groupName"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="例: 鳥羽船団"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>

          <div>
            <label htmlFor="fleetName" className="block text-sm font-medium text-gray-700">
              船の名前
            </label>
            <input
              type="text"
              id="fleetName"
              name="fleetName"
              required
              value={fleetName}
              onChange={(e) => setFleetName(e.target.value)}
              placeholder="例: しらす丸"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>

          <div>
            <label htmlFor="fleetTypes" className="block text-sm font-medium text-gray-700">
              船の種類
            </label>
            <input
              type="text"
              id="fleetTypes"
              name="fleetTypes"
              required
              value={fleetTypes}
              onChange={(e) => setFleetTypes(e.target.value)}
              placeholder="例: シラス（網船）"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>

          <div>
            <label htmlFor="device_id" className="block text-sm font-medium text-gray-700">
              デバイスID
            </label>
            <input
              type="text"
              id="device_id"
              name="device_id"
              required
              value={device_id}
              onChange={(e) => setDeviceID(e.target.value)}
              placeholder="デバイスIDを入力"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700">
              メールアドレス
            </label>
            <input
              type="email"
              id="email"
              name="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@example.com"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              パスワード
            </label>
            <input
              type="password"
              id="password"
              name="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700">
              パスワード（確認用）
            </label>
            <input
              type="password"
              id="confirmPassword"
              name="confirmPassword"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="もう一度入力"
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm text-sm"
            />
          </div>
          

          {error && <p className="text-red-500 text-sm">{error}</p>}
          {success && <p className="text-green-600 text-sm">{success}</p>}

          <button
            type="submit"
            className="w-full bg-sky-500 text-white py-2 px-4 rounded-md shadow hover:bg-sky-600 text-sm"
          >
            新規登録
          </button>
        </form>

        {/* ログインリンク */}
        <div className="mt-4 text-center">
          <p className="text-sm text-gray-600">
            すでにアカウントをお持ちの方は{" "}
            <button
              type="button"
              onClick={() => router.push(url("/"))}
              className="text-sky-600 hover:underline font-medium"
            >
              ログイン
            </button>
          </p>
        </div>
      </div>
    </div>
  )
}
