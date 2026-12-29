import crypto from 'node:crypto';
import { db, tx, now } from './db.js';
import { hashPassword } from './security.js';
import { config } from './config.js';
import { DEFAULT_REWARDS } from './services/wheel.js';
import { DAILY_DEFAULTS } from './services/daily.js';
import { ensureWallet } from './services/wallet.js';
import { slugify } from './services/content.js';

const CATEGORIES = ['Romance', 'Billionaire Romance', 'CEO Romance', 'Revenge', 'Drama', 'Family', 'Mystery', 'Thriller',
  'Action', 'Fantasy', 'Historical', 'Supernatural', 'Crime', 'Suspense', 'Love & Betrayal', 'Marriage & Relationships',
  'Secret Identity', 'Second Chance', 'Enemies to Lovers', 'Time Travel', 'Comedy Drama'];

// Original demo titles (not copies of any real app's catalogue).
const SERIES = [
  { title: 'The Midnight Contract', cats: ['CEO Romance', 'Enemies to Lovers'], tags: ['office', 'contract'], eps: 12, free: 2, original: true, status: 'ongoing', pop: 980, synopsis: 'A boardroom rival offers a one-year contract marriage. Neither of them expected the terms to start feeling real.', cast: ['Ava Lin', 'Daniel Rourke'] },
  { title: 'Ashes of the Vineyard', cats: ['Revenge', 'Family'], tags: ['inheritance', 'betrayal'], eps: 10, free: 1, original: false, status: 'completed', pop: 870, synopsis: 'Returning home for her father’s funeral, a disinherited daughter uncovers the lie that cost her everything.', cast: ['Mira Holt'] },
  { title: 'Second Chance at Dawn', cats: ['Second Chance', 'Romance'], tags: ['reunion', 'small town'], eps: 8, free: 3, original: false, status: 'ongoing', pop: 760, synopsis: 'Five years after a broken engagement, two former lovers find themselves running the same small bakery.', cast: ['Leo Brandt', 'Nora Quinn'] },
  { title: 'The Clockmaker’s Daughter', cats: ['Time Travel', 'Mystery'], tags: ['time', 'secrets'], eps: 9, free: 1, original: true, status: 'ongoing', pop: 690, synopsis: 'A repairer of antique clocks discovers that one of her clocks can open doors to the past.', cast: ['Iris Vale'] },
  { title: 'Crown of Salt', cats: ['Historical', 'Action'], tags: ['court', 'intrigue'], eps: 14, free: 2, original: false, status: 'ongoing', pop: 640, synopsis: 'In a coastal kingdom, an exiled guard must choose between her oath and the throne.', cast: ['Samira Kade'] },
  { title: 'Hearts Under Cover', cats: ['Secret Identity', 'Thriller'], tags: ['undercover', 'spy'], eps: 10, free: 0, original: true, status: 'completed', pop: 520, synopsis: 'A journalist goes undercover at a family-owned empire, and the heir is the only person who sees through her.', cast: ['Felix Moreau'] },
];

const EP_TITLES = ['The Offer', 'First Rule', 'Off the Record', 'The Photograph', 'A Dinner Invitation', 'The Wrong File',
  'Sealed Envelope', 'Late Shift', 'The Confession', 'Last Train', 'Crossed Lines', 'The Reveal', 'Morning After', 'Reckoning'];

