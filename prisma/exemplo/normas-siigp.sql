-- =====================================================================================
-- SIIGP — biblioteca de normas (normas, edições, seções e vínculos com o catálogo)
-- =====================================================================================
--
-- O que entra (numa única transação: ou entra tudo, ou nada):
--   • 26 normas e documentos legais usados em inspeção, manutenção e reforma predial
--     (ABNT NBR, NR do Ministério do Trabalho e a Lei do PMOC);
--   • as edições de cada uma, com a edição vigente marcada (conferida em dez/2026);
--   • seções: uma seção "Geral" por edição (a norma inteira) e, nas normas divididas
--     em partes (NBR 15575, NBR 5419, NBR 16858), uma seção por parte;
--   • vínculos dessas seções com os tipos do catálogo padrão (ELE, HID, INC, SPDA, ...),
--     só para os códigos que existirem na sua organização.
--
-- Não entram os números de itens internos das normas (ex.: 5.2.1): o texto das normas
-- ABNT é pago e protegido, e números inventados seriam pior que nenhum. Cadastre as
-- seções detalhadas pela tela do catálogo, a partir do seu exemplar da norma.
--
-- Pode rodar mais de uma vez: o que já existe (mesmo código, edição ou seção) é mantido
-- como está, e só o que falta é inserido.
--
-- Requisitos: banco com as migrações do sistema aplicadas e um administrador ativo.
-- Se houver mais de uma organização, informe o "slug" dela na linha marcada abaixo.
--
-- Como rodar:
--   psql "postgresql://usuario:senha@host:porta/banco" -f normas-siigp.sql
--   (ou, dentro do psql:  \i caminho/normas-siigp.sql)
-- =====================================================================================

\encoding UTF8
\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';
BEGIN;

CREATE TEMP TABLE _cfg (org_slug text) ON COMMIT DROP;
INSERT INTO _cfg VALUES ('');   -- <<< slug da organização ('' = a única organização ativa)

CREATE TEMP TABLE _ctx (org uuid, admin uuid) ON COMMIT DROP;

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
  INSERT INTO _ctx VALUES (v_org, v_admin);
END $$;

