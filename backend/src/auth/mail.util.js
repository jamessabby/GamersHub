const dns = require("dns").promises;
const nodemailer = require("nodemailer");

const SMTP_HOST = (process.env.SMTP_HOST || "").trim();
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = String(process.env.SMTP_SECURE || "").trim().toLowerCase() === "true";
const SMTP_USER = (process.env.SMTP_USER || "").trim();
const SMTP_PASS = (process.env.SMTP_PASS || "").trim();
const SMTP_FROM = (process.env.SMTP_FROM || SMTP_USER || "").trim();
const SMTP_SERVICE = (process.env.SMTP_SERVICE || "").trim();

const BREVO_API_KEY = (process.env.BREVO_API_KEY || "").trim();

let transporterPromise = null;

function parseSender(from) {
  const match = /^(.*)<(.+)>$/.exec(from.trim());
  if (!match) return { email: from.trim() };
  return { name: match[1].trim().replace(/^"|"$/g, "") || undefined, email: match[2].trim() };
}

// Render's free tier blocks outbound SMTP ports, so with an API key mail goes over HTTPS (port 443) instead.
const brevoTransport = {
  async sendMail({ from, to, subject, text, html }) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: parseSender(from), to: [{ email: to }], subject, textContent: text, htmlContent: html }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`Brevo send failed (${response.status}): ${body.message || "unknown error"}`);
    }
    return { messageId: body.messageId };
  },
};

async function sendMfaCodeEmail({ to, username, code, expiresInMinutes }) {
  if (!to) {
    throw new Error("User email address is missing.");
  }

  const subject = "Your GamersHub verification code";
  const text = [
    `Hi ${username || "Player"},`,
    "",
    `Your GamersHub verification code is: ${code}`,
    "",
    `This code will expire in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.`,
    "If you did not try to sign in, you can ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
      <p>Hi ${escapeHtml(username || "Player")},</p>
      <p>Your GamersHub verification code is:</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:20px 0;">${escapeHtml(code)}</p>
      <p>This code will expire in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.</p>
      <p>If you did not try to sign in, you can ignore this email.</p>
    </div>
  `;

  if (!isSmtpConfigured()) {
    console.info(`[GamersHub MFA] Email transport not configured. Verification code for ${to}: ${code}`);
    return { mode: "console" };
  }

  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: SMTP_FROM,
    to,
    subject,
    text,
    html,
  });

  console.info(`[GamersHub MFA] Email sent to ${to} via ${SMTP_SERVICE || SMTP_HOST}:${SMTP_PORT} (messageId=${info.messageId})`);
  return { mode: "smtp" };
}

async function sendPasswordResetEmail({ to, username, code, expiresInMinutes }) {
  if (!to) {
    throw new Error("User email address is missing.");
  }

  const subject = "Reset your GamersHub password";
  const text = [
    `Hi ${username || "Player"},`,
    "",
    `Your GamersHub password reset code is: ${code}`,
    "",
    `This code will expire in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.`,
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
      <p>Hi ${escapeHtml(username || "Player")},</p>
      <p>You requested a password reset for your GamersHub account.</p>
      <p>Your reset code is:</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:20px 0;">${escapeHtml(code)}</p>
      <p>This code will expire in ${expiresInMinutes} minute${expiresInMinutes === 1 ? "" : "s"}.</p>
      <p>If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `;

  if (!isSmtpConfigured()) {
    console.info(`[GamersHub Password Reset] Email transport not configured. Reset code for ${to}: ${code}`);
    return { mode: "console" };
  }

  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from: SMTP_FROM, to, subject, text, html });
  console.info(`[GamersHub Email] Registration approval email sent to ${to} via ${SMTP_SERVICE || SMTP_HOST}:${SMTP_PORT} (messageId=${info.messageId})`);
  return { mode: "smtp" };
}

