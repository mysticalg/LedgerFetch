import type { FastifyInstance } from "fastify";
import { prisma } from "@ledgerfetch/database";

import { config } from "../config.js";
import { authenticate, createMagicLinkChallenge } from "../lib/auth.js";
import { encryptSecret, hashToken } from "../lib/crypto.js";

type Provider = "quickbooks" | "xero";

const assertProviderConfigured = (provider: Provider) => {
  if (provider === "quickbooks") {
    if (
      !config.QUICKBOOKS_CLIENT_ID ||
      !config.QUICKBOOKS_CLIENT_SECRET ||
      !config.QUICKBOOKS_REDIRECT_URI
    ) {
      throw new Error("QuickBooks OAuth credentials are not configured");
    }
  }

  if (provider === "xero") {
    if (
      !config.XERO_CLIENT_ID ||
      !config.XERO_CLIENT_SECRET ||
      !config.XERO_REDIRECT_URI
    ) {
      throw new Error("Xero OAuth credentials are not configured");
    }
  }
};

const buildAuthorizationUrl = (provider: Provider, state: string) => {
  if (provider === "quickbooks") {
    const url = new URL("https://appcenter.intuit.com/connect/oauth2");
    url.searchParams.set("client_id", config.QUICKBOOKS_CLIENT_ID!);
    url.searchParams.set("redirect_uri", config.QUICKBOOKS_REDIRECT_URI!);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "com.intuit.quickbooks.accounting");
    url.searchParams.set("state", state);
    return url.toString();
  }

  const url = new URL("https://login.xero.com/identity/connect/authorize");
  url.searchParams.set("client_id", config.XERO_CLIENT_ID!);
  url.searchParams.set("redirect_uri", config.XERO_REDIRECT_URI!);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.XERO_SCOPES);
  url.searchParams.set("state", state);
  return url.toString();
};

const exchangeCode = async (provider: Provider, code: string) => {
  const isQuickBooks = provider === "quickbooks";
  const clientId = isQuickBooks
    ? config.QUICKBOOKS_CLIENT_ID!
    : config.XERO_CLIENT_ID!;
  const clientSecret = isQuickBooks
    ? config.QUICKBOOKS_CLIENT_SECRET!
    : config.XERO_CLIENT_SECRET!;
  const redirectUri = isQuickBooks
    ? config.QUICKBOOKS_REDIRECT_URI!
    : config.XERO_REDIRECT_URI!;
  const tokenUrl = isQuickBooks
    ? "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer"
    : "https://identity.xero.com/connect/token";

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!response.ok) {
    throw new Error(`OAuth token exchange failed for ${provider}`);
  }

  return response.json() as Promise<{
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope?: string;
  }>;
};

