# ENEM em perspectiva — Visual Analytics

Painel interativo para explorar a participação no ENEM e a evolução das médias das escolas brasileiras entre 2005 e 2015.

## 1. Executar o projeto

O projeto não usa servidor de aplicação, API própria ou banco de dados remoto. O CSV é carregado pelo navegador e consultado localmente com DuckDB-Wasm. Um servidor HTTP estático é necessário porque os navegadores bloqueiam alguns carregamentos de módulos e arquivos quando a página é aberta diretamente por `file://`.

1. Descompacte a pasta do projeto.
2. Abra um terminal dentro da pasta `enem-visual-analytics`.
3. No Windows, execute `iniciar.bat`; alternativamente, execute `python -m http.server 8000` no terminal.
4. Abra `http://localhost:8000` no navegador.

Cada execução precisa de conexão à internet para obter D3.js, DuckDB-Wasm e o GeoJSON dos estados. O arquivo CSV já está incluído na pasta `data/`.

## 2. Estrutura

```text
enem-visual-analytics/
├── index.html
├── styles.css
├── README.md
├── iniciar.bat
├── data/
│   └── MICRODADOS_ENEM_ESCOLA.csv
└── src/
    └── main.js
```

- `index.html`: estrutura, filtros e áreas das visualizações.
- `styles.css`: layout responsivo e identidade visual.
- `src/main.js`: inicialização do DuckDB-Wasm, consultas SQL, interações e gráficos D3.
- `data/MICRODADOS_ENEM_ESCOLA.csv`: arquivo fornecido para a análise, convertido de Latin-1 para UTF-8 sem alteração intencional dos valores ou do delimitador `;`.

## 3. Visualizações e interações

### Mapa coroplético

- Preenchimento: soma de `NU_PARTICIPANTES` em cada estado durante o intervalo selecionado.
- Escala: raiz quadrada, para reduzir a dominância visual dos estados com maior volume.
- Setas: azul para aumento, vermelho para queda e cinza para variação próxima de zero.
- Comparação da seta: primeiro e último ano com nota disponível para o indicador dentro do intervalo escolhido. Caso não existam pelo menos dois anos comparáveis, o mapa não inventa uma direção.
- Clique em um estado: atualiza os cartões e as visualizações laterais.
- Hover: mostra participações e a variação entre os anos comparados.
- Botão de visibilidade: oculta ou exibe os símbolos de variação.

O total no mapa representa **participações acumuladas**, não pessoas únicas. O mesmo estudante pode ser contado em anos diferentes, pois o arquivo está agregado por escola e ano.

### Painel de detalhes

- Cartões: participações, escolas distintas, média dos agregados anuais ponderados e diferença entre o primeiro e o último ano comparável.
- Série temporal: evolução da média ponderada do estado selecionado em comparação com o Brasil.
- Barras por dependência administrativa: Federal, Estadual, Municipal e Privada.
- Barras por localização: Urbana e Rural.

Os dois gráficos de barras usam o último ano com nota disponível para o indicador no intervalo selecionado.

## 4. Consultas e agregações

DuckDB-Wasm registra o CSV em seu sistema de arquivos virtual e cria a tabela `escolas` a partir de `read_csv_auto`. As consultas e transformações são executadas no navegador.

Para cada estado e ano, a média ponderada é calculada por:

```sql
SUM(nota_da_escola * NU_PARTICIPANTES)
/ NULLIF(SUM(NU_PARTICIPANTES), 0)
```

O numerador e o denominador consideram somente registros em que a nota do indicador está preenchida. Assim, escolas com mais participantes têm maior peso do que escolas com poucos participantes. Essa média é uma aproximação do desempenho dos participantes representados pelos registros, e não a média simples das escolas.

A série nacional é calculada diretamente sobre todos os registros do Brasil, com a mesma ponderação.

## 5. Características observadas no arquivo

A validação do CSV identificou:

- 172.305 registros;
- anos de 2005 a 2015;
- as 27 unidades da federação;
- um caso em que a chave `NU_ANO` + `CO_ESCOLA_EDUCACENSO` aparece mais de uma vez. O projeto mantém as linhas originais em vez de remover uma delas sem conhecer a regra de negócio.

A disponibilidade dos indicadores não é uniforme:

| Indicador | Anos com valores no arquivo | Tratamento no painel |
|---|---:|---|
| `NU_MEDIA_CN` | 2009–2015 | Série e comparação temporal |
| `NU_MEDIA_CH` | 2009–2015 | Série e comparação temporal |
| `NU_MEDIA_LP` | 2009–2015 | Série e comparação temporal |
| `NU_MEDIA_MT` | 2009–2015 | Série e comparação temporal |
| `NU_MEDIA_RED` | 2008–2015 | 2008 não entra na série temporal: seus valores estão em uma faixa numérica muito diferente dos anos posteriores |
| `NU_MEDIA_TOT` | 2005–2007 | Comparação limitada a 2005–2007 |
| `NU_MEDIA_OBJ` | 2008 | Omitido do seletor porque há apenas um ano disponível para comparação temporal |

Dados ausentes nunca são transformados em zero. A disponibilidade e o período usado em cada comparação são mostrados na interface.

## 6. Tecnologias e fontes auxiliares

- [D3.js](https://d3js.org/) para mapa, escalas, eixos, linhas, barras e interações.
- [DuckDB-Wasm](https://duckdb.org/docs/stable/clients/wasm/overview) para executar SQL no navegador, sem backend.
- [br-geojson](https://github.com/henriquemalvar/br-geojson) para os polígonos estaduais; o repositório documenta os metadados IBGE, a origem IBGE e a licença CC0 1.0. O GeoJSON é carregado do jsDelivr durante a execução.

## 7. Observações metodológicas

- A base é escolar, não individual. As notas representam médias das escolas, agregadas usando participantes como peso.
- A soma de participações ao longo de vários anos não deve ser interpretada como quantidade de pessoas distintas.
- A relação entre notas, dependência administrativa e localização é descritiva. Ela não demonstra causalidade.
- A comparação temporal de um indicador só ocorre quando existem valores em pelo menos dois anos do intervalo.
- O intervalo de anos controla o período usado no mapa e no painel. Os anos reais usados nas setas dependem da disponibilidade do indicador escolhido.
