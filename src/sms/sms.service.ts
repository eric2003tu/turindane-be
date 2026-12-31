import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { maskPhone } from '../domain/phone.js';
import type { Language } from '../translation/mymemory.client.js';

/** The texts Turindane sends by SMS, short enough for one message. */
export const SMS = {
  code: {
    en: 'Turindane: your code is {code}. It works for 10 minutes. Never share it with anyone.',
    fr: 'Turindane : votre code est {code}. Il est valable 10 minutes. Ne le donnez à personne.',
    rw: 'Turindane: kode yawe ni {code}. Imara iminota 10. Ntuzayihe undi muntu.',
  },
  reset: {
    en: 'Turindane: choose a new password here: {link} (works for 30 minutes). If you did not ask for it, ignore this.',
    fr: 'Turindane : choisissez un nouveau mot de passe ici : {link} (valable 30 minutes). Si vous ne l’avez pas demandé, ignorez ce message.',
    rw: 'Turindane: hitamo ijambobanga rishya hano: {link} (rimara iminota 30). Niba utabisabye, wirengagize ubu butumwa.',
  },
} satisfies Record<string, Record<Language, string>>;

export const smsText = (text: Record<Language, string>, language: Language, params: Record<string, string>) =>
  text[language].replace(/\{(\w+)\}/g, (match, name: string) => params[name] ?? match);

/**
 * Text messages. No SMS service is connected yet: until one is, messages go nowhere, and phone codes are
 * switched off. On a developer's machine SMS_CODES_IN_CONSOLE writes them to the log instead, so the phone
 * flows can be tried; it is refused in production.
 */
@Injectable()
export class SmsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Whether a message sent now reaches anyone (or the log, on a developer's machine). */
  get available(): boolean {
    return this.config.get('SMS_CODES_IN_CONSOLE', { infer: true });
  }

  onApplicationBootstrap() {
    if (this.available) this.logger.warn('No SMS service is connected: text messages are written to this log (SMS_CODES_IN_CONSOLE)');
  }

  /** Sends a text; false when nothing could take it. */
  async send(phone: string, text: string): Promise<boolean> {
    if (!this.available) return false;
    this.logger.warn(`SMS to ${maskPhone(phone)}, shown because SMS_CODES_IN_CONSOLE is on: ${text}`);
    return true;
  }
}
