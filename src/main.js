import * as d3 from "d3";
import * as duckdb from "@duckdb/duckdb-wasm";

// Endereços e configurações fixas do projeto. Os arquivos de dados ficam no próprio projeto;
// somente as bibliotecas JavaScript e os limites geográficos são obtidos de CDNs públicos.
const CSV_URL = new URL("../data/MICRODADOS_ENEM_ESCOLA.csv", import.meta.url);
const STATES_GEOJSON_URL = "https://cdn.jsdelivr.net/gh/henriquemalvar/br-geojson@main/dist/estados.geojson";
const DUCKDB_FILE_NAME = "microdados_enem_escola.csv";
const YEARS = d3.range(2005, 2016);
const DEFAULT_START = 2005;
const DEFAULT_END = 2015;
const DEFAULT_METRIC = "NU_MEDIA_CN";

const METRICS = {
  NU_MEDIA_CN: {
    label: "Ciências da Natureza",
    shortLabel: "Ciências da Natureza",
    condition: "NU_ANO >= 2009",
    availability: "2009–2015",
    note: "Disponível de 2009 a 2015. A média estadual é ponderada por NU_PARTICIPANTES."
  },
  NU_MEDIA_CH: {
    label: "Ciências Humanas",
    shortLabel: "Ciências Humanas",
    condition: "NU_ANO >= 2009",
    availability: "2009–2015",
    note: "Disponível de 2009 a 2015. A média estadual é ponderada por NU_PARTICIPANTES."
  },
  NU_MEDIA_LP: {
    label: "Linguagens",
    shortLabel: "Linguagens",
    condition: "NU_ANO >= 2009",
    availability: "2009–2015",
    note: "Disponível de 2009 a 2015. A média estadual é ponderada por NU_PARTICIPANTES."
  },
  NU_MEDIA_MT: {
    label: "Matemática",
    shortLabel: "Matemática",
    condition: "NU_ANO >= 2009",
    availability: "2009–2015",
    note: "Disponível de 2009 a 2015. A média estadual é ponderada por NU_PARTICIPANTES."
  },
  NU_MEDIA_RED: {
    label: "Redação",
    shortLabel: "Redação",
    condition: "NU_ANO >= 2009",
    availability: "2009–2015 comparáveis",
    note: "O arquivo também contém Redação em 2008, mas esses valores ficam aproximadamente entre 29 e 80, enquanto os anos seguintes chegam a centenas. Para evitar uma comparação temporal enganosa, 2008 não entra na série nem nas setas."
  },
  NU_MEDIA_TOT: {
    label: "Média total (2005–2007)",
    shortLabel: "Média total",
    condition: "NU_ANO BETWEEN 2005 AND 2007",
    availability: "2005–2007",
    note: "A variável NU_MEDIA_TOT só está preenchida de 2005 a 2007 no arquivo. A comparação fica restrita aos anos disponíveis desse indicador."
  }
};

const UF_NAMES = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia",
  CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
  MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
  SE: "Sergipe", TO: "Tocantins"
};

const ADMIN_NAMES = { 1: "Federal", 2: "Estadual", 3: "Municipal", 4: "Privada" };
const LOCATION_NAMES = { 1: "Urbana", 2: "Rural" };
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const scoreFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedScoreFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "always" });

const app = {
  db: null,
  conn: null,
  geojson: null,
  features: [],
  selectedUF: "SP",
  startYear: DEFAULT_START,
  endYear: DEFAULT_END,
  metric: DEFAULT_METRIC,
  showArrows: true,
  aggregates: [],
  metricYears: [],
  comparisonStart: null,
  comparisonEnd: null,
  mapValues: new Map(),
  refreshInProgress: false,
  rowCount: 0
};

// Retorna os elementos da interface para manter as referências do DOM em um só lugar.
function getElements() {
  return {
    status: document.getElementById("data-status"),
    statusText: document.getElementById("status-text"),
    metric: document.getElementById("metric-select"),
    yearStart: document.getElementById("year-start"),
    yearEnd: document.getElementById("year-end"),
    state: document.getElementById("state-select"),
    arrows: document.getElementById("arrows-toggle"),
    arrowsLabel: document.getElementById("arrows-toggle-label"),
    reset: document.getElementById("reset-button"),
    metricNote: document.getElementById("metric-note"),
    mapSvg: document.getElementById("brazil-map"),
    mapWrap: document.getElementById("map-wrap"),
    mapTooltip: document.getElementById("map-tooltip"),
    mapLoading: document.getElementById("map-loading"),
    mapPeriod: document.getElementById("map-period-label"),
    mapFootnote: document.getElementById("map-footnote"),
    stateTitle: document.getElementById("selected-state-title"),
    stateSubtitle: document.getElementById("selected-state-subtitle"),
    kpiParticipants: document.getElementById("kpi-participants"),
    kpiParticipantsDetail: document.getElementById("kpi-participants-detail"),
    kpiSchools: document.getElementById("kpi-schools"),
    kpiAverage: document.getElementById("kpi-average"),
    kpiChange: document.getElementById("kpi-change"),
    kpiChangeDetail: document.getElementById("kpi-change-detail"),
    trend: document.getElementById("trend-chart"),
    trendCaption: document.getElementById("trend-caption"),
    stateLineLabel: document.getElementById("state-line-label"),
    network: document.getElementById("network-chart"),
    networkCaption: document.getElementById("network-caption"),
    location: document.getElementById("location-chart"),
    locationCaption: document.getElementById("location-caption"),
    qualityNote: document.getElementById("data-quality-note")
  };
}

