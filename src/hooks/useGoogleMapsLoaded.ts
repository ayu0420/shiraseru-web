"use client"
import { useEffect, useState } from "react"

export default function useGoogleMapsLoaded(timeoutMs = 30000) {
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (window.google?.maps) { setLoaded(true); return }

    let elapsed = 0
    const step = 100
    const timer = setInterval(() => {
      if (window.google?.maps) { setLoaded(true); clearInterval(timer) }
      else if ((elapsed += step) >= timeoutMs) { clearInterval(timer) }
    }, step)
    return () => clearInterval(timer)
  }, [timeoutMs])

  return loaded
}