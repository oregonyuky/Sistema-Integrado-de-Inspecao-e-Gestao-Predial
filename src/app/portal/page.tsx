"use client";
import { useRouter } from "next/navigation";
import { api } from "@/ui/api";

/** Destino dos usuários com perfil Cliente (o portal completo é o MOD-13). */
export default function PortalPlaceholder() {
  const router = useRouter();
  return (
    <main style={{ maxWidth: 640, margin: "60px auto", padding: 20 }}>
      <h1>Portal do cliente</h1>
      <p>Seu acesso é pelo portal do cliente. As informações publicadas pela equipe técnica aparecerão aqui.</p>
      <button className="btn" onClick={async () => { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); router.push("/login"); }}>Sair</button>
    </main>
  );
}
