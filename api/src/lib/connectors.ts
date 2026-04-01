import { prisma } from "@ledgerfetch/database";
import { defaultConnectors } from "@ledgerfetch/shared";

export const ensureConnectorCatalog = async () => {
  await Promise.all(
    defaultConnectors.map((connector) =>
      prisma.connector.upsert({
        where: { code: connector.code },
        create: {
          code: connector.code,
          description: connector.description,
          enabledByDefault: connector.enabledByDefault,
          hostPatterns: connector.hostPatterns,
          name: connector.name,
          selectorHints: connector.selectorHints,
          version: connector.version,
        },
        update: {
          description: connector.description,
          enabledByDefault: connector.enabledByDefault,
          hostPatterns: connector.hostPatterns,
          name: connector.name,
          selectorHints: connector.selectorHints,
          version: connector.version,
        },
      }),
    ),
  );
};