const el = getElements();

// Atualiza o estado visual da inicialização e comunica erros ou conclusão ao leitor de tela.
function setStatus(kind, message) {
  el.status.classList.remove("ready", "error");
  if (kind === "ready") el.status.classList.add("ready");
  if (kind === "error") el.status.classList.add("error");
  el.statusText.textContent = message;
}

// Converte valores Arrow/DuckDB em objetos JavaScript simples, preservando números utilizáveis pelo D3.
function resultToRows(result) {
  return result.toArray().map((row) => {
    const plain = {};
    for (const field of result.schema.fields) {
      const value = row[field.name];
      plain[field.name] = typeof value === "bigint" ? Number(value) : value;
    }
    return plain;
  });
}

// Executa uma consulta SQL no banco DuckDB-Wasm e devolve suas linhas como objetos JavaScript.
async function queryRows(sql) {
  const result = await app.conn.query(sql);
  return resultToRows(result);
}

// Inicializa DuckDB-Wasm no navegador, seleciona uma variante WebAssembly compatível e abre um banco em memória.
async function initializeDuckDB() {
  setStatus("loading", "Inicializando DuckDB-Wasm…");
  const bundles = duckdb.getJsDelivrBundles();
  const bundle = await duckdb.selectBundle(bundles);
  const workerUrl = URL.createObjectURL(
    new Blob([`importScripts("${bundle.mainWorker}");`], { type: "text/javascript" })
  );
  const worker = new Worker(workerUrl);
  app.db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
  await app.db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(workerUrl);
  await app.db.open({
    path: ":memory:",
    query: { castBigIntToDouble: true, castDecimalToDouble: true }
  });
  app.conn = await app.db.connect();
}

// Faz o download do CSV do próprio projeto, registra seus bytes no sistema de arquivos virtual e cria a tabela escolas.
async function loadDataset() {
  setStatus("loading", "Carregando 172 mil registros…");
  const response = await fetch(CSV_URL);
  if (!response.ok) throw new Error(`Não foi possível carregar o CSV (${response.status}).`);
  const buffer = await response.arrayBuffer();
  await app.db.registerFileBuffer(DUCKDB_FILE_NAME, new Uint8Array(buffer));
  await app.conn.query(`
    CREATE TABLE escolas AS
    SELECT *
    FROM read_csv_auto('${DUCKDB_FILE_NAME}', delim = ';', header = true, sample_size = -1);
  `);
  const summary = await queryRows(`
    SELECT
      COUNT(*) AS total_rows,
      COUNT(DISTINCT SG_UF_ESCOLA) AS total_ufs,
      MIN(NU_ANO) AS min_year,
      MAX(NU_ANO) AS max_year
    FROM escolas;
  `);
  const duplicateSummary = await queryRows(`
    SELECT COUNT(*) AS duplicate_school_year_keys
    FROM (
      SELECT NU_ANO, CO_ESCOLA_EDUCACENSO
      FROM escolas
      GROUP BY NU_ANO, CO_ESCOLA_EDUCACENSO
      HAVING COUNT(*) > 1
    ) repeated;
  `);
  const info = summary[0];
  app.rowCount = Number(info.total_rows);
  el.qualityNote.textContent = `${numberFormat.format(info.total_rows)} registros, ${info.total_ufs} UFs e ${info.min_year}–${info.max_year}. Foram encontrados ${duplicateSummary[0].duplicate_school_year_keys} caso(s) com chave escola-ano repetida; nenhum registro foi descartado automaticamente.`;
}

