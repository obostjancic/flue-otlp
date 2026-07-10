import { defineTool } from "@flue/runtime";
import * as v from "valibot";

type GeocodingResponse = {
	results?: Array<{
		name: string;
		country?: string;
		admin1?: string;
		latitude: number;
		longitude: number;
	}>;
};

type ForecastResponse = {
	current?: {
		time: string;
		temperature_2m: number;
		apparent_temperature: number;
		precipitation: number;
		weather_code: number;
		wind_speed_10m: number;
	};
	daily?: {
		precipitation_probability_max?: number[];
	};
};

function createUrl(endpoint: string): URL {
	try {
		return new URL(endpoint);
	} catch {
		throw new Error(`Invalid weather API URL: ${endpoint}`);
	}
}

const weatherDescriptions: Record<number, string> = {
	0: "clear sky",
	1: "mainly clear",
	2: "partly cloudy",
	3: "overcast",
	45: "fog",
	48: "rime fog",
	51: "light drizzle",
	53: "moderate drizzle",
	55: "heavy drizzle",
	56: "light freezing drizzle",
	57: "heavy freezing drizzle",
	61: "slight rain",
	63: "moderate rain",
	65: "heavy rain",
	66: "light freezing rain",
	67: "heavy freezing rain",
	71: "slight snow fall",
	73: "moderate snow fall",
	75: "heavy snow fall",
	77: "snow grains",
	80: "slight rain showers",
	81: "moderate rain showers",
	82: "violent rain showers",
	85: "slight snow showers",
	86: "heavy snow showers",
	95: "thunderstorm",
	96: "thunderstorm with slight hail",
	99: "thunderstorm with heavy hail",
};

export const lookupWeather = defineTool({
	name: "lookup_weather",
	description:
		"Look up current conditions and today's rain probability for a city using Open-Meteo. Call this before recommending weather-dependent activities.",
	input: v.object({
		city: v.pipe(v.string(), v.minLength(1, "A city is required.")),
		country: v.optional(v.string()),
	}),
	output: v.object({
		found: v.boolean(),
		location: v.nullable(v.string()),
		currentTemperatureC: v.nullable(v.number()),
		apparentTemperatureC: v.nullable(v.number()),
		conditions: v.nullable(v.string()),
		precipitationMm: v.nullable(v.number()),
		todayPrecipitationProbability: v.nullable(v.number()),
		windSpeedKph: v.nullable(v.number()),
		observedAt: v.nullable(v.string()),
	}),
	async run({ input, signal }) {
		try {
			const placeQuery = [input.city, input.country].filter(Boolean).join(", ");
			const geocodingUrl = createUrl(
				"https://geocoding-api.open-meteo.com/v1/search",
			);
			geocodingUrl.searchParams.set("name", placeQuery);
			geocodingUrl.searchParams.set("count", "1");
			geocodingUrl.searchParams.set("language", "en");
			geocodingUrl.searchParams.set("format", "json");

			const geocodingResponse = await fetch(geocodingUrl, { signal });
			if (!geocodingResponse.ok) {
				throw new Error(
					`Open-Meteo geocoding request failed: ${geocodingResponse.status}`,
				);
			}

			const geocoding = (await geocodingResponse.json()) as GeocodingResponse;
			const place = geocoding.results?.[0];
			if (!place) {
				return {
					found: false,
					location: null,
					currentTemperatureC: null,
					apparentTemperatureC: null,
					conditions: null,
					precipitationMm: null,
					todayPrecipitationProbability: null,
					windSpeedKph: null,
					observedAt: null,
				};
			}

			const forecastUrl = createUrl("https://api.open-meteo.com/v1/forecast");
			forecastUrl.searchParams.set("latitude", String(place.latitude));
			forecastUrl.searchParams.set("longitude", String(place.longitude));
			forecastUrl.searchParams.set(
				"current",
				"temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m",
			);
			forecastUrl.searchParams.set("daily", "precipitation_probability_max");
			forecastUrl.searchParams.set("forecast_days", "1");
			forecastUrl.searchParams.set("timezone", "auto");

			const forecastResponse = await fetch(forecastUrl, { signal });
			if (!forecastResponse.ok) {
				throw new Error(
					`Open-Meteo forecast request failed: ${forecastResponse.status}`,
				);
			}

			const forecast = (await forecastResponse.json()) as ForecastResponse;
			if (!forecast.current) {
				throw new Error("Open-Meteo returned no current conditions.");
			}

			return {
				found: true,
				location: [place.name, place.admin1, place.country]
					.filter(Boolean)
					.join(", "),
				currentTemperatureC: forecast.current.temperature_2m,
				apparentTemperatureC: forecast.current.apparent_temperature,
				conditions:
					weatherDescriptions[forecast.current.weather_code] ??
					"unknown conditions",
				precipitationMm: forecast.current.precipitation,
				todayPrecipitationProbability:
					forecast.daily?.precipitation_probability_max?.[0] ?? null,
				windSpeedKph: forecast.current.wind_speed_10m,
				observedAt: forecast.current.time,
			};
		} catch (error) {
			throw new Error("Weather lookup failed.", { cause: error });
		}
	},
});
