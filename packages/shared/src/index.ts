// ============================================================================
// Shared Types Between Frontend and Backend
// ============================================================================

// API Response Envelope
export type ApiResponse<T> = {
  data: T;
  error?: string;
  timestamp?: number;
};

export type ApiErrorResponse = {
  error: string;
  code?: string;
  details?: Record<string, unknown>;
  timestamp?: number;
};

// ============================================================================
// Authentication & Authorization
// ============================================================================

export type LoginRequest = {
  username: string;
  password: string;
};

export type LoginResponse = {
  token: string;
  expiresIn: number;
  user: AdminUser;
};

export type AdminUser = {
  id: string;
  username: string;
  role: "admin";
};

export type VerifyTokenResponse = {
  valid: boolean;
  user?: AdminUser;
};

// ============================================================================
// Relay Settings (Admin Configuration)
// ============================================================================

export type RelaySettings = {
  id: string;
  targetUrl: string;
  extraParams: Record<string, unknown>;
  headers: Record<string, string>;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
};

export type UpdateRelaySettingsRequest = {
  targetUrl?: string;
  extraParams?: Record<string, unknown>;
  headers?: Record<string, string>;
  enabled?: boolean;
};

// ============================================================================
// Queue Item (Webhook Event)
// ============================================================================

export type QueueItemStatus = "pending" | "delivered" | "failed";

export type QueueItem = {
  id: string;
  payload: unknown; // The incoming webhook JSON
  status: QueueItemStatus;
  targetUrl: string;
  attemptCount: number;
  maxRetries: number;
  nextAttemptAt: number; // Unix timestamp in ms
  lastAttemptAt?: number;
  lastError?: string;
  createdAt: number;
};

export type QueueListResponse = {
  items: QueueItem[];
  total: number;
  pending: number;
  delivered: number;
  failed: number;
};

export type QueueItemDetailResponse = {
  item: QueueItem;
  payloadPreview: string; // Stringified JSON for display
};

// ============================================================================
// Webhook Hook Request (Incoming from Facebook/Google etc.)
// ============================================================================

export type WebhookIngestRequest = {
  payload: unknown; // Will be relayed to target URL
};

export type WebhookIngestResponse = {
  id: string;
  status: "queued" | "delivered" | "error";
  message: string;
};

// ============================================================================
// Admin Action Responses
// ============================================================================

export type RetryNowResponse = {
  success: boolean;
  message: string;
};

export type ClearQueueResponse = {
  cleared: number;
  message: string;
};
