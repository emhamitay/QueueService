/**
 * Queue Monitor Component
 * Displays pending, delivered, and failed webhook items
 */

import { useEffect, useState } from "react";
import { useQueueStore } from "../store/queueStore";
import { useUiStore } from "../store/uiStore";

export function QueueMonitor() {
  const {
    items,
    total,
    pending,
    delivered,
    failed,
    isLoading,
    isPolling,
    error,
    loadQueue,
    startPolling,
    stopPolling,
    retryItem,
    retryAll,
    clearFailed,
    clearByStatus,
  } = useQueueStore();

  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [isFlushing, setIsFlushing] = useState(false);

  const { focusedQueueId, clearFocus } = useUiStore();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "failed" | "delivered">("all");

  useEffect(() => {
    loadQueue();
    startPolling(30000); // Poll every 30 seconds

    return () => {
      stopPolling();
    };
  }, [loadQueue, startPolling, stopPolling]);

  // Deep-link from the Event Log: expand the focused item, or report that it
  // is no longer in the queue (delivered/cleared) once loading has settled.
  useEffect(() => {
    if (!focusedQueueId) return;
    const exists = items.some((item) => item.id === focusedQueueId);
    if (exists) {
      setExpandedId(focusedQueueId);
      setFilter("all");
      setActionMessage(null);
      clearFocus();
    } else if (!isLoading) {
      setActionMessage(
        `Item ${focusedQueueId.slice(0, 8)}… is no longer in the queue (delivered or cleared) — check the Event Log.`
      );
      clearFocus();
    }
  }, [focusedQueueId, items, isLoading, clearFocus]);

  const filteredItems =
    filter === "all"
      ? items
      : items.filter((item) => item.status === filter);

  const handleRetry = async (id: string) => {
    try {
      await retryItem(id);
    } catch {
      // Error already in store
    }
  };

  const handleClearFailed = async () => {
    if (confirm("Clear all failed items? This cannot be undone.")) {
      try {
        await clearFailed();
      } catch {
        // Error already in store
      }
    }
  };

  const handleSendAll = async () => {
    setActionMessage(null);
    setIsFlushing(true);
    try {
      const result = await retryAll();
      setActionMessage(
        `Sent ${result.processed} item(s): ${result.delivered} delivered, ${result.failed} still pending.`
      );
      setTimeout(() => setActionMessage(null), 5000);
    } catch {
      // Error already in store
    } finally {
      setIsFlushing(false);
    }
  };

  const handleClear = async (status: "pending" | "all") => {
    const label = status === "all" ? "ALL" : "pending";
    if (
      confirm(
        `Clear ${label} queue items? This is a dev action and cannot be undone.`
      )
    ) {
      try {
        const cleared = await clearByStatus(status);
        setActionMessage(`Cleared ${cleared} ${label} item(s).`);
        setTimeout(() => setActionMessage(null), 5000);
      } catch {
        // Error already in store
      }
    }
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div className="queue-monitor">
      <div className="queue-header">
        <h2>Queue Monitor</h2>
        <div className="queue-stats">
          <div className="stat">
            <span className="stat-value">{pending}</span>
            <span className="stat-label">Pending</span>
          </div>
          <div className="stat">
            <span className="stat-value">{delivered}</span>
            <span className="stat-label">Delivered</span>
          </div>
          <div className="stat">
            <span className="stat-value">{failed}</span>
            <span className="stat-label">Failed</span>
          </div>
          <div className="stat">
            <span className="stat-value">{total}</span>
            <span className="stat-label">Total</span>
          </div>
        </div>
        <div className="queue-controls">
          <span className="polling-indicator">
            {isPolling ? "🔄 Polling" : "⏸ Paused"}
          </span>
          <button
            onClick={handleSendAll}
            className="primary-btn"
            disabled={isFlushing || pending === 0}
            title="Attempt delivery of all pending items right now, ignoring the retry schedule"
          >
            {isFlushing ? "Sending..." : `Send All Now${pending ? ` (${pending})` : ""}`}
          </button>
          {failed > 0 && (
            <button onClick={handleClearFailed} className="danger-btn">
              Clear Failed
            </button>
          )}
          {pending > 0 && (
            <button onClick={() => handleClear("pending")} className="danger-btn">
              Clear Pending
            </button>
          )}
          {total > 0 && (
            <button onClick={() => handleClear("all")} className="danger-btn">
              Clear All (dev)
            </button>
          )}
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {actionMessage && <div className="success-banner">{actionMessage}</div>}

      {isLoading && !items.length ? (
        <div className="loading">Loading queue...</div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>No queue items</p>
        </div>
      ) : (
        <>
          {/* Filter Tabs */}
          <div className="filter-tabs">
            {["all", "pending", "delivered", "failed"].map((status) => (
              <button
                key={status}
                className={`filter-tab ${filter === status ? "active" : ""}`}
                onClick={() => setFilter(status as any)}
              >
                {status.charAt(0).toUpperCase() + status.slice(1)} ({
                  status === "all"
                    ? total
                    : status === "pending"
                      ? pending
                      : status === "delivered"
                        ? delivered
                        : failed
                })
              </button>
            ))}
          </div>

          {/* Queue Items Table */}
          <div className="queue-table-container">
            <table className="queue-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Attempts</th>
                  <th>Last Error</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => (
                  <tbody key={item.id}>
                    <tr
                      className="queue-row"
                      onClick={() =>
                        setExpandedId(expandedId === item.id ? null : item.id)
                      }
                    >
                      <td className="id-cell">
                        <code>{item.id.slice(0, 8)}...</code>
                      </td>
                      <td>
                        <span className={`badge badge-${item.status}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="date-cell">{formatDate(item.createdAt)}</td>
                      <td className="attempts-cell">
                        {item.attemptCount} / {item.maxRetries}
                      </td>
                      <td className="error-cell">
                        {item.lastError ? item.lastError.slice(0, 40) : "—"}
                      </td>
                      <td className="actions-cell">
                        {item.status === "pending" && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRetry(item.id);
                            }}
                            className="small-btn"
                          >
                            Retry Now
                          </button>
                        )}
                      </td>
                    </tr>

                    {/* Expanded Payload Preview */}
                    {expandedId === item.id && (
                      <tr className="expanded-row">
                        <td colSpan={6}>
                          <div className="payload-preview">
                            <h4>Payload:</h4>
                            <pre>{JSON.stringify(item.payload, null, 2)}</pre>
                            <p className="payload-meta">
                              Next attempt:{" "}
                              {item.nextAttemptAt
                                ? formatDate(item.nextAttemptAt)
                                : "—"}
                            </p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
