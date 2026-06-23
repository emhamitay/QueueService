/**
 * Event Log Store (Zustand)
 * Loads the append-only event log (incoming / delivery / error history)
 */

import { create } from "zustand";
import type { EventLogEntry, EventLogType } from "@queue/shared";
import { apiClient } from "../api/client";

export type LogTypeFilter = EventLogType | "all";

interface LogsState {
  items: EventLogEntry[];
  total: number;
  typeFilter: LogTypeFilter;
  isLoading: boolean;
  error: string | null;
  lastRefreshed: number | null;

  loadLogs: () => Promise<void>;
  setTypeFilter: (filter: LogTypeFilter) => Promise<void>;
  clearLogs: () => Promise<number>;
  clearError: () => void;
}

export const useLogsStore = create<LogsState>((set, get) => ({
  items: [],
  total: 0,
  typeFilter: "all",
  isLoading: false,
  error: null,
  lastRefreshed: null,

  loadLogs: async () => {
    set({ isLoading: true, error: null });
    try {
      const { typeFilter } = get();
      const response = await apiClient.getLogs({
        limit: 200,
        type: typeFilter === "all" ? undefined : typeFilter,
      });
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

  setTypeFilter: async (filter) => {
    set({ typeFilter: filter });
    await get().loadLogs();
  },

  clearLogs: async () => {
    try {
      const { typeFilter } = get();
      const result = await apiClient.clearLogs(
        typeFilter === "all" ? undefined : typeFilter
      );
      await get().loadLogs();
      return result.cleared;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to clear logs";
      set({ error: message });
      throw error;
    }
  },

  clearError: () => set({ error: null }),
}));
