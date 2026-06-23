/**
 * Login Page Component
 * Handles admin authentication
 */

import { useState } from "react";
import { useAuthStore } from "../store/authStore";

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { login, isLoading, error, clearError } = useAuthStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    try {
      await login(username, password);
      setUsername("");
      setPassword("");
      onLoginSuccess?.();
    } catch {
      // Error is already stored in authStore
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h1>Queue Service Admin</h1>
        <p className="subtitle">Enter your credentials to continue</p>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              disabled={isLoading}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={isLoading}
              required
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || !username || !password}
            className="submit-btn"
          >
            {isLoading ? "Logging in..." : "Login"}
          </button>
        </form>

        <p className="footer-text">
          <small>Queue Service v1.0.0</small>
        </p>
      </div>
    </div>
  );
}
