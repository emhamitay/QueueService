/**
 * Utilities: ID Generation, Logging, and Validation
 */

// ============================================================================
// ID Generation
// ============================================================================

import { randomUUID } from "crypto";

export function generateId(): string {
  return randomUUID();
}

// ============================================================================
// Logging
// ============================================================================

type LogLevel = "debug" | "info" | "warn" | "error";

class Logger {
  private level: LogLevel = "info";

  setLevel(level: LogLevel) {
    this.level = level;
  }

  private shouldLog(level: LogLevel): boolean {
    const levels = { debug: 0, info: 1, warn: 2, error: 3 };
    return levels[level] >= levels[this.level];
  }

  private formatMessage(level: LogLevel, message: string): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level.toUpperCase()}] ${message}`;
  }

  debug(message: string) {
    if (this.shouldLog("debug")) {
      console.log(this.formatMessage("debug", message));
    }
  }

  info(message: string) {
    if (this.shouldLog("info")) {
      console.log(this.formatMessage("info", message));
    }
  }

  warn(message: string) {
    if (this.shouldLog("warn")) {
      console.warn(this.formatMessage("warn", message));
    }
  }

  error(message: string) {
    if (this.shouldLog("error")) {
      console.error(this.formatMessage("error", message));
    }
  }
}

export const logger = new Logger();

// ============================================================================
// Validation
// ============================================================================

export function validateUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function validateUsername(username: unknown): username is string {
  return typeof username === "string" && username.length >= 3 && username.length <= 50;
}

export function validatePassword(password: unknown): password is string {
  return typeof password === "string" && password.length >= 6;
}

export function validateJson(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
