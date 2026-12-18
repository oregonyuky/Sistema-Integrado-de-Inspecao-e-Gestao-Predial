"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Loading, SessionCtx, UIProvider, type SessionUser } from "@/ui/kit";
import { roleLabels } from "@/lib/labels";
import { allows, profileLabels, type Module, type Operation } from "@/lib/permissions";

const NAV: { href: string; label: string; mod: Module; op?: Operation }[] = [
  { href: "/painel", label: "Painel", mod: "CADASTROS" },
  { href: "/empreendimentos", label: "Empreendimentos", mod: "CADASTROS" },
  { href: "/pendencias", label: "Pendências", mod: "TAREFAS" },
  { href: "/tarefas", label: "Tarefas", mod: "TAREFAS" },
  { href: "/publicacoes", label: "Publicações", mod: "PORTAL", op: "EDIT" },
  { href: "/clientes", label: "Clientes", mod: "CADASTROS" },
  { href: "/catalogo", label: "Catálogo técnico", mod: "CATALOGO" },
  { href: "/normas", label: "Normas", mod: "CATALOGO" },
  { href: "/manifestacoes", label: "Manifestações", mod: "CATALOGO" },
  { href: "/tipos-documento", label: "Tipos de documento", mod: "CATALOGO" },
  { href: "/instrumentos", label: "Instrumentos", mod: "CATALOGO" },
  { href: "/prioridades", label: "Prioridade e risco", mod: "CATALOGO" },
  { href: "/modelos-laudo", label: "Modelo de laudo", mod: "CATALOGO" },
  { href: "/campo", label: "App de campo", mod: "CAMPO" },
  { href: "/responsaveis", label: "Responsáveis", mod: "CADASTROS" },
  { href: "/usuarios", label: "Usuários", mod: "USUARIOS", op: "EDIT" },
  { href: "/permissoes", label: "Permissões", mod: "USUARIOS", op: "EDIT" },
  { href: "/auditoria", label: "Auditoria", mod: "USUARIOS", op: "EDIT" },
  { href: "/integracao", label: "Integração (API)", mod: "CADASTROS" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const router = useRouter();

  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ user: SessionUser }>("/api/auth/me").then((r) => setUser(r.user)).catch(() => {});
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!user || user.profile === "CLIENT") return;
    api<{ unread: number }>("/api/notifications?unread=1").then((r) => setUnread(r.unread)).catch(() => {});
  }, [user, path]);
  useEffect(() => { if (user?.profile === "CLIENT") router.replace("/portal"); }, [user, router]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
  }

  if (!user || user.profile === "CLIENT") return <div style={{ padding: 40 }}><Loading text="Verificando sessão…" /></div>;
  return (
    <SessionCtx.Provider value={user}>
      <UIProvider>
        <a className="skip" href="#conteudo">Ir para o conteúdo</a>
        <div className="shell">
          <header className="rail" data-open={open}>
            <div className="brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-predium.png" alt="" width={46} height={46} />
              <span>PREDIUM INSPECT<small>{user.organization}</small></span>
            </div>
            <button className="btn btn-sm menu-btn" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>Menu</button>
            <nav id="nav" aria-label="Principal">
              <Link href="/notificacoes" className="navlink" aria-current={path.startsWith("/notificacoes") ? "page" : undefined}>Notificações{unread > 0 && <span className="navcount" aria-label={`${unread} não lida(s)`}>{unread}</span>}</Link>
              {NAV.filter((n) => allows(user.permissions, n.mod, n.op ?? "VIEW")).map((n) => (
                <Link key={n.href} href={n.href} className="navlink" aria-current={path.startsWith(n.href) ? "page" : undefined}>{n.label}</Link>
              ))}
            </nav>
            <div className="who">
              <span className="avatar" aria-hidden="true">{user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
              <b>{user.name}</b><span>{user.profile ? `${profileLabels[user.profile]}${user.role === "VIEWER" ? " (consulta)" : ""}` : roleLabels[user.role]}</span>
              <button className="btn btn-sm" onClick={logout}>Sair</button>
            </div>
          </header>
          <main id="conteudo" tabIndex={-1}>{children}</main>
        </div>
      </UIProvider>
    </SessionCtx.Provider>
  );
}
