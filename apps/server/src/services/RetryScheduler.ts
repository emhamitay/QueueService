/**
 * Retry Scheduler
 * Determines when to retry failed deliveries with exponential backoff
 */

import type { IRetryScheduler } from "../interfaces";
import type { QueueItem } from "@queue/shared";

export class RetryScheduler implements IRetryScheduler {
  /**
   * Calculate next attempt time with exponential backoff
   * Formula: nextAttemptAt = now + baseInterval * (multiplier ^ attemptCount)
   * But capped to prevent excessive delays
   */
  calculateNextAttemptTime(
    attemptCount: number,
    baseIntervalMs: number,
    backoffMultiplier: number
  ): number {
    // Exponential backoff: base * (multiplier ^ attempts)
    const delayMs = baseIntervalMs * Math.pow(backoffMultiplier, attemptCount);

    // Cap delay at 24 hours to prevent unreasonable waits
    const maxDelayMs = 24 * 60 * 60 * 1000;
    const cappedDelayMs = Math.min(delayMs, maxDelayMs);

    return Date.now() + cappedDelayMs;
  }

  /**
   * Determine if item should be retried
   */
  isRetryable(item: QueueItem, maxRetries: number): boolean {
    // Don't retry if already delivered
    if (item.status === "delivered") {
      return false;
    }

    // Don't retry if max retries exceeded
    if (item.attemptCount >= maxRetries) {
      return false;
    }

    // Retry if pending or failed
    return item.status === "pending" || item.status === "failed";
  }
}

export const retryScheduler = new RetryScheduler();
