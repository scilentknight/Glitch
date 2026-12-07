import Explorer from "./Explorer";

export const metadata = { title: "Developer reference", robots: { index: false } };

export default function Docs() {
  return <main className="glitch-docs">
    <header><span>GLITCH / DEVELOPER ACCESS</span><h1>API reference</h1>
      <p>Explore the storefront and merchant APIs. Requests run against this installation.</p>
      <a href="/api-docs/json">OpenAPI 3 specification ↗</a>
    </header>
    <Explorer />
  </main>;
}
