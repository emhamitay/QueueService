/**
 * Log Viewer Component
 * Displays the append-only event log (incoming / delivery / error history),
 * with a type filter and expandable payload preview.
 */

import { useEffect, useState } from "react";
import type { EventLogEntry } from "@queue/shared";
import { useLogsStore, type LogTypeFilter } from "../store/logsStore";
import { useUiStore } from "../store/uiStore";

const TYPE_FILTERS: { key: LogTypeFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "incoming", label: "Incoming" },
  { key: "delivery", label: "Delivery" },
  { key: "error", label: "Errors" },
];

/** Trigger a client-side file download. */
function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportJson(items: EventLogEntry[]) {
  downloadFile(
    `event-log-${Date.now()}.json`,
    JSON.stringify(items, null, 2),
    "application/json"
  );
}

const CSV_COLUMNS: (keyof EventLogEntry)[] = [
  "createdAt",
  "type",
  "level",
  "status",
  "eventId",
  "attempt",
  "statusCode",
  "source",
  "targetUrl",
  "error",
  "message",
  "payload",
];

function csvCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const str = typeof value === "object" ? JSON.stringify(value) : String(value);
  // Quote and escape per RFC 4180
  return `"${str.replace(/"/g, '""')}"`;
}

function exportCsv(items: EventLogEntry[]) {
  const header = CSV_COLUMNS.join(",");
  const rows = items.map((entry) =>
    CSV_COLUMNS.map((col) =>
      col === "createdAt"
        ? csvCell(new Date(entry.createdAt).toISOString())
        : csvCell(entry[col])
    ).join(",")
  );
  downloadFile(
    `event-log-${Date.now()}.csv`,
    [header, ...rows].join("\n"),
    "text/csv"
  );
}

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
    clearLogs,
  } = useLogsStore();

  const focusQueueItem = useUiStore((s) => s.focusQueueItem);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const formatDate = (timestamp: number) => new Date(timestamp).toLocaleString();

  const clearLabel = typeFilter === "all" ? "all" : typeFilter;

  const handleClear = async () => {
    if (
      confirm(`Clear ${clearLabel} log entries? This is a dev action and cannot be undone.`)
    ) {
      try {
        const cleared = await clearLogs();
        setActionMessage(`Cleared ${cleared} ${clearLabel} log entr${cleared === 1 ? "y" : "ies"}.`);
        setTimeout(() => setActionMessage(null), 5000);
      } catch {
        // Error already in store
      }
    }
  };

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
          <button
            onClick={() => exportJson(items)}
            className="small-btn"
            disabled={items.length === 0}
          >
            Export JSON
          </button>
          <button
            onClick={() => exportCsv(items)}
            className="small-btn"
            disabled={items.length === 0}
          >
            Export CSV
          </button>
          <button
            onClick={handleClear}
            className="danger-btn"
            disabled={items.length === 0}
          >
            Clear {clearLabel === "all" ? "All" : clearLabel} (dev)
          </button>
        </div>
      </div>

      {actionMessage && <div className="success-banner">{actionMessage}</div>}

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
                            {entry.eventId && (
                              <p className="payload-meta">
                                <button
                                  className="small-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    focusQueueItem(entry.eventId!);
                                  }}
                                >
                                  View in queue →
                                </button>
                              </p>
                            )}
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
