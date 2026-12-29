import crypto from 'node:crypto';
import { db, tx, now } from '../db.js';
import { forbidden } from '../errors.js';
import { verifyGoogleIdToken, ownerEmails } from './google.js';
import { createSession } from './auth.js';
import { ensureWallet } from './wallet.js';
import { audit } from './audit.js';

/**
 * Sign in or create an account from a verified Google ID token.
 * Rules:
 * - Same Google email as an existing account: link it (only when Google says the email is verified).
 * - Owner emails (OWNER_EMAILS) are promoted to super_admin on Google sign-in. Demotion is manual (admin Users page).
 * - Suspended accounts are refused.
 */
export async function signInWithGoogle({ credential, userAgent, ip }) {
  const g = await verifyGoogleIdToken(credential);
  const isOwner = ownerEmails().has(g.email);

  const result = tx(() => {
    let user = db.prepare('SELECT * FROM users WHERE google_sub=?').get(g.sub)
      || db.prepare('SELECT * FROM users WHERE email=?').get(g.email);
    const t = now();

    if (user) {
      if (user.status !== 'active') throw forbidden('This account is suspended', 'ACCOUNT_SUSPENDED');
      const updates = [];
      const args = [];
      if (user.google_sub !== g.sub) { updates.push('google_sub=?'); args.push(g.sub); }
      if (!user.email_verified_at) { updates.push('email_verified_at=?'); args.push(t); }
      if (!user.avatar_url && g.picture) { updates.push('avatar_url=?'); args.push(g.picture); }
      // Owners are promoted here. Demotion is never automatic: change roles in the admin Users page.
      const promote = isOwner && user.role !== 'super_admin';
      if (promote) { updates.push("role='super_admin'"); }
      if (updates.length) {
        db.prepare(`UPDATE users SET ${updates.join(', ')}, updated_at=? WHERE id=?`).run(...args, t, user.id);
        user = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
      }
      if (promote) {
        audit({ actorId: user.id, action: 'owner.granted', targetType: 'user', targetId: user.id, ip, details: { via: 'google' } });
      }
      return { user, created: false, linked: true };
    }

    // New account from Google: no password, email already verified by Google.
    const id = crypto.randomUUID();
    const name = (g.name || g.email.split('@')[0]).slice(0, 40);
    db.prepare(`INSERT INTO users (id, email, password_hash, display_name, avatar_url, role, email_verified_at, google_sub, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, g.email, 'google-only', name, g.picture, isOwner ? 'super_admin' : 'user', t, g.sub, t, t);
    ensureWallet(id);
    if (isOwner) audit({ actorId: id, action: 'owner.granted', targetType: 'user', targetId: id, ip, details: { via: 'google', created: true } });
    return { user: db.prepare('SELECT * FROM users WHERE id=?').get(id), created: true, linked: false };
  });

  const session = createSession(result.user, userAgent);
  return { ...session, created: result.created, linked: result.linked };
}
