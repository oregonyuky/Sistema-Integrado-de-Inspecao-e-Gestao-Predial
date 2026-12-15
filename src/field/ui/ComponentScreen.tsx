"use client";
import { useRef, useState } from "react";
import {
  answerProblems, conditionLabels, coverageLabels, recordProblems, transcriptLabels, occurrenceProblems, measurementProblems, intensityLabels, distributionLabels,
  type Condition, type Coverage, type CriterionDef, type Fields,
} from "@/lib/field";
import { newId } from "../db";
import { getPosition } from "../offline";
import { answerKey, type AudioE, type FieldStore, type PhotoE } from "../store";
import { Annotator, type Shape } from "./Annotator";
import { AutoText, Seg, dtl, fromLocalInput, toLocalInput, useBlobUrl } from "./bits";

type Rec = FieldStore["view"]["records"][number];
const covOpts = Object.entries(coverageLabels) as [Coverage, string][];
const condOpts = Object.entries(conditionLabels) as [Condition, string][];
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const QUANTITIES = ["Temperatura", "Umidade superficial", "Umidade relativa", "Abertura de fissura", "Espessura", "Comprimento", "Inclinação", "Resistência de isolamento", "Tensão elétrica", "Corrente elétrica", "Pressão", "Vazão", "Resistência de aterramento"];
const UNITS = ["°C", "%", "mm", "cm", "m", "m²", "°", "MΩ", "Ω", "V", "A", "bar", "kPa", "mca", "L/min"];

function useGeoPref() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem("siigp-geo") === "1"; } catch { return false; } });
  return [on, (v: boolean) => { setOn(v); try { localStorage.setItem("siigp-geo", v ? "1" : "0"); } catch { /* sem armazenamento */ } }] as const;
}

export function ComponentScreen({ s, rec, onNext, notify }: { s: FieldStore; rec: Rec; onNext: () => void; notify: (m: string) => void }) {
  const v = s.view; const ro = !s.writable;
  const f = rec.fields as Fields;
  const p = recordProblems(f);
  const setRec = (changes: Fields) => s.set("record", rec.id, changes).catch((e) => notify(e.message));
  const answers = new Map(v.answers.filter((a) => a.recordId === rec.id).map((a) => [a.key, a]));
  const occs = v.occurrences.filter((o) => o.recordId === rec.id && o.fields.status === "ACTIVE");
  const [geoOn, setGeoOn] = useGeoPref();
  const answered = rec.criteria.filter((c) => { const a = answers.get(answerKey(rec.id, c))?.fields; return a && (a.notApplicable === true || (a.value !== null && a.value !== "")); }).length;

  return (
    <>
      <div className="fld-card">
        <div className="fld-crumbs" style={{ color: "var(--ink-3)" }}>{[rec.path.area?.name, rec.path.floor?.name, rec.path.room?.name, rec.path.system?.name].filter(Boolean).join(" › ")}</div>
        <h2 style={{ margin: "4px 0 2px", fontSize: "1.15rem" }}>{rec.name}</h2>
        <div className="sub mono">{rec.publicCode}{rec.tag ? ` · plaqueta ${rec.tag}` : ""} · {rec.path.type}</div>
        {rec.updatedBy && <div className="who" style={{ marginTop: 4 }}>Última alteração: {rec.updatedBy} em {dtl(rec.updatedAt)}</div>}
      </div>

      <section className="fld-card" aria-labelledby="h-cov">
        <h2 id="h-cov">Cobertura da vistoria</h2>
        <Seg label="Cobertura" options={covOpts} value={f.coverage as Coverage} disabled={ro} onChange={(x) => setRec({ coverage: x })} />
        {rec.fromAccessLimitation && f.coverage === "INACCESSIBLE" && <p className="hint">Marcado pelo local não acessado.</p>}
        {(f.coverage === "INACCESSIBLE" || f.coverage === "NOT_APPLICABLE") &&
          <AutoText area label={f.coverage === "INACCESSIBLE" ? "Por que não foi possível vistoriar" : "Por que não se aplica"} value={str(f.coverageJustification)} disabled={ro} error={p.coverageJustification} onCommit={(x) => setRec({ coverageJustification: x })} />}
        {f.coverage === "PARTIAL" && <>
          <AutoText area label="Partes avaliadas" value={str(f.evaluatedParts)} disabled={ro} error={p.evaluatedParts} onCommit={(x) => setRec({ evaluatedParts: x })} />
          <AutoText area label="Não avaliado e por quê (limitação)" value={str(f.coverageLimitations)} disabled={ro} error={p.coverageLimitations} onCommit={(x) => setRec({ coverageLimitations: x })} />
        </>}
        {Object.keys(p).length > 0 && <p className="err" role="status">Guardado como rascunho no aparelho. Complete o campo destacado para enviar.</p>}
      </section>

      <section className="fld-card" aria-labelledby="h-cond">
        <h2 id="h-cond">Condição observada</h2>
        <p className="hint" style={{ marginTop: -6 }}>Independe da cobertura: registre o que foi visto, mesmo em vistoria parcial.</p>
        <Seg label="Condição" className="cond" options={condOpts} value={f.condition as Condition | null} disabled={ro} onChange={(x) => setRec({ condition: f.condition === x ? null : x })} />
        <AutoText area label="Observações da condição" value={str(f.conditionNotes)} disabled={ro} onCommit={(x) => setRec({ conditionNotes: x })} />
      </section>

      <section className="fld-card" aria-labelledby="h-ck">
        <h2 id="h-ck">Checklist <span className="muted" style={{ fontWeight: 400 }}>({answered} de {rec.criteria.length})</span></h2>
        {!rec.criteria.length ? <p className="muted">Nenhum critério definido para este tipo de componente.</p> :
          rec.criteria.map((c) => <Criterion key={c.key} s={s} rec={rec} c={c} a={answers.get(answerKey(rec.id, c))?.fields} ro={ro} notify={notify} />)}
      </section>

      <Occurrences s={s} rec={rec} ro={ro} notify={notify} geoOn={geoOn} />
      <Photos s={s} rec={rec} occs={occs} ro={ro} notify={notify} geoOn={geoOn} setGeoOn={setGeoOn} />
      <Measurements s={s} rec={rec} occs={occs} ro={ro} notify={notify} geoOn={geoOn} />
      <Audios s={s} rec={rec} occs={occs} ro={ro} notify={notify} />

      <div className="fld-actions"><button type="button" className="btn btn-primary" onClick={onNext}>Próximo pendente do roteiro →</button></div>
    </>
  );
}

