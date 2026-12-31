import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import type { Mail } from './messages.js';

const RESEND_URL = 'https://api.resend.com/emails';

/**
 * Sends the app's emails through Resend's HTTP API. Without RESEND_API_KEY it sends nothing, and says
 * so at startup. A failure is logged and never thrown: an email that could not go out must not turn the
 * request that caused it into an error, nor tell the caller whether the address has an account.
 */
@Injectable()
export class MailService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  get configured(): boolean {
    return !!this.config.get('RESEND_API_KEY', { infer: true });
  }

  onApplicationBootstrap(): void {
    if (this.configured) this.logger.log(`Emails go out through Resend, from ${this.config.get('MAIL_FROM', { infer: true })}`);
    else this.logger.warn('No email is sent: RESEND_API_KEY is not set');
  }

  async send(to: string, mail: Mail): Promise<boolean> {
    const key = this.config.get('RESEND_API_KEY', { infer: true });
    if (!key) return false;
    try {
      const res = await fetch(RESEND_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: this.config.get('MAIL_FROM', { infer: true }), to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        // Resend says why in plain words: an unverified domain, a test sender writing to someone else, a revoked key.
        this.logger.error('Resend refused the email', { status: res.status, reason: (await res.text()).slice(0, 300) });
        return false;
      }
      // Resend's id finds the email in its dashboard (Emails), with whether it was delivered.
      const { id } = (await res.json().catch(() => ({}))) as { id?: string };
      this.logger.log('Email sent', { subject: mail.subject, id });
      return true;
    } catch (error) {
      this.logger.error('Email could not be sent', { error: (error as Error).message });
      return false;
    }
  }
}
