import { renderIcon } from "@/lib/icon";

const SIZES: Record<string, [number, number]> = {
  "icon-192.png": [192, 0],
  "icon-512.png": [512, 0],
  "icon-maskable-512.png": [512, 70],
};

export const dynamic = "force-static";

export function generateStaticParams() {
  return Object.keys(SIZES).map((name) => ({ name }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const s = SIZES[name];
  if (!s) return new Response("Not found", { status: 404 });
  return renderIcon(s[0], s[1]);
}
