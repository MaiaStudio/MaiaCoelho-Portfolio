import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, DM_Mono } from "next/font/google";
import "@/components/sites/maiacoelho/maiacoelho.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bricolage",
  display: "swap",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f0f0e",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://maiacoelho.design"),
  alternates: {
    canonical: "/",
  },
  title: "MaiaCoelho | Design & Motion Studio",
  description:
    "MaiaCoelho is a design and motion studio. We design, build, host and look after websites, web apps and digital experiences with real care.",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
    },
  },
  openGraph: {
    type: "website",
    siteName: "MaiaCoelho",
    locale: "en_US",
    url: "https://maiacoelho.design/",
    title: "MaiaCoelho | Design & Motion Studio",
    description:
      "Websites, made with real care. We design, build, host and look after websites, web apps and digital experiences.",
    images: [
      {
        url: "/sites/maiacoelho/og-maiacoelho.jpg",
        width: 1200,
        height: 630,
        alt: "MaiaCoelho — Design & Motion Studio.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "MaiaCoelho | Design & Motion Studio",
    description:
      "Websites, made with real care. We design, build, host and look after websites, web apps and digital experiences.",
    images: [
      {
        url: "/sites/maiacoelho/og-maiacoelho.jpg",
        alt: "MaiaCoelho — Design & Motion Studio.",
      },
    ],
  },
  icons: {
    icon: [
      { url: "/sites/maiacoelho/icons/favicon.svg", type: "image/svg+xml" },
      { url: "/sites/maiacoelho/icons/favicon.ico", sizes: "48x48" },
    ],
    apple: "/sites/maiacoelho/icons/apple-touch-icon.png",
  },
  manifest: "/sites/maiacoelho/site.webmanifest",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["Organization", "ProfessionalService"],
      "@id": "https://maiacoelho.design/#organization",
      name: "MaiaCoelho",
      legalName: "MaiaCoelho",
      url: "https://maiacoelho.design/",
      logo: "https://maiacoelho.design/sites/maiacoelho/icons/icon-512.png",
      image: "https://maiacoelho.design/sites/maiacoelho/og-maiacoelho.jpg",
      description:
        "Design & motion studio. Design, build, care and transform: websites, web apps and digital experiences, with real care before and after launch.",
      email: "hello@maiacoelho.design",
      foundingDate: "2026",
      address: {
        "@type": "PostalAddress",
        addressLocality: "São Paulo",
        addressCountry: "BR",
      },
      areaServed: { "@type": "Country", name: "Brazil" },
      knowsAbout: [
        "Web design",
        "Social media design",
        "Brand design",
        "Motion design",
        "Website development",
        "Landing pages",
        "Digital experiences",
        "Web hosting",
        "Website maintenance",
        "Website redesign",
      ],
      hasPart: [
        {
          "@type": "CreativeWork",
          name: "River Hawks",
          url: "https://maiacoelho.design/riverhawks",
          dateCreated: "2026",
          description:
            "A concept redesign for a college and its athletics department, the Umpqua River Hawks. We modernized the layout and improved the information hierarchy, making the site more fluid—both in terms of navigation and the presentation of information.",
        },
        {
          "@type": "CreativeWork",
          name: "Awaken Bakery",
          url: "https://maiacoelho.design/awaken",
          dateCreated: "2026",
          description:
            "A redesign project, making the 100% gluten-free bakery more modern and welcoming.",
        },
        {
          "@type": "CreativeWork",
          name: "Iron Physique",
          url: "https://maiacoelho.design/ironphysique",
          dateCreated: "2026",
          description:
            'A redesign project for an authentic, "old-school" gym, conveying the strong culture they embody.',
        },
        {
          "@type": "CreativeWork",
          name: "FrogTape",
          url: "https://maiacoelho.design/frogtape",
          dateCreated: "2026",
          description:
            "A conceptual, fun, and cheerful project that interactively demonstrates the power of FrogTape.",
        },
        {
          "@type": "CreativeWork",
          name: "VivaHype",
          dateCreated: "2026",
          description: "Presentation of the new Hype beverage line in motion",
        },
      ],
    },
  ],
};

const jsonLdHtml = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${dmMono.variable}`}>
      <head>
        <noscript>
          <style>{`
            html, body { overflow: auto; height: auto; }
            .page { position: static; }
            .stage, .vignette, .cross, .hud, .cursor-label, .aim, .sheet { display: none; }
            .index { position: static; width: auto; height: auto; overflow: visible; clip-path: none; white-space: normal;
              max-width: 760px; margin: 0 auto; padding: 10vh 24px; font-size: 18px; line-height: 1.55; }
          `}</style>
        </noscript>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdHtml }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
