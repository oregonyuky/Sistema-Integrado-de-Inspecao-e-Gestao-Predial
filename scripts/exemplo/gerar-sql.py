#!/usr/bin/env python3
"""
Converte a captura do cenário (scripts/exemplo/cenario.ts) num script SQL autônomo.

- Troca o id da organização e do administrador do banco de geração por valores do banco de destino.
- Cadastros compartilhados da organização (catálogo, manifestações, tipos de documento, critérios...)
  entram só se ainda não existirem; quando já existem, o script usa os do destino.
- Mantém a ordem exata das gravações feitas pelos serviços, então as regras do banco (gatilhos) valem.

Uso: python3 scripts/exemplo/gerar-sql.py captura.json saida.sql
"""
import json, re, sys, datetime

src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
ORG, ADMIN, SENHA = d["org"], d["admin"], d["password"]

# tabela -> colunas da chave natural (para achar o registro já existente no destino)
SHARED = {
    "catalog_items": ["organization_id", "code"],
    "inspection_criteria": ["type_id", "code"],
    "technical_classifications": ["organization_id", "code"],
    "manifestations": ["organization_id", "code"],
    "manifestation_classifications": None,  # tabela de ligação: só "se não existir"
    "option_items": ["organization_id", "list", "code"],
    "document_types": ["organization_id", "code"],
    "risk_methodologies": ["organization_id", "code"],
    "report_templates": ["organization_id", "code", "version"],
    "instruments": ["organization_id", "code"],
    "priority_criteria": "LEVEL",  # sem chave única: usa os do destino, se houver
}
shared_ids = set()


def q(s):
    return "'" + s.replace("'", "''") + "'"


def lit(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, list):
        return q("{" + ",".join('"' + str(x).replace("\\", "\\\\").replace('"', '\\"') + '"' for x in v) + "}")
    if isinstance(v, dict):
        if "$date" in v: return q(v["$date"])
        if "$bytes" in v: return "'\\x" + v["$bytes"] + "'::bytea"
        if "$num" in v: return v["$num"]
        return q(json.dumps(v, ensure_ascii=False))
    s = str(v)
    if s == ORG: return "(SELECT org FROM _ctx)"
    if s == ADMIN: return "(SELECT admin FROM _ctx)"
    if s in shared_ids: return f"(SELECT new FROM _map WHERE old = {q(s)})"
    return q(s)


def subst(text, values):
    return re.sub(r"\$(\d+)\b", lambda m: lit(values[int(m.group(1)) - 1]), text)


