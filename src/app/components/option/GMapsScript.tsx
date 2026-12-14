"use client"
import Script from "next/script"

export default function GMapsScript() {
  return (
    <Script
      id="gmaps"
      src={`https://maps.googleapis.com/maps/api/js?key=${process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}&libraries=visualization,places,geometry&language=ja&region=JP&v=weekly`}
      strategy="afterInteractive"
      onLoad={() => console.log("[gmaps] loaded", window.google?.maps?.version)}
      onError={(e) => console.error("[gmaps] failed", e)}
    />
  )
}