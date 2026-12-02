# Nwoke — AI-powered notes and business workspace

Nwoke is a Next.js full-stack starter for rich-text notes, Gemini AI assistance, note sharing, workspace analytics and a business hub.

## Included in this codebase

- Next.js App Router + TypeScript
- Clerk authentication
- PostgreSQL + Prisma data models
- TipTap rich-text editor
- Debounced note autosave and version snapshots
- Gemini AI endpoint (server-side key)
- Contextual selected-text research using Google Search
- Shareable read-only note links
- Workspace activity analytics (polls every 10 seconds)
- Business workspaces and project/task schema foundation
- Responsive dark interface

## Requirements

- Node.js 20.9+
- PostgreSQL database (Neon is suitable)
- Clerk application
- Google Gemini API key

## Setup on Windows PowerShell

```powershell
# Extract the ZIP, then enter the project directory
cd C:\path\to\Nwoke

# Install dependencies
npm install

# Create local environment file
Copy-Item .env.example .env

# Open .env and enter DATABASE_URL, Clerk keys and GEMINI_API_KEY
notepad .env

# Generate Prisma client
npx prisma generate

# Create database tables
npx prisma migrate dev --name init

# Start development server
npm run dev
```

Open http://localhost:3000.

## Environment configuration

Set the following values in `.env`:

- `DATABASE_URL`: PostgreSQL connection string
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `GEMINI_API_KEY`
- `GEMINI_MODEL` (defaults to `gemini-2.5-flash`)
- `NEXT_PUBLIC_APP_URL`

Create Clerk sign-in and sign-up URLs using the paths in `.env.example`.

## Main routes

- `/` — marketing landing page
- `/sign-in`, `/sign-up` — authentication
- `/workspace/notes` — notes list
- `/workspace/notes/new` — create a note
- `/workspace/analytics` — activity analytics
- `/workspace/business` — business workspaces
- `/share/[token]` — public read-only shared note

## API routes

- `GET/POST /api/notes`
- `GET/PATCH/DELETE /api/notes/[id]`
- `POST /api/notes/[id]/share`
- `POST /api/ai`
- `GET /api/analytics`
- `POST /api/business`

## Important implementation notes

1. The Gemini API key is used only in server code. Never expose it with a `NEXT_PUBLIC_` prefix.
2. The analytics page refreshes every 10 seconds. This is near-real-time polling, not a WebSocket event stream.
3. The included share flow creates view-only tokens. Add expiry/revocation management before using public links in production.
4. Business workspace creation and project/task data models are included. Full project/task CRUD, team seats, invoicing, CRM, finance and role-based business permissions remain extensions.
5. The editor includes core rich-text controls. Advanced tables, image upload, DOCX/PDF export, voice transcription, real-time multi-user editing, and full-text server search are not yet implemented.
6. Before production, add rate limits, audit logging, CSRF/origin protections where applicable, backup/restore procedures, tests, monitoring, and stricter share-link controls.
7. The current analytics are account-level product-usage metrics, not financial/business KPI analytics.

## Build verification

Run:

```powershell
npm run build
```

Configure real service credentials before running migrations or a production build.
