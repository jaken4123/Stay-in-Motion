import { notFound } from "next/navigation";
import { DemoApp } from "@/components/AppShells";
import { DEMO_MODE } from "@/lib/env";
import { SCENARIOS, type DemoScenario } from "@/lib/backend/demo";

export const dynamic = "force-dynamic";

export default async function Preview({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (!DEMO_MODE) notFound(); // preview data never ships to production
  const { state } = await searchParams;
  const scenario = (SCENARIOS.find((s) => s.id === state)?.id ?? "midweek") as DemoScenario;
  return <DemoApp scenario={scenario} />;
}