// Busca as geometrias dos 27 estados brasileiros e valida se o arquivo remoto tem o formato GeoJSON esperado.
async function loadBrazilGeometry() {
  setStatus("loading", "Carregando limites estaduais…");
  const response = await fetch(STATES_GEOJSON_URL);
  if (!response.ok) throw new Error(`Não foi possível carregar os limites estaduais (${response.status}).`);
  const geojson = await response.json();
  if (!geojson || !Array.isArray(geojson.features) || geojson.features.length < 27) {
    throw new Error("O arquivo geográfico não contém os 27 estados esperados.");
  }
  app.geojson = geojson;
  app.features = geojson.features;
}

// Retorna a sigla de uma unidade federativa a partir das propriedades do GeoJSON utilizado pelo mapa.
function featureUF(feature) {
  const props = feature.properties || {};
  const direct = props.sigla || props.SIGLA || props.uf || props.UF || props.abbrev;
  if (direct) return String(direct).toUpperCase();
  const key = props["hc-key"] || props["hc_key"] || "";
  return String(key).split("-").pop().toUpperCase();
}

// Preenche os seletores de anos e estados usando os anos do arquivo e a lista de unidades federativas.
function populateControls() {
  const options = YEARS.map((year) => `<option value="${year}">${year}</option>`).join("");
  el.yearStart.innerHTML = options;
  el.yearEnd.innerHTML = options;
  el.yearStart.value = String(app.startYear);
  el.yearEnd.value = String(app.endYear);
  const states = Object.entries(UF_NAMES)
    .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
    .map(([uf, name]) => `<option value="${uf}">${name} (${uf})</option>`)
    .join("");
  el.state.innerHTML = states;
  el.state.value = app.selectedUF;
  el.metric.value = app.metric;
  [el.metric, el.yearStart, el.yearEnd, el.state, el.arrows, el.reset].forEach((control) => {
    control.disabled = false;
  });
  el.arrows.setAttribute("aria-pressed", String(app.showArrows));
  el.arrowsLabel.textContent = app.showArrows ? "Ocultar setas" : "Mostrar setas";
}

// Cria a consulta de médias ponderadas por participantes para cada estado e ano, incluindo uma linha nacional.
function buildAnnualAggregationSQL(startYear, endYear, metricKey) {
  const metric = METRICS[metricKey];
  const metricColumn = metricKey;
  const validScore = `CASE WHEN ${metric.condition} THEN TRY_CAST(${metricColumn} AS DOUBLE) ELSE NULL END`;
  return `
    WITH base AS (
      SELECT
        CAST(NU_ANO AS INTEGER) AS year,
        SG_UF_ESCOLA AS uf,
        CO_ESCOLA_EDUCACENSO AS school_id,
        COALESCE(TRY_CAST(NU_PARTICIPANTES AS DOUBLE), 0) AS participants,
        ${validScore} AS score
      FROM escolas
      WHERE NU_ANO BETWEEN ${startYear} AND ${endYear}
    ),
    state_year AS (
      SELECT
        year,
        uf,
        SUM(participants) AS participants,
        COUNT(DISTINCT school_id) AS schools,
        SUM(CASE WHEN score IS NOT NULL THEN score * participants END)
          / NULLIF(SUM(CASE WHEN score IS NOT NULL THEN participants END), 0) AS score
      FROM base
      GROUP BY year, uf
    ),
    brazil_year AS (
      SELECT
        year,
        SUM(participants) AS participants,
        COUNT(DISTINCT school_id) AS schools,
        SUM(CASE WHEN score IS NOT NULL THEN score * participants END)
          / NULLIF(SUM(CASE WHEN score IS NOT NULL THEN participants END), 0) AS score
      FROM base
      GROUP BY year
    )
    SELECT year, uf, participants, schools, score FROM state_year
    UNION ALL
    SELECT year, 'BR' AS uf, participants, schools, score FROM brazil_year
    ORDER BY year, uf;
  `;
}

// Cria uma consulta para obter o número de escolas distintas e as participações acumuladas do estado no período.
function buildStateTotalsSQL(startYear, endYear, uf) {
  return `
    SELECT
      COUNT(DISTINCT CO_ESCOLA_EDUCACENSO) AS schools,
      SUM(TRY_CAST(NU_PARTICIPANTES AS DOUBLE)) AS participants,
      COUNT(*) AS records
    FROM escolas
    WHERE SG_UF_ESCOLA = '${uf}'
      AND NU_ANO BETWEEN ${startYear} AND ${endYear};
  `;
}