function Criterion({ s, rec, c, a, ro, notify }: { s: FieldStore; rec: Rec; c: CriterionDef; a: Fields | undefined; ro: boolean; notify: (m: string) => void }) {
  const f: Fields = a ?? { value: null, notApplicable: false, naJustification: null, notes: null };
  const p = answerProblems(c, f);
  const [showNotes, setShowNotes] = useState(!!f.notes);
  const set = (changes: Fields) => s.set("answer", "", changes, { recordId: rec.id, criterionId: c.kind === "TYPE" ? c.id : null, ownCriterionId: c.kind === "OWN" ? c.id : null }).catch((e) => notify(e.message));
  const na = f.notApplicable === true;
  const dis = ro || na;
  return (
    <div className="crit">
      <div><span className="lbl">{c.label}</span>{c.required && <span className="req" aria-label="obrigatório">*</span>}{c.kind === "OWN" && <span className="badge badge-plain" style={{ marginLeft: 6 }}>só deste componente</span>}</div>
      {c.description && <div className="hint">{c.description}</div>}
      {c.responseType === "PASS_FAIL" && <Seg label={c.label} options={[["PASS", "Conforme"], ["FAIL", "Não conforme"]]} value={f.value as "PASS" | "FAIL" | null} disabled={dis} onChange={(x) => set({ value: f.value === x ? null : x })} />}
      {c.responseType === "YES_NO" && <Seg label={c.label} options={[["true", "Sim"], ["false", "Não"]]} value={f.value === null || f.value === undefined ? null : f.value ? "true" : "false"} disabled={dis} onChange={(x) => set({ value: String(f.value) === x ? null : x === "true" })} />}
      {c.responseType === "SINGLE_CHOICE" && <Seg label={c.label} options={c.options.map((o) => [o, o] as [string, string])} value={f.value as string | null} disabled={dis} onChange={(x) => set({ value: f.value === x ? null : x })} />}
      {c.responseType === "NUMBER" && <AutoText label={`Valor${c.unit ? ` (${c.unit})` : ""}`} inputMode="decimal" value={str(f.value).replace(".", ",")} disabled={dis} error={p.value}
        hint={c.minValue !== null || c.maxValue !== null ? `Faixa: ${c.minValue ?? "…"} a ${c.maxValue ?? "…"}` : undefined}
        onCommit={(x) => { const n = Number(x.replace(",", ".")); set({ value: x.trim() === "" ? null : Number.isFinite(n) ? n : x }); }} />}
      {c.responseType === "TEXT" && <AutoText area label="Resposta" value={str(f.value)} disabled={dis} error={p.value} onCommit={(x) => set({ value: x || null })} />}
      <label className="checkline"><input type="checkbox" checked={na} disabled={ro} onChange={(e) => set(e.target.checked ? { notApplicable: true, value: null } : { notApplicable: false, naJustification: null })} /> Não se aplica</label>
      {na && <AutoText area label="Justificativa (não se aplica)" value={str(f.naJustification)} disabled={ro} error={p.naJustification} onCommit={(x) => set({ naJustification: x })} />}
      {showNotes ? <AutoText area label="Observação" value={str(f.notes)} disabled={ro} onCommit={(x) => set({ notes: x || null })} />
        : !ro && <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => setShowNotes(true)}>+ observação</button>}
    </div>
  );
}

