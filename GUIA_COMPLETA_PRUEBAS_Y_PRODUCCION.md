# Guía completa de pruebas, n8n y despliegue de pii-redactor

Esta guía explica cómo validar todo lo construido en `pii-redactor` desde una
máquina Windows, cómo ejecutar el ciclo completo con Redis, cómo instalar y
configurar el nodo en n8n y cómo dejar una VM Ubuntu lista para producción.

La versión cubierta es `n8n-nodes-pii-redactor@0.4.0-beta.1`.

> `pii-redactor` es una capa de protección de mejor esfuerzo. Un resultado de
> 100% sobre el corpus sintético del repositorio no garantiza una detección del
> 100% sobre datos reales. Nunca uses PII real de terceros durante estas pruebas.

## 1. Qué se está probando

El sistema tiene cuatro partes que deben validarse por separado y en conjunto:

1. Motor determinista de detección y enmascarado.
2. API HTTP protegida por API key.
3. Mapa temporal en Redis con expiración y consumo único.
4. Nodo de n8n con operaciones `Redact` y `Restore`.

Tipos estructurados soportados:

| Tipo | Implementación |
| --- | --- |
| Correo | Local-part ASCII, IDN/punycode y sufijos ICANN con `tldts` |
| Teléfono | `libphonenumber-js`, país configurable, fallback `US`, extensiones |
| Tarjeta | 13-19 dígitos, Luhn y rechazo de secuencias triviales |
| IP | IPv4, IPv6, rangos privados/especiales y CIDR |
| IBAN | Longitud nacional, estructura y checksum con `ibantools` |
| Documento nacional | Validadores contextuales para 18 países |

Los nombres, direcciones postales y organizaciones todavía no se detectan.
Eso pertenece a una futura capa NER y queda fuera de esta guía.

## 2. Arquitectura que se debe validar

```text
Cliente o webhook
      |
      v
n8n - PII Redactor (Redact)
      |
      | texto con {{PLACEHOLDERS}}
      v
OpenAI / Anthropic / otro LLM
      |
      v
n8n - PII Redactor (Restore)
      |
      v
Respuesta final con datos restaurados

API pii-redactor ---- Redis efímero
       |                    |
       |                    +-- mapa requestId -> placeholders, TTL 900 s
       +-- nunca devuelve el mapa al workflow
```

Propiedades importantes:

- La API pública nunca devuelve el mapa de PII.
- Redis conserva el mapa durante 900 segundos por defecto.
- `Restore` usa `GETDEL`; el mapa se elimina al consumirlo.
- Una segunda restauración del mismo `requestId` responde `404`.
- Los placeholders alterados por el LLM se dejan sin restaurar.
- Los logs registran conteos y `requestId`, nunca valores detectados.

## 3. Requisitos para Windows

### 3.1 Requisitos mínimos

Instala:

- Windows 10 u 11 de 64 bits.
- PowerShell 5.1 o PowerShell 7.
- Node.js 22 LTS o posterior.
- npm 10 o posterior.
- Docker Desktop con contenedores Linux.
- Git, recomendado aunque la carpeta actual puede ejecutarse sin Git.
- Un editor como Visual Studio Code.

Opcional pero recomendado:

- Windows Terminal.
- Postman, Insomnia o Bruno.
- `jq` dentro de WSL para inspeccionar JSON.
- WSL2 con Ubuntu.

### 3.2 Verificar instalaciones

Abre PowerShell y ejecuta:

```powershell
node --version
npm --version
git --version
docker version
docker compose version
```

Resultados esperados:

- Node muestra `v20.x` o posterior.
- npm responde sin errores.
- Docker muestra cliente y servidor.
- `docker compose version` responde con Compose v2.

Si `docker version` muestra un error relacionado con
`dockerDesktopLinuxEngine`, inicia Docker Desktop y espera a que indique que el
motor está funcionando.

### 3.3 Preparar el proyecto

Desde PowerShell, entra a la carpeta del proyecto:

```powershell
Set-Location "C:\ruta\a\pii-redactor\files"
npm install
```

No guardes `.env` ni API keys en Git.

## 4. Pruebas de la capa determinista

### 4.1 Pruebas unitarias y de integración local

```powershell
npm test
```

Resultado esperado:

```text
tests 20
pass 20
fail 0
```

Esta suite comprueba, entre otras cosas:

- Validadores de documentos nacionales.
- Correos IDN y exclusiones deliberadas.
- Teléfono predeterminado de Estados Unidos.
- Extensiones telefónicas.
- CIDR y puertos.
- Resolución de solapamientos.
- Colisiones de placeholders.
- Restauración exacta.
- API key e idempotencia.
- Contratos de Redis.
- Entradas adversariales largas.

### 4.2 Corpus completo de fixtures

```powershell
npm run test:fixtures
```

Resultado esperado:

```text
Resultado: 159/159 casos pasaron
```

Los fixtures están en `test/fixtures/`:

```text
emails.json
phones.json
creditCards.json
ips.json
ibans.json
nationalIds.json
```

