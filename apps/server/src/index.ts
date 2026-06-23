import { Elysia, type Context } from "elysia";
import { cors } from "@elysiajs/cors";
import type {
  LoginRequest,
  LoginResponse,
  VerifyTokenResponse,
  RelaySettings,
  UpdateRelaySettingsRequest,
  QueueListResponse,
  QueueItemDetailResponse,
  ApiErrorResponse,
  WebhookIngestResponse,
  RetryNowResponse,
  RetryAllResponse,
  ClearQueueResponse,
  EventLogResponse,
  EventLogType,
  DeliveryLogStatus,
  ClearLogsResponse,
} from "@queue/shared";
import { loadConfig, getConfig, logConfig } from "./config";
import { initializeDb, closeDb, getRelaySettings, setRelaySettings, listQueueEvents, countQueueEventsByStatus, getQueueEvent, deleteQueueEventsByStatus, deleteAllQueueEvents, insertEventLog, listEventLog, countEventLog, deleteEventLogsOlderThan, deleteEventLogs } from "./db";
import { authService } from "./services/AuthService";
import { webhookRelayService } from "./services/WebhookRelayService";
import { logger, validateUrl, validateUsername, validatePassword, generateId } from "./utils/index";
import { AppError, ValidationError, AuthenticationError, AuthorizationError } from "./interfaces";

// ============================================================================
// Application Setup
// ============================================================================

const config = loadConfig();
initializeDb(config.databasePath);

logger.info("Queue Service initializing...");
logConfig();

// ============================================================================
// Elysia Application
// ============================================================================

const app = new Elysia()
  .use(cors({ origin: "*" })) // TODO: Restrict CORS origin in production
  .onError(({ error, set }) => {
    // Global error handler
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.error(`Error: ${errorMsg}`);

    // Persist genuine server errors (5xx / non-AppError) to the event log.
    // Expected client errors (validation, auth 4xx) are skipped to avoid noise.
    const isServerError = !(error instanceof AppError) || error.statusCode >= 500;
    if (isServerError) {
      try {
        insertEventLog({
          type: "error",
          level: "error",
          message: errorMsg,
          statusCode: error instanceof AppError ? error.statusCode : 500,
          error: error instanceof AppError ? error.code : "INTERNAL_ERROR",
        });
      } catch {
        // Never let logging failures mask the original error
      }
    }

    if (error instanceof AppError) {
      set.status = error.statusCode;
      return {
        error: error.message,
        code: error.code,
        details: error.details,
        timestamp: Date.now(),
      } as ApiErrorResponse;
    }

    set.status = 500;
    return {
      error: "Internal server error",
      code: "INTERNAL_ERROR",
      timestamp: Date.now(),
    } as ApiErrorResponse;
  });

// ============================================================================
// Middleware: Bearer Token Authentication
// ============================================================================

const requireAuth = (ctx: Context) => {
  const authHeader = ctx.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AuthenticationError("Missing or invalid authorization header");
  }

  const token = authHeader.slice(7); // Remove "Bearer "
  if (!authService.verifyToken(token)) {
    throw new AuthenticationError("Invalid or expired token");
  }

  return token;
};

// ============================================================================
// Public Endpoints
// ============================================================================

app
  .get("/", () => ({ message: "Queue Service API", version: "1.0.0" }))
  .get("/health", () => ({ status: "ok", timestamp: Date.now() }));

// ============================================================================
// Authentication Endpoints
// ============================================================================

app.post("/auth/login", async (context: Context) => {
  const body = await context.body as LoginRequest;

  if (!validateUsername(body.username) || !validatePassword(body.password)) {
    throw new ValidationError("Invalid username or password format");
  }

  const loginResult = authService.login(body.username, body.password);
  if (!loginResult) {
    throw new AuthenticationError("Invalid credentials");
  }

  logger.info(`Admin user '${body.username}' logged in`);

  return {
    data: {
      token: loginResult.token,
      expiresIn: loginResult.expiresIn,
      user: {
        id: "admin",
        username: body.username,
        role: "admin",
      },
    } as LoginResponse,
  };
});

app.get("/auth/verify", (context: Context) => {
  try {
    requireAuth(context);
    return {
      data: {
        valid: true,
        user: {
          id: "admin",
          username: config.adminUsername,
          role: "admin",
        },
      } as VerifyTokenResponse,
    };
  } catch {
    return {
      data: {
        valid: false,
      } as VerifyTokenResponse,
    };
  }
});

// ============================================================================
// Webhook Ingest Endpoint (Public)
// ============================================================================

