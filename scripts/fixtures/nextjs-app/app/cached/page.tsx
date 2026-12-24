import { Suspense } from "react";
import { Cached, Fresh } from "../segments";

export default function Page() {
  return (
    <main>
      <Cached name="one" />
      <Suspense fallback={null}>
        <Fresh />
      </Suspense>
    </main>
  );
}
