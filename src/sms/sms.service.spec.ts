import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { SMS, SmsService, smsText } from './sms.service.js';

const PINDO = { PINDO_TOKEN: 'test-token', PINDO_SENDER: 'Umusanzu', PINDO_URL: 'https://pindo.test/v1/sms/', SMS_CODES_IN_CONSOLE: false, SMS_PER_DAY: 300 };

const service = (env: Partial<Record<string, unknown>>) =>
  new SmsService({ get: (key: string) => env[key] } as unknown as ConfigService<Env, true>);

/** Pindo, faked: every call is answered with this status and body. */
function fakePindo(status = 201, body: unknown = { sms_id: 'out_sms_1', status: 'sent', item_count: 1, remaining_balance: 9.99 }) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SmsService with Pindo', () => {
  it('sends to Pindo with the token, the number in +250 form and the sender', async () => {
    const fetch = fakePindo();
    expect(await service(PINDO).send('0788 123 456', 'Hello')).toBe(true);
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://pindo.test/v1/sms/');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer test-token');
    expect(JSON.parse(init.body as string)).toEqual({ to: '+250788123456', text: 'Hello', sender: 'Umusanzu' });
  });

  it('answers false, without throwing, when Pindo refuses', async () => {
    fakePindo(401, { message: 'unauthorized' });
    expect(await service(PINDO).send('+250788123456', 'Hello')).toBe(false);
  });

  it('answers false when Pindo cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('getaddrinfo ENOTFOUND'))));
    expect(await service(PINDO).send('+250788123456', 'Hello')).toBe(false);
  });

  it('sends nothing to a number that is not a Rwandan mobile', async () => {
    const fetch = fakePindo();
    expect(await service(PINDO).send('+33612345678', 'Hello')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends nothing, and is not available, without a token', async () => {
    const fetch = fakePindo();
    const sms = service({ ...PINDO, PINDO_TOKEN: undefined });
    expect(sms.available).toBe(false);
    expect(await sms.send('+250788123456', 'Hello')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stops texts people ask for at SMS_PER_DAY, but not the others', async () => {
    const fetch = fakePindo();
    const sms = service({ ...PINDO, SMS_PER_DAY: 2 });
    expect(await sms.send('+250788123456', 'code 1', { asked: true })).toBe(true);
    expect(await sms.send('+250788123456', 'code 2', { asked: true })).toBe(true);
    expect(await sms.send('+250788123456', 'code 3', { asked: true })).toBe(false);
    expect(await sms.send('+250788123456', 'alert')).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('sends many a few at a time and counts what went out', async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) =>
      JSON.parse(init.body as string).to === '+250788000002' ? new Response('{}', { status: 409 }) : new Response('{}', { status: 201 }),
    );
    vi.stubGlobal('fetch', fetch);
    const phones = ['+250788000001', '+250788000002', '+250788000003', '+250788000004', '+250788000005', '+250788000006'];
    expect(await service(PINDO).sendMany(phones.map((phone) => ({ phone, text: 'alert' })))).toEqual({ sent: 5, failed: 1 });
    expect(fetch).toHaveBeenCalledTimes(6);
  });
});

describe('SMS texts', () => {
  // One character outside the GSM alphabet (’ or a curly quote) makes a message Unicode, with shorter segments.
  const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà{}]*$/;

  it('use only GSM characters', () => {
    for (const texts of Object.values(SMS)) for (const text of Object.values(texts)) expect(text).toMatch(GSM);
  });

  it('fill in their placeholders', () => {
    expect(smsText(SMS.code, 'rw', { code: '123456' })).toBe('Umusanzu Wanjye: kode yawe ni 123456. Imara iminota 10. Ntuzayihe undi muntu.');
  });
});
