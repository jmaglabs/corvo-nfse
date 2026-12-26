# Corvo NFS-e: regras para agentes de código

Este arquivo vale para qualquer agente que trabalhe neste repositório. Responda e escreva commits e PRs em português do Brasil, em linguagem simples: quem lê não é técnico.

- **Repositório:** `jmaglabs/corvo-nfse`, fork **público** de `corvo-technology/corvo-nfse` (AGPL-3.0). Tudo o que entra aqui fica visível para qualquer pessoa.
- **Branch base:** `develop`. A branch padrão do GitHub é a `main`, que é a produção: confira a base antes de começar.
- **Rumo do projeto:** open-source para instalar no próprio servidor (`DEPLOYMENT_MODE=self_hosted`), com empresas ilimitadas. Sem site de divulgação e sem venda de planos. O manual da API só aparece após o login, e conta nova só entra depois de aprovada pelo superadmin da instalação. Não traga de volta o que foi tirado.
- **Produção do dono do projeto:** site `nfs.jmaglabs.com.br` e API `nfs-api.jmaglabs.com.br` (saúde em `/v1/health/ready`). Estão aqui para você reconhecer e não usar: nenhum teste, script ou `.env` local aponta para eles.

## O que você não pode fazer

- Commit, push ou merge direto na `main` ou na `develop`; force-push ou apagar essas branches.
- Merge de qualquer PR, publicação (deploy) ou acesso a servidor. O servidor é só produção: nada de teste, cópia ou edição lá.
- Abrir PR, issue ou comentário no repositório original (`corvo-technology`).
- Usar o banco, o certificado digital, contas ou dados de produção em teste. Nunca emitir nota real: não ligue `NFE_PRODUCTION_ENABLED` nem teste no ambiente `live`.
- Enviar ao GitHub `.env`, senhas, chaves, tokens, certificados, dumps ou dados de clientes. Vale para código, testes, commits, PRs, prints e logs. Em teste, use nomes, documentos e totais inventados. Os `.env.example` ficam sem valores reais.
- Desligar, pular ou afrouxar teste, lint ou checagem de segurança para o PR passar.
- Criar algo que não foi pedido. Se achar outro problema, conte no PR e não corrija junto.

Pergunte antes de apagar dados numa migração, mudar regra fiscal, mudar permissão ou isolamento entre clientes, quebrar o contrato da API ou incluir dependência nova.

## Fluxo de uma mudança

1. `git fetch origin` e crie `feature/<tema>` ou `fix/<tema>` a partir de `origin/develop`.
2. Faça a menor mudança que resolve o pedido, com teste do comportamento novo.
3. Rode as checagens da seção "Testar". Confira com `git status` e `git diff` que só entrou o esperado.
4. Commit em português: título curto dizendo o que muda e corpo com o porquê. Use um e-mail `noreply` do GitHub como autor, nunca um e-mail pessoal.
5. Abra o PR para a `develop` **deste** repositório e preencha o modelo do PR. Num fork, o `gh` pode apontar para o original, então seja explícito:
   ```bash
   gh pr create --repo jmaglabs/corvo-nfse --base develop
   ```
6. Espere os 4 checks do GitHub Actions ficarem verdes no último commit. Se um falhar, leia o log e corrija na mesma branch.
7. Pare aqui. Entregue o link do PR, o SHA do último commit, o resultado dos testes e o que não deu para conferir.

O que vem depois não é seu:

| Etapa | Quem faz |
| --- | --- |
| Encaminhar o PR ao QA e fazer o merge na `develop` e na `main` | Dev responsável (R2-D2) |
| Revisar o PR e comentar "Aprovado pelo QA" no SHA exato | QA (Baymax) |
| Aprovar a mudança | Usuário, dono do projeto |
| Publicar a `main` em produção | Deploy (Marvin) |

O PR da `develop` para a `main` tem 7 checks: os 4 da CI, a busca de segredos (Gitleaks) e a análise de segurança (Semgrep), e também precisa do "Aprovado pelo QA" no SHA dele. Commit novo depois da aprovação exige nova revisão.

## Rodar

Node 24 (`.nvmrc`), Yarn 1.22.22 e Docker Compose v2. São duas aplicações, `api/` (NestJS: API e worker) e `web/` (Next.js), cada uma com o próprio `yarn.lock`.

```bash
yarn setup       # instala api/ e web/ e cria os .env locais (ignorados pelo Git)
yarn local:up    # sobe tudo no Docker; pare com yarn local:down
```

Para desenvolver com recarga automática, veja [CONTRIBUTING.md](CONTRIBUTING.md). Se o `yarn` não existir, ative o corepack com `COREPACK_ENABLE_DOWNLOAD_PROMPT=0`; sem isso, a pergunta de download trava o terminal.

## Testar

Na raiz, `yarn check` roda lint, tipos, testes e build das duas aplicações. Durante o trabalho, rode só o que mudou:

