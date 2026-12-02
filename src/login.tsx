import { useEffect, useRef, useState } from "react";
import { Button, TextInput } from "@mantine/core";
import { ArrowRight, Droplet, KeyRound, Mail } from "lucide-react";
import { db } from "./lib/client";

function authMessage(
  error: { code?: string; status?: number },
  verifying: boolean,
) {
  if (error.status === 429)
    return "Ai solicitat mai multe coduri. Așteaptă un minut și încearcă din nou.";
  if (
    error.code === "otp_expired" ||
    (error.code === "validation_failed" && verifying)
  )
    return "Codul este incorect sau a expirat. Verifică ultimul e-mail sau solicită un cod nou.";
  if (error.code === "email_address_invalid")
    return "Verifică adresa de e-mail.";
  return verifying
    ? "Nu am putut confirma codul. Verifică-l și încearcă din nou."
    : "Nu am putut trimite codul. Încearcă din nou.";
}
export function Login({ invited }: { invited: boolean }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const entry = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (sent) entry.current?.focus();
  }, [sent]);
  async function send() {
    setError("");
    setNotice("");
    setBusy("send");
    try {
      const result = await db.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: location.origin + location.search },
      });
      if (result.error) {
        setError(authMessage(result.error, false));
        return;
      }
      setEmail(email.trim());
      setCode("");
      setSent(true);
      if (sent) {
        setNotice("Ți-am trimis un cod nou.");
        entry.current?.focus();
      }
    } catch {
      setError("Verifică conexiunea și încearcă din nou.");
    } finally {
      setBusy(null);
    }
  }
  async function verify() {
    setError("");
    setNotice("");
    setBusy("verify");
    try {
      const result = await db.auth.verifyOtp({
        email,
        token: code.trim(),
        type: "email",
      });
      if (result.error) setError(authMessage(result.error, true));
    } catch {
      setError("Verifică conexiunea și încearcă din nou.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <main className="welcome">
      <div className="login-card">
        <div className="instrument-art" aria-hidden="true">
          <div className="instrument-pipe" />
          <div className="instrument-dial">
            <i className="dial-ticks" />
            <Droplet />
            <i className="dial-hand" />
          </div>
        </div>
        <div className="login-content">
          <span className="login-symbol" aria-hidden="true">
            {sent ? <KeyRound /> : <Mail />}
          </span>
          <h1>
            {sent
              ? "Verifică e-mailul"
              : invited
                ? "Intră în locuință"
                : "Intră în Indexel"}
          </h1>
          <p>
            {sent ? (
              <>
                Am trimis codul de acces la <strong>{email}</strong>.
              </>
            ) : invited ? (
              "Confirmă adresa de e-mail pentru a accepta invitația în locuință."
            ) : (
              "Primești pe e-mail un cod pentru acces la rapoartele de consum."
            )}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void (sent ? verify() : send());
            }}
          >
            {sent ? (
              <TextInput
                key="otp"
                ref={entry}
                label="Cod de acces"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                required
                onChange={(e) => setCode(e.currentTarget.value)}
              />
            ) : (
              <TextInput
                type="email"
                label="Adresa de e-mail"
                autoComplete="email"
                placeholder="nume@exemplu.ro"
                required
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
              />
            )}
            {error && <p role="alert">{error}</p>}
            <Button
              type="submit"
              fullWidth
              disabled={busy !== null}
              loading={busy === "verify" || (!sent && busy === "send")}
              rightSection={<ArrowRight size={19} />}
            >
              {sent ? "Confirmă codul" : "Primește codul"}
            </Button>
          </form>
          {sent && (
            <div className="auth-options">
              <button type="button" disabled={busy !== null} onClick={send}>
                Retrimite codul
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setSent(false);
                  setCode("");
                  setError("");
                  setNotice("");
                }}
              >
                Schimbă adresa
              </button>
            </div>
          )}
          <output>{notice}</output>
        </div>
      </div>
    </main>
  );
}
