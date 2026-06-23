/**
 * Log Viewer Component
 * Displays the append-only event log (incoming / delivery / error history),
 * with a type filter and expandable payload preview.
 */

import { useEffect, useState } from "react";
import { useLogsStore, type LogTypeFilter } from "../store/logsStore";

const TYPE_FILTERS: { key: LogTypeFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "incoming", label: "Incoming" },
  { key: "delivery", label: "Delivery" },
  { key: "error", label: "Errors" },
];

export function LogViewer() {
  const {
    items,
    total,
    typeFilter,
    isLoading,
    error,
    lastRefreshed,
    loadLogs,
    setTypeFilter,
  } = useLogsStore();

  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const formatDate = (timestamp: number) => new Date(timestamp).toLocaleString();

  // For a delivery entry, the badge follows its status; otherwise the type.
  const badgeClass = (entry: (typeof items)[number]) =>
    entry.type === "delivery" && entry.status
      ? `badge badge-${entry.status}`
      : `badge badge-${entry.type}`;

  const badgeLabel = (entry: (typeof items)[number]) =>
    entry.type === "delivery" && entry.status ? entry.status : entry.type;

  return (
    <div className="queue-monitor">
      <div className="queue-header">
        <h2>Event Log</h2>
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
        Append-only history of incoming webhooks, delivery attempts, and server
        errors. Entries older than the retention window are pruned automatically.
        Showing {items.length} of {total}.
      </p>

      {error && <div className="error-banner">{error}</div>}

      {/* Type filter */}
      <div className="filter-tabs">
        {TYPE_FILTERS.map(({ key, label }) => (
          <button
            key={key}
            className={`filter-tab ${typeFilter === key ? "active" : ""}`}
            onClick={() => setTypeFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading && !items.length ? (
        <div className="loading">Loading logs...</div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>No log entries</p>
        </div>
      ) : (
        <div className="queue-table-container">
          <table className="queue-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Type</th>
                <th>Event ID</th>
                <th>Attempt</th>
                <th>HTTP</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {items.map((entry) => {
                const hasPayload = entry.payload !== undefined;
                return (
                  <tbody key={entry.id}>
                    <tr
                      className="queue-row"
                      onClick={() =>
                        setExpandedId(expandedId === entry.id ? null : entry.id)
                      }
                    >
                      <td className="date-cell">{formatDate(entry.createdAt)}</td>
                      <td>
                        <span className={badgeClass(entry)}>{badgeLabel(entry)}</span>
                      </td>
                      <td className="id-cell">
                        {entry.eventId ? <code>{entry.eventId.slice(0, 8)}...</code> : "—"}
                      </td>
                      <td className="attempts-cell">{entry.attempt ?? "—"}</td>
                      <td className="attempts-cell">{entry.statusCode ?? "—"}</td>
                      <td className="error-cell">
                        {entry.error || entry.message || entry.targetUrl || "—"}
                        {hasPayload && (
                          <span className="payload-meta"> · click to view payload</span>
                        )}
                      </td>
                    </tr>

                    {expandedId === entry.id && (
                      <tr className="expanded-row">
                        <td colSpan={6}>
                          <div className="payload-preview">
                            {entry.targetUrl && (
                              <p className="payload-meta">Target: {entry.targetUrl}</p>
                            )}
                            {entry.source && (
                              <p className="payload-meta">Source: {entry.source}</p>
                            )}
                            {hasPayload ? (
                              <>
                                <h4>Payload:</h4>
                                <pre>{JSON.stringify(entry.payload, null, 2)}</pre>
                              </>
                            ) : (
                              <p className="payload-meta">
                                No payload stored for this entry.
                              </p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
