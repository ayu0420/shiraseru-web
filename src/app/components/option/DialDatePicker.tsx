"use client"

import { useEffect, useMemo, useRef, useState, useCallback } from "react"
import clsx from "clsx"
import {
  BarChart, Bar, CartesianGrid, XAxis, YAxis,
  ResponsiveContainer, ReferenceLine, Cell,
  AreaChart, Area, ReferenceArea,
} from "recharts"
import type { MouseEvent as ReactMouseEvent, TouchEvent as ReactTouchEvent } from "react"

// ================================================================================
// 実APIクライアント（パスはプロジェクトに合わせて調整）
// ================================================================================
import { fetchOperationResult } from "@/app/api/operation"
import { fetchMyTrackData } from "@/app/api/track"
import { estimateFuelCostFromTrack } from "@/app/api/fuel"
// ================================================================================

/** ============================
 *  モックON/OFF（見た目確認用。実運用時は false に）
 *  ============================ */
const USE_MONTHLY_MOCK = false

const EDGE_LABEL_OFFSET_PX = 10 // 端ラベルを内側に寄せるオフセット(px)

/* ===== 定数・型定義 ===== */
const CHART_MARGIN_L = 6
const CHART_MARGIN_R = 6
const MS_PER_DAY     = 86400000
const WINDOW_DAYS    = 2                       // 5日窓（±2日）
const EDGE_PAD_MS    = MS_PER_DAY * 0.5
const LABEL_GUTTER_PX = 28
const Y_MAX_CATCH = 5000   // 漁獲kg
const Y_MAX_FUEL  = 170    // 燃油L

const COLOR_CATCH = "#2563eb"
const COLOR_CATCH_ACTIVE = "#0ea5e9"
const COLOR_FUEL  = "#10b981"
const COLOR_FUEL_ACTIVE  = "#059669"

const MAX_LOOK_DAYS = 180 // ダブルタップ探索の最大日数
const DOUBLE_TAP_MS = 300 // ダブルタップ判定の最大間隔(ms)
const DOUBLE_TAP_PX = 24  // ダブルタップ判定の最大移動距離(px)

const CATCH_OK = (v: number | null | undefined) => (typeof v === "number" && v >= 1)


type OnChangePayload = {
  date: string
  dailyKey: string
  dateObj: Date
  index: number
  startDate: string
  endDate: string
}
type DayRow = { ts:number; catchVal:number|null; fuelVal:number|null }
type CatchRow = { ts:number; catchVal:number|null }
type Props = {
  selectedDate?: string | Date
  onChange?: (p: OnChangePayload) => void
  className?: string
  catchSeries?: Array<{ ts: number | string; value: number }>
  fuelSeries?: Array<{ ts: number | string; value: number }>
  maxDate?: string | Date
  onWindowChange?: (startISO: string, endISO: string) => void
  /** スライダー中心日の変更通知（経路・ヒートマップの取得に使う） */
  /** スライダー中心日の変更通知（経路・ヒートマップの取得に使う） */
  onCenterChange?: (centerISO: string, centerDate: Date) => void
  /** レース防止用：中心日変更をトークン付きで通知（外側で一致確認して古い結果を破棄） */
  onCenterChangeTokenized?: (payload: { iso: string; date: Date; token: number }) => void
}
type CachedData = { catchVal: number | null; fuelVal: number | null }

/* ===== ユーティリティ関数 ===== */
const pad2 = (n:number)=>String(n).padStart(2,"0")
const fmtISO = (d:Date)=>`${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}`
const keyDaily = (d:Date)=>`${d.getUTCFullYear()}${pad2(d.getUTCMonth()+1)}${pad2(d.getUTCDate())}`
const toUTCDateOnly = (d?:string|Date)=>{
  const t = d ? (d instanceof Date ? new Date(d) : new Date(d)) : new Date()
  return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()))
}
const addDays = (b:Date,o:number)=> new Date(b.getTime()+o*MS_PER_DAY)
const diffDays = (a:Date,b:Date)=> Math.round((a.getTime()-b.getTime())/MS_PER_DAY)
const toTs = (x: number | string) => (typeof x === "number" ? x : new Date(x).getTime())

