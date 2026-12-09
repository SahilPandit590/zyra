import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: sendMock,
    };
  },
}));

import {
  buildResetPasswordUrl,
  formatEmailDeliveryErrorMessage,
  getAppBaseUrl,
  getEmailFromAddress,
  sendAccountInvitationEmail,
  sendPasswordResetEmail,
} from "@/lib/email";

describe("email configuration, URL generation, and Resend delivery", () => {
  const origAppUrl = process.env.APP_URL;
  const origSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const origRenderUrl = process.env.RENDER_EXTERNAL_URL;
  const origEmailFrom = process.env.EMAIL_FROM;
  const origLegacyFrom = process.env.RESEND_FROM_EMAIL;
  const origResendKey = process.env.RESEND_API_KEY;
  const origSandboxTo = process.env.RESEND_SANDBOX_TO;
  const origTestUseResend = process.env.ZYRA_TEST_USE_RESEND;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ZYRA_TEST_USE_RESEND = "1";
    process.env.RESEND_API_KEY = "re_test_mock_key_123456";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.RENDER_EXTERNAL_URL;
    delete process.env.RESEND_FROM_EMAIL;
    delete process.env.RESEND_SANDBOX_TO;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env.APP_URL = origAppUrl;
    process.env.NEXT_PUBLIC_SITE_URL = origSiteUrl;
    process.env.RENDER_EXTERNAL_URL = origRenderUrl;
    process.env.EMAIL_FROM = origEmailFrom;
    process.env.RESEND_FROM_EMAIL = origLegacyFrom;
    process.env.RESEND_API_KEY = origResendKey;
    process.env.RESEND_SANDBOX_TO = origSandboxTo;
    process.env.ZYRA_TEST_USE_RESEND = origTestUseResend;
  });

  describe("APP_URL validation and URL generation", () => {
    test("uses local frontend URL in development", () => {
      vi.stubEnv("NODE_ENV", "development");
      process.env.APP_URL = "http://localhost:3000/";

      expect(getAppBaseUrl()).toBe("http://localhost:3000");
      expect(buildResetPasswordUrl("tok+abc/123")).toBe(
        "http://localhost:3000/reset-password?token=tok%2Babc%2F123"
      );
    });

    test("uses Render production HTTPS URL without localhost", () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://your-frontend.onrender.com/";

      const resetUrl = buildResetPasswordUrl("prod-token-999");
      expect(resetUrl).toBe(
        "https://your-frontend.onrender.com/reset-password?token=prod-token-999"
      );
      expect(resetUrl).not.toContain("localhost");
    });

    test("throws when APP_URL is missing", () => {
      vi.stubEnv("NODE_ENV", "production");
      delete process.env.APP_URL;

      expect(() => getAppBaseUrl()).toThrow(/APP_URL/i);
    });

    test("throws when APP_URL is invalid", () => {
      vi.stubEnv("NODE_ENV", "development");
      process.env.APP_URL = "not-a-valid-url";
      expect(() => getAppBaseUrl()).toThrow(/valid/i);

      process.env.APP_URL = "ftp://files.example.com";
      expect(() => getAppBaseUrl()).toThrow(/http/i);

      process.env.APP_URL = "https://example.com?bad=1";
      expect(() => getAppBaseUrl()).toThrow(/query/i);
    });

    test("prevents localhost or insecure HTTP URLs in production", () => {
      vi.stubEnv("NODE_ENV", "production");

      process.env.APP_URL = "http://localhost:3000";
      expect(() => getAppBaseUrl()).toThrow(/localhost/i);

      process.env.APP_URL = "https://localhost:3000";
      expect(() => getAppBaseUrl()).toThrow(/localhost/i);

      process.env.APP_URL = "http://127.0.0.1:3000";
      expect(() => getAppBaseUrl()).toThrow(/localhost|loopback/i);

      process.env.APP_URL = "http://your-frontend.onrender.com";
      expect(() => getAppBaseUrl()).toThrow(/https/i);
    });

    test("resolves global URL from NEXT_PUBLIC_SITE_URL, RENDER_EXTERNAL_URL, or requestOrigin for production invites", async () => {
      vi.stubEnv("NODE_ENV", "production");
      delete process.env.APP_URL;
      process.env.NEXT_PUBLIC_SITE_URL = "https://zyra-global.onrender.com/";
      expect(getAppBaseUrl()).toBe("https://zyra-global.onrender.com");

      delete process.env.NEXT_PUBLIC_SITE_URL;
      process.env.RENDER_EXTERNAL_URL = "https://zyra-svc.onrender.com";
      expect(getAppBaseUrl()).toBe("https://zyra-svc.onrender.com");

      // Even if APP_URL was accidentally left at localhost in production, a live
      // HTTPS request origin promotes cleanly to the global URL for invites.
      delete process.env.RENDER_EXTERNAL_URL;
      process.env.APP_URL = "http://localhost:3000";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";
      sendMock.mockResolvedValueOnce({ data: { id: "inv_global_1" }, error: null });

      const res = await sendAccountInvitationEmail({
        recipientEmail: "mgr@zyra-portal.example",
        recipientName: "Global Mgr",
        employeeId: "GLOBAL-MGR-0001",
        roleLabel: "Technical Manager",
        departmentLabel: "Technical",
        inviteToken: "global-tok-123",
        tokenRecordId: "tok_global_1",
        requestOrigin: "https://app.zyra-enterprise.com",
      });
      expect(res.sent).toBe(true);
      const [payload] = sendMock.mock.calls[0] as [{ text: string }];
      expect(payload.text).toContain(
        "https://app.zyra-enterprise.com/reset-password?token=global-tok-123&mode=invite"
      );
    });
  });

  describe("EMAIL_FROM validation", () => {
    test("rejects missing, placeholder, or invalid sender and warns on @resend.dev in production", () => {
      vi.stubEnv("NODE_ENV", "production");

      delete process.env.EMAIL_FROM;
      expect(() => getEmailFromAddress()).toThrow(/EMAIL_FROM/i);

      process.env.EMAIL_FROM = "Zyra Workforce <noreply@yourdomain.com>";
      expect(() => getEmailFromAddress()).toThrow(/placeholder/i);

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      process.env.EMAIL_FROM = "Zyra Workforce <onboarding@resend.dev>";
      expect(getEmailFromAddress()).toBe(
        "Zyra Workforce <onboarding@resend.dev>"
      );
      expect(warnSpy).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();

      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-app.example>";
      expect(getEmailFromAddress()).toBe(
        "Zyra Workforce <noreply@zyra-app.example>"
      );
    });
  });

  describe("Mocked Resend email delivery", () => {
    test("sends password reset email with configured sender, APP_URL link, 60-minute expiry, and plain text", async () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://zyra-portal.onrender.com";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";

      sendMock.mockResolvedValueOnce({
        data: { id: "email_mock_123" },
        error: null,
      });

      const result = await sendPasswordResetEmail({
        recipientEmail: "employee@acme.example",
        recipientName: "Alex Rivera",
        resetToken: "raw-secure-token-xyz",
        tokenRecordId: "tok_rec_1",
      });

      expect(result).toEqual({
        sent: true,
        emailId: "email_mock_123",
      });

      expect(sendMock).toHaveBeenCalledTimes(1);
      const [payload] = sendMock.mock.calls[0] as [
        {
          from: string;
          to: string[];
          subject: string;
          html: string;
          text: string;
        },
      ];

      expect(payload.from).toBe("Zyra Workforce <noreply@zyra-portal.example>");
      expect(payload.to).toEqual(["employee@acme.example"]);
      expect(payload.subject).toContain("Reset");
      expect(payload.html).toContain(
        "https://zyra-portal.onrender.com/reset-password?token=raw-secure-token-xyz"
      );
      expect(payload.text).toContain(
        "https://zyra-portal.onrender.com/reset-password?token=raw-secure-token-xyz"
      );
      expect(payload.html).not.toContain("localhost");
      expect(payload.text).not.toContain("localhost");
      expect(payload.html).toContain("60 minutes");
      expect(payload.text).toContain("60 minutes");
      expect(payload.html).toContain("safely ignore this email");
      expect(payload.text).toContain("safely ignore this email");
      expect(payload.html).toContain("Zyra Workforce");
    });

    test("reports failure when Resend API returns an error", async () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://zyra-portal.onrender.com";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";

      sendMock.mockResolvedValueOnce({
        data: null,
        error: {
          name: "validation_error",
          message: "Domain is not verified in Resend.",
          statusCode: 403,
        },
      });

      const result = await sendPasswordResetEmail({
        recipientEmail: "employee@acme.example",
        recipientName: "Alex Rivera",
        resetToken: "raw-token-fail",
        tokenRecordId: "tok_rec_fail",
      });

      expect(result.sent).toBe(false);
      expect(result.emailId).toBeNull();
      expect(result.errorCode).toBe("DOMAIN_NOT_VERIFIED");
    });

    test("reports failure when Resend throws a network error after retries", async () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://zyra-portal.onrender.com";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";

      sendMock.mockRejectedValue(new Error("Resend upstream timeout"));

      const result = await sendPasswordResetEmail({
        recipientEmail: "employee@acme.example",
        recipientName: "Alex Rivera",
        resetToken: "raw-token-neterr",
        tokenRecordId: "tok_rec_neterr",
      });

      expect(result.sent).toBe(false);
      expect(result.emailId).toBeNull();
      expect(result.errorCode).toBe("PROVIDER_ERROR");
      expect(sendMock).toHaveBeenCalledTimes(2);
    });

    test("formats mail.codesnipper.site sender with https://zyra-8rid.onrender.com links across all email types", async () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://zyra-8rid.onrender.com";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@mail.codesnipper.site>";

      sendMock
        .mockResolvedValueOnce({ data: { id: "cs_emp_1" }, error: null })
        .mockResolvedValueOnce({ data: { id: "cs_mgr_1" }, error: null })
        .mockResolvedValueOnce({ data: { id: "cs_rst_1" }, error: null });

      const empRes = await sendAccountInvitationEmail({
        recipientEmail: "emp.test@gmail.com",
        recipientName: "Emp Test",
        employeeId: "EMP-TEST-0001",
        roleLabel: "Employee",
        departmentLabel: "Operations",
        inviteToken: "emp-cs-tok",
        tokenRecordId: "tok_cs_1",
        accountKind: "employee",
      });
      const mgrRes = await sendAccountInvitationEmail({
        recipientEmail: "mgr.test@outlook.com",
        recipientName: "Mgr Test",
        employeeId: "MGR-TEST-0001",
        roleLabel: "Technical Manager",
        departmentLabel: "Technical",
        inviteToken: "mgr-cs-tok",
        tokenRecordId: "tok_cs_2",
        accountKind: "manager",
      });
      const rstRes = await sendPasswordResetEmail({
        recipientEmail: "emp.test@gmail.com",
        recipientName: "Emp Test",
        resetToken: "rst-cs-tok",
        tokenRecordId: "tok_cs_3",
      });

      expect(empRes).toEqual({ sent: true, emailId: "cs_emp_1" });
      expect(mgrRes).toEqual({ sent: true, emailId: "cs_mgr_1" });
      expect(rstRes).toEqual({ sent: true, emailId: "cs_rst_1" });

      const payloads = sendMock.mock.calls.map(
        (call) => call[0] as { from: string; text: string }
      );
      for (const p of payloads) {
        expect(p.from).toBe("Zyra Workforce <noreply@mail.codesnipper.site>");
        expect(p.text).toContain("https://zyra-8rid.onrender.com/reset-password?token=");
        expect(p.text).not.toContain("localhost");
      }
    });

    test("includes Employee ID in account invitation emails for all roles", async () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://zyra-portal.onrender.com";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";

      sendMock.mockResolvedValueOnce({
        data: { id: "invite_mock_456" },
        error: null,
      });

      const result = await sendAccountInvitationEmail({
        recipientEmail: "sahilpandit590@gmail.com",
        recipientName: "Sahil Pandit",
        employeeId: "SAHIL-PANDIT-0001",
        roleLabel: "Technical Manager",
        departmentLabel: "Technical",
        inviteToken: "invite-token-abc",
        tokenRecordId: "tok_inv_1",
      });

      expect(result).toEqual({
        sent: true,
        emailId: "invite_mock_456",
      });

      const [payload] = sendMock.mock.calls[0] as [
        { html: string; text: string },
      ];
      expect(payload.html).toContain("SAHIL-PANDIT-0001");
      expect(payload.text).toContain("SAHIL-PANDIT-0001");
      expect(payload.html).toContain(
        "https://zyra-portal.onrender.com/reset-password?token=invite-token-abc&amp;mode=invite"
      );
      expect(payload.text).toContain(
        "https://zyra-portal.onrender.com/reset-password?token=invite-token-abc&mode=invite"
      );
    });

    test("handles missing RESEND_API_KEY, missing EMAIL_FROM, invalid recipient, and missing APP_URL cleanly", async () => {
      vi.stubEnv("NODE_ENV", "production");
      process.env.APP_URL = "https://zyra-portal.onrender.com";
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";

      // Missing RESEND_API_KEY
      delete process.env.RESEND_API_KEY;
      const missingKeyRes = await sendAccountInvitationEmail({
        recipientEmail: "external.user@othercompany.example",
        recipientName: "External User",
        employeeId: "EXTERNAL-USER-0001",
        roleLabel: "Employee",
        departmentLabel: "Operations",
        inviteToken: "tok-1",
        tokenRecordId: "rec-1",
      });
      expect(missingKeyRes.sent).toBe(false);
      expect(missingKeyRes.errorCode).toBe("NOT_CONFIGURED");
      expect(formatEmailDeliveryErrorMessage(missingKeyRes.errorCode)).toContain(
        "RESEND_API_KEY"
      );

      // Missing EMAIL_FROM
      process.env.RESEND_API_KEY = "re_test_mock_key_123456";
      delete process.env.EMAIL_FROM;
      const missingFromRes = await sendPasswordResetEmail({
        recipientEmail: "external.user@othercompany.example",
        recipientName: "External User",
        resetToken: "tok-2",
        tokenRecordId: "rec-2",
      });
      expect(missingFromRes.sent).toBe(false);
      expect(missingFromRes.errorCode).toBe("EMAIL_CONFIG_ERROR");

      // Invalid recipient email
      process.env.EMAIL_FROM = "Zyra Workforce <noreply@zyra-portal.example>";
      const invalidRecipientRes = await sendAccountInvitationEmail({
        recipientEmail: "invalid-email-address",
        recipientName: "Bad Email",
        roleLabel: "Employee",
        departmentLabel: "Technical",
        inviteToken: "tok-3",
        tokenRecordId: "rec-3",
      });
      expect(invalidRecipientRes.sent).toBe(false);
      expect(invalidRecipientRes.errorCode).toBe("INVALID_RECIPIENT");
      expect(sendMock).not.toHaveBeenCalled();

      // Missing production APP_URL returns INVALID_APP_URL cleanly
      delete process.env.APP_URL;
      const missingUrlRes = await sendAccountInvitationEmail({
        recipientEmail: "external.user@othercompany.example",
        recipientName: "External User",
        roleLabel: "Employee",
        departmentLabel: "Technical",
        inviteToken: "tok-4",
        tokenRecordId: "rec-4",
      });
      expect(missingUrlRes.sent).toBe(false);
      expect(missingUrlRes.errorCode).toBe("INVALID_APP_URL");
      expect(sendMock).not.toHaveBeenCalled();
    });
  });
});
