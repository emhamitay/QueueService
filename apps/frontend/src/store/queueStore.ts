/**
 * Queue Store (Zustand)
 * Manages queue item state and polling
 */

import { create } from "zustand";
import type { QueueItem, ClearQueueStatus } from "@queue/shared";
import { apiClient } from "../api/client";

interface QueueState {
  items: QueueItem[];
  total: number;
  pending: number;
  delivered: number;
  failed: number;
  isLoading: boolean;
  isPolling: boolean;
  error: string | null;
  lastRefreshed: number | null;
  pollInterval: number;

  // Actions
  loadQueue: (limit?: number, offset?: number) => Promise<void>;
  startPolling: (intervalMs?: number) => void;
  stopPolling: () => void;
  retryItem: (id: string) => Promise<void>;
  retryAll: () => Promise<{ processed: number; delivered: number; failed: number }>;
  clearFailed: () => Promise<void>;
  clearByStatus: (status: ClearQueueStatus) => Promise<number>;
  clearError: () => void;
}

let pollInterval: ReturnType<typeof setInterval> | null = null;

export const useQueueStore = create<QueueState>((set, get) => ({
  items: [],
  total: 0,
  pending: 0,
  delivered: 0,
  failed: 0,
  isLoading: false,
  isPolling: false,
  error: null,
  lastRefreshed: null,
  pollInterval: 30000, // 30 seconds default

  loadQueue: async (limit = 50, offset = 0) => {
    set({ isLoading: true, error: null });
    try {
      const response = await apiClient.getQueue(limit, offset);
      set({
        items: response.items,
        total: response.total,
        pending: response.pending,
        delivered: response.delivered,
        failed: response.failed,
        isLoading: false,
        lastRefreshed: Date.now(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load queue";
      set({ isLoading: false, error: message });
    }
  },

  startPolling: (intervalMs = 30000) => {
    const state = get();
    if (state.isPolling) return;

    set({ isPolling: true, pollInterval: intervalMs });

    // Initial load
    state.loadQueue();

    // Poll at interval
    pollInterval = setInterval(() => {
      const currentState = get();
      if (currentState.isPolling) {
        currentState.loadQueue();
      }
    }, intervalMs);
  },

  stopPolling: () => {
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
    set({ isPolling: false });
  },

  retryItem: async (id: string) => {
    try {
      await apiClient.retryQueueItem(id);
      // Refresh queue after retry
      await get().loadQueue();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to retry item";
      set({ error: message });
      throw error;
    }
  },

  retryAll: async () => {
    try {
      const result = await apiClient.retryAllQueue();
      // Refresh queue after flushing
      await get().loadQueue();
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to send queue";
      set({ error: message });
      throw error;
    }
  },

  clearFailed: async () => {
    await get().clearByStatus("failed");
  },

  clearByStatus: async (status) => {
    try {
      const result = await apiClient.clearQueue(status);
      // Refresh queue after clear
      await get().loadQueue();
      return result.cleared;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to clear queue";
      set({ error: message });
      throw error;
    }
  },

  clearError: () => set({ error: null }),
}));

// Clean up polling on window unload
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    useQueueStore.getState().stopPolling();
  });
}
