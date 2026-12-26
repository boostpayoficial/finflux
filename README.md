# FinFlux — App Financeiro PWA com IA Local

Aplicativo PWA mobile-first de organização financeira com leitura automática de **notas fiscais, comprovantes da maquineta/PIX e prints de extrato bancário** usando IA local diretamente no navegador (zero envio de imagens para APIs externas).

## Recursos Principais

- **PWA Mobile-Native**: instalável (Android/iOS/Desktop), manifest, service worker e bottom navigation bar.
- **Login em Duas Etapas (sem cadastro público)**:
  1. Usuário informa o e-mail.
  2. Se for o **primeiro acesso** (conta criada via webhook sem senha), solicita criação de senha com confirmação. Caso contrário, solicita a senha.
- **Isolamento Estrito de Contas**: sessões via cookies `HttpOnly` assinados/hasheados no SQLite, todas as consultas filtradas por `user_id`, `Cache-Control: no-store` nas APIs e limpeza de estado ao trocar de conta.
- **Banco de Dados SQLite Simples**: nativo (`node:sqlite`), zero compilação externa.
- **Painel Admin**: visualize e edite todos os usuários, planos, período, data de vencimento, status, reset de senha e logs de webhook.
- **Webhook de Checkout**: `POST /api/webhook/checkout`
  - Suporta períodos `monthly` (mensal), `quarterly` (trimestral), `annual` (anual) e `lifetime` (vitalício).
  - Calcula vencimento no **mesmo dia do mês** que encerra o prazo.
  - Se não vier período no JSON, cadastra automaticamente como **vitalício**.
  - Novos assinantes são criados sem senha e definem a senha no primeiro acesso.
- **IA Local no Navegador (Client-Side)**:
  - OCR em português via `tesseract.js` + LLM local `onnx-community/Qwen2.5-0.5B-Instruct` (quantizado `q4`, ~400MB, cache permanente no navegador).
  - Download automático em segundo plano no primeiro acesso com barra de progresso.
  - Bloqueio automático do upload de fotos até o modelo finalizar o download.
  - **Resumo Financeiro com IA**: análise completa por qualquer período escolhido (Hoje, 7 dias, Este mês, Mês passado, 90 dias, Ano ou personalizado).
- **Lançamentos Manuais e Rendimentos do Mês**: controle salário, lucro, pró-labore, empréstimos e extras com dedução automática dos gastos.

## Deploy no Easypanel (Porta 80)

1. Suba o repositório no Easypanel usando o `Dockerfile` incluído.
2. Configure a porta do serviço como **`80`**.
3. Monte um volume persistente em **`/app/data`** (para manter o banco SQLite).
4. Configure as variáveis de ambiente:

```env
PORT=80
DB_PATH=/app/data/database.db
ADMIN_EMAIL=seu-email-admin@dominio.com
ADMIN_PASSWORD=sua-senha-forte
NODE_ENV=production
```

## Webhook do Checkout

Envie um `POST` para:

```
https://seu-dominio.com/api/webhook/checkout
```

Com o JSON de pagamento aprovado (`order.paid`) contendo `customer`, `subscription_period` / `subscription` e `products`.

## Desenvolvimento Local

```bash
npm install
npm run build
PORT=80 ADMIN_EMAIL=admin@exemplo.com ADMIN_PASSWORD=123456 npm start
```