-- ---------------------------------------------------------------- normas
CREATE TEMP TABLE _n (code text PRIMARY KEY, title text, issuer text, description text) ON COMMIT DROP;
INSERT INTO _n VALUES
 ('ABNT NBR 16747', 'Inspeção predial — Diretrizes, conceitos, terminologia e procedimento', 'ABNT',
  'Define a inspeção predial como avaliação global, predominantemente sensorial, do estado de conservação e funcionamento da edificação, as etapas mínimas e o conteúdo do laudo.'),
 ('ABNT NBR 5674', 'Manutenção de edificações — Requisitos para o sistema de gestão de manutenção', 'ABNT',
  'Requisitos para organizar a gestão da manutenção: programa, planejamento, registros e responsabilidades.'),
 ('ABNT NBR 14037', 'Diretrizes para elaboração de manuais de uso, operação e manutenção das edificações — Requisitos para elaboração e apresentação dos conteúdos', 'ABNT',
  'Conteúdo mínimo do manual entregue ao proprietário e ao condomínio.'),
 ('ABNT NBR 16280', 'Reforma em edificações — Sistema de gestão de reformas — Requisitos', 'ABNT',
  'Plano de reforma, responsabilidades do proprietário, do responsável técnico e do síndico/gestor, e preservação dos sistemas de segurança durante a obra.'),
 ('ABNT NBR 17170', 'Edificações — Garantias — Prazos recomendados e diretrizes', 'ABNT',
  'Prazos de garantia recomendados por sistema; assumiu o tema de garantias antes tratado na NBR 15575.'),
 ('ABNT NBR 13752', 'Perícias de engenharia na construção civil', 'ABNT',
  'Procedimentos para perícias e laudos periciais de engenharia na construção civil.'),
 ('ABNT NBR 15575', 'Edificações habitacionais — Desempenho', 'ABNT',
  'Norma de desempenho, em seis partes: requisitos gerais, estrutura, pisos, vedações verticais, coberturas e sistemas hidrossanitários.'),
 ('ABNT NBR 6118', 'Projeto de estruturas de concreto', 'ABNT',
  'Requisitos de projeto de estruturas de concreto simples, armado e protendido, incluindo durabilidade.'),
 ('ABNT NBR 9575', 'Impermeabilização — Seleção e projeto', 'ABNT',
  'Requisitos para seleção e projeto de sistemas de impermeabilização.'),
 ('ABNT NBR 13755', 'Revestimentos cerâmicos de fachadas e paredes externas com utilização de argamassa colante — Projeto, execução, inspeção e aceitação — Procedimento', 'ABNT',
  'Projeto, execução e inspeção de revestimento cerâmico de fachada.'),
 ('ABNT NBR 9050', 'Acessibilidade a edificações, mobiliário, espaços e equipamentos urbanos', 'ABNT',
  'Critérios de acessibilidade para edificações e espaços urbanos.'),
 ('ABNT NBR 5410', 'Instalações elétricas de baixa tensão', 'ABNT',
  'Requisitos para instalações elétricas de baixa tensão (até 1 000 V CA / 1 500 V CC). Revisão em andamento em 2026.'),
 ('ABNT NBR 5419', 'Proteção contra descargas atmosféricas', 'ABNT',
  'SPDA e medidas de proteção contra surtos. Partes: princípios gerais, gerenciamento de risco, danos físicos e perigos à vida, sistemas elétricos e eletrônicos internos.'),
 ('ABNT NBR 5626', 'Sistemas prediais de água fria e água quente — Projeto, execução, operação e manutenção', 'ABNT',
  'Projeto, execução, operação e manutenção das instalações prediais de água fria e quente.'),
 ('ABNT NBR 8160', 'Sistemas prediais de esgoto sanitário — Projeto e execução', 'ABNT',
  'Projeto e execução das instalações prediais de esgoto sanitário e ventilação.'),
 ('ABNT NBR 10844', 'Instalações prediais de águas pluviais — Procedimento', 'ABNT',
  'Projeto de calhas, condutores e drenagem de águas pluviais da edificação.'),
 ('ABNT NBR 15527', 'Aproveitamento de água de chuva de coberturas para fins não potáveis — Requisitos', 'ABNT',
  'Sistemas de aproveitamento de água de chuva para usos não potáveis.'),
 ('ABNT NBR 12693', 'Sistemas de proteção por extintores de incêndio', 'ABNT',
  'Seleção, distribuição, instalação e manutenção de extintores.'),
 ('ABNT NBR 13714', 'Sistemas de hidrantes e de mangotinhos para combate a incêndio', 'ABNT',
  'Dimensionamento, instalação, manutenção e aceitação de sistemas de hidrantes e mangotinhos.'),
 ('ABNT NBR 17240', 'Sistemas de detecção e alarme de incêndio — Projeto, instalação, comissionamento e manutenção de sistemas de detecção e alarme de incêndio — Requisitos', 'ABNT',
  'Projeto, instalação, comissionamento e manutenção de sistemas de detecção e alarme de incêndio.'),
 ('ABNT NBR 10898', 'Sistema de iluminação de emergência', 'ABNT',
  'Requisitos de projeto, instalação e manutenção da iluminação de emergência.'),
 ('ABNT NBR 16083', 'Manutenção de elevadores, escadas rolantes e esteiras rolantes — Requisitos para instruções de manutenção', 'ABNT',
  'Elementos mínimos das instruções de manutenção de elevadores e escadas/esteiras rolantes.'),
 ('ABNT NBR 16858', 'Elevadores — Requisitos de segurança para construção e instalação', 'ABNT',
  'Série que substituiu a NM 207, a NM 267 e a NBR 16042. Inclui a parte 7, sobre melhoria da segurança de elevadores existentes.'),
 ('NR-10', 'Segurança em instalações e serviços em eletricidade', 'Ministério do Trabalho e Emprego',
  'Norma regulamentadora de segurança para trabalhos com eletricidade.'),
 ('NR-35', 'Trabalho em altura', 'Ministério do Trabalho e Emprego',
  'Norma regulamentadora para atividades acima de 2 m do nível inferior com risco de queda.'),
 ('Lei 13.589/2018', 'Plano de Manutenção, Operação e Controle (PMOC) de sistemas de climatização', 'Presidência da República',
  'Obriga edifícios de uso público e coletivo com climatização artificial a manter um PMOC.');

