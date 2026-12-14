# ADR-0001: Cloudflare Workers + Hono + D1 + React Single-Worker Architecture

- **Status:** Accepted
- **Date:** 2026-12-14

## Context
We want a fast, low-cost, TypeScript-native stack for an Asana/Trello clone without maintaining separate backend/frontend deployments, CORS configurations, or heavy ORM codegen pipelines.

## Decision
Use `@cloudflare/vite-plugin` with React 19 on the frontend, Hono with RPC (`hc<AppType>`) for `/api/*`, and Cloudflare D1 with Drizzle ORM for persistence—deployed as a single Cloudflare Worker.

## Consequences
- **Positive:** Zero-config local dev in the real Workers runtime, end-to-end TypeScript inference, generous Cloudflare free tier, instant global edge static asset delivery.
- **Negative:** No built-in real-time subscriptions in D1 (mitigated in Wave 3 using Durable Objects); requires request-scoped DB/Auth instantiation rather than global singletons.
