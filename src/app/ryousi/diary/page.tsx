"use client"

import { useEffect, useState, useCallback } from "react"
import WithLayout from "@/app/components/option/WithLayout"
import TrackMap from "@/app/components/Maps/TrackMap"
import LayerSwitcher, { type LayerKey } from "@/app/components/Maps/LayerSwitcherVertical" 
import { fetchHeatmapPoints, type HeatmapPoint as BaseHeatmapPoint } from "@/app/api/heatmap"
import Panel from "@/app/components/Maps/Panel"
import DialDatePicker from "@/app/components/option/DialDatePicker"

type WorkLocationPoint = {
  latitude: number
  longitude: number
  classes: string
  datetime: string
  device_id?: string
}

// HeatmapPoint にレイヤ情報を付与
type HeatmapPoint = BaseHeatmapPoint & { layer?: LayerKey }

function getTodayJST(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() + d.getTimezoneOffset())
  d.setHours(d.getHours() + 9)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export default function DiaryPage() {
  // 表示用の「選択中日付」（従来のまま維持）
  const [selectedDate, setSelectedDate] = useState<string>(getTodayJST())

  // ★中心日（DialDatePickerから200msデバウンス後に通知される）
  const [centerISO, setCenterISO] = useState<string>(selectedDate)

  // 複数レイヤ選択
  const [layers, setLayers] = useState<LayerKey[]>([])
  const [heatmapPoints, setHeatmapPoints] = useState<HeatmapPoint[]>([])
  const [isLoadingHeatmap, setIsLoadingHeatmap] = useState(false)
  const [selectedPoint, setSelectedPoint] = useState<WorkLocationPoint | null>(null)

  // ★中心日が変わった時だけ、その1日のヒートマップを取得
  useEffect(() => {
    const run = async () => {
      if (!centerISO || layers.length === 0) {
        setHeatmapPoints([])
        return
      }
      setIsLoadingHeatmap(true)
      try {
        const results = await Promise.all(
          layers.map(async (layer) => {
            const pts = await fetchHeatmapPoints({ layer, date: centerISO })
            return pts.map((p) => ({ ...p, layer } as HeatmapPoint))
          })
        )
        setHeatmapPoints(results.flat())
      } catch (err) {
        console.error("ヒートマップデータ取得エラー:", err)
        setHeatmapPoints([])
      } finally {
        setIsLoadingHeatmap(false)
      }
    }
    run()
    // 依存は中心ISOと選択レイヤのみ（selectedDate は関係なくなる）
  }, [centerISO, layers])

  // DialDatePicker から受け取る中心日のハンドラ（200msデバウンス後に呼ばれる）
  const handleCenterChange = useCallback((iso: string) => {
    setCenterISO(iso)
  }, [])

  return (
    <WithLayout
      showOperatingStatus={false}
      showBackButton={false}
      showFooter={false}
      currentMode="record"
      predictHref="/ryousi/map-and-route"
      recordHref="/ryousi/diary"
      showDateSelector={false}
      modeTabLabels={{ predict: "予測", record: "記録" }}
    >
      <div className="relative w-full h-full overflow-hidden">
        {/* 地図 */}
        <div className="absolute inset-0 z-10">
          <TrackMap
            // ★表示や他の内部処理に使う date は中心日を優先、なければ従来の selectedDate
            date={centerISO ?? selectedDate}
            height="100%"
            heatmapPoints={heatmapPoints}
            onPointClick={setSelectedPoint}
            selectedLayers={layers}         // ← 複数レイヤを渡す
            isHeatmapLoading={isLoadingHeatmap}
            initialCenter={{ lat: 34.5, lng: 136.9 }}
          >
            {selectedPoint && (
              <Panel
                mode="diary"
                userName=""
                selectedDate={centerISO ?? selectedDate}
                operationTime={null}
                individualFuelCost={null}
                groupFuelCost={null}
                catchWeight={null}
                selectedPoint={{
                  latitude: selectedPoint.latitude,
                  longitude: selectedPoint.longitude,
                  datetime: selectedPoint.datetime,
                  device_id: selectedPoint.device_id ?? "",
                  classes: selectedPoint.classes,
                }}
                onClose={() => setSelectedPoint(null)}
              />
            )}
          </TrackMap>
        </div>

        {/* 右下：LayerSwitcher */}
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

        {/* 下中央 → 左寄せに変更 */}
        <div className="absolute left-4 bottom-1 z-[110] max-w-xs">
          <DialDatePicker
            selectedDate={selectedDate}
            onChange={({ date }) => setSelectedDate(date)}   // 表示用に維持（UI側の日付表示など）
            onCenterChange={handleCenterChange}              // 中心日だけ読み込む
            className="w-64"
          />
        </div>
      </div>
    </WithLayout>
  )
}
