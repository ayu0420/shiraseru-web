"use client"

import { useRouter } from "next/navigation"
import url from "@/utils/url"

type Mode = "predict" | "record"

type Props = {
  current: Mode
  onChange?: (m: Mode) => void
  predictHref: string
  recordHref: string
  className?: string
  labels?: {
    predict: string
    record: string
  }
}

/**
 * “予測 / 記録” 切替タブ（セグメントコントロール風）
 * - サイズは元のまま維持（container: px-1 py-1 / button: h-8 min-w-[64px]）
 * - 選択中タブの下にスライドするハイライトを表示
 * - ラベルは props.labels で変更可能（デフォルト: { predict: "予測", record: "記録" }）
 */
export default function ModeTabs({
  current,
  onChange,
  predictHref,
  recordHref,
  className,
  labels = { predict: "予測", record: "記録" },
}: Props) {
  const router = useRouter()

  const go = (mode: Mode, href: string) => {
    if (onChange) onChange(mode)
    router.push(url(href))
  }

  // ハイライト位置（container の padding=0.25rem を考慮）
  const thumbLeft =
    current === "predict" ? "0.25rem" : "calc(50% + 0.25rem)"
  // ハイライト幅（左右のpaddingぶんを引いた50%幅）
  const thumbWidth = "calc(50% - 0.5rem)"

  return (
    <div
      role="tablist"
      aria-label="画面切替"
      className={`relative flex items-center rounded-full bg-white/90 backdrop-blur px-1 py-1 shadow border border-slate-200 ${className ?? ""}`}
    >
      {/* スライドする“親指”ハイライト */}
      <div
        aria-hidden
        className="absolute top-1 bottom-1 rounded-full bg-blue-600 shadow-sm transition-all duration-200 ease-out"
        style={{ left: thumbLeft, width: thumbWidth }}
      />

      <button
        role="tab"
        aria-selected={current === "predict"}
        onClick={() => go("predict", predictHref)}
        className={`relative z-10 px-3 h-8 min-w-[64px] text-sm font-bold rounded-full transition
          outline-none focus-visible:ring-2 focus-visible:ring-blue-300
          ${current === "predict" ? "text-white" : "text-slate-700 hover:bg-slate-50 active:bg-slate-100"}`}
      >
        {labels.predict}
      </button>

      <button
        role="tab"
        aria-selected={current === "record"}
        onClick={() => go("record", recordHref)}
        className={`relative z-10 ml-1 px-3 h-8 min-w-[64px] text-sm font-bold rounded-full transition
          outline-none focus-visible:ring-2 focus-visible:ring-blue-300
          ${current === "record" ? "text-white" : "text-slate-700 hover:bg-slate-50 active:bg-slate-100"}`}
      >
        {labels.record}
      </button>
    </div>
  )
}
