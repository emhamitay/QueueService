/**
 * Configuration and Environment Setup
 * Loads and validates environment variables on startup
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

interface ServerConfig {
  port: number;
  nodeEnv: "development" | "production";
  databasePath: string;
  adminUsername: string;
  adminPassword: string;
  jwtSecret: string;
  tokenExpiryMs: number;
  retryIntervalMs: number;
  retryBackoffMultiplier: number;
  maxRetries: number;
  requestTimeoutMs: number;
  logRetentionMs: number;
  logPayloads: boolean;
}

let config: ServerConfig | null = null;
let envFilesLoaded = false;

function loadEnvFile(filePath: string): void {
  if (!existsSync(filePath)) {
    return;
  }

  const contents = readFileSync(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['\"]|['\"]$/g, "");

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function loadWorkspaceEnvironment(): void {
  if (envFilesLoaded) {
    return;
  }

  const sourceDir = dirname(fileURLToPath(import.meta.url));
  const envFiles = [
    join(sourceDir, "..", "..", "..", ".env"),
    join(sourceDir, "..", ".env"),
  ];

  for (const envFile of envFiles) {
    loadEnvFile(envFile);
  }

  envFilesLoaded = true;
}

/**
 * Load and validate configuration from environment
 */
export function loadConfig(): ServerConfig {
  if (config) {
    return config;
  }

  loadWorkspaceEnvironment();

  const nodeEnv = (process.env.NODE_ENV || "development") as
    | "development"
    | "production";

  const isProduction = nodeEnv === "production";

  // Validate required environment variables
  const adminUsername = process.env.ADMIN_USERNAME || (isProduction ? undefined : "admin");
  const adminPassword = process.env.ADMIN_PASSWORD || (isProduction ? undefined : "changeme123");
  const jwtSecret = process.env.JWT_SECRET || (isProduction ? undefined : "dev-jwt-secret-key-min-16");

  if (!adminUsername || !adminPassword) {
    throw new Error(
      "Missing required env vars: ADMIN_USERNAME and ADMIN_PASSWORD"
    );
  }

  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error(
      "Missing or too-short JWT_SECRET env var (min 16 chars for production)"
    );
  }

  config = {
    port: parseInt(process.env.PORT || "3000", 10),
    nodeEnv,
    databasePath: process.env.DATABASE_PATH || "./queue.db",
    adminUsername,
    adminPassword,
    jwtSecret,
    tokenExpiryMs: parseInt(
      process.env.TOKEN_EXPIRY_MS || (3600 * 1000).toString(),
      10
    ), // 1 hour default
    retryIntervalMs: parseInt(
      process.env.RETRY_INTERVAL_MS || (60 * 1000).toString(),
      10
    ), // 1 minute default (can be overridden via admin)
    retryBackoffMultiplier: parseFloat(
      process.env.RETRY_BACKOFF_MULTIPLIER || "1.5"
    ),
    maxRetries: parseInt(process.env.MAX_RETRIES || "10", 10),
    requestTimeoutMs: parseInt(
      process.env.REQUEST_TIMEOUT_MS || (30 * 1000).toString(),
      10
    ), // 30 seconds
    logRetentionMs: parseInt(
      process.env.LOG_RETENTION_MS || (30 * 24 * 60 * 60 * 1000).toString(),
      10
    ), // 30 days default: delivery log entries older than this are pruned
    // Store the incoming webhook payload on the log entry (lead backup).
    // Default on; set LOG_PAYLOADS=false to keep the log metadata-only (no PII).
    logPayloads: (process.env.LOG_PAYLOADS || "true").toLowerCase() !== "false",
  };

  // Validate numeric ranges
  if (config.port < 1 || config.port > 65535) {
    throw new Error("Invalid PORT: must be between 1 and 65535");
  }

  if (config.tokenExpiryMs < 60000) {
    throw new Error(
      "TOKEN_EXPIRY_MS must be at least 60000 (1 minute) for security"
    );
  }

  if (config.maxRetries < 1) {
    throw new Error("MAX_RETRIES must be at least 1");
  }

  return config;
}

/**
 * Get loaded configuration (throws if not loaded)
 */
export function getConfig(): ServerConfig {
  if (!config) {
    throw new Error("Config not loaded. Call loadConfig() first.");
  }
  return config;
}

/**
 * Log current configuration (with sensitive values redacted)
 */
export function logConfig(): void {
  const cfg = getConfig();
  console.log("Server Configuration:");
  console.log(`  Port: ${cfg.port}`);
  console.log(`  Environment: ${cfg.nodeEnv}`);
  console.log(`  Database: ${cfg.databasePath}`);
  console.log(`  Admin Username: ${cfg.adminUsername}`);
  console.log(`  Token Expiry: ${cfg.tokenExpiryMs}ms`);
  console.log(`  Retry Interval: ${cfg.retryIntervalMs}ms`);
  console.log(`  Max Retries: ${cfg.maxRetries}`);
  console.log(`  Request Timeout: ${cfg.requestTimeoutMs}ms`);
  console.log(`  Log Retention: ${cfg.logRetentionMs}ms`);
  console.log(`  Log Payloads: ${cfg.logPayloads}`);
}
