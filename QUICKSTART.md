# Self-hosted quickstart

Use a fresh checkout, Docker with the Compose plugin, Bash, OpenSSL, curl, and jq. This walkthrough runs the API and Redis on your machine and uses only synthetic data. You do not need n8n or an LLM to try it.

## Start the API

Run these commands from the repository root. The environment file is created with a generated key and will not overwrite an existing file. Run the block as written so a setup failure prevents startup.

```bash
(
  set -eu
  umask 077
  set -C
  key=$(openssl rand -hex 32)
  printf 'API_KEYS_JSON={"local-demo":"%s"}\nAPI_KEY=\nTRUST_PROXY_HOPS=0\n' "$key" > .env
  unset API_KEY API_KEYS_JSON TRUST_PROXY_HOPS
  docker compose --env-file .env config --quiet
  docker compose --env-file .env up --build --wait
)
```

If `.env` already exists, use a fresh checkout or review your existing configuration before starting Compose. Keep keys out of Git and do not run `docker compose config` without `--quiet` in a shared terminal or log: the rendered configuration contains credentials.

## Try Redact and Restore

This example reads the generated demo key without printing it or putting it in curl's command-line arguments. It assumes the `.env` created above.

```bash
(
  set -euo pipefail
  base=http://127.0.0.1:3000
  key=$(sed -n 's/^API_KEYS_JSON=//p' .env | jq -er '.["local-demo"]')

  post() {
    printf 'x-api-key: %s\n' "$key" | curl --fail --silent --show-error \
      --header @- --header 'Content-Type: application/json' \
      --data "$2" "$base$1"
  }

  curl --fail --silent --show-error "$base/health"
  printf '\n'
  result=$(post /v1/redact '{"text":"Contact demo@example.com"}')
  printf '%s\n' "$result" | jq -e '.maskedText == "Contact {{EMAIL_1}}"' >/dev/null
  printf '%s\n' "$result" | jq '{maskedText, requestId}'
  payload=$(printf '%s\n' "$result" | jq -c '{requestId, text: .maskedText}')
  restored=$(post /v1/restore "$payload")
  printf '%s\n' "$restored" | jq -e '.restoredText == "Contact demo@example.com"' >/dev/null
  printf '%s\n' "$restored" | jq '{restoredText}'
)
```

## Connect n8n

Install `n8n-nodes-pii-redactor@beta` in a self-hosted n8n instance, then create a **PII Redactor API** credential with your API URL and generated key. For n8n running directly on the same host, use `http://127.0.0.1:3000`. If n8n runs in a separate container, its loopback points to that container; use a reachable trusted HTTPS endpoint instead. Follow the [n8n user guide](USER_GUIDE.md) to pass only `maskedText` to the LLM and keep `requestId` for Restore.

See [deployment and operations](docs/self-hosting.md) for HTTPS, configuration, and upgrades. To stop the demo, run `docker compose --env-file .env down`; pending mappings are lost when Redis stops.
