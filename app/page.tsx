import { InventoryApp } from "./inventory-app";
export const dynamic = "force-dynamic";

export default function InventoryPage() {
  return <InventoryApp storefrontPublicUrl={process.env.STOREFRONT_PUBLIC_URL} />;
}