/** RF-058: extensão, intensidade e distribuição (quando aplicáveis). */
function Characterization({ f, ro, set, errors = {}, open }: { f: Fields; ro: boolean; set: (ch: Fields) => Promise<unknown> | void; errors?: Record<string, string>; open?: boolean }) {
  const p = { ...occurrenceProblems({ ...f, title: "x" }), ...errors };
  const filled = [f.extentValue, f.extentDescription, f.intensity, f.distribution].some((x) => x !== null && x !== undefined && x !== "");
  return (
    <details open={open || filled} style={{ border: "1px solid var(--rule-2)", borderRadius: 6, padding: "6px 10px" }}>
      <summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 32 }}>Caracterização{filled ? "" : " (extensão, intensidade, distribuição)"}</summary>
      <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
          <AutoText label="Extensão" inputMode="decimal" value={str(f.extentValue).replace(".", ",")} disabled={ro} error={p.extentValue}
            onCommit={(x) => { const n = Number(x.replace(",", ".")); void set({ extentValue: x.trim() === "" ? null : Number.isFinite(n) ? n : x }); }} />
          <AutoText label="Unidade" value={str(f.extentUnit)} disabled={ro} error={p.extentUnit} placeholder="m, m², un" onCommit={(x) => set({ extentUnit: x || null })} />
        </div>
        <AutoText label="Extensão (descrição)" value={str(f.extentDescription)} disabled={ro} placeholder="Ex.: 3 fissuras paralelas de 0,8 m" onCommit={(x) => set({ extentDescription: x || null })} />
        <div className="lbl">Intensidade</div>
        <Seg label="Intensidade" options={Object.entries(intensityLabels) as [string, string][]} value={f.intensity as string | null} disabled={ro} onChange={(x) => set({ intensity: f.intensity === x ? null : x })} />
        <div className="lbl">Distribuição</div>
        <Seg label="Distribuição" options={Object.entries(distributionLabels) as [string, string][]} value={f.distribution as string | null} disabled={ro} onChange={(x) => set({ distribution: f.distribution === x ? null : x })} />
      </div>
    </details>
  );
}

async function maybeGeo(on: boolean) {
  if (!on) return {};
  try { return await getPosition(); } catch { return {}; }
}