/* ===== 5日窓用 APIデータ取得（キャッシュ＆レース無効化） ===== */
function useChartData(
  xMin: number,
  xMax: number,
  enabled: boolean,
  priorityTs?: number
):  { dayRows: DayRow[]; isLoading: boolean; cache: Map<string, CachedData>; abortAll: () => void } {

  const abortBagRef = useRef<AbortController[]>([])
  const [data, setData] = useState<Map<string, CachedData>>(new Map())
  const [isLoading, setIsLoading] = useState(false)
  const dataCache = useRef<Map<string, CachedData>>(new Map())
  const fetchSeqRef = useRef(0)

  // どこからでも「フェッチ全停止」できるAPI
  const abortAll = useCallback(() => {
    // 以後の反映を無効化（古いリクエスト結果が来ても破棄させる）
    fetchSeqRef.current++;
    // 物理的に中止
    abortBagRef.current.forEach(c => { try { c.abort() } catch {} })
    abortBagRef.current = [];
    // ローディング表示も一旦OFF（次のeffectで必要なら再ONになる）
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (!enabled) return

    // 進行中のフェッチを物理的に中止
    abortBagRef.current.forEach(c => { try { c.abort() } catch {} })
    abortBagRef.current = []

    let cancelled = false
    const mySeq = ++fetchSeqRef.current
    setIsLoading(true)

    const fetchDataForWindow = async () => {
      const token = (typeof window !== "undefined") ? localStorage.getItem("token") : null
      if (!token) {
        if (cancelled || mySeq !== fetchSeqRef.current) return
        setIsLoading(false)
        return
      }

      // 取得対象の構築
      const datesToFetch: Date[] = []
      const datesToSetFromCache: { iso: string, data: CachedData }[] = []
      let currentDate = new Date(xMin)

      while (currentDate.getTime() <= xMax) {
        const iso = fmtISO(currentDate)
        if (dataCache.current.has(iso)) {
          datesToSetFromCache.push({ iso, data: dataCache.current.get(iso)! })
        } else {
          datesToFetch.push(new Date(currentDate))
        }
        currentDate = addDays(currentDate, 1)
      }

      // まずキャッシュ分だけ即描画
      if (!cancelled && mySeq === fetchSeqRef.current && datesToSetFromCache.length > 0) {
        setData(prev => {
          const m = new Map(prev)
          datesToSetFromCache.forEach(({ iso, data }) => m.set(iso, data))
          return m
        })
      }

      if (datesToFetch.length === 0) {
        if (!cancelled && mySeq === fetchSeqRef.current) setIsLoading(false)
        return
      }

      // 中心日（priorityTs）が窓内にあれば先頭に移動（中心日を最優先取得）
      if (typeof priorityTs === "number") {
        const pISO = fmtISO(new Date(priorityTs))
        const idx = datesToFetch.findIndex(d => fmtISO(d) === pISO)
        if (idx >= 0) {
          const [p] = datesToFetch.splice(idx, 1)
          datesToFetch.unshift(p)
        }
      }

      try {
        // 1) まず中心日だけ最優先で取得して即反映
        if (datesToFetch.length > 0) {
          const first = datesToFetch[0]
          const iso = fmtISO(first)
          const c1 = new AbortController()
          abortBagRef.current.push(c1)
          try {
            const [operationResult, individualTrack] = await Promise.all([
              fetchOperationResult(iso, token /* , { signal: c1.signal } */),
              fetchMyTrackData(iso, token /* , { signal: c1.signal } */),
            ])
            if (cancelled || mySeq !== fetchSeqRef.current) return
            const v = {
              catchVal: operationResult?.amount_kg ?? null,
              fuelVal: estimateFuelCostFromTrack(individualTrack),
            }
            setData(prev => {
              const m = new Map(prev)
              m.set(iso, v)
              dataCache.current.set(iso, v)
              return m
            })
          } catch {
            // abort/失敗時はスキップ
          }
        }

        // 2) 同じ5日窓（±2日）の残りだけをまとめて取得（窓外は取らない）
        const rest = datesToFetch.slice(1)
        if (rest.length > 0) {
          const results = await Promise.all(rest.map(async (date) => {
            const dateStr = fmtISO(date)
            const c = new AbortController()
            abortBagRef.current.push(c)
            try {
              const [operationResult, individualTrack] = await Promise.all([
                fetchOperationResult(dateStr, token /* , { signal: c.signal } */),
                fetchMyTrackData(dateStr, token /* , { signal: c.signal } */),
              ])
              return {
                iso: dateStr,
                data: {
                  catchVal: operationResult?.amount_kg ?? null,
                  fuelVal: estimateFuelCostFromTrack(individualTrack),
                }
              }
            } catch {
              return { iso: dateStr, data: { catchVal: null, fuelVal: null } }
            }
          }))

          if (cancelled || mySeq !== fetchSeqRef.current) return
          setData(prev => {
            const m = new Map(prev)
            results.forEach(({ iso, data }) => {
              m.set(iso, data)
              dataCache.current.set(iso, data)
            })
            return m
          })
        }
      } finally {
        if (!cancelled && mySeq === fetchSeqRef.current) setIsLoading(false)
      }
    }

    fetchDataForWindow()

    return () => {
      cancelled = true
      // 進行中のフェッチを物理的に中止
      abortBagRef.current.forEach(c => { try { c.abort() } catch {} })
      // 参照を空にして次のサイクルへ持ち越さない
      abortBagRef.current = []
    }
  }, [xMin, xMax, enabled, priorityTs])

  // 日単位の行データを整形
  const dayRows: DayRow[] = useMemo(() => {
    const rows: DayRow[] = []
    let currentDate = new Date(xMin)
    while (currentDate.getTime() <= xMax) {
      const iso = fmtISO(currentDate)
      const rowData = data.get(iso)
      rows.push({
        ts: currentDate.getTime(),
        catchVal: rowData?.catchVal ?? null,
        fuelVal: rowData?.fuelVal ?? null,
      })
      currentDate = addDays(currentDate, 1)
    }
    return rows
  }, [xMin, xMax, data])

  const cache = dataCache.current
  return { dayRows, isLoading, cache, abortAll }
}


