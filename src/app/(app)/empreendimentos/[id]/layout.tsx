"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { use } from "react";
import { ProjectCtx, type ProjectInfo } from "@/components/ProjectContext";
import { ErrorBox, Loading, StatusBadge, useFetch } from "@/ui/kit";

export default function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const path = usePathname();
  const { data, error, loading, reload } = useFetch<ProjectInfo>(`/api/projects/${id}`);
  const risks = useFetch<{ id: string }[]>(`/api/projects/${id}/immediate-risks`);
  const base = `/empreendimentos/${id}`;
  if (path.endsWith("/editar")) {
    return (
      <>
        <nav className="crumbs" aria-label="Você está em"><Link href="/empreendimentos">Empreendimentos</Link> / <Link href={base}>{data?.name ?? "…"}</Link> / <span>Editar</span></nav>
        {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : <ProjectCtx.Provider value={{ project: data, reload }}>{children}</ProjectCtx.Provider>}
      </>
    );
  }
  const tabs = [[base, "Visão geral"], [`${base}/estrutura`, "Estrutura física"], [`${base}/sistemas`, "Sistemas"], [`${base}/componentes`, "Componentes"], [`${base}/intervencoes`, "Intervenções"], [`${base}/documentos`, "Documentos"], [`${base}/anamnese`, "Anamnese"], [`${base}/avaliacoes`, "Avaliações"], [`${base}/campanhas`, "Campanhas"], [`${base}/ocorrencias`, "Ocorrências"], [`${base}/acoes`, "Plano de ação"], [`${base}/laudos`, "Laudos"], [`${base}/manutencao`, "Manutenção"], [`${base}/reformas`, "Reformas"], [`${base}/responsaveis`, "Responsáveis"], [`${base}/historico`, "Histórico"]];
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
          </div>
          {(risks.data ?? []).length > 0 && !path.endsWith("/ocorrencias") && <div className="alert alert-bad" role="alert" style={{ marginBottom: 12 }}><b>{risks.data!.length} situação(ões) de risco imediato à segurança.</b> <Link href={`${base}/ocorrencias`}>Ver na central de ocorrências</Link></div>}
          {data.status === "INACTIVE" && <div className="alert alert-warn" style={{ marginBottom: 16 }}>Empreendimento inativo: somente consulta. Reative-o na lista de empreendimentos para voltar a editar.</div>}
          <nav className="tabs" aria-label="Seções do empreendimento">
            {tabs.map(([href, label]) => <Link key={href} href={href} aria-current={path === href || (href !== base && path.startsWith(href + "/")) ? "page" : undefined}>{label}</Link>)}
          </nav>
          {children}
        </ProjectCtx.Provider>
      )}
    </>
  );
}
