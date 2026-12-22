import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { logger } from '../logger.js';

// Sends email through any SMTP server (Gmail, Brevo, Mailtrap, ...).
// Without SMTP settings in development, the message is written to the server log
// instead, so the reset flow can still be tried locally. It is never sent back
// in the HTTP response, because that would let anyone reset anyone's password.
export function createMailer() {
    if (!config.SMTP_HOST) {
        if (config.isProd) logger.warn('SMTP_HOST is not set: password reset emails cannot be sent');
        return {
            async send({ to, subject, text }) {
                if (config.isProd) throw new Error('email is not configured');
                logger.info({ to, subject, text }, 'email not sent (no SMTP configured); content logged for local development');
            },
        };
    }

    const transport = nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
    });
    return {
        async send({ to, subject, text }) {
            await transport.sendMail({ from: config.MAIL_FROM, to, subject, text });
        },
    };
}
