

import axios, { AxiosError } from "axios";
import apiUrl from "@/utils/apiUrl";


interface ApiError {
    detail: string;
}

// 予測地点のデータ型
export interface PredictionPoints {
  id : number;
  lat: number;
  lng: number;
  weight: number;
}

export type Position = {
  lat: number;
  lng: number;
};

interface OperationResult {
  amount_kg: number;
  start_time: string;
  end_time: string;
}

export interface Group {
  id: number;
  group_name: string;
}


type Opts = { deviceId?: string; groupId?: string };


export const fetchGroups = async (date: string): Promise<Group[]> => {
  try {
    const response = await axios.get(apiUrl('/groups'), {
      params: {
        date: date, 
      },
    });
    return response.data;
  } catch (error) {
    console.error("船団リストの取得エラー:", error);
    return []; 
  }
};

/* ------------- 操業結果（opts対応） ------------- */
export const fetchOperationResult = async (
  date: string,
  token: string,
  opts?: Opts
): Promise<OperationResult> => {
  try {
    const res = await axios.get(apiUrl("/operation-result"), {
      params: {
        date,
        ...(opts?.deviceId ? { device_id: opts.deviceId } : {}),
        ...(opts?.groupId ? { group_id: opts.groupId } : {}),
      },
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.data;
  } catch (err) {
    const axiosError = err as AxiosError<ApiError>;
    throw new Error(
      axiosError.response?.data?.detail || "操業記録の取得に失敗しました"
    );
  }
};

/**
 * 操業状態を取得するAPI関数
 * @param deviceId デバイスID
 * @returns { status: "voyaging" | "idle" | "stopped" }
 */
export const getOperationStatus = async (deviceId: string) => {
    try{
        const response = await axios.get(apiUrl(`/operation_status/${deviceId}`));
        return response.data;
    }catch(error){
        const axiosError = error as AxiosError<ApiError>;
        throw new Error(axiosError.response?.data?.detail || "操業の状態の取得に失敗しました。")
    }
}

/**
 * 予測地点を取得するAPI関数
 * @param deviceId デバイスID
 * @returns 予測地点の配列
 */
export const getPredictionPoints = async (deviceId: string): Promise<PredictionPoints[]> => {
    try{
        const response = await axios.get(apiUrl(`/prediction_points/${deviceId}`));
        return response.data.points || [];
    }catch(error){
        const axiosError = error as AxiosError<ApiError>;
        throw new Error(axiosError.response?.data?.detail || "予測地点の取得に失敗しました。")
    }
}

export const getOptimalRoute = async (deviceId: string, currentPos: { lat: number; lng: number }): Promise<{ lat: number; lng: number }[]> => {
    try {
        // 現在地をクエリパラメータとしてAPIに渡す
        const response = await axios.get(apiUrl(`/prediction_route/${deviceId}`), {
            params: {
                current_lat: currentPos.lat,
                current_lng: currentPos.lng
            }
        });
        return response.data.route || [];
    } catch (error) {
        const axiosError = error as AxiosError<ApiError>;
        throw new Error(axiosError.response?.data?.detail || "最適ルートの取得に失敗しました。");
    }
};

// 船舶の現在位置を取得する関数
export const getVesselPosition = async (device_Id: string): Promise<Position> => {
    try {
        const response = await axios.get(apiUrl('/vessel/position'), {
            params: {
                device_id: device_Id,
            },
        });
        return response.data;
    } catch (error) {
        const axiosError = error as AxiosError<ApiError>;
        throw new Error(axiosError.response?.data?.detail || "船舶の現在位置の取得に失敗しました。");
    }
};
