const nodemailer = require("nodemailer");
const axios = require("axios");

const NETWORK_FALLBACK_CODES = new Set([
  "EACCES",
  "ECONNECTION",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ESOCKET",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ENOTFOUND",
]);

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) return null;

  return {
    host,
    port,
    secure: port === 465, // 465 uses SSL/TLS; 587/2525 use STARTTLS
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  };
}

function createSmtpTransporter() {
  const config = getSmtpConfig();
  return config ? nodemailer.createTransport(config) : null;
}

function getFromAddress() {
  const fromEmail =
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "no-reply@angelzapp.com";

  return fromEmail.includes("<") ? fromEmail : `"Angelz Platform" <${fromEmail}>`;
}

function stripHtml(html = "") {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function sendViaHttpsApi({ from, to, subject, text, html }) {
  if (process.env.RESEND_API_KEY) {
    const res = await axios.post(
      "https://api.resend.com/emails",
      { from, to: [to], subject, text, html },
      {
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        timeout: 10000,
      }
    );
    return { provider: "resend", info: res.data };
  }

  if (process.env.BREVO_API_KEY) {
    const emailMatch = from.match(/<([^>]+)>/);
    const senderEmail = emailMatch ? emailMatch[1] : from;
    const res = await axios.post(
      "https://api.brevo.com/v3/smtp/email",
      {
        sender: { name: "Angelz Platform", email: senderEmail },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      },
      {
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json",
        },
        timeout: 10000,
      }
    );
    return { provider: "brevo", info: res.data };
  }

  if (process.env.SENDGRID_API_KEY) {
    const emailMatch = from.match(/<([^>]+)>/);
    const senderEmail = emailMatch ? emailMatch[1] : from;
    const res = await axios.post(
      "https://api.sendgrid.com/v3/mail/send",
      {
        personalizations: [{ to: [{ email: to }] }],
        from: { email: senderEmail, name: "Angelz Platform" },
        subject,
        content: [
          ...(text ? [{ type: "text/plain", value: text }] : []),
          ...(html ? [{ type: "text/html", value: html }] : []),
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
          "Content-Type": "application/json",
        },
        timeout: 10000,
      }
    );
    return { provider: "sendgrid", info: res.data };
  }

  return null;
}

async function sendViaGoDaddyGateway({ to, subject, text, html }) {
  const gatewayUrl =
    process.env.EMAIL_GATEWAY_URL?.trim() || "http://127.0.0.1:2525/api/email/send";

  const res = await axios.post(
    gatewayUrl,
    {
      to: Array.isArray(to) ? to : [to],
      subject,
      text: text || stripHtml(html),
      ...(html ? { html } : {}),
    },
    {
      headers: { "Content-Type": "application/json" },
      timeout: 6000,
    }
  );

  return { provider: "godaddy-gateway", info: res.data };
}

/**
 * Send email with automatic fallback:
 * 1. Configured SMTP (works locally and where outbound SMTP ports are open)
 * 2. Configured HTTPS email API over port 443 (RESEND_API_KEY / BREVO_API_KEY / SENDGRID_API_KEY)
 * 3. GoDaddy Node.js Hosting internal HTTP email gateway (127.0.0.1:2525/api/email/send)
 */
async function sendMailWithFallback({ to, subject, text, html, from }) {
  const sender = from || getFromAddress();
  const plainText = text || stripHtml(html);
  const errors = [];

  // 1. Primary: SMTP (local dev / unrestricted servers)
  const transporter = createSmtpTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: sender,
        to,
        subject,
        text: plainText,
        html,
      });
      return { provider: "smtp", info };
    } catch (smtpErr) {
      errors.push(`SMTP (${smtpErr.code || smtpErr.message})`);
      const isNetworkBlocked =
        NETWORK_FALLBACK_CODES.has(smtpErr.code) ||
        /EACCES|ETIMEDOUT|ECONNREFUSED|ESOCKET|wrong version number/i.test(smtpErr.message || "");

      if (!isNetworkBlocked) {
        throw smtpErr;
      }
      console.warn(`⚠️ SMTP unavailable (${smtpErr.code || smtpErr.message}), trying fallback email transport...`);
    }
  }

  // 2. Fallback: HTTPS transactional email API (port 443)
  try {
    const apiResult = await sendViaHttpsApi({
      from: sender,
      to,
      subject,
      text: plainText,
      html,
    });
    if (apiResult) return apiResult;
  } catch (apiErr) {
    errors.push(`HTTPS API (${apiErr.response?.status || apiErr.message})`);
    console.warn("⚠️ HTTPS email API fallback failed:", apiErr.response?.data || apiErr.message);
  }

  // 3. Fallback: GoDaddy Node.js internal gateway (http://127.0.0.1:2525/api/email/send)
  try {
    return await sendViaGoDaddyGateway({ to, subject, text: plainText, html });
  } catch (gwErr) {
    errors.push(`GoDaddy Gateway (${gwErr.code || gwErr.response?.status || gwErr.message})`);
  }

  const finalErr = new Error(`All email transports failed: ${errors.join("; ")}`);
  finalErr.code = "EMAIL_ALL_FAILED";
  throw finalErr;
}

function verifySmtpOnStartup() {
  const transporter = createSmtpTransporter();
  if (!transporter) {
    console.log("ℹ️ SMTP not configured — email delivery will use HTTPS API or GoDaddy gateway fallback.");
    return;
  }

  transporter.verify((error) => {
    if (error) {
      if (NETWORK_FALLBACK_CODES.has(error.code)) {
        console.warn(`⚠️ SMTP (${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587}) unreachable (${error.code}). Will fall back to HTTPS API / GoDaddy gateway when sending.`);
      } else {
        console.error("========================================");
        console.error("❌ SMTP CONNECTION ERROR");
        console.error("========================================");
        console.error(error);
      }
    } else {
      console.log("========================================");
      console.log("✅ SMTP SERVER READY");
      console.log("========================================");
      console.log("SMTP Host:", process.env.SMTP_HOST);
      console.log("SMTP Port:", process.env.SMTP_PORT || 587);
      console.log("SMTP User:", process.env.SMTP_USER);
    }
  });
}

module.exports = {
  sendMailWithFallback,
  verifySmtpOnStartup,
};
