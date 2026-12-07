"use client";

import dynamic from "next/dynamic";
import "swagger-ui-react/swagger-ui.css";
import "./explorer.css";

const SwaggerUI = dynamic(() => import("swagger-ui-react"), {
  ssr: false,
  loading: () => <p role="status">Loading the API explorer…</p>,
});

export default function Explorer() {
  return <section className="glitch-explorer" aria-label="Interactive API documentation">
    <SwaggerUI url="/api-docs/json" deepLinking displayRequestDuration docExpansion="none"
      defaultModelsExpandDepth={-1} validatorUrl={null} withCredentials={false} />
  </section>;
}