Cada caso verifica:

- Valores esperados.
- Tipo de entidad.
- País y tipo documental cuando aplica.
- Posiciones exactas `start` y `end`.
- Ausencia de spans solapados.
- Falsos positivos producidos por otros detectores.

### 4.3 Métricas y umbrales

```powershell
npm run metrics
```

El comando falla con código distinto de cero si algún detector baja de:

- Precisión: 99%.
- Recall: 95%.

El 100% actual se refiere exclusivamente a los 159 textos sintéticos y de
regresión controlada del repositorio. No publiques esa cifra como garantía
sobre datos reales.

### 4.4 Benchmark

```powershell
npm run benchmark
```

El benchmark informa p50, p95 y p99 para:

- 1 KB.
- 10 KB.
- 100 KB.
- 1 MB.

Referencia observada durante el cierre de fase 1:

| Tamaño | p95 aproximado |
| --- | ---: |
| 1 KB | 0.48 ms |
| 10 KB | 2.77 ms |
| 100 KB | 18.98 ms |
| 1 MB | 114.61 ms |

Los tiempos cambian según CPU, antivirus, carga y virtualización. Guarda una
línea base de la VM de producción y compárala después de cada cambio.

### 4.5 Demo segura

```powershell
npm run demo
```

El demo usa datos sintéticos y solo imprime texto enmascarado y conteos. No debe
imprimir el mapa ni los valores originales.

### 4.6 Auditoría y empaquetado

```powershell
npm audit --audit-level=high
npm pack --dry-run
```

Resultados esperados:

- Cero vulnerabilidades conocidas.
- Tarball `n8n-nodes-pii-redactor-0.4.0-beta.1.tgz` válido.

`--dry-run` revisa el contenido publicable. Para crear realmente el paquete:

```powershell
npm pack
```

## 5. Ejecutar API y Redis localmente

### 5.1 Crear configuración local

Genera una API key de 32 bytes:

```powershell
$apiKey = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$apiKey
```

Copia el archivo de ejemplo:

```powershell
Copy-Item ".env.example" ".env"
```

Edita `.env`:

```dotenv
API_KEYS_JSON={"cliente-local":"REEMPLAZAR_CON_LA_CLAVE_GENERADA"}
REDIS_URL=redis://localhost:6379
PII_TTL_SECONDS=900
DEFAULT_PHONE_COUNTRY=US
RATE_LIMIT_MAX=120
PORT=3000
```

No uses comillas alrededor de los valores salvo que tu herramienta las
requiera. `.env` está excluido por `.gitignore`.

### 5.2 Opción recomendada: Docker Compose

```powershell
docker compose up --build -d
docker compose ps
```

Servicios esperados:

- API en `http://localhost:3000`.
- Redis accesible solo dentro de la red de Compose.

Ver logs:

```powershell
docker compose logs -f api
```

Detener:

```powershell
docker compose down
```

El Redis del Compose usa almacenamiento temporal y no persistente. Reiniciar el
contenedor elimina mapas pendientes. Para este producto es una decisión de
privacidad aceptable, pero cualquier Restore en curso fallará después del
reinicio.

### 5.3 Opción mixta: Redis en Docker y Node en Windows

Levanta solo Redis:

```powershell
docker compose up -d redis
```

Carga las variables en la sesión de PowerShell:

```powershell
$env:API_KEY="REEMPLAZAR_CON_LA_CLAVE_GENERADA"
$env:REDIS_URL="redis://localhost:6379"
$env:PII_TTL_SECONDS="900"
$env:DEFAULT_PHONE_COUNTRY="US"
$env:PORT="3000"
npm start
```

Esta modalidad permite depurar Node.js directamente desde el editor.

## 6. Pruebas manuales de la API

En los ejemplos siguientes, define primero:

```powershell
$baseUrl = "http://localhost:3000"
$apiKey = "REEMPLAZAR_CON_LA_CLAVE_GENERADA"
$headers = @{ "x-api-key" = $apiKey }
```

### 6.1 Health check

```powershell
Invoke-RestMethod -Method Get -Uri "$baseUrl/health"
```

Esperado:

```json
{"status":"ok"}
```

`/health` no requiere API key. No devuelve configuración ni información
sensible.

### 6.2 Redact básico

```powershell
$redactBody = @{
  text = "Contacta a ana@example.com o al (415) 555-0132 ext. 204 desde 10.0.0.5/24"
  phoneCountry = "US"
} | ConvertTo-Json

$redact = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/v1/redact" `
  -Headers $headers `
  -ContentType "application/json" `
  -Body $redactBody

$redact | ConvertTo-Json -Depth 5
```

Comprueba:

- Existe `requestId`.
- `maskedText` no contiene correo, teléfono ni IP.
- La extensión está incluida en `{{PHONE_1}}`.
- El CIDR está incluido en `{{IP_ADDRESS_1}}`.
- `phoneCountry` vale `US`.
- No existe una propiedad `map`.
- No existe una lista con valores originales.

### 6.3 Restore

Simula una respuesta del LLM que conserva placeholders:

```powershell
$llmText = "Enviaremos la confirmación a {{EMAIL_1}}, llamaremos a {{PHONE_1}} y revisaremos {{IP_ADDRESS_1}}."