-- ---------------------------------------------------------------- edições
-- edição, data de publicação (só quando conferida; o dia 01 indica que só o mês é conhecido), vigente?, observação
CREATE TEMP TABLE _e (code text, edition text, published date, is_current boolean, notes text) ON COMMIT DROP;
INSERT INTO _e VALUES
 ('ABNT NBR 16747', '2020', '2020-05-21', true,  'Errata publicada em 07/2020.'),
 ('ABNT NBR 5674',  '2012', '2012-07-01', false, NULL),
 ('ABNT NBR 5674',  '2012 + Emenda 1:2024', '2024-01-01', true, 'Edição de 2012 com a Emenda 1 de 01/2024 incorporada.'),
 ('ABNT NBR 14037', '2011 (versão corrigida 2014)', '2014-11-01', false, NULL),
 ('ABNT NBR 14037', '2024', '2024-01-01', true, 'Edição com a emenda de 01/2024 incorporada.'),
 ('ABNT NBR 16280', '2015', '2015-08-01', false, NULL),
 ('ABNT NBR 16280', '2020 (versão corrigida 2022)', '2022-06-01', false, NULL),
 ('ABNT NBR 16280', '2024', '2024-01-01', true, 'Revisão de 01/2024.'),
 ('ABNT NBR 17170', '2022', '2022-12-01', true, NULL),
 ('ABNT NBR 13752', '2024', NULL, true, 'Confirme a data de publicação no catálogo da ABNT.'),
 ('ABNT NBR 15575', '2013', '2013-02-19', false, 'Em vigor desde 19/07/2013.'),
 ('ABNT NBR 15575', '2021', '2021-09-01', false, 'Revisão com novos critérios de desempenho térmico.'),
 ('ABNT NBR 15575', '2024 + Emenda 1:2025', '2025-12-05', true, 'Edição de 2024 com as emendas de 12/2025 (partes 1, 4 e 5).'),
 ('ABNT NBR 6118',  '2023', NULL, true, 'Confirme a data de publicação no catálogo da ABNT.'),
 ('ABNT NBR 9575',  '2010', NULL, true, 'Confirme a data de publicação no catálogo da ABNT.'),
 ('ABNT NBR 13755', '2017', NULL, true, 'Confirme a data de publicação no catálogo da ABNT.'),
 ('ABNT NBR 9050',  '2020', NULL, true, 'Verifique se há emenda posterior no catálogo da ABNT.'),
 ('ABNT NBR 5410',  '2004', NULL, true, 'Versão corrigida em 2008. Revisão em consulta pública em 2026; esta edição continua vigente até a nova ser publicada.'),
 ('ABNT NBR 5419',  '2015', NULL, false, 'Partes 1 a 4; válida a partir de 22/06/2015.'),
 ('ABNT NBR 5419',  '2026', '2026-03-10', true, 'Nova edição publicada em 10/03/2026, baseada na IEC 62305 de 2024.'),
 ('ABNT NBR 5626',  '2020', '2020-06-01', true, 'Substituiu a NBR 5626:1998 e a NBR 7198:1993.'),
 ('ABNT NBR 8160',  '1999', '1999-09-01', true, NULL),
 ('ABNT NBR 10844', '1989', '1989-12-01', true, NULL),
 ('ABNT NBR 15527', '2019', NULL, true, 'Confirme a data de publicação no catálogo da ABNT.'),
 ('ABNT NBR 12693', '2021', '2021-01-01', true, NULL),
 ('ABNT NBR 13714', '2000', '2000-01-01', true, NULL),
 ('ABNT NBR 17240', '2010', NULL, true, 'Confirme a data de publicação no catálogo da ABNT.'),
 ('ABNT NBR 10898', '2023', '2023-02-01', true, NULL),
 ('ABNT NBR 16083', '2012', '2012-07-01', true, NULL),
 ('ABNT NBR 16858', '2020-2022', NULL, true, 'Partes 1 (2020, Emenda 1 = 2021), 2 (2020), 3 (2022) e 7 (2022). Obrigatórias a partir de 20/04/2024.'),
 ('NR-10',          'Vigente', NULL, true, 'Confira a redação atual no portal do Ministério do Trabalho.'),
 ('NR-35',          'Vigente', NULL, true, 'Confira a redação atual no portal do Ministério do Trabalho.'),
 ('Lei 13.589/2018','2018', '2018-01-04', true, NULL);

