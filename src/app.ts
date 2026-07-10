import { instrument } from "@flue/runtime";
import { flue } from "@flue/runtime/routing";
import { createOpenTelemetryInstrumentation } from "@flue/opentelemetry";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import {
	SimpleSpanProcessor,
	type SpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { Hono } from "hono";
import { createFileExporters } from "./telemetry";

function configureTelemetry(): void {
	const hasTraceEndpoint = Boolean(
		process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ??
			process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
	);
	const hasMetricEndpoint = Boolean(
		process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT ??
			process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
	);

	const { spanExporter, metricExporter } = createFileExporters();
	const spanProcessors: SpanProcessor[] = [
		new SimpleSpanProcessor(spanExporter),
	];
	const metricReaders = [
		new PeriodicExportingMetricReader({ exporter: metricExporter }),
	];

	if (hasTraceEndpoint) {
		spanProcessors.push(new SimpleSpanProcessor(new OTLPTraceExporter()));
	}
	if (hasMetricEndpoint) {
		metricReaders.push(
			new PeriodicExportingMetricReader({
				exporter: new OTLPMetricExporter(),
			}),
		);
	}

	const sdk = new NodeSDK({
		serviceName: process.env.OTEL_SERVICE_NAME ?? "skylark-weather-agent",
		spanProcessors,
		metricReaders,
	});
	sdk.start();

	const disposeInstrumentation = instrument(
		createOpenTelemetryInstrumentation({
			content: {
				enabled: process.env.OTEL_GENAI_CAPTURE_CONTENT === "true",
			},
		}),
	);
	let stopped = false;
	const shutdown = async () => {
		if (stopped) {
			return;
		}
		stopped = true;
		disposeInstrumentation();
		await sdk.shutdown();
	};

	process.once("SIGINT", () => void shutdown());
	process.once("SIGTERM", () => void shutdown());
}

configureTelemetry();

const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));
app.route("/", flue());

export default app;
