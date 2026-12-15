import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { readFile, removeFile, saveFile } from "@/server/storage";
import { addPhoto, getPhotoFile } from "@/server/services/component-tech";
import { createClient } from "@/server/services/clients";
import { createProject } from "@/server/services/projects";
import { createCatalogItem } from "@/server/services/catalog";
import { selectProjectSystem } from "@/server/services/project-systems";
import { createComponent } from "@/server/services/components";
import { clientPayload, makeOrg, projectPayload, resetData } from "./helpers";

/** Hospedagem sem disco permanente (Render gratuito): STORAGE_DRIVER=database guarda os arquivos no PostgreSQL. */
describe("Armazenamento de arquivos no banco (STORAGE_DRIVER=database)", () => {
  const before = process.env.STORAGE_DRIVER;
  beforeAll(async () => { await resetData(); process.env.STORAGE_DRIVER = "database"; });
  afterAll(() => { if (before === undefined) delete process.env.STORAGE_DRIVER; else process.env.STORAGE_DRIVER = before; });

  it("grava, lê e remove sem usar o disco", async () => {
    const data = Buffer.from("conteúdo de teste ✓");
    const key = await saveFile("00000000-0000-0000-0000-000000000001", "teste", data);
    const row = await db.storedFile.findUnique({ where: { key } });
    expect(row?.sizeBytes).toBe(data.length);
    expect((await readFile(key)).equals(data)).toBe(true);
    await removeFile(key);
    expect(await db.storedFile.count({ where: { key } })).toBe(0);
  });

  it("fotos de componentes funcionam de ponta a ponta", async () => {
    const org = await makeOrg("StorageDb");
    const client = await createClient(org.admin, clientPayload());
    const project = await createProject(org.admin, projectPayload(client.id));
    const sys = await createCatalogItem(org.admin, { kind: "SYSTEM", code: "EST", name: "Estrutural" });
    const typ = await createCatalogItem(org.admin, { kind: "TYPE", parentId: sys.id, code: "EST.PIL", name: "Pilares" });
    await selectProjectSystem(org.admin, project.id, { systemId: sys.id });
    const c = await createComponent(org.admin, project.id, { typeId: typ.id, name: "Pilar 01" });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
    const p = await addPhoto(org.editor, c.id, { name: "p.png", type: "image/png", data: png }, "Face norte");
    const photo = await db.componentPhoto.findUniqueOrThrow({ where: { id: p.id } });
    expect(await db.storedFile.count({ where: { key: photo.storageKey } })).toBe(1);
    expect((await getPhotoFile(org.viewer, p.id)).data.equals(png)).toBe(true);
  });

  it("o banco recusa tamanho divergente do conteúdo", async () => {
    await expect(db.storedFile.create({ data: { key: "x/y/z", data: new Uint8Array([1, 2, 3]), sizeBytes: 99 } })).rejects.toThrow();
  });
});
