"use client";
import { useMemo } from "react";
import { SupabaseBackend } from "@/lib/backend/supabase";
import { DemoBackend, SCENARIOS, type DemoScenario } from "@/lib/backend/demo";
import { ClubApp } from "./ClubApp";

export function LiveApp() {
  const backend = useMemo(() => new SupabaseBackend(), []);
  return <ClubApp backend={backend} />;
}

export function DemoApp({ scenario, linkFor = (id) => `/preview?state=${id}` }: { scenario: DemoScenario; linkFor?: (id: DemoScenario) => string }) {
  const backend = useMemo(() => new DemoBackend(scenario), [scenario]);
  const label = SCENARIOS.find((s) => s.id === scenario)?.label;
  return (
    <ClubApp
      key={scenario}
      backend={backend}
      banner={
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-[12px] border border-dashed border-line-2 px-3 py-2 text-[12px] text-muted">
          <span className="font-semibold text-fg">Demo preview · placeholder data</span>
          <span>{label}</span>
          <span className="flex gap-2">
            {SCENARIOS.map((s) => (
              <a key={s.id} href={linkFor(s.id)} className={`underline ${s.id === scenario ? "text-fg" : ""}`}>{s.id}</a>
            ))}
          </span>
        </div>
      }
    />
  );
}
