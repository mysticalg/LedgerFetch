import nodemailer from "nodemailer";

import { config } from "../config.js";

const createTransport = (provider: (typeof config.SMTP_PROVIDERS)[number]) =>
  nodemailer.createTransport({
    host: provider.host,
    port: provider.port,
    secure: provider.secure,
    requireTLS: !provider.secure,
    auth:
      provider.user && provider.pass
        ? {
            user: provider.user,
            pass: provider.pass,
          }
        : undefined,
  });

const describeSmtpError = (error: unknown) => {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
};

const sendMail = async (
  message: Parameters<nodemailer.Transporter["sendMail"]>[0],
) => {
  const failures: string[] = [];

  for (const provider of config.SMTP_PROVIDERS) {
    const transport = createTransport(provider);

    try {
      await transport.verify();
      return await transport.sendMail({
        ...message,
        from: message.from ?? provider.from,
      });
    } catch (error) {
      failures.push(
        `${provider.name} (${provider.host}:${provider.port}): ${describeSmtpError(error)}`,
      );
    } finally {
      transport.close();
    }
  }

  throw new Error(
    `Message failed across ${config.SMTP_PROVIDERS.length} SMTP provider(s): ${failures.join(" | ")}`,
  );
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const renderEmailFrame = (input: {
  eyebrow: string;
  title: string;
  body: string;
  buttonLabel: string;
  buttonHref: string;
  detailLines: string[];
}) => `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#11100d;color:#f5eddc;font-family:Segoe UI,Arial,sans-serif;">
    <div style="max-width:640px;margin:0 auto;border:1px solid rgba(255,248,232,0.12);border-radius:28px;overflow:hidden;background:linear-gradient(135deg, rgba(255,248,232,0.04), rgba(255,248,232,0.02));">
      <div style="padding:28px 28px 20px;background:radial-gradient(circle at top left, rgba(215,255,111,0.16), transparent 28%), #171612;">
        <p style="margin:0 0 14px;color:#d7ff6f;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;">${escapeHtml(input.eyebrow)}</p>
        <h1 style="margin:0 0 14px;font-size:34px;line-height:1;color:#f5eddc;">${escapeHtml(input.title)}</h1>
        <p style="margin:0;color:#b9ae9a;font-size:16px;line-height:1.6;">${escapeHtml(input.body)}</p>
      </div>
      <div style="padding:24px 28px 28px;">
        <a href="${input.buttonHref}" style="display:inline-block;padding:14px 18px;border-radius:999px;background:#d7ff6f;color:#11100d;font-weight:700;text-decoration:none;">${escapeHtml(input.buttonLabel)}</a>
        <p style="margin:18px 0 0;color:#b9ae9a;font-size:14px;line-height:1.7;">
          If the button does not open, use this secure link:<br />
          <a href="${input.buttonHref}" style="color:#d7ff6f;word-break:break-all;">${escapeHtml(input.buttonHref)}</a>
        </p>
        <div style="margin-top:20px;padding-top:18px;border-top:1px solid rgba(255,248,232,0.12);">
          ${input.detailLines
            .map(
              (line) =>
                `<p style="margin:0 0 8px;color:#b9ae9a;font-size:14px;line-height:1.6;">${escapeHtml(line)}</p>`,
            )
            .join("")}
        </div>
      </div>
    </div>
  </body>
</html>`;

export const sendMagicLinkEmail = async (input: {
  email: string;
  workspaceName?: string;
  link: string;
}) => {
  return sendMail({
    to: input.email,
    subject: "Sign in to LedgerFetch",
    text: [
      `Use this secure link to sign in to LedgerFetch${input.workspaceName ? ` for ${input.workspaceName}` : ""}:`,
      input.link,
      "",
      "This link expires shortly and can be used once.",
      "If you did not request it, you can ignore this email.",
    ].join("\n"),
    html: renderEmailFrame({
      eyebrow: "LedgerFetch access",
      title: "Finish sign-in",
      body: `Use this secure link to open LedgerFetch${input.workspaceName ? ` for ${input.workspaceName}` : ""}.`,
      buttonLabel: "Open LedgerFetch",
      buttonHref: input.link,
      detailLines: [
        "This link expires shortly and can be used once.",
        "If you did not request it, you can ignore this email.",
      ],
    }),
  });
};

export const sendInviteEmail = async (input: {
  email: string;
  inviter: string;
  workspaceName: string;
  link: string;
}) => {
  return sendMail({
    to: input.email,
    subject: `Invitation to ${input.workspaceName}`,
    text: [
      `${input.inviter} invited you to ${input.workspaceName} in LedgerFetch.`,
      input.link,
      "",
      "Use the secure link above to join the workspace.",
    ].join("\n\n"),
    html: renderEmailFrame({
      eyebrow: "LedgerFetch invitation",
      title: `Join ${input.workspaceName}`,
      body: `${input.inviter} invited you to collaborate in LedgerFetch.`,
      buttonLabel: "Accept invitation",
      buttonHref: input.link,
      detailLines: [
        "Use the secure link above to join the workspace.",
        "Once accepted, the workspace will be available from your LedgerFetch session.",
      ],
    }),
  });
};
