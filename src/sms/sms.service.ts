import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { maskPhone, normalizePhone } from '../domain/phone.js';
import type { Language } from '../translation/mymemory.client.js';

/**
 * The texts Umusanzu Wanjye sends by SMS. Plain characters only (a straight ' rather than ’): one character outside
 * the GSM alphabet makes the whole message Unicode, with shorter segments, and Pindo bills per segment.
 */
export const SMS = {
  code: {
    en: 'Umusanzu Wanjye: your code is {code}. It works for 10 minutes. Never share it with anyone.',
    fr: 'Umusanzu Wanjye : votre code est {code}. Il est valable 10 minutes. Ne le donnez à personne.',
    rw: 'Umusanzu Wanjye: kode yawe ni {code}. Imara iminota 10. Ntuzayihe undi muntu.',
  },
  reset: {
    en: 'Umusanzu Wanjye: choose a new password here: {link} (works for 30 minutes). If you did not ask for it, ignore this.',
    fr: "Umusanzu Wanjye : choisissez un nouveau mot de passe ici : {link} (valable 30 minutes). Si vous ne l'avez pas demandé, ignorez ce message.",
    rw: 'Umusanzu Wanjye: hitamo ijambobanga rishya hano: {link} (rimara iminota 30). Niba utabisabye, wirengagize ubu butumwa.',
  },
  alert: {
    en: 'Umusanzu Wanjye: critical alert in your area.\n{title}\n{link}',
    fr: 'Umusanzu Wanjye : alerte critique dans votre secteur.\n{title}\n{link}',
    rw: 'Umusanzu Wanjye: integuza ikomeye mu gace kanyu.\n{title}\n{link}',
  },
  started: {
    en: 'Umusanzu Wanjye: work has started on your report {code}.\n{link}',
    fr: 'Umusanzu Wanjye : le travail a commencé sur votre signalement {code}.\n{link}',
    rw: 'Umusanzu Wanjye: raporo yawe {code} yatangiye gukorwaho.\n{link}',
  },
  resolved: {
    en: 'Umusanzu Wanjye: your report {code} was marked resolved. Tell us if it is really fixed:\n{link}',
    fr: "Umusanzu Wanjye : votre signalement {code} est marqué résolu. Dites-nous si c'est vraiment réglé :\n{link}",
    rw: 'Umusanzu Wanjye: raporo yawe {code} yemejwe ko yakemutse. Tubwire niba koko byakemutse:\n{link}',
  },
  closed: {
    en: 'Umusanzu Wanjye: your report {code} was closed. The reason is on its page:\n{link}',
    fr: 'Umusanzu Wanjye : votre signalement {code} a été fermé. La raison est sur sa page :\n{link}',
    rw: 'Umusanzu Wanjye: raporo yawe {code} yafunzwe. Impamvu iri ku rupapuro rwayo:\n{link}',
  },
} satisfies Record<string, Record<Language, string>>;

export const smsText = (text: Record<Language, string>, language: Language, params: Record<string, string>) =>
  text[language].replace(/\{(\w+)\}/g, (match, name: string) => params[name] ?? match);

/** Texts sent to Pindo at the same time when many go out at once (an alert). */
const AT_ONCE = 4;

/**
 * Text messages, sent through Pindo (pindo.io) when PINDO_TOKEN is set. Without it nothing is sent, and
 * phone codes are switched off; on a developer's machine SMS_CODES_IN_CONSOLE writes them to the log
 * instead, so the phone flows can be tried (refused in production). A failure is logged and never thrown:
 * the caller decides what a text that did not go out means.
 */
@Injectable()
export class SmsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Texts people asked for today, in this process: the app runs as one instance. */
  private asked = { day: '', count: 0 };

  /** Counts a text someone asked for against SMS_PER_DAY; false once today's are used up. */
  private allowAsked(): boolean {
    const limit = this.config.get('SMS_PER_DAY', { infer: true });
    if (limit === 0) return true;
    // The process runs in Kigali time (timezone.ts): the count starts again at midnight there.
    const day = new Date().toLocaleDateString('en-CA');
    if (this.asked.day !== day) this.asked = { day, count: 0 };
    if (this.asked.count >= limit) {
      if (this.asked.count === limit) this.logger.error(`No more codes or reset links by SMS today: SMS_PER_DAY (${limit}) is used up`);
      this.asked.count = limit + 1;
      return false;
    }
    this.asked.count++;
    return true;
  }

  private get pindo(): { token: string; sender: string; url: string } | undefined {
    const token = this.config.get('PINDO_TOKEN', { infer: true });
    const sender = this.config.get('PINDO_SENDER', { infer: true });
    return token && sender ? { token, sender, url: this.config.get('PINDO_URL', { infer: true }) } : undefined;
  }

  /** Whether a message sent now reaches anyone (or the log, on a developer's machine). */
  get available(): boolean {
    return !!this.pindo || this.config.get('SMS_CODES_IN_CONSOLE', { infer: true });
  }

  onApplicationBootstrap() {
    const pindo = this.pindo;
    if (pindo) this.logger.log(`Text messages go out through Pindo, from ${pindo.sender}`);
    else if (this.available) this.logger.warn('Pindo is not set up: text messages are written to this log (SMS_CODES_IN_CONSOLE)');
    else this.logger.warn('No text message is sent: PINDO_TOKEN is not set');
  }

  /**
   * Sends a text to a Rwandan mobile number; false when it did not go out. `asked`: someone asked for it
   * (a code, a reset link), so it counts against SMS_PER_DAY.
   */
  async send(phone: string, text: string, { asked = false }: { asked?: boolean } = {}): Promise<boolean> {
    // Numbers saved before phone sign-in may be as they were typed; Pindo wants +250...
    const to = normalizePhone(phone);
    if (!to) {
      this.logger.warn('No text sent: not a Rwandan mobile number', { to: maskPhone(phone) });
      return false;
    }
    if (!this.available || (asked && !this.allowAsked())) return false;
    const pindo = this.pindo;
    if (!pindo) {
      this.logger.warn(`SMS to ${maskPhone(to)}, shown because SMS_CODES_IN_CONSOLE is on: ${text}`);
      return true;
    }
    try {
      const res = await fetch(pindo.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${pindo.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ to, text, sender: pindo.sender }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        // 401: the token is wrong or was refreshed. 409: a number Pindo cannot reach, or in the wrong form.
        // The text itself is never logged: it may hold a sign-in code or a reset link.
        this.logger.error('Pindo refused the text', { to: maskPhone(to), status: res.status, reason: (await res.text()).slice(0, 300) });
        return false;
      }
      // sms_id finds the message in Pindo's dashboard; what is left of the balance warns before it runs out.
      const sent = (await res.json().catch(() => ({}))) as { sms_id?: string; status?: string; item_count?: number; remaining_balance?: number };
      this.logger.log('Text sent', { to: maskPhone(to), id: sent.sms_id, status: sent.status, segments: sent.item_count, balance: sent.remaining_balance });
      return true;
    } catch (error) {
      this.logger.error('The text could not be sent', { to: maskPhone(to), error: (error as Error).message });
      return false;
    }
  }

  /** Sends many texts, a few at a time; how many went out and how many did not. */
  async sendMany(messages: { phone: string; text: string }[]): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let next = 0;
    const worker = async () => {
      while (next < messages.length) {
        const { phone, text } = messages[next++];
        if (await this.send(phone, text)) sent++;
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, messages.length) }, worker));
    return { sent, failed: messages.length - sent };
  }
}
