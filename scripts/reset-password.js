import pg from 'pg';
import fs from 'fs';

const { Client } = pg;

function loadEnv() {
  if (fs.existsSync('.env')) {
    const lines = fs.readFileSync('.env', 'utf-8').split('\n');
    for (const line of lines) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
        process.env[key] = value;
      }
    }
  }
}

loadEnv();

const email = process.argv[2];
const newPassword = process.argv[3];

if (!email || !newPassword || newPassword.length < 6) {
  console.error('Uso: npm run reset-password <correo@ejemplo.com> <nueva_contrasena_min_6>');
  process.exit(1);
}

const dbPassword = process.env.SUPABASE_DB_PASSWORD;
const dbUrl = process.env.DATABASE_URL;

if (!dbPassword && !dbUrl) {
  console.error('Error de seguridad: No se encontro SUPABASE_DB_PASSWORD o DATABASE_URL en el archivo .env.');
  process.exit(1);
}

const client = new Client(
  dbUrl
    ? { connectionString: dbUrl, ssl: { rejectUnauthorized: false } }
    : {
        host: process.env.SUPABASE_DB_HOST || 'db.ilujxaklmxfmfcscxhfe.supabase.co',
        port: 5432,
        user: process.env.SUPABASE_DB_USER || 'postgres',
        database: 'postgres',
        password: dbPassword,
        ssl: { rejectUnauthorized: false },
      }
);

async function run() {
  try {
    await client.connect();
    const res = await client.query(
      `UPDATE auth.users
       SET encrypted_password = crypt($1, gen_salt('bf')),
           email_confirmed_at = COALESCE(email_confirmed_at, now()),
           updated_at = now()
       WHERE email = $2
       RETURNING id, email;`,
      [newPassword, email.trim()]
    );

    if (res.rowCount === 0) {
      console.error(`No se encontro ningun usuario con el correo: ${email}`);
      process.exit(1);
    }

    await client.query(
      `UPDATE public.perfiles
       SET debe_cambiar_contrasena = TRUE,
           updated_at = now()
       WHERE id = $1 AND rol = 'INQUILINO';`,
      [res.rows[0].id]
    );

    console.log('CONTRASENA_ACTUALIZADA_EXITOSAMENTE:', res.rows[0]);
  } catch (err) {
    console.error('Error al restablecer contrasena:', err.message);
    process.exit(1);
  } finally {
    await client.end().catch(() => {});
  }
}

run();
