import type { MetadataRoute } from "next";
import { getAppOrigin } from "@/lib/seo";

const PUBLIC_ROUTES: ReadonlyArray<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "/", changeFrequency: "weekly", priority: 1.0 },
  { path: "/demo", changeFrequency: "weekly", priority: 0.9 },
  { path: "/pricing", changeFrequency: "weekly", priority: 0.85 },
  { path: "/dossier/soc2-automation", changeFrequency: "weekly", priority: 0.85 },
  { path: "/dossier/uptime-monitoring", changeFrequency: "weekly", priority: 0.85 },
  { path: "/dossier/transactional-email", changeFrequency: "weekly", priority: 0.85 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.4 },
  { path: "/terms", changeFrequency: "monthly", priority: 0.4 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getAppOrigin();
  const lastModified = new Date();

  return PUBLIC_ROUTES.map((route) => ({
    url: `${origin}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
