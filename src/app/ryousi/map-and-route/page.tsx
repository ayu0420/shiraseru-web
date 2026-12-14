"use client"

import dynamic from "next/dynamic"
import { useEffect, useMemo, useRef, useState } from "react"
import WithLayout from "@/app/components/option/WithLayout"
import {
  getOperationStatus,
  getPredictionPoints,
  getOptimalRoute,
  getVesselPosition,
  type PredictionPoints,
} from "@/app/api/operation"
import LayerSwitcher, { type LayerKey } from "@/app/components/Maps/LayerSwitcherVertical"
import { fetchHeatmapPoints, type HeatmapPoint as BaseHeatmapPoint } from "@/app/api/heatmap"
import type { Position } from "@/app/components/Maps/FishMap"

const FishMap = dynamic(() => import("@/app/components/Maps/FishMap"), { ssr: false })

type VoyageState = "active" | "stopped"

function normalizeStatus(raw?: string | null): VoyageState | null {
  if (!raw) return null
  const s = raw.toLowerCase()
  if (s === "idle" || s === "voyaging" || s === "vayaging" || s === "active") return "active"
  if (s === "stopped") return "stopped"
  return null
}

function pad2(n: number) {
  return String(n).padStart(2, "0")
}
function dailyKeyOf(d: Date) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`
}
function hourlyKeyOf(d: Date) {
  return `${dailyKeyOf(d)}${pad2(d.getHours())}`
}
function floorToHour(d: Date) {
  const t = new Date(d)
  t.setMinutes(0, 0, 0)
  return t
}

/** 0–16時=今日 / 17–23時=翌日 */
function targetDateForMap(now: Date) {
  const base = new Date(now)
  if (base.getHours() >= 17) {
    const n = new Date(base)
    n.setDate(n.getDate() + 1)
    return n
  }
  return base
}

function dateFromDailyKey(key: string) {
  if (!key || key.length !== 8) return null
  const y = Number(key.slice(0, 4))
  const m = Number(key.slice(4, 6)) - 1
  const d = Number(key.slice(6, 8))
  return new Date(y, m, d)
}

/** ◯月◯日の予測マップ */
function formatJapaneseLabel(d: Date) {
  return `${d.getMonth() + 1}月${d.getDate()}日の予測マップ`
}

export default function MapAndRoutePage() {
  const [status, setStatus] = useState<VoyageState>("active")
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [vesselPosition, setVesselPosition] = useState<Position | null>(null)
  const [predictionPoints, setPredictionPoints] = useState<PredictionPoints[]>([])
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [optimalRoute, setOptimalRoute] = useState<Position[]>([])
  const [heatmapPoints, setHeatmapPoints] = useState<(BaseHeatmapPoint & { layer?: LayerKey })[]>([])
  const [isLoadingHeatmap, setIsLoadingHeatmap] = useState(false)

  // 初期で何も出さないなら []、最初から見せたいなら ["fih"]
  const [layers, setLayers] = useState<LayerKey[]>([])

  const [toast, setToast] = useState<string | null>(null)

  const now = useMemo(() => floorToHour(new Date()), [])
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [hourlyKey, setHourlyKey] = useState(hourlyKeyOf(now))
  const [dailyKey, setDailyKey] = useState(dailyKeyOf(targetDateForMap(now)))
  const viewingDate = useMemo(() => {
    if (!dailyKey || dailyKey.length !== 8) return ""
    return `${dailyKey.slice(0, 4)}-${dailyKey.slice(4, 6)}-${dailyKey.slice(6, 8)}`
  }, [dailyKey])

  const mapDateLabel = useMemo(() => {
    const d = dateFromDailyKey(dailyKey)
    return d ? formatJapaneseLabel(d) : "予測マップ"
  }, [dailyKey])

  useEffect(() => {
    try {
      const stored = localStorage.getItem("device_id")
      if (stored) setDeviceId(stored)
    } catch (e) {
      console.error("localStorage access error:", e)
    }
  }, [])

  const [manualOverride] = useState(false)

  // 稼働状態のポーリング
  useEffect(() => {
    if (!deviceId || manualOverride) return
    let mounted = true
    const fetchStatus = async () => {
      try {
        const data = await getOperationStatus(deviceId)
        if (!mounted) return
        const next = normalizeStatus(data?.status)
        if (next && next !== status) setStatus(next)
      } catch (err) {
        console.error("getOperationStatus failed:", err)
      }
    }
    fetchStatus()
    const iv = setInterval(fetchStatus, 15000)
    return () => {
      mounted = false
      clearInterval(iv)
    }
  }, [deviceId, manualOverride, status])

  // 船の位置が取れてから、予測点/ルートを取得
  useEffect(() => {
    if (status === "active" && deviceId && vesselPosition) {
      const run = async () => {
        try {
          const [predictionPts, optimalRouteData] = await Promise.all([
            getPredictionPoints(deviceId),
            getOptimalRoute(deviceId, vesselPosition),
          ])
          setPredictionPoints(predictionPts)
          setOptimalRoute(optimalRouteData)
        } catch (e) {
          console.error("データ取得失敗", e)
          setPredictionPoints([])
          setOptimalRoute([])
        }
      }
      run()
    } else {
      setPredictionPoints([])
      setOptimalRoute([])
    }
  }, [status, deviceId, vesselPosition])

  // ヒートマップ取得
  useEffect(() => {
    const run = async () => {
      if (!viewingDate || layers.length === 0) {
        setHeatmapPoints([])
        return
      }
      setIsLoadingHeatmap(true)
      try {
        const results = await Promise.all(
          layers.map(async (ly) => {
            const pts = await fetchHeatmapPoints({ layer: ly, date: viewingDate })
            return pts.map((p) => ({ ...p, layer: ly }))
          })
        )
        setHeatmapPoints(results.flat())
      } catch (e) {
        console.error("ヒートマップ取得失敗", e)
        setHeatmapPoints([])
      } finally {
        setIsLoadingHeatmap(false)
      }
    }
    run()
  }, [viewingDate, layers])

  // 17時で翌日に自動切替＋通知
  const crossedRef = useRef<boolean>(false)
  useEffect(() => {
    const notifySwitch = async () => {
      const msg = "17:00になったので、翌日の予測マップに切り替えました。"
      try {
        if ("Notification" in window) {
          if (Notification.permission === "granted") {
            new Notification(msg)
          } else if (Notification.permission !== "denied") {
            const perm = await Notification.requestPermission()
            if (perm === "granted") new Notification(msg)
          }
        }
      } catch {}
      setToast(msg)
      setTimeout(() => setToast(null), 4000)
    }

    const TICK_MS = 60_000
    const runTick = () => {
      const now = floorToHour(new Date())
      setHourlyKey(hourlyKeyOf(now))

      const tgt = targetDateForMap(now)
      const nextDaily = dailyKeyOf(tgt)
      setDailyKey((prev) => (prev !== nextDaily ? nextDaily : prev))

      const isAfter17 = new Date().getHours() >= 17
      const prevAfter17 = crossedRef.current
      crossedRef.current = isAfter17

      const todayKey = dailyKeyOf(new Date())
      const notifiedKey = localStorage.getItem("map_switched_notified") || ""
      if (!prevAfter17 && isAfter17 && notifiedKey !== todayKey) {
        localStorage.setItem("map_switched_notified", todayKey)
        notifySwitch()
      }
    }

    runTick()
    const iv = setInterval(runTick, TICK_MS)
    return () => clearInterval(iv)
  }, [])

  // 船位置のポーリング
  useEffect(() => {
    if (!deviceId) return
    let mounted = true
    const fetchVesselPosition = async () => {
      try {
        const pos = await getVesselPosition(deviceId)
        if (mounted) setVesselPosition(pos)
      } catch (err) {
        console.error("getVesselPosition failed:", err)
      }
    }
    fetchVesselPosition()
    const intervalId = setInterval(fetchVesselPosition, 15000)
    return () => {
      mounted = false
      clearInterval(intervalId)
    }
  }, [deviceId])

 

  // FishMap のロード状態を受ける
  const [mapLoaded, setMapLoaded] = useState(false)
  const [showLegend, setShowLegend] = useState(false)
  const legendTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (mapLoaded) {
      setShowLegend(true)
      if (legendTimerRef.current) window.clearTimeout(legendTimerRef.current)
      legendTimerRef.current = window.setTimeout(() => {
        setShowLegend(false)
        legendTimerRef.current = null
      }, 5000)
    }
    return () => {
      if (legendTimerRef.current) {
        window.clearTimeout(legendTimerRef.current)
        legendTimerRef.current = null
      }
    }
  }, [mapLoaded])

  const handleMapLoaded = () => setMapLoaded(true)
  const handleMapUnmount = () => setMapLoaded(false)

  return (
    <WithLayout
      showHeader={true}
      showFooter={false}
      showMaruFooter={false}
      showOperatingStatus={false}
    >
      <div className="relative w-full h-[calc(100vh-56px)] overflow-hidden">
        {/* 右上：対象日表示 */}
        <div className="absolute top-2 right-2 z-[120]">
          <div className="px-3 py-1 rounded-md bg-white/90 border border-gray-200 shadow text-sm">
            {mapDateLabel}
          </div>
        </div>

        {/* トースト */}
        {toast && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[300]">
            <div className="px-4 py-2 rounded-lg bg-white/95 text-gray-800 text-sm border border-gray-300 shadow-md">
              {toast}
            </div>
          </div>
        )}

        {/* 予測点アイコンの色説明（5秒だけ表示） */}
        {showLegend && mapLoaded && (
          <div className="absolute top-2 left-2 z-[200] pointer-events-none">
            <div className="px-3 py-2 rounded-md bg-white/80 border border-gray-300 shadow text-sm text-gray-900 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full border-2 border-white bg-[#ef4444] shadow"></span>
                <span>港から近く効率重視</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full border-2 border-white bg-[#facc15] shadow"></span>
                <span>漁獲期待値が最大</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full border-2 border-white bg-[#22c55e] shadow"></span>
                <span>総合的に優れている漁場</span>
              </div>
            </div>
          </div>
        )}

        {/* FishMap 本体 */}
        <div className="absolute inset-0 z-10">
          {status === "active" && vesselPosition && (
            <FishMap
              height="100%"                 // ★ 必須：FishMap は height を要求
              isHeatmapLoading={isLoadingHeatmap}
              initialCenter={vesselPosition}
              vesselPosition={vesselPosition}
              predictionPoints={predictionPoints}
              heatmapPoints={heatmapPoints}
              selectedLayers={layers}       // 複数レイヤ
              destination={null}
              showRoute={true}
              onLoad={handleMapLoaded}
              onUnmount={handleMapUnmount}
            />
          )}
        </div>

        {/* レイヤ切替 */}
        <div className="absolute bottom-6 right-4 z-[110] flex flex-col items-end gap-2">
          {isLoadingHeatmap && (
            <div className="text-white bg-black/50 rounded-full px-3 py-1 text-xs animate-pulse mb-1">
              読み込み中… {layers.length > 0 && `(${layers.join(", ")})`}
            </div>
          )}
          <LayerSwitcher
            value={layers}
            onChange={setLayers}
            className="bg-white/60 rounded-xl shadow px-2 py-1 text-xs"
          />
        </div>
      </div>
    </WithLayout>
  )
}