$restoreBody = @{
  requestId = $redact.requestId
  text = $llmText
} | ConvertTo-Json

$restored = Invoke-RestMethod `
  -Method Post `
  -Uri "$baseUrl/v1/restore" `
  -Headers $headers `
  -ContentType "application/json" `
  -Body $restoreBody

$restored | ConvertTo-Json -Depth 5
```

La respuesta debe contener `restoredText` con los valores originales.

### 6.4 Consumo único

Repite exactamente el Restore anterior. Debe responder HTTP `404` con:

```json
{"error":"mapping_not_found_or_expired"}
```

En PowerShell puedes inspeccionar el error así:

```powershell
try {
  Invoke-RestMethod -Method Post -Uri "$baseUrl/v1/restore" -Headers $headers -ContentType "application/json" -Body $restoreBody
} catch {
  $_.Exception.Response.StatusCode.value__
  $_.ErrorDetails.Message
}
```

### 6.5 Placeholder alterado

Crea un Redact nuevo y cambia `{{EMAIL_1}}` por `{{EMAIL-1}}` antes de Restore.
El valor alterado debe permanecer tal cual. La API no intenta una restauración
aproximada porque podría reinsertar PII en una posición incorrecta.

### 6.6 País telefónico configurable

Prueba un número local británico:

```powershell
$body = @{
  text = "Call 020 7946 0958"
  phoneCountry = "GB"
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "$baseUrl/v1/redact" -Headers $headers -ContentType "application/json" -Body $body
```

Debe producir `{{PHONE_1}}`.

Prueba un país inválido:

```powershell
$body = @{ text = "Call me"; phoneCountry = "XX" } | ConvertTo-Json
```

Debe responder HTTP `400` con un error de país no soportado.

Si `phoneCountry` se omite, la API usa `US`. Los números con prefijo `+` usan
su propio código de llamada sin depender del país predeterminado.

### 6.7 Autenticación

Ejecuta Redact sin `x-api-key` o con una clave incorrecta. Debe responder:

```text
HTTP 401
```

Nunca incluyas la API key en query strings, logs, capturas o nombres de nodos.

### 6.8 Idempotencia

```powershell
$idempotentHeaders = @{
  "x-api-key" = $apiKey
  "x-idempotency-key" = "manual-test-001"
}

$body = @{ text = "Correo ana@example.com"; phoneCountry = "US" } | ConvertTo-Json

$first = Invoke-RestMethod -Method Post -Uri "$baseUrl/v1/redact" -Headers $idempotentHeaders -ContentType "application/json" -Body $body
$second = Invoke-RestMethod -Method Post -Uri "$baseUrl/v1/redact" -Headers $idempotentHeaders -ContentType "application/json" -Body $body

$first.requestId
$second.requestId
```

Ambos `requestId` deben ser iguales.

Reutiliza la misma clave con texto o `phoneCountry` diferente. Debe responder
HTTP `409` con `idempotency_key_reused`.

Usa como clave idempotente en n8n un identificador estable de ejecución, no un
valor derivado del texto ni una PII.

### 6.9 TTL real de Redis

Después de Redact y antes de Restore:

```powershell
docker compose exec redis redis-cli TTL "pii-redactor:tenant:cliente-local:map:$($redact.requestId)"
docker compose exec redis redis-cli EXISTS "pii-redactor:tenant:cliente-local:map:$($redact.requestId)"
```

Esperado:

- `TTL` entre 1 y 900.
- `EXISTS` igual a 1.

Después de Restore:

```powershell
docker compose exec redis redis-cli EXISTS "pii-redactor:tenant:cliente-local:map:$($redact.requestId)"
```

Esperado: `0`.

Para probar expiración rápidamente, cambia temporalmente
`PII_TTL_SECONDS=5`, recrea los contenedores, ejecuta Redact, espera seis
segundos y ejecuta Restore. Debe responder `404`.

```powershell
docker compose up --build -d --force-recreate
```

Restaura el TTL a 900 al terminar.

### 6.10 Límite de tamaño

La API limita de forma predeterminada el JSON HTTP a 256 KB y el texto a
250.000 caracteres. El motor local admite hasta 1.000.000 de caracteres. Envía
un payload mayor en local y comprueba HTTP `413`. No repitas esta prueba contra
producción.

### 6.11 Rate limiting

El valor predeterminado es 120 solicitudes por minuto, cliente y proceso. En
local, envía más de 120 solicitudes sintéticas con la misma clave y comprueba
HTTP `429`. Verifica también que otra clave de cliente siga funcionando.

El rate limiter actual vive en memoria. En una instalación con varias réplicas
se debe sustituir por un store distribuido antes de asumir un límite global.

### 6.12 Verificación de logs sin PII

```powershell
docker compose logs api
```

Los logs pueden contener:

```text
requestId
entitiesFound
errores técnicos
```

