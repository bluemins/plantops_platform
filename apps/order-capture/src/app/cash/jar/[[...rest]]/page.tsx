import { permanentRedirect } from "next/navigation";

/** 20 L moved to its own tile (owner, 2026-12-19); old links (/cash/jar, /cash/jar/month…) still work. */
export default async function OldJarPage({ params }: { params: Promise<{ rest?: string[] }> }) {
  const { rest = [] } = await params;
  permanentRedirect(["/jar", ...rest.map(encodeURIComponent)].join("/"));
}
