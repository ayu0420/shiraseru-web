import { TrackPoint } from "@/types/track"

export function formatOperationTimeRange(trackPoints:TrackPoint[]):string | null {
    if (trackPoints.length ===0) return null

    const start =new Date(trackPoints[0].datetime)
    const end =new Date(trackPoints[trackPoints.length -1].datetime)

    const formatTime = (date:Date): string =>
        `${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2, '0')}`

    return `${formatTime(start)} ~ ${formatTime(end)}`
}