-- ---------------------------------------------------------------- seções
-- Cada edição ganha a seção "Geral". As normas em partes ganham uma seção por parte.
CREATE TEMP TABLE _s (code text, edition text, ref text, title text, summary text, sort int) ON COMMIT DROP;
INSERT INTO _s SELECT code, edition, 'Geral', 'Norma inteira', 'Use quando a referência for à norma como um todo.', 0 FROM _e;
INSERT INTO _s
SELECT p.code, e.edition, p.ref, p.title, NULL, p.sort
FROM (VALUES
 ('ABNT NBR 15575', 'Parte 1', 'Requisitos gerais', 1),
 ('ABNT NBR 15575', 'Parte 2', 'Requisitos para os sistemas estruturais', 2),
 ('ABNT NBR 15575', 'Parte 3', 'Requisitos para os sistemas de pisos', 3),
 ('ABNT NBR 15575', 'Parte 4', 'Requisitos para os sistemas de vedações verticais internas e externas (SVVIE)', 4),
 ('ABNT NBR 15575', 'Parte 5', 'Requisitos para os sistemas de coberturas', 5),
 ('ABNT NBR 15575', 'Parte 6', 'Requisitos para os sistemas hidrossanitários', 6),
 ('ABNT NBR 5419',  'Parte 1', 'Princípios gerais', 1),
 ('ABNT NBR 5419',  'Parte 2', 'Gerenciamento de risco', 2),
 ('ABNT NBR 5419',  'Parte 3', 'Danos físicos a estruturas e perigos à vida', 3),
 ('ABNT NBR 5419',  'Parte 4', 'Sistemas elétricos e eletrônicos internos na estrutura', 4),
 ('ABNT NBR 16858', 'Parte 1', 'Elevadores de passageiros e elevadores de passageiros e cargas', 1),
 ('ABNT NBR 16858', 'Parte 2', 'Requisitos de projeto, de cálculos e de inspeções e ensaios de componentes', 2),
 ('ABNT NBR 16858', 'Parte 3', 'Acessibilidade em elevadores para pessoas, incluindo pessoas com deficiência', 3),
 ('ABNT NBR 16858', 'Parte 7', 'Melhoria da segurança de elevadores de passageiros e elevadores de passageiros e cargas existentes', 7)
) AS p(code, ref, title, sort)
JOIN _e e ON e.code = p.code;   -- nas normas com mais de uma edição, as partes entram em todas

-- ---------------------------------------------------------------- vínculos com o catálogo
-- tipo/sistema do catálogo → seção da edição vigente
CREATE TEMP TABLE _l (item text, code text, ref text) ON COMMIT DROP;
INSERT INTO _l VALUES
 ('ELE', 'ABNT NBR 5410', 'Geral'), ('ELE', 'NR-10', 'Geral'),
 ('ELE.DIST', 'ABNT NBR 5410', 'Geral'), ('ELE.QDG', 'ABNT NBR 5410', 'Geral'), ('ELE.QD', 'ABNT NBR 5410', 'Geral'),
 ('ELE.GER', 'ABNT NBR 5410', 'Geral'),
 ('ELE.LUM', 'ABNT NBR 10898', 'Geral'),
 ('ELV', 'ABNT NBR 16083', 'Geral'),
 ('ELV.ELEV', 'ABNT NBR 16083', 'Geral'), ('ELV.ELEV', 'ABNT NBR 16858', 'Parte 1'), ('ELV.ELEV', 'ABNT NBR 16858', 'Parte 7'),
 ('ENV.COB', 'ABNT NBR 15575', 'Parte 5'), ('ENV.COB', 'ABNT NBR 10844', 'Geral'), ('ENV.COB', 'NR-35', 'Geral'),
 ('ENV.FAC', 'ABNT NBR 15575', 'Parte 4'), ('ENV.FAC', 'ABNT NBR 13755', 'Geral'), ('ENV.FAC', 'NR-35', 'Geral'),
 ('ENV.IMP', 'ABNT NBR 9575', 'Geral'),
 ('EST', 'ABNT NBR 6118', 'Geral'), ('EST', 'ABNT NBR 15575', 'Parte 2'),
 ('EST.LAJ', 'ABNT NBR 6118', 'Geral'), ('EST.PIL', 'ABNT NBR 6118', 'Geral'), ('EST.VIG', 'ABNT NBR 6118', 'Geral'),
 ('HID', 'ABNT NBR 5626', 'Geral'), ('HID', 'ABNT NBR 8160', 'Geral'), ('HID', 'ABNT NBR 15575', 'Parte 6'),
 ('HID.TUB', 'ABNT NBR 5626', 'Geral'), ('HID.TUB', 'ABNT NBR 8160', 'Geral'),
 ('HID.REG', 'ABNT NBR 5626', 'Geral'), ('HID.RES', 'ABNT NBR 5626', 'Geral'), ('HID.BOM', 'ABNT NBR 5626', 'Geral'),
 ('INC.ALM', 'ABNT NBR 17240', 'Geral'),
 ('INC.EXT', 'ABNT NBR 12693', 'Geral'),
 ('INC.HID-INC', 'ABNT NBR 13714', 'Geral'),
 ('SPDA', 'ABNT NBR 5419', 'Parte 3'), ('SPDA', 'ABNT NBR 5419', 'Parte 2'),
 ('SPDA.CAP', 'ABNT NBR 5419', 'Parte 3'), ('SPDA.ATR', 'ABNT NBR 5419', 'Parte 3');

