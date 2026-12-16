/**
 * httpClient.ts
 *
 * Axios instance dung chung toan app theo Memory Token Pattern:
 *   - accessToken: luu trong tokenStore (bo nho RAM), gui qua Authorization header
 *   - refreshToken: luu trong httpOnly cookie (browser tu gui, JS khong doc duoc)
 *
 * Khi nhan 401:
 *   1. Goi POST /api/auth/refresh-token (refreshToken cookie tu dong duoc gui)
 *   2. Backend tra ve accessToken moi trong body JSON
 *   3. Luu vao tokenStore, retry request goc
 */
import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { tokenStore } from "./tokenStore";
import { emitMaintenanceFrom503 } from "./maintenance";

declare module "axios" {
    export interface AxiosRequestConfig {
        skipAuthRedirect?: boolean;
    }
}

const REFRESH_URL = "/api/auth/refresh-token";
const LOGIN_PAGE  = "/login";

export const PUBLIC_ROUTES = [
    "/",
    "/landing",
    "/login",
    "/register",
    "/forgot-password",
    "/verify-otp",
    "/reset-password",
] as const;

export function isPublicRoute(pathname?: string): boolean {
    const rawPath =
        pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    const normalized = !rawPath || rawPath === "/" ? "/" : rawPath.replace(/\/+$/, "");
    return (PUBLIC_ROUTES as readonly string[]).includes(normalized);
}
const PUBLIC_AUTH_URLS = [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/verify-email",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/auth/resend-otp",
    "/api/auth/verify-otp",
    REFRESH_URL,
];

const RAW_TECHNICAL_ERROR_PATTERN =
    /^(Request failed with status code \d+|Network Error|timeout of \d+ms exceeded)/i;

const FRIENDLY_STATUS_MESSAGES: Record<number, string> = {
    400: "Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.",
    401: "Phiên đăng nhập đã hết hạn hoặc thông tin xác thực chưa đúng. Vui lòng thử lại.",
    403: "Bạn không có quyền thực hiện thao tác này.",
    404: "Không tìm thấy dữ liệu hoặc tính năng được yêu cầu.",
    408: "Yêu cầu xử lý quá lâu. Vui lòng thử lại.",
    409: "Dữ liệu bị trùng lặp hoặc đã tồn tại. Vui lòng kiểm tra lại.",
    413: "Dung lượng dữ liệu tải lên vượt quá giới hạn cho phép.",
    422: "Dữ liệu nhập vào chưa đúng định dạng. Vui lòng kiểm tra lại.",
    429: "Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.",
    500: "Hệ thống đang gặp sự cố tạm thời hoặc chưa phản hồi. Vui lòng thử lại sau ít phút.",
    502: "Máy chủ đang tạm thời gián đoạn. Vui lòng thử lại sau ít phút.",
    503: "Máy chủ đang bận hoặc bảo trì. Vui lòng thử lại sau ít phút.",
    504: "Máy chủ phản hồi quá lâu. Vui lòng thử lại sau ít phút.",
};

/**
 * Chuyển đổi lỗi kỹ thuật (Axios / HTTP code) sang thông báo tiếng Việt thân thiện,
 * ưu tiên thông điệp nghiệp vụ mà backend trả về.
 */
