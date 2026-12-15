import type { MetadataRoute } from "next";
import { getAppOrigin } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const origin = getAppOrigin();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/app/"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
