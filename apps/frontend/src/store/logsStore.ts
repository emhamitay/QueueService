/**
 * Delivery Log Store (Zustand)
 * Loads the append-only delivery history (audit log)
 */

import { create } from "zustand";
import type { DeliveryLogEntry } from "@queue/shared";
import { apiClient } from "../api/client";

interface LogsState {
  items: DeliveryLogEntry[];
  total: number;
  isLoading: boolean;
  error: string | null;
  lastRefreshed: number | null;

  loadLogs: (limit?: number, offset?: number) => Promise<void>;
  clearError: () => void;
}

export const useLogsStore = create<LogsState>((set) => ({
  items: [],
  total: 0,
  isLoading: false,
  error: null,
  lastRefreshed: null,

  loadLogs: async (limit = 100, offset = 0) => {
    set({ isLoading: true, error: null });
    try {
      const response = await apiClient.getLogs(limit, offset);
      set({
        items: response.items,
        total: response.total,
        isLoading: false,
        lastRefreshed: Date.now(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load logs";
      set({ isLoading: false, error: message });
    }
  },

  clearError: () => set({ error: null }),
}));
