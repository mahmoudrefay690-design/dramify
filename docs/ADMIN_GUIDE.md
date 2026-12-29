# Admin guide

Open `/admin` after signing in with a staff account. Menu items appear according to your role.

## Demo accounts (development only)

Password for all: `Dramify2026!` (override with `DEMO_ADMIN_PASSWORD` before seeding).

| Email | Role |
| --- | --- |
| admin@dramify.test | Super Admin (everything) |
| content@dramify.test | Content Manager |
| support@dramify.test | Support Agent |
| finance@dramify.test | Finance / Billing Manager |
| marketing@dramify.test | Marketing Manager |
| viewer@dramify.test | Regular user (no admin access) |

Change these passwords or remove the accounts before any real deployment.

## Roles

| Role | Can do |
| --- | --- |
| Super Admin | Everything, including role changes. |
| Content Manager | Series, episodes, categories, home layout. |
| Support Agent | Tickets, content reports, suspend or reactivate users. |
| Finance / Billing | Dricoin packages, manual Dricoin adjustments, subscription plans, subscriptions. |
| Marketing Manager | Golden Wheel campaigns, home layout. |

## Common tasks

- **Publish a series:** Content → New series → fill in details → Save → add at least one episode → Publish.
  A series can't be published with no published episodes.
- **Make an episode free:** Content → open the series → set the episode's access to Free. Free episodes never need Dricoin.
- **Set a Dricoin price:** Premium episodes have a Dricoin price field. Edit it and leave the field to save.
- **Reorder or hide home rows:** Home layout → Up/Down, Shown/Hidden. Pin specific titles with "Titles".
- **Configure the wheel:** Golden Wheel → New campaign or Edit. Set spins (1–50), reset (daily, weekly, event, manual),
  Gold Card length, and weights per reward. Only one campaign can be active at a time.
  Use **Reset now** to start a new cycle for everyone.
- **Daily login bonus:** Dricoin → Daily login bonus (base, per-day step, cap).
- **Manual Dricoin adjustment:** Dricoin → enter the user ID, amount (negative to debit) and a required reason. It's logged.
- **Suspend a user:** Users → search → open → enter a reason → Suspend. This also signs them out everywhere.
- **Support tickets:** Support → open a ticket → reply and set its status.

## Rules that are enforced by the server

- Only one active wheel campaign at a time.
- A reason is required for suspensions, Dricoin adjustments and manual Gold Cards.
- Every admin action is written to the audit log.
- Staff roles cannot change their own role or suspend their own account.
