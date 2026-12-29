import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const connectionUrl =
  process.env['DATABASE_URL'] ||
  process.env['POSTGRES_URL'] ||
  process.env['POSTGRES_URL_NON_POOLING'];

const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];

if (!connectionUrl && (!sqlHost || !sqlDbName || !user || !password)) {
  throw new Error(
    'Set DATABASE_URL (or POSTGRES_URL) or SQL_HOST/SQL_DB_NAME/SQL_ADMIN_USER/SQL_ADMIN_PASSWORD.'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  // These tables are created at runtime by the server (not in schema.ts). Without this filter `db:push`
  // sees them as extra and DROPS them on every deploy, wiping uploaded APKs, vault deposits and the like.
  tablesFilter: [
    '!app_releases',
    '!maintenance_rewards',
    '!kyc_address',
    '!maintenance_passes',
    '!chat_moderators',
    '!aegt_checks',
    '!social_privacy',
    '!social_friends',
    '!social_messages',
    '!social_badges',
    '!badge_info',
    '!chat_timeouts',
    '!app_release_chunks',
    '!vault_positions',
    '!app_bonus_claims',
    '!admin_push_devices',
    '!vip_reloads',
    '!player_loans',
    '!vip_upgrade_bonuses',
    '!user_notifications',
    '!player_timers',
    '!stream_permissions',
    '!auto_withdraw_state',
    '!api_ports',
    '!api_port_games',
    '!api_port_hooks',
    '!telegram_messages',
    '!user_ip_log',
    '!user_device_log',
    '!user_country_log',
    '!player_limits',
    '!chat_dnd',
    '!rain_join_rules',
    '!chat_activity',
    '!chat_duels',
    '!challenges',
    '!player_favorites',
    '!hd_chain_watch',
    '!hd_bnb_watch',
    '!slot_catalog',
    '!email_templates',
    '!slot_catalog_effective',
    '!ox_game_sessions',
    '!polygon_wallet_tx',
    '!polygon_rounds',
    '!sb_bets',
    '!sb_state',
    '!sb_practice',
  ],
  dbCredentials: connectionUrl
    ? {
        url: connectionUrl,
      }
    : {
        host: sqlHost!,
        user: user!,
        password: password!,
        database: sqlDbName!,
        ssl: false,
      },
  verbose: true,
});
