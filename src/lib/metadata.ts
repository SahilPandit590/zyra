import type { Metadata } from "next";

export function getSiteUrl(): string | null {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.APP_URL?.trim();

  if (configured) {
    try {
      const parsed = new URL(configured);
      return parsed.origin;
    } catch {
      return null;
    }
  }

  return process.env.NODE_ENV === "production" ? null : "http://localhost:3000";
}

export const SITE_BRAND = {
  name: "Zyra Solutions",
  shortName: "Zyra",
  title: "Zyra Solutions | Enterprise IT Infrastructure & Workforce Operations",
  description:
    "Enterprise cloud architecture, managed IT infrastructure, and Zyra's department-based employee management, attendance, and work tracking portal.",
  ogImagePath: "/images/zyra-og-image.png",
  ogImageAlt:
    "Zyra Solutions — Reliable IT Systems, Cloud Infrastructure, and Department-Based Workforce Operations",
} as const;

export function buildBaseMetadata(): Metadata {
  const siteUrl = getSiteUrl();

  return {
    ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
    title: {
      default: SITE_BRAND.title,
      template: "%s | Zyra Solutions",
    },
    description: SITE_BRAND.description,
    applicationName: SITE_BRAND.name,
    icons: {
      icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
      shortcut: ["/icon.svg"],
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: SITE_BRAND.name,
      ...(siteUrl ? { url: siteUrl } : {}),
      title: SITE_BRAND.title,
      description: SITE_BRAND.description,
      images: [
        {
          url: SITE_BRAND.ogImagePath,
          width: 1200,
          height: 630,
          alt: SITE_BRAND.ogImageAlt,
          type: "image/png",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: SITE_BRAND.title,
      description: SITE_BRAND.description,
      images: [
        {
          url: SITE_BRAND.ogImagePath,
          alt: SITE_BRAND.ogImageAlt,
        },
      ],
    },
  };
}

export function buildPageMetadata(options: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const siteUrl = getSiteUrl();
  const canonicalUrl = siteUrl ? new URL(options.path, siteUrl).toString() : options.path;

  return {
    title: options.title,
    description: options.description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: SITE_BRAND.name,
      url: canonicalUrl,
      title: options.title,
      description: options.description,
      images: [
        {
          url: SITE_BRAND.ogImagePath,
          width: 1200,
          height: 630,
          alt: SITE_BRAND.ogImageAlt,
          type: "image/png",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: options.title,
      description: options.description,
      images: [
        {
          url: SITE_BRAND.ogImagePath,
          alt: SITE_BRAND.ogImageAlt,
        },
      ],
    },
  };
}