function Occurrences({ s, rec, ro, notify, geoOn }: { s: FieldStore; rec: Rec; ro: boolean; notify: (m: string) => void; geoOn: boolean }) {
  const list = s.view.occurrences.filter((o) => o.recordId === rec.id && o.fields.status === "ACTIVE");
  const [adding, setAdding] = useState(false);
  const [d, setD] = useState<Fields>({});
  const [err, setErr] = useState<Record<string, string>>({});
  const mans = s.view.manifestations;
  async function add() {
    const pr = occurrenceProblems(d); setErr(pr); if (Object.keys(pr).length) return;
    const geo = d.latitude ? {} : await maybeGeo(geoOn);
    await s.set("occurrence", newId(), { ...d, ...geo }, { recordId: rec.id }).catch((e) => notify(e.message));
    setD({}); setAdding(false);
  }
  async function locate(set: (g: Fields) => void) {
    try { set(await getPosition()); } catch (e) { notify((e as Error).message); }
  }
  return (
    <section className="fld-card" aria-labelledby="h-occ">
      <h2 id="h-occ">Ocorrências ({list.length})</h2>
      <ul className="fld-list">{list.map((o) => (
        <li key={o.id} className="fld-card" style={{ padding: 10 }}>
          {(o as { publicCode?: string }).publicCode && <div className="sub mono">{(o as { publicCode?: string }).publicCode}</div>}
          <AutoText label="Título" value={str(o.fields.title)} disabled={ro} onCommit={(x) => x.trim() ? s.set("occurrence", o.id, { title: x }) : notify("O título não pode ficar vazio.")} />
          <div className="field"><label className="lbl" htmlFor={`m-${o.id}`}>Manifestação</label>
            <select id={`m-${o.id}`} className="input" disabled={ro} value={str(o.fields.manifestationId)} onChange={(e) => s.set("occurrence", o.id, { manifestationId: e.target.value || null })}>
              <option value="">Não classificada</option>{mans.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          {!o.fields.manifestationId && <AutoText label="Ou descreva a manifestação" value={str(o.fields.manifestationText)} disabled={ro} onCommit={(x) => s.set("occurrence", o.id, { manifestationText: x || null })} />}
          <AutoText label="Onde no componente" value={str(o.fields.locationDetail)} disabled={ro} onCommit={(x) => s.set("occurrence", o.id, { locationDetail: x || null })} />
          <AutoText area label="Descrição" value={str(o.fields.description)} disabled={ro} onCommit={(x) => s.set("occurrence", o.id, { description: x || null })} />
          <Characterization f={o.fields} ro={ro} set={(ch) => s.set("occurrence", o.id, ch)} />
          <div className="fld-actions" style={{ alignItems: "center" }}>
            {o.fields.latitude !== null && o.fields.latitude !== undefined ? <span className="sub">GPS {Number(o.fields.latitude).toFixed(5)}, {Number(o.fields.longitude).toFixed(5)}</span>
              : !ro && <button type="button" className="btn btn-sm" onClick={() => locate((g) => s.set("occurrence", o.id, g))}>Registrar localização</button>}
            {!ro && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { if (window.confirm("Remover esta ocorrência? Ela fica guardada como removida.")) void s.set("occurrence", o.id, { status: "INACTIVE" }); }}>Remover</button>}
            {(o as { local?: boolean }).local && <span className="pend">não enviada</span>}
          </div>
          <div className="who">Registrada por {o.createdBy ?? "—"} em {dtl(o.createdAt)}</div>
        </li>))}</ul>
      {!ro && (adding ? (
        <div className="fld-card" style={{ padding: 10, marginTop: 8, display: "grid", gap: 8 }}>
          <AutoText label="Título (obrigatório)" value={str(d.title)} error={err.title} placeholder="Ex.: Corrosão na base" onCommit={(x) => setD((o) => ({ ...o, title: x }))} />
          <div className="field"><label className="lbl" htmlFor="new-man">Manifestação</label>
            <select id="new-man" className="input" value={str(d.manifestationId)} onChange={(e) => setD((o) => ({ ...o, manifestationId: e.target.value || null }))}>
              <option value="">Não classificada</option>{mans.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          {!d.manifestationId && <AutoText label="Ou descreva a manifestação" value={str(d.manifestationText)} onCommit={(x) => setD((o) => ({ ...o, manifestationText: x }))} />}
          <AutoText label="Onde no componente" value={str(d.locationDetail)} onCommit={(x) => setD((o) => ({ ...o, locationDetail: x }))} />
          <AutoText area label="Descrição" value={str(d.description)} onCommit={(x) => setD((o) => ({ ...o, description: x }))} />
          <Characterization f={d} ro={false} errors={err} set={async (ch) => setD((o) => ({ ...o, ...ch }))} open />
          <div className="fld-actions">
            <button type="button" className="btn btn-sm" onClick={() => locate((g) => setD((o) => ({ ...o, ...g })))}>{d.latitude ? `GPS ok (±${d.gpsAccuracyM} m)` : "Registrar localização"}</button>
            <button type="button" className="btn btn-primary" onClick={add}>Adicionar ocorrência</button>
            <button type="button" className="btn btn-quiet" onClick={() => { setAdding(false); setD({}); setErr({}); }}>Cancelar</button>
          </div>
        </div>) : <div className="fld-actions" style={{ marginTop: 8 }}><button type="button" className="btn" onClick={() => setAdding(true)}>+ Nova ocorrência</button></div>)}
    </section>
  );
}

function Thumb({ p, onOpen }: { p: PhotoE; onOpen: () => void }) {
  const ann = useBlobUrl(p.annotationLocalId, p.annotationUrl);
  const orig = useBlobUrl(p.id, p.url || null);
  const src = ann ?? orig;
  return (
    <button type="button" onClick={onOpen} aria-label={`Abrir foto ${p.fields.caption ?? ""}`}>
      {src ? <img src={src} alt={str(p.fields.caption) || "Foto"} /> : <div style={{ aspectRatio: "1", display: "grid", placeItems: "center", fontSize: "0.7rem", padding: 4 }}>Disponível com conexão</div>}
      {(p.annotationLocalId || p.annotationUrl) && <span className="tag">anotada</span>}
    </button>
  );
}

function Photos({ s, rec, occs, ro, notify, geoOn, setGeoOn }: { s: FieldStore; rec: Rec; occs: FieldStore["view"]["occurrences"]; ro: boolean; notify: (m: string) => void; geoOn: boolean; setGeoOn: (v: boolean) => void }) {
  const list = (s.view.photos as PhotoE[]).filter((p) => p.recordId === rec.id && p.fields.status === "ACTIVE");
  const input = useRef<HTMLInputElement>(null);
  const [occ, setOcc] = useState("");
  const [open, setOpen] = useState<PhotoE | null>(null);
  const [annot, setAnnot] = useState(false);
  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const geo = await maybeGeo(geoOn);
    for (const file of Array.from(files)) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { notify(`"${file.name}" não é JPG, PNG ou WEBP.`); continue; }
      if (file.size > 15 * 1024 * 1024) { notify(`"${file.name}" passa de 15 MB.`); continue; }
      await s.addFile({ kind: "photo.add", id: newId(), recordId: rec.id, occurrenceId: occ || null, fileName: file.name || "foto.jpg", mimeType: file.type, ...geo }, file).catch((e) => notify(e.message));
    }
    if (input.current) input.current.value = "";
  }
  const openP = open ? (s.view.photos as PhotoE[]).find((p) => p.id === open.id) ?? open : null;
  return (
    <section className="fld-card" aria-labelledby="h-ph">
      <h2 id="h-ph">Fotos ({list.length})</h2>
      <div className="thumbs">{list.map((p) => <Thumb key={p.id} p={p} onOpen={() => setOpen(p)} />)}</div>
      {!ro && <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
        {occs.length > 0 && <div className="field"><label className="lbl" htmlFor="ph-occ">Vincular a ocorrência</label>
          <select id="ph-occ" className="input" value={occ} onChange={(e) => setOcc(e.target.value)}><option value="">Só ao componente</option>{occs.map((o) => <option key={o.id} value={o.id}>{str(o.fields.title)}</option>)}</select></div>}
        <label className="checkline"><input type="checkbox" checked={geoOn} onChange={(e) => setGeoOn(e.target.checked)} /> Registrar a localização (GPS) nas fotos e ocorrências</label>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple hidden onChange={(e) => onFiles(e.target.files)} aria-label="Tirar ou escolher foto" />
        <div className="fld-actions"><button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>Tirar foto</button></div>
      </div>}
      {openP && !annot && <PhotoViewer s={s} p={openP} occs={occs} ro={ro} onClose={() => setOpen(null)} onAnnotate={() => setAnnot(true)} />}
      {openP && annot && <AnnotateFor s={s} p={openP} notify={notify} onDone={() => setAnnot(false)} />}
    </section>
  );
}

