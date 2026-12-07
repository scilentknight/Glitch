import { Suspense } from "react";
import OrderClient from "./OrderClient";

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <main className="page" style={{ padding: "32px 16px", color: "#e6e6e6" }}>
          Loading order…
        </main>
      }
    >
      <OrderClient />
    </Suspense>
  );
}
