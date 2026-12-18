"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { use, useEffect } from "react";
import { ProjectCtx, type ProjectInfo } from "@/components/ProjectContext";
import { ErrorBox, Loading, StatusBadge, useCan, useFetch } from "@/ui/kit";
import type { Module } from "@/lib/permissions";

export default function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const path = usePathname(); const can = useCan();
  const { data, error, loading, reload } = useFetch<ProjectInfo>(`/api/projects/${id}`);
  const risks = useFetch<{ id: string }[]>(can.mod("ANALISE") ? `/api/projects/${id}/immediate-risks` : null);
  const base = `/empreendimentos/${id}`;
  // no celular as abas rolam na horizontal: mantém a aba aberta à vista
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>(".pagehead > .tabs");
    const cur = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - nav.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2;
  }, [path, data]);
  if (path.endsWith("/editar")) {
    return (
      <>
        <nav className="crumbs" aria-label="Você está em"><Link href="/empreendimentos">Empreendimentos</Link> / <Link href={base}>{data?.name ?? "…"}</Link> / <span>Editar</span></nav>
        {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : <ProjectCtx.Provider value={{ project: data, reload }}>{children}</ProjectCtx.Provider>}
      </>
    );
  }
  const TABS: [string, string, Module][] = [["", "Visão geral", "CADASTROS"], ["/estrutura", "Estrutura física", "CADASTROS"], ["/sistemas", "Sistemas", "CADASTROS"], ["/componentes", "Componentes", "CADASTROS"], ["/intervencoes", "Intervenções", "CADASTROS"], ["/documentos", "Documentos", "DOCUMENTOS"], ["/anamnese", "Anamnese", "DOCUMENTOS"], ["/avaliacoes", "Avaliações", "DOCUMENTOS"], ["/campanhas", "Campanhas", "CAMPO"], ["/ocorrencias", "Ocorrências", "ANALISE"], ["/acoes", "Plano de ação", "ACOES"], ["/laudos", "Laudos", "LAUDOS"], ["/manutencao", "Manutenção", "MANUTENCAO"], ["/reformas", "Reformas", "REFORMAS"], ["/solicitacoes", "Portal do cliente", "PORTAL"], ["/exportacoes", "Exportar e importar", "CADASTROS"], ["/responsaveis", "Responsáveis", "CADASTROS"], ["/historico", "Histórico", "CADASTROS"]];
  const tabs = TABS.filter(([, , m]) => can.mod(m)).map(([p, l]) => [base + p, l]);
  return (
    <>
      <nav className="crumbs" aria-label="Você está em"><Link href="/empreendimentos">Empreendimentos</Link> / <span>{data?.name ?? "…"}</span></nav>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading && !data ? <Loading /> : data && (
        <ProjectCtx.Provider value={{ project: data, reload }}>
          <div className="pagehead">
            <div>
              <h1>{data.name}</h1>
              <div className="meta"><span className="mono">{data.code}</span><StatusBadge status={data.status} /><span>Cliente: <Link href={`/clientes/${data.client.id}`}>{data.client.name}</Link></span></div>
            </div>
            <nav className="tabs" aria-label="Seções do empreendimento">
              {tabs.map(([href, label]) => <Link key={href} href={href} aria-current={path === href || (href !== base && path.startsWith(href + "/")) ? "page" : undefined}>{label}</Link>)}
            </nav>
          </div>
          {(risks.data ?? []).length > 0 && !path.endsWith("/ocorrencias") && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}><b>{risks.data!.length} situação(ões) de risco imediato à segurança.</b> <Link href={`${base}/ocorrencias`}>Ver na central de ocorrências</Link></div>}
          {data.status === "INACTIVE" && <div className="alert alert-warn" style={{ marginBottom: 16 }}>Empreendimento inativo: somente consulta. Reative-o na lista de empreendimentos para voltar a editar.</div>}
          {children}
        </ProjectCtx.Provider>
      )}
    </>
  );
}
