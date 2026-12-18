"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Loading, SessionCtx, UIProvider, type SessionUser } from "@/ui/kit";

/** MOD-13: portal do cliente. Equipe interna também pode abrir, para ver o que o cliente vê. */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter(); const path = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null); const [unread, setUnread] = useState(0);
  useEffect(() => { api<{ user: SessionUser }>("/api/auth/me").then((r) => setUser(r.user)).catch(() => router.replace("/login")); }, [router]);
  useEffect(() => { if (user) api<{ unread: number }>("/api/notifications?unread=1").then((r) => setUnread(r.unread)).catch(() => {}); }, [user, path]);
  if (!user) return <div style={{ padding: 40 }}><Loading text="Verificando sessão…" /></div>;
  const client = user.profile === "CLIENT";
  return (
    <SessionCtx.Provider value={user}>
      <UIProvider>
        <a className="skip" href="#conteudo">Ir para o conteúdo</a>
        <header className="portalbar">
          <Link href="/portal" className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-predium.png" alt="" width={38} height={38} />PREDIUM INSPECT <span>Portal do cliente</span>
          </Link>
          <nav aria-label="Portal">
            <Link href="/portal/notificacoes" className="navlink">Avisos{unread > 0 && <span className="navcount">{unread}</span>}</Link>
            {!client && <Link href="/empreendimentos" className="navlink">Voltar ao sistema</Link>}
            <span className="sub" style={{ color: "#c9d4da" }}>{user.name}</span>
            <button className="btn btn-sm" onClick={async () => { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); router.push("/login"); }}>Sair</button>
          </nav>
        </header>
        {!client && <div className="alert alert-warn" style={{ margin: "12px auto 0", maxWidth: 1180 }}>Você está vendo o portal como o cliente o vê: só aparecem informações publicadas.</div>}
        <main id="conteudo" tabIndex={-1} style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 16px 60px" }}>{children}</main>
      </UIProvider>
    </SessionCtx.Provider>
  );
}
