import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../operations/styles.css";
import "../operations/collections.css";

export const metadata: Metadata = {
  title: "Xenora Inventory",
  description: "Manage Xenora shop stock and fulfillment.",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
