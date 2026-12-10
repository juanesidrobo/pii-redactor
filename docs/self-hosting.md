# Deployment and operations

Start with the [local quickstart](../QUICKSTART.md). The supplied Compose setup is intended for a single host and a single API instance. Run the commands below from the checkout on that host with your own `.env` and keys.

## Configuration

Use [`.env.example`](../.env.example) as a reference. Replace all example credentials with generated secrets. Keep `API_KEYS_JSON` on one line, use a different key for each tenant, and keep `.env` private. Existing deployments can use `API_KEY` for one tenant, but should not set both variables.

| Setting | Purpose |
|---|---|
| `API_KEYS_JSON` | Maps each tenant to a key or to two keys during rotation. Keys must be unique and 32–256 characters long. |
| `PII_TTL_SECONDS` | Mapping and idempotency lifetime; defaults to 900 seconds. |
| `DEFAULT_PHONE_COUNTRY` | Country used for national phone numbers when the request does not override it. |
| `RATE_LIMIT_MAX`, `UNAUTHENTICATED_RATE_LIMIT_MAX` | Per-process request limits. |
| `MAX_TEXT_LENGTH`, `BODY_LIMIT` | Input text and HTTP body limits. |
| `TRUST_PROXY_HOPS` | Use `0` for direct loopback access or `1` for the single Caddy proxy shown below. Re-evaluate this setting if the network path changes. |

Compose sets `REDIS_URL` to its internal Redis service and publishes the API on `127.0.0.1:3000`. Editing `PORT` or `REDIS_URL` in `.env` does not override this Compose wiring.

## HTTPS and health checks

For remote n8n clients, set up DNS and a trusted HTTPS reverse proxy. Start with [`deploy/Caddyfile.example`](../deploy/Caddyfile.example), replace the example hostname with your domain, and validate the configuration before reloading Caddy. Keep the API port on loopback and do not publish Redis. If you enable proxy access logging, keep credentials and request bodies out of it.

With the production overlay, Compose rotates container logs:

```bash
docker compose -f compose.yaml -f compose.prod.yaml config --quiet &&
  docker compose -f compose.yaml -f compose.prod.yaml up --build --wait
```

`/live` checks the HTTP process. `/health` checks whether the store is ready. After an update, verify readiness through loopback and through the HTTPS proxy, then run a synthetic Redact/Restore round trip. Review logs privately and avoid sharing request bodies, credentials, and mappings.

## Key rotation and maintenance

- To rotate a key, add a second key for the same tenant, validate the configuration, and recreate only the API. Update the n8n credential and verify it before removing the old key and recreating the API again. To revoke access, remove the applicable key and verify that it is rejected. API recreation may briefly interrupt requests.
- Before updating, record the working revision and keep a protected copy of the working configuration. Review the [changelog](../CHANGELOG.md) for mapping compatibility. If a release changes mapping compatibility, wait for outstanding requests to finish or plan for pending mappings to fail.
- For rollback, restore the previous revision and any compatible configuration, rebuild the API, and repeat the checks. Avoid restarting Redis during routine API-only maintenance. Redis in the supplied setup is ephemeral: restarting it loses pending mappings, and rolling back code does not restore consumed data.
