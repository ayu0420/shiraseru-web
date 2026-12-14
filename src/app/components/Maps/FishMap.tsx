"use client"

import { GoogleMap,Marker,Polyline, HeatmapLayer } from "@react-google-maps/api"
import { useEffect, useState, useMemo, ReactNode, useRef, useCallback } from "react"
import type { HeatmapPoint as BaseHeatmapPoint } from "@/app/api/heatmap"
import type { PredictionPoints as BasePredictionPoints } from "@/app/api/operation"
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
  height: string
  boatId?: string
  vesselPosition?: Position | null
  predictionPoints?: PredictionPoints[]
  onPointClick?: (point: WorkLocationPoint) => void
  heatmapPoints: HeatmapPoint[]
  isHeatmapLoading: boolean
  heatmapOpacity?: number
  children?: ReactNode
  selectedLayer?: LayerKey               // ← 変更: selectedLayer をオプショナルに
  selectedLayers?: LayerKey[]            // ← 複数選択用（オプショナル）
  initialCenter: Position
  heatmapRadiusInMeters?: number
  destination?: Position | null
  showRoute?: boolean
  onLoad?: () => void
  onUnmount?: () => void

}

type PredictionPoints = BasePredictionPoints & { id?: number }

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

export default function FishMap({
  height,
  heatmapPoints,
  isHeatmapLoading,
  vesselPosition = null,
  predictionPoints = [],
  children,
  selectedLayer,           // 単一選択用
  selectedLayers = [],      // 複数選択用（defaultは空の配列）
  heatmapOpacity = 0.7,
  initialCenter, 
  heatmapRadiusInMeters = 650,//ヒートマップの点の半径 
  showRoute = true,
  destination = null, 
  onLoad,
  onUnmount,  
}: Props) {
  const mapRef = useRef<google.maps.Map | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const [mapStyle, setMapStyle] = useState<google.maps.MapTypeStyle[] | null>(null)
  const [heatmapPixelRadius, setHeatmapPixelRadius] = useState(30)
  const [heatmapGradient, setHeatmapGradient] = useState<string[]>([])
  const [mapCenter, setMapCenter] = useState<Position>(initialCenter)
  const [selectedPoint, setSelectedPoint] = useState<PredictionPoints | null>(null)
 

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

  const DISPLAY_RANK_ORDER = [1, 3, 2]

  const getColorById = (id: number | undefined) => {
  if (id === undefined) return "#FFA500";
  switch (id) {
    case 1: return "#ef4444";
    case 2: return "#facc15";
    case 3: return "#22c55e";
    default: return "#f43f5e";
  }
}

  useEffect(() => {
   if (window.google?.maps) { setIsLoaded(true); return }
   const id = setInterval(() => { if (window.google?.maps) { setIsLoaded(true); clearInterval(id) } }, 100)
   return () => clearInterval(id)
 }, [])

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

   const onLoadMap = useCallback((mapInstance: google.maps.Map) => {
      mapRef.current = mapInstance
      handleZoomChanged() // 初期ズームレベルに応じたヒートマップ半径を再計算
  
      // 初期中心位置を更新（TrackMap では平均位置、ここでは現在位置を反映）
      const c = mapInstance.getCenter()
      if (c) setMapCenter({ lat: c.lat(), lng: c.lng() })
  
      // props で外部から onLoad が渡されていた場合にも通知
      onLoad?.()
    }, [handleZoomChanged, onLoad])
  
    const onUnmountMap = useCallback(() => {
      mapRef.current = null
      onUnmount?.()  // props.onUnmount にも通知
    }, [onUnmount])
  
    // ★ 依存を activeLayers に
    useEffect(() => { handleZoomChanged() }, [activeLayers, handleZoomChanged])


  // ★ 依存を activeLayers に（unfield と同じ再計算タイミング）
  useEffect(() => { handleZoomChanged() }, [activeLayers, handleZoomChanged])

  useEffect(() => {
      if (!selectedPoint || predictionPoints.length === 0) return
      const exists = predictionPoints.some(p =>
        Math.abs(p.lat - selectedPoint.lat) < 1e-6 &&
        Math.abs(p.lng - selectedPoint.lng) < 1e-6
      )
      if (!exists) {
        setSelectedPoint(null)
        localStorage.removeItem("selectedPoint")
      }
    }, [predictionPoints, selectedPoint])
  
    const currentPos = useMemo(() => vesselPosition ?? null, [vesselPosition])
    const sortedPredictionPoints = useMemo(() => {
      if (!isLoaded || !currentPos || !window.google?.maps?.geometry) return predictionPoints
      const here = new window.google.maps.LatLng(currentPos.lat, currentPos.lng)
      return [...predictionPoints].sort((a, b) => {
        const da = window.google.maps.geometry.spherical.computeDistanceBetween(here, new window.google.maps.LatLng(a.lat, a.lng))
        const db = window.google.maps.geometry.spherical.computeDistanceBetween(here, new window.google.maps.LatLng(b.lat, b.lng))
        return da - db
      })
    }, [isLoaded, currentPos, predictionPoints])

    const nearestPoint = sortedPredictionPoints[0] ?? null
    const lineTarget = selectedPoint ?? nearestPoint

    const idRankMap = useMemo(() => {
        const ids = Array.from(
          new Set(
            predictionPoints
              .map(p => p.id)
              .filter((v): v is number => typeof v === "number")
          )
        ).sort((a, b) => a - b)
        const m = new Map<number, number>()
        ids.forEach((origId, i) => m.set(origId, i + 1))
        return m
      }, [predictionPoints])

  useEffect(() => {
      const saved = localStorage.getItem("selectedPoint")
      if (saved) {
        try { const parsed = JSON.parse(saved); setSelectedPoint(parsed) } catch { }
      }
    }, [])
  
    const handleSelectPoint = (point: PredictionPoints) => {
      setSelectedPoint(point)
      localStorage.setItem("selectedPoint", JSON.stringify(point))
    }


  if (!isLoaded) {
    return <div className="h-64 flex items-center justify-center text-gray-500">地図を読み込んでいます...</div>
  }

  const routePath = showRoute && destination && currentPos ? [currentPos, destination] : []

  return (
    <GoogleMap
  mapContainerStyle={{ width: "100%", height }}
  center={mapCenter}
  zoom={11}
  onLoad={onLoadMap}
  onUnmount={onUnmountMap}
  onZoomChanged={handleZoomChanged}
  options={{
    disableDefaultUI: true,
    styles: mapStyle ?? undefined,
    gestureHandling: "greedy",
    restriction: { latLngBounds: ISE_BAY_BOUNDS, strictBounds: false },
  }}
>
  {currentPos && <Marker
        position={currentPos}
        icon={{ path: window.google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#007BFF", fillOpacity: 1, strokeColor: "white", strokeWeight: 2 }}
        zIndex={6}
      />}

      {destination && <>
        <Marker position={destination} label="目的地" zIndex={4} />
        {routePath.length > 1 && <Polyline path={routePath} options={{ strokeColor: "#0ea5e9", strokeOpacity: 0.9, strokeWeight: 5, zIndex: 3 }} />}
      </>}

      {sortedPredictionPoints.map((point, idx) => {
        const isSelected =
          (selectedPoint && selectedPoint.lat === point.lat && selectedPoint.lng === point.lng) ||
          (!selectedPoint && nearestPoint && nearestPoint.lat === point.lat && nearestPoint.lng === point.lng)

        const displayRank: number =
          DISPLAY_RANK_ORDER[idx] ??
          (typeof point.id === "number"
            ? (idRankMap.get(point.id) ?? (idx + 1))
            : (idx + 1))

        return (
          <Marker
            key={`pred-${idx}`}
            position={{ lat: point.lat, lng: point.lng }}
            label={{ text: String(displayRank), color: "white", fontSize: "14px", fontWeight: "bold" }}
            icon={{
              path: window.google.maps.SymbolPath.CIRCLE,
              scale: isSelected ? 10 : 9,
              fillColor: getColorById(displayRank),
              fillOpacity: 0.95,
              strokeWeight: 2,
              strokeColor: "#fff",
            }}
            onClick={() => handleSelectPoint(point)}
            zIndex={4}
          />
        )
      })}

      {currentPos && lineTarget && <Polyline path={[currentPos, lineTarget]} options={{ strokeColor: "#14b8a6", strokeOpacity: 0.95, strokeWeight: 6, zIndex: 5 }} />}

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
