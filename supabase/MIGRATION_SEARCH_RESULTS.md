# Resultado complementar — busca de migrations ausentes

**Data:** 24/12/2026  
**Repositório:** `luisfelipe123lf71-ai/aprova-plus.`  
**Natureza:** evidência complementar da auditoria; não é SQL executável.

## Método adicional

Após a criação do documento principal de reconciliação, foi feita uma nova varredura das árvores Git completas (`git/trees/{branch_sha}?recursive=1`) das branches funcionais retornadas pelo GitHub naquele momento, incluindo `main` e `integration/aprova-plus-completo`. As respostas consultadas indicaram `truncated=false`, ou seja, as árvores retornadas não foram truncadas.

Também foi consultado o endpoint de histórico de commits por caminho para cada um dos 12 arquivos listados abaixo, com `per_page=100`. Todas as consultas retornaram arrays vazios. O resultado é limitado às refs e aos dados acessíveis naquela consulta; não cobre necessariamente forks, clones locais, branches já apagadas, backups ou objetos Git inacessíveis.

## Resultado

Nenhum dos 12 arquivos SQL ausentes foi encontrado nas árvores das branches examinadas, e nenhum commit foi retornado para seus caminhos exatos:

| Versão | Arquivo | Commits encontrados por caminho |
|---|---|---:|
| `20261219013314` | `add_admin_set_question_answer_key.sql` | 0 |
| `20261219015057` | `create_private_aprova_materials_bucket.sql` | 0 |
| `20261219015146` | `allow_read_published_aprova_material_files.sql` | 0 |
| `20261219030830` | `create_secure_question_attempt_submission.sql` | 0 |
| `20261219033443` | `tighten_profiles_table_privileges.sql` | 0 |
| `20261219033618` | `restrict_public_table_grants.sql` | 0 |
| `20261219060917` | `create_past_exams_module.sql` | 0 |
| `20261219060929` | `restrict_past_exam_table_grants.sql` | 0 |
| `20261219162847` | `add_study_session_activity_types_and_attachments.sql` | 0 |
| `20261220222816` | `add_study_session_pause_tracking.sql` | 0 |
| `20261220235159` | `make_past_exam_pdf_optional.sql` | 0 |
| `20261222165747` | `add_fk_indexes_and_optimize_admin_rls.sql` | 0 |

## O que foi confirmado como presente

As árvores completas confirmaram que os arquivos abaixo estão presentes em branches históricas. A presença em uma branch não significa que o arquivo foi integrado à branch-base desta PR, nem que sua migration esteja aplicada em produção:

- `20261219170753_link_question_attempts_to_study_sessions.sql`
- `20261219190000_add_exam_id_to_mock_exams.sql`
- `20261220201156_create_student_study_session_notes.sql`
- `20261220225546_add_study_session_activity_heartbeat.sql`

As localizações de referência estão registradas no documento principal `MIGRATION_RECONCILIATION.md`.

## Limites da conclusão

O resultado significa que os arquivos ausentes não aparecem nas árvores das branches retornadas pelo GitHub na data da busca e que o histórico por caminho consultado não retornou commits para eles. Isso **não prova** que nunca existiram em um clone local, Codespace, fork, backup, artifact de CI, ref inacessível ou branch já apagada. Também não permite reconstruir com segurança o conteúdo SQL.

## Próxima fonte a investigar

A próxima etapa de recuperação deve ser procurar nos ambientes onde o projeto foi editado ou executado (Codespaces, clones locais, backups e artefatos de CI). Se os arquivos forem encontrados, registrar o conteúdo original, SHA/commit e origem antes de copiá-los para o repositório.

Nenhum arquivo SQL foi criado, nenhum histórico remoto foi reparado e nenhuma migration foi aplicada em produção nesta busca.
