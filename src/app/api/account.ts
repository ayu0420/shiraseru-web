// lib/api/auth.ts
import axios, { AxiosError } from "axios";
import apiUrl from "@/utils/apiUrl";


// サーバーから返るエラー型
interface ApiError {
    detail: string;
}

// ログインAPI関数
export const loginUser = async (email: string, password: string) => {
    const body = { email, password };
    
    try {
    const response = await axios.post(apiUrl("/users/login"), body);
    return response;

    }catch (error) {
    const axiosError = error as AxiosError<ApiError>;
    throw new Error(axiosError.response?.data?.detail || "ログインに失敗しました。");
    }
};

export async function registerUser(payload: {
    group_name: string;
    name:  string;   
    fleet_types: string;    
    device_id: string;
    email: string;
    password: string;
}) {
    const res = await fetch(process.env.NEXT_PUBLIC_SHIRASERU_API_URL + "/users/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.detail ?? "登録に失敗しました");
    }
    
    return res.json();
}