function AnnotateFor({ s, p, notify, onDone }: { s: FieldStore; p: PhotoE; notify: (m: string) => void; onDone: () => void }) {
  const src = useBlobUrl(p.id, p.url || null);
  if (!src) return <div className="overlay"><p style={{ padding: 20 }}>A foto original não está no aparelho. Conecte-se para anotá-la. <button className="btn" onClick={onDone}>Voltar</button></p></div>;
  return <Annotator src={src} onCancel={onDone} onSave={async (blob: Blob, shapes: Shape[]) => {
    await s.addFile({ kind: "annotation.add", id: newId(), photoId: p.id, fileName: "anotada.jpg", mimeType: "image/jpeg", shapes }, blob).catch((e) => notify(e.message));
    onDone();
  }} />;
}

function PhotoViewer({ s, p, occs, ro, onClose, onAnnotate }: { s: FieldStore; p: PhotoE; occs: FieldStore["view"]["occurrences"]; ro: boolean; onClose: () => void; onAnnotate: () => void }) {
  const ann = useBlobUrl(p.annotationLocalId, p.annotationUrl);
  const orig = useBlobUrl(p.id, p.url || null);
  const [showOrig, setShowOrig] = useState(false);
  const src = showOrig ? orig : ann ?? orig;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Foto">
      <div className="bar"><button type="button" onClick={onClose}>← Voltar</button>
        {ann && <button type="button" aria-pressed={!showOrig} onClick={() => setShowOrig(false)}>Anotada</button>}
        {ann && <button type="button" aria-pressed={showOrig} onClick={() => setShowOrig(true)}>Original</button>}
        {!ro && <button type="button" onClick={onAnnotate}>{ann ? "Nova anotação" : "Anotar"}</button>}
        {!ro && <button type="button" onClick={() => { if (window.confirm("Remover esta foto? Ela fica guardada como removida.")) { void s.set("photo", p.id, { status: "INACTIVE" }); onClose(); } }}>Remover</button>}
      </div>
      <div className="stage">{src ? <img src={src} alt={str(p.fields.caption) || "Foto"} /> : <p>Disponível com conexão.</p>}</div>
      <div className="bar" style={{ background: "#fafaf8", color: "var(--ink)", display: "grid", gap: 6 }}>
        <AutoText label="Legenda" value={str(p.fields.caption)} disabled={ro} maxLength={500} onCommit={(x) => s.set("photo", p.id, { caption: x || null })} />
        {occs.length > 0 && <select className="input" aria-label="Ocorrência" disabled={ro} value={str(p.fields.occurrenceId)} onChange={(e) => s.set("photo", p.id, { occurrenceId: e.target.value || null })}>
          <option value="">Só ao componente</option>{occs.map((o) => <option key={o.id} value={o.id}>{str(o.fields.title)}</option>)}</select>}
        <span className="who">Foto de {p.createdBy ?? "—"} em {dtl(p.createdAt)}{p.latitude ? ` · GPS ${p.latitude.toFixed(5)}, ${p.longitude?.toFixed(5)}` : ""}</span>
      </div>
    </div>
  );
}

