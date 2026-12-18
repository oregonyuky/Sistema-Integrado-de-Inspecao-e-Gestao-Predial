"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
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

const MENU_EMP_KEY = "siigp.menu.empreendimentos";
type MiniProject = { id: string; code: string; name: string };

/** Item "Empreendimentos" do menu, com seta que abre a lista dos empreendimentos ali mesmo. */
function ProjectsNav({ path }: { path: string }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<MiniProject[] | null>(null);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => { try { setOpen(localStorage.getItem(MENU_EMP_KEY) === "1"); } catch { /* sem armazenamento */ } }, []);
  useEffect(() => {
    if (!open || items) return;
    api<{ items: MiniProject[]; total?: number }>("/api/projects?status=ACTIVE&pageSize=100")
      .then((r) => { setItems(r.items); setTotal(r.total ?? r.items.length); }).catch(() => setFailed(true));
  }, [open, items]);
  function toggle() {
    const v = !open; setOpen(v);
    try { localStorage.setItem(MENU_EMP_KEY, v ? "1" : "0"); } catch { /* sem armazenamento */ }
  }
  const cur = /^\/empreendimentos\/([0-9a-f-]{36})/.exec(path)?.[1];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (items ?? []).filter((p) => !t || p.name.toLowerCase().includes(t) || p.code.toLowerCase().includes(t));
  }, [items, q]);
  const onSection = path.startsWith("/empreendimentos");
  return (<>
    <div className="navgroup" data-current={onSection && !cur ? "true" : undefined} data-inside={cur ? "true" : undefined}>
      <Link href="/empreendimentos" className="navlink" aria-current={onSection && !cur ? "page" : undefined}>Empreendimentos</Link>
      <button type="button" className="navtoggle" aria-expanded={open} aria-controls={listId} onClick={toggle}
        aria-label={open ? "Recolher a lista de empreendimentos" : "Mostrar a lista de empreendimentos"} title={open ? "Recolher a lista" : "Mostrar a lista"}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="M9 6l6 6-6 6" /></svg>
      </button>
    </div>
    {open && (
      <div id={listId} className="navsub">
        {failed ? <p className="navsub-msg">Não foi possível carregar a lista.</p>
          : !items ? <p className="navsub-msg">Carregando…</p>
          : !items.length ? <p className="navsub-msg">Nenhum empreendimento ativo.</p>
          : <>
            {items.length > 6 && <input className="navsub-filter" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar…" aria-label="Filtrar empreendimentos" />}
            <ul>
              {shown.map((p) => (
                <li key={p.id}><Link href={`/empreendimentos/${p.id}`} aria-current={cur === p.id ? "page" : undefined}><span className="navsub-code">{p.code}</span><span>{p.name}</span></Link></li>
              ))}
              {!shown.length && <li><p className="navsub-msg">Nenhum resultado.</p></li>}
            </ul>
            {total > items.length && <p className="navsub-msg">Mostrando {items.length} de {total}.</p>}
            <Link href="/empreendimentos" className="navsub-all">Ver todos →</Link>
          </>}
      </div>
    )}
  </>);
}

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
              {NAV.filter((n) => allows(user.permissions, n.mod, n.op ?? "VIEW")).map((n) => n.href === "/empreendimentos"
                ? <ProjectsNav key={n.href} path={path} />
                : <Link key={n.href} href={n.href} className="navlink" aria-current={path.startsWith(n.href) ? "page" : undefined}>{n.label}</Link>)}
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
