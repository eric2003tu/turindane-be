import { BadRequestException, HttpException, HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { CacheService } from '../cache/cache.service.js';
import { Database } from '../database/database.service.js';
import { maskPhone, normalizePhone } from '../domain/phone.js';
import type { Orm } from '../prisma/db.js';
import { SMS, SmsService, smsText } from '../sms/sms.service.js';
import type { Language } from '../translation/mymemory.client.js';

const CODE_TTL_MS = 10 * 60_000;
const HOUR_MS = 60 * 60_000;
/** Codes one number can be sent in an hour, so nobody can flood someone's phone with them. */
const CODES_PER_HOUR = 5;
/** Wrong codes typed before a code stops working. */
const MAX_ATTEMPTS = 5;

const hashOf = (phone: string, code: string) => createHash('sha256').update(`${phone}:${code}`).digest();

/** A Rwandan mobile number in its one stored form, or a 400 that says what is wrong. */
export function requirePhone(input: string): string {
  const phone = normalizePhone(input);
  if (!phone) throw new BadRequestException('Enter a Rwandan mobile number, such as 0788 123 456.');
  return phone;
}

/**
 * Six-digit codes sent by SMS to prove someone holds a phone number. A code works for ten minutes, only
 * the newest one for a number works, and five wrong tries end it. Only a hash of each code is kept.
 */
@Injectable()
export class PhoneCodesService {
  constructor(
    private readonly db: Database,
    private readonly cache: CacheService,
    private readonly sms: SmsService,
  ) {}

  get available(): boolean {
    return this.sms.available;
  }

  /** Sends a new code. The answer says where it went, masked, and how many more can be asked for this hour. */
  async send(input: string, language: Language = 'en'): Promise<{ phone: string; sentTo: string; expiresAt: Date; codesLeft: number }> {
    if (!this.available) throw new ServiceUnavailableException('Codes by SMS are not available yet.');
    const phone = requirePhone(input);
    const codesLeft = await this.take(phone);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
    await this.db.transaction(async (tx) => {
      // Only the newest code works: the ones sent before stop working.
      await tx.orm.public.PhoneCode.where({ phone, usedAt: null }).updateAll({ usedAt: now });
      await tx.orm.public.PhoneCode.create({ phone, codeHash: hashOf(phone, code).toString('hex'), expiresAt });
    });
    // Telling someone a code is on its way when Pindo refused it would leave them waiting for nothing.
    if (!(await this.sms.send(phone, smsText(SMS.code, language, { code }), { asked: true }))) {
      throw new ServiceUnavailableException('The code could not be sent. Try again in a few minutes.');
    }
    return { phone, sentTo: maskPhone(phone), expiresAt, codesLeft };
  }

  /**
   * Checks a code for a number, counting a wrong one against it. With `spend`, a right code is used up;
   * without, it stays good, so a caller can check it first and spend it once its own work succeeds.
   */
  async check(input: string, code: string, { spend }: { spend: boolean }, orm: Orm = this.db.orm): Promise<string> {
    const phone = requirePhone(input);
    const now = new Date();
    const found = await orm.PhoneCode.where({ phone, usedAt: null })
      .where((c) => c.expiresAt.gt(now))
      .orderBy((c) => c.createdAt.desc())
      .first();
    if (!found || found.attempts >= MAX_ATTEMPTS) throw new BadRequestException('This code has expired or was used. Ask for a new one.');
    const right = /^\d{6}$/.test(code) && timingSafeEqual(Buffer.from(found.codeHash, 'hex'), hashOf(phone, code));
    if (!right) {
      await orm.PhoneCode.where({ id: found.id }).updateFirst({ attempts: found.attempts + 1 });
      throw new BadRequestException(found.attempts + 1 >= MAX_ATTEMPTS ? 'Too many wrong codes. Ask for a new one.' : 'That code is not right. Check the SMS and try again.');
    }
    if (spend) await orm.PhoneCode.where({ id: found.id, usedAt: null }).updateFirst({ usedAt: now });
    return phone;
  }

  /** Counts the codes sent to a number in the last hour; past the limit, a 429 says when the next can be asked for. */
  private async take(phone: string): Promise<number> {
    const key = `phone-codes:${createHash('sha256').update(phone).digest('hex')}`;
    const now = Date.now();
    const sent = ((await this.cache.get<number[]>(key)) ?? []).filter((at) => at > now - HOUR_MS);
    if (sent.length >= CODES_PER_HOUR) {
      const availableAt = new Date(sent[0]! + HOUR_MS).toISOString();
      throw new HttpException({ statusCode: 429, message: 'This number was sent the most codes allowed in an hour', error: 'Too Many Requests', availableAt }, HttpStatus.TOO_MANY_REQUESTS);
    }
    sent.push(now);
    await this.cache.set(key, sent, HOUR_MS);
    return CODES_PER_HOUR - sent.length;
  }
}