export const registerIntegrationRoutes = async (app: FastifyInstance) => {
  app.get(
    "/v1/integrations/:provider/start",
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const provider = (request.params as { provider: Provider }).provider;
      if (provider !== "quickbooks" && provider !== "xero") {
        return reply.code(404).send({ error: "Unknown integration provider" });
      }

      assertProviderConfigured(provider);

      const { token } = await createMagicLinkChallenge({
        email: request.auth!.user.email,
        workspaceId: request.auth!.workspace.id,
        workspaceName: request.auth!.workspace.name,
        purpose: `oauth:${provider}`,
      });

      return reply.send({
        authorizationUrl: buildAuthorizationUrl(provider, token),
      });
    },
  );

  app.get("/v1/integrations/quickbooks/callback", async (request, reply) => {
    try {
      assertProviderConfigured("quickbooks");
      const query = request.query as {
        code?: string;
        state?: string;
        realmId?: string;
      };

      if (!query.code || !query.state || !query.realmId) {
        throw new Error("Missing QuickBooks callback parameters");
      }

      const challenge = await prisma.magicLinkChallenge.findUnique({
        where: { tokenHash: hashToken(query.state) },
      });

      if (
        !challenge ||
        challenge.purpose !== "oauth:quickbooks" ||
        challenge.consumedAt ||
        challenge.expiresAt < new Date()
      ) {
        throw new Error("QuickBooks OAuth state is invalid or expired");
      }

      const tokens = await exchangeCode("quickbooks", query.code);
      const companyInfoResponse = await fetch(
        `https://quickbooks.api.intuit.com/v3/company/${query.realmId}/companyinfo/${query.realmId}`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${tokens.access_token}`,
          },
        },
      );

      let tenantName = query.realmId;
      if (companyInfoResponse.ok) {
        const companyInfo = (await companyInfoResponse.json()) as {
          CompanyInfo?: { CompanyName?: string };
        };
        tenantName = companyInfo.CompanyInfo?.CompanyName ?? query.realmId;
      }
      const scope = tokens.scope ?? "com.intuit.quickbooks.accounting";

      await prisma.accountingConnection.upsert({
        where: {
          workspaceId_provider_tenantId: {
            workspaceId: challenge.workspaceId!,
            provider: "QUICKBOOKS",
            tenantId: query.realmId,
          },
        },
        create: {
          workspaceId: challenge.workspaceId!,
          provider: "QUICKBOOKS",
          tenantId: query.realmId,
          tenantName,
          accessTokenEncrypted: encryptSecret(tokens.access_token),
          refreshTokenEncrypted: encryptSecret(tokens.refresh_token),
          scope,
          tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
        },
        update: {
          tenantName,
          accessTokenEncrypted: encryptSecret(tokens.access_token),
          refreshTokenEncrypted: encryptSecret(tokens.refresh_token),
          scope,
          tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
        },
      });

      await prisma.magicLinkChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });

      return reply.redirect(
        `${config.WEB_ORIGIN}/?integration=quickbooks&status=connected`,
      );
    } catch (error) {
      return reply.redirect(
        `${config.WEB_ORIGIN}/?integration=quickbooks&status=error&message=${encodeURIComponent(
          error instanceof Error ? error.message : "Unknown error",
        )}`,
      );
    }
  });

  app.get("/v1/integrations/xero/callback", async (request, reply) => {
    try {
      assertProviderConfigured("xero");
      const query = request.query as { code?: string; state?: string };

      if (!query.code || !query.state) {
        throw new Error("Missing Xero callback parameters");
      }

      const challenge = await prisma.magicLinkChallenge.findUnique({
        where: { tokenHash: hashToken(query.state) },
      });

      if (
        !challenge ||
        challenge.purpose !== "oauth:xero" ||
        challenge.consumedAt ||
        challenge.expiresAt < new Date()
      ) {
        throw new Error("Xero OAuth state is invalid or expired");
      }

      const tokens = await exchangeCode("xero", query.code);
      const scope = tokens.scope ?? config.XERO_SCOPES;
      const connectionsResponse = await fetch("https://api.xero.com/connections", {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          Accept: "application/json",
        },
      });

      if (!connectionsResponse.ok) {
        throw new Error("Unable to load Xero tenants for the connected user");
      }

      const connections = (await connectionsResponse.json()) as Array<{
        tenantId: string;
        tenantName: string;
      }>;

      if (!connections.length) {
        throw new Error("No Xero tenant connections were returned");
      }

      await Promise.all(
        connections.map((tenant) =>
          prisma.accountingConnection.upsert({
            where: {
              workspaceId_provider_tenantId: {
                workspaceId: challenge.workspaceId!,
                provider: "XERO",
                tenantId: tenant.tenantId,
              },
            },
            create: {
              workspaceId: challenge.workspaceId!,
              provider: "XERO",
              tenantId: tenant.tenantId,
              tenantName: tenant.tenantName,
              accessTokenEncrypted: encryptSecret(tokens.access_token),
              refreshTokenEncrypted: encryptSecret(tokens.refresh_token),
              scope,
              tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
            },
            update: {
              tenantName: tenant.tenantName,
              accessTokenEncrypted: encryptSecret(tokens.access_token),
              refreshTokenEncrypted: encryptSecret(tokens.refresh_token),
              scope,
              tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
            },
          }),
        ),
      );

      await prisma.magicLinkChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });

      return reply.redirect(`${config.WEB_ORIGIN}/?integration=xero&status=connected`);
    } catch (error) {
      return reply.redirect(
        `${config.WEB_ORIGIN}/?integration=xero&status=error&message=${encodeURIComponent(
          error instanceof Error ? error.message : "Unknown error",
        )}`,
      );
    }
  });
};