```bash
yarn --cwd api jest src/modules/<módulo>     # API usa Jest
yarn --cwd web vitest run tests/<arquivo>    # web usa Vitest
yarn --cwd api typecheck:tests               # tipos dos testes da API (fora do yarn check)
```

Os testes `*.postgres.integration.spec.ts` precisam de um banco local com nome terminado em `_test`, e alguns precisam de Redis. Sem as variáveis, eles são **pulados** na sua máquina, mas a CI falha se algum for pulado. Rode-os ao mexer em SQL, migração, repositório ou isolamento:

```bash
yarn infra:up
MIGRATION_TEST_DATABASE_URL=postgresql://corvo:changeme@localhost:5434/corvo_test \
  NODE_ENV=test yarn --cwd api jest --runInBand src/infra/database/migrations
```

Sem Docker na máquina, deixe esses testes para a CI e diga isso no PR. Teste que não rodou não conta como aprovado. A lista completa de variáveis e serviços está em `.github/workflows/ci.yml`.

## Convenções

- **Regra fiscal fica na API.** A web mostra os erros da API e não repete a regra.
- **Camadas da API:** `domain`, `application`, `infra` e `http` em cada módulo. Os testes `*boundaries*.spec.ts` barram import fora do lugar.
- **Tela em dois idiomas:** todo texto novo entra em `web/messages/pt.json` e `en.json`, com as mesmas chaves. O manual (`web/lib/docs/content/pt.ts` e `en.ts`) segue a mesma estrutura nos dois.
- **Cada empresa tem o próprio espaço** (`/app/companies/<id>/…`): menu, notas, emissão e clientes mostram só aquela empresa. Tela nova de empresa entra ali, não na visão geral da conta.
- **Mudança visual não muda regra.** Ao reorganizar uma tela, mantenha permissões, condições de exibição e textos; se algum mudar, diga no PR.
- **`CHANGELOG.md`:** registre em "Unreleased" o que o usuário percebe. Atualize também o documento que a mudança deixou desatualizado.

## Cuidados conhecidos

- **Isolamento entre clientes (RLS).** O tenant vem da autenticação, nunca do que o navegador envia. Leia [api/TENANT_ISOLATION.md](api/TENANT_ISOLATION.md) antes de mexer em consulta ou repositório. Em código de execução, não use `SET` de sessão nem lock de sessão.
- **SQL escrito à mão:** use o nome da tabela com schema (`nfse_invoices`, `nfe_documents` e as outras). Sem ele, o teste de integração não acha a tabela.
- **Migração nova:** alguns testes desfazem as migrações uma a uma com `undoLastMigration` (`invoice-external-id`, `nfce-model-65`, `nfe-contingency` e outros). Procure por esse nome e acrescente a sua, ou eles quebram. Migração já publicada não se edita: crie outra. Ela não pode sobrescrever cadastro que o usuário salvou ou editou.
- **Controller, DTO ou enum público mudou:** rode `yarn --cwd api openapi:generate` e faça commit de `docs/openapi`. A CI falha se estiver desatualizado.
- **Chamada nova da web para a API:** libere a rota em `web/lib/proxy-routes.ts`. Sem isso, o navegador recebe 404.
- **Emissão de nota:** o caminho usa outbox, número da DPS reservado uma vez e consulta ao portal antes de enviar, para nunca emitir em dobro. Leia [docs/architecture.md](docs/architecture.md) antes de mexer.
- **Listas paginadas:** totais e filtros vêm da API. Contar só o que está carregado na tela mostra número errado.
- **Clientes valem para a conta toda.** O cadastro é único por CPF/CNPJ na conta (separado entre teste e produção). A lista de cada empresa é um filtro; editar ou remover um cliente afeta todas as empresas da conta, e a tela ainda não avisa isso.
- **Leitura do portal nacional:** toda consulta precisa do CNPJ de quem consulta (`cnpjConsulta`), exigido desde 01/11/2026, também com o certificado A1 da própria empresa.
- **Leitura automática de notas:** só roda com `PORTAL_SYNC_ENABLED=true`. O padrão é desligado; na produção está ligada desde 17/12/2026. Se a leitura parecer parada, confira a variável antes de procurar erro no código.
- **Variável de ambiente nova ou alterada:** atualize `api/.env.example` ou `web/.env.example` e diga no PR o nome, o valor padrão e qual serviço precisa reiniciar. Mudar o servidor não é seu.
- **Check do Docker na CI:** às vezes falha por download ou limite do Docker Hub. Leia o log; se for só isso, rode o check de novo, sem mudar código.

## Onde ler mais

- [api/README.md](api/README.md) e [web/README.md](web/README.md): comandos, configuração e organização do código.
- [docs/fiscal/limitations.md](docs/fiscal/limitations.md): o que o sistema fiscal ainda não cobre.
- [docs/integrations/new-connector.md](docs/integrations/new-connector.md): como criar uma integração de venda.
