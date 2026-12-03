const { sendMailWithFallback } = require('./mailerFallback');

const sendEmail = async (options) => {
  const result = await sendMailWithFallback({
    to: options.email,
    subject: options.subject,
    text: options.message,
    html: options.html,
  });

  console.log(`Email sent successfully via ${result.provider}!`, result.info);
  return result.info;
};

module.exports = sendEmail;