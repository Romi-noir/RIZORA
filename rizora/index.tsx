import { createFileRoute } from "@tanstack/react-router";

import { rizoraApp } from "@/lib/rizora-shell";

// "/" returns the RIZORA app page itself (rizora/index.html), which carries its own
// title, description and social tags.
export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: 'RIZORA — Creator Growth' },
    { name: "description", content: 'Create, share and grow with RIZORA, music and NOIR tools.' },
    { property: "og:title", content: 'RIZORA — Creator Growth' },
    { property: "og:description", content: 'Create, share and grow with RIZORA, music and NOIR tools.' },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  server: { handlers: { GET: () => rizoraApp() } },
});