// Cria a consulta dos desempenhos por dependência administrativa e localização no último ano comparável do indicador.
function buildBreakdownSQL(year, uf, metricKey) {
  const metric = METRICS[metricKey];
  const validScore = `CASE WHEN ${metric.condition} THEN TRY_CAST(${metricKey} AS DOUBLE) ELSE NULL END`;
  return `
    WITH base AS (
      SELECT
        TP_DEPENDENCIA_ADM_ESCOLA AS admin_code,
        TP_LOCALIZACAO_ESCOLA AS location_code,
        COALESCE(TRY_CAST(NU_PARTICIPANTES AS DOUBLE), 0) AS participants,
        ${validScore} AS score
      FROM escolas
      WHERE SG_UF_ESCOLA = '${uf}' AND NU_ANO = ${year}
    ),
    network AS (
      SELECT 'network' AS kind, CAST(admin_code AS VARCHAR) AS category,
        SUM(score * participants) / NULLIF(SUM(participants), 0) AS score,
        SUM(participants) AS participants
      FROM base WHERE score IS NOT NULL
      GROUP BY admin_code
    ),
    location AS (
      SELECT 'location' AS kind, CAST(location_code AS VARCHAR) AS category,
        SUM(score * participants) / NULLIF(SUM(participants), 0) AS score,
        SUM(participants) AS participants
      FROM base WHERE score IS NOT NULL
      GROUP BY location_code
    )
    SELECT * FROM network
    UNION ALL
    SELECT * FROM location;
  `;
}

// Calcula os agregados de estado e Brasil para o recorte atual e define os anos efetivamente comparáveis do indicador.
async function loadAggregates() {
  const sql = buildAnnualAggregationSQL(app.startYear, app.endYear, app.metric);
  app.aggregates = await queryRows(sql);
  const brazilRows = app.aggregates
    .filter((row) => row.uf === "BR" && row.score !== null && Number.isFinite(Number(row.score)))
    .sort((a, b) => a.year - b.year);
  app.metricYears = [...new Set(brazilRows.map((row) => Number(row.year)))];
  app.comparisonStart = app.metricYears.length >= 2 ? app.metricYears[0] : null;
  app.comparisonEnd = app.metricYears.length >= 2 ? app.metricYears[app.metricYears.length - 1] : null;
}

// Constrói os dados por estado, somando participações ao longo do intervalo e relacionando as médias dos anos de comparação.
function calculateMapValues() {
  const stateRows = app.aggregates.filter((row) => row.uf !== "BR");
  const result = new Map();
  for (const uf of Object.keys(UF_NAMES)) {
    const rows = stateRows.filter((row) => row.uf === uf);
    const participants = d3.sum(rows, (row) => Number(row.participants) || 0);
    const first = app.comparisonStart === null ? null : rows.find((row) => Number(row.year) === app.comparisonStart);
    const last = app.comparisonEnd === null ? null : rows.find((row) => Number(row.year) === app.comparisonEnd);
    const firstScore = first && first.score !== null ? Number(first.score) : null;
    const lastScore = last && last.score !== null ? Number(last.score) : null;
    const delta = firstScore === null || lastScore === null ? null : lastScore - firstScore;
    result.set(uf, { uf, participants, firstScore, lastScore, delta });
  }
  app.mapValues = result;
}

// Formata números grandes para leitura compacta nos cartões e tooltips.
function formatCompact(value) {
  if (!Number.isFinite(Number(value))) return "—";
  return numberFormat.format(Number(value));
}

// Formata uma média ou diferença de nota com uma casa decimal e sinal explícito quando necessário.
function formatScore(value, signed = false) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return signed ? signedScoreFormat.format(Number(value)) : scoreFormat.format(Number(value));
}

// Retorna as médias estaduais ou nacionais de uma série, eliminando anos sem nota registrada.
function seriesFor(uf) {
  return app.aggregates
    .filter((row) => row.uf === uf && row.score !== null && Number.isFinite(Number(row.score)))
    .sort((a, b) => Number(a.year) - Number(b.year))
    .map((row) => ({ year: Number(row.year), score: Number(row.score) }));
}

// Seleciona a cor e o símbolo de cada variação: azul para aumento, vermelho para queda e cinza para estabilidade.
function arrowStyle(delta) {
  if (delta === null || !Number.isFinite(Number(delta))) return { glyph: "·", color: "#9aa49d", label: "Sem comparação disponível" };
  if (delta > 0.05) return { glyph: "↑", color: "#2878c7", label: "Aumento" };
  if (delta < -0.05) return { glyph: "↓", color: "#d34e4e", label: "Queda" };
  return { glyph: "—", color: "#8d9890", label: "Variação próxima de zero" };
}

