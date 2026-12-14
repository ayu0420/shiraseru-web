const EARTH_RADIUS_KM = 6371

function haversineDistance(lat1:number, lon1:number, lat2:number, lon2:number):number{
    const toRad = (deg: number) => deg * Math.PI / 180
    const dLat = toRad(lat2 - lat1)
    const dLon = toRad(lon2 - lon1)

    const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) ** 2

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return EARTH_RADIUS_KM * c
}

export function estimateFuelCostFromTrack(
    trackPoints: { latitude: number; longitude: number }[],
    fuelPerKm: number = 1.5
): number {

    // STEP 1: (0, 0) の座標をフィルターで除外する
    const validTrackPoints = trackPoints.filter(
        point => point.latitude !== 0 || point.longitude !== 0
    );

    // 有効な点が2つ未満の場合は移動がないため0を返す
    if (validTrackPoints.length < 2) return 0;

    let totalDistanceKm = 0;
    // STEP 2: フィルター後の配列を使って距離を計算する
    for (let i = 1; i < validTrackPoints.length; i++) {
        const prev = validTrackPoints[i - 1];
        const curr = validTrackPoints[i];
        totalDistanceKm += haversineDistance(
            prev.latitude, prev.longitude,
            curr.latitude, curr.longitude
        );
    }
    
    const totalFuelAmountL = totalDistanceKm * fuelPerKm;
    
    return Math.round(totalFuelAmountL);
}