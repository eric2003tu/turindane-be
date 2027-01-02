import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import '../src/timezone.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/**
 * Runs the whole app against the database in DATABASE_URL, which must hold the demo data (npm run db:seed).
 * Reads only: nothing here changes a row, apart from the sign-in recorded in the audit log.
 */
describe('Umusanzu Wanjye API (e2e)', () => {
  let app: NestExpressApplication;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error', 'warn'] }));
    await app.init();
    server = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await app?.close();
  });

  const signIn = async (email: string) => {
    const res = await request(server).post('/api/auth/sign-in').send({ email, password: 'demo1234' }).expect(200);
    return res.body.accessToken as string;
  };

  it('answers the health probes outside /api', async () => {
    await request(server).get('/health').expect(200);
    await request(server).get('/ready').expect(200);
  });

  it('shows the landing page figures to anyone', async () => {
    const res = await request(server).get('/api/analytics/public').expect(200);
    expect(res.body).toMatchObject({ institutions: expect.any(Number), openNow: expect.any(Number), people: expect.any(Number) });
    expect(res.body.districts).toBeLessThanOrEqual(30);
  });

  it('asks for a sign-in on personal routes', async () => {
    await request(server).get('/api/me').expect(401);
    await request(server).get('/api/digest/me').expect(401);
  });

  it('lists what is wrong with a malformed body', async () => {
    const res = await request(server).post('/api/auth/sign-in').send({ email: 'not-an-email', extra: true }).expect(400);
    expect(res.body.message).toEqual(expect.arrayContaining([expect.stringContaining('email'), expect.stringContaining('extra')]));
  });

  it('gives a resident their own figures and keeps them out of the admin pages', async () => {
    const token = await signIn('aline@demo.rw');
    const auth = { Authorization: `Bearer ${token}` };
    const me = await request(server).get('/api/me').set(auth).expect(200);
    expect(me.body).toMatchObject({ id: 'u_aline', role: 'resident' });
    expect(me.body).not.toHaveProperty('passwordHash');

    const overview = await request(server).get('/api/analytics/overview').set(auth).expect(200);
    expect(overview.body.scope).toMatchObject({ kind: 'area', level: 'district', district: me.body.place.district });
    await request(server).get('/api/analytics/overview?district=Musanze').set(auth).expect(403);
    await request(server).get('/api/users').set(auth).expect(403);
    await request(server).post('/api/digest/send').set(auth).expect(403);
  });

  it('lets a leader see the reports their office handles', async () => {
    const token = await signIn('bosco@demo.rw');
    const res = await request(server).get('/api/reports?scope=handling&pageSize=5').set({ Authorization: `Bearer ${token}` }).expect(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const r of res.body.items) expect(r.code).toMatch(/^UW-\d+$/);
  });

  it('shows an institution the answers offices gave it, and no one else', async () => {
    const staff = { Authorization: `Bearer ${await signIn('patrick@demo.rw')}` };
    const res = await request(server).get('/api/messages/answers?limit=3').set(staff).expect(200);
    expect(res.body.length).toBeLessThanOrEqual(3);
    for (const a of res.body) expect(a).toMatchObject({ report: { code: expect.stringMatching(/^UW-\d+$/) }, office: expect.stringContaining(':') });
    await request(server).get('/api/messages/answers?limit=50').set(staff).expect(400);

    const leader = { Authorization: `Bearer ${await signIn('pacifique@demo.rw')}` };
    await request(server).get('/api/messages/answers').set(leader).expect(403);
  });

  it('keeps update requests out of a leader’s other messages when asked', async () => {
    const leader = { Authorization: `Bearer ${await signIn('pacifique@demo.rw')}` };
    const res = await request(server).get('/api/messages?box=inbox&followUps=false&pageSize=50').set(leader).expect(200);
    for (const m of res.body.items) expect(m.followUp).toBeUndefined();
  });

  it('names who planned each Umuganda job', async () => {
    const leader = { Authorization: `Bearer ${await signIn('bosco@demo.rw')}` };
    const res = await request(server).get('/api/umuganda').set(leader).expect(200);
    expect(res.body.doneThisYear).toEqual(expect.any(Number));
    const named = new Set(res.body.organisers.map((p: { id: string }) => p.id));
    for (const r of res.body.planned) expect(named.has(r.umuganda.byId)).toBe(true);
  });

  it('documents every route', async () => {
    const res = await request(server).get('/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/api/reports', '/api/analytics/overview', '/api/digest/me']));
  });
});