function Measurements({ s, rec, occs, ro, notify, geoOn }: { s: FieldStore; rec: Rec; occs: FieldStore["view"]["occurrences"]; ro: boolean; notify: (m: string) => void; geoOn: boolean }) {
  const list = s.view.measurements.filter((m) => m.recordId === rec.id && m.fields.status === "ACTIVE");
  const ins = s.view.instruments;
  const blank = (): Fields => ({ measuredAt: new Date().toISOString(), instrumentId: "", occurrenceId: "" });
  const [d, setD] = useState<Fields | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const upd = (k: string) => (x: string) => setD((o) => ({ ...o!, [k]: x }));
  async function add() {
    if (!d) return;
    const val = Number(String(d.value ?? "").replace(",", "."));
    const f = { ...d, value: Number.isFinite(val) && String(d.value ?? "").trim() !== "" ? val : d.value, instrumentId: d.instrumentId || null, occurrenceId: d.occurrenceId || null };
    const pr = measurementProblems(f); setErr(pr); if (Object.keys(pr).length) return;
    const geo = await maybeGeo(geoOn);
    await s.set("measurement", newId(), { ...f, ...geo }, { recordId: rec.id }).catch((e) => notify(e.message));
    setD(null);
  }
  const insName = (id: unknown) => ins.find((i) => i.id === id);
  return (
    <section className="fld-card" aria-labelledby="h-me">
      <h2 id="h-me">Medidas ({list.length})</h2>
      <ul className="fld-list">{list.map((m) => { const i = insName(m.fields.instrumentId); return (
        <li key={m.id} style={{ borderTop: "1px solid var(--rule-2)", paddingTop: 8 }}>
          <b>{str(m.fields.quantity)}: {str(m.fields.value).replace(".", ",")} {str(m.fields.unit)}</b>{(m as { local?: boolean }).local && <span className="pend">não enviada</span>}
          <div className="sub">{str(m.fields.method)} · {str(m.fields.locationDetail)}{i ? ` · ${i.code} ${i.name}` : ""} · {dtl(str(m.fields.measuredAt))}</div>
          {!ro && <button type="button" className="linkbtn" onClick={() => { if (window.confirm("Remover esta medida?")) void s.set("measurement", m.id, { status: "INACTIVE" }); }}>Remover</button>}
        </li>); })}</ul>
      {!ro && (d ? (
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <datalist id="dl-q">{QUANTITIES.map((q) => <option key={q} value={q} />)}</datalist><datalist id="dl-u">{UNITS.map((q) => <option key={q} value={q} />)}</datalist>
          <div className="field"><label className="lbl" htmlFor="me-q">O que foi medido</label><input id="me-q" className="input" list="dl-q" value={str(d.quantity)} aria-invalid={!!err.quantity || undefined} onChange={(e) => upd("quantity")(e.target.value)} />{err.quantity && <span className="err">{err.quantity}</span>}</div>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
            <div className="field"><label className="lbl" htmlFor="me-v">Valor</label><input id="me-v" className="input" inputMode="decimal" value={str(d.value)} aria-invalid={!!err.value || undefined} onChange={(e) => upd("value")(e.target.value)} />{err.value && <span className="err">{err.value}</span>}</div>
            <div className="field"><label className="lbl" htmlFor="me-u">Unidade</label><input id="me-u" className="input" list="dl-u" value={str(d.unit)} aria-invalid={!!err.unit || undefined} onChange={(e) => upd("unit")(e.target.value)} />{err.unit && <span className="err">{err.unit}</span>}</div>
          </div>
          <div className="field"><label className="lbl" htmlFor="me-m">Método</label><input id="me-m" className="input" placeholder="Ex.: termografia, medidor de umidade por contato" value={str(d.method)} aria-invalid={!!err.method || undefined} onChange={(e) => upd("method")(e.target.value)} />{err.method && <span className="err">{err.method}</span>}</div>
          <div className="field"><label className="lbl" htmlFor="me-l">Onde foi medido</label><input id="me-l" className="input" placeholder="Ex.: barramento da fase R" value={str(d.locationDetail)} aria-invalid={!!err.locationDetail || undefined} onChange={(e) => upd("locationDetail")(e.target.value)} />{err.locationDetail && <span className="err">{err.locationDetail}</span>}</div>
          <div className="field"><label className="lbl" htmlFor="me-i">Instrumento</label>
            <select id="me-i" className="input" value={str(d.instrumentId)} onChange={(e) => upd("instrumentId")(e.target.value)}><option value="">Não informado</option>{ins.map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}{i.calibrationExpired ? " (calibração vencida)" : ""}</option>)}</select>
            {insName(d.instrumentId)?.calibrationExpired && <span className="err">Atenção: calibração vencida em {insName(d.instrumentId)?.calibrationDueOn}.</span>}</div>
          {occs.length > 0 && <div className="field"><label className="lbl" htmlFor="me-o">Ocorrência</label><select id="me-o" className="input" value={str(d.occurrenceId)} onChange={(e) => upd("occurrenceId")(e.target.value)}><option value="">Nenhuma</option>{occs.map((o) => <option key={o.id} value={o.id}>{str(o.fields.title)}</option>)}</select></div>}
          <div className="field"><label className="lbl" htmlFor="me-t">Data e hora</label><input id="me-t" type="datetime-local" className="input" value={toLocalInput(str(d.measuredAt) || new Date().toISOString())} onChange={(e) => upd("measuredAt")(fromLocalInput(e.target.value))} /></div>
          <div className="field"><label className="lbl" htmlFor="me-n">Observação</label><input id="me-n" className="input" value={str(d.notes)} onChange={(e) => upd("notes")(e.target.value)} /></div>
          <div className="fld-actions"><button type="button" className="btn btn-primary" onClick={add}>Adicionar medida</button><button type="button" className="btn btn-quiet" onClick={() => { setD(null); setErr({}); }}>Cancelar</button></div>
        </div>) : <div className="fld-actions" style={{ marginTop: 8 }}><button type="button" className="btn" onClick={() => setD(blank())}>+ Nova medida</button></div>)}
    </section>
  );
}

