import axios, { AxiosError } from "axios"
import apiUrl from "@/utils/apiUrl"

interface WorkLocationPoint {
  latitude: number
  longitude: number
  classes: string 
  datetime: string
  device_id: string;
}

interface ApiError {
  detail: string
}

// 航跡（個人/船）
export const  fetchMyTrackData= async (
  date: string,
  token: string                     // ← 追加
): Promise<WorkLocationPoint[]> => {
  try {
    const response = await axios.get<WorkLocationPoint[]>(apiUrl("/track/me"), {
      params: {
        date,
      },
      headers: {
        Authorization: `Bearer ${token}`, 
      },
    })
    return response.data
  } catch (error) {
    const axiosError = error as AxiosError<ApiError>
    throw new Error(axiosError.response?.data?.detail || "航跡データの取得に失敗しました。")
  }
}

