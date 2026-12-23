import { useEffect } from "react";

import { trackProductView } from "./store-events";

/**
 * `product_view` al montar la ficha (issue 154). En un efecto: nunca corre en
 * render ni en servidor. Se repite al navegar a otro producto (el dedupe por
 * sesión vive en `store-events`).
 */
export function useTrackProductView(productId: string, siteId: string | null): void {
  useEffect(() => {
    trackProductView(productId, { siteId });
  }, [productId, siteId]);
}
