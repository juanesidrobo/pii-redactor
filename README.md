# pii-redactor

Detecta y enmascara PII antes de enviar texto a un LLM y restaura los valores
después de recibir la respuesta. Es una capa de protección de mejor esfuerzo,
no una garantía de detección absoluta.

## PII soportada

- Correos con local-part ASCII, dominios IDN/punycode y sufijos ICANN mediante
  `tldts`. SMTPUTF8, quoted local-parts y dominios IP literales están fuera del MVP.
- Teléfonos internacionales válidos mediante `libphonenumber-js`, incluyendo
  extensiones. Estados Unidos es el país predeterminado para formatos locales.
- Tarjetas de 13-19 dígitos mediante checksum de Luhn.
- Todas las direcciones IPv4 e IPv6 válidas, incluidos rangos privados y
  especiales. CIDR se enmascara con la IP; los puertos se conservan.
- Solo IBAN, con longitud nacional, estructura y checksum mediante `ibantools`.
- Documentos nacionales con contexto explícito para 18 países.

La cobertura de documentos es explícita por país: no se intenta clasificar
cualquier número como una identificación “global”. Un checksum correcto solo
indica que el formato es plausible; no confirma que el documento exista,
esté vigente o pertenezca a una persona.

Nombres, direcciones postales y organizaciones requieren una futura capa NER.

### Documentos por país

| País | Documento |
| --- | --- |
| Argentina | DNI |
| Australia | TFN |
| Brasil | CPF |
| Canadá | SIN/NAS |
| Chile | RUN |
| China | Resident Identity Number |
| Colombia | Cédula de ciudadanía |
| España | DNI/NIE |
| Estados Unidos | SSN |
| Francia | NIR |
| Alemania | Steuer-ID |
| India | Aadhaar |
| Italia | Codice Fiscale |
| Japón | My Number |
| México | CURP |
| Polonia | PESEL |
| Reino Unido | NINO |
| Sudáfrica | South African ID |

## Desarrollo

Requiere Node.js 22 LTS o posterior.

```bash
npm install
npm test
npm run test:fixtures
npm run metrics
npm run benchmark
npm run demo
```

Los tests incluyen el motor, falsos positivos cruzados, restauración, colisiones
de placeholders, API, autenticación, idempotencia y consumo único del mapa.
Las métricas evalúan todos los detectores contra 159 textos, muestran desglose
por país y fallan si la precisión baja de 99% o el recall baja de 95%.

## API

Copia `.env.example` a tu gestor de variables de entorno y configura al menos:

```text
API_KEYS_JSON={"cliente-a":"una-clave-aleatoria-de-al-menos-32-caracteres"}
REDIS_URL=redis://localhost:6379
```

Inicia el servicio:

```bash
npm start
```

O inicia API y Redis efímero con Docker:

```bash
docker compose up --build
```

### Redact

```http
POST /v1/redact
x-api-key: ...
x-idempotency-key: workflow-execution-123
Content-Type: application/json

{"text":"Escribe a ana@example.com","phoneCountry":"US"}
```

Respuesta:

```json
{
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "maskedText": "Escribe a {{EMAIL_1}}",
  "entitiesFound": { "EMAIL": 1 },
  "phoneCountry": "US",
  "expiresIn": 900
}
```

La API nunca devuelve el mapa ni los valores de las entidades. Solo registra
conteos por tipo y el `requestId`.

`phoneCountry` acepta un código ISO 3166-1 alpha-2 soportado por
`libphonenumber-js`. Si se omite, se usa `US`. Los números con prefijo `+`
se interpretan por su código de llamada independientemente de esa opción.

### Restore

```http
POST /v1/restore
x-api-key: ...
Content-Type: application/json

{
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "text": "Respuesta para {{EMAIL_1}}"
}
```

El mapa se valida y se consume con `GETDEL`: una restauración correcta lo
elimina de Redis inmediatamente. Si expiró o ya fue consumido, la API responde
`404`. Los placeholders modificados por el LLM se dejan intactos y los
placeholders restaurables duplicados se rechazan antes de consumir el mapa.

## Privacidad

- TTL predeterminado de 900 segundos, configurable con `PII_TTL_SECONDS`.
- Redis almacena únicamente el mapa temporal requerido para restaurar.
- No se registran textos, mapas ni valores reales de PII.
- `Restore` consume el mapa una sola vez.
- El límite predeterminado del cuerpo HTTP es 256 KB.
- La API usa claves separadas y rate limiting por cliente.
- Los mapas y claves idempotentes están aislados por cliente.
- `/health` comprueba Redis y `/live` comprueba el proceso API.

No se debe usar `MemoryStore` en producción. Existe únicamente para pruebas.

## n8n

El paquete declara un community node con dos operaciones:

- `Redact`: recibe texto y devuelve `maskedText` y `requestId`.
- `Restore`: recibe la respuesta del LLM y el `requestId` anterior.

La operación `Redact` permite configurar `Default Phone Country`; su valor
predeterminado es `US`.

Configura la credencial `PII Redactor API` con la URL del servicio y su API
key. El nodo exige HTTPS salvo para localhost. Un workflow típico es:

```text
Webhook -> PII Redactor (Redact) -> OpenAI/Anthropic -> PII Redactor (Restore)
```

## Arquitectura

```text
src/detectors/   detectores deterministas
src/redact.js    resolución de spans, enmascarado y restauración local
src/store/       almacenamiento Redis y memoria para pruebas
src/api/         API Express
nodes/           nodo comunitario de n8n
credentials/     credencial de n8n
test/            pruebas y corpus de fixtures
```

Los placeholders son legibles (`{{EMAIL_1}}`, `{{PHONE_1}}`, etc.). Si el
texto ya contiene uno, el contador avanza para evitar colisiones.

## Calidad de fase 1

- 159/159 fixtures pasan en el corpus sintético y de regresión actual.
- Cada detector se evalúa contra todos los textos para encontrar falsos
  positivos cruzados.
- Los spans se comprueban contra la posición exacta del valor esperado.
- Hay pruebas adversariales con entradas largas para detectar regresiones.
- Benchmark de referencia local: p95 de 0.48 ms para 1 KB, 2.77 ms para 10 KB,
  18.98 ms para 100 KB y 114.61 ms para 1 MB.

Estos números describen el entorno y corpus actuales; no representan una
garantía de cobertura absoluta ni de rendimiento en otro hardware.

## Documentación

- [Quickstart n8n](QUICKSTART.md)
- [Errores de la API](ERRORS.md)
- [Limitaciones](LIMITATIONS.md)
- [Runbook de producción](RUNBOOK_PRODUCCION.md)
- [Changelog](CHANGELOG.md)
- [Reporte de seguridad](SECURITY.md)

Para producción usa `compose.yaml` junto con `compose.prod.yaml`, configura
Caddy a partir de `deploy/Caddyfile.example` y completa el checklist de la guía.
