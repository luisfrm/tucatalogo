import { documentPathname } from "@tucatalogo/shared";
import { withSecurityHeaders } from "@tucatalogo/shared/security-headers";
import { createRequestHandler } from "react-router";

import { isPanelAdminPath } from "../app/lib/host";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    const response = await requestHandler(request);

    return withSecurityHeaders(response, {
      surface: isPanelAdminPath(documentPathname(request)) ? "panel-admin" : "storefront",
      environment: env.ENVIRONMENT,
    });
  },
} satisfies ExportedHandler<Env>;
