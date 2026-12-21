import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Errors, AppError, ERROR_CODES } from '../../shared/errors.js';
import { validateEmail, validateId } from '../../shared/validators.js';
import { generateId } from '../db/client.js';
import { requireAdmin, requireMember } from '../middleware/auth.middleware.js';
import { minuteLimit } from '../middleware/traffic.js';
import { issueSessionForPerson, serializeClearSessionCookie } from './session.js';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const dummy = 's1.' + randomBytes(16).toString('hex') + '.' + randomBytes(64).toString('hex');
const denied = () => new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'Incorrect email, password or setup code. Ask your admin if you need a new code.');
let running = 0;

async function verifier(password, salt = randomBytes(16).toString('hex')) {
  if (running >= 3) throw new AppError('BUSY', 429, 'Sign-in is busy. Try again shortly.');
  running++;
  try {
    const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
    return 's1.' + salt + '.' + key.toString('hex');
  } finally { running--; }
}

async function matches(password, stored) {
  const encoded = stored || dummy;
  const candidate = await verifier(password, encoded.split('.')[1]);
  return candidate.length === encoded.length && timingSafeEqual(Buffer.from(candidate), Buffer.from(encoded)) && !!stored;
}

async function form(c) {
  const body = await c.req.json().catch(() => null);
  if (typeof body?.password !== 'string' || body.password.length > 256 || !body.password) {
    throw Errors.validation('Enter a password of up to 256 characters.');
  }
  return body;
}

function strong(password) {
  if (Array.from(password).length < 15 || !password.trim()) {
    throw Errors.validation('Use at least 15 characters. A phrase with several words works well.');
  }
}

export function newCode(sql, id) {
  const code = randomBytes(24).toString('base64url');
  sql.prepare('INSERT OR REPLACE INTO password_codes VALUES (?,?,?)')
    .run(id, digest(code), Date.now() + 30 * 60000);
  return code;
}

function replacePassword(sql, id, hash, now) {
  sql.prepare('INSERT OR REPLACE INTO password_credentials VALUES (?,?)').run(id, hash);
  sql.prepare('DELETE FROM password_codes WHERE person_id=?').run(id);
  sql.prepare('UPDATE sessions SET revoked_at=? WHERE person_id=? AND revoked_at IS NULL').run(now, id);
}

export function registerPasswords(app) {
  app.use('/auth/password/*', minuteLimit(60, c => c.get('peer')));
  const byAccount = minuteLimit(12, c => c.get('loginEmail'));
  app.use('/auth/password/sign-in', async (c, next) => {
    const body = await form(c);
    c.set('loginEmail', validateEmail(body.email));
    c.set('passwordForm', body);
    return byAccount(c, next);
  });
  app.post('/auth/password/sign-in', async c => {
    const body = c.get('passwordForm');
    const email = c.get('loginEmail');
    const db = c.get('db');
    const sql = db.sqlite;
    const env = c.get('appEnv');
    const person = sql.prepare(`SELECT p.id, p.status, pc.verifier FROM people p
      LEFT JOIN password_credentials pc ON pc.person_id=p.id WHERE p.email=?`).get(email);
    let id = person?.id;
    let hash = person?.verifier;
    if (body.code !== undefined) {
      strong(body.password);
      if (typeof body.code !== 'string' || !body.code.trim() || body.code.length > 256) throw denied();
      const proof = digest(body.code.trim());
      hash = await verifier(body.password);
      sql.transaction(() => {
        const now = new Date().toISOString();
        if (!sql.prepare('SELECT 1 FROM people LIMIT 1').get()) {
          const secret = process.env.PASSWORD_SETUP_KEY;
          if (!secret || secret.length < 32 || !timingSafeEqual(Buffer.from(proof), Buffer.from(digest(secret)))) throw denied();
          id = generateId('per');
          sql.prepare(`INSERT INTO people(id,email,display_name,role,status,activated_at,created_at,updated_at)
            VALUES (?,?,?,'admin','active',?,?,?)`).run(id,email,email.split('@')[0].slice(0,120),now,now,now);
        } else {
          if (!id || !sql.prepare(`SELECT 1 FROM password_codes c JOIN people p ON p.id=c.person_id
            WHERE c.person_id=? AND c.digest=? AND c.expires_at>? AND p.status!='inactive'`).get(id,proof,Date.now())) throw denied();
        }
        sql.prepare(`UPDATE people SET status='active',provider_issuer='local-password',
          provider_subject=id,activated_at=coalesce(activated_at,?),updated_at=? WHERE id=?`).run(now,now,id);
        replacePassword(sql,id,hash,now);
      }).immediate();
    } else if (!await matches(body.password, hash) || person.status !== 'active') {
      throw denied();
    }
    const { cookieHeader, session } = await issueSessionForPerson(db,env,id);
    // A reset or deactivation during asynchronous hashing must invalidate this login too.
    if (!sql.prepare(`SELECT 1 FROM password_credentials pc JOIN people p ON p.id=pc.person_id
      WHERE pc.person_id=? AND pc.verifier=? AND p.status='active'`).get(id,hash)) {
      sql.prepare('DELETE FROM sessions WHERE id=?').run(session.id);
      throw denied();
    }
    c.header('Set-Cookie',cookieHeader);
    return c.json({ authenticated: true });
  });

  app.post('/auth/password/change', requireMember, async c => {
    const body = await form(c);
    strong(body.password);
    const id = c.get('person').id;
    const sql = c.get('db').sqlite;
    const current = () => sql.prepare('SELECT verifier FROM password_credentials WHERE person_id=?').get(id)?.verifier;
    const old = current();
    if (typeof body.current !== 'string' || body.current.length > 256 || !await matches(body.current,old)) throw denied();
    const hash = await verifier(body.password);
    sql.transaction(() => {
      if (old !== current()) throw denied();
      replacePassword(sql,id,hash,new Date().toISOString());
    }).immediate();
    c.header('Set-Cookie', serializeClearSessionCookie(c.get('appEnv')));
    return c.json({ ok: true });
  });

  app.post('/api/people/:id/password-code', requireAdmin, async c => {
    const id = validateId(c.req.param('id'), 'id');
    const sql = c.get('db').sqlite;
    const target = sql.prepare("SELECT role FROM people WHERE id=? AND status!='inactive'").get(id);
    if (!target || id === c.get('person').id) throw Errors.validation('Choose another active or pending teammate.');
    return c.json({ setupCode: newCode(sql,id) });
  });
}
