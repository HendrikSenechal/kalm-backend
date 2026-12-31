import { drizzle } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import * as argon2 from 'argon2';
import { eq, sql } from 'drizzle-orm';
import { DEFAULT_SETTINGS } from './default-settings';
import * as schema from './schema';

// Creates the account for SEED_EMAIL / SEED_PASSWORD from the env file, or
// resets the password of an existing one (which signs every device out).

async function main() {
  const { SEED_EMAIL: email, SEED_PASSWORD: password, SEED_NAME } = process.env;
  if (!email || !password) {
    throw new Error('SEED_EMAIL and SEED_PASSWORD must be set');
  }
  if (password.length < 10) {
    throw new Error('SEED_PASSWORD must be at least 10 characters');
  }

  const connection = await mysql.createConnection({
    uri: process.env.DATABASE_URL,
  });
  try {
    const db = drizzle(connection, { schema, mode: 'default' });
    const hash = await argon2.hash(password, {
      type: argon2.argon2id,
      hashLength: parseInt(process.env.AUTH_HASH_LENGTH || '32'),
      timeCost: parseInt(process.env.AUTH_HASH_TIME_COST || '6'),
      memoryCost: parseInt(process.env.AUTH_HASH_MEMORY_COST || '65536'),
    });
    const [existing] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, email));
    if (existing) {
      await db
        .update(schema.user)
        .set({
          password: hash,
          active: 1,
          tokenVersion: sql`${schema.user.tokenVersion} + 1`,
        })
        .where(eq(schema.user.id, existing.id));
      console.log('Password reset');
    } else {
      await db.insert(schema.user).values({
        email,
        name: SEED_NAME || email.split('@')[0],
        password: hash,
        settings: DEFAULT_SETTINGS,
      });
      console.log('Account created');
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
