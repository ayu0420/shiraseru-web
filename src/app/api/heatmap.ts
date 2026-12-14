import axios, { AxiosError } from "axios";
import apiUrl from "@/utils/apiUrl";

// FastAPIが返すエラーレスポンスの型（必要に応じて定義）
interface ApiError {
  detail: string;
}

// ヒートマップポイントの型定義
export type HeatmapPoint = {
  latitude: number;
  longitude: number;
  value: number | null;
};

function mapLayerToType(layer: "sst" | "chl" | "fih"): string {
  if (layer === "chl") return "chl";
  if (layer === "fih") return "fih";
  return "sst";
}

/**
 * ヒートマップ用の点群データ取得
 * - FastAPIエンドポイントを呼び出します
 * - 例: GET /heatmap-data?type=chl&date=2025-04-13
 */
export async function fetchHeatmapPoints(params: {
  layer: "sst" | "chl" | "fih";
  date: string; // "YYYY-MM-DD"形式
  deviceId?: string
}): Promise<HeatmapPoint[]> {
  const type = mapLayerToType(params.layer);

  try {
    // axios.getの第2引数でクエリパラメータを指定
    const response = await axios.get<HeatmapPoint[]>(apiUrl("/heatmap-data"), {
      params: {
        type: type,
        date: params.date,

        //必要なときだけdeviceid取得
        ...(params.deviceId ? { device_id: params.deviceId } : {}),
      },
    });
    // 成功した場合、レスポンスの.dataプロパティを返す
    return response.data;
  } catch (error) {
    // axiosのエラーかどうかを判定
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<ApiError>;
      
      // 404エラーの場合はデータなしとして空配列を返す
      if (axiosError.response?.status === 404) {
        console.warn("指定されたヒートマップデータが見つかりません。");
        return [];
      }
      
      // その他のAPIエラーの場合は、サーバーからのエラーメッセージをスロー
      throw new Error(axiosError.response?.data?.detail || "ヒートマップデータの取得に失敗しました。");
    }
    
    // ネットワークエラーなど、axios以外の予期せぬエラー
    throw new Error("予期せぬエラーが発生しました。");
  }
}