export function getFriendlyHttpErrorMessage(
    error: unknown,
    fallback = "Đã xảy ra lỗi không mong muốn. Vui lòng thử lại."
): string {
    const axiosErr = error as AxiosError<{ message?: string; error?: string }> | undefined;
    const serverMessage =
        axiosErr?.response?.data?.message || axiosErr?.response?.data?.error;

    if (
        typeof serverMessage === "string" &&
        serverMessage.trim() &&
        !RAW_TECHNICAL_ERROR_PATTERN.test(serverMessage.trim())
    ) {
        return serverMessage.trim();
    }

    const rawMessage = typeof axiosErr?.message === "string" ? axiosErr.message.trim() : "";

    if (!axiosErr?.response) {
        if (axiosErr?.code === "ECONNABORTED" || /timeout/i.test(rawMessage)) {
            return "Kết nối tới máy chủ bị quá thời gian. Vui lòng thử lại sau.";
        }
        return "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau.";
    }

    const status = axiosErr.response.status;
    if (FRIENDLY_STATUS_MESSAGES[status]) {
        return FRIENDLY_STATUS_MESSAGES[status];
    }
    if (status >= 500) {
        return "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau ít phút.";
    }
    if (rawMessage && !RAW_TECHNICAL_ERROR_PATTERN.test(rawMessage)) {
        return rawMessage;
    }
    return fallback;
}

// Chi goi refresh 1 lan du nhieu request cung fail
let isRefreshing = false;
let pendingQueue: Array<{
    resolve: (value?: unknown) => void;
    reject:  (reason?: unknown) => void;
}> = [];

function processQueue(error: unknown) {
    pendingQueue.forEach(({ resolve, reject }) => {
        if (error) reject(error);
        else resolve();
    });
    pendingQueue = [];
}

const httpClient = axios.create({
    baseURL: "",
    withCredentials: true,   // can thiet de gui refreshToken cookie
    headers: { "Content-Type": "application/json" },
});

// --- Request interceptor: tu dong gan Authorization header ---
httpClient.interceptors.request.use((config) => {
    const token = tokenStore.getToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// --- Response interceptor: tự động xử lý 503 bảo trì & refresh khi nhận 401 ---
httpClient.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
        if (error.response?.status === 503) {
            const payload = error.response.data as Record<string, any> | undefined;
            if (payload?.maintenance) {
                emitMaintenanceFrom503(payload);
                const friendlyMsg = "Hệ thống đang tạm bảo trì nâng cấp, vui lòng chờ trong giây lát.";
                payload.message = friendlyMsg;
                error.message = friendlyMsg;
                return Promise.reject(error);
            }
        }

        const originalRequest = error.config as (InternalAxiosRequestConfig & {
            _retry?: boolean;
            skipAuthRedirect?: boolean;
        }) | undefined;
        const requestUrl = originalRequest?.url ?? "";
        const isPublicAuthRequest = PUBLIC_AUTH_URLS.some((u) => requestUrl.includes(u));

        if (
            error.response?.status !== 401 ||
            !originalRequest ||
            originalRequest._retry ||
            isPublicAuthRequest
        ) {
            error.message = getFriendlyHttpErrorMessage(error);
            return Promise.reject(error);
        }

        if (isRefreshing) {
            return new Promise((resolve, reject) => {
                pendingQueue.push({ resolve, reject });
            })
                .then(() => httpClient(originalRequest))
                .catch((err) => Promise.reject(err));
        }

        originalRequest._retry = true;
        isRefreshing = true;

        try {
            // refreshToken cookie tu dong duoc gui boi browser
            const res = await axios.post<{ accessToken?: string; token?: string }>(
                REFRESH_URL,
                {},
                { withCredentials: true }
            );

            // Backend tra ve accessToken trong body
            const newToken = res.data?.accessToken || res.data?.token;
            if (newToken) {
                tokenStore.setToken(newToken);
            }

            processQueue(null);
            return httpClient(originalRequest);
        } catch (refreshError) {
            if (refreshError instanceof Error) {
                refreshError.message = getFriendlyHttpErrorMessage(
                    refreshError,
                    "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
                );
            }
            processQueue(refreshError);
            tokenStore.clear();

            const shouldRedirectToLogin =
                !originalRequest.skipAuthRedirect &&
                typeof window !== "undefined" &&
                !isPublicRoute(window.location.pathname);

            if (shouldRedirectToLogin) {
                window.location.href = LOGIN_PAGE;
            }
            return Promise.reject(refreshError);
        } finally {
            isRefreshing = false;
        }
    }
);

export default httpClient;
