/**
 * Delivery Client
 * Sends webhook payloads to target URLs with timeout and error handling
 */

import type { IDeliveryClient, DeliveryResult } from "../interfaces";

export class DeliveryClient implements IDeliveryClient {
  /**
   * Send HTTP POST request to target URL
   */
  async send(request: {
    targetUrl: string;
    payload: unknown;
    headers?: Record<string, string>;
    timeoutMs?: number;
  }): Promise<DeliveryResult> {
    try {
      // Validate URL
      const url = new URL(request.targetUrl);

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        request.timeoutMs || 30000
      );

      try {
        const response = await fetch(request.targetUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(request.headers || {}),
          },
          body: JSON.stringify(request.payload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        // Success: any 2xx status
        if (response.ok) {
          let responseBody: unknown = null;
          try {
            responseBody = await response.json();
          } catch {
            // Response body may not be JSON
          }

          return {
            success: true,
            statusCode: response.status,
            responseBody,
          };
        }

        // Failure: non-2xx status
        return {
          success: false,
          error: `HTTP ${response.status}: ${response.statusText}`,
          statusCode: response.status,
        };
      } catch (error) {
        clearTimeout(timeoutId);

        if (error instanceof Error && error.name === "AbortError") {
          return {
            success: false,
            error: `Request timeout (${request.timeoutMs}ms)`,
          };
        }

        return {
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "Invalid URL or request",
      };
    }
  }
}

export const deliveryClient = new DeliveryClient();
