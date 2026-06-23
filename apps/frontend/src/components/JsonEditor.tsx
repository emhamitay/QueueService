/**
 * JsonEditor Component
 * CodeMirror-based JSON editor with syntax highlighting, inline lint
 * errors, and a one-click Format (prettify) button.
 *
 * Lazy-loaded by consumers so CodeMirror stays out of the initial bundle.
 */

import { useCallback } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { json, jsonParseLinter } from "@codemirror/lang-json";
import { lintGutter, linter } from "@codemirror/lint";

const extensions = [json(), linter(jsonParseLinter()), lintGutter()];

interface JsonEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Called whenever validity changes; null = valid, string = error message. */
  onValidate?: (error: string | null) => void;
  rows?: number;
  disabled?: boolean;
}

export default function JsonEditor({
  value,
  onChange,
  onValidate,
  rows = 6,
  disabled = false,
}: JsonEditorProps) {
  const handleChange = useCallback(
    (next: string) => {
      onChange(next);
      if (onValidate) {
        try {
          JSON.parse(next);
          onValidate(null);
        } catch (e) {
          onValidate(e instanceof Error ? e.message : "Invalid JSON");
        }
      }
    },
    [onChange, onValidate]
  );

  const handleFormat = useCallback(() => {
    try {
      const formatted = JSON.stringify(JSON.parse(value), null, 2);
      onChange(formatted);
      onValidate?.(null);
    } catch {
      // Leave content untouched; the linter already surfaces the error.
    }
  }, [value, onChange, onValidate]);

  return (
    <div className="json-editor">
      <CodeMirror
        value={value}
        onChange={handleChange}
        extensions={extensions}
        editable={!disabled}
        minHeight={`${rows * 1.5}rem`}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          highlightActiveLine: !disabled,
        }}
      />
      <button
        type="button"
        className="json-editor-format"
        onClick={handleFormat}
        disabled={disabled}
        title="Reformat (prettify) the JSON"
      >
        Format
      </button>
    </div>
  );
}
