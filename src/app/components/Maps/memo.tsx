"use client"

import React, {forwardRef, useCallback,useEffect, useImperativeHandle, useMemo, useRef, useState,
} from "react"
import { GoogleMap, Marker, Polyline, HeatmapLayer } from "@react-google-maps/api"
import fishingMapStyle from "@/lib/fishingMapStyle"
import type { PredictionPoints as BasePredictionPoints } from "@/app/api/operation"
import type { HeatmapPoint as BaseHeatmapPoint } from "@/app/api/heatmap"

// -----------------------------
// 型定義
// -----------------------------
export type Position = { lat: number; lng: number }
export type LayerKey = "sst" | "chl" | "fih"
export type HeatmapPoint = BaseHeatmapPoint & { layer?: LayerKey }
export type UnifiedMapViewHandle = {
  fitBounds: (bounds: { north: number; south: number; east: number; west: number }) => void
}
type UnifiedMapViewProps = {
  isHeatmapLoading: boolean
  initialCenter: Position
  restrictionBounds?: { north: number; south: number; west: number; east: number }
  vesselPosition?: Position | null
  userPosition?: Position | null
  predictionPoints?: PredictionPoints[]
  optimalRoute?: Position[]
  heatmapPoints?: HeatmapPoint[]
  heatmapRadiusInMeters?: number
  heatmapOpacity?: number
  selectedLayer?: LayerKey | null
  selectedLayers?: LayerKey[]
  thresholdMeters?: number
  notifyTag?: string
  enableProximityToRoute?: boolean
  showRoute?: boolean
  destination?: Position | null
  hourlyKey?: string
  onLoad?: () => void
  onUnmount?: () => void
}

type PredictionPoints = BasePredictionPoints & { id?: number }

const containerStyle = { width: "100%", height: "100%" }

const DEFAULT_BOUNDS = {
  north: 35.1,
  south: 34.1,
  west: 136.3,
  east: 137.45,
}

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
    gradient: [], // TrackMapに合わせて空にする
    gamma: 1.0,
    calculateRange: (points: HeatmapPoint[]) => getRange(points, 0.2, 1.0)
  },
  fih: {
    gradient: [
      "rgba(255, 255, 0, 0)", "rgba(255, 255, 0, 1)", "rgba(255, 200, 0, 1)", "rgba(255, 165, 0, 1)",
      "rgba(255, 100, 0, 1)", "rgba(255, 0, 0, 1)", "rgba(200, 0, 0, 1)"
    ],
    gamma: 1.0,
    // TrackMapの calculateRange に合わせる
    calculateRange: (points: HeatmapPoint[]) => getRange(points, 0.7, 0.98)
  }
}

