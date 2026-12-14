import axios, { AxiosError } from "axios";
import apiUrl from "@/utils/apiUrl";

interface SubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

// エラーレスポンスの型
interface ApiError {
  detail: string;
}

export const postSubscription = async (subscriptionData: SubscriptionPayload, token: string) => {
  try {
    const response = await axios.post(
      apiUrl("/subscribe"), 
      subscriptionData,
      { 
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    return response.data;
  } catch (error) {
    const axiosError = error as AxiosError<ApiError>;
    throw new Error(
      axiosError.response?.data?.detail || "購読情報の送信に失敗しました。"
    );
  }
};