function AudioItem({ s, a, ro }: { s: FieldStore; a: AudioE; ro: boolean }) {
  const url = useBlobUrl(a.id, a.url || null);
  const st = a.fields.transcriptStatus as keyof typeof transcriptLabels;
  return (
    <li style={{ borderTop: "1px solid var(--rule-2)", paddingTop: 8, display: "grid", gap: 6 }}>
      {url ? <audio controls src={url} style={{ width: "100%" }} /> : <span className="muted">Áudio disponível com conexão.</span>}
      <div className="sub">{a.durationSec ? `${Math.round(a.durationSec)} s · ` : ""}{a.createdBy} em {dtl(a.createdAt)} · <span className={`badge ${st === "REVIEWED" ? "badge-ok" : st === "DRAFT" ? "badge-warn" : "badge-plain"}`}>{transcriptLabels[st]}</span>{a.local && <span className="pend">não enviado</span>}</div>
      <AutoText area label="Transcrição (digite ou corrija)" value={str(a.fields.transcript)} disabled={ro} onCommit={(x) => s.set("audio", a.id, x ? { transcript: x, ...(st === "NONE" ? { transcriptStatus: "DRAFT" } : {}) } : { transcript: null, transcriptStatus: "NONE" })} />
      {!ro && <div className="fld-actions">
        {st !== "REVIEWED" && !!a.fields.transcript && <button type="button" className="btn btn-sm" onClick={() => s.set("audio", a.id, { transcriptStatus: "REVIEWED" })}>Marcar transcrição como revisada</button>}
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => { if (window.confirm("Remover este áudio?")) void s.set("audio", a.id, { status: "INACTIVE" }); }}>Remover</button>
      </div>}
    </li>
  );
}

