/**
 * Webhook Relay Service
 * Orchestrates webhook ingest, delivery attempts, and retry logic
 */

import { IWebhookRelayService } from "../interfaces";
import { QueueItem, RelaySettings } from "@queue/shared";
import {
  insertQueueEvent,
  getQueueEvent,
  getPendingQueueEvents,
  updateQueueEventStatus,
  updateQueueEventNextAttempt,
  deleteQueueEvent,
  getRelaySettings,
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
   * Enqueue an incoming webhook for delivery
   */
  async enqueueWebhook(payload: unknown): Promise<string> {
    const settings = getRelaySettings();
    if (!settings || !settings.enabled) {
      throw new Error("Relay service is not configured or disabled");
    }

    const id = generateId();
    const now = Date.now();

    // Try immediate delivery first
    const deliveryResult = await deliveryClient.send({
      targetUrl: settings.targetUrl,
      payload: this.augmentPayload(payload, settings),
      headers: settings.headers,
      timeoutMs: this.config.requestTimeoutMs,
    });

    if (deliveryResult.success) {
      logger.info(`Webhook ${id} delivered immediately`);
      return id; // Delivered successfully, no queue needed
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

    logger.info(
      `Webhook ${id} queued for retry at ${new Date(nextAttemptAt).toISOString()}`
    );

    return id;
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

    if (deliveryResult.success) {
      logger.info(
        `Webhook ${item.id} delivered successfully on attempt ${item.attemptCount + 1}`
      );
      updateQueueEventStatus(item.id, "delivered");
      deleteQueueEvent(item.id); // Clean up delivered item
      return;
    }

    // Delivery failed
    const error = deliveryResult.error || "Unknown error";
    logger.warn(
      `Webhook ${item.id} delivery failed: ${error} (attempt ${item.attemptCount + 1}/${this.config.maxRetries})`
    );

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

    return {
      ...payloadObj,
      meta: {
        ...settings.extraParams,
      },
    };
  }
}

export const webhookRelayService = new WebhookRelayService();
