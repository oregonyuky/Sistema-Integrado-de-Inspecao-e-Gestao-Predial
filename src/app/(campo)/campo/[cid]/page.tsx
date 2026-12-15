"use client";
import { useParams } from "next/navigation";
import { FieldApp } from "@/field/ui/FieldApp";

/** App de campo da campanha (RF-034 a RF-053). Funciona sem conexão depois da primeira abertura. */
export default function FieldCampaignPage() {
  const { cid } = useParams<{ cid: string }>();
  return <FieldApp campaignId={cid} />;
}