export function seed() {
  console.log('Seeding demo catalogue…');
  tx(() => {
    const t = now();
    const catIds = {};
    CATEGORIES.forEach((name, i) => {
      const id = crypto.randomUUID();
      catIds[name] = id;
      db.prepare('INSERT OR IGNORE INTO categories (id, slug, name, position, hidden, created_at) VALUES (?,?,?,?,0,?)')
        .run(id, slugify(name), name, i + 1, t);
    });

    const seriesIds = [];
    SERIES.forEach((s, si) => {
      const id = crypto.randomUUID();
      seriesIds.push(id);
      const slug = slugify(s.title) + '-' + id.slice(0, 4);
      const poster = `https://picsum.photos/seed/dramify-${si}/400/600`;
      const hero = `https://picsum.photos/seed/dramify-hero-${si}/1280/720`;
      db.prepare(`INSERT INTO series (id, slug, title, synopsis, language, subtitles, cast_list, content_rating, tags, poster_url, hero_url,
        release_status, is_original, subscription_included, gold_card_eligible, status, popularity, views, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,'published',?,?,?,?)`)
        .run(id, slug, s.title, s.synopsis, 'English', JSON.stringify(['English', 'Arabic']), JSON.stringify(s.cast), '16+',
          JSON.stringify(s.tags), poster, hero, s.status, s.original ? 1 : 0, s.pop, Math.floor(s.pop * 3.7), t - si * 86400000 * 3, t);
      s.cats.forEach((c) => db.prepare('INSERT OR IGNORE INTO series_categories (series_id, category_id) VALUES (?,?)').run(id, catIds[c]));

      for (let n = 1; n <= s.eps; n += 1) {
        const free = n <= s.free;
        const epId = crypto.randomUUID();
        db.prepare(`INSERT INTO episodes (id, series_id, number, title, duration_sec, video_file, thumb_url, access, dricoin_price, status, created_at, updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,'published',?,?)`)
          .run(epId, id, n, EP_TITLES[(n - 1) % EP_TITLES.length], 60 + ((n * 7) % 45), 'videos/sample.mp4',
            `https://picsum.photos/seed/dramify-${si}-${n}/640/360`, free ? 'free' : 'premium', free ? 0 : 20 + (n % 3) * 10, t, t);
      }
    });

    // Home sections, controlled by the admin. "continue" is personal and built at runtime.
    const sections = [
      ['Featured', 'featured', 1], ['Continue Watching', 'continue', 2], ['Trending Now', 'trending', 3], ['Popular Series', 'popular', 4],
      ['New Releases', 'new', 5], ['Dramify Originals', 'originals', 6], ['Free Episodes', 'free', 7], ['Completed Series', 'completed', 8],
      ['Premium Series', 'premium', 9], ['Drama of the Day', 'drama_of_day', 10],
    ];
    for (const [title, kind, pos] of sections) {
      db.prepare('INSERT INTO home_sections (id, title, kind, position, visible, item_limit) VALUES (?,?,?,?,1,12)')
        .run(crypto.randomUUID(), title, kind, pos);
    }

    db.prepare(`INSERT OR IGNORE INTO subscription_plans (id, name, price_cents, currency, duration_days, trial_days, benefits, regions, store_sku, active)
      VALUES ('plan_monthly', 'Dramify Premium Monthly', 999, 'USD', 30, 3, ?, '["*"]', 'dramify_premium_monthly', 1)`)
      .run(JSON.stringify(['Unlimited premium episodes in covered series', 'No Dricoin needed for covered content', 'Premium badge', 'Ad-free where supported']));
    db.prepare(`INSERT OR IGNORE INTO dricoin_packages (id, name, dricoin_amount, bonus_amount, price_cents, currency, store_sku, active, position)
      VALUES ('pkg_small', 'Starter pack', 100, 0, 199, 'USD', 'dricoin_100', 1, 1),
             ('pkg_medium', 'Gold pack', 500, 50, 899, 'USD', 'dricoin_500', 1, 2),
             ('pkg_large', 'Vault pack', 1200, 200, 1999, 'USD', 'dricoin_1200', 1, 3)`).run();

    db.prepare(`INSERT OR IGNORE INTO wheel_campaigns (id, name, status, max_spins, reset_mode, reset_version, gold_card_days, gold_card_activation, rewards, created_at, updated_at)
      VALUES ('campaign_weekly', 'Golden Wheel · Weekly', 'active', 5, 'weekly', 1, 7, 'on_issue', ?, ?, ?)`)
      .run(JSON.stringify(DEFAULT_REWARDS), t, t);

    db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run('daily_bonus', JSON.stringify(DAILY_DEFAULTS), t);

    // Demo accounts for each admin role. Passwords are printed once; change them before any real deployment.
    const pw = process.env.DEMO_ADMIN_PASSWORD || 'Dramify2026!';
    const demoUsers = [
      ['viewer@dramify.test', 'Demo Viewer', 'user'],
      ['admin@dramify.test', 'Super Admin', 'super_admin'],
      ['content@dramify.test', 'Content Manager', 'content_manager'],
      ['support@dramify.test', 'Support Agent', 'support_agent'],
      ['finance@dramify.test', 'Finance Manager', 'finance_manager'],
      ['marketing@dramify.test', 'Marketing Manager', 'marketing_manager'],
    ];
    for (const [email, name, role] of demoUsers) {
      const id = crypto.randomUUID();
      db.prepare(`INSERT OR IGNORE INTO users (id, email, password_hash, display_name, role, email_verified_at, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(id, email, hashPassword(pw), name, role, t, t, t);
      ensureWallet(db.prepare('SELECT id FROM users WHERE email=?').get(email).id);
    }

  });
  console.log('Seed complete. Demo logins use password from DEMO_ADMIN_PASSWORD (default: Dramify2026!). Change it in production.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed();
  process.exit(0);
}

/**
 * Owner account from environment variables, on every start (idempotent).
 * OWNER_EMAIL = your sign-in email, OWNER_PASSWORD = at least 8 characters with a letter and a number.
 * Never set these in code or commit them.
 */
export function ensureOwner() {
  const ownerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  if (!ownerEmail) return false;
  const ownerPw = process.env.OWNER_PASSWORD || '';
  if (ownerPw.length < 8 || !/[A-Za-z]/.test(ownerPw) || !/\d/.test(ownerPw)) {
    throw new Error('OWNER_PASSWORD must be at least 8 characters with a letter and a number');
  }
  tx(() => {
    const t = now();
    const existing = db.prepare('SELECT id FROM users WHERE email=?').get(ownerEmail);
    if (existing) {
      db.prepare("UPDATE users SET role='super_admin', status='active', email_verified_at=COALESCE(email_verified_at, ?), updated_at=? WHERE id=?")
        .run(t, t, existing.id);
    } else {
      const id = crypto.randomUUID();
      db.prepare(`INSERT INTO users (id, email, password_hash, display_name, role, email_verified_at, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(id, ownerEmail, hashPassword(ownerPw), 'Owner', 'super_admin', t, t, t);
      ensureWallet(id);
    }
  });
  return true;
}