function Audios({ s, rec, occs, ro, notify }: { s: FieldStore; rec: Rec; occs: FieldStore["view"]["occurrences"]; ro: boolean; notify: (m: string) => void }) {
  const list = (s.view.audios as AudioE[]).filter((a) => a.recordId === rec.id && a.fields.status === "ACTIVE");
  const [rec_, setRec] = useState<{ mr: MediaRecorder; start: number } | null>(null);
  const [occ, setOcc] = useState("");
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return notify("Este navegador não grava áudio (exige HTTPS).");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = []; const t0 = Date.now();
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = (mr.mimeType || type || "audio/webm").split(";")[0];
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        await s.addFile({ kind: "audio.add", id: newId(), recordId: rec.id, occurrenceId: occ || null, fileName: `observacao.${ext}`, mimeType: mime, durationSec: Math.round((Date.now() - t0) / 100) / 10 }, blob).catch((e) => notify(e.message));
      };
      mr.start();
      setRec({ mr, start: t0 });
    } catch { notify("Microfone não autorizado."); }
  }
  return (
    <section className="fld-card" aria-labelledby="h-au">
      <h2 id="h-au">Áudio ({list.length})</h2>
      <p className="hint" style={{ marginTop: -6 }}>Grave a observação e digite ou corrija a transcrição depois. Não há transcrição automática.</p>
      <ul className="fld-list">{list.map((a) => <AudioItem key={a.id} s={s} a={a} ro={ro} />)}</ul>
      {!ro && <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
        {occs.length > 0 && !rec_ && <select className="input" aria-label="Vincular a ocorrência" value={occ} onChange={(e) => setOcc(e.target.value)}><option value="">Só ao componente</option>{occs.map((o) => <option key={o.id} value={o.id}>{str(o.fields.title)}</option>)}</select>}
        <div className="fld-actions">{rec_ ? <button type="button" className="btn btn-primary" onClick={() => { rec_.mr.stop(); setRec(null); }}><span className="recdot" aria-hidden /> Parar gravação</button>
          : <button type="button" className="btn" onClick={start}>Gravar observação</button>}</div>
      </div>}
    </section>
  );
}
