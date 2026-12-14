import axios, { AxiosError } from "axios"
import apiUrl from "@/utils/apiUrl"

interface PhotoResponse {
  device_id: string
  path: string
  datetime: string
}

interface ApiError { detail: string }

export const NearestPhoto = async (
  datetime: string,
  token: string,
  device_id: string
): Promise<PhotoResponse | null> => {
  try {
    const res = await axios.get(apiUrl("/photos/nearest"), {
      params: {
        datetime_str: datetime,
        device_id: device_id,
      },
      headers: { Authorization: `Bearer ${token}` },
    })
    return res.data
  } catch (err) {
    const axiosError = err as AxiosError<ApiError>
    if (axiosError.response?.status === 404) return null
    throw new Error(axiosError.response?.data?.detail || "写真の取得に失敗しました")
  }
}

