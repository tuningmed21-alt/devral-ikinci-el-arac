/** Kullanım: npm run admin -- ornek@adres.com   (üye önce sitede kayıt olmuş olmalı) */
import postgres from 'postgres';
const email = process.argv[2]?.toLowerCase(); if (!email) { console.error('E-posta adresi yaz: npm run admin -- ornek@adres.com'); process.exit(1); }
const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
const r = await sql`UPDATE users SET role = 'admin' WHERE lower(email) = ${email} AND status = 'active' RETURNING id`;
console.log(r.length ? 'Üye yönetici yapıldı.' : 'Bu adresle üye bulunamadı.'); await sql.end();
