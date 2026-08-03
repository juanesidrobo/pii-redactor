# Quickstart n8n

1. Genera una clave distinta para cada cliente con `openssl rand -hex 32`.
2. Configura `API_KEYS_JSON` en la API, por ejemplo
   `{"cliente-a":"CLAVE_DE_64_CARACTERES_HEX"}`.
3. Ejecuta `npm pack` e instala el `.tgz` en una instancia n8n limpia.
4. Reinicia n8n y crea una credencial `PII Redactor API`.
5. Usa una URL HTTPS y la clave asignada exclusivamente a ese cliente.
6. Agrega `PII Redactor` con operación `Redact`.
7. Envía al LLM exclusivamente `maskedText`.
8. Conserva `requestId` fuera del contenido enviado al LLM.
9. Agrega `PII Redactor` con operación `Restore` después del LLM.
10. Ante `404`, `409` o placeholders duplicados, maneja el error según
    [ERRORS.md](ERRORS.md).

Workflow recomendado:

```text
Webhook -> Redact -> LLM -> Restore -> Respond to Webhook
```

Configura `N8N_ENCRYPTION_KEY`, pruning de ejecuciones y una retención mínima.
Evita guardar ejecuciones exitosas y progreso cuando el caso de uso lo permita.
Verifica con datos sintéticos que el historial del nodo LLM solo contiene
placeholders.
