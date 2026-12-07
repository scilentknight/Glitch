"use client";

import { RotateCw } from "lucide-react";
import { GlitchLogo } from "@/components/ui/Brand";
import { Button } from "@/components/ui/Primitives";

export default function ErrorBoundary({ reset }) {
  return <main className="store-state" role="alert"><GlitchLogo micro /><span className="micro-label">Connection interrupted</span><h1>Signal lost.</h1><p>We couldn’t load this page. Your shopping bag is still here.</p><Button onClick={reset}>Try again <RotateCw size={17} /></Button></main>;
}
