import { Resend } from "resend";
import { AppError } from "@/lib/errors";

export type EmailErrorCode =
  | "TEST_MODE"
  | "NOT_CONFIGURED"
  | "EMAIL_CONFIG_ERROR"
  | "DOMAIN_NOT_VERIFIED"
  | "INVALID_RECIPIENT"
  | "INVALID_APP_URL"
  | "PROVIDER_ERROR";

export interface EmailDeliveryResult {
  sent: boolean;
  emailId: string | null;
  skippedReason?: string;
  errorCode?: EmailErrorCode;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  tags?: Array<{ name: string; value: string }>;
}

const RESEND_REQUEST_TIMEOUT_MS = 8_000;
const RESEND_MAX_ATTEMPTS = 2;

const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isLocalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    LOCAL_HOSTNAMES.has(normalized) || normalized.endsWith(".localhost")
  );
}

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || apiKey === "re_xxxxxxxxxxxxxxxxxxxxxxxxx") {
    return null;
  }
  return new Resend(apiKey);
}

/**
 * Formats safe, actionable error messages for admin and recovery endpoints
 * without exposing Resend API keys, tokens, or raw provider internals.
 */
export function formatEmailDeliveryErrorMessage(
  errorCode?: EmailErrorCode | null
): string {
  switch (errorCode) {
    case "NOT_CONFIGURED":
      return "Email delivery is not configured on this server (RESEND_API_KEY is missing or invalid).";
    case "EMAIL_CONFIG_ERROR":
      return "Outbound sender configuration error: set EMAIL_FROM to a valid sender address (e.g. 'Zyra Workforce <noreply@mail.codesnipper.site>').";
    case "DOMAIN_NOT_VERIFIED":
      return "Resend rejected external delivery because the sending domain is not verified. Verify your sending domain at resend.com/domains and set EMAIL_FROM to an address on that verified domain.";
    case "INVALID_RECIPIENT":
      return "The recipient email address is invalid and could not be delivered.";
    case "INVALID_APP_URL":
      return "Application URL (APP_URL) is missing or invalid for generating secure email links.";
    default:
      return "Email delivery failed due to a Resend API or network error. Please try again shortly.";
  }
}

/**
 * Resolves and validates the centralized outbound sender address from `EMAIL_FROM`
 * (supporting `RESEND_FROM_EMAIL` as an env fallback).
 * Never falls back to a hardcoded testing sender or example domain.
 */
export function getEmailFromAddress(): string {
  const configured =
    process.env.EMAIL_FROM?.trim() || process.env.RESEND_FROM_EMAIL?.trim();

  if (!configured) {
    throw new AppError(
      "Email sender is not configured. Set EMAIL_FROM in environment variables.",
      500,
      "EMAIL_CONFIG_ERROR"
    );
  }

  const lowerConfigured = configured.toLowerCase();
  if (
    lowerConfigured.includes("yourdomain.com") ||
    lowerConfigured.includes("youraccount@gmail.com")
  ) {
    throw new AppError(
      "EMAIL_FROM still contains a placeholder domain. Configure a real sender address.",
      500,
      "EMAIL_CONFIG_ERROR"
    );
  }

  const bracketMatch = configured.match(/<([^<>]+)>$/);
  const addressPart = (bracketMatch ? bracketMatch[1] : configured).trim();
  if (!EMAIL_ADDRESS_REGEX.test(addressPart)) {
    throw new AppError(
      "EMAIL_FROM must be a valid email address or 'Name <email@domain>' format.",
      500,
      "EMAIL_CONFIG_ERROR"
    );
  }

  if (
    process.env.NODE_ENV === "production" &&
    addressPart.toLowerCase().endsWith("@resend.dev")
  ) {
    console.warn(
      "[email] Using Resend test sender (@resend.dev) in production. External recipients require verifying your sending subdomain at resend.com/domains and updating EMAIL_FROM."
    );
  }

  return configured;
}

function validateCandidateBaseUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AppError(
      "APP_URL must be a valid absolute HTTP/HTTPS URL.",
      500,
      "INVALID_APP_URL"
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AppError(
      "APP_URL must use http:// or https://.",
      500,
      "INVALID_APP_URL"
    );
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new AppError(
      "APP_URL must not contain credentials, query parameters, or fragments.",
      500,
      "INVALID_APP_URL"
    );
  }

  if (process.env.NODE_ENV === "production") {
    if (isLocalHostname(parsed.hostname)) {
      throw new AppError(
        "APP_URL cannot point to localhost or a loopback address in production.",
        500,
        "INVALID_APP_URL"
      );
    }
    if (parsed.protocol !== "https:") {
      throw new AppError(
        "APP_URL must use https:// in production.",
        500,
        "INVALID_APP_URL"
      );
    }
  }

  const cleanPath =
    parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${cleanPath}`;
}

/**
 * Validates and resolves the global application base URL for invites & password resets:
 * 1. `APP_URL`
 * 2. `NEXT_PUBLIC_SITE_URL`
 * 3. `RENDER_EXTERNAL_URL`
 * 4. `requestOrigin` (forwarded HTTPS host from an active HTTP request)
 */
export function getAppBaseUrl(requestOrigin?: string | null): string {
  const primaryAppUrl = process.env.APP_URL?.trim();
  const fallbackCandidates = [
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
    process.env.RENDER_EXTERNAL_URL?.trim(),
    requestOrigin?.trim(),
  ].filter((v): v is string => Boolean(v));

  if (primaryAppUrl) {
    try {
      return validateCandidateBaseUrl(primaryAppUrl);
    } catch (primaryError) {
      if (process.env.NODE_ENV === "production") {
        for (const candidate of fallbackCandidates) {
          try {
            return validateCandidateBaseUrl(candidate);
          } catch {
            // Try next global candidate
          }
        }
      }
      throw primaryError;
    }
  }

  for (const candidate of fallbackCandidates) {
    return validateCandidateBaseUrl(candidate);
  }

  throw new AppError(
    "APP_URL environment variable is required to generate application links.",
    500,
    "INVALID_APP_URL"
  );
}

export function buildResetPasswordUrl(
  token: string,
  options?: { mode?: "invite"; baseUrl?: string; requestOrigin?: string | null }
): string {
  const baseUrl = options?.baseUrl ?? getAppBaseUrl(options?.requestOrigin);
  const targetUrl = new URL("reset-password", `${baseUrl}/`);
  targetUrl.searchParams.set("token", token);
  if (options?.mode === "invite") {
    targetUrl.searchParams.set("mode", "invite");
  }
  return targetUrl.toString();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isRetryableStatus(statusCode: number | undefined): boolean {
  return (
    statusCode === 429 ||
    (statusCode !== undefined && statusCode >= 500 && statusCode < 600)
  );
}

function classifyResendError(
  message: string,
  statusCode: number | undefined
): EmailErrorCode {
  const lowerMsg = message.toLowerCase();
  if (
    lowerMsg.includes("verify a domain") ||
    lowerMsg.includes("only send testing emails") ||
    lowerMsg.includes("not verified") ||
    lowerMsg.includes("domain is not verified")
  ) {
    return "DOMAIN_NOT_VERIFIED";
  }

  if (
    statusCode === 422 ||
    (lowerMsg.includes("invalid") &&
      (lowerMsg.includes("recipient") ||
        lowerMsg.includes("email") ||
        lowerMsg.includes("`to`")))
  ) {
    return "INVALID_RECIPIENT";
  }

  return "PROVIDER_ERROR";
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendResendWithTimeout(
  resend: Resend,
  input: SendEmailInput,
  from: string,
  recipient: string
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      resend.emails.send(
        {
          from,
          to: [recipient],
          subject: input.subject,
          html: input.html,
          text: input.text,
          tags: input.tags,
        },
        {
          idempotencyKey: input.idempotencyKey.slice(0, 256),
        }
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `Resend API request timed out after ${RESEND_REQUEST_TIMEOUT_MS}ms.`
            )
          );
        }, RESEND_REQUEST_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function isTestEmailBypassed(): boolean {
  return (
    process.env.NODE_ENV === "test" && process.env.ZYRA_TEST_USE_RESEND !== "1"
  );
}

/**
 * Sends a transactional HTML + plain-text email over HTTPS via the centralized Resend service.
 * Never exposes API keys, tokens, or raw secrets in logs.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput
): Promise<EmailDeliveryResult> {
  if (isTestEmailBypassed()) {
    return {
      sent: false,
      emailId: null,
      skippedReason: "Test environment",
      errorCode: "TEST_MODE",
    };
  }

  const recipient = input.to.trim();
  if (!EMAIL_ADDRESS_REGEX.test(recipient)) {
    return {
      sent: false,
      emailId: null,
      skippedReason: "Recipient email address is invalid.",
      errorCode: "INVALID_RECIPIENT",
    };
  }

  let from: string;
  try {
    from = getEmailFromAddress();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid sender configuration.";
    console.error(`[email] Sender configuration error: ${message}`);
    return {
      sent: false,
      emailId: null,
      skippedReason: message,
      errorCode: "EMAIL_CONFIG_ERROR",
    };
  }

  const resend = getResendClient();
  if (!resend) {
    console.warn(
      `[email] RESEND_API_KEY is not configured. Skipping send for "${input.subject}" (${input.idempotencyKey}).`
    );
    return {
      sent: false,
      emailId: null,
      skippedReason: "RESEND_API_KEY is not configured",
      errorCode: "NOT_CONFIGURED",
    };
  }

  for (let attempt = 1; attempt <= RESEND_MAX_ATTEMPTS; attempt += 1) {
    try {
      const { data, error } = await sendResendWithTimeout(
        resend,
        input,
        from,
        recipient
      );

      if (!error) {
        console.info(
          `[email] Sent "${input.subject}" via Resend id=${data?.id ?? "unknown"}`
        );
        return {
          sent: true,
          emailId: data?.id ?? null,
        };
      }

      const statusCode =
        "statusCode" in error && typeof error.statusCode === "number"
          ? error.statusCode
          : undefined;

      if (attempt < RESEND_MAX_ATTEMPTS && isRetryableStatus(statusCode)) {
        await sleep(200 * 2 ** (attempt - 1));
        continue;
      }

      console.error(
        `[email] Failed to send "${input.subject}": ${error.name} - ${error.message}`
      );
      return {
        sent: false,
        emailId: null,
        skippedReason: error.message,
        errorCode: classifyResendError(error.message, statusCode),
      };
    } catch (err) {
      if (attempt < RESEND_MAX_ATTEMPTS) {
        await sleep(200 * 2 ** (attempt - 1));
        continue;
      }
      const message = err instanceof Error ? err.message : "Network error";
      console.error(
        `[email] Network error sending "${input.subject}": ${message}`
      );
      return {
        sent: false,
        emailId: null,
        skippedReason: message,
        errorCode: "PROVIDER_ERROR",
      };
    }
  }

  return {
    sent: false,
    emailId: null,
    skippedReason: "Exhausted retry attempts",
    errorCode: "PROVIDER_ERROR",
  };
}

function buildBrandedEmailShell(options: {
  badgeText: string;
  preheader: string;
  heading: string;
  greeting: string;
  bodyParagraphs: string[];
  ctaLabel: string;
  ctaUrl: string;
  footerNotice: string;
}): string {
  const safeBadge = escapeHtml(options.badgeText);
  const safePreheader = escapeHtml(options.preheader);
  const safeHeading = escapeHtml(options.heading);
  const safeGreeting = escapeHtml(options.greeting);
  const safeCtaLabel = escapeHtml(options.ctaLabel);
  const safeCtaUrl = escapeHtml(options.ctaUrl);
  const safeFooterNotice = escapeHtml(options.footerNotice);

  const paragraphsHtml = options.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#334155;">${p}</p>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F7FA;font-family:Arial,Helvetica,sans-serif;color:#0F172A;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safePreheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F5F7FA;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#1F3A5F;padding:20px 28px;border-bottom:3px solid #2A7F8E;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#FFFFFF;">Zyra Workforce</td>
                  <td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:600;letter-spacing:0.04em;color:#CBD5E1;text-transform:uppercase;">${safeBadge}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px 24px;">
              <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:1.3;font-weight:700;color:#0F172A;">${safeHeading}</h1>
              <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#334155;">${safeGreeting}</p>
              ${paragraphsHtml}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0;">
                <tr>
                  <td align="center" bgcolor="#1F3A5F" style="border-radius:6px;">
                    <a href="${safeCtaUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:6px;background-color:#1F3A5F;">${safeCtaLabel}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#64748B;">
                If the button above does not work, copy and paste this link into your browser:
              </p>
              <p style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#1F3A5F;word-break:break-all;">
                <a href="${safeCtaUrl}" style="color:#1F3A5F;text-decoration:underline;">${safeCtaUrl}</a>
              </p>
              <div style="border-top:1px solid #E2E8F0;padding-top:16px;">
                <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#64748B;">${safeFooterNotice}</p>
              </div>
            </td>
          </tr>
        </table>
        <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#94A3B8;">
          &copy; ${new Date().getUTCFullYear()} Zyra Workforce &bull; Automated Account Security Notification
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export interface InvitationEmailParams {
  recipientEmail: string;
  recipientName: string;
  employeeId?: string | null;
  roleLabel: string;
  departmentLabel: string;
  inviteToken: string;
  tokenRecordId: string;
  accountKind?: "employee" | "manager";
  requestOrigin?: string | null;
}

export async function sendAccountInvitationEmail(
  params: InvitationEmailParams
): Promise<EmailDeliveryResult> {
  if (isTestEmailBypassed()) {
    return {
      sent: false,
      emailId: null,
      skippedReason: "Test environment",
      errorCode: "TEST_MODE",
    };
  }

  let setupUrl: string;
  try {
    setupUrl = buildResetPasswordUrl(params.inviteToken, {
      mode: "invite",
      requestOrigin: params.requestOrigin,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid APP_URL configuration.";
    console.error(`[email] Invitation URL generation failed: ${message}`);
    return {
      sent: false,
      emailId: null,
      skippedReason: message,
      errorCode: "INVALID_APP_URL",
    };
  }

  const isManager =
    params.accountKind === "manager" ||
    (params.accountKind === undefined &&
      params.roleLabel.toLowerCase().includes("manager"));

  const safeRole = escapeHtml(params.roleLabel);
  const safeDept = escapeHtml(params.departmentLabel);
  const safeEmployeeId = params.employeeId
    ? escapeHtml(params.employeeId)
    : null;

  const subject = isManager
    ? "Activate your Zyra Workforce Manager account"
    : "Activate your Zyra Workforce account";
  const heading = isManager
    ? "Activate your Zyra Workforce Manager account"
    : "Activate your Zyra Workforce account";
  const badgeText = isManager ? "Department Leadership" : "Employee Onboarding";
  const ctaLabel = isManager
    ? "Activate Manager Account"
    : "Set Password & Activate Account";

  const roleSummaryHtml = isManager
    ? `An administrator has provisioned your Zyra Workforce leadership account as <strong>${safeRole}</strong> overseeing the <strong>${safeDept}</strong> department.`
    : `An administrator has provisioned your Zyra Workforce employee account as <strong>${safeRole}</strong> in <strong>${safeDept}</strong>.`;

  const roleGuidanceHtml = isManager
    ? "Once activated, your manager portal gives you access to department employee rosters, project coordination, task assignments, and team attendance tracking."
    : "Once activated, your employee workspace gives you access to assigned tasks, department projects, work-session tracking, and attendance history.";

  const bodyParagraphs = [
    roleSummaryHtml,
    ...(safeEmployeeId
      ? [
          `<span style="display:inline-block;padding:10px 14px;border-radius:6px;background-color:#F8FAFC;border:1px solid #CBD5E1;font-size:14px;color:#0F172A;">Your Employee ID: <strong style="font-family:monospace;letter-spacing:0.03em;color:#1F3A5F;">${safeEmployeeId}</strong></span><br /><span style="display:inline-block;margin-top:6px;font-size:13px;color:#475569;">Use your work email or Employee ID alongside your password to sign in once activated.</span>`,
        ]
      : []),
    roleGuidanceHtml,
    "Complete onboarding by setting your password using the button below. This link will expire in <strong>48 hours</strong> and can only be used once.",
  ];

  const html = buildBrandedEmailShell({
    badgeText,
    preheader: isManager
      ? "Activate your Zyra Workforce Manager account within 48 hours."
      : "Activate your Zyra Workforce account by setting a password within 48 hours.",
    heading,
    greeting: `Hello ${params.recipientName},`,
    bodyParagraphs,
    ctaLabel,
    ctaUrl: setupUrl,
    footerNotice:
      "If you were not expecting an invitation to Zyra Workforce, you can safely ignore this email.",
  });

  const text = [
    isManager
      ? "Zyra Workforce — Manager Account Activation"
      : "Zyra Workforce — Employee Onboarding",
    "",
    `Hello ${params.recipientName},`,
    "",
    isManager
      ? `An administrator has created your leadership account as ${params.roleLabel} overseeing ${params.departmentLabel}.`
      : `An administrator has created your account as ${params.roleLabel} (${params.departmentLabel}).`,
    ...(params.employeeId ? [`Your Employee ID: ${params.employeeId}`] : []),
    isManager
      ? "Once activated, you can manage your department employees, projects, task assignments, and attendance history."
      : "Once activated, you can view assigned tasks, projects, and attendance history.",
    "Complete onboarding by setting your password using the secure link below (use your work email or Employee ID to sign in once activated).",
    "Security notice: This link expires in 48 hours and can only be used once.",
    "",
    setupUrl,
    "",
    "If you were not expecting an invitation to Zyra Workforce, you can safely ignore this email.",
  ].join("\n");

  return sendTransactionalEmail({
    to: params.recipientEmail,
    subject,
    html,
    text,
    idempotencyKey: `account-invite/${isManager ? "manager" : "employee"}/${params.tokenRecordId}`,
    tags: [{ name: "category", value: "account_invite" }],
  });
}

export async function sendEmployeeInvitationEmail(
  params: Omit<InvitationEmailParams, "accountKind">
): Promise<EmailDeliveryResult> {
  return sendAccountInvitationEmail({ ...params, accountKind: "employee" });
}

export async function sendManagerInvitationEmail(
  params: Omit<InvitationEmailParams, "accountKind">
): Promise<EmailDeliveryResult> {
  return sendAccountInvitationEmail({ ...params, accountKind: "manager" });
}

export async function sendPasswordResetEmail(params: {
  recipientEmail: string;
  recipientName: string;
  resetToken: string;
  tokenRecordId: string;
  requestOrigin?: string | null;
}): Promise<EmailDeliveryResult> {
  if (isTestEmailBypassed()) {
    return {
      sent: false,
      emailId: null,
      skippedReason: "Test environment",
      errorCode: "TEST_MODE",
    };
  }

  let resetUrl: string;
  try {
    resetUrl = buildResetPasswordUrl(params.resetToken, {
      requestOrigin: params.requestOrigin,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid APP_URL configuration.";
    console.error(`[email] Password reset URL generation failed: ${message}`);
    return {
      sent: false,
      emailId: null,
      skippedReason: message,
      errorCode: "INVALID_APP_URL",
    };
  }

  const html = buildBrandedEmailShell({
    badgeText: "Security",
    preheader:
      "Reset your Zyra Workforce password. This single-use link expires in 60 minutes.",
    heading: "Reset your password",
    greeting: `Hello ${params.recipientName},`,
    bodyParagraphs: [
      "We received a request to reset the password for your Zyra Workforce account.",
      "Click the button below to choose a new password. For your security, this link <strong>expires in 60 minutes</strong> and can only be used once.",
    ],
    ctaLabel: "Reset Password",
    ctaUrl: resetUrl,
    footerNotice:
      "If you did not request a password reset, you can safely ignore this email. Your current password will remain unchanged.",
  });

  const text = [
    "Zyra Workforce — Password Reset",
    "",
    `Hello ${params.recipientName},`,
    "",
    "We received a request to reset the password for your Zyra Workforce account.",
    "Use the link below to choose a new password:",
    "",
    resetUrl,
    "",
    "Security notice: This link expires in 60 minutes and can only be used once.",
    "If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.",
  ].join("\n");

  return sendTransactionalEmail({
    to: params.recipientEmail,
    subject: "Reset your Zyra Workforce password",
    html,
    text,
    idempotencyKey: `password-reset/${params.tokenRecordId}`,
    tags: [{ name: "category", value: "password_reset" }],
  });
}