No deben contener:

```text
texto original
texto restaurado
correo detectado
teléfono detectado
tarjeta
documento nacional
mapa de placeholders
```

## 7. Instalar y probar el nodo en n8n

Hay dos escenarios: paquete publicado en npm o paquete local todavía no
publicado.

### 7.1 Cuando el paquete esté publicado

En una instancia n8n self-hosted:

1. Abre `Settings`.
2. Abre `Community nodes`.
3. Selecciona `Install`.
4. Escribe `n8n-nodes-pii-redactor`.
5. Confirma la instalación.
6. Reinicia n8n si la interfaz lo solicita.

No instales community nodes no verificados en una instancia que procese datos
reales sin revisar primero el tarball y sus dependencias.

### 7.2 Instalar el tarball local en Windows

Crea el paquete:

```powershell
Set-Location "C:\ruta\a\pii-redactor\files"
npm pack
```

Prepara el directorio de nodos de n8n:

```powershell
$n8nNodes = Join-Path $env:USERPROFILE ".n8n\nodes"
New-Item -ItemType Directory -Force -Path $n8nNodes
Set-Location $n8nNodes
if (-not (Test-Path "package.json")) { npm init -y }
npm install "C:\ruta\a\pii-redactor\files\n8n-nodes-pii-redactor-0.4.0-beta.1.tgz"
```

Inicia o reinicia n8n. Para una prueba local rápida:

```powershell
npx n8n
```

Abre `http://localhost:5678` y busca `PII Redactor` en el selector de nodos.

Si no aparece:

1. Cierra todas las instancias de n8n.
2. Confirma que el paquete existe bajo `%USERPROFILE%\.n8n\nodes\node_modules`.
3. Revisa la salida de inicio de n8n.
4. Verifica que la versión de n8n permita community nodes.
5. Reinstala el tarball y vuelve a iniciar.

### 7.3 Crear credencial en n8n

Crea una credencial `PII Redactor API`:

```text
Base URL: http://host.docker.internal:3000
API Key: la clave de .env
```

Usa `http://localhost:3000` si n8n se ejecuta directamente en Windows.

Usa `http://host.docker.internal:3000` si n8n está en Docker Desktop y la API
está publicada por el host.

En producción usa exclusivamente una URL HTTPS, por ejemplo:

```text
https://pii-api.example.com
```

## 8. Workflow n8n recomendado

### 8.1 Flujo base

```text
Webhook
  -> Edit Fields: Validate Input
  -> PII Redactor: Redact
  -> Edit Fields: Preserve Context
  -> OpenAI / Anthropic
  -> Merge: Response + Request Context
  -> PII Redactor: Restore
  -> Respond to Webhook
```

No conectes directamente el Webhook al LLM. El único texto que debe llegar al
LLM es `maskedText`.

### 8.2 Webhook

Configura:

```text
Method: POST
Path: pii-safe-chat
Response: Using Respond to Webhook node
```

Payload recomendado:

```json
{
  "text": "Contacta a ana@example.com al (415) 555-0132",
  "phoneCountry": "US",
  "preview": false
}
```

No permitas que el cliente suministre directamente `requestId` para Redact.

### 8.3 Validación de entrada

En `Edit Fields` crea:

```text
text = {{$json.body.text}}
phoneCountry = {{$json.body.phoneCountry || 'US'}}
preview = {{$json.body.preview || false}}
```

Añade un nodo `If` o `Code` antes de Redact para rechazar:

- `text` ausente.
- `text` que no sea string.
- Texto vacío si el workflow no lo admite.
- Códigos de país que no tengan dos letras.
- Payloads que excedan el límite acordado.

### 8.4 Nodo PII Redactor: Redact

Configura:

```text
Operation: Redact
Text: {{$json.text}}
Default Phone Country: {{$json.phoneCountry || 'US'}}
Idempotency Key: {{$execution.id}}
Credential: PII Redactor API
```

Salida esperada:

```json
{
  "requestId": "...",
  "maskedText": "Contacta a {{EMAIL_1}} al {{PHONE_1}}",
  "entitiesFound": {
    "EMAIL": 1,
    "PHONE": 1
  },
  "phoneCountry": "US",
  "expiresIn": 900
}
```

### 8.5 Modo preview

Después de Redact añade un nodo `If`:

```text
Condition: {{$json.preview === true}}
```

Rama `true`:

- Responde con `maskedText`, `entitiesFound` y `requestId`.
- No llames al LLM.
- Advierte que el mapa expirará y que ese `requestId` no debe conservarse.

Rama `false`:

- Continúa hacia el LLM.

Para una interfaz de preview real, es preferible hacer una nueva ejecución de
Redact cuando el usuario confirme, en lugar de depender de un mapa próximo a
expirar.

### 8.6 Preservar requestId alrededor del nodo LLM

Muchos nodos LLM reemplazan el JSON de entrada. No asumas que conservarán
`requestId`.

Patrón recomendado:

