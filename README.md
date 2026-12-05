# Mota Neto Sistemas Inteligentes — Rota Fácil

Aplicação web para cadastro de clientes/endereços, importação de planilhas, gestão de motoristas e traçado/otimização automática de rotas de entrega com **OpenStreetMap**, **OSRM**, **Nominatim** e **ViaCEP**, sem necessidade de chave de API.

## Funcionalidades

- **Cadastro de Endereços e Depósitos**: preenchimento automático de rua, bairro, cidade e UF pelo CEP (ViaCEP), geocodificação automática (Nominatim) e ajuste fino manual do pino no mapa.
- **Importação em Lote**: suporte a planilhas `.csv` (padrão Excel brasileiro `;` ou `,`), `.xlsx` e `.xls`, com modelo pronto para download e pré-visualização antes de salvar.
- **Traçador e Otimizador de Rotas**:
  - Cálculo da melhor sequência de entregas (algoritmo Nearest Neighbor + 2-Opt sobre matriz de tempos reais do OSRM, com contingência offline Haversine).
  - Divisão geográfica automática entre múltiplos motoristas respeitando a capacidade (`max_stops`) de cada veículo.
  - Reordenação manual rápida (`↑` / `↓`) com recálculo imediato no mapa.
- **Links para Celular**: abertura direta no **Google Maps** (dividido automaticamente quando há mais de 9 paradas), **Waze** por parada e resumo pronto para copiar e enviar no **WhatsApp**.
- **Controle de Entregas e Histórico**: acompanhamento de status por parada (`Pendente`, `Em Rota`, `Entregue`, `Falha`), observações de entrega e persistência local em SQLite (`data/rotas.db`).

## Como Executar

```bash
# 1. Instalar dependências (raiz e frontend)
npm install
npm --prefix client install

# 2. Modo desenvolvimento (backend + frontend com hot reload)
npm run dev

# 3. Modo produção (gera build do frontend e sobe em http://localhost:3001)
npm run build
npm start

# 4. Rodar testes automatizados
npm test
```
