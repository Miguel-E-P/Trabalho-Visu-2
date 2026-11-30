// Camada de dados: sobe o DuckDB direto no navegador, lê o CSV e monta as consultas SQL.
import * as duckdb from 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.29.0/+esm';
let conn; // conexão única, criada em initDB e usada por q()

// valores iniciais dos filtros; w=true quer dizer média ponderada por participantes
export const DEFAULTS={y0:2009,y1:2015,metric:'GERAL',dep:'',loc:'',porte:'',min:0,w:true};
// o estado dos filtros fica no sessionStorage pra sobreviver a um F5 (e o try é pra quando o navegador bloqueia)
export const loadState=()=>{try{return{...DEFAULTS,...JSON.parse(sessionStorage.getItem('enem')||'{}')}}catch(e){return{...DEFAULTS}}};
export const saveState=S=>{try{sessionStorage.setItem('enem',JSON.stringify(S))}catch(e){}};
// os textos têm que ser idênticos aos do CSV, senão o filtro de porte não acha nada
const PORTES=['De 1 a 30 alunos','De 31 a 60 alunos','De 61 a 90 alunos','Maior que 90 alunos'];

export async function initDB(msg=()=>{}){
  msg('Iniciando DuckDB-Wasm…');
  const b=await duckdb.selectBundle(duckdb.getJsDelivrBundles());
  // o worker vem de outro domínio (CDN), e o navegador não deixa criar Worker assim direto;
  // o truque é fazer um Blob local que só importa o script do CDN
  const url=URL.createObjectURL(new Blob([`importScripts("${b.mainWorker}");`],{type:'text/javascript'}));
  const db=new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING),new Worker(url));
  await db.instantiate(b.mainModule,b.pthreadWorker);URL.revokeObjectURL(url);
  msg('Baixando o CSV completo…');
  const res=await fetch('data/MICRODADOS_ENEM_ESCOLA.csv');
  if(!res.ok)throw new Error(`não foi possível abrir data/MICRODADOS_ENEM_ESCOLA.csv (HTTP ${res.status})`);
  await db.registerFileBuffer('enem.csv',new Uint8Array(await res.arrayBuffer()));
  conn=await db.connect();msg('Carregando tabela…');
  // renomeio as colunas pra nomes curtos (as consultas ficam bem menores) e já calculo a média geral
  // sample_size=-1 faz o DuckDB olhar o arquivo todo pra descobrir os tipos das colunas;
  // INSE eu forço como texto porque em alguns anos ele vem vazio e dava conflito de tipo
  await conn.query(`CREATE TABLE enem AS SELECT NU_ANO ano,SG_UF_ESCOLA uf,CO_MUNICIPIO_ESCOLA cod_mun,NO_MUNICIPIO_ESCOLA mun,
    CO_ESCOLA_EDUCACENSO cod_esc,NO_ESCOLA_EDUCACENSO escola,TP_DEPENDENCIA_ADM_ESCOLA dep,TP_LOCALIZACAO_ESCOLA loc,PORTE_ESCOLA porte,
    NU_PARTICIPANTES n,NU_MEDIA_CN CN,NU_MEDIA_CH CH,NU_MEDIA_LP LP,NU_MEDIA_MT MT,NU_MEDIA_RED RED,
    (NU_MEDIA_CN+NU_MEDIA_CH+NU_MEDIA_LP+NU_MEDIA_MT+NU_MEDIA_RED)/5 GERAL
    FROM read_csv('enem.csv',delim=';',header=true,sample_size=-1,types={'INSE':'VARCHAR'})
    -- uma linha por escola e ano: em duplicatas, fica a de mais participantes
    QUALIFY row_number() OVER (PARTITION BY CO_ESCOLA_EDUCACENSO,NU_ANO ORDER BY NU_PARTICIPANTES DESC)=1`);
}