```text
PII Redactor: Redact
        | \
        |  \-> rama contexto: requestId, entitiesFound
        v
      LLM
        | \
        |  Merge by Position <--- rama contexto
        v
PII Redactor: Restore
```

Antes de ramificar crea estos campos:

```text
requestId = {{$json.requestId}}
maskedText = {{$json.maskedText}}
```

En el nodo `Merge` usa combinación por posición si cada item produce exactamente
una respuesta. Si el LLM puede producir cantidades diferentes de items, usa una
clave de correlación no sensible.

### 8.7 Prompt recomendado para el LLM

System prompt:

```text
El texto puede contener placeholders de privacidad con formato
{{TYPE_NUMBER}}. Debes conservar cada placeholder exactamente, incluyendo
llaves, guiones bajos, tipo, número y mayúsculas. No traduzcas, renombres,
separes, combines ni inventes placeholders. Responde normalmente alrededor de
ellos.
```

User message:

```text
{{$json.maskedText}}
```

Nunca uses `{{$json.text}}`, `{{$json.body.text}}` ni el payload original en el
nodo LLM.

Revisa también campos auxiliares del nodo LLM, herramientas, memoria, tracing y
logs. Ninguno debe recibir el texto original.

### 8.8 Extraer respuesta del LLM

La expresión depende del nodo y versión. Algunos ejemplos posibles:

```text
{{$json.text}}
{{$json.output}}
{{$json.message.content}}
{{$json.choices[0].message.content}}
```

Inspecciona una ejecución sintética y usa el campo exacto de tu nodo.

### 8.9 Nodo PII Redactor: Restore

Configura:

```text
Operation: Restore
Text: expresión con la respuesta textual del LLM
Request ID: {{$json.requestId}}
Credential: PII Redactor API
```

Salida esperada:

```json
{
  "requestId": "...",
  "restoredText": "respuesta con los valores originales"
}
```

### 8.10 Respond to Webhook

Devuelve solo los campos necesarios:

```json
{
  "text": "{{$json.restoredText}}"
}
```

No devuelvas API keys, configuración interna, mapas ni trazas.

### 8.11 Manejo de errores en n8n

Configura un Error Workflow separado. Registra únicamente:

- ID de ejecución.
- Nodo que falló.
- Código HTTP.
- Tipo de error.
- Conteos de entidades si ya existen.

No registres inputs completos ni respuesta restaurada.

Tratamiento recomendado:

| Código | Significado | Acción |
| --- | --- | --- |
| 400 | Input o país inválido | Rechazar sin reintento automático |
| 401 | API key incorrecta | Detener y alertar |
| 404 | Mapa expirado o consumido | No reintentar Restore ciegamente |
| 409 | Clave idempotente reutilizada | Corregir diseño de correlación |
| 429 | Rate limit | Reintentar con backoff y jitter |
| 500 | Error interno o Redis | Reintento limitado; alertar |

Si Restore falla, no envíes la respuesta con placeholders al cliente como si
fuera una respuesta normal. Devuelve un error controlado o solicita reintentar
todo el ciclo desde Redact.

### 8.12 Casos end-to-end recomendados

Ejecuta al menos 30 tickets sintéticos:

1. Solo correo.
2. Solo teléfono estadounidense local.
3. Teléfono internacional con `+`.
4. Teléfono con extensión.
5. Tarjeta con espacios.
6. Tarjeta con salto de línea.
7. IPv4 privada con puerto.
8. IPv6 entre corchetes y puerto.
9. IPv4 con CIDR.
10. IPv6 con CIDR.
11. IBAN con espacios.
12. Correo con dominio Unicode.
13. Documento nacional de cada mercado prioritario.
14. Varias entidades repetidas.
15. Texto sin PII.
16. Placeholder literal preexistente.
17. Placeholder alterado por el LLM.
18. LLM que duplica un placeholder.
19. Ejecución que supera el TTL.
20. Reintento de Redact con la misma clave idempotente.

Comprueba manualmente que el historial de ejecución del nodo LLM solo muestre
placeholders.

## 9. Preparar una VM Ubuntu para producción

### 9.1 Topología recomendada

```text
Internet o n8n
      |
      | HTTPS 443
      v
Caddy / Nginx
      |
      | 127.0.0.1:3000
      v
pii-redactor API
      |
      | red Docker privada
      v
Redis sin puerto público
```

No publiques Redis. No expongas directamente el puerto 3000 a Internet.

### 9.2 Tamaño de VM

Para API y Redis únicamente:

```text
2 vCPU
2-4 GB RAM
25 GB SSD
Ubuntu 24.04 LTS
```

Para API, Redis, n8n y PostgreSQL en la misma VM:

```text
4 vCPU
8 GB RAM como punto de partida
50 GB SSD o más
```

Separar n8n, PostgreSQL y pii-redactor es preferible en producción. Facilita
escalado, aislamiento y mantenimiento.

### 9.2.1 Ejemplo concreto en DigitalOcean

En el panel de DigitalOcean:

