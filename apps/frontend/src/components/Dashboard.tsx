/**
 * Dashboard Component
 * Main authenticated page with navigation and content areas
 */

import { useState } from "react";
import { useAuthStore } from "../store/authStore";
import { SettingsPanel } from "./SettingsPanel";
import { QueueMonitor } from "./QueueMonitor";
import { LogViewer } from "./LogViewer";

export function Dashboard() {
  const [tab, setTab] = useState<"queue" | "logs" | "settings">("queue");
  const { user, logout } = useAuthStore();

  return (
    <div className="dashboard">
      {/* Header */}
      <header className="dashboard-header">
        <div className="header-content">
          <h1>Queue Service</h1>
          <div className="user-info">
            <span className="user-label">Logged in as</span>
            <span className="user-name">{user?.username || "Admin"}</span>
            <button onClick={logout} className="logout-btn">
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="dashboard-nav">
        <button
          className={`nav-tab ${tab === "queue" ? "active" : ""}`}
          onClick={() => setTab("queue")}
        >
          📋 Queue Monitor
        </button>
        <button
          className={`nav-tab ${tab === "logs" ? "active" : ""}`}
          onClick={() => setTab("logs")}
        >
          📜 Delivery Log
        </button>
        <button
          className={`nav-tab ${tab === "settings" ? "active" : ""}`}
          onClick={() => setTab("settings")}
        >
          ⚙️ Settings
        </button>
      </nav>

      {/* Content Area */}
      <main className="dashboard-content">
        {tab === "queue" && <QueueMonitor />}
        {tab === "logs" && <LogViewer />}
        {tab === "settings" && <SettingsPanel />}
      </main>
    </div>
  );
}