def split_tuples(s):
    """'(a,b), (c,d)' -> ['a,b', 'c,d'] respeitando parênteses."""
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(":
            depth += 1
            if depth == 1:
                cur = ""; continue
        elif ch == ")":
            depth -= 1
            if depth == 0:
                out.append(cur); continue
        if depth >= 1:
            cur += ch
    return out


def split_top(s):
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(": depth += 1
        elif ch == ")": depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip(): out.append(cur.strip())
    return out


lines = []
emit = lines.append
stats = {}
for st in d["statements"]:
    text = re.sub(r"\s+RETURNING\s+.*$", "", st["text"].strip(), flags=re.S).replace('"public".', "")
    vals = st["values"]
    m = re.match(r'(INSERT INTO|UPDATE|DELETE FROM)\s+"?([a-z_]+)"?', text)
    op, table = m.group(1), m.group(2)
    stats[table] = stats.get(table, 0) + 1
    if op == "INSERT INTO" and table in SHARED:
        mm = re.match(r'INSERT INTO "?[a-z_]+"? \((.*?)\) VALUES (.*)$', text, re.S)
        cols = [c.strip().strip('"') for c in mm.group(1).split(",")]
        for tup in split_tuples(mm.group(2)):
            exprs = split_top(tup)
            row = {c: e for c, e in zip(cols, exprs)}
            rendered = {c: subst(e, vals) for c, e in row.items()}
            old_id = vals[int(re.search(r"\$(\d+)", row["id"]).group(1)) - 1] if "id" in row else None
            key = SHARED[table]
            collist = ", ".join(f'"{c}"' for c in cols)
            vallist = ", ".join(rendered[c] for c in cols)
            if key == "LEVEL":
                emit(f'INSERT INTO "{table}" ({collist}) SELECT {vallist} WHERE NOT EXISTS (SELECT 1 FROM "{table}" WHERE organization_id = (SELECT org FROM _ctx) AND level = {rendered["level"]} AND builtin);')
                emit(f'INSERT INTO _map VALUES ({q(old_id)}, (SELECT id FROM "{table}" WHERE organization_id = (SELECT org FROM _ctx) AND level = {rendered["level"]} AND status = \'ACTIVE\' ORDER BY (id = {q(old_id)}) DESC, builtin DESC, sort_order LIMIT 1));')
            else:
                emit(f'INSERT INTO "{table}" ({collist}) VALUES ({vallist}) ON CONFLICT DO NOTHING;')
                if key and old_id:
                    cond = " AND ".join(f'"{k}" = {rendered[k]}' for k in key)
                    emit(f'INSERT INTO _map VALUES ({q(old_id)}, (SELECT id FROM "{table}" WHERE {cond}));')
            if old_id and key:
                shared_ids.add(old_id)
        continue
    emit(subst(text, vals) + ";")

header = f"""-- =====================================================================================
-- SIIGP — dados de exemplo (gerado em {datetime.date.today().isoformat()} a partir dos serviços do sistema)
-- =====================================================================================
--
-- O que entra (numa única transação: ou entra tudo, ou nada):
--   • 3 empreendimentos completos: Condomínio Residencial Jardim das Acácias (ACACIAS),
--     Edifício Paulista Corporate (CORPORATE) e Colégio Horizonte — Campus Taquaral (HORIZONTE);
--   • clientes, torres/blocos, pavimentos, ambientes, sistemas e 65 componentes;
--   • responsáveis, histórico, intervenções, anamnese, avaliação da manutenção e checklist documental;
--   • 4 inspeções (uma de 2025 concluída, três de 2026) com roteiro, vistoria por componente,
--     18 ocorrências com medições, análise, risco, prioridade validada, comunicações de risco imediato,
--     recomendações e diagnósticos (aprovados, em revisão e em rascunho);
--   • 2 planos de ação com ações pendentes, em andamento, bloqueada, atrasadas e concluídas com validação;
--   • plano de manutenção com 6 atividades e execuções; reforma da fachada com propostas, etapas e orçamento;
--   • laudo de 2025 emitido; publicações no portal do cliente, solicitação e mensagens; tarefas;
--   • usuários de exemplo (senha de todos: {SENHA}):
--       ricardo.almeida@exemplo.siigp   Engenheiro (responsável técnico)
--       patricia.nogueira@exemplo.siigp Revisora técnica
--       marcos.lima@exemplo.siigp       Inspetor
--       helena.martins@exemplo.siigp    Cliente (portal do Jardim das Acácias)
--       rodrigo.teixeira@exemplo.siigp  Cliente (portal do Paulista Corporate)
--     Troque ou desative esses usuários depois de testar.
--
-- Não entram fotos nem arquivos anexos: um script SQL não grava arquivos no disco do servidor.
--
-- Requisitos: banco com as migrações do sistema aplicadas e um administrador ativo (o primeiro deploy cria).
-- Se houver mais de uma organização, informe o "slug" dela na linha marcada abaixo.
-- Se já tiver rodado este script, ele para sem gravar nada.
--
-- Como rodar:
--   psql "postgresql://usuario:senha@host:porta/banco" -f dados-exemplo-siigp.sql
-- =====================================================================================

\\encoding UTF8
\\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';
BEGIN;
SET LOCAL TIME ZONE 'UTC';

CREATE TEMP TABLE _cfg (org_slug text) ON COMMIT DROP;
INSERT INTO _cfg VALUES ('');   -- <<< slug da organização ('' = a única organização ativa)

CREATE TEMP TABLE _ctx (org uuid, admin uuid) ON COMMIT DROP;
CREATE TEMP TABLE _map (old uuid PRIMARY KEY, new uuid NOT NULL) ON COMMIT DROP;

DO $$
DECLARE v_slug text := (SELECT org_slug FROM _cfg); v_org uuid; v_admin uuid; v_n int;
BEGIN
  IF coalesce(v_slug, '') = '' THEN
    SELECT count(*) INTO v_n FROM organizations WHERE status = 'ACTIVE';
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'Há % organizações ativas. Informe o slug na linha INSERT INTO _cfg: %', v_n, (SELECT string_agg(slug, ', ') FROM organizations WHERE status = 'ACTIVE');
    END IF;
    SELECT id INTO v_org FROM organizations WHERE status = 'ACTIVE';
  ELSE
    SELECT id INTO v_org FROM organizations WHERE slug = v_slug;
    IF v_org IS NULL THEN RAISE EXCEPTION 'Organização "%" não encontrada.', v_slug; END IF;
  END IF;
  SELECT id INTO v_admin FROM users WHERE organization_id = v_org AND role = 'ADMIN' AND status = 'ACTIVE' ORDER BY created_at LIMIT 1;
  IF v_admin IS NULL THEN RAISE EXCEPTION 'Nenhum administrador ativo na organização. Faça o primeiro deploy (que cria o administrador) antes.'; END IF;
  IF EXISTS (SELECT 1 FROM projects WHERE organization_id = v_org AND code IN ('ACACIAS', 'CORPORATE', 'HORIZONTE')) THEN
    RAISE EXCEPTION 'Os dados de exemplo já existem (ACACIAS, CORPORATE ou HORIZONTE). Nada foi gravado.';
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE email LIKE '%@exemplo.siigp') THEN
    RAISE EXCEPTION 'Já existem usuários @exemplo.siigp neste banco. Nada foi gravado.';
  END IF;
  INSERT INTO _ctx VALUES (v_org, v_admin);
END $$;

"""
footer = """
DO $$ BEGIN RAISE NOTICE 'Dados de exemplo gravados: ACACIAS, CORPORATE e HORIZONTE.'; END $$;
COMMIT;
"""
open(out, "w").write(header + "\n".join(lines) + "\n" + footer)
print(f"{len(lines)} comandos; tabelas: {len(stats)}")