-- ================================================================ gravação
CREATE TEMP TABLE _novas_ed (id uuid) ON COMMIT DROP;

WITH ins AS (
  INSERT INTO norms (id, organization_id, code, title, issuer, description, status, created_at, updated_at)
  SELECT gen_random_uuid(), (SELECT org FROM _ctx), code, title, issuer, description, 'ACTIVE', now(), now() FROM _n
  ON CONFLICT (organization_id, code) DO NOTHING
  RETURNING id, code
)
INSERT INTO audit_logs (id, organization_id, user_id, entity_type, entity_id, action, changes, created_at)
SELECT gen_random_uuid(), (SELECT org FROM _ctx), (SELECT admin FROM _ctx), 'norm', id, 'CREATE', jsonb_build_object('code', code), now() FROM ins;

WITH ins AS (
  INSERT INTO norm_editions (id, organization_id, norm_id, edition, published_on, is_current, notes, status, created_at, updated_at)
  SELECT gen_random_uuid(), (SELECT org FROM _ctx), n.id, e.edition, e.published, e.is_current, e.notes, 'ACTIVE', now(), now()
  FROM _e e JOIN norms n ON n.organization_id = (SELECT org FROM _ctx) AND n.code = e.code
  ON CONFLICT (norm_id, edition) DO NOTHING
  RETURNING id, norm_id, edition, is_current
), aud AS (
  INSERT INTO audit_logs (id, organization_id, user_id, entity_type, entity_id, action, changes, created_at)
  SELECT gen_random_uuid(), (SELECT org FROM _ctx), (SELECT admin FROM _ctx), 'norm_edition', ins.id, 'CREATE',
         jsonb_build_object('norm', n.code, 'edition', ins.edition), now()
  FROM ins JOIN norms n ON n.id = ins.norm_id
)
INSERT INTO _novas_ed SELECT id FROM ins WHERE is_current;

-- como na tela: só uma edição vigente por norma (a nova vigente desmarca as outras)
UPDATE norm_editions o SET is_current = false, updated_at = now()
FROM norm_editions nova
WHERE nova.id IN (SELECT id FROM _novas_ed)
  AND o.norm_id = nova.norm_id AND o.id <> nova.id AND o.is_current;

WITH ins AS (
  INSERT INTO norm_sections (id, organization_id, edition_id, ref, title, summary, sort_order, status, created_at, updated_at)
  SELECT gen_random_uuid(), (SELECT org FROM _ctx), ed.id, s.ref, s.title, s.summary, s.sort, 'ACTIVE', now(), now()
  FROM _s s
  JOIN norms n ON n.organization_id = (SELECT org FROM _ctx) AND n.code = s.code
  JOIN norm_editions ed ON ed.norm_id = n.id AND ed.edition = s.edition
  ON CONFLICT (edition_id, ref) DO NOTHING
  RETURNING id, ref
)
INSERT INTO audit_logs (id, organization_id, user_id, entity_type, entity_id, action, changes, created_at)
SELECT gen_random_uuid(), (SELECT org FROM _ctx), (SELECT admin FROM _ctx), 'norm_section', id, 'CREATE', jsonb_build_object('ref', ref), now() FROM ins;

INSERT INTO catalog_item_norm_sections (id, organization_id, catalog_item_id, section_id, notes, created_at)
SELECT gen_random_uuid(), (SELECT org FROM _ctx), c.id, sec.id, NULL, now()
FROM _l l
JOIN catalog_items c ON c.organization_id = (SELECT org FROM _ctx) AND c.code = l.item
JOIN norms n ON n.organization_id = (SELECT org FROM _ctx) AND n.code = l.code
JOIN norm_editions ed ON ed.norm_id = n.id AND ed.is_current
JOIN norm_sections sec ON sec.edition_id = ed.id AND sec.ref = l.ref
ON CONFLICT (catalog_item_id, section_id) DO NOTHING;

-- resumo
SELECT
  (SELECT count(*) FROM norms WHERE organization_id = (SELECT org FROM _ctx)) AS normas,
  (SELECT count(*) FROM norm_editions WHERE organization_id = (SELECT org FROM _ctx)) AS edicoes,
  (SELECT count(*) FROM norm_sections WHERE organization_id = (SELECT org FROM _ctx)) AS secoes,
  (SELECT count(*) FROM catalog_item_norm_sections WHERE organization_id = (SELECT org FROM _ctx)) AS vinculos_catalogo;

COMMIT;
