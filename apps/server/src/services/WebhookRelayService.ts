/**
 * Webhook Relay Service
 * Orchestrates webhook ingest, delivery attempts, and retry logic
 */

import type { IWebhookRelayService } from "../interfaces";
import type { QueueItem, RelaySettings } from "@queue/shared";
import {
  insertQueueEvent,
  getQueueEvent,
  getPendingQueueEvents,
  getAllPendingQueueEvents,
  updateQueueEventStatus,
  updateQueueEventNextAttempt,
  deleteQueueEvent,
  getRelaySettings,
  insertEventLog,
} from "../db";
import { deliveryClient } from "./DeliveryClient";
import { retryScheduler } from "./RetryScheduler";
import { getConfig } from "../config";
import { generateId, logger } from "../utils";

export class WebhookRelayService implements IWebhookRelayService {
  private get config() {
    return getConfig();
  }

  /**
   * Enqueue an incoming webhook for delivery.
   * Returns the generated id along with whether it was delivered immediately
   * or queued for later retry, so callers can report the real outcome.
   */
  async enqueueWebhook(
    payload: unknown,
    id: string = generateId()
  ): Promise<{ id: string; status: "delivered" | "queued" }> {
    const settings = getRelaySettings();
    if (!settings || !settings.enabled) {
      throw new Error("Relay service is not configured or disabled");
    }


    // Try immediate delivery first
    const deliveryResult = await deliveryClient.send({
      targetUrl: settings.targetUrl,
      payload: this.augmentPayload(payload, settings),
      headers: settings.headers,
      timeoutMs: this.config.requestTimeoutMs,
    });

    if (deliveryResult.success) {
      logger.info(`Webhook ${id} delivered immediately`);
      insertEventLog({
        type: "delivery",
        level: "info",
        eventId: id,
        status: "delivered",
        targetUrl: settings.targetUrl,
        statusCode: deliveryResult.statusCode,
        attempt: 1,
      });
      return { id, status: "delivered" }; // Delivered successfully, no queue needed
    }

    // Failed: enqueue for retry
    logger.warn(`Webhook ${id} failed initial delivery: ${deliveryResult.error}`);

    const nextAttemptAt = retryScheduler.calculateNextAttemptTime(
      0,
      this.config.retryIntervalMs,
      this.config.retryBackoffMultiplier
    );

    insertQueueEvent({
      id,
      payload,
      targetUrl: settings.targetUrl,
      maxRetries: this.config.maxRetries,
      nextAttemptAt,
    });

    insertEventLog({
      type: "delivery",
      level: "warn",
      eventId: id,
      status: "queued",
      targetUrl: settings.targetUrl,
      statusCode: deliveryResult.statusCode,
      error: deliveryResult.error,
      attempt: 1,
    });

    logger.info(
      `Webhook ${id} queued for retry at ${new Date(nextAttemptAt).toISOString()}`
    );

    return { id, status: "queued" };
  }

  /**
   * Attempt delivery of a single queue item
   */
  async attemptDelivery(item: QueueItem, settings: RelaySettings): Promise<void> {
    const deliveryResult = await deliveryClient.send({
      targetUrl: item.targetUrl,
      payload: this.augmentPayload(item.payload, settings),
      headers: settings.headers,
      timeoutMs: this.config.requestTimeoutMs,
    });

    const attemptNumber = item.attemptCount + 1;

    if (deliveryResult.success) {
      logger.info(
        `Webhook ${item.id} delivered successfully on attempt ${attemptNumber}`
      );
      insertEventLog({
        type: "delivery",
        level: "info",
        eventId: item.id,
        status: "delivered",
        targetUrl: item.targetUrl,
        statusCode: deliveryResult.statusCode,
        attempt: attemptNumber,
      });
      deleteQueueEvent(item.id); // Clean up delivered item; history lives in event_log
      return;
    }

    // Delivery failed
    const error = deliveryResult.error || "Unknown error";
    logger.warn(
      `Webhook ${item.id} delivery failed: ${error} (attempt ${attemptNumber}/${this.config.maxRetries})`
    );

    insertEventLog({
      type: "delivery",
      level: "warn",
      eventId: item.id,
      status: "failed",
      targetUrl: item.targetUrl,
      statusCode: deliveryResult.statusCode,
      error,
      attempt: attemptNumber,
    });

    // Check if should retry
    if (item.attemptCount >= this.config.maxRetries) {
      logger.error(`Webhook ${item.id} max retries exceeded, marking as failed`);
      updateQueueEventStatus(item.id, "failed", error);
      return;
    }

    // Schedule next retry
    const nextAttemptAt = retryScheduler.calculateNextAttemptTime(
      item.attemptCount,
      this.config.retryIntervalMs,
      this.config.retryBackoffMultiplier
    );

    updateQueueEventNextAttempt(item.id, nextAttemptAt, error);
    logger.info(
      `Webhook ${item.id} scheduled for retry at ${new Date(nextAttemptAt).toISOString()}`
    );
  }

  /**
   * Process all pending queue items that are due for retry
   */
  async processRetryQueue(): Promise<void> {
    const settings = getRelaySettings();
    if (!settings || !settings.enabled) {
      logger.debug("Relay service disabled, skipping queue processing");
      return;
    }

    const pendingItems = getPendingQueueEvents();
    if (pendingItems.length === 0) {
      return;
    }

    logger.info(`Processing ${pendingItems.length} pending webhook(s)`);

    for (const item of pendingItems) {
      try {
        await this.attemptDelivery(item, settings);
      } catch (error) {
        logger.error(
          `Unexpected error processing webhook ${item.id}: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        );
      }
    }
  }

  /**
   * Flush the entire pending queue immediately, ignoring each item's
   * scheduled next_attempt_at. Used by the manual "send all now" action.
   */
  async flushQueue(): Promise<{
    processed: number;
    delivered: number;
    failed: number;
  }> {
    const settings = getRelaySettings();
    if (!settings || !settings.enabled) {
      throw new Error("Relay service is not configured or disabled");
    }

    const items = getAllPendingQueueEvents();
    let delivered = 0;
    let failed = 0;

    for (const item of items) {
      try {
        await this.attemptDelivery(item, settings);
        // Re-read to determine the outcome of this attempt
        const updated = getQueueEvent(item.id);
        if (!updated) {
          delivered++; // Deleted => delivered successfully
        } else {
          failed++; // Still queued or marked failed
        }
      } catch (error) {
        failed++;
        logger.error(
          `Unexpected error flushing webhook ${item.id}: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        );
      }
    }

    logger.info(
      `Manual flush processed ${items.length} item(s): ${delivered} delivered, ${failed} still pending/failed`
    );

    return { processed: items.length, delivered, failed };
  }

  /**
   * Augment payload with admin-configured parameters
   * Nests under "meta" to avoid collisions with lead payload
   */
  private augmentPayload(
    payload: unknown,
    settings: RelaySettings
  ): unknown {
    if (!settings.extraParams || Object.keys(settings.extraParams).length === 0) {
      return payload;
    }

    // Convert payload to object if it isn't already
    const payloadObj =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>)
        : {};

    // Merge into any existing "meta" rather than replacing it, so an
    // incoming payload that already carries a "meta" object is preserved.
    const existingMeta =
      typeof payloadObj.meta === "object" && payloadObj.meta !== null
        ? (payloadObj.meta as Record<string, unknown>)
        : {};

    return {
      ...payloadObj,
      meta: {
        ...existingMeta,
        ...settings.extraParams,
      },
    };
  }
}

export const webhookRelayService = new WebhookRelayService();
