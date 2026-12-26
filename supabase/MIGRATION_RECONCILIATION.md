# Reconciliação do histórico de migrations — Aprova+

**Status:** documento de auditoria; não é uma migration executável.  
**Escopo:** comparar o histórico de migrations do Supabase de produção e de testes com os arquivos versionados encontrados nas branches GitHub examinadas.  
**Data da auditoria:** 24/12/2026.

## 1. Conclusão executiva

O histórico remoto do Supabase e o diretório versionado `supabase/migrations` não estão integralmente reconciliados. Há migrations registradas no banco de produção que não foram localizadas como arquivos SQL nas branches examinadas. Algumas migrations antigas foram recuperadas em branches históricas, mas outras continuam sem fonte original verificável.

**Não se deve gerar arquivos SQL fictícios para preencher as lacunas, nem executar `migration repair` em massa.** O banco de produção não foi alterado durante esta auditoria. A migration de reconstrução de atividade/anexos foi aplicada somente no projeto de testes e está identificada como reconstrução, não como original.

## 2. Ambientes considerados

| Ambiente | Identificador | Observação |
|---|---|---|
| Produção | `zytyuvpiagzzgxfnlnox` | Consultas somente leitura nesta auditoria |
| Testes | `dbtrxynrmibpwzvvtcvl` | Ambiente usado para homologar migrations e validar schema |

O histórico remoto consultado no ambiente de testes contém 24 registros até a migration `20261224193855`. O histórico de produção consultado contém 16 migrations. Esses números são snapshots da consulta realizada em 24/12/2026; não representam contagens garantidas para consultas posteriores.

## 3. Migrations históricas localizadas em branches

Os seguintes arquivos foram encontrados em branches históricas e são fontes recuperáveis, embora nem todos estejam presentes no branch de trabalho atual:

