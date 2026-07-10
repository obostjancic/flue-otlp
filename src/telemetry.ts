import { appendFileSync, chmodSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { ExportResultCode, type ExportResult } from "@opentelemetry/core";
import type {
	PushMetricExporter,
	ResourceMetrics,
} from "@opentelemetry/sdk-metrics";
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace-base";

type ExportCallback = (result: ExportResult) => void;

type TelemetryRecord =
	| {
			type: "metric";
			exportedAt: string;
			resource: Record<string, unknown>;
			scopeMetrics: ResourceMetrics["scopeMetrics"];
	  }
	| {
			type: "span";
			exportedAt: string;
			resource: Record<string, unknown>;
			scope: ReadableSpan["instrumentationScope"];
			span: {
				name: string;
				kind: ReadableSpan["kind"];
				spanContext: ReturnType<ReadableSpan["spanContext"]>;
				parentSpanContext: ReadableSpan["parentSpanContext"];
				startTime: ReadableSpan["startTime"];
				endTime: ReadableSpan["endTime"];
				status: ReadableSpan["status"];
				attributes: ReadableSpan["attributes"];
				events: ReadableSpan["events"];
				links: ReadableSpan["links"];
			};
	  };

class NdjsonWriter {
	constructor(private readonly path: string) {}

	write(record: TelemetryRecord): Promise<void> {
		try {
			const line = `${JSON.stringify(record, (_key, value) =>
				typeof value === "bigint" ? value.toString() : value,
			)}\n`;
			const directory = dirname(this.path);
			mkdirSync(directory, { mode: 0o700, recursive: true });
			chmodSync(directory, 0o700);
			appendFileSync(this.path, line, { encoding: "utf8", mode: 0o600 });
			chmodSync(this.path, 0o600);
			return Promise.resolve();
		} catch (error) {
			return Promise.reject(error);
		}
	}

	async shutdown(): Promise<void> {}
}

function reportWrites(
	writer: NdjsonWriter,
	records: TelemetryRecord[],
	callback: ExportCallback,
): void {
	void Promise.all(records.map((record) => writer.write(record))).then(
		() => callback({ code: ExportResultCode.SUCCESS }),
		(error: unknown) =>
			callback({
				code: ExportResultCode.FAILED,
				error: error instanceof Error ? error : new Error(String(error)),
			}),
	);
}

function toSpanRecord(span: ReadableSpan): TelemetryRecord {
	return {
		type: "span",
		exportedAt: new Date().toISOString(),
		resource: span.resource.attributes,
		scope: span.instrumentationScope,
		span: {
			name: span.name,
			kind: span.kind,
			spanContext: span.spanContext(),
			parentSpanContext: span.parentSpanContext,
			startTime: span.startTime,
			endTime: span.endTime,
			status: span.status,
			attributes: span.attributes,
			events: span.events,
			links: span.links,
		},
	};
}

export class FileSpanExporter implements SpanExporter {
	constructor(private readonly writer: NdjsonWriter) {}

	export(spans: readonly ReadableSpan[], resultCallback: ExportCallback): void {
		reportWrites(this.writer, spans.map(toSpanRecord), resultCallback);
	}

	async shutdown(): Promise<void> {
		await this.writer.shutdown();
	}
}

export class FileMetricExporter implements PushMetricExporter {
	constructor(private readonly writer: NdjsonWriter) {}

	export(metrics: ResourceMetrics, resultCallback: ExportCallback): void {
		reportWrites(
			this.writer,
			[
				{
					type: "metric",
					exportedAt: new Date().toISOString(),
					resource: metrics.resource.attributes,
					scopeMetrics: metrics.scopeMetrics,
				},
			],
			resultCallback,
		);
	}

	async forceFlush(): Promise<void> {
		await this.writer.shutdown();
	}

	async shutdown(): Promise<void> {
		await this.writer.shutdown();
	}
}

export function createFileExporters(
	path = process.env.OTEL_FILE_EXPORTER_PATH,
): {
	spanExporter: FileSpanExporter;
	metricExporter: FileMetricExporter;
} {
	const writer = new NdjsonWriter(
		resolve(process.cwd(), path ?? "telemetry/otel.ndjson"),
	);
	return {
		spanExporter: new FileSpanExporter(writer),
		metricExporter: new FileMetricExporter(writer),
	};
}
