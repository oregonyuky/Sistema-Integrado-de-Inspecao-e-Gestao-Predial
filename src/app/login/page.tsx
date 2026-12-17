"use client";
import { Suspense, useId, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, ApiError } from "@/ui/api";
import { TextField } from "@/ui/kit";

function PasswordField(p: { value: string; onChange: (v: string) => void; error?: string }) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <div className="login-pwhead">
        <label htmlFor={id}>Senha<span className="req" aria-hidden="true"> *</span><span className="sr-only"> (obrigatório)</span></label>
      </div>
      <div className="login-pw">
        <input id={id} name="password" className="input" type={show ? "text" : "password"} value={p.value}
          autoComplete="current-password" onChange={(e) => p.onChange(e.target.value)}
          aria-invalid={p.error ? true : undefined} aria-describedby={p.error ? `${id}-e` : undefined} />
        <button type="button" className="login-eye" onClick={() => setShow((s) => !s)}
          aria-label={show ? "Ocultar senha" : "Mostrar senha"} aria-pressed={show}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />
            {show && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
      {p.error && <span id={`${id}-e`} className="err" role="alert">{p.error}</span>}
    </div>
  );
}

function LoginForm() {
  const sp = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ajuda, setAjuda] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (!email.trim()) f.email = "Campo obrigatório.";
    if (!password) f.password = "Campo obrigatório.";
    setFe(f);
    if (Object.keys(f).length) return;
    setBusy(true); setErr("");
    try {
      await api("/api/auth/login", { body: { email, password } });
      const next = sp.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/empreendimentos";
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Não foi possível entrar.");
      if (x instanceof ApiError) setFe(x.fields);
      setBusy(false);
    }
  }

  return (
    <div className="loginwrap">
      <aside className="loginart">
        <div className="login-marca"><span aria-hidden="true" />PREDIUM INSPECT</div>
        <div className="login-centro">
          <div className="login-selo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-predium.png" alt="Logotipo Predium Inspect — Inspeção e Gestão Predial" />
          </div>
          <div>
            <p className="login-titulo">Inspeção e gestão predial<br />em um só lugar</p>
            <p className="login-sub">Vistorias em campo, ocorrências, laudos, planos de ação e manutenção — com o histórico de cada edificação.</p>
          </div>
        </div>
        <ul className="login-chips">
          <li>✓ App de campo offline</li>
          <li>✓ Laudos técnicos</li>
          <li>✓ Portal do cliente</li>
        </ul>
        <svg className="login-onda" aria-hidden="true" viewBox="0 0 600 220" preserveAspectRatio="none">
          <path d="M0 150 C 180 70, 380 230, 600 110 L600 220 L0 220 Z" fill="#F28C1E" />
          <path d="M0 182 C 200 110, 400 250, 600 160 L600 220 L0 220 Z" fill="#14365E" />
        </svg>
      </aside>
      <main className="loginform" id="conteudo">
        <form onSubmit={submit} noValidate className="login-card">
          <div>
            <h2 className="login-h">Entrar</h2>
            <p className="login-desc">Use o e-mail e a senha cadastrados pela sua empresa.</p>
          </div>
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          <TextField label="E-mail" name="email" type="email" value={email} onChange={setEmail} required error={fe.email} autoComplete="username" autoFocus placeholder="nome@empresa.com.br" />
          <PasswordField value={password} onChange={setPassword} error={fe.password} />
          <button className="btn btn-primary login-entrar" disabled={busy}>{busy ? <><span className="spin" /> Entrando…</> : "ENTRAR"}</button>
          <button type="button" className="login-link" aria-expanded={ajuda} onClick={() => setAjuda((a) => !a)}>Esqueci minha senha</button>
          {ajuda && <p className="login-ajuda" role="status">A recuperação de senha ainda não está disponível pelo sistema. Fale com o administrador da sua empresa.</p>}
          <div className="login-ou"><span />ou<span /></div>
          <a href="/campo" className="login-campo">Abrir o app de campo</a>
          <p className="login-rodape">Acesso restrito a usuários autorizados · Predium Inspect</p>
        </form>
      </main>
    </div>
  );
}
export default function Page() { return <Suspense><LoginForm /></Suspense>; }
