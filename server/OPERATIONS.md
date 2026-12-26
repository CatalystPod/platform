# Catalyst Pod request intake
Production Pages project: catalystpod-web. Production branch: claude/confident-faraday-chzxzu (current repository default). Every production push builds and tests the project, deploys to Pages via Wrangler, and checks the public release marker and database health. Other branches never publish to the live domain. Production environment secret: CLOUDFLARE_API_TOKEN (Cloudflare Pages Edit; account-scoped, not D1 access). Do not commit credentials. Restrict the production environment deployment branches to the production branch.

## Backend
The API routes /api/preorders and /api/contact accept bounded same-origin JSON POST submissions with idempotency keys. Earth requests are non-binding preorders; ocean and orbital requests are research interest only. No prices, payment, deposits, or delivery commitments. A reference is issued only after a successful D1 write. Retrying identical details in the same browser session reuses the request key. Production Pages bindings: REQUESTS (D1 catalystpod-requests) and RATE_LIMIT_KEY (encrypted secret). Preview receives neither. /api/health is a non-PII database connectivity check.

## Operations
Access Cloudflare → Storage & databases → D1 → catalystpod-requests → Console. To review requests, query:

```sql
SELECT reference, kind, status, received_at, name, email, company, environment, topic
FROM requests ORDER BY received_at DESC LIMIT 100;
```

Open a particular request's payload with a parameterized query filtered by reference. Update status to reviewing, replied, closed or spam as work progresses. Limit access to authorized operators. Do not copy customer information to public repository issues. No email notification is configured; monitor the database inbox until a verified recipient and delivery service are configured. Define retention, privacy and deletion procedures before scaling intake. Avoid putting confidential information in requests.

## Schema changes
Apply reviewed additive SQL migrations in migrations/ to the production D1 database before deploying dependent code. Deployment credentials intentionally do not have D1 administration permission. Test locally: npm run build && node --test tests/requests.test.mjs (Node 24). Roll back via Pages deployment history if needed; avoid destructive database migrations.
