# Skylark

Skylark is a Flue agent that checks current weather with Open-Meteo and
recommends suitable activities. Open-Meteo does not require an API key for this
starter.

## Setup

```sh
cp .env.example .env
# Add OPENROUTER_API_KEY to .env
npm run typecheck
npx flue run skylark --target node \
  --input '{"message":"What should I do outside in Portland, Oregon today?"}'
```

## Run locally

```sh
npm run dev
curl http://localhost:3583/health
```

## OpenTelemetry

Skylark writes OpenTelemetry spans and metrics to
`telemetry/otel.ndjson` by default. Set `OTEL_FILE_EXPORTER_PATH` to choose a
new location; the telemetry directory is ignored by Git.

Set an OTLP/HTTP endpoint to send the same data to your provider in parallel:

```sh
# The generic endpoint appends /v1/traces and /v1/metrics.
OTEL_EXPORTER_OTLP_ENDPOINT=https://your-otlp-provider.example
OTEL_EXPORTER_OTLP_HEADERS=authorization=Bearer%20your-token
OTEL_SERVICE_NAME=skylark-weather-agent
```

Skylark uses `@flue/opentelemetry` to produce OpenTelemetry GenAI telemetry.
Set `OTEL_GENAI_CAPTURE_CONTENT=true` only after approving the data policy for
both exporters. It captures model inputs, outputs, system instructions, and
tool values; content capture defaults to `false` in `.env.example`.
