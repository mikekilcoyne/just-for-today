"use client";

import dynamic from "next/dynamic";

const BriefClient = dynamic(() => import("./BriefClient"), {
  ssr: false,
  loading: () => (
    <main className="brief min-h-screen px-4 py-16">
      <div className="mx-auto max-w-xl">
        <p className="brief-label">Just for Today</p>
        <p className="mt-3 text-stone-500">Loading your brief…</p>
      </div>
    </main>
  ),
});

export default function Page() {
  return <BriefClient />;
}
