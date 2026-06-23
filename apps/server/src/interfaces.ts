/**
 * Domain Interfaces and Types
 * Defines contracts for services and repositories
 */

import type { QueueItem, RelaySettings } from "@queue/shared";

// ============================================================================
// Service Interfaces
// ============================================================================

/**
 * Repository for relay settings persistence
 */
export interface IRelaySettingsRepository {
  get(): RelaySettings | null;
  set(settings: {
    targetUrl: string;
    extraParams: Record<string, unknown>;
    headers: Record<string, string>;
    enabled: boolean;
  }): RelaySettings;
}

/**
 * Repository for queue items persistence
 */
export interface IQueueRepository {
  insert(event: {
    id: string;
    payload: unknown;
    targetUrl: string;
    maxRetries: number;
    nextAttemptAt: number;
  }): void;

  get(id: string): QueueItem | null;

  getPending(): QueueItem[];

  list(limit: number, offset: number): QueueItem[];

  countByStatus(): Record<string, number>;

  updateStatus(
    id: string,
    status: "pending" | "delivered" | "failed",
    error?: string
  ): void;

  updateNextAttempt(
    id: string,
    nextAttemptAt: number,
    error?: string
  ): void;

  delete(id: string): void;

  deleteByStatus(status: "pending" | "delivered" | "failed"): number;
}

/**
 * HTTP client for webhook delivery
 */
export interface IDeliveryClient {
  send(request: {
    targetUrl: string;
    payload: unknown;
    headers?: Record<string, string>;
    timeoutMs?: number;
  }): Promise<DeliveryResult>;
}

export type DeliveryResult =
  | {
      success: true;
      statusCode: number;
      responseBody?: unknown;
    }
  | {
      success: false;
      error: string;
      statusCode?: number;
    };

/**
 * Service for authentication and token management
 */
export interface IAuthService {
  login(username: string, password: string): { token: string; expiresIn: number } | null;

  verifyToken(token: string): boolean;

  decodeToken(token: string): TokenPayload | null;
}

export type TokenPayload = {
  sub: string; // username
  iat: number; // issued at
  exp: number; // expiration
};

/**
 * Service for retry policy and scheduling
 */
export interface IRetryScheduler {
  calculateNextAttemptTime(
    attemptCount: number,
    baseIntervalMs: number,
    backoffMultiplier: number
  ): number;

  isRetryable(item: QueueItem, maxRetries: number): boolean;
}

/**
 * Service for webhook relay business logic
 */
export interface IWebhookRelayService {
  enqueueWebhook(
    payload: unknown,
    id?: string
  ): Promise<{ id: string; status: "delivered" | "queued" }>;

  attemptDelivery(item: QueueItem, settings: RelaySettings): Promise<void>;

  processRetryQueue(): Promise<void>;

  flushQueue(): Promise<{ processed: number; delivered: number; failed: number }>;
}

// ============================================================================
// Error Types
// ============================================================================

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 500,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("VALIDATION_ERROR", message, 400, details);
    this.name = "ValidationError";
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string) {
    super("AUTHENTICATION_ERROR", message, 401);
    this.name = "AuthenticationError";
  }
}

export class AuthorizationError extends AppError {
  constructor(message: string) {
    super("AUTHORIZATION_ERROR", message, 403);
    this.name = "AuthorizationError";
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super("NOT_FOUND", message, 404);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("CONFLICT", message, 409);
    this.name = "ConflictError";
  }
}

export class DeliveryError extends AppError {
  constructor(
    message: string,
    public attempts: number = 1,
    public retryable: boolean = true
  ) {
    super("DELIVERY_ERROR", message, 502);
    this.name = "DeliveryError";
  }
}
