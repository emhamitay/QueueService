/**
 * API Client for Queue Service Backend
 * Handles all HTTP communication with proper auth and error handling
 */

import type {
  ApiResponse,
  LoginRequest,
  LoginResponse,
  VerifyTokenResponse,
  RelaySettings,
  UpdateRelaySettingsRequest,
  QueueListResponse,
  QueueItemDetailResponse,
  RetryAllResponse,
  ClearQueueResponse,
  ClearQueueStatus,
  EventLogResponse,
  EventLogType,
  DeliveryLogStatus,
  ClearLogsResponse,
} from "@queue/shared";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";
const TOKEN_KEY = "queue-service-token";

export function getQueueHookUrl(): string {
  try {
    return new URL("/api/hook", API_BASE_URL).toString();
  } catch {
    return `${API_BASE_URL.replace(/\/$/, "")}/api/hook`;
  }
}

class ApiClient {
  private token: string | null = null;

  constructor() {
    this.token = localStorage.getItem(TOKEN_KEY);
  }

  /**
   * Generic request handler with auth and error handling
   */
  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = `${API_BASE_URL}${path}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });

      // Handle non-JSON responses
      const contentType = response.headers.get("content-type");
      let data: unknown;

      if (contentType?.includes("application/json")) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      if (!response.ok) {
        throw new ApiError(
          response.status,
          (data as any)?.error || "Request failed",
          (data as any)?.code || "UNKNOWN_ERROR"
        );
      }

      // Extract data from ApiResponse envelope
      if (data && typeof data === "object" && "data" in data) {
        return (data as ApiResponse<T>).data;
      }

      return data as T;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(
        0,
        error instanceof Error ? error.message : "Network error",
        "NETWORK_ERROR"
      );
    }
  }

  /**
   * Set auth token and persist to localStorage
   */
  setToken(token: string) {
    this.token = token;
    localStorage.setItem(TOKEN_KEY, token);
  }

  /**
   * Clear auth token
   */
  clearToken() {
    this.token = null;
    localStorage.removeItem(TOKEN_KEY);
  }

  /**
   * Check if authenticated
   */
  isAuthenticated(): boolean {
    return this.token !== null;
  }

  // ========================================================================
  // Authentication API
  // ========================================================================

  async login(request: LoginRequest): Promise<LoginResponse> {
    const response = await this.request<LoginResponse>("POST", "/auth/login", request);
    if (response.token) {
      this.setToken(response.token);
    }
    return response;
  }

  async verifyToken(): Promise<VerifyTokenResponse> {
    return this.request<VerifyTokenResponse>("GET", "/auth/verify");
  }

  async logout() {
    this.clearToken();
  }

  // ========================================================================
  // Admin Settings API
  // ========================================================================

  async getSettings(): Promise<RelaySettings> {
    return this.request<RelaySettings>("GET", "/admin/settings");
  }

  async updateSettings(request: UpdateRelaySettingsRequest): Promise<RelaySettings> {
    return this.request<RelaySettings>("POST", "/admin/settings", request);
  }

  // ========================================================================
  // Queue API
  // ========================================================================

  async getQueue(limit = 50, offset = 0): Promise<QueueListResponse> {
    return this.request<QueueListResponse>(
      "GET",
      `/admin/queue?limit=${limit}&offset=${offset}`
    );
  }

  async getQueueItem(id: string): Promise<QueueItemDetailResponse> {
    return this.request<QueueItemDetailResponse>("GET", `/admin/queue/${id}`);
  }

  async retryQueueItem(id: string) {
    return this.request("POST", `/admin/queue/${id}/retry`);
  }

  async retryAllQueue(): Promise<RetryAllResponse> {
    return this.request<RetryAllResponse>("POST", "/admin/queue/retry-all");
  }

  async clearQueue(status: ClearQueueStatus = "failed"): Promise<ClearQueueResponse> {
    return this.request<ClearQueueResponse>(
      "POST",
      `/admin/queue/clear?status=${status}`
    );
  }

  // ========================================================================
  // Event Log API
  // ========================================================================

  async getLogs(
    options: {
      limit?: number;
      offset?: number;
      type?: EventLogType;
      status?: DeliveryLogStatus;
    } = {}
  ): Promise<EventLogResponse> {
    const { limit = 100, offset = 0, type, status } = options;
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (type) params.set("type", type);
    if (status) params.set("status", status);
    return this.request<EventLogResponse>("GET", `/admin/logs?${params.toString()}`);
  }

  async clearLogs(type?: EventLogType): Promise<ClearLogsResponse> {
    const query = type ? `?type=${type}` : "";
    return this.request<ClearLogsResponse>("POST", `/admin/logs/clear${query}`);
  }

  // ========================================================================
  // Health Check
  // ========================================================================

  async health() {
    return this.request("GET", "/health");
  }
}

/**
 * API Error class for structured error handling
 */
export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code: string = "UNKNOWN_ERROR") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export const apiClient = new ApiClient();