const UnifiedMapView = forwardRef<UnifiedMapViewHandle, UnifiedMapViewProps>(({
  initialCenter,
  isHeatmapLoading,
  restrictionBounds = DEFAULT_BOUNDS,
  vesselPosition = null,
  userPosition = null,
  predictionPoints = [],
  optimalRoute = [],
  heatmapPoints = [],
  heatmapRadiusInMeters = 900,
  heatmapOpacity = 0.7,
  selectedLayer = null,
  selectedLayers = [],
  thresholdMeters = 100,
  enableProximityToRoute = false,
  showRoute = true,
  destination = null,
  onLoad,
  onUnmount,
}, ref) => {

  const [loaded, setLoaded] = useState(false)
  const [heatmapGradient, setHeatmapGradient] = useState<string[]>([])
  const mapRef = useRef<google.maps.Map | null>(null)
  const [heatmapPixelRadius, setHeatmapPixelRadius] = useState(30)

  const [selectedPoint, setSelectedPoint] = useState<PredictionPoints | null>(null)
  const insideRef = useRef(false)


  const mapOptions = useMemo<google.maps.MapOptions>(() => ({
    disableDefaultUI: true,
    styles: fishingMapStyle,
    gestureHandling: "greedy",
    restriction: { latLngBounds: restrictionBounds, strictBounds: false },
  }), [restrictionBounds])

  const [mapCenter, setMapCenter] = useState<Position>(initialCenter)

 const activeLayers = useMemo(() => {
  if (selectedLayer) return [selectedLayer]
  return selectedLayers
}, [selectedLayer, selectedLayers])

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

  useEffect(() => {
    if (window.google?.maps) { setLoaded(true); return }
    const id = setInterval(() => { if (window.google?.maps) { setLoaded(true); clearInterval(id) } }, 100)
    return () => clearInterval(id)
  }, [])

  useImperativeHandle(ref, () => ({
    fitBounds(bounds) {
      if (!mapRef.current) return
      const mapBounds = new window.google.maps.LatLngBounds(
        { lat: bounds.south, lng: bounds.west },
        { lat: bounds.north, lng: bounds.east }
      )
      mapRef.current.fitBounds(mapBounds)
    },
  }))

  const handleZoomChanged = useCallback(() => { 
    const map = mapRef.current
    if (!map) return
    const zoom = map.getZoom()
    if (zoom === undefined) return
    const centerLat = map.getCenter()?.lat() ?? initialCenter.lat
    const metersPerPixel = (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / 2 ** zoom
    setHeatmapPixelRadius(heatmapRadiusInMeters / metersPerPixel)
  }, [heatmapRadiusInMeters, initialCenter.lat])

  // -----------------------------
  // GoogleMap の onLoad / onUnmount を分離定義
  // -----------------------------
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

  useEffect(() => { handleZoomChanged() }, [activeLayers, handleZoomChanged])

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

  const prevPointsHashRef = useRef<string>("")
  const makePointsHash = (pts: PredictionPoints[]) =>
    JSON.stringify(pts.map(p => [p.id ?? null, +p.lat.toFixed(6), +p.lng.toFixed(6), p.weight ?? null]))

  useEffect(() => {
    const newHash = makePointsHash(predictionPoints)
    if (prevPointsHashRef.current && prevPointsHashRef.current !== newHash) {
      setSelectedPoint(null)
      localStorage.removeItem("selectedPoint")
    }
    prevPointsHashRef.current = newHash
  }, [predictionPoints])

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
    if (!loaded || !currentPos || !window.google?.maps?.geometry) return predictionPoints
    const here = new window.google.maps.LatLng(currentPos.lat, currentPos.lng)
    return [...predictionPoints].sort((a, b) => {
      const da = window.google.maps.geometry.spherical.computeDistanceBetween(here, new window.google.maps.LatLng(a.lat, a.lng))
      const db = window.google.maps.geometry.spherical.computeDistanceBetween(here, new window.google.maps.LatLng(b.lat, b.lng))
      return da - db
    })
  }, [loaded, currentPos, predictionPoints])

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
    if (!userPosition || !loaded || !window.google?.maps?.geometry) return
    const here = new window.google.maps.LatLng(userPosition.lat, userPosition.lng)
    let minDist = Infinity
    for (const p of predictionPoints) {
      const to = new window.google.maps.LatLng(p.lat, p.lng)
      minDist = Math.min(minDist, window.google.maps.geometry.spherical.computeDistanceBetween(here, to))
    }
    if (enableProximityToRoute) {
      for (const pos of optimalRoute) {
        const to = new window.google.maps.LatLng(pos.lat, pos.lng)
        minDist = Math.min(minDist, window.google.maps.geometry.spherical.computeDistanceBetween(here, to))
      }
    }
    if (!isFinite(minDist)) return
    const nowInside = minDist <= thresholdMeters
    insideRef.current = nowInside
  }, [userPosition, predictionPoints, optimalRoute, enableProximityToRoute, thresholdMeters, loaded])

  const processedHeatmapDataByLayer =  useMemo(() => {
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

  if (!loaded) return <div className="h-full flex items-center justify-center text-gray-500">地図を読み込んでいます...</div>

  const routePath = showRoute && destination && currentPos ? [currentPos, destination] : []

  return (
    <GoogleMap
  mapContainerStyle={containerStyle}
  center={mapCenter}
  zoom={11}
  options={mapOptions}
  onLoad={onLoadMap}
  onUnmount={onUnmountMap}
  onZoomChanged={handleZoomChanged}
  onIdle={() => {
    const c = mapRef.current?.getCenter()
    if (!c) return
    const lat = c.lat(), lng = c.lng()
    if (Math.abs(lat - mapCenter.lat) > 1e-7 || Math.abs(lng - mapCenter.lng) > 1e-7) {
      setMapCenter({ lat, lng })
    }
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
              const data = processedHeatmapDataByLayer[layer] ?? []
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
    </GoogleMap>
  )
})

UnifiedMapView.displayName = "UnifiedMapView"
export default UnifiedMapView