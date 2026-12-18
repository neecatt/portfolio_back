import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { PrismaService } from './../src/prisma/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { AUTH_RATE_LIMIT } from './../src/auth/rate-limit.guard';

// Runs against DATABASE_URL: point it at a throwaway database with the
// migrations applied, never at production. It creates and deletes rows.

const SECRET = 'e2e-session-secret-'.padEnd(40, 'x');
const SETUP = 'e2e-setup-token-'.padEnd(30, 'x');
const PASSKEY_ID = 'e2e-passkey';

describe('Security (e2e)', () => {
  const env = process.env;
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let token: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    process.env = {
      ...env,
      ADMIN_SESSION_SECRET: SECRET,
      ADMIN_SETUP_TOKEN: SETUP,
      WEBAUTHN_RP_ID: 'localhost',
      WEBAUTHN_ORIGINS: 'http://localhost:5173',
    };
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    await prisma.adminPasskey.deleteMany({ where: { id: PASSKEY_ID } });
    await prisma.adminPasskey.create({
      data: {
        id: PASSKEY_ID,
        publicKey: Buffer.from([1]),
        transports: [],
        deviceType: 'singleDevice',
        backedUp: false,
        name: 'e2e',
      },
    });
    token = new SessionService().issue(PASSKEY_ID, SECRET).token;
  });

  afterAll(async () => {
    await prisma.projects.deleteMany({
      where: { title: { startsWith: 'e2e ' } },
    });
    await prisma.experience.deleteMany({
      where: { jobTitle: { startsWith: 'e2e ' } },
    });
    await prisma.adminPasskey.deleteMany({
      where: { id: { startsWith: 'e2e' } },
    });
    await app.close();
    process.env = env;
  });

  describe('write routes need a session', () => {
    const writes: [string, string][] = [
      ['post', '/projects'],
      ['patch', '/projects/1'],
      ['delete', '/projects/1'],
      ['post', '/experience'],
      ['patch', '/experience/1'],
      ['delete', '/experience/1'],
      ['post', '/education'],
      ['patch', '/education/1'],
      ['delete', '/education/1'],
      ['post', '/resume'],
      ['patch', '/resume/1'],
      ['delete', '/resume/1'],
      ['get', '/s3/presigned-url?filename=x&type=image/png'],
      ['get', '/auth/passkeys'],
      ['delete', '/auth/passkeys/x'],
    ];

    it.each(writes)('%s %s without a token is 401', async (method, path) => {
      await request(app.getHttpServer())[method](path).send({}).expect(401);
    });

    it.each(writes)(
      '%s %s with a forged token is 401',
      async (method, path) => {
        const forged = new SessionService().issue(
          PASSKEY_ID,
          'f'.repeat(40),
        ).token;
        await request(app.getHttpServer())
          [method](path)
          .set('Authorization', `Bearer ${forged}`)
          .send({})
          .expect(401);
      },
    );

    it('reads stay public', async () => {
      await request(app.getHttpServer()).get('/projects').expect(200);
      await request(app.getHttpServer()).get('/experience').expect(200);
      await request(app.getHttpServer()).get('/education').expect(200);
      await request(app.getHttpServer()).get('/auth/status').expect(200);
    });
  });

  describe('with a session', () => {
    it('creates a project and drops undeclared fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/projects')
        .set(auth())
        .send({
          id: 999999,
          title: 'e2e project',
          description: 'made by the security e2e test',
          techStack: [],
          githubLink: 'https://github.com/example/e2e',
          websiteLink: '',
        })
        .expect(201);
      expect(response.body.id).not.toBe(999999);
    });

    it('refuses a javascript: link', async () => {
      const response = await request(app.getHttpServer())
        .post('/projects')
        .set(auth())
        .send({
          title: 'e2e bad link',
          description: 'x',
          techStack: [],
          websiteLink: 'javascript:alert(1)',
        })
        .expect(400);
      expect(JSON.stringify(response.body.message)).toContain('websiteLink');
    });

    it("can't change an experience's id through the body", async () => {
      const created = await request(app.getHttpServer())
        .post('/experience')
        .set(auth())
        .send({
          jobTitle: 'e2e role',
          companyName: 'e2e',
          date: '2020',
          description: [],
          latest: false,
        })
        .expect(201);
      const patched = await request(app.getHttpServer())
        .patch(`/experience/${created.body.id}`)
        .set(auth())
        .send({ id: 999999, companyName: 'e2e changed' })
        .expect(200);
      expect(patched.body.id).toBe(created.body.id);
      expect(patched.body.companyName).toBe('e2e changed');
    });

    it("a removed passkey's session stops working", async () => {
      await prisma.adminPasskey.create({
        data: {
          id: 'e2e-gone',
          publicKey: Buffer.from([1]),
          transports: [],
          deviceType: 'singleDevice',
          backedUp: false,
          name: 'gone',
        },
      });
      const gone = new SessionService().issue('e2e-gone', SECRET).token;
      await request(app.getHttpServer())
        .get('/auth/session')
        .set('Authorization', `Bearer ${gone}`)
        .expect(200);
      await prisma.adminPasskey.delete({ where: { id: 'e2e-gone' } });
      await request(app.getHttpServer())
        .get('/auth/session')
        .set('Authorization', `Bearer ${gone}`)
        .expect(401);
      // ...and it can't be used to enrol a new passkey either.
      await request(app.getHttpServer())
        .post('/auth/register/options')
        .set('Authorization', `Bearer ${gone}`)
        .send({})
        .expect(401);
    });
  });

  describe('public endpoints', () => {
    it("download-url only signs the résumé's file", async () => {
      await request(app.getHttpServer())
        .get('/s3/download-url?filename=projects/anything.png')
        .expect(404);
    });

    it('a wrong setup token is refused', async () => {
      await request(app.getHttpServer())
        .post('/auth/register/options')
        .send({ setupToken: 'wrong-token-wrong-token-wrong' })
        .expect(401);
    });

    it('sign-in requests are rate limited per address', async () => {
      const server = app.getHttpServer();
      const statuses: number[] = [];
      for (let i = 0; i <= AUTH_RATE_LIMIT + 1; i += 1) {
        const response = await request(server).post('/auth/login/options');
        statuses.push(response.status);
      }
      expect(statuses).toContain(429);
    });
  });
});
