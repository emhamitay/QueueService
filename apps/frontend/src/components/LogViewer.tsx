/**
 * Log Viewer Component
 * Displays the append-only delivery log (audit history of every outcome).
 */

import { useEffect } from "react";
import { useLogsStore } from "../store/logsStore";

export function LogViewer() {
  const { items, total, isLoading, error, lastRefreshed, loadLogs } =
    useLogsStore();

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const formatDate = (timestamp: number) => new Date(timestamp).toLocaleString();

  return (
    <div className="queue-monitor">
      <div className="queue-header">
        <h2>Delivery Log</h2>
        <div className="queue-controls">
          {lastRefreshed && (
            <span className="polling-indicator">
              Updated {new Date(lastRefreshed).toLocaleTimeString()}
            </span>
          )}
          <button onClick={() => loadLogs()} className="primary-btn" disabled={isLoading}>
            {isLoading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      <p className="payload-meta">
        Append-only history of every delivery attempt. Entries older than the
        retention window are pruned automatically. Showing {items.length} of {total}.
      </p>

      {error && <div className="error-banner">{error}</div>}

      {isLoading && !items.length ? (
        <div className="loading">Loading logs...</div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>No delivery log entries yet</p>
        </div>
      ) : (
        <div className="queue-table-container">
          <table className="queue-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Event ID</th>
                <th>Status</th>
                <th>Attempt</th>
                <th>HTTP</th>
                <th>Target</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {items.map((entry) => (
                <tr key={entry.id} className="queue-row">
                  <td className="date-cell">{formatDate(entry.createdAt)}</td>
                  <td className="id-cell">
                    <code>{entry.eventId.slice(0, 8)}...</code>
                  </td>
                  <td>
                    <span className={`badge badge-${entry.status}`}>
                      {entry.status}
                    </span>
                  </td>
                  <td className="attempts-cell">{entry.attempt}</td>
                  <td className="attempts-cell">{entry.statusCode ?? "—"}</td>
                  <td className="error-cell">{entry.targetUrl}</td>
                  <td className="error-cell">
                    {entry.error ? entry.error.slice(0, 60) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
