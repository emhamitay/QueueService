/**
 * Settings Store (Zustand)
 * Manages relay settings and configuration state
 */

import { create } from "zustand";
import type { RelaySettings } from "@queue/shared";
import { apiClient } from "../api/client";

interface SettingsState {
  settings: RelaySettings | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  savedAt: number | null;

  // Actions
  loadSettings: () => Promise<void>;
  updateSettings: (updates: {
    targetUrl?: string;
    extraParams?: Record<string, unknown>;
    headers?: Record<string, string>;
    enabled?: boolean;
  }) => Promise<void>;
  clearError: () => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: null,
  isLoading: false,
  isSaving: false,
  error: null,
  savedAt: null,

  loadSettings: async () => {
    set({ isLoading: true, error: null });
    try {
      const settings = await apiClient.getSettings();
      set({ settings, isLoading: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load settings";
      set({ isLoading: false, error: message });
      throw error;
    }
  },

  updateSettings: async (updates) => {
    set({ isSaving: true, error: null });
    try {
      const settings = await apiClient.updateSettings(updates);
      set({
        settings,
        isSaving: false,
        savedAt: Date.now(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to save settings";
      set({ isSaving: false, error: message });
      throw error;
    }
  },

  clearError: () => set({ error: null }),
}));
