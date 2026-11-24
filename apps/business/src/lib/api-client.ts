export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  code?: string;
  message?: string;
  error?: string;
  statusCode?: number;
}

export function getBaseUrl(): string {
  // Server-side (inside Docker container or Node environment)
  if (typeof window === "undefined") {
    return (
      process.env.INTERNAL_API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://localhost:5001/api"
    );
  }
  // Client-side (user's web browser on host machine)
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";
}

export class ApiError extends Error {
  statusCode: number;
  data?: unknown;
  code?: string;

  constructor(message: string, statusCode: number = 500, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.data = data;
    if (data && typeof data === "object" && "code" in data && typeof data.code === "string") this.code = data.code;
  }
}

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
}

export async function apiRequest<T = unknown>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<ApiResponse<T>> {
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  // Explicitly identify portal context to prevent cookie collision on localhost
  headers.set("x-portal", "business");

  // Timeout guard to prevent infinite unresolved loaders
  const controller = new AbortController();
  const {timeoutMs = 8000, signal, ...requestOptions} = options;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...requestOptions,
      headers,
      signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      credentials: "include", // Send & receive HTTP-only session cookies
    });

    const data = (await res.json().catch(() => ({}))) as ApiResponse<T>;

    if (!res.ok || data?.success !== true) {
      if (res.status >= 500 || res.ok) {
        const code = typeof data?.code === "string" ? data.code : undefined;
        throw new ApiError("We couldn't complete your request. Please try again.", res.ok ? 502 : res.status, {code});
      }
      throw new ApiError(
        data?.message || data?.error || "The request could not be completed.",
        res.status,
        data
      );
    }

    return data;
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (signal?.aborted) throw error;
    if (controller.signal.aborted) {
      throw new ApiError(
        "The request took too long. Please try again.",
        408
      );
    }
    throw new ApiError("Could not reach Goods Keeping. Check your connection and try again.", 0);
  } finally {
    clearTimeout(timeoutId);
  }
}

export const apiClient = {
  get: <T = unknown>(endpoint: string, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, { ...options, method: "GET" }),

  post: <T = unknown>(endpoint: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),

  put: <T = unknown>(endpoint: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    }),

  patch: <T = unknown>(endpoint: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T = unknown>(endpoint: string, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, { ...options, method: "DELETE" }),
};
