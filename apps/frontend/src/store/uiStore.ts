/**
 * UI Store (Zustand)
 * Cross-component navigation state: active dashboard tab and a "focused"
 * queue item so the Log view can deep-link into the Queue view.
 */

import { create } from "zustand";

export type DashboardTab = "queue" | "logs" | "settings";

interface UiState {
  tab: DashboardTab;
  focusedQueueId: string | null;

  setTab: (tab: DashboardTab) => void;
  focusQueueItem: (id: string) => void;
  clearFocus: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  tab: "queue",
  focusedQueueId: null,

  setTab: (tab) => set({ tab }),
  // Jump to the Queue tab and mark an item to highlight/expand.
  focusQueueItem: (id) => set({ tab: "queue", focusedQueueId: id }),
  clearFocus: () => set({ focusedQueueId: null }),
}));