// Exibe um tooltip com participação e variação quando o usuário passa o ponteiro sobre um estado.
function showMapTooltip(event, feature) {
  const uf = featureUF(feature);
  const data = app.mapValues.get(uf);
  const title = UF_NAMES[uf] || feature.properties?.nome || uf;
  const total = data ? formatCompact(data.participants) : "—";
  let scoreText = "Sem duas notas disponíveis no intervalo";
  if (data && data.firstScore !== null && data.lastScore !== null) {
    scoreText = `${formatScore(data.firstScore)} → ${formatScore(data.lastScore)} (${formatScore(data.delta, true)})`;
  }
  el.mapTooltip.innerHTML = `
    <strong>${title} (${uf})</strong>
    <div><span>Participações</span><b>${total}</b></div>
    <div><span>${METRICS[app.metric].shortLabel}</span><b>${scoreText}</b></div>
  `;
  const [x, y] = d3.pointer(event, el.mapWrap);
  const left = Math.max(8, Math.min(x + 14, el.mapWrap.clientWidth - 238));
  const top = Math.max(8, Math.min(y + 12, el.mapWrap.clientHeight - 92));
  el.mapTooltip.style.left = `${left}px`;
  el.mapTooltip.style.top = `${top}px`;
  el.mapTooltip.hidden = false;
}

// Esconde o tooltip quando o ponteiro deixa o mapa ou quando o usuário seleciona outro indicador.
function hideMapTooltip() {
  el.mapTooltip.hidden = true;
}

// Desenha o mapa coroplético e sobrepõe os símbolos de variação às geometrias dos estados.
function renderMap() {
  if (!app.geojson) return;
  const width = 760;
  const height = 450;
  const svg = d3.select(el.mapSvg).attr("viewBox", `0 0 ${width} ${height}`);
  svg.selectAll("*").remove();
  const projection = d3.geoMercator().fitSize([width - 24, height - 20], app.geojson);
  const path = d3.geoPath(projection);
  const maxParticipants = d3.max([...app.mapValues.values()], (d) => d.participants) || 1;
  const color = d3.scaleSqrt().domain([0, maxParticipants]).range(["#f0f6ec", "#174b37"]);
  const layer = svg.append("g");

  layer.selectAll("path.state-shape")
    .data(app.features, (feature) => featureUF(feature))
    .join("path")
    .attr("class", (feature) => `state-shape${featureUF(feature) === app.selectedUF ? " selected" : ""}`)
    .attr("d", path)
    .attr("fill", (feature) => color(app.mapValues.get(featureUF(feature))?.participants || 0))
    .on("mouseenter", (event, feature) => showMapTooltip(event, feature))
    .on("mousemove", (event, feature) => showMapTooltip(event, feature))
    .on("mouseleave", hideMapTooltip)
    .on("click", (event, feature) => {
      event.stopPropagation();
      selectState(featureUF(feature));
      showMapTooltip(event, feature);
    });

  const labels = app.features.map((feature) => {
    const uf = featureUF(feature);
    const center = path.centroid(feature);
    return { uf, center, data: app.mapValues.get(uf) };
  }).filter((d) => Number.isFinite(d.center[0]) && Number.isFinite(d.center[1]));

  if (app.showArrows) {
    layer.selectAll("text.state-symbol")
      .data(labels)
      .join("text")
      .attr("class", "state-symbol")
      .attr("x", (d) => d.center[0])
      .attr("y", (d) => d.center[1] - 5)
      .attr("font-size", 15)
      .attr("fill", (d) => arrowStyle(d.data?.delta ?? null).color)
      .text((d) => arrowStyle(d.data?.delta ?? null).glyph);
  }

  layer.selectAll("text.state-code")
    .data(labels)
    .join("text")
    .attr("class", "state-code")
    .attr("x", (d) => d.center[0])
    .attr("y", (d) => d.center[1] + (app.showArrows ? 10 : 0))
    .text((d) => d.uf);

  el.mapLoading.hidden = true;
  const values = [...app.mapValues.values()].map((d) => d.participants);
  const minValue = d3.min(values) || 0;
  const maxValue = d3.max(values) || 0;
  el.mapPeriod.textContent = `${app.startYear}–${app.endYear} · participações acumuladas`;
  if (app.comparisonStart !== null && app.comparisonEnd !== null) {
    el.mapFootnote.textContent = `A cor representa participações acumuladas de ${app.startYear} a ${app.endYear}. As setas comparam ${app.comparisonStart} → ${app.comparisonEnd}, primeiros e últimos anos com notas disponíveis para ${METRICS[app.metric].shortLabel}. Escala de cor: raiz quadrada; ${formatCompact(minValue)} a ${formatCompact(maxValue)} participações por estado.`;
  } else {
    el.mapFootnote.textContent = `A cor representa participações acumuladas de ${app.startYear} a ${app.endYear}. Não há dois anos com notas disponíveis para comparar ${METRICS[app.metric].shortLabel} neste recorte; os símbolos não indicam tendência.`;
  }
}