| Migration | Branch onde foi localizada | Commit que adicionou/registrou o arquivo na branch consultada | Observação |
|---|---|---|
| `20261219170753_link_question_attempts_to_study_sessions.sql` | `feature/painel-inicial-etapa-1` | [`3544e048c0edfb5a0a1e5e3fe6a7539442901651`](https://github.com/luisfelipe123lf71-ai/aprova-plus./commit/3544e048c0edfb5a0a1e5e3fe6a7539442901651) | Vincula tentativas a sessões de estudo |
| `20261219190000_add_exam_id_to_mock_exams.sql` | `feature/painel-inicial-etapa-1` | [`62d05794d67ba0004653456c6f17036c4f169b16`](https://github.com/luisfelipe123lf71-ai/aprova-plus./commit/62d05794d67ba0004653456c6f17036c4f169b16) | O nome é enganoso: o arquivo contém a RPC `admin_save_mock_exam` |
| `20261220201156_create_student_study_session_notes.sql` | `feature/anotacoes-desempenho-atividade` | [`0e5335d78666f059e56ea3296a2117ccb4f70d51`](https://github.com/luisfelipe123lf71-ai/aprova-plus./commit/0e5335d78666f059e56ea3296a2117ccb4f70d51) | Cria `study_session_notes`; a PR #14 relacionada foi encontrada aberta/não integrada na consulta histórica |
| `20261220225546_add_study_session_activity_heartbeat.sql` | `feature/questoes-no-contexto` | [`89d5e4e1061601397e20d13f2cf5dcf22fcedd99`](https://github.com/luisfelipe123lf71-ai/aprova-plus./commit/89d5e4e1061601397e20d13f2cf5dcf22fcedd99) | Heartbeat/atividade da sessão |

A localização em branch não prova, por si só, que o arquivo foi integrado à branch principal ou que seu conteúdo corresponde exatamente ao estado remoto atual. Preserve a origem e revise cada SQL antes de qualquer reaplicação.

## 4. Migrations de produção sem arquivo original localizado

A lista abaixo corresponde às migrations registradas em produção que não estavam presentes no branch de trabalho e cujos arquivos originais não foram localizados nas branches específicas examinadas:

| Versão | Nome registrado | Situação da busca |
|---|---|---|
| `20261219013314` | `add_admin_set_question_answer_key` | Não localizada |
| `20261219015057` | `create_private_aprova_materials_bucket` | Não localizada |
| `20261219015146` | `allow_read_published_aprova_material_files` | Não localizada |
| `20261219030830` | `create_secure_question_attempt_submission` | Não localizada |
| `20261219033443` | `tighten_profiles_table_privileges` | Não localizada |
| `20261219033618` | `restrict_public_table_grants` | Não localizada |
| `20261219060917` | `create_past_exams_module` | Não localizada |
| `20261219060929` | `restrict_past_exam_table_grants` | Não localizada |
| `20261219162847` | `add_study_session_activity_types_and_attachments` | Original não localizado; há reconstrução documentada descrita abaixo |
| `20261220222816` | `add_study_session_pause_tracking` | Não localizada |
| `20261220235159` | `make_past_exam_pdf_optional` | Não localizada |
| `20261222165747` | `add_fk_indexes_and_optimize_admin_rls` | Não localizada |

“Não localizada” significa que as buscas e tentativas de leitura nas branches listadas durante esta auditoria não retornaram o arquivo. Não significa prova de inexistência em todo backup, clone, branch não examinada ou histórico Git inacessível.

## 5. Reconstrução documentada de 20261219162847

A migration original `20261219162847_add_study_session_activity_types_and_attachments.sql` não foi recuperada. A partir da comparação entre produção e testes, foi preparada uma migration de reconciliação com o nome:

`supabase/migrations/20261224193855_reconcile_study_session_activity_schema.sql`

Ela foi aplicada e validada **somente no projeto de testes**. A PR #28 foi integrada à branch de trabalho `feature/questoes-contextuais-e-reforco-topico` pelo commit squash `53fb187a9f891aaee6844e3c86544e70fa2b0c83`.

A reconstrução cobre, de forma idempotente, a coluna `study_sessions.activity_type`, as tabelas relacionais `study_session_materials` e `study_session_questions`, suas constraints/índices, RLS/policies e grants. A comparação confirmou que produção e testes tinham as mesmas colunas, constraints funcionais, seis policies relacionais e grants relevantes para essas estruturas.

**Importante:** essa migration é uma reconciliação do estado observado, não o SQL original de 19/12. Não deve ser apresentada como recuperação do original nem aplicada em produção sem revisão e autorização específicas.

PR: https://github.com/luisfelipe123lf71-ai/aprova-plus./pull/28

## 6. Estado comparativo de produção e testes observado

### Estrutura e segurança

- Foram comparadas 179 colunas em produção e 180 em testes; a única coluna adicional em testes era `question_attempts.attempt_group_id`.
- Foram encontradas 47 policies RLS em cada ambiente; as policies comparadas eram idênticas.
- Foram comparadas 105 constraints em cada ambiente, com uma diferença textual na constraint `past_exams_pdf_storage_path_check`, considerada semanticamente equivalente na análise.
- As tabelas principais de perfis, materiais, provas anteriores, tentativas, sessões de estudo, notas, vínculos de materiais/questões e simulados estavam com RLS habilitado.
- `private.question_answer_keys` estava com RLS habilitado e sem policies. Isso bloqueia o acesso direto sujeito a RLS, mas a ausência de policies, isoladamente, não comprova a intenção arquitetural nem a segurança das rotas indiretas. O acesso por funções controladas deve ser confirmado pela revisão de seus corpos, privilégios e guards.
- O bucket `aprova-materiais` existia em produção como privado, com limite de 50 MB e tipos MIME PDF e vídeo permitidos.
- Em uma etapa anterior e separada desta auditoria documental, as permissões extras `REFERENCES`, `TRIGGER`, `TRUNCATE` e `MAINTAIN` de `authenticated` em `study_session_notes` foram removidas em produção; a consulta posterior confirmou a remoção. Portanto, a afirmação de que nenhuma alteração foi feita em produção refere-se especificamente à etapa desta auditoria documental, não a todo o histórico de trabalho.

### Funções e RPCs

Na consulta de produção, foram encontradas as funções críticas `admin_set_question_answer_key`, `submit_question_attempt` e `rls_auto_enable`. Não foram encontradas em produção, na consulta realizada, as RPCs `submit_past_exam_attempt`, `admin_save_question`, `admin_save_past_exam_questions` e `admin_save_mock_exam`, embora existam no ambiente de testes.

As ACLs consultadas não concediam EXECUTE a `anon` nas funções críticas listadas. `rls_auto_enable()` estava restrita a `postgres` e `service_role`, sem EXECUTE para `PUBLIC`, `anon` ou `authenticated`.

A RPC `admin_save_mock_exam` foi testada no banco de testes com claims simulados: o fluxo administrativo passou e o papel student foi rejeitado. O teste ocorreu em transação revertida; não é um teste end-to-end por cliente autenticado/REST.

### Default privileges

As migrations `20261224130000_revoke_public_default_privileges.sql` e `20261224140000_revoke_global_default_function_execute.sql` foram homologadas no banco de testes. A verificação prática de objetos temporários confirmou que novos objetos criados pelo role `postgres` no schema `public` não recebem privilégios de tabela/sequência para `anon` ou `authenticated`, nem EXECUTE de função para `PUBLIC`, `anon` ou `authenticated`. Os privilégios necessários de `service_role` foram mantidos.

As migrations pertencem à PR #27. O estado da PR é volátil e deve ser consultado diretamente antes de qualquer decisão: no snapshot registrado em 24/12/2026, ela estava aberta e em draft; em uma consulta posterior desta revisão, continuava aberta, estava fora de draft e o GitHub reportava `mergeable=true`. Isso não equivale a aprovação técnica nem a autorização para merge. Os defaults do role interno `supabase_admin` não foram alterados.

PR: https://github.com/luisfelipe123lf71-ai/aprova-plus./pull/27

## 7. Riscos e pendências

1. **Rastreabilidade:** arquivos SQL ausentes dificultam reconstruir o caminho exato entre o schema atual e o histórico remoto.
2. **Reaplicação acidental:** migrations já aplicadas remotamente não devem ser reaplicadas cegamente a partir de SQL reconstruído.
3. **Divergência de ambientes:** as RPCs novas presentes em testes e ausentes em produção precisam de decisão de release própria; isso não é motivo para aplicá-las automaticamente.
4. **Histórico parcial:** a busca GitHub examinou branches e caminhos específicos, mas não comprova ausência em todos os clones, backups ou refs remotas.
5. **Proteção de senha vazada:** a opção de proteção contra senhas vazadas do Auth estava desativada e foi registrada como pendência antes do lançamento.
6. **Advisor:** foram observados índices não utilizados e policies permissivas múltiplas com alertas de performance; não foram removidos nesta auditoria.

## 8. Plano seguro de reconciliação

1. Recuperar os arquivos originais ausentes de clones locais, Codespaces, backups ou artefatos de CI, preservando seus conteúdos e SHAs de origem.
2. Para cada migration, registrar versão, nome, origem do arquivo, commit/branch, ambiente onde consta aplicada e evidência de equivalência com o schema atual.
3. Não fabricar SQL original. Quando a fonte não puder ser recuperada, manter a lacuna explícita e, se necessário, criar uma migration nova de reconciliação com nome/timestamp novo e descrição inequívoca.
4. Revisar a ordem e as dependências das migrations recuperadas antes de propor qualquer alteração no histórico remoto.
5. Homologar cada migration pendente em ambiente de testes e verificar dados, RLS, grants, funções, storage e fluxos reais autenticados.
6. Só então preparar um plano separado de produção, com backup, janela, rollback e autorização explícita. Não executar `migration repair` ou aplicar SQL em produção como parte desta documentação.

## 9. Limites desta auditoria

Este documento registra evidências e resultados das consultas disponíveis na auditoria, com snapshots datados. Não certifica equivalência integral de todos os dados, triggers, extensões, configurações Auth, secrets, configurações de Storage ou comportamento end-to-end. Nenhuma migration foi aplicada em produção como parte desta etapa documental, e nenhuma alteração foi feita na branch `main`.
