import { latestIso } from "../time";
import { disasterCollector } from "./disaster";
import { earthquakeCollector } from "./earthquake";
import { expresswayCollector } from "./expressway";
import { airCollector } from "./air";
import { dustCollector } from "./dust";
import { floodCollector } from "./flood";
import { itsCollector } from "./its";
import { maskSecrets } from "./http";
import { trafficCollector } from "./traffic";
import { weatherCollector } from "./weather";
import type { CollectOptions, Collector, CollectorResult, Provider } from "./types";

export const COLLECTORS: Record<string, Collector> = {
  disaster: disasterCollector,
  traffic: trafficCollector,
  weather: weatherCollector,
  earthquake: earthquakeCollector,
  its: itsCollector,
  expressway: expresswayCollector,
  flood: floodCollector,
  dust: dustCollector,
  air: airCollector,
};

export const PROVIDER_LABEL: Record<Provider, string> = Object.fromEntries(
  Object.values(COLLECTORS).map((c) => [c.provider, c.label]),
) as Record<Provider, string>;

/** 수집기 하나 실행. 예외는 결과 객체로 바꿔 다른 수집기에 영향을 주지 않는다. */
export async function runCollector(c: Collector, now = new Date(), options?: CollectOptions): Promise<CollectorResult> {
  const started = Date.now();
  const base = { provider: c.provider, label: c.label, startedAt: new Date(started).toISOString() };
  try {
    const out = await c.collect(now, options);
    return {
      ...base,
      ...out,
      ok: true,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      sourceLatestAt: latestIso(out.events.map((e) => e.publishedAt ?? e.occurredAt)),
      error: null,
    };
  } catch (e) {
    return {
      ...base,
      events: [],
      fetchedCount: 0,
      skippedCount: 0,
      ok: false,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      sourceLatestAt: null,
      error: maskSecrets(e instanceof Error ? e.message : String(e)),
    };
  }
}

export type { CollectOptions, Collector, CollectorResult, Provider, RawEvent } from "./types";