// Atualiza o cartão de indicadores para o estado selecionado usando totais do período e médias anuais comparáveis.
async function renderKPIs(stateSeries) {
  const totals = await queryRows(buildStateTotalsSQL(app.startYear, app.endYear, app.selectedUF));
  const total = totals[0] || { schools: 0, participants: 0 };
  const meanOfAnnualMeans = stateSeries.length ? d3.mean(stateSeries, (d) => d.score) : null;
  const first = app.comparisonStart === null ? null : stateSeries.find((d) => d.year === app.comparisonStart);
  const last = app.comparisonEnd === null ? null : stateSeries.find((d) => d.year === app.comparisonEnd);
  const delta = first && last ? last.score - first.score : null;

  el.kpiParticipants.textContent = formatCompact(total.participants);
  el.kpiParticipantsDetail.textContent = `${app.startYear}–${app.endYear} · participações`;
  el.kpiSchools.textContent = formatCompact(total.schools);
  el.kpiAverage.textContent = formatScore(meanOfAnnualMeans);
  el.kpiChange.textContent = delta === null ? "—" : formatScore(delta, true);
  el.kpiChange.style.color = delta === null ? "var(--green-900)" : (delta >= 0 ? "var(--blue)" : "var(--red)");
  el.kpiChangeDetail.textContent = delta === null
    ? "menos de dois anos comparáveis"
    : `${app.comparisonStart} → ${app.comparisonEnd}`;
}

// Desenha a série temporal de um estado e a referência nacional com eixos, linhas, pontos e tooltips nativos.
function renderTrendChart(stateSeries, brazilSeries) {
  const container = el.trend;
  container.innerHTML = "";
  const width = Math.max(290, container.clientWidth || 520);
  const height = 205;
  const margin = { top: 12, right: 12, bottom: 29, left: 42 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const data = [...stateSeries, ...brazilSeries];
  if (!data.length) {
    container.innerHTML = '<div class="chart-empty">Não há notas para este indicador e intervalo.</div>';
    return;
  }
  const svg = d3.select(container).append("svg").attr("width", "100%").attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);
  const xDomain = app.startYear === app.endYear ? [app.startYear - .5, app.endYear + .5] : [app.startYear, app.endYear];
  const yExtent = d3.extent(data, (d) => d.score);
  const yPadding = Math.max((yExtent[1] - yExtent[0]) * .14, 2);
  const x = d3.scaleLinear().domain(xDomain).range([margin.left, margin.left + plotWidth]);
  const y = d3.scaleLinear().domain([Math.max(0, yExtent[0] - yPadding), yExtent[1] + yPadding]).nice().range([margin.top + plotHeight, margin.top]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-plotWidth).tickFormat(d3.format(".0f")))
    .call((g) => g.selectAll(".tick line").attr("class", "grid-line"))
    .call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${margin.top + plotHeight})`)
    .call(d3.axisBottom(x).ticks(Math.min(7, app.endYear - app.startYear + 1)).tickFormat(d3.format("d")));

  const line = d3.line().defined((d) => Number.isFinite(d.score)).x((d) => x(d.year)).y((d) => y(d.score));
  const series = [
    { key: "brazil", data: brazilSeries, color: "#9da8a0", dash: "5 4", label: "Brasil" },
    { key: "state", data: stateSeries, color: "#236447", dash: null, label: UF_NAMES[app.selectedUF] || app.selectedUF }
  ];
  for (const entry of series) {
    svg.append("path").datum(entry.data).attr("fill", "none").attr("stroke", entry.color)
      .attr("stroke-width", entry.key === "state" ? 2.5 : 1.8)
      .attr("stroke-dasharray", entry.dash || null).attr("d", line);
    svg.selectAll(`circle.${entry.key}-point`).data(entry.data).join("circle")
      .attr("cx", (d) => x(d.year)).attr("cy", (d) => y(d.score)).attr("r", entry.key === "state" ? 3.1 : 2.4)
      .attr("fill", entry.color).attr("stroke", "#fff").attr("stroke-width", 1)
      .append("title").text((d) => `${entry.label} · ${d.year}: ${formatScore(d.score)}`);
  }
  el.stateLineLabel.textContent = UF_NAMES[app.selectedUF] || app.selectedUF;
  el.trendCaption.textContent = `${UF_NAMES[app.selectedUF] || app.selectedUF} × Brasil · média anual ponderada`;
}

// Desenha um gráfico horizontal para comparar a nota ponderada entre categorias de dependência ou localização.
function renderBarChart(container, data, labels, emptyMessage) {
  container.innerHTML = "";
  const valid = data.filter((d) => Number.isFinite(Number(d.score)));
  if (!valid.length) {
    container.innerHTML = `<div class="chart-empty">${emptyMessage}</div>`;
    return;
  }
  const width = Math.max(250, container.clientWidth || 300);
  const height = Math.max(130, container.clientHeight || 150);
  const margin = { top: 5, right: 34, bottom: 23, left: 76 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxScore = d3.max(valid, (d) => Number(d.score)) || 1;
  const x = d3.scaleLinear().domain([0, maxScore * 1.12]).nice().range([margin.left, margin.left + plotWidth]);
  const y = d3.scaleBand().domain(valid.map((d) => d.categoryLabel)).range([margin.top, margin.top + plotHeight]).padding(.23);
  const svg = d3.select(container).append("svg").attr("width", "100%").attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${margin.top + plotHeight})`)
    .call(d3.axisBottom(x).ticks(4).tickSize(-plotHeight).tickFormat(d3.format(".0f")))
    .call((g) => g.selectAll(".tick line").attr("class", "grid-line"))
    .call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "axis").attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).tickSize(0)).call((g) => g.select(".domain").remove());
  const barColors = ["#477e61", "#6b9876", "#98b69a", "#285c44"];
  svg.selectAll("rect.value-bar").data(valid).join("rect")
    .attr("class", "value-bar").attr("x", margin.left)
    .attr("y", (d) => y(d.categoryLabel) + y.bandwidth() * .12)
    .attr("width", (d) => Math.max(0, x(Number(d.score)) - margin.left))
    .attr("height", y.bandwidth() * .76).attr("rx", 3)
    .attr("fill", (d, i) => barColors[i % barColors.length])
    .append("title").text((d) => `${d.categoryLabel}: ${formatScore(d.score)} · ${formatCompact(d.participants)} participações`);
  svg.selectAll("text.bar-value").data(valid).join("text")
    .attr("class", "chart-value-label").attr("x", (d) => x(Number(d.score)) + 5)
    .attr("y", (d) => y(d.categoryLabel) + y.bandwidth() / 2 + 3)
    .text((d) => formatScore(d.score));
}

