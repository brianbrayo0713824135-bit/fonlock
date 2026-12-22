import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://fonlock.ispflow.co.ke/",
      changeFrequency: "monthly",
      priority: 1,
    },
  ];
}
