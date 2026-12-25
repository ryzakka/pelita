import React, { lazy, Suspense } from "react";
const GeoMap = lazy(() => import("./GeoMap"));
export function OfficeMap(props) {
  return (
    <Suspense fallback={<p>Memuat peta…</p>}>
      <GeoMap {...props} />
    </Suspense>
  );
}
