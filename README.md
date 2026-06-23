# Queue Service

A resilient webhook relay service designed to handle incoming leads from external sources (Facebook, Google, etc.) and forward them to a local office server with automatic retry capability.

## Quick Start

```bash
# 1. Install dependencies
bun install

# 2. Copy and configure environment
cp .env.example .env

# 3. Start backend (terminal 1)
bun run dev:server

# 4. Start frontend (terminal 2)  
bun run dev:frontend
```

Open `http://localhost:5173` in your browser and login with the credentials from your `.env` file.

## Features

- **Webhook Ingest**: Accept incoming webhooks at `/api/hook` endpoint
- **Resilient Delivery**: Attempt immediate forwarding to configured office URL  
- **Automatic Retry**: Queue failed deliveries with exponential backoff
- **SQLite Persistence**: Store pending items across server restarts
- **Admin Dashboard**: Web UI for configuration and queue monitoring
- **Token-Based Auth**: Secure admin access with JWT tokens
- **Professional Architecture**: Layered design with clean separation of concerns

## Architecture

### Backend (Elysia + SQLite + Bun)

- `/apps/server/src/index.ts` - HTTP routes and retry worker bootstrap
- `/apps/server/src/services/` - Business logic (AuthService, DeliveryClient, RetryScheduler, WebhookRelayService)
- `/apps/server/src/db.ts` - SQLite persistence layer
- `/apps/server/src/config.ts` - Environment configuration

### Frontend (React 19 + Zustand + Vite)

- `/apps/frontend/src/components/` - React UI components (LoginPage, Dashboard, SettingsPanel, QueueMonitor)
- `/apps/frontend/src/store/` - Zustand state management (auth, settings, queue)
- `/apps/frontend/src/api/client.ts` - Backend API client

### Shared Types

- `/packages/shared/src/index.ts` - TypeScript request/response types and domain models

## Configuration

See `.env.example` for all available environment variables. Key settings:

```env
ADMIN_USERNAME=admin
ADMIN_PASSWORD=changeme123
JWT_SECRET=your-secret-key (min 16 chars)
RETRY_INTERVAL_MS=60000
MAX_RETRIES=10
```

## API Overview

### Public Endpoints

- `POST /api/hook` - Ingest incoming webhook

### Protected Endpoints (require Bearer token)

- `POST /auth/login` - Get authentication token
- `GET /admin/settings` - Get relay configuration
- `POST /admin/settings` - Update relay configuration
- `GET /admin/queue` - List queue items
- `GET /admin/queue/:id` - Get queue item details
- `POST /admin/queue/:id/retry` - Retry single item
- `POST /admin/queue/clear` - Clear failed items

See README-FULL.md for detailed API documentation, retry policy, database schema, and troubleshooting guide.

## Development Scripts

```bash
bun run dev:server    # Start backend dev server
bun run dev:frontend  # Start frontend dev server
bun run build         # Build all packages
bun run lint          # Run linting
```

## Deployment

```bash
bun run build
NODE_ENV=production bun apps/server/dist/index.js
```

See README-FULL.md for complete deployment checklist and production guidelines.

## Project Status

✅ **Phase 1-5 Complete**: Shared types, backend services, HTTP APIs, database layer, retry worker
✅ **Phase 6 Complete**: React admin UI with authentication and queue monitoring  
🚀 **Phase 7 In Progress**: Additional hardening, validation, and documentation

## Next Steps

- [ ] Test webhook flow end-to-end
- [ ] Verify retry policy and exponential backoff
- [ ] Test admin UI with different scenarios
- [ ] Configure for your office server URL
- [ ] Plan deployment strategy

## Support

For issues or questions, refer to the troubleshooting section in README-FULL.md or check logs during development.

---

**Created**: 2025-06-23  
**Built with**: Bun + Elysia + React + Zustand + SQLite
