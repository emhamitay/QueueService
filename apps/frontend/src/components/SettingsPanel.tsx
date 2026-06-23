/**
 * Settings Panel Component
 * Allows admin to configure relay target URL and extra parameters
 */

import { lazy, Suspense, useEffect, useState } from "react";
import { useSettingsStore } from "../store/settingsStore";
import { getQueueHookUrl } from "../api/client";

const JsonEditor = lazy(() => import("./JsonEditor"));

export function SettingsPanel() {
  const queueHookUrl = getQueueHookUrl();
  const { settings, isLoading, isSaving, error, loadSettings, updateSettings, clearError } =
    useSettingsStore();

  const [targetUrl, setTargetUrl] = useState("");
  const [extraParamsJson, setExtraParamsJson] = useState("{}");
  const [headersJson, setHeadersJson] = useState("{}");
  const [enabled, setEnabled] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [extraParamsError, setExtraParamsError] = useState<string | null>(null);
  const [headersError, setHeadersError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (settings) {
      setTargetUrl(settings.targetUrl);
      setExtraParamsJson(JSON.stringify(settings.extraParams, null, 2));
      setHeadersJson(JSON.stringify(settings.headers, null, 2));
      setEnabled(settings.enabled);
    }
  }, [settings]);

  const handleSave = async () => {
    clearError();
    setValidationError(null);
    setSuccessMessage(null);

    try {
      // Validate URL
      if (!targetUrl.trim()) {
        setValidationError("Target URL is required");
        return;
      }

      try {
        new URL(targetUrl);
      } catch {
        setValidationError("Invalid target URL");
        return;
      }

      // Parse JSON fields
      let extraParams: Record<string, unknown>;
      let headers: Record<string, string>;

      try {
        extraParams = JSON.parse(extraParamsJson);
        if (typeof extraParams !== "object" || extraParams === null) {
          throw new Error("Must be an object");
        }
      } catch {
        setValidationError("Invalid extra parameters JSON");
        return;
      }

      try {
        headers = JSON.parse(headersJson);
        if (typeof headers !== "object" || headers === null) {
          throw new Error("Must be an object");
        }
      } catch {
        setValidationError("Invalid headers JSON");
        return;
      }

      await updateSettings({
        targetUrl,
        extraParams,
        headers,
        enabled,
      });

      setSuccessMessage("Settings saved successfully!");
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch {
      // Error already in store
    }
  };

  return (
    <div className="settings-panel">
      <h2>Relay Settings</h2>

      {error && <div className="error-banner">{error}</div>}
      {validationError && <div className="error-banner">{validationError}</div>}
      {successMessage && <div className="success-banner">{successMessage}</div>}

      {isLoading ? (
        <div className="loading">Loading settings...</div>
      ) : (
        <form>
          {/* QueueServer Hook URL (read-only) */}
          <div className="form-group">
            <label htmlFor="queueHookUrl">QueueServer Hook URL</label>
            <input
              id="queueHookUrl"
              type="text"
              value={queueHookUrl}
              readOnly
              disabled
              aria-readonly="true"
            />
            <small>
              Use this URL as the incoming webhook endpoint for external providers.
              <strong> Send a POST request with a JSON body</strong> — the entire body
              is relayed to the target URL below (also via POST).
            </small>
          </div>

          {/* Enable/Disable Toggle */}
          <div className="form-group">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                disabled={isSaving}
              />
              <span>Enable relay service</span>
            </label>
          </div>

          {/* Target URL */}
          <div className="form-group">
            <label htmlFor="targetUrl">Target URL (office endpoint)</label>
            <input
              id="targetUrl"
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="http://office-server:4000/webhook"
              disabled={isSaving}
              required
            />
            <small>Where incoming webhooks will be forwarded</small>
          </div>

          {/* Extra Parameters */}
          <div className="form-group">
            <label htmlFor="extraParams">Extra Parameters (JSON)</label>
            <Suspense fallback={<div className="loading">Loading editor…</div>}>
              <JsonEditor
                value={extraParamsJson}
                onChange={setExtraParamsJson}
                onValidate={setExtraParamsError}
                rows={6}
                disabled={isSaving}
              />
            </Suspense>
            {extraParamsError && (
              <small className="field-error">Invalid JSON: {extraParamsError}</small>
            )}
            <small>These will be added under "meta" in the forwarded payload</small>
          </div>

          {/* Headers */}
          <div className="form-group">
            <label htmlFor="headers">Additional Headers (JSON)</label>
            <Suspense fallback={<div className="loading">Loading editor…</div>}>
              <JsonEditor
                value={headersJson}
                onChange={setHeadersJson}
                onValidate={setHeadersError}
                rows={4}
                disabled={isSaving}
              />
            </Suspense>
            {headersError && (
              <small className="field-error">Invalid JSON: {headersError}</small>
            )}
            <small>Extra HTTP headers to include in requests</small>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !!extraParamsError || !!headersError}
            className="primary-btn"
          >
            {isSaving ? "Saving..." : "Save Settings"}
          </button>
        </form>
      )}
    </div>
  );
}
