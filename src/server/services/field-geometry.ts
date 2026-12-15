import { db } from "../db";
import type { Ctx } from "../context";

/**
 * Posição de cada componente na hierarquia usada em campo (RF-034):
 * área (edificação ou local de primeiro nível) › pavimento › ambiente › sistema › componente.
 */
export type NodeRef = { id: string; kind: "BUILDING" | "LOCATION"; code: string; name: string; sort: number };
export type CompPath = {
  area: NodeRef | null; floor: NodeRef | null; room: NodeRef | null;
  buildingId: string | null; chainIds: string[];
  system: { id: string; code: string; name: string } | null; type: { id: string; code: string; name: string } | null;
};

export async function loadGeometry(ctx: Ctx, projectId: string) {
  const org = ctx.organizationId;
  const [buildings, locations, catalog] = await Promise.all([
    db.building.findMany({ where: { projectId, organizationId: org }, select: { id: true, code: true, name: true, sortOrder: true, status: true } }),
    db.location.findMany({
      where: { projectId, organizationId: org },
      select: { id: true, code: true, name: true, buildingId: true, parentLocationId: true, locationType: true, floorOrder: true, sortOrder: true, status: true },
    }),
    db.catalogItem.findMany({ where: { organizationId: org }, select: { id: true, parentId: true, kind: true, code: true, name: true } }),
  ]);
  const bMap = new Map(buildings.map((b) => [b.id, b]));
  const lMap = new Map(locations.map((l) => [l.id, l]));
  const cMap = new Map(catalog.map((c) => [c.id, c]));

  const chainOf = (locationId: string | null) => {
    const chain: typeof locations = [];
    let cur = locationId ? lMap.get(locationId) : undefined;
    while (cur && chain.length < 20) { chain.unshift(cur); cur = cur.parentLocationId ? lMap.get(cur.parentLocationId) : undefined; }
    return chain; // raiz → folha
  };
  const ref = (l: (typeof locations)[number]): NodeRef => ({ id: l.id, kind: "LOCATION", code: l.code, name: l.name, sort: l.floorOrder ?? l.sortOrder });

  const systemOf = (typeId: string) => {
    let cur = cMap.get(typeId);
    let guard = 0;
    while (cur && cur.kind !== "SYSTEM" && cur.parentId && guard++ < 10) cur = cMap.get(cur.parentId);
    return cur && cur.kind === "SYSTEM" ? { id: cur.id, code: cur.code, name: cur.name } : null;
  };

  function pathOf(locationId: string | null, typeId: string): CompPath {
    const chain = chainOf(locationId);
    const t = cMap.get(typeId);
    const base = { system: systemOf(typeId), type: t ? { id: t.id, code: t.code, name: t.name } : null };
    if (!chain.length) return { area: null, floor: null, room: null, buildingId: null, chainIds: [], ...base };
    const leaf = chain[chain.length - 1];
    const buildingId = leaf.buildingId;
    const b = buildingId ? bMap.get(buildingId) : undefined;
    const area: NodeRef = b ? { id: b.id, kind: "BUILDING", code: b.code, name: b.name, sort: b.sortOrder } : ref(chain[0]);
    const floorIdx = chain.findIndex((l) => l.locationType === "FLOOR");
    const floor = floorIdx >= 0 ? ref(chain[floorIdx]) : null;
    // Ambiente: o local mais profundo abaixo do pavimento (ou abaixo da área sem edificação).
    const startIdx = floorIdx >= 0 ? floorIdx + 1 : b ? 0 : 1;
    const below = chain.slice(startIdx);
    const room = below.length ? { ...ref(below[below.length - 1]), name: below.map((l) => l.name).join(" › ") } : null;
    return { area, floor, room, buildingId: buildingId ?? null, chainIds: chain.map((l) => l.id), ...base };
  }

  /** O componente está dentro da área (edificação ou local, incluindo os locais abaixo dele)? */
  const inArea = (p: CompPath, a: { buildingId: string | null; locationId: string | null }) =>
    a.buildingId ? p.buildingId === a.buildingId : !!a.locationId && p.chainIds.includes(a.locationId);

  const areaName = (a: { buildingId: string | null; locationId: string | null }) => {
    if (a.buildingId) return bMap.get(a.buildingId)?.name ?? "Edificação";
    const chain = chainOf(a.locationId);
    const leaf = chain[chain.length - 1];
    const b = leaf?.buildingId ? bMap.get(leaf.buildingId) : undefined;
    return [b?.name, ...chain.map((l) => l.name)].filter(Boolean).join(" › ");
  };

  const sortKey = (p: CompPath, name: string) =>
    [p.area ? `${p.area.kind === "BUILDING" ? 0 : 1}${String(p.area.sort + 10000).padStart(6, "0")}${p.area.name}` : "9",
      p.floor ? String(p.floor.sort + 10000).padStart(6, "0") : "999999",
      p.room?.name ?? "", p.system?.name ?? "", p.type?.name ?? "", name].join("|");

  return { buildings, locations, bMap, lMap, pathOf, inArea, areaName, systemOf, sortKey };
}
export type Geometry = Awaited<ReturnType<typeof loadGeometry>>;
