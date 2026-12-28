import { createTransport } from 'nodemailer';

export interface Mail { to: string; subject: string; text: string }
// Where a message went: to the person's inbox, or to this server's terminal.
export type Delivery = 'email' | 'terminal';
export type SendMail = (mail: Mail) => Promise<Delivery>;

// Email goes through the SMTP account in .env. With none set, as while the app is being built,
// the message is printed in the terminal the server runs in, where only its operator sees it.
export const sendMail: SendMail = async ({ to, subject, text }) => {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass, MAIL_FROM } = process.env;
  if (!host) {
    console.log(`\n[email not set up] To: ${to}\n${subject}\n${text}\n`);
    return 'terminal';
  }
  const port = Number(process.env.SMTP_PORT) || 587;
  await createTransport({
    host, port,
    // 465 is encrypted from the start. Any other port has to switch to encryption before the
    // password is sent.
    secure: port === 465, requireTLS: port !== 465,
    auth: user ? { user, pass } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  }).sendMail({ from: MAIL_FROM || user, to, subject, text });
  return 'email';
};
