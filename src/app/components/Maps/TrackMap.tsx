"use client"

import { GoogleMap, Polyline, HeatmapLayer } from "@react-google-maps/api"
import { useEffect, useState, useMemo, ReactNode, useRef, useCallback } from "react"
import { fetchMyTrackData } from "@/app/api/track"
import type { HeatmapPoint as BaseHeatmapPoint } from "@/app/api/heatmap"
import fishingMapStyle from "@/lib/fishingMapStyle"

type LayerKey = "sst" | "chl" | "fih"
export type HeatmapPoint = BaseHeatmapPoint & { layer?: LayerKey }
export type Position = { lat: number; lng: number }

type WorkLocationPoint = {
  latitude: number
  longitude: number
  classes: string
  datetime: string
}

type Props = {
  date: string
  height: string
  boatId?: string
  onPointClick?: (point: WorkLocationPoint) => void
  heatmapPoints: HeatmapPoint[]
  isHeatmapLoading: boolean
  heatmapOpacity?: number
  children?: ReactNode
  selectedLayer?: LayerKey               // ← 変更: selectedLayer をオプショナルに
  selectedLayers?: LayerKey[]            // ← 複数選択用（オプショナル）
  initialCenter: Position
  heatmapRadiusInMeters?: number
}

// -----------------------------
// ヒートマップ関連のロジック
// -----------------------------
const getRange = (points: HeatmapPoint[], lowerPercentile: number, upperPercentile: number) => {
  const values = points.map(p => p.value).filter((v): v is number => v !== null && v !== undefined)
  if (values.length === 0) return { min: 0, max: 1 }
  values.sort((a, b) => a - b)
  if (values.length < 20) {
    const min = Math.min(...values)
    const max = Math.max(...values)
    return { min, max: min === max ? min + 0.00001 : max }
  }
  const lowerIndex = Math.floor(values.length * lowerPercentile)
  const upperIndex = Math.ceil(values.length * upperPercentile) - 1
  const min = values[lowerIndex]
  const max = values[upperIndex]
  return { min, max: min === max ? min + 0.00001 : max }
}

const layerConfigs = {
  sst: { gradient: [] as string[], gamma: 1.0, calculateRange: (points: HeatmapPoint[]) => getRange(points, 0.03, 1.0) },
  chl: {
    gradient: [
    ],
    gamma: 1.0,
    calculateRange: (points: HeatmapPoint[]) => getRange(points, 0.2, 1.0)
  },
  fih: {
    gradient: [
      "rgba(255, 255, 0, 0)", "rgba(255, 255, 0, 1)", "rgba(255, 200, 0, 1)", "rgba(255, 165, 0, 1)",
      "rgba(255, 100, 0, 1)", "rgba(255, 0, 0, 1)", "rgba(200, 0, 0, 1)"
    ],
    gamma: 1.0,
    calculateRange: (points: HeatmapPoint[]) => getRange(points, 0.1, 0.99)
  }
}

