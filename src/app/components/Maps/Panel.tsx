"use client"

/// <reference types="google.maps" />

import { useEffect, useState } from "react"
import Image from "next/image"
import { InfoWindow } from "@react-google-maps/api"
import type { TrackPoint } from "@/types/track"
import { NearestPhoto } from "@/app/api/photo"

interface PanelProps {
  mode: "operation" | "forecast" | "diary"
  selectedPoint: TrackPoint | null
  userName: string
  selectedDate: string
  operationTime: string | null
  individualFuelCost: number | null
  groupFuelCost: number | null
  catchWeight: number | null
  onOpenChange?: (open: boolean) => void
  open?: boolean
  onClose?: () => void
}

// 色分け関数
const getColorByWorkClass = (workClass: string) => {
  switch (workClass) {
    case "idou": return "#000000"
    case "amihiki": return "#0000FF"
    case "amiage": return "#FF0000"
    default: return "#888888"
  }
}

const getLabelByWorkClass = (workClass: string) => {
  switch (workClass) {
    case "idou": return "移動中"
    case "amihiki": return "網曳き"
    case "amiage": return "網揚げ"
    default: return "不明"
  }
}

export default function Panel({ selectedPoint, onClose }: PanelProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (!selectedPoint) {
        setPhotoUrl(null)
        setErrorMsg(null)
        return
      }
      setIsLoading(true)
      setPhotoUrl(null)
      setErrorMsg(null)
      try {
        const token = localStorage.getItem("token") || ""
        const iso = new Date(selectedPoint.datetime).toISOString()

        if (!selectedPoint.device_id) {
          setErrorMsg("device_id がありません（写真検索に必要）")
          return
        }
        const res = await NearestPhoto(iso, token, selectedPoint.device_id)
        if (!cancelled) setPhotoUrl(res?.path ?? null)
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : "写真の取得に失敗しました"
          setErrorMsg(msg)
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [selectedPoint])

  if (!selectedPoint) return null

  const workClass = selectedPoint.classes ?? "unknown"
  const statusColor = getColorByWorkClass(workClass)
  const statusLabel = getLabelByWorkClass(workClass)

  const timeText = new Date(selectedPoint.datetime).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })

  return (
    <InfoWindow
      position={{ lat: selectedPoint.latitude, lng: selectedPoint.longitude }}
      onCloseClick={onClose}
    >
      <div style={{ maxWidth: 260, marginTop: 0 }}>
        {/* GoogleMap標準の✕を非表示 右上に表示されて無駄な余白ができるため */}
        <style jsx global>{`
          .gm-ui-hover-effect { display: none !important; }
        `}</style>

        {/* ヘッダー：時刻・操業状態・✕ボタン */}
        <div className="flex items-center gap-2 mb-2">
          <div className="font-bold text-lg">{timeText}</div>
          <div
            className="px-2 py-1 rounded text-sm font-semibold"
            style={{ backgroundColor: statusColor, color: "#fff" }}
          >
            {statusLabel}
          </div>
          <button
            onClick={onClose}
            className="ml-auto text-lg leading-none px-2 py-1 hover:opacity-70"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        {isLoading && <div>写真を読み込み中...</div>}

        {errorMsg && <div className="text-red-600">エラー: {errorMsg}</div>}

        {!isLoading && !errorMsg && photoUrl && (
          <Image
            src={photoUrl}
            alt="選択地点の写真"
            width={240}
            height={160}
            style={{ width: "100%", height: "auto", objectFit: "cover", borderRadius: 8 }}
          />
        )}

        {!isLoading && !errorMsg && !photoUrl && (
          <div className="text-sm text-gray-500">この地点の写真はありません。</div>
        )}
      </div>
    </InfoWindow>
  )
}