// Consulta a dependência administrativa e a localização para o estado selecionado no último ano com nota comparável.
async function renderBreakdowns() {
  if (app.comparisonEnd === null) {
    renderBarChart(el.network, [], [], "Sem ano comparável.");
    renderBarChart(el.location, [], [], "Sem ano comparável.");
    el.networkCaption.textContent = "Sem nota no intervalo";
    el.locationCaption.textContent = "Sem nota no intervalo";
    return;
  }
  const rows = await queryRows(buildBreakdownSQL(app.comparisonEnd, app.selectedUF, app.metric));
  const network = rows.filter((d) => d.kind === "network").map((d) => ({
    categoryLabel: ADMIN_NAMES[Number(d.category)] || `Código ${d.category}`,
    score: Number(d.score), participants: Number(d.participants)
  })).sort((a, b) => ["Federal", "Estadual", "Municipal", "Privada"].indexOf(a.categoryLabel) - ["Federal", "Estadual", "Municipal", "Privada"].indexOf(b.categoryLabel));
  const location = rows.filter((d) => d.kind === "location").map((d) => ({
    categoryLabel: LOCATION_NAMES[Number(d.category)] || `Código ${d.category}`,
    score: Number(d.score), participants: Number(d.participants)
  })).sort((a, b) => a.categoryLabel.localeCompare(b.categoryLabel, "pt-BR"));
  renderBarChart(el.network, network, ADMIN_NAMES, "Sem notas por dependência administrativa.");
  renderBarChart(el.location, location, LOCATION_NAMES, "Sem notas por localização.");
  el.networkCaption.textContent = `Média ponderada · ${app.comparisonEnd}`;
  el.locationCaption.textContent = `Média ponderada · ${app.comparisonEnd}`;
}

// Atualiza o painel lateral inteiro para o estado selecionado, incluindo série temporal, indicadores e comparações.
async function renderDetails() {
  const stateSeries = seriesFor(app.selectedUF);
  const brazilSeries = seriesFor("BR");
  el.stateTitle.textContent = UF_NAMES[app.selectedUF] || app.selectedUF;
  el.stateSubtitle.textContent = `UF ${app.selectedUF} · ${app.startYear}–${app.endYear}`;
  await renderKPIs(stateSeries);
  renderTrendChart(stateSeries, brazilSeries);
  await renderBreakdowns();
}