app.post("/api/hook", async (context: Context) => {
  // The entire request body is the payload — providers POST raw JSON, so we
  // relay it as-is rather than requiring a { payload: ... } wrapper.
  const payload = await context.body;

  if (payload === undefined || payload === null || payload === "") {
    throw new ValidationError("Missing request body");
  }

  // Generate the id up front so the incoming-request log entry and the
  // delivery log entries all share the same event id.
  const id = generateId();
  const source =
    context.headers["x-forwarded-for"] ||
    context.headers["x-real-ip"] ||
    "direct";

  insertEventLog({
    type: "incoming",
    level: "info",
    eventId: id,
    message: "Webhook received on /api/hook",
    source,
    // Stored only when LOG_PAYLOADS is enabled (lead backup).
    payload: config.logPayloads ? payload : undefined,
  });

  try {
    const { status } = await webhookRelayService.enqueueWebhook(payload, id);

    logger.info(`Webhook ${id} ingested (${status})`);

    return {
      data: {
        id,
        status,
        message:
          status === "delivered"
            ? "Webhook delivered to target immediately"
            : "Target unreachable — webhook queued for retry",
      } as WebhookIngestResponse,
    };
  } catch (error) {
    logger.error(`Webhook ingestion failed: ${error instanceof Error ? error.message : "Unknown error"}`);

    throw new Error("Webhook processing failed");
  }
});

// ============================================================================
// Admin Settings Endpoints (Protected)
// ============================================================================

app.get("/admin/settings", (context) => {
  requireAuth(context);

  const settings = getRelaySettings();
  if (!settings) {
    throw new Error("Settings not configured");
  }

  return {
    data: settings as RelaySettings,
  };
});

app.post("/admin/settings", async (context: Context) => {
  requireAuth(context);

  const body = await context.body as UpdateRelaySettingsRequest;

  if (body.targetUrl && !validateUrl(body.targetUrl)) {
    throw new ValidationError("Invalid target URL");
  }

  const currentSettings = getRelaySettings();
  if (!currentSettings) {
    throw new Error("Settings not found");
  }

  const updated = setRelaySettings({
    targetUrl: body.targetUrl || currentSettings.targetUrl,
    extraParams: body.extraParams || currentSettings.extraParams,
    headers: body.headers || currentSettings.headers,
    enabled: body.enabled !== undefined ? body.enabled : currentSettings.enabled,
  });

  logger.info("Admin updated relay settings");

  return {
    data: updated as RelaySettings,
  };
});

// ============================================================================
// Queue Management Endpoints (Protected)
// ============================================================================

app.get("/admin/queue", (context: Context) => {
  requireAuth(context);

  const limit = Math.min(parseInt(context.query.limit as string) || 50, 100);
  const offset = parseInt(context.query.offset as string) || 0;

  const items = listQueueEvents(limit, offset);
  const counts = countQueueEventsByStatus();

  return {
    data: {
      items,
      total: (counts.pending || 0) + (counts.delivered || 0) + (counts.failed || 0),
      pending: counts.pending || 0,
      delivered: counts.delivered || 0,
      failed: counts.failed || 0,
    } as QueueListResponse,
  };
});

app.get("/admin/queue/:id", (context: Context) => {
  requireAuth(context);

  const { id } = context.params as { id: string };
  const item = getQueueEvent(id);

  if (!item) {
    throw new Error("Queue item not found");
  }

  return {
    data: {
      item,
      payloadPreview: JSON.stringify(item.payload, null, 2),
    } as QueueItemDetailResponse,
  };
});

app.post("/admin/queue/:id/retry", async (context: Context) => {
  requireAuth(context);

  const { id } = context.params as { id: string };
  const item = getQueueEvent(id);

  if (!item) {
    throw new Error("Queue item not found");
  }

  const settings = getRelaySettings();
  if (!settings) {
    throw new Error("Settings not configured");
  }

  try {
    await webhookRelayService.attemptDelivery(item, settings);
    logger.info(`Manual retry triggered for webhook ${id}`);

    return {
      data: {
        success: true,
        message: "Retry attempt initiated",
      } as RetryNowResponse,
    };
  } catch (error) {
    logger.error(`Manual retry failed for ${id}: ${error instanceof Error ? error.message : "Unknown error"}`);
    throw new Error("Retry attempt failed");
  }
});

app.post(
  "/admin/queue/clear",
  (context) => {
    requireAuth(context);

    const status = (context.query.status as string) || "failed";
    const validStatuses = ["pending", "delivered", "failed", "all"];

    if (!validStatuses.includes(status)) {
      throw new ValidationError(`Invalid status: ${status}`);
    }

    const cleared =
      status === "all"
        ? deleteAllQueueEvents()
        : deleteQueueEventsByStatus(status as any);

    logger.info(`Admin cleared ${cleared} ${status} queue items`);

    return {
      data: {
        cleared,
        message: `Cleared ${cleared} ${status} item(s)`,
      } as ClearQueueResponse,
    };
  }
);

