import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "Campo", manifest: "/campo.webmanifest", icons: { icon: "/icons/campo-192.png", apple: "/icons/campo-192.png" } };
export const viewport: Viewport = { themeColor: "#1b2730", width: "device-width", initialScale: 1 };

/** App de campo: fora do layout administrativo, para abrir e funcionar sem conexão (RF-049). */
export default function FieldLayout({ children }: { children: React.ReactNode }) {
  return <div className="fld">{children}</div>;
}
