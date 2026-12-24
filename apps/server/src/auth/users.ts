import type { User } from "@krikbuzz/shared";
import type { Pool } from "pg";
import { hashPassword, verifyPassword } from "./password.ts";

const PUBLIC_COLUMNS = "id, email, name, role";
const UNIQUE_VIOLATION = "23505";

/** Creates a fan, or returns null if the email is taken. */
export async function createFan(
  db: Pool,
  fan: { email: string; password: string; name: string },
): Promise<User | null> {
  const passwordHash = await hashPassword(fan.password);
  try {
    const { rows } = await db.query<User>(
      `INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)
       RETURNING ${PUBLIC_COLUMNS}`,
      [fan.email, passwordHash, fan.name],
    );
    return rows[0] ?? null;
  } catch (error) {
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) return null;
    throw error;
  }
}

// Checked when no account matches, so that a wrong email takes as long as a wrong password.
const decoyHash = hashPassword("no account has this password");

export async function checkLogin(db: Pool, email: string, password: string): Promise<User | null> {
  const { rows } = await db.query<User & { password_hash: string }>(
    `SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE email = $1`,
    [email],
  );
  const row = rows[0];
  const matches = await verifyPassword(password, row?.password_hash ?? (await decoyHash));
  if (!row || !matches) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export async function findUser(db: Pool, id: string): Promise<User | null> {
  const { rows } = await db.query<User>(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

/**
 * Makes the configured account the admin, whatever state it was in. Runs before the server accepts
 * requests, so nobody can sign up with the admin's email first.
 */
export async function ensureAdmin(db: Pool, email: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  await db.query(
    `INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, 'Admin', 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin'`,
    [email, passwordHash],
  );
}
