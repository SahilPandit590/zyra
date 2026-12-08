import type { Metadata } from "next";
import { ZyraHomepage } from "@/components/marketing/zyra-homepage";
import { buildPageMetadata, SITE_BRAND } from "@/lib/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: SITE_BRAND.title,
  description: SITE_BRAND.description,
  path: "/",
});

export default function HomePage() {
  return <ZyraHomepage />;
}