1. Crea un proyecto separado para `pii-redactor`.
2. Selecciona `Create` y después `Droplets`.
3. Elige Ubuntu 24.04 LTS x64.
4. Selecciona una región cercana a tu instancia n8n y a tus usuarios.
5. Para API y Redis, comienza con 2 vCPU y 2-4 GB RAM.
6. Selecciona SSD y evita almacenamiento compartido innecesario.
7. Usa autenticación SSH key; no elijas contraseña como método principal.
8. Activa métricas del Droplet.
9. Usa un nombre reconocible como `pii-redactor-prod-01`.
10. Crea el Droplet y anota su IP pública.

Después:

1. Reserva una IP si no quieres que cambie al reemplazar la VM.
2. Crea un Cloud Firewall.
3. Permite SSH `22` únicamente desde tus IP administrativas cuando sea posible.
4. Permite HTTP `80` y HTTPS `443` desde Internet.
5. No permitas `3000` ni `6379`.
6. Asocia el firewall al Droplet.
7. Crea un registro DNS `A` para `pii-api.example.com` apuntando a la IP.
8. Espera propagación DNS antes de solicitar el certificado TLS.

Los backups automáticos del Droplet protegen configuración y sistema, pero no
deben usarse como mecanismo para retener mapas de PII. Redis sigue siendo
efímero. Conserva el código en un repositorio privado y los secretos en un
gestor de secretos; no dependas exclusivamente de una imagen completa de la VM.

Antes de usar crédito estudiantil, configura alertas de facturación y revisa el
costo de Droplet, backups, snapshots, volúmenes y tráfico saliente.

### 9.3 Requisitos antes de crear la VM

Prepara:

- Cuenta cloud con MFA.
- Clave SSH Ed25519.
- Dominio o subdominio, por ejemplo `pii-api.example.com`.
- DNS tipo A apuntando a la IP pública de la VM.
- Repositorio privado o mecanismo seguro para transferir el código.
- API key de producción diferente a desarrollo.
- Plan de rotación de secretos.
- Alertas de disponibilidad.

Generar clave SSH en Windows si no existe:

```powershell
ssh-keygen -t ed25519 -a 100 -C "pii-redactor-production"
```

Protege la clave privada con passphrase.

### 9.4 Crear usuario de despliegue

Conéctate inicialmente con el usuario del proveedor:

```bash
ssh root@IP_DE_LA_VM
```

Actualiza:

```bash
apt update
apt upgrade -y
apt install -y ca-certificates curl gnupg git ufw fail2ban unattended-upgrades caddy
```

Crea usuario:

```bash
adduser deploy
usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
```

Abre otra terminal y confirma que puedes entrar antes de cerrar la sesión root:

```bash
ssh deploy@IP_DE_LA_VM
```

No desactives acceso root o contraseña hasta confirmar acceso por clave con el
nuevo usuario.

### 9.5 Firewall

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

No abras `3000` ni `6379`.

Configura también el firewall del proveedor cloud con las mismas reglas.

### 9.6 Instalar Docker Engine

Usa el repositorio oficial:

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
```

```bash
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker deploy
```

Cierra sesión y vuelve a entrar para aplicar el grupo. El grupo `docker` tiene
privilegios equivalentes a root; limita quién pertenece a él.

Verifica:

```bash
docker version
docker compose version
```

### 9.7 Transferir código

Opción recomendada, repositorio privado:

```bash
sudo mkdir -p /opt/pii-redactor
sudo chown deploy:deploy /opt/pii-redactor
git clone URL_DEL_REPOSITORIO_PRIVADO /opt/pii-redactor/app
cd /opt/pii-redactor/app
```

No copies `node_modules`, `.env`, tarballs ni fixtures con datos reales.

Si todavía no tienes repositorio, usa `scp` o un archivo comprimido generado
sin secretos. Convierte el proyecto en repositorio privado antes de automatizar
despliegues.

### 9.8 Crear secretos de producción

Genera API key:

```bash
openssl rand -hex 32
```

Crea `/opt/pii-redactor/app/.env`:

```dotenv
API_KEYS_JSON={"cliente-a":"CLAVE_ALEATORIA_DE_64_CARACTERES_HEX"}
REDIS_URL=redis://redis:6379
PII_TTL_SECONDS=900
DEFAULT_PHONE_COUNTRY=US
RATE_LIMIT_MAX=120
PORT=3000
```

Protege el archivo:

```bash
chmod 600 /opt/pii-redactor/app/.env
```

No reutilices la clave de desarrollo. No la incluyas en imágenes Docker.

### 9.9 Override de Compose para producción

El repositorio ya incluye `compose.prod.yaml`. Revisa en la VM que contenga:

```yaml
services:
  api:
    restart: unless-stopped
    ports:
      - "127.0.0.1:3000:3000"
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"

  redis:
    restart: unless-stopped
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

Levanta:

```bash
cd /opt/pii-redactor/app
docker compose -f compose.yaml -f compose.prod.yaml up --build -d
docker compose -f compose.yaml -f compose.prod.yaml ps
```

Verifica desde la VM:

```bash
curl http://127.0.0.1:3000/health
```