async function sendRegistrationApprovalEmail({ to, teamName, tournamentTitle, joinCode }) {
  if (!to) return;
  const subject = `Your GamersHub tournament registration is approved!`;
  const text = [
    `Hi ${teamName},`,
    "",
    `Your registration for "${tournamentTitle}" has been approved.`,
    "",
    `Your join code is: ${joinCode}`,
    "",
    "Use this code on the GamersHub Tournaments page to complete your entry.",
    "This code is single-use — keep it safe.",
  ].join("\n");
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
      <p>Hi <strong>${escapeHtml(teamName)}</strong>,</p>
      <p>Your registration for <strong>${escapeHtml(tournamentTitle)}</strong> has been <span style="color:#16a34a;font-weight:700;">approved</span>!</p>
      <p>Your join code is:</p>
      <p style="font-size:26px;font-weight:700;letter-spacing:5px;margin:20px 0;font-family:monospace;">${escapeHtml(joinCode)}</p>
      <p>Enter this code on the GamersHub Tournaments page to complete your entry. It is single-use.</p>
    </div>
  `;
  if (!isSmtpConfigured()) {
    console.info(`[GamersHub Registration] Approval email for ${to}: join code ${joinCode}`);
    return { mode: "console" };
  }
  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from: SMTP_FROM, to, subject, text, html });
  console.info(`[GamersHub Email] Registration rejection email sent to ${to} via ${SMTP_SERVICE || SMTP_HOST}:${SMTP_PORT} (messageId=${info.messageId})`);
  return { mode: "smtp" };
}

async function sendRegistrationRejectionEmail({ to, teamName, tournamentTitle, reason }) {
  if (!to) return;
  const subject = `GamersHub tournament registration update`;
  const text = [
    `Hi ${teamName},`,
    "",
    `We regret to inform you that your registration for "${tournamentTitle}" was not approved.`,
    reason ? `\nReason: ${reason}` : "",
    "",
    "Please contact the organizers if you have questions.",
  ].join("\n");
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
      <p>Hi <strong>${escapeHtml(teamName)}</strong>,</p>
      <p>Unfortunately, your registration for <strong>${escapeHtml(tournamentTitle)}</strong> was not approved.</p>
      ${reason ? `<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ""}
      <p>Please contact the tournament organizers for more information.</p>
    </div>
  `;
  if (!isSmtpConfigured()) {
    console.info(`[GamersHub Registration] Rejection email for ${to}`);
    return { mode: "console" };
  }
  const transporter = await getTransporter();
  await transporter.sendMail({ from: SMTP_FROM, to, subject, text, html });
  return { mode: "smtp" };
}

function isSmtpConfigured() {
  return Boolean(BREVO_API_KEY && SMTP_FROM) || Boolean(SMTP_FROM && SMTP_USER && SMTP_PASS && (SMTP_SERVICE || SMTP_HOST));
}

async function getTransporter() {
  if (BREVO_API_KEY) return brevoTransport;
  if (!transporterPromise) {
    // Drop a failed attempt so the next request retries instead of reusing the rejection until restart.
    transporterPromise = createTransporter().catch((error) => {
      transporterPromise = null;
      throw error;
    });
  }

  return transporterPromise;
}

async function createTransporter() {
  const resolvedHost = SMTP_SERVICE ? null : await resolveSmtpHost();
  const transportOptions = SMTP_SERVICE
    ? {
        service: SMTP_SERVICE,
        // Render has no IPv6 route, and Gmail resolves to IPv6 first (ENETUNREACH).
        family: 4,
        auth: {
          user: SMTP_USER,
          pass: SMTP_PASS,
        },
      }
    : {
        host: resolvedHost?.address || SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_SECURE,
        family: resolvedHost?.family,
        auth: {
          user: SMTP_USER,
          pass: SMTP_PASS,
        },
        tls: {
          servername: SMTP_HOST,
        },
      };

  console.info(`[GamersHub Email] Initializing SMTP transport using ${SMTP_SERVICE || SMTP_HOST}:${SMTP_PORT}, secure=${SMTP_SECURE}`);
  const transporter = nodemailer.createTransport(transportOptions);
  await transporter.verify();
  console.info(`[GamersHub Email] SMTP transport verified successfully`);
  return transporter;
}

async function resolveSmtpHost() {
  if (!SMTP_HOST) {
    return null;
  }

  try {
    return await dns.lookup(SMTP_HOST, { family: 4 });
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

module.exports = {
  sendMfaCodeEmail,
  sendPasswordResetEmail,
  sendRegistrationApprovalEmail,
  sendRegistrationRejectionEmail,
  isSmtpConfigured,
};
