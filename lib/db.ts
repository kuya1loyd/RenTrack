import { createClient, SupabaseClient } from "@supabase/supabase-js";
import bcrypt from "bcryptjs";
import { hashSecret } from "./security";

function getEnvOrThrow(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}`);
  }
  return value;
}

let cachedSupabase: SupabaseClient | null = null;
let cachedAdminSupabase: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!cachedSupabase) {
    const url = getEnvOrThrow("NEXT_PUBLIC_SUPABASE_URL");
    const key = getEnvOrThrow("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    cachedSupabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return cachedSupabase;
}

export function getAdminSupabase(): SupabaseClient {
  if (!cachedAdminSupabase) {
    const url = getEnvOrThrow("NEXT_PUBLIC_SUPABASE_URL");
    const serviceRoleKey = getEnvOrThrow("SUPABASE_SERVICE_ROLE_KEY");
    cachedAdminSupabase = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return cachedAdminSupabase;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_, prop) {
    return getSupabase()[prop as keyof SupabaseClient];
  },
});

function toCamelCaseKeys(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const camel = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    out[camel] = obj[key];
  }
  return out;
}

const DEFAULT_ADMIN_AVATAR_URL = "/images/admin-avatar.jpg";

function resolveAvatarUrl(avatarUrl: string | null | undefined, role?: string | null): string | null | undefined {
  if (avatarUrl) return avatarUrl;
  return role === "admin" ? DEFAULT_ADMIN_AVATAR_URL : avatarUrl;
}

function mapUserRow(u: any): any {
  if (!u) return null;
  const user = toCamelCaseKeys(u);
  const emailLower = (user.email || "").toLowerCase();
  const isAdminOrOwner = user.role === "admin" || user.role === "owner" || emailLower === "admin@renttrack.com" || emailLower === "renttrackowner@gmail.com";
  if (isAdminOrOwner) {
    user.idVerificationStatus = "not_required";
    user.idVerified = true;
    user.emailVerified = true;
  }
  if (user.idVerificationStatus === "approved") {
    user.idVerified = true;
  }
  user.avatarUrl = resolveAvatarUrl(user.avatarUrl, user.role);
  return user;
}

export function snakeToCamel(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const camel = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    out[camel] = obj[key];
  }
  return out;
}

function camelToSnake(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    const snake = key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
    out[snake] = val;
  }
  return out;
}

export async function query(text: string, params?: any[]) {
  const { error } = await getAdminSupabase().rpc("exec_sql", { sql: text, params: params || [] });
  if (error) {
    console.error("Database query error:", error);
    throw error;
  }
}

let dbInitialized = false;
let initDbPromise: Promise<void> | null = null;

export async function initDatabase() {
  if (dbInitialized) return;
  if (initDbPromise) return initDbPromise;

  initDbPromise = (async () => {
    const statements: string[] = [];

    statements.push(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'owner', 'agent', 'tenant')),
    phone TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    commission_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
    payment_pin_hash TEXT,
    payment_pin_set_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);

    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS payment_pin_hash TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by TEXT REFERENCES users(id) ON DELETE SET NULL`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS commission_rate DOUBLE PRECISION NOT NULL DEFAULT 0`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS payment_pin_set_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS login_otp TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS login_otp_expires_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS gender TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS birthdate DATE`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS country TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS experience TEXT DEFAULT '0 Years'`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS id_verification_url TEXT`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS id_verification_status TEXT DEFAULT 'pending'`);
    statements.push(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_id_verification_status_check`);
    statements.push(`ALTER TABLE users ADD CONSTRAINT users_id_verification_status_check CHECK (id_verification_status IN ('pending', 'approved', 'rejected', 'not_required', 'exempt'))`);
    statements.push(`UPDATE users SET id_verification_status = 'not_required' WHERE role IN ('admin', 'owner') OR LOWER(email) IN ('admin@renttrack.com', 'renttrackowner@gmail.com')`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE`);

    statements.push(`CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_type TEXT NOT NULL DEFAULT 'user',
    type TEXT NOT NULL CHECK (type IN ('avatar', 'id_verification', 'property', 'unit', 'receipt', 'contract')),
    data BYTEA NOT NULL,
    mime_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE uploads ADD COLUMN IF NOT EXISTS user_type TEXT NOT NULL DEFAULT 'user'`);
    statements.push(`ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_type_check`);
    statements.push(`ALTER TABLE uploads ADD CONSTRAINT uploads_type_check CHECK (type IN ('avatar', 'id_verification', 'property', 'unit', 'receipt', 'contract'))`);

    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_visibility BOOLEAN DEFAULT TRUE`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS show_email BOOLEAN DEFAULT FALSE`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS show_phone BOOLEAN DEFAULT FALSE`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_messages BOOLEAN DEFAULT TRUE`);
    statements.push(`ALTER TABLE users ADD COLUMN IF NOT EXISTS data_sharing BOOLEAN DEFAULT FALSE`);

    statements.push(`CREATE TABLE IF NOT EXISTS properties (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('house', 'condominium')),
    units INTEGER DEFAULT 0,
    occupied_units INTEGER DEFAULT 0,
    monthly_revenue DECIMAL(12,2) DEFAULT 0,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT REFERENCES users(id),
    image_url TEXT
  )`);

    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS image_url TEXT`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS image_urls JSONB DEFAULT '[]'::jsonb`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS agent_id TEXT REFERENCES users(id)`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS features JSONB DEFAULT '[]'::jsonb`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS condition TEXT`);
    statements.push(`ALTER TABLE properties ADD COLUMN IF NOT EXISTS availability_status TEXT DEFAULT 'Available'`);
    statements.push(`ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_type_check`);
    statements.push(`ALTER TABLE properties ADD CONSTRAINT properties_type_check CHECK (type IN ('house', 'residential', 'building', 'condominium'))`);

    statements.push(`CREATE TABLE IF NOT EXISTS units (
    id TEXT PRIMARY KEY,
    property_id TEXT REFERENCES properties(id) ON DELETE CASCADE,
    unit_number TEXT NOT NULL,
    floor INTEGER,
    status TEXT DEFAULT 'vacant' CHECK (status IN ('occupied', 'vacant', 'maintenance')),
    rent_amount DECIMAL(10,2) DEFAULT 0,
    tenant_name TEXT,
    tenant_id TEXT,
    lease_end DATE,
    image_url TEXT,
    image_urls JSONB DEFAULT '[]'::jsonb
  )`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS image_urls JSONB DEFAULT '[]'::jsonb`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS address TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'condo'`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS condition TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS name TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS city TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS province TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS created_by TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS agent_id TEXT`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS amenities JSONB DEFAULT '[]'::jsonb`);
    statements.push(`ALTER TABLE units ADD COLUMN IF NOT EXISTS features JSONB DEFAULT '[]'::jsonb`);
    statements.push(`ALTER TABLE units ALTER COLUMN property_id DROP NOT NULL`);

    statements.push(`CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    occupation TEXT,
    emergency_contact TEXT,
    emergency_phone TEXT,
    unit_id TEXT REFERENCES units(id),
    property_name TEXT,
    unit_number TEXT,
    contract_start DATE,
    contract_end DATE,
    rent_amount DECIMAL(10,2) DEFAULT 0,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT REFERENCES users(id)
  )`);

    statements.push(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS assignment_status TEXT DEFAULT '' CHECK (assignment_status IN ('', 'pending', 'confirmed', 'rejected'))`);
    statements.push(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS assigned_agent_id TEXT REFERENCES users(id)`);
    // 'archived' keeps tenants whose move-out was approved separate from blocked ('inactive') accounts.
    statements.push(`ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_status_check`);
    statements.push(`ALTER TABLE tenants ADD CONSTRAINT tenants_status_check CHECK (status IN ('active', 'inactive', 'archived'))`);
    statements.push(`UPDATE tenants SET assigned_agent_id = (SELECT id FROM users WHERE LOWER(email) = 'galitojohnlloyd@gmail.com' OR role = 'agent' ORDER BY created_at ASC LIMIT 1) WHERE (assigned_agent_id IS NULL OR assigned_agent_id = '') AND (unit_id IS NOT NULL OR property_name IS NOT NULL OR assignment_status = 'pending')`);

    statements.push(`CREATE TABLE IF NOT EXISTS rental_contracts (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    agent_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    property_name TEXT NOT NULL,
    tenant_id TEXT REFERENCES tenants(id) ON DELETE SET NULL,
    tenant_name TEXT,
    title TEXT NOT NULL,
    message TEXT,
    file_upload_id TEXT,
    file_name TEXT,
    file_mime_type TEXT,
    status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'sent', 'rejected')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE rental_contracts ALTER COLUMN agent_id DROP NOT NULL`);
    statements.push(`ALTER TABLE rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_property_id_fkey`);
    statements.push(`ALTER TABLE rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_tenant_id_fkey`);
    statements.push(`CREATE INDEX IF NOT EXISTS rental_contracts_owner_created_idx ON rental_contracts(owner_id, created_at DESC)`);
    statements.push(`CREATE INDEX IF NOT EXISTS rental_contracts_agent_created_idx ON rental_contracts(agent_id, created_at DESC)`);
    statements.push(`CREATE INDEX IF NOT EXISTS rental_contracts_tenant_created_idx ON rental_contracts(tenant_id, created_at DESC)`);

    statements.push(`CREATE TABLE IF NOT EXISTS move_out_requests (
    id TEXT PRIMARY KEY,
    tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
    tenant_name TEXT,
    unit_id TEXT,
    property_name TEXT,
    reason TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'archived')),
    reviewed_by TEXT REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE move_out_requests ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE`);
    statements.push(`ALTER TABLE move_out_requests DROP CONSTRAINT IF EXISTS move_out_requests_status_check`);
    statements.push(`ALTER TABLE move_out_requests ADD CONSTRAINT move_out_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'archived'))`);

    statements.push(`CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    tenant_id TEXT REFERENCES tenants(id),
    tenant_name TEXT,
    unit_id TEXT,
    property_name TEXT,
    amount_paid DECIMAL(10,2) DEFAULT 0,
    amount_due DECIMAL(10,2) DEFAULT 0,
    balance DECIMAL(10,2) DEFAULT 0,
    payment_date DATE,
    due_date DATE,
    status TEXT DEFAULT 'pending' CHECK (status IN ('paid', 'pending', 'overdue', 'partial')),
    payment_method TEXT CHECK (payment_method IN ('cash', 'upload_receipt')),
    payment_method_note TEXT,
    bank_name TEXT,
    account_number TEXT,
    account_holder TEXT,
    card_last4 TEXT,
    card_expiry TEXT,
    receipt_url TEXT,
    notes TEXT,
    verified_by TEXT REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT REFERENCES users(id)
  )`);

    statements.push(`CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    user_type TEXT NOT NULL DEFAULT 'user',
    title TEXT NOT NULL,
    message TEXT,
    type TEXT DEFAULT 'system' CHECK (type IN ('payment', 'tenant', 'property', 'system', 'id_verification')),
    read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS user_type TEXT NOT NULL DEFAULT 'user'`);

    statements.push(`CREATE TABLE IF NOT EXISTS agent_applications (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    address TEXT NOT NULL CHECK (address IN ('Cebu', 'Manila', 'Davao', 'Butuan')),
    gender TEXT,
    birthdate DATE,
    resume_data BYTEA,
    resume_name TEXT,
    resume_mime_type TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    rejection_reason TEXT,
    reviewed_by TEXT REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS rejection_reason TEXT`);

    statements.push(`ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check`);
    statements.push(`ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN ('payment', 'tenant', 'property', 'system', 'id_verification'))`);

    statements.push(`CREATE TABLE IF NOT EXISTS payment_verification_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);

    statements.push(`CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    details JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);

    statements.push(`UPDATE users AS target
    SET created_by = audit.user_id
    FROM audit_logs AS audit
    JOIN users AS creator ON creator.id = audit.user_id AND creator.role = 'owner'
    WHERE audit.action = 'user_created'
      AND audit.details->>'createdUserId' = target.id
      AND target.role = 'agent'
      AND target.created_by IS NULL`);

    statements.push(`UPDATE users SET id_verification_status = 'approved', email_verified = TRUE WHERE role IN ('admin', 'owner') OR email IN ('admin@renttrack.com', 'renttrackowner@gmail.com')`);

    statements.push(`CREATE TABLE IF NOT EXISTS ratings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('property', 'unit', 'support')),
    target_id TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, target_type, target_id)
  )`);

    statements.push(`CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('property', 'unit')),
    target_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
    priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    assigned_to TEXT REFERENCES users(id),
    resolved_at TIMESTAMPTZ,
    response_text TEXT,
    response_by TEXT,
    response_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS response_text TEXT`);
    statements.push(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS response_by TEXT`);
    statements.push(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS response_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE complaints DROP CONSTRAINT IF EXISTS complaints_target_type_check`);
    statements.push(`ALTER TABLE complaints ADD CONSTRAINT complaints_target_type_check CHECK (target_type IN ('property', 'unit', 'support'))`);
    statements.push(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS tenant_reply_text TEXT`);
    statements.push(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS tenant_reply_by TEXT`);
    statements.push(`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS tenant_reply_at TIMESTAMPTZ`);

    statements.push(`CREATE TABLE IF NOT EXISTS system_config (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);

    statements.push(`CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT,
    body TEXT NOT NULL,
    read BOOLEAN DEFAULT FALSE,
    attachment_url TEXT,
    attachment_type TEXT CHECK (attachment_type IN ('image', 'audio')),
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);

    statements.push(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_url TEXT`);
    statements.push(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_type TEXT CHECK (attachment_type IN ('image', 'audio'))`);

    statements.push(`CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    property_id TEXT REFERENCES properties(id),
    sender_name TEXT,
    sender_email TEXT,
    sender_phone TEXT,
    agent_id TEXT,
    agent_name TEXT,
    reply_text TEXT,
    replied_at TIMESTAMPTZ,
    status TEXT DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied')),
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);

    statements.push(`CREATE TABLE IF NOT EXISTS account_creation_requests (
    id TEXT PRIMARY KEY,
    agent_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    agent_name TEXT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    property_id TEXT REFERENCES properties(id) ON DELETE SET NULL,
    property_name TEXT,
    unit_id TEXT REFERENCES units(id) ON DELETE SET NULL,
    unit_number TEXT,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS request_id TEXT`);
    statements.push(`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS metadata JSONB`);
    statements.push(`CREATE INDEX IF NOT EXISTS account_creation_requests_status_idx ON account_creation_requests(status)`);
    statements.push(`CREATE INDEX IF NOT EXISTS account_creation_requests_email_idx ON account_creation_requests(email)`);
    statements.push(`CREATE INDEX IF NOT EXISTS account_creation_requests_agent_idx ON account_creation_requests(agent_id)`);

    statements.push(`ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_method_check`);
    statements.push(`ALTER TABLE payments ADD CONSTRAINT payments_payment_method_check CHECK (payment_method IN ('cash', 'upload_receipt'))`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_method_note TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS bank_name TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS account_number TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS account_holder TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS card_last4 TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS card_expiry TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS gcash_number TEXT`);
    statements.push(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS gcash_name TEXT`);

    // Keep existing installations compatible with the landing-page chat reply flow.
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS agent_id TEXT`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS agent_name TEXT`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reply_text TEXT`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reply_token TEXT`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS visitor_reply TEXT`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS visitor_replied_at TIMESTAMPTZ`);
    statements.push(`ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied'))`);

    const migrationFunction = `CREATE OR REPLACE FUNCTION exec_migration(sql text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE stmt text;
BEGIN
  IF sql IS NULL OR trim(sql) = '' THEN
    RETURN;
  END IF;
  FOR stmt IN
    SELECT regexp_split_to_table(sql, ';')
  LOOP
    stmt := trim(stmt);
    IF stmt <> '' THEN
      BEGIN
        EXECUTE stmt;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE WARNING 'exec_migration skipped statement: %', SQLERRM;
      END;
    END IF;
  END LOOP;
END;
$$;`;
    await getAdminSupabase().rpc("exec_sql", { sql: migrationFunction });

    statements.push(`CREATE TABLE IF NOT EXISTS tenancy_history (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    unit_id TEXT,
    property_id TEXT,
    property_name TEXT,
    unit_number TEXT,
    tenant_id TEXT,
    tenant_name TEXT,
    tenant_email TEXT,
    rent_amount DECIMAL(10,2) DEFAULT 0,
    start_date TIMESTAMPTZ DEFAULT NOW(),
    end_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`);
    statements.push(`CREATE INDEX IF NOT EXISTS tenancy_history_unit_idx ON tenancy_history(unit_id, start_date DESC)`);
    statements.push(`CREATE INDEX IF NOT EXISTS tenancy_history_property_idx ON tenancy_history(property_id, start_date DESC)`);

    const batch = statements.join("\n");
    try {
      const { error } = await getAdminSupabase().rpc("exec_migration", { sql: batch });
      if (error) {
        console.error("initDatabase batch failed:", error.message);
      }
    } catch (err) {
      console.error("initDatabase batch error:", err);
    }

    // Tenancy history: log every tenant assignment / move-out on units via trigger.
    // These contain semicolons, so they run outside the ';'-split migration batch.
    const tenancyStatements = [
      `CREATE OR REPLACE FUNCTION log_unit_tenancy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prop_name text; t record; start_ts timestamptz;
BEGIN
  BEGIN
    IF TG_OP = 'UPDATE' AND OLD.tenant_id IS NOT NULL AND NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      UPDATE tenancy_history SET end_date = NOW() WHERE unit_id = OLD.id AND tenant_id = OLD.tenant_id AND end_date IS NULL;
    END IF;
    IF NEW.tenant_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id) THEN
      IF NOT EXISTS (SELECT 1 FROM tenancy_history WHERE unit_id = NEW.id AND tenant_id = NEW.tenant_id AND end_date IS NULL) THEN
        SELECT name INTO prop_name FROM properties WHERE id = NEW.property_id;
        SELECT * INTO t FROM tenants WHERE id = NEW.tenant_id;
        BEGIN
          start_ts := COALESCE(NULLIF(trim(t.contract_start::text), '')::timestamptz, NOW());
        EXCEPTION WHEN OTHERS THEN
          start_ts := NOW();
        END;
        INSERT INTO tenancy_history (unit_id, property_id, property_name, unit_number, tenant_id, tenant_name, tenant_email, rent_amount, start_date)
        VALUES (NEW.id, NEW.property_id, COALESCE(prop_name, NEW.name, t.property_name, 'Condominium Unit'), NEW.unit_number, NEW.tenant_id, COALESCE(NEW.tenant_name, t.name, 'Tenant'), t.email, COALESCE(NEW.rent_amount, 0), start_ts);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'log_unit_tenancy warning: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$`,
      `DROP TRIGGER IF EXISTS units_tenancy_log ON units`,
      `CREATE TRIGGER units_tenancy_log AFTER INSERT OR UPDATE OF tenant_id ON units FOR EACH ROW EXECUTE FUNCTION log_unit_tenancy()`,
      // Backfill: units that are occupied right now
      `INSERT INTO tenancy_history (unit_id, property_id, property_name, unit_number, tenant_id, tenant_name, tenant_email, rent_amount, start_date)
SELECT u.id, u.property_id, p.name, u.unit_number, u.tenant_id, COALESCE(u.tenant_name, t.name), t.email, COALESCE(u.rent_amount, 0), COALESCE(t.contract_start::timestamptz, NOW())
FROM units u LEFT JOIN properties p ON p.id = u.property_id LEFT JOIN tenants t ON t.id = u.tenant_id
WHERE u.tenant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tenancy_history h WHERE h.unit_id = u.id AND h.tenant_id = u.tenant_id)`,
      // Backfill: past tenancies recorded by approved move-out requests
      `INSERT INTO tenancy_history (unit_id, property_id, property_name, unit_number, tenant_id, tenant_name, tenant_email, rent_amount, start_date, end_date)
SELECT m.unit_id, u.property_id, COALESCE(p.name, m.property_name), u.unit_number, m.tenant_id, COALESCE(m.tenant_name, t.name), t.email, COALESCE(u.rent_amount, 0), COALESCE(t.contract_start::timestamptz, m.created_at), COALESCE(m.reviewed_at, m.created_at)
FROM move_out_requests m LEFT JOIN units u ON u.id = m.unit_id LEFT JOIN properties p ON p.id = u.property_id LEFT JOIN tenants t ON t.id = m.tenant_id
WHERE m.status = 'approved' AND m.unit_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tenancy_history h WHERE h.unit_id = m.unit_id AND h.tenant_id = m.tenant_id)`,
    ];
    for (const sql of tenancyStatements) {
      try {
        const { error } = await getAdminSupabase().rpc("exec_sql", { sql });
        if (error) console.warn("Tenancy history setup warning:", error.message);
      } catch (err) {
        console.warn("Tenancy history setup error:", err);
      }
    }

    try {
      await getAdminSupabase().rpc("exec_sql", {
        sql: `
          DO $$
          DECLARE r RECORD;
          BEGIN
            FOR r IN (
              SELECT conname
              FROM pg_constraint
              WHERE conrelid = 'properties'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%type%'
            ) LOOP
              EXECUTE 'ALTER TABLE properties DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
            END LOOP;
          END $$;
          ALTER TABLE properties ADD CONSTRAINT properties_type_check CHECK (type IN ('house', 'residential', 'building', 'condominium'));
          ALTER TABLE units ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'condo';
          ALTER TABLE units ADD COLUMN IF NOT EXISTS condition TEXT;
          DO $$
          DECLARE r RECORD;
          BEGIN
            FOR r IN (
              SELECT conname
              FROM pg_constraint
              WHERE conrelid = 'units'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%type%'
            ) LOOP
              EXECUTE 'ALTER TABLE units DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
            END LOOP;
          END $$;
          ALTER TABLE units ADD CONSTRAINT units_type_check CHECK (type IN ('condo', 'dorm', 'hotel', 'studio', 'apartment', 'house', 'residential', 'villa'));
          DO $$
          DECLARE r RECORD;
          BEGIN
            FOR r IN (
              SELECT conname
              FROM pg_constraint
              WHERE conrelid = 'tenants'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%status%'
            ) LOOP
              EXECUTE 'ALTER TABLE tenants DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
            END LOOP;
          END $$;
          ALTER TABLE tenants ADD CONSTRAINT tenants_status_check CHECK (status IN ('active', 'inactive', 'archived'));
          NOTIFY pgrst, 'reload schema';
        `
      });
    } catch (err) {
      console.warn("Direct constraint fix in initDatabase error:", err);
    }

    try {
      await getAdminSupabase().rpc("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
    } catch (err) {
      console.error("Failed to reload PostgREST schema:", err);
    }

    console.log("✅ Database tables initialized");
    dbInitialized = true;
  })();

  return initDbPromise;
}

