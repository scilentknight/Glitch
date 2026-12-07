import { GlitchLogo } from "@/components/ui/Brand";

export default function Loading() {
  return <main className="store-state" role="status"><GlitchLogo micro className="loading-mark" /><span className="micro-label">Loading the next signal…</span></main>;
}
