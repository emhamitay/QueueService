/**
 * Authentication Service
 * Handles admin login and token verification
 */

import type { IAuthService, TokenPayload } from "../interfaces";
import { getConfig } from "../config";

/**
 * Implements JWT-based authentication for admin access
 */
export class AuthService implements IAuthService {
  private get config() {
    return getConfig();
  }

  /**
   * Authenticate admin user with username and password
   * Returns token and expiry if credentials are valid
   */
  login(username: string, password: string): { token: string; expiresIn: number } | null {
    if (
      username !== this.config.adminUsername ||
      password !== this.config.adminPassword
    ) {
      return null;
    }

    const payload: TokenPayload = {
      sub: username,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor((Date.now() + this.config.tokenExpiryMs) / 1000),
    };

    const token = this.encodeToken(payload);
    return {
      token,
      expiresIn: this.config.tokenExpiryMs,
    };
  }

  /**
   * Verify token validity (checks expiration)
   */
  verifyToken(token: string): boolean {
    const payload = this.decodeToken(token);
    if (!payload) return false;

    // Check expiration
    const now = Math.floor(Date.now() / 1000);
    return payload.exp > now;
  }

  /**
   * Decode and return token payload if valid
   */
  decodeToken(token: string): TokenPayload | null {
    try {
      // Simple base64 JWT decode (not cryptographically verified, for MVP)
      // In production, use proper JWT library with signature verification
      const parts = token.split(".");
      if (parts.length !== 3) return null;

      const payload = JSON.parse(
        Buffer.from(parts[1]!, "base64").toString()
      );

      // Validate payload structure
      if (
        typeof payload.sub !== "string" ||
        typeof payload.iat !== "number" ||
        typeof payload.exp !== "number"
      ) {
        return null;
      }

      return payload as TokenPayload;
    } catch {
      return null;
    }
  }

  /**
   * Encode token payload (simplified JWT for MVP)
   * In production, use proper JWT library with HMAC signature
   */
  private encodeToken(payload: TokenPayload): string {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
      "base64"
    );
    const body = Buffer.from(JSON.stringify(payload)).toString("base64");

    // In MVP: simple concatenation. Production should use HMAC-SHA256
    const signature = Buffer.from(
      `${header}.${body}.${this.config.jwtSecret}`
    )
      .toString("base64")
      .slice(0, 43); // Truncate to typical JWT signature length

    return `${header}.${body}.${signature}`;
  }
}

/**
 * Singleton instance
 */
export const authService = new AuthService();
