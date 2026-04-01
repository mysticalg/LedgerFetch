import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";
import { z } from "zod";

export type SmtpProviderConfig = {
  name: string;
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
};

const loadWorkspaceEnv = () => {
  const candidates = [
    resolve(process.cwd(), ".env.production"),
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../.env.production"),
    resolve(process.cwd(), "../.env"),
    resolve(process.cwd(), "../../.env.production"),
    resolve(process.cwd(), "../../.env"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      loadEnv({ path: candidate });
      break;
    }
  }
};

loadWorkspaceEnv();

const smtpSecureSchema = z
  .union([z.string(), z.boolean()])
  .transform((value) => value === true || value === "true");

const envSchema = z.object({
  API_ORIGIN: z.url().default("http://localhost:4000"),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.url().default("http://localhost:5173"),
  EXTENSION_APP_ORIGIN: z.url().optional(),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  ACCOUNTING_ENCRYPTION_KEY: z.string().min(32),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: smtpSecureSchema.default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().min(1),
  SMTP_FALLBACK_1_HOST: z.string().optional(),
  SMTP_FALLBACK_1_PORT: z.coerce.number().int().positive().optional(),
  SMTP_FALLBACK_1_SECURE: smtpSecureSchema.optional(),
  SMTP_FALLBACK_1_USER: z.string().optional(),
  SMTP_FALLBACK_1_PASS: z.string().optional(),
  SMTP_FALLBACK_1_FROM: z.string().optional(),
  SMTP_FALLBACK_2_HOST: z.string().optional(),
  SMTP_FALLBACK_2_PORT: z.coerce.number().int().positive().optional(),
  SMTP_FALLBACK_2_SECURE: smtpSecureSchema.optional(),
  SMTP_FALLBACK_2_USER: z.string().optional(),
  SMTP_FALLBACK_2_PASS: z.string().optional(),
  SMTP_FALLBACK_2_FROM: z.string().optional(),
  SMTP_FALLBACK_3_HOST: z.string().optional(),
  SMTP_FALLBACK_3_PORT: z.coerce.number().int().positive().optional(),
  SMTP_FALLBACK_3_SECURE: smtpSecureSchema.optional(),
  SMTP_FALLBACK_3_USER: z.string().optional(),
  SMTP_FALLBACK_3_PASS: z.string().optional(),
  SMTP_FALLBACK_3_FROM: z.string().optional(),
  S3_ENDPOINT: z.string().min(1),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: smtpSecureSchema.default(true),
  MAGIC_LINK_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  QUICKBOOKS_CLIENT_ID: z.string().optional(),
  QUICKBOOKS_CLIENT_SECRET: z.string().optional(),
  QUICKBOOKS_REDIRECT_URI: z.string().optional(),
  XERO_CLIENT_ID: z.string().optional(),
  XERO_CLIENT_SECRET: z.string().optional(),
  XERO_REDIRECT_URI: z.string().optional(),
  XERO_SCOPES: z
    .string()
    .default(
      "openid profile email offline_access accounting.invoices accounting.contacts accounting.attachments",
    ),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

const parseOriginList = (value?: string) =>
  value
    ?.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean) ?? [];

const isLoopbackOrigin = (value: string) => {
  try {
    const url = new URL(value);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
};

const looksLikePlaceholder = (value: string, fragments: string[]) =>
  fragments.some((fragment) => value.toLowerCase().includes(fragment));

const buildSmtpProvider = (input: {
  name: string;
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  from?: string;
}) => {
  if (!input.host) {
    return null;
  }

  return {
    name: input.name,
    host: input.host,
    port: input.port ?? 587,
    secure: input.secure ?? false,
    user: input.user,
    pass: input.pass,
    from: input.from ?? "",
  } satisfies SmtpProviderConfig;
};

const assertOptionalProviderShape = (
  index: number,
  input: {
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    pass?: string;
    from?: string;
  },
) => {
  const hasAnyValue = [
    input.host,
    input.port,
    input.secure,
    input.user,
    input.pass,
    input.from,
  ].some((value) => value !== undefined && value !== "");

  if (!hasAnyValue) {
    return;
  }

  if (!input.host) {
    throw new Error(
      `SMTP_FALLBACK_${index}_HOST is required when configuring SMTP fallback ${index}`,
    );
  }

  if (!input.from) {
    throw new Error(
      `SMTP_FALLBACK_${index}_FROM is required when configuring SMTP fallback ${index}`,
    );
  }
};

const rawConfig = envSchema.parse(process.env);

const fallbackProviderInputs = [
  {
    host: rawConfig.SMTP_FALLBACK_1_HOST,
    port: rawConfig.SMTP_FALLBACK_1_PORT,
    secure: rawConfig.SMTP_FALLBACK_1_SECURE,
    user: rawConfig.SMTP_FALLBACK_1_USER,
    pass: rawConfig.SMTP_FALLBACK_1_PASS,
    from: rawConfig.SMTP_FALLBACK_1_FROM,
  },
  {
    host: rawConfig.SMTP_FALLBACK_2_HOST,
    port: rawConfig.SMTP_FALLBACK_2_PORT,
    secure: rawConfig.SMTP_FALLBACK_2_SECURE,
    user: rawConfig.SMTP_FALLBACK_2_USER,
    pass: rawConfig.SMTP_FALLBACK_2_PASS,
    from: rawConfig.SMTP_FALLBACK_2_FROM,
  },
  {
    host: rawConfig.SMTP_FALLBACK_3_HOST,
    port: rawConfig.SMTP_FALLBACK_3_PORT,
    secure: rawConfig.SMTP_FALLBACK_3_SECURE,
    user: rawConfig.SMTP_FALLBACK_3_USER,
    pass: rawConfig.SMTP_FALLBACK_3_PASS,
    from: rawConfig.SMTP_FALLBACK_3_FROM,
  },
];

fallbackProviderInputs.forEach((provider, index) =>
  assertOptionalProviderShape(index + 1, provider),
);

const smtpProviders = [
  buildSmtpProvider({
    name: "primary",
    host: rawConfig.SMTP_HOST,
    port: rawConfig.SMTP_PORT,
    secure: rawConfig.SMTP_SECURE,
    user: rawConfig.SMTP_USER,
    pass: rawConfig.SMTP_PASS,
    from: rawConfig.SMTP_FROM,
  }),
  ...fallbackProviderInputs.map((provider, index) =>
    buildSmtpProvider({
      name: `fallback-${index + 1}`,
      ...provider,
    }),
  ),
].filter((provider): provider is SmtpProviderConfig => Boolean(provider));

const corsAllowedOrigins = Array.from(
  new Set(
    [
      rawConfig.WEB_ORIGIN,
      rawConfig.EXTENSION_APP_ORIGIN,
      ...parseOriginList(rawConfig.CORS_ALLOWED_ORIGINS),
    ].filter((origin): origin is string => Boolean(origin)),
  ),
);

const configWithDerivedValues = {
  ...rawConfig,
  CORS_ALLOWED_ORIGINS: corsAllowedOrigins,
  SMTP_PROVIDERS: smtpProviders,
};

for (const provider of configWithDerivedValues.SMTP_PROVIDERS) {
  if (Boolean(provider.user) !== Boolean(provider.pass)) {
    throw new Error(
      `${provider.name} SMTP_USER and SMTP_PASS must be provided together`,
    );
  }

  if (!provider.from) {
    throw new Error(`${provider.name} SMTP_FROM must be provided`);
  }
}

const shouldEnforcePublicProductionGuards =
  configWithDerivedValues.NODE_ENV === "production" &&
  ![
    configWithDerivedValues.API_ORIGIN,
    configWithDerivedValues.WEB_ORIGIN,
    ...configWithDerivedValues.CORS_ALLOWED_ORIGINS,
  ].every(isLoopbackOrigin);

if (shouldEnforcePublicProductionGuards) {
  const errors: string[] = [];

  if (
    looksLikePlaceholder(configWithDerivedValues.JWT_SECRET, [
      "replace",
      "changeme",
      "example",
    ])
  ) {
    errors.push("JWT_SECRET must be replaced before public production deployment");
  }

  if (
    looksLikePlaceholder(configWithDerivedValues.ACCOUNTING_ENCRYPTION_KEY, [
      "replace",
      "0123456789abcdef",
      "example",
    ])
  ) {
    errors.push(
      "ACCOUNTING_ENCRYPTION_KEY must be replaced before public production deployment",
    );
  }

  if (
    configWithDerivedValues.SMTP_PROVIDERS.some((provider) =>
      looksLikePlaceholder(provider.host, ["example.com", "localhost"]),
    )
  ) {
    errors.push(
      "SMTP providers must point to real mail hosts in public production",
    );
  }

  if (errors.length > 0) {
    throw new Error(errors.join("; "));
  }
}

export const config = configWithDerivedValues;

export const isAllowedCorsOrigin = (origin: string | undefined) => {
  if (!origin) {
    return true;
  }

  if (config.NODE_ENV !== "production") {
    return true;
  }

  if (config.CORS_ALLOWED_ORIGINS.includes(origin)) {
    return true;
  }

  return origin.startsWith("chrome-extension://");
};