Comprueba que Redis no está publicado:

```bash
sudo ss -lntp
```

No debe existir listener público en `6379` ni `3000`.

### 9.10 TLS con Caddy

Edita `/etc/caddy/Caddyfile`:

```caddyfile
{
    log default {
        format filter {
            wrap json
            fields {
                request>headers delete
            }
        }
    }
}

pii-api.example.com {
    encode zstd gzip

    request_body {
        max_size 1MB
    }

    reverse_proxy 127.0.0.1:3000
}
```

Valida y recarga:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo systemctl status caddy
```

Caddy obtiene y renueva certificados automáticamente si DNS y puertos 80/443
son correctos.

Prueba desde Windows:

```powershell
Invoke-RestMethod -Uri "https://pii-api.example.com/health"
```

No uses certificados autofirmados en producción ni desactives la validación TLS
desde n8n.

### 9.11 SSH y sistema

Después de verificar acceso por clave, revisa `/etc/ssh/sshd_config`:

```text
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
```

Valida antes de reiniciar:

```bash
sudo sshd -t
sudo systemctl reload ssh
```

Mantén una sesión abierta mientras pruebas una nueva conexión para evitar
bloquearte fuera de la VM.

Activa actualizaciones automáticas de seguridad:

```bash
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

### 9.12 Prueba de producción

Usa únicamente datos sintéticos:

```bash
curl -sS https://pii-api.example.com/health
```

```bash
curl -sS \
  -X POST https://pii-api.example.com/v1/redact \
  -H 'content-type: application/json' \
  -H 'x-api-key: REEMPLAZAR' \
  -H 'x-idempotency-key: production-smoke-001' \
  --data '{"text":"Contact synthetic.user@example.com at +1 415 555 0132","phoneCountry":"US"}'
```

Guarda el `requestId` solo para completar la prueba y ejecuta Restore. Después
confirma que Redis ya no contiene la clave.

## 10. Operación y monitoreo

### 10.1 Qué monitorear

- Disponibilidad de `/health`.
- Latencia p50, p95 y p99.
- Respuestas 4xx y 5xx por ruta.
- Conexión a Redis.
- Uso de CPU y memoria.
- Reinicios de contenedores.
- Espacio en disco por logs e imágenes.
- Cantidad agregada de entidades por tipo, sin valores.
- Errores `mapping_not_found_or_expired`.
- Rate limits `429`.

### 10.2 Qué nunca monitorear

- Cuerpo completo de `/v1/redact`.
- Cuerpo completo de `/v1/restore`.
- Headers `x-api-key`.
- Valores de placeholders.
- Mapas Redis.
- Texto original o restaurado.

Desactiva captura automática de cuerpos en proxies, APM, WAF y plataformas de
logs. Revisa también herramientas de tracing de n8n y del proveedor LLM.

### 10.3 Health check externo

Configura una comprobación HTTPS cada minuto contra:

```text
GET https://pii-api.example.com/health
```

Alerta después de varios fallos consecutivos para evitar ruido por reinicios
breves.

### 10.4 Logs

```bash
cd /opt/pii-redactor/app
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m api
docker compose -f compose.yaml -f compose.prod.yaml logs --since 30m redis
sudo journalctl -u caddy --since "30 minutes ago"
```

No pegues logs completos en tickets públicos sin revisarlos.

## 11. Pruebas de carga

Ejecuta carga solo con texto sintético y preferiblemente en staging.

Con `autocannon` desde una máquina separada:

```bash
npx autocannon \
  -c 20 \
  -d 30 \
  -m POST \
  -H "x-api-key: REEMPLAZAR" \
  -H "content-type: application/json" \
  -b '{"text":"Synthetic user test@example.com called +1 415 555 0132","phoneCountry":"US"}' \
  https://pii-api.example.com/v1/redact
```

Antes de la prueba aumenta temporalmente `RATE_LIMIT_MAX` en staging. Cada
Redact crea un mapa temporal; la prueba aumentará memoria Redis hasta que venza
el TTL. Monitorea:

```bash
docker stats
docker compose exec redis redis-cli INFO memory
docker compose exec redis redis-cli DBSIZE
```

Objetivos iniciales razonables deben definirse con tráfico esperado. Como punto
de partida:

- Sin errores 5xx bajo carga nominal.
- p95 estable, sin crecimiento continuo.
- Memoria Redis vuelve a bajar después del TTL.
- No se pierden conexiones a Redis.
- La API vuelve a estado normal después de la prueba.

## 12. Pruebas de fallo y recuperación

Realiza estas pruebas en staging.

### 12.1 Redis detenido

```bash
docker compose stop redis
```

Redact debe fallar de forma controlada; nunca debe devolver texto como si
hubiera almacenado correctamente el mapa.

Restaura:

```bash
docker compose start redis
```

### 12.2 API reiniciada

```bash
docker compose restart api
```

Los mapas continúan en Redis si Redis no se reinició. Comprueba que un Restore
pendiente todavía funciona.

### 12.3 Redis reiniciado