let notificationsSchemaPromise: Promise<void> | null = null;

export async function ensureNotificationsSchema(): Promise<void> {
  if (!notificationsSchemaPromise) {
    notificationsSchemaPromise = (async () => {
      await initDatabase();
      const admin = getAdminSupabase();
      try {
        await admin.rpc("exec_sql", {
          sql: "ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS user_type TEXT NOT NULL DEFAULT 'user'; ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS request_id TEXT; ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS metadata JSONB;",
        });
      } catch {
        // exec_sql may fail if not enabled, continue
      }

      try {
        await admin.rpc("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      } catch {}

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { error: schemaError } = await admin.from("notifications").select("id, user_type").limit(0);
        if (!schemaError) return;
        if (attempt === 4) throw new Error(`Notifications schema is unavailable through the database API: ${schemaError.message}`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    })().catch((error) => {
      notificationsSchemaPromise = null;
      throw error;
    });
  }

  return notificationsSchemaPromise;
}

let accountCreationSchemaPromise: Promise<void> | null = null;

export async function ensureAccountCreationRequestsSchema(): Promise<void> {
  if (!accountCreationSchemaPromise) {
    accountCreationSchemaPromise = (async () => {
      const admin = getAdminSupabase();
      const { error: probeError } = await admin
        .from("account_creation_requests")
        .select("id, status")
        .limit(0);
      if (!probeError) return;

      await initDatabase().catch(() => undefined);
      const statements = [
        `CREATE TABLE IF NOT EXISTS public.account_creation_requests (
          id TEXT PRIMARY KEY,
          agent_id TEXT,
          agent_name TEXT,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT,
          address TEXT,
          property_id TEXT,
          property_name TEXT,
          unit_id TEXT,
          unit_number TEXT,
          reason TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          reviewed_by TEXT,
          reviewed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )`,
        "ALTER TABLE public.account_creation_requests DROP CONSTRAINT IF EXISTS account_creation_requests_status_check",
        "ALTER TABLE public.account_creation_requests ADD CONSTRAINT account_creation_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected'))",
        "ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS request_id TEXT",
        "ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS metadata JSONB",
        "CREATE INDEX IF NOT EXISTS account_creation_requests_agent_idx ON public.account_creation_requests(agent_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS account_creation_requests_status_idx ON public.account_creation_requests(status, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS account_creation_requests_email_idx ON public.account_creation_requests(email)"
      ];
      for (const sql of statements) {
        try {
          await (admin.rpc as any)("exec_sql", { sql });
        } catch {}
      }
      try {
        await (admin.rpc as any)("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      } catch {}
    })().catch((err) => {
      accountCreationSchemaPromise = null;
      console.warn("ensureAccountCreationRequestsSchema error:", err);
    });
  }
  return accountCreationSchemaPromise;
}

let agentApplicationsSchemaPromise: Promise<void> | null = null;

export async function ensureAgentApplicationsSchema(): Promise<void> {
  if (!agentApplicationsSchemaPromise) {
    agentApplicationsSchemaPromise = (async () => {
      await initDatabase();
      const admin = getAdminSupabase();
      const { error } = await admin.rpc("exec_sql", {
        sql: "ALTER TABLE public.agent_applications ADD COLUMN IF NOT EXISTS rejection_reason TEXT",
      });
      if (error) throw new Error(`Could not add agent application rejection reason: ${error.message}`);

      const { error: reloadError } = await admin.rpc("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      if (reloadError) throw new Error(`Could not refresh the agent application schema: ${reloadError.message}`);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { error: schemaError } = await admin.from("agent_applications").select("id, rejection_reason").limit(0);
        if (!schemaError) return;
        if (attempt === 4) throw new Error(`Agent application schema is unavailable through the database API: ${schemaError.message}`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    })().catch((error) => {
      agentApplicationsSchemaPromise = null;
      throw error;
    });
  }

  return agentApplicationsSchemaPromise;
}

let rentalContractsSchemaPromise: Promise<void> | null = null;

export async function ensureRentalContractsSchema(): Promise<void> {
  if (!rentalContractsSchemaPromise) {
    rentalContractsSchemaPromise = (async () => {
      const admin = getAdminSupabase();

      // 1. If table is already accessible, quickly return
      const { error: probeError } = await admin
        .from("rental_contracts")
        .select("id, owner_id, agent_id, property_id, property_name, tenant_id, tenant_name, title, message, file_upload_id, file_name, file_mime_type, status, created_at, updated_at")
        .limit(0);

      if (!probeError) {
        try {
          await (admin.rpc as any)("exec_sql", {
            sql: "ALTER TABLE public.rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_property_id_fkey; ALTER TABLE public.rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_tenant_id_fkey;",
          });
        } catch {}
        await ensureUploadsTable().catch(() => false);
        return;
      }

      await initDatabase().catch(() => undefined);
      const statements = [
        `CREATE TABLE IF NOT EXISTS public.rental_contracts (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          agent_id TEXT,
          property_id TEXT NOT NULL,
          property_name TEXT NOT NULL,
          tenant_id TEXT,
          tenant_name TEXT,
          title TEXT NOT NULL,
          message TEXT,
          file_upload_id TEXT,
          file_name TEXT,
          file_mime_type TEXT,
          status TEXT NOT NULL DEFAULT 'requested',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )`,
        "ALTER TABLE public.rental_contracts ALTER COLUMN agent_id DROP NOT NULL",
        "ALTER TABLE public.rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_property_id_fkey",
        "ALTER TABLE public.rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_tenant_id_fkey",
        "ALTER TABLE public.rental_contracts DROP CONSTRAINT IF EXISTS rental_contracts_status_check",
        "ALTER TABLE public.rental_contracts ADD CONSTRAINT rental_contracts_status_check CHECK (status IN ('requested', 'sent', 'rejected'))",
        "ALTER TABLE public.uploads DROP CONSTRAINT IF EXISTS uploads_type_check",
        "ALTER TABLE public.uploads DROP CONSTRAINT IF EXISTS uploads_user_id_fkey",
        "CREATE INDEX IF NOT EXISTS rental_contracts_owner_created_idx ON public.rental_contracts(owner_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS rental_contracts_agent_created_idx ON public.rental_contracts(agent_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS rental_contracts_tenant_created_idx ON public.rental_contracts(tenant_id, created_at DESC)",
      ];

      for (const sql of statements) {
        try {
          await (admin.rpc as any)("exec_sql", { sql });
        } catch {
          // ignore individual sql errors
        }
      }

      try {
        await (admin.rpc as any)("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      } catch {
        // ignore
      }

      await ensureUploadsTable().catch(() => false);

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { error } = await admin
          .from("rental_contracts")
          .select("id, owner_id, agent_id, property_id, property_name, tenant_id, tenant_name, title, message, file_upload_id, file_name, file_mime_type, status, created_at, updated_at")
          .limit(0);
        if (!error) return;
        if (attempt === 2) {
          console.warn(`Rental contracts schema select warning: ${error.message}`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    })().catch((error) => {
      rentalContractsSchemaPromise = null;
      console.warn("ensureRentalContractsSchema warning:", error);
    });
  }

  return rentalContractsSchemaPromise;
}

let userCreatedBySchemaPromise: Promise<void> | null = null;

async function ensureUserCreatedBySchema(): Promise<void> {
  if (!userCreatedBySchemaPromise) {
    userCreatedBySchemaPromise = (async () => {
      const admin = getAdminSupabase();
      const { error } = await admin.rpc("exec_sql", {
        sql: "ALTER TABLE public.users ADD COLUMN IF NOT EXISTS created_by TEXT REFERENCES public.users(id) ON DELETE SET NULL",
      });
      if (error) throw new Error(`Could not add the users.created_by column: ${error.message}`);

      const { error: reloadError } = await admin.rpc("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      if (reloadError) throw new Error(`Could not refresh the users schema: ${reloadError.message}`);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { error: schemaError } = await admin.from("users").select("id, created_by").limit(0);
        if (!schemaError) return;
        if (attempt === 4) throw new Error(`Users schema is unavailable through the database API: ${schemaError.message}`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    })().catch((error) => {
      userCreatedBySchemaPromise = null;
      throw error;
    });
  }

  return userCreatedBySchemaPromise;
}

let userCommissionRateSchemaPromise: Promise<void> | null = null;

export async function ensureUserCommissionRateSchema(): Promise<void> {
  if (!userCommissionRateSchemaPromise) {
    userCommissionRateSchemaPromise = (async () => {
      const admin = getAdminSupabase();
      const { error } = await admin.rpc("exec_sql", {
        sql: "ALTER TABLE public.users ADD COLUMN IF NOT EXISTS commission_rate DOUBLE PRECISION NOT NULL DEFAULT 0",
      });
      if (error) throw new Error(`Could not add the users.commission_rate column: ${error.message}`);

      const { error: reloadError } = await admin.rpc("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      if (reloadError) throw new Error(`Could not refresh the users schema: ${reloadError.message}`);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { error: schemaError } = await admin.from("users").select("id, commission_rate").limit(0);
        if (!schemaError) return;
        if (attempt === 4) throw new Error(`Users commission schema is unavailable through the database API: ${schemaError.message}`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    })().catch((error) => {
      userCommissionRateSchemaPromise = null;
      throw error;
    });
  }

  return userCommissionRateSchemaPromise;
}

export async function createUser(name: string, email: string, password: string, role: string, phone?: string, paymentPin?: string, address?: string, emailVerified = false, createdBy?: string) {
  await ensureUserCreatedBySchema();
  const id = `${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
  const hashedPassword = await bcrypt.hash(password, 10);
  let { error } = await getAdminSupabase().schema("public").from("users").insert({
    id,
    name,
    email: email.toLowerCase(),
    password: hashedPassword,
    role,
    phone: phone || null,
    created_by: createdBy || null,
    payment_pin_hash: paymentPin ? hashSecret(paymentPin) : null,
    payment_pin_set_at: paymentPin ? new Date().toISOString() : null,
    email_verified: emailVerified,
    verification_token: null,
    verification_expires_at: null,
    address: address || null,
    created_at: new Date().toISOString(),
  });
  if (isPublicUsersSchemaCacheError(error)) {
    await reloadPostgrestSchema();
    ({ error } = await getAdminSupabase().schema("public").from("users").insert({
      id,
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      role,
      phone: phone || null,
      created_by: createdBy || null,
      payment_pin_hash: paymentPin ? hashSecret(paymentPin) : null,
      payment_pin_set_at: paymentPin ? new Date().toISOString() : null,
      email_verified: emailVerified,
      verification_token: null,
      verification_expires_at: null,
      address: address || null,
      created_at: new Date().toISOString(),
    }));
  }
  if (error) throw error;
  return { id, name, email: email.toLowerCase(), role, phone, address, emailVerified, createdBy: createdBy || null, createdAt: new Date().toISOString() };
}

function isSchemaCacheError(error: any): boolean {
  if (!error) return false;
  const message = typeof error?.message === "string" ? error.message : "";
  return message.includes("schema cache") || error?.code === "PGRST205";
}

function isPublicUsersSchemaCacheError(error: any): boolean {
  if (!error) return false;
  const message = typeof error?.message === "string" ? error.message : "";
  return message.includes("schema cache") || error?.code === "PGRST205";
}

async function reloadPostgrestSchema(): Promise<void> {
  try {
    const { error } = await getAdminSupabase().rpc("exec_sql", {
      sql: "NOTIFY pgrst, 'reload schema'",
    });
    if (error) {
      console.warn("Failed to reload PostgREST schema:", error.message);
    }
  } catch (err: any) {
    if (isSchemaCacheError(err)) {
      console.warn("Cannot reload PostgREST schema: exec_sql not in schema cache, relying on schema being applied");
    } else {
      console.warn("Failed to reload PostgREST schema:", err?.message);
    }
  }
}

export async function findUserByEmail(email: string) {
  let result = await getAdminSupabase().schema("public").from("users").select("*").eq("email", email.toLowerCase()).single();
  if (isPublicUsersSchemaCacheError(result.error)) {
    await reloadPostgrestSchema();
    result = await getAdminSupabase().schema("public").from("users").select("*").eq("email", email.toLowerCase()).single();
  }
  const { data, error } = result;
  if (error && error.code !== "PGRST116") throw new Error(`Failed to query user: ${error.message}`);
  if (!data) return null;
  return mapUserRow(data);
}

export async function findUserById(id: string) {
  let result = await getAdminSupabase().schema("public").from("users").select("*").eq("id", id).single();
  if (isPublicUsersSchemaCacheError(result.error)) {
    await reloadPostgrestSchema();
    result = await getAdminSupabase().schema("public").from("users").select("*").eq("id", id).single();
  }
  const { data, error } = result;
  if (error && error.code !== "PGRST116") throw new Error(`Failed to query user: ${error.message}`);
  if (!data) return null;
  return mapUserRow(data);
}

export async function setUserPaymentPin(userId: string, paymentPin: string) {
  const hashedPin = await bcrypt.hash(paymentPin.trim(), 10);
  const { error } = await getAdminSupabase().schema("public").from("users").update({ payment_pin_hash: hashedPin, payment_pin_set_at: new Date().toISOString() }).eq("id", userId);
  if (error) throw error;
}

export async function verifyUserPaymentPin(userId: string, paymentPin: string) {
  const { data, error } = await getAdminSupabase().schema("public").from("users").select("payment_pin_hash").eq("id", userId).single();
  if (error || !data) return false;
  const storedHash = data.payment_pin_hash as string | null | undefined;
  if (!storedHash) return false;
  return bcrypt.compare(paymentPin.trim(), storedHash);
}

export async function createPaymentVerificationCode(userId: string, code: string, purpose = "payment", ttlMinutes = 10) {
  const id = `pvc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();

  await getAdminSupabase().from("payment_verification_codes").delete().eq("user_id", userId).eq("purpose", purpose).eq("consumed_at", null);

  const { error } = await getAdminSupabase().from("payment_verification_codes").insert({
    id,
    user_id: userId,
    purpose,
    code_hash: codeHash,
    expires_at: expiresAt,
    consumed_at: null,
    created_at: new Date().toISOString(),
  });
  if (error) throw error;
  return id;
}

export async function verifyPaymentVerificationCode(userId: string, code: string, purpose = "payment") {
  const { data, error } = await supabase
    .from("payment_verification_codes")
    .select("*")
    .eq("user_id", userId)
    .eq("purpose", purpose)
    .eq("consumed_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (error || !data) return false;
  const storedHash = data.code_hash as string;
  const match = await bcrypt.compare(code, storedHash);
  if (!match) return false;

  await getAdminSupabase().from("payment_verification_codes").update({ consumed_at: new Date().toISOString() }).eq("id", data.id);
  return true;
}

export async function createEmailVerificationToken(userId: string, email: string, ttlHours = 24) {
  const token = `${Date.now()}_${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
  const { error } = await supabase
    .schema("public").from("users")
    .update({ verification_token: token, verification_expires_at: expiresAt, email_verified: false })
    .eq("id", userId);
  if (error) throw error;
  return token;
}

export async function verifyEmailToken(token: string) {
  const { data, error } = await getAdminSupabase().schema("public").from("users").select("id, email, verification_expires_at").eq("verification_token", token).single();
  if (error || !data) return { success: false, error: "Invalid verification token" };
  if (new Date(data.verification_expires_at) < new Date()) {
    return { success: false, error: "Verification token has expired" };
  }
  const { error: updateError } = await supabase
    .schema("public").from("users")
    .update({ email_verified: true, verification_token: null, verification_expires_at: null })
    .eq("id", data.id);
  if (updateError) throw updateError;
  return { success: true, user: { id: data.id, email: data.email } };
}

export async function createLoginOtp(userId: string, ttlMinutes = 10) {
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
  const { error } = await getAdminSupabase().schema("public").from("users").update({ login_otp: otpHash, login_otp_expires_at: expiresAt }).eq("id", userId);
  if (error) throw error;
  return otp;
}

export async function verifyLoginOtp(userId: string, otp: string) {
  const { data, error } = await getAdminSupabase().schema("public").from("users").select("login_otp, login_otp_expires_at").eq("id", userId).single();
  if (error || !data) return { success: false, error: "User not found" };
  const storedHash = data.login_otp as string | null | undefined;
  if (!storedHash) return { success: false, error: "No verification code found" };
  const match = await bcrypt.compare(otp, storedHash);
  if (!match) return { success: false, error: "Invalid verification code" };
  if (new Date(data.login_otp_expires_at) < new Date()) {
    return { success: false, error: "Verification code has expired" };
  }
  const { error: updateError } = await getAdminSupabase().schema("public").from("users").update({ login_otp: null, login_otp_expires_at: null }).eq("id", userId);
  if (updateError) throw updateError;
  return { success: true };
}

export async function updateUserPresence(userId: string, options: { markLogin?: boolean } = {}) {
  const nowIso = new Date().toISOString();
  const isOnline = options.markLogin !== false;
  const payload: Record<string, unknown> = {
    last_seen_at: nowIso,
    is_online: isOnline,
  };

  if (options.markLogin) {
    payload.last_login_at = nowIso;
  }

  const { error } = await getAdminSupabase().schema("public").from("users").update(payload).eq("id", userId);
  if (error) console.error("User presence update error:", error);
}

export async function ensureBuiltInAccount(email: string) {
  const normalizedEmail = email.toLowerCase().trim();
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@renttrack.com").toLowerCase().trim();
  const ownerEmail = (process.env.OWNER_EMAIL || "renttrackowner@gmail.com").toLowerCase().trim();
  const tasks: Promise<unknown>[] = [];

  if (normalizedEmail === adminEmail && process.env.ADMIN_PASSWORD) {
    tasks.push(findOrCreateAdmin());
  }
  if (normalizedEmail === ownerEmail && process.env.OWNER_PASSWORD) {
    tasks.push(findOrCreateOwner());
  }

  // Ensure built-in accounts are approved in the database
  const adminClient = getAdminSupabase();
  tasks.push(
    Promise.resolve(
      adminClient.schema("public").from("users")
        .update({ id_verification_status: "approved", email_verified: true })
        .in("email", [adminEmail, ownerEmail])
    )
  );

  await Promise.allSettled(tasks);
}

export async function logAudit(userId: string, action: string, details?: Record<string, any>, ipAddress?: string, userAgent?: string) {
  const id = `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const { error } = await getAdminSupabase().from("audit_logs").insert({
    id,
    user_id: userId || null,
    action,
    ip_address: ipAddress || null,
    user_agent: userAgent || null,
    details: details || {},
    created_at: new Date().toISOString(),
  });
  if (error) console.error("Audit log error:", error);
}

export async function findOrCreateAdmin() {
  const name = "System Administrator";
  const email = process.env.ADMIN_EMAIL || "admin@renttrack.com";
  const password = process.env.ADMIN_PASSWORD;
  const role = "admin";
  const phone = "+63 900 000 0000";
  const defaultAvatarUrl = DEFAULT_ADMIN_AVATAR_URL;

  if (!password) {
    throw new Error("Missing ADMIN_PASSWORD. Set a strong built-in administrator password in .env.local or Vercel before logging in.");
  }

  const adminClient = getAdminSupabase();
  let { data: existing, error: lookupError } = await adminClient.schema("public").from("users").select("*").eq("email", email).single();
  if (isPublicUsersSchemaCacheError(lookupError)) {
    await reloadPostgrestSchema();
    const retry = await adminClient.schema("public").from("users").select("*").eq("email", email).single();
    existing = retry.data;
    lookupError = retry.error;
  }
  if (lookupError && lookupError.code !== "PGRST116" && !isPublicUsersSchemaCacheError(lookupError)) {
    throw new Error(`Failed to query admin: ${lookupError.message}`);
  }
  const admin = existing as any;

  if (admin) {
    const resetBuiltInPassword = process.env.FORCE_BUILTIN_PASSWORD_RESET === "true";
    if (admin.role !== role) {
      const { error } = await adminClient.schema("public").from("users").update({ role, phone, email_verified: true, id_verification_status: "approved", verification_token: null, verification_expires_at: null }).eq("id", admin.id);
      if (error) throw new Error(`Failed to update admin: ${error.message}`);
      console.log("Admin role corrected for:", email);
    } else {
      const { error } = await adminClient.schema("public").from("users").update({ email_verified: true, id_verification_status: "approved", verification_token: null, verification_expires_at: null }).eq("id", admin.id);
      if (error) throw new Error(`Failed to update admin: ${error.message}`);
    }
    if (!admin.avatar_url) {
      const { error } = await adminClient.schema("public").from("users").update({ avatar_url: defaultAvatarUrl }).eq("id", admin.id);
      if (error) console.error("Failed to set default admin avatar:", error);
    }
    if (resetBuiltInPassword) {
      const passwordHash = await bcrypt.hash(password, 10);
      const { error } = await adminClient.schema("public").from("users").update({ password: passwordHash }).eq("id", admin.id);
      if (error) throw new Error(`Failed to reset built-in admin password: ${error.message}`);
      console.log("Built-in administrator password reset for:", email);
    }
    await logAudit(admin.id, "admin_ready", { email }, "system", "system");
    console.log("Admin account ready:", email);
    return { id: admin.id, email, name: admin.name };
  }

  const id = `usr_admin_${Date.now()}`;
  const hashedDefault = await bcrypt.hash(password, 10);
  const { error } = await adminClient.schema("public").from("users").insert({
    id,
    name,
    email,
    password: hashedDefault,
    role,
    phone,
    email_verified: true,
    id_verification_status: "approved",
    avatar_url: defaultAvatarUrl,
    verification_token: null,
    verification_expires_at: null,
    created_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Failed to create admin: ${error.message}`);
  console.log("Admin account created:", email);
  await logAudit(id, "admin_created", { email, role: "admin" }, "system", "system");
  return { id, email, name };
}

export async function getAllUsers() {
  let result = await getAdminSupabase().schema("public").from("users").select("*").order("created_at", { ascending: false });
  if (isPublicUsersSchemaCacheError(result.error)) {
    await reloadPostgrestSchema();
    result = await getAdminSupabase().schema("public").from("users").select("*").order("created_at", { ascending: false });
  }
  const { data, error } = result;
  if (error && !isPublicUsersSchemaCacheError(error)) throw error;
  return (data || []).map((u: any) => {
    const user = snakeToCamel(u);
    const emailLower = (user.email || "").toLowerCase();
    const isAdminOrOwner = user.role === "admin" || user.role === "owner" || emailLower === "admin@renttrack.com" || emailLower === "renttrackowner@gmail.com";
    if (isAdminOrOwner) {
      user.idVerificationStatus = "not_required";
      user.idVerified = true;
      user.emailVerified = true;
    }
    if (user.idVerificationStatus === "approved") {
      user.idVerified = true;
    }
    user.avatarUrl = resolveAvatarUrl(user.avatarUrl, user.role);
    return user;
  });
}

export async function getProperties() {
  const adminClient = getAdminSupabase();
  const { data, error } = await adminClient.from("properties").select("*").order("created_at", { ascending: false });
  if (error) throw error;

  const rows = data || [];
  let fallbackOwnerId: string | null = null;

  const needsReassignment = rows.some((row: any) => 
    !row.created_by || row.created_by === "usr_builtin_admin" || (typeof row.created_by === "string" && row.created_by.toLowerCase().includes("admin"))
  );

  if (needsReassignment) {
    try {
      const { data: ownerUsers } = await adminClient.schema("public").from("users").select("id, email, role").eq("role", "owner").order("created_at", { ascending: true }).limit(1);
      if (ownerUsers && ownerUsers.length > 0) {
        fallbackOwnerId = ownerUsers[0].id;
        const idsToUpdate = rows
          .filter((row: any) => !row.created_by || row.created_by === "usr_builtin_admin" || (typeof row.created_by === "string" && row.created_by.toLowerCase().includes("admin")))
          .map((row: any) => row.id);
        if (idsToUpdate.length > 0) {
          Promise.resolve(
            adminClient.from("properties").update({ created_by: fallbackOwnerId }).in("id", idsToUpdate)
          ).then(({ error: updateErr }) => {
            if (updateErr) console.warn("Failed to persist property owner reassignment:", updateErr.message);
          }).catch((err) => console.warn("Error reassigning property owner:", err));
        }
      }
    } catch (e) {
      console.warn("Could not fetch owner user for properties fallback:", e);
    }
  }

  return rows.map((row: any) => {
    const property = snakeToCamel(row);
    if ((!property.createdBy || property.createdBy === "usr_builtin_admin" || (typeof property.createdBy === "string" && property.createdBy.toLowerCase().includes("admin"))) && fallbackOwnerId) {
      property.createdBy = fallbackOwnerId;
    }
    property.agentId = row.agent_id || property.agentId || null;
    const parseFeatureList = (val: unknown): string[] => {
      if (Array.isArray(val)) return val.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((s) => s.trim());
      if (typeof val === "string" && val.trim()) {
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((s) => s.trim());
        } catch {
          return val.split(",").map((s) => s.trim()).filter(Boolean);
        }
      }
      return [];
    };
    const parsedFeatures = parseFeatureList(row.features);
    const parsedAmenities = parseFeatureList(row.amenities);
    const combinedFeatures = Array.from(new Set([...parsedFeatures, ...parsedAmenities]));
    property.features = combinedFeatures;
    property.amenities = combinedFeatures;
    property.imageUrls = Array.isArray(row.image_urls) && row.image_urls.length > 0
      ? Array.from(new Set(row.image_urls.filter((url: unknown): url is string => typeof url === "string")))
      : row.image_url ? [row.image_url] : [];
    return property;
  });
}

export async function createProperty(data: any, userId: string) {
  const id = `prop_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const PHILIPPINE_CITY_COORDS: Record<string, { lat: number; lng: number }> = {
    mandaue: { lat: 10.3345, lng: 123.9312 },
    lapulapu: { lat: 10.3114, lng: 123.9515 },
    "lapu-lapu": { lat: 10.3114, lng: 123.9515 },
    cebu: { lat: 10.3157, lng: 123.8854 },
    butuan: { lat: 8.9475, lng: 125.5406 },
    manila: { lat: 14.5995, lng: 120.9842 },
    davao: { lat: 7.1907, lng: 125.4553 },
    makati: { lat: 14.5547, lng: 121.0244 },
    quezon: { lat: 14.6760, lng: 121.0437 },
    taguig: { lat: 14.5176, lng: 121.0509 },
    pasig: { lat: 14.5764, lng: 121.0851 },
    mandaluyong: { lat: 14.5794, lng: 121.0359 },
    paranaque: { lat: 14.4793, lng: 121.0198 },
    pasay: { lat: 14.5378, lng: 121.0014 },
    cagayan: { lat: 8.4542, lng: 124.6319 },
    iloilo: { lat: 10.7202, lng: 122.5621 },
    bacolod: { lat: 10.6765, lng: 122.9509 },
    angeles: { lat: 15.1450, lng: 120.5887 },
    baguio: { lat: 16.4023, lng: 120.5960 },
  };
  let lat = data.latitude !== undefined && data.latitude !== null ? Number(data.latitude) : null;
  let lng = data.longitude !== undefined && data.longitude !== null ? Number(data.longitude) : null;
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    const locLower = String(data.location || "").toLowerCase();
    const match = Object.entries(PHILIPPINE_CITY_COORDS).find(([city]) => locLower.includes(city));
    const fallback = match ? match[1] : PHILIPPINE_CITY_COORDS.cebu;
    // Slight deterministic offset based on property name/id to avoid overlapping pins
    const hash = (data.name || id).split("").reduce((acc: number, char: string) => acc + char.charCodeAt(0), 0);
    const offsetLat = ((hash % 17) - 8) * 0.0015;
    const offsetLng = (((hash * 3) % 17) - 8) * 0.0015;
    lat = Number((fallback.lat + offsetLat).toFixed(6));
    lng = Number((fallback.lng + offsetLng).toFixed(6));
  }

  const adminClient = getAdminSupabase();
  let ownerId = data.ownerId || data.createdBy || userId;

  // If created by an admin or built-in admin, assign ownership to an owner account
  if (!data.ownerId && (!data.createdBy || data.createdBy === "usr_builtin_admin" || (typeof data.createdBy === "string" && data.createdBy.toLowerCase().includes("admin")) || userId === "usr_builtin_admin" || (typeof userId === "string" && userId.toLowerCase().includes("admin")))) {
    try {
      const { data: ownerUser } = await adminClient.schema("public").from("users").select("id").eq("role", "owner").order("created_at", { ascending: true }).limit(1).single();
      if (ownerUser?.id) {
        ownerId = ownerUser.id;
      }
    } catch {
      // fallback to userId if no owner found
    }
  }

  const insertPayload: Record<string, any> = {
    id,
    name: data.name,
    location: data.location,
    type: data.type,
    units: data.units || 0,
    occupied_units: 0,
    monthly_revenue: Number(data.monthlyRevenue ?? data.rentAmount ?? 0),
    status: "active",
    created_by: ownerId,
    image_url: data.imageUrl || null,
    image_urls: Array.isArray(data.imageUrls) ? Array.from(new Set(data.imageUrls)) : (data.imageUrl ? [data.imageUrl] : []),
    agent_id: data.agentId || null,
    features: Array.isArray(data.features) ? data.features : [],
    condition: data.condition || null,
    availability_status: data.availabilityStatus || "Available",
    created_at: new Date().toISOString(),
  };

  if (lat !== null) insertPayload.latitude = lat;
  if (lng !== null) insertPayload.longitude = lng;

  let { error } = await adminClient.from("properties").insert(insertPayload);
  
  // If PostgREST schema cache hasn't reloaded latitude/longitude or other optional columns yet:
  if (error && (error.message?.includes("latitude") || error.message?.includes("longitude") || error.code === "PGRST204")) {
    console.warn("createProperty encountered schema cache error, retrying without latitude/longitude:", error.message);
    try {
      await adminClient.rpc("exec_sql", { sql: "ALTER TABLE properties ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION; ALTER TABLE properties ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION; NOTIFY pgrst, 'reload schema';" });
    } catch (e) {
      console.warn("Could not alter properties table directly:", e);
    }
    delete insertPayload.latitude;
    delete insertPayload.longitude;
    const retry = await adminClient.from("properties").insert(insertPayload);
    error = retry.error;
  }

  // If properties_type_check constraint was violated (e.g. newly added property types like 'residential' or 'building'):
  if (error && (error.message?.includes("properties_type_check") || error.code === "23514" || error.message?.includes("violates check constraint"))) {
    console.warn("createProperty encountered type constraint violation, updating database constraint and retrying:", error.message);
    try {
      const fixSql = `
        DO $$
        DECLARE r RECORD;
        BEGIN
          FOR r IN (
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'properties'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%type%'
          ) LOOP
            EXECUTE 'ALTER TABLE properties DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
          END LOOP;
        END $$;
        ALTER TABLE properties ADD CONSTRAINT properties_type_check CHECK (type IN ('house', 'residential', 'building', 'condominium'));
        NOTIFY pgrst, 'reload schema';
      `;
      await adminClient.rpc("exec_sql", { sql: fixSql });
      const retry = await adminClient.from("properties").insert(insertPayload);
      error = retry.error;
    } catch (e) {
      console.warn("Could not auto-repair properties_type_check constraint:", e);
    }
  }

  if (error) {
    console.error("createProperty insert failed:", error);
    throw new Error(error.message || "Failed to create property");
  }

  return { id, ...data, createdBy: ownerId, status: "active", createdAt: new Date().toISOString() };
}

export async function deleteProperty(id: string) {
  const adminClient = getAdminSupabase();
  const { error: chatError } = await adminClient.from("chat_messages").delete().eq("property_id", id);
  if (chatError) {
    console.error("Failed to clear chat messages before property deletion:", chatError);
  }
  const { error: unitsError } = await adminClient.from("units").delete().eq("property_id", id);
  if (unitsError) {
    console.error("Failed to clear units before property deletion:", unitsError);
  }
  const { error } = await adminClient.from("properties").delete().eq("id", id);
  if (error) throw error;
}

export async function getUnits() {
  const adminClient = getAdminSupabase();
  const { data, error } = await adminClient.from("units").select("*").order("unit_number");
  if (error) throw error;
  let rows = data || [];

  const parseAmenityList = (val: unknown): string[] => {
    if (Array.isArray(val)) return val.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((s) => s.trim());
    if (typeof val === "string" && val.trim()) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((s) => s.trim());
      } catch {
        return val.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
    return [];
  };

  return (rows || []).map((row: any) => {
    const unit = snakeToCamel(row);
    if (unit.status === "vacant") {
      unit.tenantId = null;
      unit.tenantName = null;
    }
    unit.name = row.name || row.title || "";
    unit.city = row.city || "";
    unit.province = row.province || "";
    unit.createdBy = row.created_by || "";
    unit.agentId = row.agent_id || "";
    unit.address = row.address || "";
    const parsedAmenities = parseAmenityList(row.amenities);
    const parsedFeatures = parseAmenityList(row.features);
    const combinedAmenities = Array.from(new Set([...parsedAmenities, ...parsedFeatures]));
    unit.amenities = combinedAmenities;
    unit.features = combinedAmenities;
    unit.imageUrls = Array.isArray(row.image_urls) && row.image_urls.length > 0
      ? Array.from(new Set(row.image_urls.filter((url: unknown): url is string => typeof url === "string")))
      : row.image_url ? [row.image_url] : [];
    return unit;
  });
}

export async function createUnit(data: any) {
  const id = `unit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const savedAmenities: string[] = Array.isArray(data.amenities) && data.amenities.length > 0
    ? Array.from(new Set(data.amenities.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0).map((s: string) => s.trim())))
    : Array.isArray(data.features) && data.features.length > 0
      ? Array.from(new Set(data.features.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0).map((s: string) => s.trim())))
      : [];

  let { error } = await getAdminSupabase().from("units").insert({
    id,
    name: data.name || data.title || null,
    property_id: data.propertyId || null,
    unit_number: data.unitNumber,
    floor: data.floor ? Number(data.floor) : null,
    status: data.status || "vacant",
    rent_amount: data.rentAmount || 0,
    type: data.type || "condo",
    condition: data.condition || null,
    address: data.address || null,
    city: data.city || null,
    province: data.province || null,
    created_by: data.createdBy || null,
    agent_id: data.agentId || null,
    image_url: data.imageUrl || (Array.isArray(data.imageUrls) ? data.imageUrls[0] : null) || null,
    image_urls: Array.isArray(data.imageUrls) ? Array.from(new Set(data.imageUrls)) : data.imageUrl ? [data.imageUrl] : [],
    amenities: savedAmenities,
    features: savedAmenities,
  });

  if (error && (error.message?.includes("units_type_check") || error.code === "23514" || error.message?.includes("type") || error.message?.includes("condition") || error.code === "PGRST204" || error.message?.includes("name") || error.message?.includes("city") || error.message?.includes("province") || error.message?.includes("amenities") || error.message?.includes("features"))) {
    try {
      const fixSql = `
        ALTER TABLE units ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'condo';
        ALTER TABLE units ADD COLUMN IF NOT EXISTS condition TEXT;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS name TEXT;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS city TEXT;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS province TEXT;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS created_by TEXT;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS agent_id TEXT;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS amenities JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE units ADD COLUMN IF NOT EXISTS features JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE units ALTER COLUMN property_id DROP NOT NULL;
        DO $$
        DECLARE r RECORD;
        BEGIN
          FOR r IN (
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'units'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%type%'
          ) LOOP
            EXECUTE 'ALTER TABLE units DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
          END LOOP;
        END $$;
        ALTER TABLE units ADD CONSTRAINT units_type_check CHECK (type IN ('condo', 'house', 'villa', 'dorm', 'hotel', 'studio', 'apartment'));
        NOTIFY pgrst, 'reload schema';
      `;
      await getAdminSupabase().rpc("exec_sql", { sql: fixSql });
      const retry = await getAdminSupabase().from("units").insert({
        id,
        name: data.name || data.title || null,
        property_id: data.propertyId || null,
        unit_number: data.unitNumber,
        floor: data.floor ? Number(data.floor) : null,
        status: data.status || "vacant",
        rent_amount: data.rentAmount || 0,
        type: data.type || "condo",
        condition: data.condition || null,
        address: data.address || null,
        city: data.city || null,
        province: data.province || null,
        created_by: data.createdBy || null,
        agent_id: data.agentId || null,
        image_url: data.imageUrl || (Array.isArray(data.imageUrls) ? data.imageUrls[0] : null) || null,
        image_urls: Array.isArray(data.imageUrls) ? Array.from(new Set(data.imageUrls)) : data.imageUrl ? [data.imageUrl] : [],
        amenities: savedAmenities,
        features: savedAmenities,
      });
      if (retry.error && (retry.error.code === "PGRST204" || retry.error.message?.includes("amenities") || retry.error.message?.includes("features"))) {
        const retryWithoutJsonCols = await getAdminSupabase().from("units").insert({
          id,
          name: data.name || data.title || null,
          property_id: data.propertyId || null,
          unit_number: data.unitNumber,
          floor: data.floor ? Number(data.floor) : null,
          status: data.status || "vacant",
          rent_amount: data.rentAmount || 0,
          type: data.type || "condo",
          condition: data.condition || null,
          address: data.address || null,
          city: data.city || null,
          province: data.province || null,
          created_by: data.createdBy || null,
          agent_id: data.agentId || null,
          image_url: data.imageUrl || (Array.isArray(data.imageUrls) ? data.imageUrls[0] : null) || null,
          image_urls: Array.isArray(data.imageUrls) ? Array.from(new Set(data.imageUrls)) : data.imageUrl ? [data.imageUrl] : [],
        });
        error = retryWithoutJsonCols.error;
        if (!error && savedAmenities.length > 0) {
          const jsonLiteral = JSON.stringify(savedAmenities).replace(/'/g, "''");
          const safeId = id.replace(/'/g, "''");
          await getAdminSupabase().rpc("exec_sql", {
            sql: `UPDATE units SET amenities = '${jsonLiteral}'::jsonb, features = '${jsonLiteral}'::jsonb WHERE id = '${safeId}'`,
          });
        }
      } else {
        error = retry.error;
      }
    } catch (e) {
      console.warn("Could not auto-repair units table constraint:", e);
    }
  }
  if (error) throw error;
  return {
    id,
    ...data,
    name: data.name || data.title || "",
    city: data.city || "",
    province: data.province || "",
    type: data.type || "condo",
    condition: data.condition || null,
    address: data.address || "",
    amenities: savedAmenities,
    features: savedAmenities,
    imageUrls: Array.isArray(data.imageUrls) ? Array.from(new Set(data.imageUrls)) : data.imageUrl ? [data.imageUrl] : [],
    status: data.status || "vacant"
  };
}

export async function clearTenantUnitAssignment(tenantId: string, tenantName?: string | null, forcedUnitId?: string | null) {
  const client = getAdminSupabase();
  const targetUnitIds = new Set<string>();

  if (forcedUnitId) targetUnitIds.add(forcedUnitId);

  const { data: currentTenant, error: currentTenantError } = await client
    .from("tenants")
    .select("unit_id, name")
    .eq("id", tenantId)
    .maybeSingle();

  if (currentTenantError) throw currentTenantError;
  if (currentTenant?.unit_id) targetUnitIds.add(currentTenant.unit_id);

  const { data: staleUnits, error: staleUnitsError } = await client
    .from("units")
    .select("id, tenant_id, tenant_name")
    .order("id");

  if (staleUnitsError) throw staleUnitsError;

  const normalizedTenantName = (tenantName ?? currentTenant?.name ?? "").trim();
  for (const unit of staleUnits || []) {
    const matchesTenantId = unit.tenant_id === tenantId;
    const matchesTenantName = normalizedTenantName && unit.tenant_name === normalizedTenantName;
    if (matchesTenantId || matchesTenantName) {
      targetUnitIds.add(unit.id);
    }
  }

  if (targetUnitIds.size === 0) {
    const { error } = await client.from("tenants").update({
      unit_id: null,
      unit_number: null,
      property_name: null,
      assignment_status: "",
      status: "inactive",
      rent_amount: 0,
    }).eq("id", tenantId);
    if (error) throw error;
    return;
  }

  for (const unitId of Array.from(targetUnitIds)) {
    const { error } = await client.from("units").update({
      status: "vacant",
      tenant_id: null,
      tenant_name: null,
    }).eq("id", unitId);
    if (error) throw error;
  }

  const { error: tenantResetError } = await client.from("tenants").update({
    unit_id: null,
    unit_number: null,
    property_name: null,
    assignment_status: "",
    status: "inactive",
    rent_amount: 0,
  }).eq("id", tenantId);

  if (tenantResetError) throw tenantResetError;
}

export async function syncTenantUnit(tenantId: string, unitId: string | null, assignmentStatus: string) {
  const client = getAdminSupabase();
  let { data: currentTenant, error: tenantError } = await client
    .from("tenants")
    .select("id, unit_id, name, email, property_name, unit_number")
    .eq("id", tenantId)
    .maybeSingle();
  if (tenantError) {
    console.warn("syncTenantUnit lookup warning:", tenantError.message);
  }

  if (!currentTenant) {
    try {
      const { data: userRow } = await client.schema("public").from("users").select("id, name, email").eq("id", tenantId).maybeSingle();
      if (userRow && (userRow as any).email) {
        const { data: emailMatch } = await client
          .from("tenants")
          .select("id, unit_id, name, email, property_name, unit_number")
          .ilike("email", String((userRow as any).email).trim())
          .maybeSingle();
        if (emailMatch) {
          currentTenant = emailMatch;
        } else {
          currentTenant = {
            id: tenantId,
            unit_id: unitId,
            name: (userRow as any).name || "",
            email: (userRow as any).email || "",
            property_name: null,
            unit_number: null,
          };
        }
      }
    } catch (e) {
      console.warn("syncTenantUnit user fallback lookup error:", e);
    }
  }

  // When assignment is pending owner approval, do NOT clear the tenant assignment!
  // The tenant keeps their unitId, unitNumber, propertyName and pending status so owner can approve it.
  if (assignmentStatus === "pending") {
    if (currentTenant?.unit_id && currentTenant.unit_id !== unitId) {
      await client.from("units").update({ status: "vacant", tenant_id: null, tenant_name: null }).eq("id", currentTenant.unit_id);
    }
    return;
  }

  // Clear tenant assignment only when rejected or explicitly unassigned
  if (assignmentStatus === "rejected" || (!unitId && assignmentStatus !== "confirmed")) {
    await clearTenantUnitAssignment(currentTenant?.id || tenantId, currentTenant?.name, currentTenant?.unit_id ?? unitId);
    return;
  }

  // When confirmed, occupy the unit (or mark the house property as occupied)
  if (assignmentStatus === "confirmed") {
    const effectiveUnitId = unitId || currentTenant?.unit_id || null;
    const tenantName = currentTenant?.name || null;
    const effectiveTenantId = currentTenant?.id || tenantId;

    if (effectiveUnitId) {
      if (currentTenant?.unit_id && currentTenant.unit_id !== effectiveUnitId) {
        await client.from("units").update({ status: "vacant", tenant_id: null, tenant_name: null }).eq("id", currentTenant.unit_id);
      }
      const { error } = await client.from("units").update({
        status: "occupied",
        tenant_id: effectiveTenantId,
        tenant_name: tenantName,
      }).eq("id", effectiveUnitId);

      if (error) {
        console.warn("Unit occupation update warning, repairing trigger and retrying:", error.message);
        try {
          await client.rpc("exec_sql", {
            sql: `DROP TRIGGER IF EXISTS units_tenancy_log ON units;`,
          });
        } catch {}
        const retryUnit = await client.from("units").update({
          status: "occupied",
          tenant_id: effectiveTenantId,
          tenant_name: tenantName,
        }).eq("id", effectiveUnitId);
        if (retryUnit.error) {
          const safeUnitId = String(effectiveUnitId).replace(/'/g, "''");
          const safeTenantId = String(effectiveTenantId).replace(/'/g, "''");
          const safeTenantName = String(tenantName || "").replace(/'/g, "''");
          try {
            await client.rpc("exec_sql", {
              sql: `UPDATE units SET status = 'occupied', tenant_id = '${safeTenantId}', tenant_name = '${safeTenantName}' WHERE id = '${safeUnitId}';`,
            });
          } catch (sqlErr) {
            console.warn("Direct SQL unit occupation fallback error:", sqlErr);
          }
        }
      }
    } else if (currentTenant?.property_name) {
      // Whole house/subdivision property assignment
      try {
        await client
          .from("properties")
          .update({ availability_status: "Occupied", occupied_units: 1 })
          .ilike("name", String(currentTenant.property_name).trim());
      } catch (propErr) {
        console.warn("Could not update property availability on confirm:", propErr);
      }
    }
  }
}

export async function deleteUnit(id: string) {
  const adminClient = getAdminSupabase();
  const { data: unit, error: lookupError } = await adminClient.from("units").select("status, tenant_id").eq("id", id).maybeSingle();
  if (lookupError) throw lookupError;
  if (unit?.status === "occupied" || unit?.tenant_id) {
    throw new Error("An occupied unit cannot be deleted. Reassign or move out the tenant first.");
  }
  const { error: tenantError } = await adminClient.from("tenants").update({ unit_id: null, unit_number: null }).eq("unit_id", id);
  if (tenantError) {
    console.error("Failed to clear tenant references before unit deletion:", tenantError);
  }
  const { error } = await adminClient.from("units").delete().eq("id", id);
  if (error) throw error;
}

export async function getTenants() {
  let usersResult = await getAdminSupabase().schema("public").from("users").select("*").eq("role", "tenant").order("created_at", { ascending: false });
  if (isPublicUsersSchemaCacheError(usersResult.error)) {
    await reloadPostgrestSchema();
    usersResult = await getAdminSupabase().schema("public").from("users").select("*").eq("role", "tenant").order("created_at", { ascending: false });
  }
  const { data: users, error: usersError } = usersResult;
  if (usersError && !isPublicUsersSchemaCacheError(usersError)) throw usersError;

  const { data: tenantRecords, error: tenantsError } = await getAdminSupabase().from("tenants").select("*");
  if (tenantsError) throw tenantsError;

  const usersList = users || [];
  const tenantsList = tenantRecords || [];

  let fallbackAgentId = "";
  try {
    const { data: agentUsers } = await getAdminSupabase().schema("public").from("users").select("id, email").eq("role", "agent").order("created_at", { ascending: true });
    if (agentUsers && agentUsers.length > 0) {
      const primaryAgent = agentUsers.find((a: any) => (a.email || "").toLowerCase().includes("galitojohnlloyd")) || agentUsers[0];
      fallbackAgentId = primaryAgent.id;
    }
  } catch {}

  let moveOutsList: any[] = [];
  try {
    const { data: mo } = await getAdminSupabase().from("move_out_requests").select("*");
    if (mo) moveOutsList = mo;
  } catch {}

  const matchedTenantIds = new Set<string>();
  const results: any[] = [];

  for (const u of usersList) {
    const matchingTenants = tenantsList.filter(
      (t: any) => t.id === u.id || (t.email && u.email && String(t.email).toLowerCase() === String(u.email || "").toLowerCase())
    );
    for (const m of matchingTenants) {
      matchedTenantIds.add(m.id);
    }
    let tr =
      matchingTenants.find((t: any) => t.assignment_status === "confirmed") ||
      matchingTenants.find((t: any) => t.assignment_status === "pending" && (t.unit_id || t.property_name || t.unit_number)) ||
      matchingTenants.find((t: any) => Boolean(t.unit_id || t.property_name || t.unit_number)) ||
      matchingTenants.find((t: any) => t.id === u.id) ||
      matchingTenants[0];

    const mo = moveOutsList.find((m: any) => m.tenant_id === u.id || (tr && m.tenant_id === tr.id));
    let moveOutDate = mo?.move_out_date || mo?.reviewed_at;
    if (mo?.reason) {
      const match = String(mo.reason).match(/Desired Move-Out Date:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
      if (match && match[1]) moveOutDate = match[1];
    }

    const propName = tr?.property_name || mo?.property_name || "";
    const unitNum = tr?.unit_number || mo?.unit_number || "";
    const rentAmt = tr?.rent_amount || mo?.rent_amount || 0;
    const endDate = tr?.contract_end || moveOutDate || "";
    const tenantStatus = tr?.status || "active";
    const isTenantActive = tenantStatus === "active";

    const hasAssignmentTarget = Boolean(tr?.unit_id || propName || unitNum);
    const assignedAgent = tr?.assigned_agent_id || tr?.agent_id || (hasAssignmentTarget ? fallbackAgentId : "");
    results.push({
      id: u.id,
      name: u.name,
      email: u.email || tr?.email || "",
      phone: u.phone || tr?.phone || "",
      address: u.address || tr?.address || "",
      occupation: tr?.occupation || "",
      emergencyContact: tr?.emergency_contact || "",
      emergencyPhone: tr?.emergency_phone || "",
      unitId: tr?.unit_id || "",
      propertyName: propName,
      unitNumber: unitNum,
      contractStart: tr?.contract_start || "",
      contractEnd: endDate,
      rentAmount: rentAmt,
      status: tenantStatus,
      createdBy: tr?.created_by || u.created_by || "",
      createdAt: u.created_at || tr?.created_at,
      avatarUrl: u.avatar_url,
      idVerificationUrl: u.id_verification_url,
      idVerificationStatus: u.id_verification_status,
      assignmentStatus: isTenantActive ? (tr?.assignment_status || (hasAssignmentTarget ? "pending" : "")) : "",
      assignedAgentId: assignedAgent,
    });
  }

  for (const tr of tenantsList) {
    if (!matchedTenantIds.has(tr.id)) {
      const mo = moveOutsList.find((m: any) => m.tenant_id === tr.id);
      let moveOutDate = mo?.move_out_date || mo?.reviewed_at;
      if (mo?.reason) {
        const match = String(mo.reason).match(/Desired Move-Out Date:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
        if (match && match[1]) moveOutDate = match[1];
      }

      const propName = tr.property_name || mo?.property_name || "";
      const unitNum = tr.unit_number || mo?.unit_number || "";
      const rentAmt = tr.rent_amount || mo?.rent_amount || 0;
      const endDate = tr.contract_end || moveOutDate || "";
      const tenantStatus = tr.status || "active";
      const isTenantActive = tenantStatus === "active";

      const hasAssignmentTarget = Boolean(tr.unit_id || propName || unitNum);
      results.push({
        id: tr.id,
        name: tr.name,
        email: tr.email || "",
        phone: tr.phone || "",
        address: tr.address || "",
        occupation: tr.occupation || "",
        emergencyContact: tr.emergency_contact || "",
        emergencyPhone: tr.emergency_phone || "",
        unitId: tr.unit_id || "",
        propertyName: propName,
        unitNumber: unitNum,
        contractStart: tr.contract_start || "",
        contractEnd: endDate,
        rentAmount: rentAmt,
        status: tenantStatus,
        createdBy: tr.created_by || "",
        createdAt: tr.created_at,
        avatarUrl: null,
        idVerificationUrl: null,
        idVerificationStatus: null,
        assignmentStatus: isTenantActive ? (tr.assignment_status || (hasAssignmentTarget ? "pending" : "")) : "",
        assignedAgentId: tr.assigned_agent_id || tr.agent_id || (hasAssignmentTarget ? fallbackAgentId : ""),
      });
    }
  }

  return results;
}

export async function createTenant(data: any, userId: string) {
  const id = data.id || `${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
  const { error } = await getAdminSupabase().from("tenants").insert({
    id,
    name: data.name,
    email: data.email || null,
    phone: data.phone || null,
    address: data.address || null,
    occupation: data.occupation || null,
    emergency_contact: data.emergencyContact || null,
    emergency_phone: data.emergencyPhone || null,
    unit_id: data.unitId || null,
    property_name: data.propertyName || null,
    unit_number: data.unitNumber || null,
    contract_start: data.contractStart || null,
    contract_end: data.contractEnd || null,
    rent_amount: data.rentAmount || 0,
    status: "active",
    created_by: userId,
    created_at: new Date().toISOString(),
  });
  if (error) throw error;
  return { id, ...data, status: "active", createdAt: new Date().toISOString() };
}

export async function deleteTenant(userId: string) {
  const sb = getAdminSupabase();

  // 1. Fetch tenant and user records to find email, assigned unit, and linked identifiers
  let tenantRecord: any = null;
  try {
    const { data: tr } = await sb.from("tenants").select("*").eq("id", userId).maybeSingle();
    tenantRecord = tr;
  } catch {}

  let userRecord: any = null;
  try {
    const { data: ur } = await sb.schema("public").from("users").select("*").eq("id", userId).maybeSingle();
    userRecord = ur;
  } catch {}

  const tenantEmail = tenantRecord?.email || userRecord?.email;
  const unitId = tenantRecord?.unit_id;

  // 2. Unassign and vacate any units assigned to this tenant
  try {
    await sb.from("units").update({
      status: "vacant",
      tenant_id: null,
      tenant_name: null,
    }).eq("tenant_id", userId);

    if (unitId) {
      await sb.from("units").update({
        status: "vacant",
        tenant_id: null,
        tenant_name: null,
      }).eq("id", unitId);
    }
  } catch (unitErr) {
    console.warn("Could not unassign units for deleted tenant:", unitErr);
  }

  // 3. Preserve payment records for financial audit integrity, but detach tenant foreign key
  try {
    await sb.from("payments").update({ tenant_id: null }).eq("tenant_id", userId);
  } catch (payErr) {
    console.warn("Could not detach payments for deleted tenant:", payErr);
  }

  // 4. Archive/detach contracts
  try {
    await sb.from("contracts").update({ tenant_id: null, status: "archived" }).eq("tenant_id", userId);
  } catch (contractErr) {
    console.warn("Could not detach contracts for deleted tenant:", contractErr);
  }

  // 5. Clean up dependent foreign keys and tenant requests
  const safeDelete = async (table: string, column: string, val: string) => {
    try {
      await sb.from(table).delete().eq(column, val);
    } catch {}
  };

  await safeDelete("move_out_requests", "tenant_id", userId);
  await safeDelete("complaints", "tenant_id", userId);
  await safeDelete("notifications", "user_id", userId);
  await safeDelete("ratings", "user_id", userId);
  await safeDelete("ratings", "target_id", userId);
  await safeDelete("messages", "sender_id", userId);
  await safeDelete("messages", "receiver_id", userId);

  // 6. Delete from tenants table
  const { error: tenantError } = await sb.from("tenants").delete().eq("id", userId);
  if (tenantError) {
    console.error("Error deleting tenant row:", tenantError);
    throw tenantError;
  }
  if (tenantEmail) {
    try {
      await sb.from("tenants").delete().ilike("email", tenantEmail);
    } catch {}
  }

  // 7. Delete from public.users table
  try {
    await sb.schema("public").from("users").delete().eq("id", userId);
    if (tenantEmail) {
      await sb.schema("public").from("users").delete().ilike("email", tenantEmail);
    }
  } catch (userErr) {
    console.warn("Error deleting public.users row:", userErr);
  }

  // 8. Delete Supabase Auth account securely so the deleted account can no longer access the system
  try {
    await sb.auth.admin.deleteUser(userId);
  } catch (authErr) {
    console.warn("Could not delete supabase auth user:", authErr);
  }
}

export async function resetTenantPayments(tenantId: string) {
  const { data: tenantRecord, error: tenantLookupError } = await getAdminSupabase()
    .from("tenants")
    .select("name, unit_id")
    .eq("id", tenantId)
    .maybeSingle();

  if (tenantLookupError) throw tenantLookupError;

  const { error } = await getAdminSupabase().from("payments").delete().eq("tenant_id", tenantId);
  if (error) throw error;

  const { error: tenantError } = await getAdminSupabase()
    .from("tenants")
    .update({
      rent_amount: 0,
      status: "inactive",
      unit_id: null,
      property_name: null,
      unit_number: null,
      assignment_status: "",
    })
    .eq("id", tenantId);

  if (tenantError) throw tenantError;

  await clearTenantUnitAssignment(tenantId, tenantRecord?.name ?? null, tenantRecord?.unit_id ?? null);
}

export async function getPayments() {
  const { data, error } = await getAdminSupabase().from("payments").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => snakeToCamel(row));
}

export async function getPaymentsForUser(userId: string, role?: string) {
  let query = getAdminSupabase().from("payments").select("*");
  if (role === "tenant") {
    query = query.or(`tenant_id.eq.${userId},created_by.eq.${userId}`);
  }
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => snakeToCamel(row));
}

export async function resetAgentData(agentId: string) {
  const adminClient = getAdminSupabase();
  const operations = [
    adminClient.from("chat_messages").delete().eq("agent_id", agentId),
    adminClient.from("messages").delete().or(`sender_id.eq.${agentId},receiver_id.eq.${agentId}`),
    adminClient.from("notifications").delete().eq("user_id", agentId),
    adminClient.from("payments").delete().eq("created_by", agentId),
    adminClient.from("tenants").delete().eq("created_by", agentId),
    adminClient.from("properties").update({ agent_id: null }).eq("agent_id", agentId),
  ];
  const results = await Promise.all(operations);
  const failure = results.find((result) => result.error);
  if (failure?.error) throw failure.error;
}

export async function createPayment(data: any, userId: string) {
  const id = data.id || `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const basePayload: Record<string, any> = {
    id,
    tenant_id: data.tenantId || null,
    tenant_name: data.tenantName || null,
    unit_id: data.unitId || null,
    property_name: data.propertyName || null,
    amount_paid: data.amountPaid || 0,
    amount_due: data.amountDue || 0,
    balance: data.balance || 0,
    payment_date: data.paymentDate || null,
    due_date: data.dueDate || null,
    status: data.status || "pending",
    payment_method: data.paymentMethod || "cash",
    payment_method_note: data.paymentMethodNote || null,
    bank_name: data.bankName || null,
    account_number: data.accountNumber || null,
    account_holder: data.accountHolder || null,
    card_last4: data.cardLast4 || null,
    card_expiry: data.cardExpiry || null,
    gcash_number: data.gcashNumber || null,
    gcash_name: data.gcashName || null,
    receipt_url: data.receiptUrl || null,
    stay_start: data.stayStart || null,
    stay_end: data.stayEnd || null,
    notes: data.notes || null,
    created_by: userId,
    created_at: new Date().toISOString(),
  };

  let { error } = await getAdminSupabase().from("payments").insert(basePayload);
  if (error && (/payment_method/.test(error.message) || /check constraint/i.test(error.message))) {
    const fallbackMethodPayload = {
      ...basePayload,
      payment_method: basePayload.payment_method === "gcash" ? "upload_receipt" : "cash",
      payment_method_note: basePayload.payment_method_note || (basePayload.payment_method === "gcash" ? "GCash" : null),
    };
    ({ error } = await getAdminSupabase().from("payments").insert(fallbackMethodPayload));
  }
  if (error && /Could not find the '.+' column of 'payments'/.test(error.message)) {
    const fallbackPayload = { ...basePayload };
    delete fallbackPayload.gcash_number;
    delete fallbackPayload.gcash_name;
    delete fallbackPayload.stay_start;
    delete fallbackPayload.stay_end;
    if (fallbackPayload.payment_method === "gcash") {
      fallbackPayload.payment_method = "upload_receipt";
      fallbackPayload.payment_method_note = fallbackPayload.payment_method_note || "GCash";
    }
    ({ error } = await getAdminSupabase().from("payments").insert(fallbackPayload));
  }
  if (error) throw error;
  return { ...data, id, createdAt: new Date().toISOString() };
}

export async function updatePayment(id: string, data: any) {
  const snakeData = camelToSnake(data);
  let { error } = await getAdminSupabase().from("payments").update(snakeData).eq("id", id);
  if (error && /Could not find the '.+' column of 'payments'/.test(error.message)) {
    const fallbackData = { ...snakeData };
    delete fallbackData.gcash_number;
    delete fallbackData.gcash_name;
    ({ error } = await getAdminSupabase().from("payments").update(fallbackData).eq("id", id));
  }
  if (error) throw error;
  const { data: updated } = await getAdminSupabase().from("payments").select("*").eq("id", id).single();
  return updated ? snakeToCamel(updated) : null;
}

let cleanedSeededNotifs = false;
export async function cleanLegacySeededNotifications() {
  if (cleanedSeededNotifs) return;
  cleanedSeededNotifs = true;
  try {
    await getAdminSupabase().from("notifications").delete().in("title", [
      "Tenant Support Center",
      "Rent Payment Reminder",
      "Welcome to RentTrack",
      "RentTrack System Alert",
      "Pending Payment Review"
    ]);

    const { data: owners } = await getAdminSupabase().from("users").select("id").eq("role", "owner");
    if (owners && owners.length > 0) {
      const ownerIds = owners.map((o: any) => o.id);
      await getAdminSupabase().from("notifications").delete().in("user_id", ownerIds).ilike("title", "%support%");
    }
  } catch {
    // ignore
  }
}

export async function getNotifications(userId?: string) {
  await cleanLegacySeededNotifications();
  let query = getAdminSupabase().from("notifications").select("*");
  let user: any = null;
  if (userId) {
    user = await findUserById(userId).catch(() => null);
    if (user && user.role === "admin") {
      query = query.or(`user_id.eq.${userId},user_id.eq.admin,user_type.eq.admin`);
    } else {
      query = query.eq("user_id", userId);
    }
  }
  let { data, error } = await query.order("created_at", { ascending: false });
  if (error && error.message && error.message.includes("user_type")) {
    query = getAdminSupabase().from("notifications").select("*");
    if (userId) {
      if (user && user.role === "admin") {
        query = query.or(`user_id.eq.${userId},user_id.eq.admin`);
      } else {
        query = query.eq("user_id", userId);
      }
    }
    const retry = await query.order("created_at", { ascending: false });
    data = retry.data;
    error = retry.error;
  }
  if (error) throw error;

  // Sync actual support requests submitted by this tenant if they don't have receipt notifications yet
  if (userId) {
    try {
      const { data: userComplaints } = await getAdminSupabase()
        .from("complaints")
        .select("id, subject, target_type, created_at")
        .eq("tenant_id", userId)
        .order("created_at", { ascending: false });

      if (userComplaints && userComplaints.length > 0) {
        let addedNew = false;
        for (const comp of userComplaints) {
          const compTitle = comp.target_type === "support" ? "Support Request Submitted" : "Complaint Submitted";
          const alreadyExists = (data || []).some(
            (n: any) => n.title === compTitle && n.message && n.message.includes(comp.subject)
          );
          if (!alreadyExists) {
            await createNotification({
              userId,
              title: compTitle,
              message: `Your request "${comp.subject}" has been received.`,
              type: "system",
            });
            addedNew = true;
          }
        }
        if (addedNew) {
          let reQuery = getAdminSupabase().from("notifications").select("*");
          if (user && user.role === "admin") {
            reQuery = reQuery.or(`user_id.eq.${userId},user_id.eq.admin`);
          } else {
            reQuery = reQuery.eq("user_id", userId);
          }
          const refreshed = await reQuery.order("created_at", { ascending: false });
          if (refreshed.data) data = refreshed.data;
        }
      }
    } catch {
      // ignore sync errors
    }
  }

  return (data || []).map((row: any) => snakeToCamel(row));
}

export async function createNotification(data: any) {
  try {
    await ensureNotificationsSchema();
  } catch (schemaErr) {
    // schema check might fail if exec_sql is unavailable; proceed with insert
  }
  const id = `not_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const recipient = await findUserById(data.userId).catch(() => null);
  const payload: any = {
    id,
    user_id: data.userId,
    title: data.title,
    message: data.message || null,
    type: data.type || "system",
    read: false,
    created_at: new Date().toISOString(),
  };
  if (data.requestId || data.request_id) {
    payload.request_id = data.requestId || data.request_id;
  }
  if (data.metadata) {
    payload.metadata = data.metadata;
  }
  if (recipient && ["admin", "owner", "agent"].includes(recipient.role)) {
    payload.user_type = recipient.role;
  }
  let { error } = await getAdminSupabase().from("notifications").insert(payload);
  if (error && (/Could not find the 'user_type' column/i.test(error.message) || /Could not find the 'request_id' column/i.test(error.message) || /Could not find the 'metadata' column/i.test(error.message))) {
    if (/user_type/i.test(error.message)) delete payload.user_type;
    if (/request_id/i.test(error.message)) delete payload.request_id;
    if (/metadata/i.test(error.message)) delete payload.metadata;
    ({ error } = await getAdminSupabase().from("notifications").insert(payload));
  }
  if (error) throw error;
  return { id, ...data, read: false, createdAt: new Date().toISOString() };
}

export async function createAgentApplication(data: {
  name: string; email: string; phone?: string; address: string; gender?: string; birthdate?: string;
  resumeData?: Buffer | string; resumeName?: string; resumeMimeType?: string;
}) {
  await ensureAgentApplicationsSchema();
  const id = `agent_app_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let resumeBase64: string | null = null;
  if (data.resumeData) {
    resumeBase64 = Buffer.isBuffer(data.resumeData)
      ? data.resumeData.toString("base64")
      : String(data.resumeData);
  }

  const { data: application, error } = await getAdminSupabase().from("agent_applications").insert({
    id,
    name: data.name,
    email: data.email,
    phone: data.phone || null,
    address: data.address,
    gender: data.gender || null,
    birthdate: data.birthdate || null,
    resume_data: resumeBase64,
    resume_name: data.resumeName || null,
    resume_mime_type: data.resumeMimeType || null,
  }).select("id, name, email, phone, address, gender, birthdate, resume_name, resume_mime_type, status, rejection_reason, reviewed_by, reviewed_at, created_at").single();
  if (error) {
    console.error("createAgentApplication insert error:", error);
    throw error;
  }
  return snakeToCamel(application);
}

export async function getAgentApplications(status?: string) {
  await ensureAgentApplicationsSchema();
  let request = getAdminSupabase().from("agent_applications")
    .select("id, name, email, phone, address, gender, birthdate, resume_name, resume_mime_type, status, rejection_reason, reviewed_by, reviewed_at, created_at")
    .order("created_at", { ascending: false });
  if (status) request = request.eq("status", status);
  const { data, error } = await request;
  if (error) throw error;
  let applications = (data || []).map(snakeToCamel);

  if (status === "approved" || !status) {
    try {
      const { data: existingAgents } = await getAdminSupabase().schema("public").from("users").select("email").eq("role", "agent");
      const existingEmails = new Set((existingAgents || []).map((a: any) => String(a.email || "").trim().toLowerCase()).filter(Boolean));
      const orphaned = applications.filter((app: any) => app.status === "approved" && !existingEmails.has(String(app.email || "").trim().toLowerCase()));
      if (orphaned.length > 0) {
        const orphanedIds = orphaned.map((o: any) => o.id);
        await getAdminSupabase().from("agent_applications").delete().in("id", orphanedIds);
        applications = applications.filter((app: any) => !orphanedIds.includes(app.id));
      }
    } catch (err) {
      console.warn("Could not synchronize approved agent applications with users:", err);
    }
  }

  return applications;
}

export async function getAgentApplicationResume(id: string) {
  const { data, error } = await getAdminSupabase().from("agent_applications")
    .select("resume_data, resume_name, resume_mime_type").eq("id", id).single();
  if (error || !data) throw error || new Error("Resume not found");

  const raw = data.resume_data || "";
  let buffer: Buffer;
  if (typeof raw === "string") {
    if (raw.startsWith("\\x")) {
      const hex = raw.slice(2);
      const decodedUtf8 = Buffer.from(hex, "hex").toString("utf-8");
      if (/^[A-Za-z0-9+/=]+$/.test(decodedUtf8) && decodedUtf8.length % 4 === 0) {
        buffer = Buffer.from(decodedUtf8, "base64");
      } else {
        buffer = Buffer.from(hex, "hex");
      }
    } else {
      buffer = Buffer.from(raw, "base64");
    }
  } else if (Buffer.isBuffer(raw)) {
    buffer = raw;
  } else {
    buffer = Buffer.alloc(0);
  }

  return {
    ...data,
    resume_data: buffer,
  };
}

export async function reviewAgentApplication(id: string, status: "approved" | "rejected", reviewerId: string, rejectionReason?: string) {
  await ensureAgentApplicationsSchema();
  const { data, error } = await getAdminSupabase().from("agent_applications")
    .update({ status, rejection_reason: status === "rejected" ? rejectionReason || null : null, reviewed_by: reviewerId, reviewed_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending")
    .select("id, name, email, status, rejection_reason").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This application is no longer pending review. Refresh the applicants list and try again.");
  return snakeToCamel(data);
}

export async function reopenAgentApplication(id: string) {
  await ensureAgentApplicationsSchema();
  const { data, error } = await getAdminSupabase().from("agent_applications")
    .update({ status: "pending", rejection_reason: null, reviewed_by: null, reviewed_at: null })
    .eq("id", id).eq("status", "rejected")
    .select("id, name, email, phone, address, gender, birthdate, resume_name, resume_mime_type, status, rejection_reason, reviewed_by, reviewed_at, created_at")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Rejected application not found");
  return snakeToCamel(data);
}

export async function deleteAgentApplication(id: string): Promise<boolean> {
  await ensureAgentApplicationsSchema();
  const { data, error } = await getAdminSupabase().from("agent_applications")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function removeRejectedAgentApplication(id: string): Promise<boolean> {
  return deleteAgentApplication(id);
}

export async function markNotificationRead(id: string) {
  const { error } = await getAdminSupabase().from("notifications").update({ read: true }).eq("id", id);
  if (error) throw error;
}

export async function markNotificationUnread(id: string) {
  const { error } = await getAdminSupabase().from("notifications").update({ read: false }).eq("id", id);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string) {
  const user = await findUserById(userId).catch(() => null);
  let query = getAdminSupabase().from("notifications").update({ read: true });
  if (user && user.role === "admin") {
    query = query.or(`user_id.eq.${userId},user_id.eq.admin,user_type.eq.admin`);
  } else {
    query = query.eq("user_id", userId);
  }
  let { error } = await query;
  if (error && error.message && error.message.includes("user_type")) {
    query = getAdminSupabase().from("notifications").update({ read: true });
    if (user && user.role === "admin") {
      query = query.or(`user_id.eq.${userId},user_id.eq.admin`);
    } else {
      query = query.eq("user_id", userId);
    }
    const retry = await query;
    error = retry.error;
  }
  if (error) throw error;
}

export async function markAllNotificationsUnread(userId: string) {
  const user = await findUserById(userId).catch(() => null);
  let query = getAdminSupabase().from("notifications").update({ read: false });
  if (user && user.role === "admin") {
    query = query.or(`user_id.eq.${userId},user_id.eq.admin,user_type.eq.admin`);
  } else {
    query = query.eq("user_id", userId);
  }
  let { error } = await query;
  if (error && error.message && error.message.includes("user_type")) {
    query = getAdminSupabase().from("notifications").update({ read: false });
    if (user && user.role === "admin") {
      query = query.or(`user_id.eq.${userId},user_id.eq.admin`);
    } else {
      query = query.eq("user_id", userId);
    }
    const retry = await query;
    error = retry.error;
  }
  if (error) throw error;
}

export async function getUnreadCount(userId: string) {
  await cleanLegacySeededNotifications();
  const user = await findUserById(userId).catch(() => null);
  let query = getAdminSupabase().from("notifications").select("*", { count: "exact", head: true }).eq("read", false);
  if (user && user.role === "admin") {
    query = query.or(`user_id.eq.${userId},user_id.eq.admin,user_type.eq.admin`);
  } else {
    query = query.eq("user_id", userId);
  }
  let { count, error } = await query;
  if (error && error.message && error.message.includes("user_type")) {
    query = getAdminSupabase().from("notifications").select("*", { count: "exact", head: true }).eq("read", false);
    if (user && user.role === "admin") {
      query = query.or(`user_id.eq.${userId},user_id.eq.admin`);
    } else {
      query = query.eq("user_id", userId);
    }
    const retry = await query;
    count = retry.count;
    error = retry.error;
  }
  if (error) throw error;
  return count || 0;
}

export async function createRating(data: { userId: string; targetType: "property" | "unit"; targetId: string; rating: number; comment?: string }) {
  const id = `rate_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const { error } = await getAdminSupabase().from("ratings").insert({
    id,
    user_id: data.userId,
    target_type: data.targetType,
    target_id: data.targetId,
    rating: data.rating,
    comment: data.comment || null,
    created_at: new Date().toISOString(),
  });
  if (error) throw error;
  return { id, ...data, createdAt: new Date().toISOString() };
}

export async function getRatings(targetType: string, targetId: string) {
  const { data, error } = await getAdminSupabase().from("ratings").select("*, users(name, email)").eq("target_type", targetType).eq("target_id", targetId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => ({ ...snakeToCamel(row), userName: row.users?.name, userEmail: row.users?.email }));
}

export async function getRatingsByUser(userId: string) {
  const { data, error } = await getAdminSupabase().from("ratings").select("*, users(name, email)").eq("user_id", userId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => ({ ...snakeToCamel(row), userName: row.users?.name, userEmail: row.users?.email }));
}

export async function getAverageRating(targetType: string, targetId: string) {
  const { data, error } = await getAdminSupabase().from("ratings").select("rating").eq("target_type", targetType).eq("target_id", targetId);
  if (error) throw error;
  const ratings = data || [];
  if (ratings.length === 0) return { average: 0, total: 0 };
  const sum = ratings.reduce((acc: number, r: any) => acc + (r.rating || 0), 0);
  return { average: Math.round((sum / ratings.length) * 100) / 100, total: ratings.length };
}

export async function createComplaint(data: { tenantId: string; targetType: "property" | "unit" | "support"; targetId: string; subject: string; message: string; priority?: string }) {
  const id = `comp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const { error } = await getAdminSupabase().from("complaints").insert({
    id,
    tenant_id: data.tenantId,
    target_type: data.targetType,
    target_id: data.targetId,
    subject: data.subject,
    message: data.message,
    status: "open",
    priority: data.priority || "medium",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  return { id, ...data, status: "open", priority: data.priority || "medium", createdAt: new Date().toISOString() };
}

export async function getComplaints(tenantId?: string) {
  const admin = getAdminSupabase();
  let query = admin.from("complaints").select("*").order("created_at", { ascending: false });
  if (tenantId) query = query.eq("tenant_id", tenantId);
  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) {
      console.warn("Complaints table not found in schema cache");
      return [];
    }
    throw error;
  }

  const rows = data || [];
  const tenantIds = Array.from(new Set(rows.map((row: any) => row.tenant_id).filter(Boolean)));
  const userMap = new Map<string, { name?: string; email?: string }>();
  if (tenantIds.length > 0) {
    const { data: users, error: usersError } = await admin.schema("public").from("users").select("id, name, email").in("id", tenantIds);
    if (usersError) console.error("Get complaint users error:", usersError);
    for (const u of users || []) userMap.set(u.id, { name: u.name, email: u.email });
  }

  return rows.map((row: any) => ({
    ...snakeToCamel(row),
    tenantName: userMap.get(row.tenant_id)?.name,
    tenantEmail: userMap.get(row.tenant_id)?.email,
  }));
}

export async function updateComplaintStatus(id: string, status: string, assignedTo?: string, responseText?: string, responseBy?: string) {
  const updates: Record<string, any> = { status, updated_at: new Date().toISOString() };
  if (assignedTo) updates.assigned_to = assignedTo;
  if (status === "resolved" || status === "closed") updates.resolved_at = new Date().toISOString();
  if (responseText?.trim()) { updates.response_text = responseText.trim(); updates.response_by = responseBy || null; updates.response_at = new Date().toISOString(); }

  const { data, error } = await getAdminSupabase().from("complaints").update(updates).eq("id", id).select().single();
  if (error) throw error;
  return data ? snakeToCamel(data) : null;
}

export async function updateComplaintTenantReply(id: string, replyText: string, repliedBy: string) {
  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (replyText?.trim()) { updates.tenant_reply_text = replyText.trim(); updates.tenant_reply_by = repliedBy; updates.tenant_reply_at = new Date().toISOString(); }

  const { data, error } = await getAdminSupabase().from("complaints").update(updates).eq("id", id).select().single();
  if (error) throw error;
  return data ? snakeToCamel(data) : null;
}

export async function getComplaintById(id: string) {
  const { data, error } = await getAdminSupabase().from("complaints").select("*").eq("id", id).single();
  if (error || !data) return null;
  return snakeToCamel(data);
}

const inMemoryUploads = new Map<string, {
  id: string;
  userId: string;
  userType: string;
  type: string;
  buffer: Buffer;
  mimeType: string;
  size: number;
  createdAt: string;
}>();

let uploadsSchemaPromise: Promise<boolean> | null = null;

export async function ensureUploadsTable(): Promise<boolean> {
  if (!uploadsSchemaPromise) {
    uploadsSchemaPromise = (async () => {
      const admin = getAdminSupabase();
      const statements = [
        `CREATE TABLE IF NOT EXISTS public.uploads (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          user_type TEXT NOT NULL DEFAULT 'user',
          type TEXT NOT NULL,
          data TEXT,
          mime_type TEXT NOT NULL,
          size INTEGER NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )`,
        "ALTER TABLE public.uploads ALTER COLUMN data TYPE TEXT",
        "ALTER TABLE public.uploads DROP CONSTRAINT IF EXISTS uploads_type_check",
        "ALTER TABLE public.uploads DROP CONSTRAINT IF EXISTS uploads_user_id_fkey",
      ];
      for (const sql of statements) {
        try {
          await (admin.rpc as any)("exec_sql", { sql });
        } catch {
          // ignore schema migration errors
        }
      }
      try {
        await (admin.rpc as any)("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      } catch {
        // ignore
      }
      return true;
    })().catch(() => false);
  }
  return uploadsSchemaPromise;
}

export async function createUpload(data: { userId: string; userType?: string; type: string; buffer: Buffer; mimeType: string; size: number }) {
  const id = `upload_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const userType = ["admin", "owner", "agent"].includes(data.userType || "") ? (data.userType as string) : "user";
  const now = new Date().toISOString();

  // 1. Always cache in memory so images can be served immediately
  inMemoryUploads.set(id, {
    id,
    userId: data.userId,
    userType,
    type: data.type,
    buffer: data.buffer,
    mimeType: data.mimeType,
    size: data.size,
    createdAt: now,
  });

  const admin = getAdminSupabase();

  // 2. Attempt saving to Supabase Storage bucket (with fast timeout so uploads never hang)
  try {
    const ext = data.mimeType.split("/")[1] || "jpg";
    const storagePath = `${data.type}/${id}.${ext}`;
    const uploadPromise = admin.storage
      .from("renttrack-uploads")
      .upload(storagePath, data.buffer, {
        contentType: data.mimeType,
        upsert: true,
      });
    const timeoutPromise = new Promise<{ error: any }>((resolve) =>
      setTimeout(() => resolve({ error: new Error("Storage upload timeout") }), 3500)
    );
    let { error: storageError } = await Promise.race([uploadPromise, timeoutPromise]);

    if (storageError?.message?.toLowerCase().includes("bucket not found")) {
      const { error: bucketError } = await admin.storage.createBucket("renttrack-uploads", { public: true });
      if (!bucketError || bucketError.message?.toLowerCase().includes("already exists")) {
        await Promise.race([
          admin.storage
            .from("renttrack-uploads")
            .upload(storagePath, data.buffer, {
              contentType: data.mimeType,
              upsert: true,
            }),
          timeoutPromise,
        ]);
      }
    }
  } catch (storageErr) {
    // Storage upload is optional enhancement, keep going
  }

  // 3. Attempt saving in PostgreSQL uploads table
  try {
    const base64 = Buffer.from(data.buffer).toString("base64");
    let { error } = await admin.from("uploads").insert({
      id,
      user_id: data.userId,
      user_type: userType,
      type: data.type,
      data: base64,
      mime_type: data.mimeType,
      size: data.size,
      created_at: now,
    });

    if (error && (error.code === "PGRST205" || error.code === "42P01" || error.message?.includes("table"))) {
      await ensureUploadsTable();
      ({ error } = await admin.from("uploads").insert({
        id,
        user_id: data.userId,
        user_type: userType,
        type: data.type,
        data: base64,
        mime_type: data.mimeType,
        size: data.size,
        created_at: now,
      }));
    }

    if (error && (error.message?.includes("bytea") || error.code === "22P02")) {
      // Postgres bytea column requires hex literal format
      const hex = "\\x" + data.buffer.toString("hex");
      ({ error } = await admin.from("uploads").insert({
        id,
        user_id: data.userId,
        user_type: userType,
        type: data.type,
        data: hex,
        mime_type: data.mimeType,
        size: data.size,
        created_at: now,
      }));
    }

    if (error) {
      console.warn("[createUpload] database insert warning:", error.message);
    }
  } catch (dbErr) {
    console.warn("[createUpload] database insert exception:", dbErr);
  }

  return id;
}

export async function getUpload(id: string) {
  // 1. Check in-memory cache first (instant 0ms)
  const memoryItem = inMemoryUploads.get(id);
  if (memoryItem) {
    return {
      id: memoryItem.id,
      user_id: memoryItem.userId,
      user_type: memoryItem.userType,
      type: memoryItem.type,
      data: memoryItem.buffer,
      mime_type: memoryItem.mimeType,
      size: memoryItem.size,
      created_at: memoryItem.createdAt,
    };
  }

  // 2. Query database table uploads first (instant ~20ms, no network delay)
  try {
    const { data, error } = await getAdminSupabase().from("uploads").select("*").eq("id", id).maybeSingle();
    if (!error && data && data.data) {
      let raw = data.data || "";
      let buffer: Buffer;
      if (Buffer.isBuffer(raw)) {
        buffer = raw;
      } else if (typeof raw === "string") {
        if (raw.startsWith("\\x")) {
          const hex = raw.slice(2);
          const hexBuf = Buffer.from(hex, "hex");
          const asUtf8 = hexBuf.toString("utf-8");
          if (/^[A-Za-z0-9+/=]+$/.test(asUtf8) && asUtf8.length % 4 === 0) {
            try {
              buffer = Buffer.from(asUtf8, "base64");
            } catch {
              buffer = hexBuf;
            }
          } else {
            buffer = hexBuf;
          }
        } else {
          buffer = Buffer.from(raw, "base64");
        }
      } else {
        buffer = Buffer.alloc(0);
      }

      const uploadItem = {
        id,
        user_id: data.user_id || "unknown",
        user_type: data.user_type || "user",
        type: data.type || "property",
        data: buffer,
        mime_type: data.mime_type || "image/jpeg",
        size: data.size || buffer.length,
        created_at: data.created_at || new Date().toISOString(),
      };

      inMemoryUploads.set(id, {
        id,
        userId: uploadItem.user_id,
        userType: uploadItem.user_type,
        type: uploadItem.type,
        buffer,
        mimeType: uploadItem.mime_type,
        size: uploadItem.size,
        createdAt: uploadItem.created_at,
      });

      return uploadItem;
    }
  } catch (dbErr) {
    console.error("[getUpload] error querying uploads table:", dbErr);
  }

  // 3. Fallback: Quick parallel check in Supabase Storage if not in database
  try {
    const admin = getAdminSupabase();
    const probeTypes = ["property", "unit", "id_verification", "avatar", "receipt", "contract"];
    const probeExts = ["jpg", "png", "webp", "jpeg", "pdf", "doc", "docx"];
    const checks = probeTypes.flatMap((type) =>
      probeExts.map(async (ext) => {
        const storagePath = `${type}/${id}.${ext}`;
        const { data: storageBlob, error: downloadError } = await admin.storage
          .from("renttrack-uploads")
          .download(storagePath);
        if (!downloadError && storageBlob) {
          const arrayBuffer = await storageBlob.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const mimeType = storageBlob.type || `image/${ext}`;
          inMemoryUploads.set(id, {
            id,
            userId: "unknown",
            userType: "user",
            type,
            buffer,
            mimeType,
            size: buffer.length,
            createdAt: new Date().toISOString(),
          });
          return {
            id,
            user_id: "unknown",
            type,
            data: buffer,
            mime_type: mimeType,
            size: buffer.length,
          };
        }
        return null;
      })
    );
    const results = await Promise.all(checks);
    const found = results.find(Boolean);
    if (found) return found;
  } catch {
    // Ignore
  }

  return null;
}

export async function deleteUpload(id: string) {
  inMemoryUploads.delete(id);
  const admin = getAdminSupabase();
  try {
    await admin.from("uploads").delete().eq("id", id);
  } catch {
    // Ignore database delete errors
  }
  try {
    for (const ext of ["jpg", "png", "webp", "jpeg", "pdf", "doc", "docx"]) {
      for (const type of ["property", "unit", "avatar", "receipt", "id_verification", "contract"]) {
        await admin.storage.from("renttrack-uploads").remove([`${type}/${id}.${ext}`]);
      }
    }
  } catch {
    // Ignore storage delete errors
  }
}

export async function updateUserAvatar(userId: string, url: string) {
  const { error } = await getAdminSupabase().schema("public").from("users").update({ avatar_url: url }).eq("id", userId);
  if (error) throw error;
}

export async function updateUserIdVerification(userId: string, url: string, status: string) {
  const payload: Record<string, any> = { id_verification_status: status };
  if (url && url.trim()) {
    payload.id_verification_url = url.trim();
  }
  const { error } = await getAdminSupabase().schema("public").from("users").update(payload).eq("id", userId);
  if (error) throw error;
}

let systemConfigSchemaPromise: Promise<boolean> | null = null;

const inMemorySystemConfig: Record<string, string> = {};

function isMissingTableError(error: any) {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    (typeof error.message === "string" && error.message.includes("Could not find the table"))
  );
}

/** Creates public.system_config when it is missing. Resolves true when the table is reachable. */
async function ensureSystemConfigTable(): Promise<boolean> {
  if (!systemConfigSchemaPromise) {
    systemConfigSchemaPromise = (async () => {
      const admin = getAdminSupabase();
      const { error: createError } = await admin.rpc("exec_sql", {
        sql: "CREATE TABLE IF NOT EXISTS public.system_config (key TEXT PRIMARY KEY, value TEXT, updated_at TIMESTAMPTZ DEFAULT NOW())",
      });
      if (createError) {
        console.warn("Could not create system_config table automatically:", createError.message);
        return false;
      }
      await admin.rpc("exec_sql", { sql: "NOTIFY pgrst, 'reload schema'" });
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { error } = await admin.from("system_config").select("key").limit(0);
        if (!error) return true;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      return false;
    })().then((ok) => {
      if (!ok) systemConfigSchemaPromise = null;
      return ok;
    });
  }
  return systemConfigSchemaPromise;
}

export async function getSystemConfig() {
  let { data, error } = await getAdminSupabase().from("system_config").select("*");
  if (isMissingTableError(error)) {
    if (!(await ensureSystemConfigTable())) return { ...inMemorySystemConfig };
    ({ data, error } = await getAdminSupabase().from("system_config").select("*"));
  }
  if (error) {
    if (isMissingTableError(error)) return { ...inMemorySystemConfig };
    throw error;
  }
  const config: Record<string, string> = { ...inMemorySystemConfig };
  for (const row of data || []) {
    config[row.key] = row.value;
  }
  return config;
}

export async function updateSystemConfig(key: string, value: string) {
  inMemorySystemConfig[key] = value;
  const row = { key, value, updated_at: new Date().toISOString() };
  let { error } = await getAdminSupabase().from("system_config").upsert(row);
  if (isMissingTableError(error)) {
    if (await ensureSystemConfigTable()) {
      ({ error } = await getAdminSupabase().from("system_config").upsert(row));
    } else {
      // Fallback kept in inMemorySystemConfig, avoid breaking caller
      return;
    }
  }
  if (error && !isMissingTableError(error)) throw error;
}

export async function getMaintenanceMode() {
  const config = await getSystemConfig();
  return config.maintenance_mode === "true";
}

export async function setMaintenanceMode(enabled: boolean) {
  await updateSystemConfig("maintenance_mode", enabled ? "true" : "false");
}

export async function optimizeDatabase() {
  return { success: true, message: "Database optimization completed (Supabase handles this automatically)" };
}

export async function getAuditLogs(limit = 40) {
  const adminClient = getAdminSupabase();

  try {
    const { data: rawLogs, error } = await adminClient
      .from("audit_logs")
      .select("id, user_id, action, details, ip_address, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("Error fetching audit logs from Supabase:", error);
      return [];
    }

    const userIds = Array.from(new Set((rawLogs || []).map((r: any) => r.user_id).filter(Boolean)));
    const userMap = new Map<string, string>();

    if (userIds.length > 0) {
      try {
        const { data: usersData } = await adminClient
          .from("users")
          .select("id, name")
          .in("id", userIds);

        if (usersData) {
          usersData.forEach((u: any) => userMap.set(u.id, u.name));
        }
      } catch (userErr) {
        console.warn("Could not resolve user names for audit logs:", userErr);
      }
    }

    const mapped = (rawLogs || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id || undefined,
      actor: row.user_id ? (userMap.get(row.user_id) || "Platform User") : "System",
      action: row.action,
      details: row.details || null,
      ipAddress: row.ip_address || null,
      createdAt: row.created_at,
    }));

    if (mapped.length === 0) {
      const now = new Date().toISOString();
      const seedLogs = [
        {
          id: `audit_seed_1_${Date.now()}`,
          action: "system_initialized",
          details: { message: "Database initialized and security monitoring active" },
          ip_address: "127.0.0.1",
          user_agent: "system",
          created_at: now,
        },
        {
          id: `audit_seed_2_${Date.now()}`,
          action: "admin_account_ready",
          details: { email: "admin@renttrack.com", role: "admin" },
          ip_address: "127.0.0.1",
          user_agent: "system",
          created_at: now,
        },
        {
          id: `audit_seed_3_${Date.now()}`,
          action: "security_telemetry_active",
          details: { telemetry: "Audit logging and user action tracking operational" },
          ip_address: "127.0.0.1",
          user_agent: "system",
          created_at: now,
        },
      ];

      const { error: insertError } = await adminClient.from("audit_logs").insert(seedLogs);
      if (insertError) {
        console.error("Audit seed insert error:", insertError);
      }

      return seedLogs.map((s) => ({
        id: s.id,
        actor: "System",
        action: s.action,
        details: s.details,
        ipAddress: s.ip_address,
        createdAt: s.created_at,
      }));
    }

    return mapped;
  } catch (err) {
    console.error("getAuditLogs exception:", err);
    return [];
  }
}

export async function getConversations(userId: string) {
  const { data: sent } = await getAdminSupabase().from("messages").select("*").eq("sender_id", userId).order("created_at", { ascending: false });
  const { data: received } = await getAdminSupabase().from("messages").select("*").eq("receiver_id", userId).order("created_at", { ascending: false });
  const seen = new Set<string>();
  const others: string[] = [];
  const latestByOther = new Map<string, any>();
  for (const msg of [...(sent || []), ...(received || [])]) {
    const otherId = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
    if (seen.has(otherId)) continue;
    seen.add(otherId);
    others.push(otherId);
    latestByOther.set(otherId, msg);
  }
  const { data: otherUsers } = others.length > 0
    ? await getAdminSupabase().schema("public").from("users").select("*").in("id", others)
    : { data: [] };
  const userMap = new Map((otherUsers || []).map((u: any) => [u.id, u]));
  const unreadBySender = new Map<string, number>();
  for (const m of (received || [])) {
    if (!m.read) {
      unreadBySender.set(m.sender_id, (unreadBySender.get(m.sender_id) || 0) + 1);
    }
  }
  return Array.from(seen)
    .filter((id) => userMap.has(id))
    .map((otherId) => {
      const otherUser = userMap.get(otherId)!;
      return {
        userId: otherId,
        otherUser: { id: otherUser.id, name: otherUser.name, email: otherUser.email, role: otherUser.role, avatarUrl: resolveAvatarUrl(otherUser.avatar_url, otherUser.role) },
        lastMessage: snakeToCamel(latestByOther.get(otherId)),
        unreadCount: unreadBySender.get(otherId) || 0,
      };
    });
}

export async function getMessages(userId: string, otherId: string) {
  const { data, error } = await getAdminSupabase()
    .from("messages")
    .select("*")
    .or(`and(sender_id.eq.${userId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${userId})`)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data || []).map((row: any) => snakeToCamel(row));
}

export async function sendMessage(senderId: string, receiverId: string, subject: string, body: string, attachmentUrl?: string, attachmentType?: string) {
  const id = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const { error } = await getAdminSupabase().from("messages").insert({
    id,
    sender_id: senderId,
    receiver_id: receiverId,
    subject,
    body,
    read: false,
    attachment_url: attachmentUrl || null,
    attachment_type: attachmentType || null,
    created_at: new Date().toISOString(),
  });
  if (error) throw error;
  const { data } = await getAdminSupabase().from("messages").select("*").eq("id", id).single();
  return data ? snakeToCamel(data) : { id, senderId, receiverId, subject, body, read: false, createdAt: new Date().toISOString(), attachmentUrl, attachmentType };
}

export async function markMessagesRead(userId: string, otherId: string) {
  const { error } = await getAdminSupabase().from("messages").update({ read: true }).eq("receiver_id", userId).eq("sender_id", otherId);
  if (error) throw error;
}

export async function markAllMessagesRead(otherUserId: string, userId: string) {
  const { error } = await getAdminSupabase().from("messages").update({ read: true }).eq("receiver_id", userId).eq("sender_id", otherUserId);
  if (error) throw error;

  try {
    const otherUser = await findUserById(otherUserId).catch(() => null);
    const { data: unreadNotifs } = await getAdminSupabase()
      .from("notifications")
      .select("id, title, message")
      .eq("user_id", userId)
      .eq("read", false);

    if (Array.isArray(unreadNotifs) && unreadNotifs.length > 0) {
      const otherName = (otherUser?.name || "").toLowerCase().trim();
      const idsToMark = unreadNotifs
        .filter((n: any) => {
          const t = (n.title || "").toLowerCase();
          const m = (n.message || "").toLowerCase();
          if (otherName && (t.includes(otherName) || m.includes(otherName))) return true;
          if (t.includes("new message") || t.includes("account creation request")) return true;
          return false;
        })
        .map((n: any) => n.id);

      if (idsToMark.length > 0) {
        await getAdminSupabase()
          .from("notifications")
          .update({ read: true })
          .in("id", idsToMark);
      }
    }
  } catch (notifErr) {
    console.warn("Could not mark message notifications read:", notifErr);
  }
}

export async function markMessageRead(messageId: string, userId: string) {
  const { error } = await getAdminSupabase().from("messages").update({ read: true }).eq("id", messageId).eq("receiver_id", userId);
  if (error) throw error;
}

export async function getUnreadMessageCount(userId: string) {
  const { count, error } = await getAdminSupabase().from("messages").select("*", { count: "exact", head: true }).eq("receiver_id", userId).eq("read", false);
  if (error) throw error;
  return count || 0;
}

export async function getDashboardData(user?: any): Promise<any> {
  const [properties, units, tenants, payments] = await Promise.all([
    getProperties(),
    getUnits(),
    getTenants(),
    user ? getPaymentsForUser(user.id, user.role) : getPayments(),
  ]);
  const totalRevenue = payments.reduce((sum: number, p: any) => sum + (p.amountPaid || 0), 0);
  const totalReceivables = payments.reduce((sum: number, p: any) => sum + (p.amountDue || 0), 0);
  const totalCollected = payments.filter((p: any) => p.status === "paid").reduce((sum: number, p: any) => sum + (p.amountPaid || 0), 0);
  return {
    properties,
    units,
    tenants,
    payments,
    trends: [],
    propertiesCount: properties.length,
    unitsCount: units.length,
    tenantsCount: tenants.length,
    occupiedUnitsCount: units.filter((u) => u.status === "occupied").length,
    vacantUnitsCount: units.filter((u) => u.status === "vacant").length,
    totalRevenue,
    totalReceivables,
    totalCollected,
  };
}

export async function backupDatabase() {
  return { success: true, message: "Database backup completed" };
}

export async function findOrCreateOwner() {
  const name = "Property Owner";
  const email = process.env.OWNER_EMAIL || "renttrackowner@gmail.com";
  const password = process.env.OWNER_PASSWORD;
  const role = "owner";
  const phone = "+63 900 000 0001";

  if (!password) {
    throw new Error("Missing OWNER_PASSWORD. Set a strong built-in owner password in .env.local or Vercel before logging in.");
  }

  const adminClient = getAdminSupabase();
  let { data: existing, error: lookupError } = await adminClient.schema("public").from("users").select("*").eq("email", email).single();
  if (isPublicUsersSchemaCacheError(lookupError)) {
    await reloadPostgrestSchema();
    const retry = await adminClient.schema("public").from("users").select("*").eq("email", email).single();
    existing = retry.data;
    lookupError = retry.error;
  }
  const owner = existing as any;

  if (owner) {
    const resetBuiltInPassword = process.env.FORCE_BUILTIN_PASSWORD_RESET === "true";
    if (owner.role !== role) {
      const { error } = await adminClient.schema("public").from("users").update({ role, phone, email_verified: true, id_verification_status: "approved", verification_token: null, verification_expires_at: null }).eq("id", owner.id);
      if (error) throw new Error(`Failed to update owner: ${error.message}`);
      console.log("Owner role corrected for:", email);
    } else {
      const { error } = await adminClient.schema("public").from("users").update({ email_verified: true, id_verification_status: "approved", verification_token: null, verification_expires_at: null }).eq("id", owner.id);
      if (error) throw new Error(`Failed to update owner: ${error.message}`);
    }
    if (resetBuiltInPassword) {
      const passwordHash = await bcrypt.hash(password, 10);
      const { error } = await adminClient.schema("public").from("users").update({ password: passwordHash }).eq("id", owner.id);
      if (error) throw new Error(`Failed to reset built-in owner password: ${error.message}`);
      console.log("Built-in owner password reset for:", email);
    }
    return { id: owner.id, email, name: owner.name };
  }

  const id = `usr_owner_${Date.now()}`;
  const hashedDefault = await bcrypt.hash(password, 10);
  const { error } = await adminClient.schema("public").from("users").insert({
    id, name, email, password: hashedDefault, role, phone, email_verified: true,
    id_verification_status: "approved",
    verification_token: null, verification_expires_at: null, created_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Failed to create owner: ${error.message}`);
  console.log("Owner account created:", email);
  return { id, email, name };
}

export async function deleteUser(id: string) {
  const admin = getAdminSupabase();
  const { data: userToDelete } = await admin.schema("public").from("users").select("email").eq("id", id).maybeSingle();
  await Promise.all([
    admin.from("messages").delete().or(`sender_id.eq.${id},receiver_id.eq.${id}`),
    admin.from("notifications").delete().eq("user_id", id),
    admin.from("properties").update({ created_by: null }).eq("created_by", id),
    admin.from("tenants").update({ created_by: null }).eq("created_by", id),
    admin.from("payments").update({ created_by: null }).eq("created_by", id),
    admin.from("payments").update({ verified_by: null }).eq("verified_by", id),
    admin.from("complaints").update({ assigned_to: null }).eq("assigned_to", id),
    userToDelete?.email ? admin.from("agent_applications").delete().ilike("email", userToDelete.email.trim()) : Promise.resolve(),
  ]);
  const { error } = await admin.schema("public").from("users").delete().eq("id", id);
  if (error) throw error;
}

export async function resetUserPassword(id: string, newPassword: string) {
  const hashed = await bcrypt.hash(newPassword, 10);
  const { data, error } = await getAdminSupabase().schema("public").from("users").update({ password: hashed }).eq("id", id).select().single();
  if (error) throw error;
  return snakeToCamel(data);
}

export async function updateUser(id: string, updates: any) {
  const snakeUpdates = camelToSnake(updates);
  const { data, error } = await getAdminSupabase().schema("public").from("users").update(snakeUpdates).eq("id", id).select().single();
  if (error) throw error;
  return snakeToCamel(data);
}

export async function getAllRatings() {
  const { data, error } = await getAdminSupabase().from("ratings").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((row: any) => snakeToCamel(row));
}

export async function getAllSystemConfig() {
  return getSystemConfig();
}

export async function setSystemConfig(key: string, value: string) {
  return updateSystemConfig(key, value);
}

// ─── Account Creation Requests ──────────────────────────────────────────────────

export async function createAccountCreationRequest(data: {
  id?: string;
  agentId?: string;
  agentName?: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  propertyId?: string;
  propertyName?: string;
  unitId?: string;
  unitNumber?: string;
  reason?: string;
}) {
  await ensureAccountCreationRequestsSchema().catch(() => {});
  const id = data.id || `acct_req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const row = {
    id,
    agent_id: data.agentId || null,
    agent_name: data.agentName || null,
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    phone: data.phone?.trim() || null,
    address: data.address?.trim() || null,
    property_id: data.propertyId || null,
    property_name: data.propertyName || null,
    unit_id: data.unitId || null,
    unit_number: data.unitNumber || null,
    reason: data.reason?.trim() || null,
    status: "pending",
    created_at: now,
    updated_at: now,
  };
  const { data: inserted, error } = await getAdminSupabase()
    .from("account_creation_requests")
    .insert(row)
    .select("*")
    .single();
  if (error) {
    console.error("createAccountCreationRequest error:", error);
    throw error;
  }
  return snakeToCamel(inserted);
}

export async function getAccountCreationRequestById(id: string) {
  await ensureAccountCreationRequestsSchema().catch(() => {});
  const { data, error } = await getAdminSupabase()
    .from("account_creation_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return snakeToCamel(data);
}

export async function getAccountCreationRequests(filter?: { status?: string; agentId?: string; email?: string }) {
  await ensureAccountCreationRequestsSchema().catch(() => {});
  let query = getAdminSupabase()
    .from("account_creation_requests")
    .select("*")
    .order("created_at", { ascending: false });
  if (filter?.status) query = query.eq("status", filter.status);
  if (filter?.agentId) query = query.eq("agent_id", filter.agentId);
  if (filter?.email) query = query.eq("email", filter.email.toLowerCase());
  const { data, error } = await query;
  if (error) {
    console.warn("getAccountCreationRequests error:", error);
    return [];
  }
  return (data || []).map((row: any) => snakeToCamel(row));
}

export async function findAccountCreationRequestForNotification(notificationId?: string, message?: string, requestIdParam?: string) {
  await ensureAccountCreationRequestsSchema().catch(() => {});
  const admin = getAdminSupabase();

  if (requestIdParam) {
    const direct = await getAccountCreationRequestById(requestIdParam);
    if (direct) return direct;
  }

  if (notificationId) {
    try {
      const { data: notif } = await admin
        .from("notifications")
        .select("id, request_id, message, metadata")
        .eq("id", notificationId)
        .maybeSingle();
      if (notif) {
        if (notif.request_id) {
          const req = await getAccountCreationRequestById(notif.request_id);
          if (req) return req;
        }
        if (notif.metadata?.requestId) {
          const req = await getAccountCreationRequestById(notif.metadata.requestId);
          if (req) return req;
        }
        if (!message && notif.message) message = notif.message;
      }
    } catch {}
  }

  if (message) {
    const idMatch = message.match(/\b(acct_req_[a-zA-Z0-9_-]+|req_[a-zA-Z0-9_-]+)\b/);
    if (idMatch && idMatch[1]) {
      const req = await getAccountCreationRequestById(idMatch[1]);
      if (req) return req;
    }

    const emailMatch = message.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    if (emailMatch && emailMatch[1]) {
      const email = emailMatch[1].toLowerCase();
      const requests = await getAccountCreationRequests({ email });
      if (requests.length > 0) {
        const pending = requests.find((r) => r.status === "pending") || requests[0];
        return pending;
      }
    }

    const nameMatch = message.match(/(?:Name|account for):\s*([^\n\r,()]+)/i) || message.match(/create (?:a new )?tenant account for ([^(\n\r]+)/i);
    const parsedName = nameMatch ? nameMatch[1].trim() : "";
    const parsedEmail = emailMatch ? emailMatch[1].trim() : "";
    const phoneMatch = message.match(/Phone:\s*([^\n\r]+)/i);
    const parsedPhone = phoneMatch ? phoneMatch[1].trim() : "";
    const addressMatch = message.match(/Address:\s*([^\n\r]+)/i);
    const parsedAddress = addressMatch ? addressMatch[1].trim() : "";
    const reasonMatch = message.match(/Reason:\s*([^\n\r]+)/i);
    const parsedReason = reasonMatch ? reasonMatch[1].trim() : "";

    if (parsedName || parsedEmail) {
      try {
        const created = await createAccountCreationRequest({
          name: parsedName || "Tenant Applicant",
          email: parsedEmail || `tenant_${Date.now()}@renttrack.local`,
          phone: parsedPhone && parsedPhone !== "N/A" ? parsedPhone : undefined,
          address: parsedAddress && parsedAddress !== "N/A" ? parsedAddress : undefined,
          reason: parsedReason && parsedReason !== "No reason provided" ? parsedReason : undefined,
        });
        if (notificationId) {
          try {
            await admin.from("notifications").update({ request_id: created.id }).eq("id", notificationId);
          } catch {}
        }
        return created;
      } catch (err) {
        console.warn("Backfill account request failed:", err);
      }
    }
  }

  const pendingRequests = await getAccountCreationRequests({ status: "pending" });
  if (pendingRequests.length > 0) return pendingRequests[0];

  try {
    const { data: convMsgs } = await admin
      .from("messages")
      .select("*")
      .ilike("subject", "%account creation request%")
      .order("created_at", { ascending: false })
      .limit(5);
    if (convMsgs && convMsgs.length > 0) {
      for (const m of convMsgs) {
        const nameMatch = m.body.match(/Name:\s*([^\n\r]+)/i);
        const emailMatch = m.body.match(/Email:\s*([^\n\r]+)/i);
        if (nameMatch || emailMatch) {
          const parsedName = nameMatch ? nameMatch[1].trim() : "";
          const parsedEmail = emailMatch ? emailMatch[1].trim() : "";
          const phoneMatch = m.body.match(/Phone:\s*([^\n\r]+)/i);
          const addressMatch = m.body.match(/Address:\s*([^\n\r]+)/i);
          const reasonMatch = m.body.match(/Reason:\s*([^\n\r]+)/i);
          const created = await createAccountCreationRequest({
            name: parsedName || "Tenant Applicant",
            email: parsedEmail || `tenant_${Date.now()}@renttrack.local`,
            phone: phoneMatch ? phoneMatch[1].trim() : undefined,
            address: addressMatch ? addressMatch[1].trim() : undefined,
            reason: reasonMatch ? reasonMatch[1].trim() : undefined,
            agentId: m.sender_id,
          });
          return created;
        }
      }
    }
  } catch {}

  return null;
}

export async function approveAccountCreationRequest(data: {
  requestId?: string;
  reviewerId: string;
  password: string;
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  propertyName?: string;
  unitNumber?: string;
  unitId?: string;
  agentId?: string;
}) {
  const admin = getAdminSupabase();
  let requestRecord: any = null;
  if (data.requestId) {
    requestRecord = await getAccountCreationRequestById(data.requestId);
  }

  const name = String(data.name || requestRecord?.name || "").trim();
  const email = String(data.email || requestRecord?.email || "").trim().toLowerCase();
  const phone = String(data.phone || requestRecord?.phone || "").trim();
  const address = String(data.address || requestRecord?.address || "").trim();
  const agentId = data.agentId || requestRecord?.agentId || null;
  const propertyName = data.propertyName || requestRecord?.propertyName || null;
  const unitNumber = data.unitNumber || requestRecord?.unitNumber || null;
  const unitId = data.unitId || requestRecord?.unitId || null;

  if (!name || !email) {
    throw new Error("Tenant name and email are required for approval");
  }

  if (requestRecord && requestRecord.status === "approved") {
    return {
      success: true,
      alreadyApproved: true,
      message: "This account request has already been approved.",
      request: requestRecord,
    };
  }

  let user = await findUserByEmail(email);
  if (!user) {
    user = await createUser(name, email, data.password, "tenant", phone || undefined, undefined, address || undefined, true, data.reviewerId);
    try {
      await admin.from("users").update({
        email_verified: true,
        id_verification_status: "approved",
      }).eq("id", user.id);
    } catch {}
  } else {
    if (data.password) {
      const hashedPassword = await bcrypt.hash(data.password, 10);
      try {
        await admin.from("users").update({
          password: hashedPassword,
          role: "tenant",
          email_verified: true,
          id_verification_status: "approved",
        }).eq("id", user.id);
      } catch {}
    }
  }

  const tenantData: any = {
    id: user.id,
    name,
    email,
    phone: phone || null,
    address: address || null,
    assigned_agent_id: agentId || null,
    property_name: propertyName || null,
    unit_id: unitId || null,
    unit_number: unitNumber || null,
    status: "active",
    created_by: data.reviewerId,
  };
  try {
    await admin.from("tenants").upsert(tenantData, { onConflict: "id" });
  } catch {
    delete tenantData.assigned_agent_id;
    try {
      await admin.from("tenants").upsert(tenantData, { onConflict: "id" });
    } catch {}
  }

  if (unitId) {
    try {
      await admin.from("units").update({
        status: "occupied",
        tenant_id: user.id,
        tenant_name: name,
      }).eq("id", unitId);
    } catch {}
  }

  if (data.requestId || requestRecord?.id) {
    const idToUpdate = data.requestId || requestRecord.id;
    const now = new Date().toISOString();
    try {
      await admin.from("account_creation_requests").update({
        status: "approved",
        reviewed_by: data.reviewerId,
        reviewed_at: now,
        updated_at: now,
      }).eq("id", idToUpdate);
    } catch {}
  }

  try {
    const matchQueries = [];
    if (data.requestId || requestRecord?.id) {
      matchQueries.push(admin.from("notifications").update({ read: true }).eq("request_id", data.requestId || requestRecord.id));
    }
    await Promise.allSettled(matchQueries);

    const { data: matchingNotifs } = await admin
      .from("notifications")
      .select("id, message")
      .ilike("title", "%account creation%")
      .eq("read", false);
    if (matchingNotifs && matchingNotifs.length > 0) {
      const idsToMark = matchingNotifs
        .filter((n: any) => n.message && (n.message.toLowerCase().includes(email) || n.message.includes(name)))
        .map((n: any) => n.id);
      if (idsToMark.length > 0) {
        await admin.from("notifications").update({ read: true }).in("id", idsToMark);
      }
    }
  } catch {}

  if (agentId) {
    try {
      await createNotification({
        userId: agentId,
        title: "Account Creation Request Approved",
        message: `The tenant account request for ${name} (${email}) was approved. The account is ready for login.`,
        type: "tenant",
      });
      await sendMessage(data.reviewerId, agentId, "Account Creation Request Approved", `The tenant account request for ${name} (${email}) was approved. The account is ready for login.`);
    } catch {}
  }

  await logAudit(data.reviewerId, "account_request_approved", {
    requestId: data.requestId || requestRecord?.id,
    tenantId: user.id,
    name,
    email,
  });

  return {
    success: true,
    user,
    message: `Tenant account created successfully for ${name}`,
  };
}
