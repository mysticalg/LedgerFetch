import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  config: {
    SMTP_PROVIDERS: [] as Array<{
      name: string;
      host: string;
      port: number;
      secure: boolean;
      user?: string;
      pass?: string;
      from: string;
    }>,
  },
  createTransport: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: state.createTransport,
  },
}));

vi.mock("../config.js", () => ({
  get config() {
    return state.config;
  },
}));

import { sendMagicLinkEmail } from "./mailer.js";

const buildProvider = (overrides: Partial<(typeof state.config.SMTP_PROVIDERS)[number]> = {}) => ({
  name: "primary",
  host: "smtp.primary.test",
  port: 587,
  secure: false,
  user: "primary-user",
  pass: "primary-pass",
  from: "LedgerFetch <primary@example.com>",
  ...overrides,
});

const buildTransport = (overrides: Partial<{
  verify: ReturnType<typeof vi.fn>;
  sendMail: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}> = {}) => ({
  verify: vi.fn().mockResolvedValue(undefined),
  sendMail: vi.fn().mockResolvedValue({ messageId: "test-message-id" }),
  close: vi.fn(),
  ...overrides,
});

describe("mailer", () => {
  beforeEach(() => {
    state.config.SMTP_PROVIDERS = [];
    state.createTransport.mockReset();
  });

  it("falls back to the next provider when the first provider rejects the send", async () => {
    state.config.SMTP_PROVIDERS = [
      buildProvider(),
      buildProvider({
        name: "fallback-1",
        host: "smtp.fallback.test",
        user: "fallback-user",
        pass: "fallback-pass",
        from: "LedgerFetch <fallback@example.com>",
      }),
    ];

    const primaryTransport = buildTransport({
      sendMail: vi.fn().mockRejectedValue(new Error("primary provider blocked send")),
    });
    const fallbackTransport = buildTransport({
      sendMail: vi.fn().mockResolvedValue({ messageId: "fallback-message-id" }),
    });

    state.createTransport
      .mockReturnValueOnce(primaryTransport)
      .mockReturnValueOnce(fallbackTransport);

    const result = await sendMagicLinkEmail({
      email: "ops@example.com",
      link: "https://ledgerfetch.example.com/magic-link",
    });

    expect(result).toMatchObject({ messageId: "fallback-message-id" });
    expect(primaryTransport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "LedgerFetch <primary@example.com>",
      }),
    );
    expect(fallbackTransport.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "LedgerFetch <fallback@example.com>",
      }),
    );
    expect(primaryTransport.close).toHaveBeenCalledTimes(1);
    expect(fallbackTransport.close).toHaveBeenCalledTimes(1);
    expect(state.createTransport).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        host: "smtp.primary.test",
        auth: {
          user: "primary-user",
          pass: "primary-pass",
        },
      }),
    );
    expect(state.createTransport).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        host: "smtp.fallback.test",
        auth: {
          user: "fallback-user",
          pass: "fallback-pass",
        },
      }),
    );
  });

  it("surfaces all provider failures when every SMTP provider fails", async () => {
    state.config.SMTP_PROVIDERS = [
      buildProvider({
        name: "primary",
      }),
      buildProvider({
        name: "fallback-1",
        host: "smtp.fallback.test",
      }),
    ];

    const primaryTransport = buildTransport({
      verify: vi.fn().mockRejectedValue(new Error("authentication rejected")),
    });
    const fallbackTransport = buildTransport({
      sendMail: vi.fn().mockRejectedValue(new Error("daily quota exceeded")),
    });

    state.createTransport
      .mockReturnValueOnce(primaryTransport)
      .mockReturnValueOnce(fallbackTransport);

    await expect(
      sendMagicLinkEmail({
        email: "ops@example.com",
        link: "https://ledgerfetch.example.com/magic-link",
      }),
    ).rejects.toThrow(
      "Message failed across 2 SMTP provider(s): primary (smtp.primary.test:587): authentication rejected | fallback-1 (smtp.fallback.test:587): daily quota exceeded",
    );

    expect(primaryTransport.close).toHaveBeenCalledTimes(1);
    expect(fallbackTransport.close).toHaveBeenCalledTimes(1);
  });
});