// Manually flush the entire pending queue right now, ignoring the schedule.
app.post("/admin/queue/retry-all", async (context: Context) => {
  requireAuth(context);

  try {
    const result = await webhookRelayService.flushQueue();

    return {
      data: {
        ...result,
        message: `Processed ${result.processed} item(s): ${result.delivered} delivered, ${result.failed} still pending`,
      } as RetryAllResponse,
    };
  } catch (error) {
    logger.error(
      `Manual flush failed: ${error instanceof Error ? error.message : "Unknown error"}`
    );
    throw new Error("Flush failed");
  }
});

// ============================================================================
// Event Log Endpoint (Protected)
// ============================================================================

app.get("/admin/logs", (context: Context) => {
  requireAuth(context);

  const limit = Math.min(parseInt(context.query.limit as string) || 100, 200);
  const offset = parseInt(context.query.offset as string) || 0;

  // Optional filters
  const validTypes: EventLogType[] = ["incoming", "delivery", "error"];
  const validStatuses: DeliveryLogStatus[] = ["delivered", "failed", "queued"];

  const typeParam = context.query.type as string | undefined;
  const statusParam = context.query.status as string | undefined;

  const filter: { type?: EventLogType; status?: DeliveryLogStatus } = {};
  if (typeParam && validTypes.includes(typeParam as EventLogType)) {
    filter.type = typeParam as EventLogType;
  }
  if (statusParam && validStatuses.includes(statusParam as DeliveryLogStatus)) {
    filter.status = statusParam as DeliveryLogStatus;
  }

  const items = listEventLog(limit, offset, filter);
  const total = countEventLog(filter);

  return {
    data: {
      items,
      total,
    } as EventLogResponse,
  };
});

// Clear event log entries (dev). Optionally filter by ?type=incoming|delivery|error.
app.post("/admin/logs/clear", (context: Context) => {
  requireAuth(context);

  const validTypes: EventLogType[] = ["incoming", "delivery", "error"];
  const typeParam = context.query.type as string | undefined;

  const filter: { type?: EventLogType } = {};
  if (typeParam && validTypes.includes(typeParam as EventLogType)) {
    filter.type = typeParam as EventLogType;
  }

  const cleared = deleteEventLogs(filter);
  const label = filter.type ?? "all";
  logger.info(`Admin cleared ${cleared} ${label} log entries`);

  return {
    data: {
      cleared,
      message: `Cleared ${cleared} ${label} log entr${cleared === 1 ? "y" : "ies"}`,
    } as ClearLogsResponse,
  };
});

// ============================================================================
// Retry Worker: Processes pending queue items periodically
// ============================================================================

let retryWorkerRunning = false;

async function startRetryWorker() {
  if (retryWorkerRunning) return;

  retryWorkerRunning = true;
  logger.info("Retry worker started");

  // Process queue every minute (configurable via env)
  const interval = setInterval(async () => {
    try {
      await webhookRelayService.processRetryQueue();

      // Prune event log entries older than the retention window
      const cutoff = Date.now() - config.logRetentionMs;
      const pruned = deleteEventLogsOlderThan(cutoff);
      if (pruned > 0) {
        logger.info(`Pruned ${pruned} event log entry(ies) older than retention window`);
      }
    } catch (error) {
      logger.error(
        `Retry worker error: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }, config.retryIntervalMs);

  // Allow graceful shutdown
  process.on("SIGTERM", () => {
    logger.info("SIGTERM received, shutting down gracefully...");
    clearInterval(interval);
    retryWorkerRunning = false;
    closeDb();
    process.exit(0);
  });

  process.on("SIGINT", () => {
    logger.info("SIGINT received, shutting down gracefully...");
    clearInterval(interval);
    retryWorkerRunning = false;
    closeDb();
    process.exit(0);
  });
}

// ============================================================================
// Server Startup
// ============================================================================

async function start() {
  try {
    // Initialize default relay settings if not present
    if (!getRelaySettings()) {
      logger.info("Creating default relay settings...");
      setRelaySettings({
        targetUrl: process.env.DEFAULT_TARGET_URL || "http://localhost:4000/webhook",
        extraParams: {},
        headers: {},
        enabled: true,
      });
    }

    // Start retry worker
    await startRetryWorker();

    // Start HTTP server
    await app.listen(config.port);
    logger.info(`Queue Service running on http://localhost:${config.port}`);
  } catch (error) {
    logger.error(`Failed to start server: ${error instanceof Error ? error.message : "Unknown error"}`);
    closeDb();
    process.exit(1);
  }
}

start();
