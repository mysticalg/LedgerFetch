import { defineManifest } from "@crxjs/vite-plugin";
import { defaultConnectors } from "@ledgerfetch/shared";

const toMatchPattern = (origin: string) => {
  const url = new URL(origin);
  return `${url.protocol}//${url.host}/*`;
};

const createHostPatterns = (apiOrigin?: string) =>
  Array.from(
    new Set([
      ...defaultConnectors.flatMap((connector) => connector.hostPatterns),
      ...(apiOrigin ? [toMatchPattern(apiOrigin)] : []),
    ]),
  );

const createManifest = (
  apiOrigin?: string,
  appOrigin?: string,
  version = "0.1.0",
) => {
  const hostPatterns = createHostPatterns(apiOrigin);
  const contentScriptMatches = Array.from(
    new Set(defaultConnectors.flatMap((connector) => connector.hostPatterns)),
  );

  return defineManifest({
    manifest_version: 3,
    name: "LedgerFetch",
    short_name: "LedgerFetch",
    description:
      "Capture invoices from supported portals, review metadata, and move clean records into accounting workflows.",
    version,
    minimum_chrome_version: "116",
    homepage_url: appOrigin,
    action: {
      default_popup: "popup.html",
      default_title: "Capture invoices with LedgerFetch",
    },
    background: {
      service_worker: "src/background/index.ts",
      type: "module",
    },
    side_panel: {
      default_path: "sidepanel.html",
    },
    options_page: "options.html",
    permissions: ["storage", "sidePanel"],
    host_permissions: hostPatterns,
    content_scripts: [
      {
        matches: contentScriptMatches,
        js: ["src/content/index.ts"],
        run_at: "document_idle",
      },
    ],
    icons: {
      16: "icons/icon-16.png",
      32: "icons/icon-32.png",
      48: "icons/icon-48.png",
      128: "icons/icon-128.png",
    },
  });
};

export default createManifest;