/* ===== 月間漁獲：初回 + 月が変わった時に1回だけ「漁獲量のみ」叩く ===== */
function useMonthlyCatchData(
  monthStartTs: number,
  monthEndTs: number,
  enabledApi: boolean, // true: 月初ロード＆月遷移時に一括取得
  externalCatchSeries?: Array<{ ts:number|string; value:number }>,
  windowCache?: Map<string, CachedData>
) {
  const [rows, setRows] = useState<CatchRow[]>([])
  const [loading, setLoading] = useState(false)

  // 日単位キャッシュ（ISO -> catchVal）
  const monthCacheRef = useRef<Map<string, number|null>>(new Map())
  // この「月」をすでに丸ごと取得済みか（重複フェッチ防止）
  const fetchedMonthsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    let cancelled = false

    const start = new Date(monthStartTs)
    const end   = new Date(monthEndTs)
    const monthKey = (() => {
      const d = new Date(monthStartTs)
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}`
    })()

    const buildSkeleton = () => {
      const m: CatchRow[] = []
      let d = new Date(start)
      while (d.getTime() <= end.getTime()) {
        m.push({ ts: d.getTime(), catchVal: null })
        d = addDays(d, 1)
      }
      return m
    }

    // 1) 外部データが来ている場合はそれを最優先
    if (externalCatchSeries && externalCatchSeries.length > 0) {
      const m = buildSkeleton()
      const map = new Map<string, number>()
      for (const p of externalCatchSeries) {
        const ts = toTs(p.ts)
        const iso = fmtISO(new Date(ts))
        map.set(iso, (map.get(iso) ?? 0) + (typeof p.value === "number" ? p.value : 0))
      }
      for (const r of m) {
        const iso = fmtISO(new Date(r.ts))
        r.catchVal = map.has(iso) ? map.get(iso)! : null
        monthCacheRef.current.set(iso, r.catchVal)
      }
      if (!cancelled) setRows(m)
      return
    }

    // 2) APIを叩かない場合（または既取得月）はキャッシュだけで描画
    const paintFromCaches = () => {
      const base = buildSkeleton()
      for (const r of base) {
        const iso = fmtISO(new Date(r.ts))
        if (windowCache && windowCache.has(iso)) {
          r.catchVal = windowCache.get(iso)!.catchVal
          monthCacheRef.current.set(iso, r.catchVal)
        } else if (monthCacheRef.current.has(iso)) {
          r.catchVal = monthCacheRef.current.get(iso)!
        } else {
          r.catchVal = null
        }
      }
      if (!cancelled) setRows(base)
    }

    if (!enabledApi || fetchedMonthsRef.current.has(monthKey)) {
      paintFromCaches()
      return
    }

    // 3) ★初回ロード or 月遷移 → その月の「漁獲量のみ」を一括取得
    ;(async () => {
      setLoading(true)
      try {
        const token = (typeof window !== "undefined") ? localStorage.getItem("token") : null
        const base = buildSkeleton()

        if (token) {
          await Promise.all(base.map(async r => {
            const iso = fmtISO(new Date(r.ts))
            try {
              const res = await fetchOperationResult(iso, token) // ← catch だけ
              const v = res?.amount_kg ?? null
              monthCacheRef.current.set(iso, v)
            } catch {
              monthCacheRef.current.set(iso, null)
            }
          }))
          fetchedMonthsRef.current.add(monthKey) // この月は取得済みに
        }

        paintFromCaches()
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => { cancelled = true }
  }, [monthStartTs, monthEndTs, enabledApi, externalCatchSeries, windowCache])

  return { rows, loading }
}

/* ===== コンテナ幅の自動計測 ===== */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T|null>(null)
  const [w, setW] = useState(0)
  useEffect(()=>{
    if (!ref.current) return
    const obs = new ResizeObserver(([e])=> setW(Math.round(e.contentRect.width)))
    obs.observe(ref.current)
    return ()=> obs.disconnect()
  },[])
  return { ref, width: w }
}

/* 開閉ボタン */
function ToggleGraphButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5",
        "h-8 min-w-[64px] px-3 text-sm font-bold rounded-full",
        "border border-gray-300 bg-white/70 backdrop-blur text-gray-700",
        "hover:bg-white/80 hover:shadow-sm transition",
        "outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
      )}
      aria-label={open ? "グラフを閉じる" : "グラフを開く"}
      title={open ? "グラフを閉じる" : "グラフを開く"}
    >
      <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden>
        <rect x="2" y="9" width="3" height="7" rx="0.5" className="fill-gray-400" />
        <rect x="7" y="6" width="3" height="10" rx="0.5" className="fill-gray-400" />
        <rect x="12" y="3" width="3" height="13" rx="0.5" className="fill-gray-400" />
        <polyline
          points="2,16 5.5,10.5 10,8 15,5"
          className="fill-none stroke-gray-500"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>グラフ</span>
      <span>{open ? "▼" : "▲"}</span>
    </button>
  )
}

export default function DialDatePicker({
  selectedDate,
  onChange,
  className,
  catchSeries,
  fuelSeries,
  maxDate,
  onWindowChange,
  onCenterChange,
  onCenterChangeTokenized,   // ← 追加
}: Props) {
  const container = useElementWidth<HTMLDivElement>()
  const trackWrap = useElementWidth<HTMLDivElement>()
  const monthWrapRef = useRef<HTMLDivElement|null>(null)

  const compact = (container.width || 0) <= 280
  const monthAreaHeight = compact ? 64 : 96
  const detailBarHeight = compact ? 154 : 194

  const today = toUTCDateOnly()
  const yesterday = addDays(today, -1)

  const now = new Date()
  const shouldAllowToday = now.getHours() >= 17

  const defaultMax = shouldAllowToday ? today : yesterday
  const maxRight = maxDate ? toUTCDateOnly(maxDate) : defaultMax
  const initial = selectedDate ? toUTCDateOnly(selectedDate) : maxRight
  const [picked, setPicked] = useState<Date>(() =>
    initial.getTime() > maxRight.getTime() ? maxRight : initial
  )

  // ===== デバウンス =====
  // 5日窓API取得（重い処理）：数秒静止
  const [debouncedPicked, setDebouncedPicked] = useState<Date>(picked)
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedPicked(picked), 1000)
    return () => clearTimeout(handler)
  }, [picked])

  // 軽量処理（中心日通知など）：200ms
  const [centerDebounced, setCenterDebounced] = useState<Date>(picked)
  useEffect(() => {
    const handler = setTimeout(() => setCenterDebounced(picked), 100)
    return () => clearTimeout(handler)
  }, [picked])

 useEffect(() => {
   // 新しい中心日が確定したのでトークンを進める
   const token = ++centerTokenRef.current
   const iso = fmtISO(centerDebounced)
   onCenterChange?.(iso, centerDebounced) // 互換: 既存のまま
   onCenterChangeTokenized?.({ iso, date: centerDebounced, token }) // 新: トークン付き
}, [centerDebounced, onCenterChange, onCenterChangeTokenized
])

  const [showChart, setShowChart] = useState(false)

  type ActiveMark = { series:"catch"|"fuel"; ts:number; value:number|null } | null
  const [selected, setSelected] = useState<ActiveMark>(null)
  const [hover, setHover] = useState<ActiveMark>(null)

  const catchApiCacheRef = useRef<Map<string, number | null>>(new Map()) // ISO -> catchVal
  const lastTapTimeRef = useRef<number>(0)
  const lastTapXRef = useRef<number>(0)
  const lastTapYRef = useRef<number>(0)
  const centerTokenRef = useRef(0)

  // ★ ダブルタップ探索のキャンセル制御
  const searchSeqRef = useRef(0)

  /* ===== 可視窓（5日） ===== */
  const visualXMin = addDays(picked,-WINDOW_DAYS).getTime()
  const visualXMax = Math.min(addDays(picked, WINDOW_DAYS).getTime(), maxRight.getTime())

  // データ取得用（デバウンス後）
  const dataXMin = addDays(debouncedPicked,-WINDOW_DAYS).getTime()
  const dataXMax = Math.min(addDays(debouncedPicked, WINDOW_DAYS).getTime(), maxRight.getTime())

  useEffect(()=>{
    onWindowChange?.(fmtISO(new Date(dataXMin)), fmtISO(new Date(dataXMax)))
  }, [dataXMin, dataXMax, onWindowChange])

  const isApiFetchEnabled = !catchSeries && !fuelSeries
  const { dayRows: apiDayRows, isLoading, cache: windowCache, abortAll } =
    useChartData(dataXMin, dataXMax, isApiFetchEnabled, debouncedPicked.getTime())

  const dayRows: DayRow[] = useMemo(()=>{
    if (!isApiFetchEnabled) {
      const start = new Date(visualXMin), end = new Date(visualXMax)
      const c = catchSeries ?? []
      const f = fuelSeries ?? []
      const cMap = new Map<string, number>()
      const fMap = new Map<string, number>()
      for (const p of c) {
        const ts = toTs(p.ts)
        if (ts >= start.getTime() && ts <= end.getTime()) cMap.set(fmtISO(new Date(ts)), p.value)
      }
      for (const p of f) {
        const ts = toTs(p.ts)
        if (ts >= start.getTime() && ts <= end.getTime()) fMap.set(fmtISO(new Date(ts)), p.value)
      }
      const rows: DayRow[] = []
      let d = start
      while(d.getTime() <= end.getTime()) {
        const iso = fmtISO(d)
        rows.push({
          ts: d.getTime(),
          catchVal: cMap.has(iso) ? (cMap.get(iso) as number) : null,
          fuelVal:  fMap.has(iso) ? (fMap.get(iso) as number) : null,
        })
        d = addDays(d, 1)
      }
      return rows
    }
    return apiDayRows
  }, [catchSeries, fuelSeries, isApiFetchEnabled, apiDayRows, visualXMin, visualXMax])

  /* ===== 月間漁獲 ===== */
  const monthStart = useMemo(() => {
    const y = picked.getUTCFullYear()
    const m = picked.getUTCMonth()
    return Date.UTC(y, m, 1)
  }, [picked])
  const monthEnd = useMemo(() => {
    const y = picked.getUTCFullYear()
    const m = picked.getUTCMonth()+1
    const endTs = Date.UTC(y, m, 0)
    return Math.min(endTs, maxRight.getTime())
  }, [picked, maxRight])

  // 外部 catchSeries が無ければ「初回 & 月遷移時だけ」月間API（漁獲のみ）を叩く
  const enableMonthlyApi = !catchSeries
  const { rows: monthCatchRows, loading: monthLoading } = useMonthlyCatchData(
    monthStart, monthEnd, enableMonthlyApi, catchSeries, windowCache
  )

  const currentWindowX1 = addDays(picked, -WINDOW_DAYS).getTime()
  const currentWindowX2 = Math.min(addDays(picked,  WINDOW_DAYS).getTime(), monthEnd)

  const indexByTs = useMemo(()=>{
    const m = new Map<number, number>()
    dayRows.forEach((r, i)=> m.set(r.ts, i))
    return m
  }, [dayRows])

  const isZeroOrNullCatch = (ts:number) => {
    const r = dayRows[indexByTs.get(ts) ?? -1]
    return !!r && (r.catchVal == null || r.catchVal === 0)
  }

  const ticks = useMemo(()=>{
    const out:number[] = []
    const d0 = new Date(visualXMin), d1 = new Date(visualXMax)
    const n = Math.max(0, diffDays(d1, d0))
    for (let i=0;i<=n;i++) out.push(addDays(d0, i).getTime())
    return out
  }, [visualXMin, visualXMax])

  const dayPx = useMemo(()=>{
    const base = trackWrap.width > 0 ? (trackWrap.width / (WINDOW_DAYS * 2)) : (compact ? 30 : 36)
    return Math.max(compact ? 22 : 28, Math.min(compact ? 46 : 56, Math.round(base)))
  }, [trackWrap.width, compact])

  const labelStep = useMemo(()=>{
    const w = container.width || 0
    if (w < 240) return 3
    if (w < 360) return 2
    return 1
  }, [container.width])

  const startSel = useRef<Date>(picked)
  const startXRef = useRef<number>(0)
  const lastDaysRef = useRef<number>(0)
  const isDraggingRef = useRef<boolean>(false)
  const clampToMax = (d:Date) => (d.getTime() > maxRight.getTime() ? maxRight : d)

  useEffect(()=>{
    const y = picked.getUTCFullYear(), m = picked.getUTCMonth()+1, d = picked.getUTCDate()
    const startDate = fmtISO(new Date(Date.UTC(y, m-1, 1)))
    const endDate   = fmtISO(new Date(Date.UTC(y, m, 0)))
    onChange?.({
      date: fmtISO(picked),
      dailyKey: keyDaily(picked),
      dateObj: picked,
      index: d-1,
      startDate,
      endDate,
    })
  },[picked, onChange])

  const sliderPadStyle: React.CSSProperties = { paddingLeft: `${CHART_MARGIN_L}px`, paddingRight: `${CHART_MARGIN_R}px` }

  const displayTs = picked.getTime()
  const displayRow = dayRows[indexByTs.get(displayTs) ?? -1] ?? null
  const displayCatchVal = displayRow?.catchVal ?? null
  const displayFuelVal  = displayRow?.fuelVal  ?? null
  const activeSeries = selected?.series ?? hover?.series ?? null

  const shouldShowLabel = (i:number, len:number) => {
    const mid = Math.floor(len/2)
    if (i === 0 || i === mid || i === len-1) return true
    return i % labelStep === 0
  }

  const barSize = useMemo(()=> Math.max(3, Math.min(12, Math.round(dayPx * 0.35))), [dayPx])

  const getCatchFromLocalSources = (iso: string): number | null | undefined => {
    const maybeFromWindow = dayRows.find(r => fmtISO(new Date(r.ts)) === iso)?.catchVal
    if (maybeFromWindow != null) return maybeFromWindow
    const maybeFromMonth = monthCatchRows.find(r => fmtISO(new Date(r.ts)) === iso)?.catchVal
    if (maybeFromMonth != null) return maybeFromMonth
    if (catchApiCacheRef.current.has(iso)) return catchApiCacheRef.current.get(iso)!
    if (windowCache && windowCache.has(iso)) return windowCache.get(iso)!.catchVal
    return undefined
  }

  const fetchCatchOnce = async (iso: string, token: string | null): Promise<number | null> => {
    if (catchApiCacheRef.current.has(iso)) return catchApiCacheRef.current.get(iso)!
    if (!token) { catchApiCacheRef.current.set(iso, null); return null }
    try {
      const res = await fetchOperationResult(iso, token)
      const v = (res?.amount_kg ?? null)
      catchApiCacheRef.current.set(iso, v)
      return v
    } catch {
      catchApiCacheRef.current.set(iso, null)
      return null
    }
  }

  // ★ 検索シーケンスで途中キャンセル可能に
  const findNearestCatchDate = async (dir: "past" | "future"): Promise<Date | null> => {
    const mySearch = ++searchSeqRef.current
    const token = isApiFetchEnabled ? ((typeof window !== "undefined") ? localStorage.getItem("token") : null) : null
    for (let step = 1; step <= MAX_LOOK_DAYS; step++) {
      if (mySearch !== searchSeqRef.current) return null // 中断
      const cand = dir === "past" ? addDays(picked, -step) : addDays(picked, step)
      if (dir === "future" && cand.getTime() > maxRight.getTime()) return null
      const iso = fmtISO(cand)

      const localVal = getCatchFromLocalSources(iso)
      if (localVal !== undefined) {
        if (CATCH_OK(localVal)) return cand
        else continue
      }

      if (isApiFetchEnabled) {
        const v = await fetchCatchOnce(iso, token)
        if (mySearch !== searchSeqRef.current) return null // 中断
        if (CATCH_OK(v)) return cand
      }
    }
    return null
  }

  const dragBandRef = useRef<HTMLDivElement|null>(null)
  const onPointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    abortAll?.()  // ← 動かし始めた瞬間に進行中の取得を止める
    startSel.current = picked
    startXRef.current = e.clientX
    lastDaysRef.current = 0
    isDraggingRef.current = true
  }
  const onPointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (!isDraggingRef.current) return
    const deltaX = e.clientX - startXRef.current
    const days = -Math.round(deltaX / dayPx)
    if (days !== lastDaysRef.current) {
      lastDaysRef.current = days
      const next = clampToMax(addDays(startSel.current, days))
      setPicked(next)
    }
  }
  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch {}
    const deltaX = e.clientX - startXRef.current
    const days = -Math.round(deltaX / dayPx)
    const next = clampToMax(addDays(startSel.current, days))
    setPicked(next)
    isDraggingRef.current = false
  }

  const handleMonthOverlayPointer = (ev: ReactMouseEvent<HTMLDivElement> | ReactTouchEvent<HTMLDivElement>) => {
    const el = monthWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()

    let clientX: number | null = null
    if ("changedTouches" in ev && ev.changedTouches && ev.changedTouches[0]) {
      clientX = ev.changedTouches[0].clientX
    } else if ("clientX" in ev) {
      clientX = (ev as ReactMouseEvent).clientX
    }
    if (typeof clientX !== "number") return

    let x = clientX - rect.left - CHART_MARGIN_L
    const domainW = rect.width - CHART_MARGIN_L - CHART_MARGIN_R
    x = Math.max(0, Math.min(domainW, x))
    const ratio = domainW > 0 ? x / domainW : 0
    const ts = Math.round(monthStart + ratio * (monthEnd - monthStart))

    const d = new Date(ts)
    const snapped = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    setPicked(clampToMax(snapped))
  }

  const handleDoubleActivate = async (clientX: number) => {
    const el = trackWrap.ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const dir: "past" | "future" = clientX < centerX ? "past" : "future"

    // まず現在の取得を全停止＆検索をリセット
    abortAll?.()
    searchSeqRef.current++

    const found = await findNearestCatchDate(dir)

    if (found) {
      setPicked(found)
      setDebouncedPicked(found) // ★確定操作なので即ロード
    } else {
      if (dir === "future") {
        setPicked(maxRight)
        setDebouncedPicked(maxRight) // ★確定操作なので即ロード
      }
    }
  }

  const onDoubleClickSlider: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (isDraggingRef.current) return
    handleDoubleActivate(e.clientX)
  }

  const onTouchEndSlider: React.TouchEventHandler<HTMLDivElement> = (e) => {
    if (isDraggingRef.current) return
    const t = e.changedTouches && e.changedTouches[0]
    if (!t) return
    const now = performance.now()
    const dt = now - lastTapTimeRef.current
    const dx = Math.abs(t.clientX - lastTapXRef.current)
    const dy = Math.abs(t.clientY - lastTapYRef.current)

    if (dt < DOUBLE_TAP_MS && dx < DOUBLE_TAP_PX && dy < DOUBLE_TAP_PX) {
      handleDoubleActivate(t.clientX)
      lastTapTimeRef.current = 0
      return
    }
    lastTapTimeRef.current = now
    lastTapXRef.current = t.clientX
    lastTapYRef.current = t.clientY
  }

  
  return (
    <div ref={container.ref} className={clsx("inline-block max-w-full", className)}>
      <div className="rounded-xl bg-white/60 shadow overflow-hidden" style={{ overscrollBehavior: "contain" }}>

        {/* === 月間漁獲（showChart が true のときだけ表示） === */}
        {showChart && (
          <div className="px-2 pt-2 pb-1">
            <div className="text-xs text-gray-600 mb-1">今月の漁獲</div>
            <div
              ref={monthWrapRef}
              className="relative"
              style={{ height: monthAreaHeight, cursor: "pointer" }}
            >
              {monthLoading && !USE_MONTHLY_MOCK && (
                <div className="absolute inset-0 bg-white/50 flex items-center justify-center z-10">
                  <span className="text-gray-600 animate-pulse">読み込み中...</span>
                </div>
              )}

              {/* クリック／タップを拾うためのオーバーレイ */}
              <div
                className="absolute inset-0 z-10"
                onClick={handleMonthOverlayPointer}
                onTouchEnd={handleMonthOverlayPointer}
              />

              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={monthCatchRows}
                  margin={{ top: 4, right: CHART_MARGIN_R, bottom: 0, left: CHART_MARGIN_L }}
                >
                  <CartesianGrid vertical={false} stroke="#e5e7eb" strokeDasharray="2 3" />

                  {/* 現在の5日窓を帯でハイライト */}
                  <ReferenceArea
                    x1={Math.max(currentWindowX1, monthStart)}
                    x2={Math.min(currentWindowX2, monthEnd)}
                    y1={0} y2={"auto"}
                    ifOverflow="hidden"
                    fill="#bfdbfe" fillOpacity={0.35}
                  />
                  {/* 5日窓の左右境界を点線で強調 */}
                  <ReferenceLine
                    x={Math.max(currentWindowX1, monthStart)}
                    stroke="#0ea5e9" strokeDasharray="3 3" strokeWidth={1}
                  />
                  <ReferenceLine
                    x={Math.min(currentWindowX2, monthEnd)}
                    stroke="#0ea5e9" strokeDasharray="3 3" strokeWidth={1}
                  />

                  {/* 右端（maxRight）と picked の補助線 */}
                  <ReferenceLine x={Math.min(maxRight.getTime(), monthEnd)} stroke="#111827" strokeWidth={2}/>
                  <ReferenceLine x={picked.getTime()} stroke="#0ea5e9" strokeDasharray="4 2" strokeWidth={1.5}/>

                  <XAxis
                    dataKey="ts"
                    type="number"
                    domain={[monthStart, monthEnd]}
                    ticks={monthCatchRows.map(r=>r.ts).filter((_,i)=> (compact ? i%3===0 : i%2===0))}
                    tickFormatter={(ts)=>`${new Date(ts as number).getUTCMonth()+1}/${new Date(ts as number).getUTCDate()}`}
                    tick={{ fontSize: compact ? 10 : 11 }}
                    axisLine={{ stroke: "#e5e7eb" }}
                    height={compact ? 18 : 22}
                  />
                  <Area
                    type="monotone"
                    dataKey="catchVal"
                    stroke={COLOR_CATCH}
                    fill={COLOR_CATCH}
                    fillOpacity={0.25}
                    strokeWidth={1.4}
                    isAnimationActive={false}
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* === インフォバー === */}
        <div className={clsx("px-2 text-gray-900", showChart ? "pt-2 pb-2" : "pt-1 pb-1")}>
          <div className="flex items-center w-full">
            <span className={clsx("font-semibold tabular-nums", showChart ? "text-base" : "text-sm")}>
              {fmtISO(new Date(displayTs))}
            </span>
            <span className="ml-auto">
              <ToggleGraphButton open={showChart} onToggle={()=> setShowChart(v=>!v)} />
            </span>
          </div>

          {showChart && (
            <div className="flex items-center justify-end gap-3 mt-1">
              <span className={clsx(
                "inline-flex items-center gap-1 font-bold whitespace-nowrap text-sm",
                activeSeries==="catch" && "ring-1 ring-sky-400 rounded px-1"
              )}>
                <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLOR_CATCH }} />
                <span>漁獲: {displayCatchVal!=null ? `${displayCatchVal} kg` : "—"}</span>
              </span>
              <span className={clsx(
                "inline-flex items-center gap-1 font-bold whitespace-nowrap text-sm",
                activeSeries==="fuel" && "ring-1 ring-emerald-400 rounded px-1"
              )}>
                <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLOR_FUEL }} />
                <span>燃油: {displayFuelVal!=null ? `${displayFuelVal} L` : "—"}</span>
              </span>
            </div>
          )}
        </div>

        {/* === 詳細（5日）グラフ === */}
        <div className="relative">
          {showChart && (
            <>
              <div className="px-1 relative" style={{ height: detailBarHeight }}>
                {isLoading && (
                  <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
                    <span className="text-gray-600 animate-pulse">データを読み込み中...</span>
                  </div>
                )}
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dayRows}
                    margin={{ top: 8, right: CHART_MARGIN_R, bottom: 0, left: CHART_MARGIN_L }}
                    onMouseLeave={() => setHover(null)}
                    barCategoryGap="40%"
                    barGap={2}
                  >
                    <CartesianGrid vertical horizontal={false} stroke="#e5e7eb" strokeDasharray="2 3" />

                    <YAxis
                      yAxisId="catch"
                      domain={[0, Y_MAX_CATCH]}
                      tick={false}
                      axisLine={false}
                      width={0}
                    />
                    <YAxis
                      yAxisId="fuel"
                      domain={[0, Y_MAX_FUEL]}
                      orientation="right"
                      tick={false}
                      axisLine={false}
                      width={0}
                    />

                    <ReferenceLine x={maxRight.getTime()} stroke="#111827" strokeWidth={3}/>
                    <ReferenceLine x={picked.getTime()}    stroke="#0ea5e9" strokeDasharray="4 2" strokeWidth={2}/>

                    <XAxis
                      dataKey="ts"
                      type="number"
                      domain={[visualXMin - EDGE_PAD_MS, visualXMax + EDGE_PAD_MS]}
                      ticks={ticks.filter((_,i)=> (compact ? i%2===0 : true))}
                      tickFormatter={(ts)=>`${new Date(ts as number).getUTCMonth()+1}/${new Date(ts as number).getUTCDate()}`}
                      tick={{ fontSize: compact ? 11 : 12 }}
                      axisLine={{ stroke: "#e5e7eb" }}
                      height={compact ? 24 : 28}
                    />

                    <Bar dataKey="catchVal" yAxisId="catch" barSize={barSize} isAnimationActive={false}>
                      {dayRows.map((row, idx) => {
                        const active = !!( (selected?.series==="catch" && selected.ts===row.ts) || (hover?.series==="catch" && hover.ts===row.ts) )
                        return (
                          <Cell
                            key={`catch-${idx}`}
                            fill={active ? COLOR_CATCH_ACTIVE : COLOR_CATCH}
                            stroke={active ? "#0f172a" : "none"}
                            strokeWidth={active ? 2 : 0}
                            fillOpacity={active ? 1 : 0.95}
                            style={{ cursor: row.catchVal === null ? 'default' : 'pointer' }}
                            onClick={() => row.catchVal !== null && setSelected({ series:"catch", ts: row.ts, value: row.catchVal })}
                            onMouseEnter={() => row.catchVal !== null && setHover({ series:"catch", ts: row.ts, value: row.catchVal })}
                          />
                        )
                      })}
                    </Bar>

                    <Bar dataKey="fuelVal" yAxisId="fuel" barSize={barSize} isAnimationActive={false}>
                      {dayRows.map((row, idx) => {
                        const active = !!( (selected?.series==="fuel" && selected.ts===row.ts) || (hover?.series==="fuel" && hover.ts===row.ts) )
                        return (
                          <Cell
                            key={`fuel-${idx}`}
                            fill={active ? COLOR_FUEL_ACTIVE : COLOR_FUEL}
                            stroke={active ? "#0f172a" : "none"}
                            strokeWidth={active ? 2 : 0}
                            fillOpacity={active ? 1 : 0.95}
                            style={{ cursor: row.fuelVal === null ? 'default' : 'pointer' }}
                            onClick={() => row.fuelVal !== null && setSelected({ series:"fuel", ts: row.ts, value: row.fuelVal })}
                            onMouseEnter={() => row.fuelVal !== null && setHover({ series:"fuel", ts: row.ts, value: row.fuelVal })}
                          />
                        )
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>

              </div>
              <div className="h-px bg-gray-200/70 mx-2" />
            </>
          )}

          {/* ===== タイムスライダー ===== */}
          <div className={clsx("px-2", showChart ? "pt-3 pb-5" : "pt-2 pb-4")} style={sliderPadStyle}>
            <div
              ref={trackWrap.ref}
              className="relative rounded bg-white/90 backdrop-blur-sm shadow select-none px-3 py-4 min-h-[48px]"
              style={{ touchAction: "none", overscrollBehavior: "contain", WebkitUserSelect: "none", userSelect: "none" }}
            >
              {/* 中央ライン */}
              <div
                className="pointer-events-none absolute left-1/2 top-1 -translate-x-1/2 w-[2px] rounded"
                style={{
                  bottom: `${LABEL_GUTTER_PX + 12}px`,
                  backgroundImage: "repeating-linear-gradient(to bottom, rgba(156,163,175,0.8) 0 2px, transparent 2px 5px)"
                }}
              />
              {/* 目盛り（null/0は赤） */}
              <div className="absolute inset-x-0 pointer-events-none" style={{ top: 0, bottom: LABEL_GUTTER_PX }}>
                <div className="relative h-full">
                  {Array.from({ length: WINDOW_DAYS * 2 + 1 }).map((_, i) => {
                    const raw = addDays(picked, i - WINDOW_DAYS)
                    const ghost = raw.getTime() > maxRight.getTime()
                    const ts = ghost ? maxRight.getTime() : raw.getTime()

                    const len = WINDOW_DAYS * 2 + 1
                    const isFirst = i === 0
                    const isLast  = i === len - 1

                    const leftPct = (i / (WINDOW_DAYS * 2)) * 100

                    const leftCss = isFirst
                      ? `calc(${leftPct}% + ${EDGE_LABEL_OFFSET_PX}px - 1px)`
                      : isLast
                        ? `calc(${leftPct}% - ${EDGE_LABEL_OFFSET_PX}px - 1px)`
                        : `calc(${leftPct}% - 1px)`

                    const isMaxRight = ts === maxRight.getTime()
                    const isPicked   = ts === picked.getTime()
                    const isRed      = !ghost && isZeroOrNullCatch(ts)

                    let color = "rgba(156,163,175,0.5)"
                    if (!ghost) {
                      if (isRed)          color = "#ef4444"
                      else if (isPicked)  color = "#0ea5e9"
                      else if (isMaxRight)color = "#374151"
                      else                color = "#9ca3af"
                    }

                    const height = isPicked ? 16 : isMaxRight ? 12 : 9
                    const widthPx = isPicked ? 3 : 2

                    return (
                      <span key={`tick:${ts}:${i}`} className="absolute top-1/2 -translate-y-1/2" style={{ left: leftCss }}>
                        <span
                          style={{
                            display: "block",
                            width: `${widthPx}px`,
                            height: `${height}px`,
                            background: color,
                            borderRadius: "2px",
                            borderStyle: ghost ? "dashed" : "solid",
                          }}
                        />
                      </span>
                    )
                  })}
                </div>
              </div>

              {/* ドラッグ帯 + ダブルタップ対応 */}
              <div
                ref={dragBandRef}
                className="absolute inset-0 z-50 cursor-grab active:cursor-grabbing"
                aria-label="日付スクラブ"
                style={{ pointerEvents: "auto", touchAction: "none" }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                onPointerLeave={(e)=>{ if (isDraggingRef.current) finishDrag(e as unknown as React.PointerEvent<HTMLDivElement>) }}
                onDoubleClick={onDoubleClickSlider}
                onTouchEnd={onTouchEndSlider}
              />
              {/* ラベル */}
              <div className="absolute inset-x-0" style={{ bottom: 0, height: `${LABEL_GUTTER_PX}px` }}>
                <div className="relative w-full h-full">
                  {Array.from({ length: WINDOW_DAYS * 2 + 1 }).map((_, i) => {
                    const raw   = addDays(picked, i - WINDOW_DAYS)
                    const ghost = raw.getTime() > maxRight.getTime()
                    const ts    = ghost ? maxRight.getTime() : raw.getTime()
                    const len   = WINDOW_DAYS * 2 + 1
                    if (!shouldShowLabel(i, len)) return null

                    const leftPct   = (i / (len - 1)) * 100
                    const isMaxRight = ts === maxRight.getTime()
                    const isPicked   = ts === picked.getTime()
                    const isFirst    = i === 0
                    const isLast     = i === len - 1

                    const leftCss = isFirst
                      ? `calc(${leftPct}% + ${EDGE_LABEL_OFFSET_PX}px)`
                      : isLast
                        ? `calc(${leftPct}% - ${EDGE_LABEL_OFFSET_PX}px)`
                        : `${leftPct}%`

                    const anchorClass = isFirst
                      ? ""
                      : isLast
                        ? "-translate-x-full"
                        : "-translate-x-1/2"

                    const alignClass = isFirst ? "text-left" : isLast ? "text-right" : "text-center"

                    return (
                      <span
                        key={`lb:${ts}:${i}`}
                        className={clsx(
                          "absolute whitespace-nowrap tabular-nums text-[12px] leading-none",
                          anchorClass,
                          alignClass,
                          ghost ? "text-gray-400 italic"
                                : isPicked ? "font-semibold text-sky-600"
                                : isMaxRight ? "text-black font-bold"
                                : "text-gray-600"
                        )}
                        style={{ left: leftCss, bottom: 2 }}
                      >
                        {`${new Date(ts).getUTCMonth() + 1}/${new Date(ts).getUTCDate()}`}
                      </span>
                    )
                  })}
                </div>
              </div>

            </div>
            {!showChart && <div className="h-1" />}
          </div>
        </div>
      </div>
    </div>
  )
}
