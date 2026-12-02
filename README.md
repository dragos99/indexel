# Indexel

Aplicație React pentru raportarea lunară a indexurilor de utilități. Folosește TanStack Start în modul SPA, Mantine, Supabase Auth/Postgres, Cloudflare R2 și Resend.

## Pornire

Folosește Node 24, rulează `npm ci`, completează `.env.local` după `.env.example` și pornește `npm run dev`. Pentru verificarea de producție rulează `npm run build` și `npm run check`. Buildul generează și arborele rutelor.

## Configurare privată

- În Vercel configurează variabilele din exemplu pentru producție. Cheia server Supabase și credențialele R2, Resend și Cron sunt secrete. `APP_URL` este originea HTTPS de producție.
- În Supabase Auth setează Site URL la originea de producție și activează autentificarea prin e-mail. Folosește SMTP personalizat: gazdă `smtp.resend.com`, port 465, utilizator `resend`, parolă cheia Resend și expeditor de pe domeniul verificat. Include codul `{{ .Token }}` în ambele șabloane **Confirm signup** și **Magic link**. E-mailul de autentificare și preferința pentru remindere sunt independente.
- După prima autentificare verificată, atribuie manual în Supabase rolul `admin` propriului rând din `public.members`. Ceilalți administratori se gestionează din pagina Utilizatori.
- Creează un bucket R2 privat. Limitează cheia API la citire/scriere în acel bucket. În CORS permite originea aplicației, metodele GET, HEAD și PUT și headerele Content-Type, Content-Length și If-None-Match.
- Adminul copiază invitația din Locuințe → Invită chiriași → Copiază linkul. Fiecare chiriaș își confirmă e-mailul, iar contul rămâne asociat locuinței. La plecare, dezactivează contul în Utilizatori și regenerează linkul comun.
- Migrările din `backend/supabase/migrations` se aplică în ordine și definesc modelul, regulile de acces și confirmările prin e-mail. Datele reale ale locuințelor se introduc privat.
- La completarea raportului, fiecare administrator activ și fiecare chiriaș activ al locuinței primește individual o confirmare cu luna, adresa și linkul raportului. Confirmarea este independentă de preferința pentru remindere.
- Cronul apelează `/api/reminders` zilnic la 08 UTC pentru a relua confirmările rămase în așteptare. Reminderele pentru rapoarte incomplete se trimit pe 3, 6, 7, 8 și 9. Resend deduplică încercările din aceeași zi. După o eroare temporară, jobul poate fi reluat în aceeași zi din Vercel. Un răspuns 503 indică cel puțin o trimitere nereușită.