export default function TrackMap({
  date,
  height,
  onPointClick,
  heatmapPoints,
  isHeatmapLoading,
  children,
  selectedLayer,           // 単一選択用
  selectedLayers = [],      // 複数選択用（defaultは空の配列）
  heatmapOpacity = 0.7,
  initialCenter, 
  heatmapRadiusInMeters = 650,//ヒートマップの点の半径    
}: Props) {
  const [points, setPoints] = useState<WorkLocationPoint[]>([])
  const [center, setCenter] = useState<Position>(initialCenter)
  const mapRef = useRef<google.maps.Map | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const [mapStyle, setMapStyle] = useState<google.maps.MapTypeStyle[] | null>(null)
  const [heatmapPixelRadius, setHeatmapPixelRadius] = useState(30)
  const [heatmapGradient, setHeatmapGradient] = useState<string[]>([])
  const [hasTrack, setHasTrack] = useState<boolean>(false) // 初期は false（＝未取得時は出さない）
  const [isTrackLoading, setIsTrackLoading] = useState(false)

  // ★ selectedLayer が設定されていればそれを優先し、なければ selectedLayers（複数選択）
  const activeLayers: LayerKey[] = useMemo(() => {
    if (selectedLayer) {
      return [selectedLayer] // 単一選択時
    }
    return selectedLayers // 複数選択時
  }, [selectedLayer, selectedLayers])

    // -----------------------------
    // CSV からグラデーション読み込み
    // -----------------------------
    useEffect(() => {
      const loadGradientFromCSV = async () => {
        try {
          const response = await fetch("/~shiraseru/value_color_mapping_fine.csv")
          const csvText = await response.text()
          const lines = csvText.trim().split("\n")
          const gradient = lines.slice(1).map(line => {
            const [, r, g, b] = line.split(",").map(Number)
            if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)},1)`
            return null
          }).filter((c): c is string => c !== null)
          setHeatmapGradient(["rgba(0,0,0,0)", ...gradient])
        } catch (e) { console.error("CSV load failed:", e); setHeatmapGradient([]) }
      }
      loadGradientFromCSV()
    }, [])

  // ★ レイヤ別に Weight を計算
  const processedHeatmapPointsByLayer = useMemo(() => {
    if (isHeatmapLoading || !heatmapPoints || heatmapPoints.length === 0) {
      return {} as Record<LayerKey, { location: google.maps.LatLng; weight: number }[]>
    }

    const out: Record<LayerKey, { location: google.maps.LatLng; weight: number }[]> = {
      sst: [], chl: [], fih: []
    }

    for (const layer of activeLayers) {
      const pts = heatmapPoints.filter(p => p.layer === layer)
      if (pts.length === 0) { out[layer] = []; continue }

      const config = layerConfigs[layer]
      const percentileRange = config.calculateRange(pts)
      const absoluteRange = getRange(pts, 0, 1)

      // 全部同値のときのフォールバック
      if (absoluteRange.min === absoluteRange.max) {
        out[layer] = pts.map(p => ({
          location: new window.google.maps.LatLng(p.latitude, p.longitude),
          weight: 0.5,
        }))
        continue
      }

      out[layer] = pts
        .map(p => {
          if (p.value === null || p.value === undefined) return null

          let normalized = 0
          const v = p.value

          if (v < percentileRange.min) {
            const sub = percentileRange.min - absoluteRange.min
            normalized = sub > 0 ? 0.1 * ((v - absoluteRange.min) / sub) : 0
          } else if (v > percentileRange.max) {
            const sub = absoluteRange.max - percentileRange.max
            normalized = sub > 0 ? 0.9 + 0.1 * ((v - percentileRange.max) / sub) : 1
          } else {
            const sub = percentileRange.max - percentileRange.min
            normalized = sub > 0 ? 0.1 + 0.8 * ((v - percentileRange.min) / sub) : 0.5
          }

          const weight = Math.pow(Math.max(0, Math.min(1, normalized)), config.gamma)
          return {
            location: new window.google.maps.LatLng(p.latitude, p.longitude),
            weight,
          }
        })
        .filter((x): x is { location: google.maps.LatLng; weight: number } => x !== null)
    }

    return out
  }, [activeLayers, heatmapPoints, isHeatmapLoading])

   // レイヤ別オプションを返す（重ね合わせ時は少し薄め推奨）
    const getHeatmapOptionsFor = useCallback((layer: LayerKey) => {
      const baseOpacity = heatmapOpacity
      const opacity = Math.min(0.85, Math.max(0.25, baseOpacity - 0.1))
      const gradient =
        layerConfigs[layer].gradient.length > 0 ? layerConfigs[layer].gradient : heatmapGradient
      return {
        radius: heatmapPixelRadius,
        dissipating: true,
        opacity,
        gradient
      }
    }, [heatmapOpacity, heatmapGradient, heatmapPixelRadius])
  

  useEffect(() => { if (isLoaded) setMapStyle(fishingMapStyle) }, [isLoaded])

  

  const ISE_BAY_BOUNDS = { north: 35.1, south: 34.1, west: 136.3, east: 137.45 }

  useEffect(() => {
   if (window.google?.maps) { setIsLoaded(true); return }
   const id = setInterval(() => { if (window.google?.maps) { setIsLoaded(true); clearInterval(id) } }, 100)
   return () => clearInterval(id)
 }, [])

  useEffect(() => {
    const fetchData = async () => {
      setIsTrackLoading(true)        // ← 追加: 読み込み開始
      setPoints([])                  // ← 追加: いったん消してチラつき防止
      setHasTrack(false)             // ← 追加: 描画OFF

      try {
        const token = localStorage.getItem("token")
        if (!token) {
          console.error("トークンが見つかりません")
          return
        }

        const raw = await fetchMyTrackData(date, token)
        const data: WorkLocationPoint[] = Array.isArray(raw) ? raw : []

        const filteredData = data.filter(p => (p?.latitude ?? 0) !== 0 || (p?.longitude ?? 0) !== 0)

        setPoints(filteredData)
        setHasTrack(filteredData.length > 0)

        if (filteredData.length > 0) {
          const avLat = filteredData.reduce((sum, p) => sum + p.latitude, 0) / filteredData.length
          const avLng = filteredData.reduce((sum, p) => sum + p.longitude, 0) / filteredData.length
          setCenter({ lat: avLat, lng: avLng })
        }
      } catch (error) {
        console.error("航跡データ取得エラー:", error)
      } finally {
        setIsTrackLoading(false)     // ← 追加: 読み込み完了
      }
    }
    fetchData()
  }, [date])

  const onLoad = (mapInstance: google.maps.Map) => { mapRef.current = mapInstance; handleZoomChanged() }
  const onUnmount = () => { mapRef.current = null }

    // -----------------------------
    // 半径計算
    // -----------------------------
    const handleZoomChanged = useCallback(() => {
      const map = mapRef.current
      if (!map) return
      const zoom = map.getZoom()
      if (zoom === undefined) return
      const centerLat = map.getCenter()?.lat() ?? initialCenter.lat
      const metersPerPixel = (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / 2 ** zoom
      setHeatmapPixelRadius(heatmapRadiusInMeters / metersPerPixel)
    }, [heatmapRadiusInMeters, initialCenter.lat])
  
    // ★ 依存を activeLayers に
    useEffect(() => { handleZoomChanged() }, [activeLayers, handleZoomChanged])

  const getColorByWorkClass = (workClass: string) => {
    switch (workClass) {
      case "idou":
        return "#000000"
      case "amihiki":
        return "#0000FF"
      case "amiage":
        return "#FF0000"
      default:
        return "#888888"
    }
  }

  // ★ 依存を activeLayers に（unfield と同じ再計算タイミング）
  useEffect(() => { handleZoomChanged() }, [activeLayers, handleZoomChanged])

  const getSegmentedPolylines = () => {
    const segments: { path: { lat: number; lng: number }[]; color: string; point: WorkLocationPoint }[] = []
    if (points.length === 0) return segments
    let currentSegment = [points[0]]
    let currentWorkClass = points[0].classes
    for (let i = 1; i < points.length; i++) {
      if (points[i].classes === currentWorkClass) {
        currentSegment.push(points[i])
      } else {
        const middlePoint = currentSegment[Math.floor(currentSegment.length / 2)]
        segments.push({
          path: currentSegment.map(p => ({ lat: p.latitude, lng: p.longitude })),
          color: getColorByWorkClass(currentWorkClass),
          point: middlePoint,
        })
        currentSegment = [points[i - 1], points[i]]
        currentWorkClass = points[i].classes
      }
    }
    const middlePoint = currentSegment[Math.floor(currentSegment.length / 2)]
    segments.push({
      path: currentSegment.map(p => ({ lat: p.latitude, lng: p.longitude })),
      color: getColorByWorkClass(currentWorkClass),
      point: middlePoint,
    })
    return segments
  }

  if (!isLoaded) {
    return <div className="h-64 flex items-center justify-center text-gray-500">地図を読み込んでいます...</div>
  }

  return (
    <GoogleMap
  mapContainerStyle={{ width: "100%", height }}
  center={center}
  zoom={11}
  onLoad={onLoad}
  onUnmount={onUnmount}
  onZoomChanged={handleZoomChanged}
  options={{
    disableDefaultUI: true,
    styles: mapStyle ?? undefined,
    gestureHandling: "greedy",
    restriction: { latLngBounds: ISE_BAY_BOUNDS, strictBounds: false },
  }}
>
      {/* 航跡がある日のみ Polyline を描画 */}
      {!isTrackLoading && hasTrack &&
        getSegmentedPolylines().map((segment, i) => (
          <Polyline
            key={i}
            path={segment.path}
            onClick={() => onPointClick?.(segment.point)}
            options={{ strokeColor: segment.color, strokeOpacity: 1.0, strokeWeight: 5, clickable: true }}
          />
        ))
      }

      {/* ヒートマップ（複数レイヤ重ね合わせ） */}
      {activeLayers.length > 0 && (
        <>
          {isHeatmapLoading ? (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 rounded-lg bg-white/40 px-5 py-3 text-center font-bold text-gray-700 shadow-lg">
              <p>読み込み中です...</p>
            </div>
          ) : (
            activeLayers.map((layer) => {
              const data = processedHeatmapPointsByLayer[layer] ?? []
              if (!data.length) return null
              return (
                <HeatmapLayer
                  key={`hm-${layer}`}
                  data={data}
                  options={getHeatmapOptionsFor(layer)}
                />
              )
            })
          )}
        </>
      )}

      {children}
    </GoogleMap>
  )
}