// roda um SELECT e devolve um array de objetos simples
export async function q(sql){
  const rows=(await conn.query(sql)).toArray().map(r=>r.toJSON());
  // o DuckDB devolve inteiros grandes como BigInt, que o d3 e o toLocaleString não engolem bem
  for(const r of rows)for(const k in r)if(typeof r[k]==='bigint')r[k]=Number(r[k]);
  return rows;
}
// escapa aspas simples pra não quebrar o SQL (os filtros entram como texto na consulta)
const esc=s=>String(s).replace(/'/g,"''");
// só linhas com as 5 notas (2009+), mais os filtros do usuário
export const where=S=>['CN IS NOT NULL AND CH IS NOT NULL AND LP IS NOT NULL AND MT IS NOT NULL AND RED IS NOT NULL',
  S.dep&&`dep=${+S.dep}`,S.loc&&`loc=${+S.loc}`,S.porte&&`porte='${esc(S.porte)}'`,S.min>0&&`n>=${+S.min}`].filter(Boolean).join(' AND ');
// agregação da nota: média ponderada por participantes ou mediana entre escolas
// (o ::DOUBLE no divisor evita divisão inteira)
export const agg=(S,c)=>S.w?`SUM(${c}*n)/SUM(n::DOUBLE)`:`median(${c})`;
// a mesma agregação aplicada às seis notas de uma vez, cada uma com o alias do nome da métrica
export const aggAll=S=>['GERAL','CN','CH','LP','MT','RED'].map(c=>`${agg(S,c)} AS ${c}`).join(',');

// painel de filtros (botão ⚙ + caixinha que abre); existe um em cada tela, e "pre" evita ids repetidos
export function filterPanel(host,S,onChange,pre='f'){
  const opt=(arr,v)=>arr.map(([a,b])=>`<option value="${a}"${a==v?' selected':''}>${b}</option>`).join('');
  host.insertAdjacentHTML('beforeend',`<button id="${pre}-btn" class="btn btn-sm btn-outline-success ms-auto" title="Filtros">⚙ Filtros</button>
  <div id="${pre}-panel" class="fpanel d-none">
   <label>Dependência</label><select id="${pre}-dep" class="form-select form-select-sm">${opt([['','Todas'],[1,'Federal'],[2,'Estadual'],[3,'Municipal'],[4,'Privada']],S.dep)}</select>
   <label>Localização</label><select id="${pre}-loc" class="form-select form-select-sm">${opt([['','Todas'],[1,'Urbana'],[2,'Rural']],S.loc)}</select>
   <label>Porte</label><select id="${pre}-porte" class="form-select form-select-sm">${opt([['','Todos'],...PORTES.map(p=>[p,p])],S.porte)}</select>
   <label>Mín. participantes por escola/ano</label><select id="${pre}-min" class="form-select form-select-sm">${opt([0,30,50,100].map(x=>[x,x||'Sem mínimo']),S.min)}</select>
   <div class="form-check form-switch mt-2"><input class="form-check-input" type="checkbox" id="${pre}-w"${S.w?' checked':''}><label class="form-check-label" for="${pre}-w">Ponderar por participantes</label></div>
   <small class="text-muted">Desligado: mediana entre escolas.</small></div>`);
  const g=id=>host.querySelector(`#${pre}-${id}`);
  g('btn').onclick=()=>g('panel').classList.toggle('d-none');
  // cada controle grava no estado S, salva no sessionStorage e avisa a tela pra redesenhar
  const bind=(id,k,f)=>g(id).onchange=e=>{S[k]=f(e.target);saveState(S);onChange()};
  bind('dep','dep',t=>t.value);bind('loc','loc',t=>t.value);bind('porte','porte',t=>t.value);bind('min','min',t=>+t.value);bind('w','w',t=>t.checked);
  // devolve uma função que atualiza o painel a partir de S (usada ao trocar de tela)
  return()=>{g('dep').value=S.dep;g('loc').value=S.loc;g('porte').value=S.porte;g('min').value=S.min;g('w').checked=S.w};
}
