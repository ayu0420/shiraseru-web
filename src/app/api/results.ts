import axios from "axios";
import apiUrl from "@/utils/apiUrl";

// APIからのレスポンスの型定義
export interface OperationResult {
    id: number;
    device_id: string;
    amount_kg: number;
    start_time: string; // ISO 8601 形式の文字列
    end_time: string;
}

export interface TrackPoint {
    latitude: number;
    longitude: number;
    timestamp: string;
}


export const getDailyOperations = async (
    deviceId: string,
    startDate: string,
    endDate: string
): Promise<OperationResult[]> => {
    try {
    
    const response = await axios.get(apiUrl("/results/catch/{device_id}"), {
        params: { deviceId, startDate, endDate },
    });
    return response.data;
    } catch (error) {
    // エラーハンドリングは既存の実装に合わせる
    console.error("操業データの取得に失敗しました", error);
    throw error;
    }
};

