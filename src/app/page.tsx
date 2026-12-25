import { Suspense } from "react";
import PapaPayHome from "@/components/PapaPayHome";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-2xl px-4 py-12 text-sm text-ink-soft">
          Loading PakkaLoon Courtroom…
        </main>
      }
    >
      <PapaPayHome />
    </Suspense>
  );
}