```bash
docker compose restart redis
```

Con la configuración efímera actual, los mapas pendientes se pierden. Restore
debe responder `404`. Documenta este comportamiento para soporte.

### 12.4 Placeholder modificado

Prueba eliminación, duplicación, cambio de número y cambio de llaves. El sistema
solo restaura coincidencias exactas conocidas.

### 12.5 TTL excedido

Simula un LLM lento o una espera mayor al TTL. El workflow debe terminar con un
error explícito y no entregar una respuesta parcialmente restaurada.

## 13. Actualizaciones y rollback

### 13.1 Actualizar

```bash
cd /opt/pii-redactor/app
git fetch --all --prune
git checkout VERSION_O_TAG_APROBADO
docker compose -f compose.yaml -f compose.prod.yaml build --pull
docker compose -f compose.yaml -f compose.prod.yaml up -d
```

Después ejecuta health check y smoke test.

No despliegues directamente una rama cambiante sin tag o commit aprobado.

### 13.2 Rollback

```bash
git checkout VERSION_O_COMMIT_ANTERIOR
docker compose -f compose.yaml -f compose.prod.yaml up --build -d
```

Como Redis es efímero, evita reiniciarlo durante un rollback de API si quieres
preservar mapas que todavía no expiraron.

### 13.3 Rotar API key

Cada cliente admite una clave activa o dos claves durante una rotación. Añade
temporalmente `["CLAVE_ACTUAL","CLAVE_SIGUIENTE"]` en `API_KEYS_JSON`, recrea
la API, actualiza n8n, verifica la nueva clave y elimina la anterior. No
conserves claves antiguas indefinidamente.

## 14. Checklist de salida a producción

### Código y calidad

- [ ] `npm test` pasa.
- [ ] `npm run test:fixtures` muestra 159/159.
- [ ] `npm run metrics` supera 99% precisión y 95% recall.
- [ ] `npm run benchmark` pasa.
- [ ] `npm audit --audit-level=high` no reporta vulnerabilidades críticas o altas.
- [ ] `npm pack --dry-run` contiene únicamente archivos esperados.

### Infraestructura

- [ ] Ubuntu actualizado.
- [ ] Acceso SSH solo por clave.
- [ ] Root y contraseña SSH deshabilitados después de verificar acceso.
- [ ] Firewall cloud y UFW permiten solo 22, 80 y 443.
- [ ] Puerto 3000 enlazado a `127.0.0.1`.
- [ ] Redis no tiene puerto público.
- [ ] HTTPS válido y renovación automática.
- [ ] `.env` tiene permisos 600.
- [ ] API key de producción generada aleatoriamente.
- [ ] Rotación de secretos documentada.
- [ ] Logs Docker tienen rotación.
- [ ] Monitoreo de health, latencia, errores y recursos activo.

### Privacidad

- [ ] No se registran cuerpos HTTP.
- [ ] No se registran mapas ni valores detectados.
- [ ] APM y reverse proxy no capturan PII.
- [ ] Redis usa TTL de 10-15 minutos.
- [ ] Restore consume el mapa una sola vez.
- [ ] Datos sintéticos usados en smoke tests.
- [ ] Documentación indica “mejor esfuerzo”.
- [ ] Política de privacidad y tratamiento revisada legalmente para el mercado.

### n8n

- [ ] Community node instalado desde paquete revisado.
- [ ] Credencial usa HTTPS.
- [ ] API key almacenada en Credentials, no en nodos.
- [ ] `phoneCountry` se configura por workflow.
- [ ] Solo `maskedText` llega al LLM.
- [ ] `requestId` se preserva explícitamente.
- [ ] Prompt obliga a conservar placeholders.
- [ ] Error Workflow no registra PII.
- [ ] Preview evita llamar al LLM.
- [ ] Restore expirado produce error controlado.
- [ ] Se probaron al menos 30 tickets sintéticos.

## 15. Criterio final de aceptación

La instalación puede considerarse lista para una beta controlada cuando:

1. Todas las suites automatizadas pasan.
2. API y Redis funcionan en contenedores reales.
3. TTL y `GETDEL` se verificaron contra Redis real.
4. El nodo está cargado en una instancia n8n real.
5. El workflow completo funciona con un proveedor LLM.
6. El historial del nodo LLM contiene únicamente texto enmascarado.
7. La latencia medida cumple el objetivo del producto.
8. Los logs fueron inspeccionados y no contienen PII.
9. Los fallos de Redis, TTL y placeholders alterados son controlados.
10. La VM solo expone SSH y el reverse proxy en 80/443; 80 se usa para ACME
    y redirección a HTTPS.
11. El equipo entiende que la detección es de mejor esfuerzo.
12. Cada bug encontrado se convierte en un fixture permanente.

Después de cumplir esta lista, el siguiente paso no es activar NER
automáticamente. El siguiente paso recomendado es una beta con 3-5 usuarios,
consentimiento explícito, preview y datos controlados para descubrir casos
límite reales sin ampliar prematuramente la arquitectura.
