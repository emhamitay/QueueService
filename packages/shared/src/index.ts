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

// The whole request body is treated as the payload and relayed to the target
// URL as-is. Providers send raw JSON, so we don't require a wrapper field.
export type WebhookIngestRequest = unknown;

export type WebhookIngestResponse = {
  id: string;
  status: "queued" | "delivered" | "error";
  message: string;
};

// ============================================================================
// Event Log (Append-only audit history)
// ============================================================================

// What kind of event a log row records.
//  - incoming: a webhook arrived on /api/hook (optionally carries the payload)
//  - delivery: a delivery attempt outcome (delivered / failed / queued)
//  - error:    an unexpected server error
export type EventLogType = "incoming" | "delivery" | "error";

export type EventLogLevel = "info" | "warn" | "error";

// Status of a delivery-type entry.
export type DeliveryLogStatus = "delivered" | "failed" | "queued";

export type EventLogEntry = {
  id: string;
  type: EventLogType;
  level: EventLogLevel;
  eventId?: string; // The queue item / webhook id this entry refers to
  status?: DeliveryLogStatus; // For delivery-type entries
  message?: string; // Human-readable detail (incoming / error entries)
  targetUrl?: string;
  statusCode?: number;
  error?: string;
  attempt?: number; // Attempt number (1-based) for delivery entries
  source?: string; // Client IP / origin for incoming entries
  payload?: unknown; // Stored on incoming entries when LOG_PAYLOADS is enabled
  createdAt: number;
};

export type EventLogResponse = {
  items: EventLogEntry[];
  total: number;
};

export type ClearLogsResponse = {
  cleared: number;
  message: string;
};

// ============================================================================
// Admin Action Responses
// ============================================================================

export type RetryNowResponse = {
  success: boolean;
  message: string;
};

export type RetryAllResponse = {
  processed: number;
  delivered: number;
  failed: number;
  message: string;
};

// Status of "all" clears every queue item regardless of status.
export type ClearQueueStatus = "pending" | "delivered" | "failed" | "all";

export type ClearQueueResponse = {
  cleared: number;
  message: string;
};