// Atualiza os agregados e todas as visualizações depois de uma alteração de filtro, sem recarregar os dados originais.
async function refreshDashboard() {
  if (app.refreshInProgress) return;
  app.refreshInProgress = true;
  setStatus("loading", "Atualizando consultas…");
  try {
    await loadAggregates();
    calculateMapValues();
    renderMap();
    await renderDetails();
    updateMetricNote();
    setStatus("ready", `${formatCompact(app.rowCount)} registros · consulta local`);
  } catch (error) {
    console.error(error);
    setStatus("error", "Falha ao atualizar a análise");
    el.metricNote.textContent = `Erro ao consultar os dados: ${error.message}`;
    el.metricNote.classList.add("warning");
  } finally {
    app.refreshInProgress = false;
  }
}

// Explica os anos realmente cobertos pelo indicador e os anos usados para calcular as setas.
function updateMetricNote() {
  const metric = METRICS[app.metric];
  let message = `${metric.note} Intervalo selecionado: ${app.startYear}–${app.endYear}.`;
  if (app.metricYears.length >= 2) {
    message += ` A variação no mapa compara ${app.comparisonStart} com ${app.comparisonEnd}, os anos disponíveis mais distantes dentro desse intervalo.`;
    el.metricNote.classList.remove("warning");
  } else if (app.metricYears.length === 1) {
    message += ` Só há notas em ${app.metricYears[0]} neste intervalo; não é possível calcular uma tendência.`;
    el.metricNote.classList.add("warning");
  } else {
    message += " Não há notas deste indicador no intervalo selecionado; as setas ficam sem comparação.";
    el.metricNote.classList.add("warning");
  }
  el.metricNote.textContent = message;
}

// Define um novo estado e atualiza os gráficos e o destaque no mapa sem alterar os outros filtros.
async function selectState(uf) {
  if (!UF_NAMES[uf] || app.selectedUF === uf) return;
  app.selectedUF = uf;
  el.state.value = uf;
  renderMap();
  hideMapTooltip();
  await renderDetails();
}

// Instala os eventos dos filtros de indicador, intervalo, estado, visibilidade das setas e restauração.
function bindEvents() {
  el.metric.addEventListener("change", async () => {
    app.metric = el.metric.value;
    await refreshDashboard();
  });
  el.yearStart.addEventListener("change", async () => {
    app.startYear = Number(el.yearStart.value);
    if (app.startYear > app.endYear) {
      app.endYear = app.startYear;
      el.yearEnd.value = String(app.endYear);
    }
    await refreshDashboard();
  });
  el.yearEnd.addEventListener("change", async () => {
    app.endYear = Number(el.yearEnd.value);
    if (app.endYear < app.startYear) {
      app.startYear = app.endYear;
      el.yearStart.value = String(app.startYear);
    }
    await refreshDashboard();
  });
  el.state.addEventListener("change", () => selectState(el.state.value));
  el.arrows.addEventListener("click", () => {
    app.showArrows = !app.showArrows;
    el.arrows.setAttribute("aria-pressed", String(app.showArrows));
    el.arrowsLabel.textContent = app.showArrows ? "Ocultar setas" : "Mostrar setas";
    renderMap();
  });
  el.reset.addEventListener("click", async () => {
    app.metric = DEFAULT_METRIC;
    app.selectedUF = "SP";
    el.state.value = app.selectedUF;
    app.startYear = DEFAULT_START;
    app.endYear = DEFAULT_END;
    app.showArrows = true;
    el.metric.value = app.metric;
    el.yearStart.value = String(app.startYear);
    el.yearEnd.value = String(app.endYear);
    el.arrows.setAttribute("aria-pressed", "true");
    el.arrowsLabel.textContent = "Ocultar setas";
    await refreshDashboard();
  });
  window.addEventListener("resize", () => {
    renderMap();
    renderTrendChart(seriesFor(app.selectedUF), seriesFor("BR"));
    // Os gráficos pequenos são redesenhados com as dimensões atuais do painel.
    renderBreakdowns().catch((error) => console.error(error));
  });
}

// Inicia banco, arquivo e geometrias, habilita os controles e apresenta a primeira visão com o intervalo completo.
async function startApplication() {
  bindEvents();
  try {
    await initializeDuckDB();
    await loadDataset();
    await loadBrazilGeometry();
    populateControls();
    setStatus("loading", "Calculando agregações iniciais…");
    await refreshDashboard();
  } catch (error) {
    console.error(error);
    setStatus("error", "Não foi possível iniciar");
    el.mapLoading.innerHTML = `<strong>Não foi possível carregar a análise.</strong><span>${error.message}</span><span>Confirme que o projeto está sendo servido por HTTP e que há conexão para carregar DuckDB-Wasm e os limites estaduais.</span>`;
    el.metricNote.textContent = error.message;
    el.metricNote.classList.add("warning");
  }
}

startApplication();
