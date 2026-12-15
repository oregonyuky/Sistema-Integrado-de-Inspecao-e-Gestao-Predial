"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Empty, ErrorBox, Loading, useFetch } from "@/ui/kit";

type P = { id: string; code: string; name: string; city: string; state: string; published: Record<string, number> };

/** RF-137: empreendimentos liberados para o cliente. */
export default function PortalHome() {
  const router = useRouter();
  const { data, error, loading, reload } = useFetch<P[]>("/api/portal/projects");
  useEffect(() => { if (data?.length === 1) router.replace(`/portal/${data[0].id}`); }, [data, router]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  if (!data.length) return <Empty title="Nenhum empreendimento liberado">Peça à equipe técnica para liberar o seu acesso.</Empty>;
  return (
    <div className="stack">
      <h1>Seus empreendimentos</h1>
      <ul className="rowlist">{data.map((p) => (
        <li key={p.id}><span><Link href={`/portal/${p.id}`}><b>{p.name}</b></Link><div className="sub">{p.city}/{p.state} · {p.published.OCCURRENCE ?? 0} ocorrência(s) e {p.published.REPORT_REVISION ?? 0} laudo(s) publicados</div></span></li>))}</ul>
    </div>
  );
}
