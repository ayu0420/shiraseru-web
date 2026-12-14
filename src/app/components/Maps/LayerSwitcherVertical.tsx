"use client"

import React, { useCallback } from "react"
import { useMemo } from "react"

export type LayerKey = "sst" | "chl" | "fih"

type Props = {
  /** 複数選択（空配列＝未選択） */
  value: LayerKey[]
  onChange: (ks: LayerKey[]) => void
  className?: string
}

const LABEL: Record<LayerKey, string> = {
  sst: "水温",
  chl: "クロロ",
  fih: "漁獲",
}

const THEME: Record<LayerKey, { bg: string; hover: string; text: string }> = {
  sst:   { bg: "bg-cyan-600",    hover: "hover:bg-cyan-100", text: "text-white" },
  chl:   { bg: "bg-cyan-600",    hover: "hover:bg-cyan-100", text: "text-white" },
  fih:   { bg: "bg-cyan-600",    hover: "hover:bg-cyan-100", text: "text-white" },
}

const ORDER: LayerKey[] = ["sst", "chl", "fih"]

export default function LayerSwitcher({ value, onChange, className }: Props) {
  const selected = useMemo(() => value ?? [], [value])

  const setSelected = useCallback(
    (next: LayerKey[] | ((prev: LayerKey[]) => LayerKey[])) => {
      const out = typeof next === "function" ? next(selected) : next
      const uniq = Array.from(new Set(out))
      onChange(ORDER.filter(k => uniq.includes(k)))
    },
    [selected, onChange]
  )

  // ★ 元の仕様：fih は単独、sst/chl は複数可（ただし fih と排他）
  const toggle = useCallback(
    (k: LayerKey) => {
      setSelected((prev) => {
        const isActive = prev.includes(k)

        if (k === "fih") {
          // fih を選んだら sst / chl を解除（fih 単独に）
          return isActive ? prev.filter((x) => x !== "fih") : ["fih"]
        } else {
          // sst / chl を選んだら fih を解除（sst/chl は複数同時可）
          if (isActive) {
            return prev.filter((x) => x !== k)
          } else {
            return [...prev.filter((x) => x !== "fih"), k]
          }
        }
      })
    },
    [setSelected]
  )

  const wrapperBase =
    "pointer-events-auto flex flex-col gap-3 p-2 rounded-2xl bg-white/80 backdrop-blur-md shadow border border-gray-200"
  const wrapper = className ? `${wrapperBase} ${className}` : wrapperBase

  return (
    <div className={wrapper} role="group" aria-label="ヒートマップレイヤ（複数）">
      {ORDER.map((k) => {
        const active = selected.includes(k)
        const t = THEME[k]

        return (
          <button
            key={k}
            type="button"
            role="checkbox"
            aria-checked={active}
            onClick={() => toggle(k)}
            className={[
              "relative w-16 h-12 rounded-md select-none", // ← 丸→角丸に
              "flex items-center justify-center",
              "text-[15px] font-medium",
              "outline-none focus:outline-none",
              "transition-colors duration-150 shadow-sm",
              active
                ? `${t.bg} ${t.text} shadow-md`
                : "bg-white text-gray-800 border border-gray-300 " + t.hover,
            ].join(" ")}
            style={{ touchAction: "manipulation" }}
            title={LABEL[k]}
          >
            <span className="pointer-events-none">{LABEL[k]}</span>
          </button>
        )
      })}
    </div>
  )
}
