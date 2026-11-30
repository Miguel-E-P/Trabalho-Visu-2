// Coisas compartilhadas pelas duas telas: constantes, setas de tendência, tooltip e os gráficos.
// Este arquivo é carregado como script normal (sem import), então tudo aqui fica global.

// chave usada no banco -> texto que aparece nos seletores
const METRICS={GERAL:'Média geral',CN:'Ciências da Natureza (NU_MEDIA_CN)',CH:'Ciências Humanas (NU_MEDIA_CH)',LP:'Linguagens e Códigos (NU_MEDIA_LP)',MT:'Matemática (NU_MEDIA_MT)',RED:'Redação (NU_MEDIA_RED)'};
// paleta do mapa, do mais claro (poucos alunos) ao mais escuro (muitos)
const GREENS=['#e9f5ec','#b7e0c1','#74c28b','#2f9a58','#0b5d2e'];
// o GeoJSON às vezes só traz o nome do estado, então preciso dessa tabela pra achar a sigla
const UF_NAME={'Acre':'AC','Alagoas':'AL','Amapá':'AP','Amazonas':'AM','Bahia':'BA','Ceará':'CE','Distrito Federal':'DF','Espírito Santo':'ES','Goiás':'GO','Maranhão':'MA','Mato Grosso':'MT','Mato Grosso do Sul':'MS','Minas Gerais':'MG','Pará':'PA','Paraíba':'PB','Paraná':'PR','Pernambuco':'PE','Piauí':'PI','Rio de Janeiro':'RJ','Rio Grande do Norte':'RN','Rio Grande do Sul':'RS','Rondônia':'RO','Roraima':'RR','Santa Catarina':'SC','São Paulo':'SP','Sergipe':'SE','Tocantins':'TO'};
// o ENEM por escola só tem as cinco notas a partir de 2009, e o arquivo vai até 2015
const YEARS=d3.range(2009,2016);

// setas de tendência: borda escura fina, halo branco e preenchimento, de baixo para cima
// (o halo branco evita que a seta suma em cima de um estado verde escuro)
// azul/laranja em vez de verde/vermelho pra quem tem daltonismo
const ARROW_UP='#0072B2',ARROW_DOWN='#D55E00';
function triLayers(up){
  const d=up?'M0,-6L6.5,5H-6.5Z':'M0,6L6.5,-5H-6.5Z',c=up?ARROW_UP:ARROW_DOWN;
  return [['#222',5],['#fff',3],[c,0]].map(([s,w])=>`<path d="${d}" fill="${s}" stroke="${s}" stroke-width="${w}" stroke-linejoin="round"/>`).join('');
}
// versão pequena da seta, pra usar no meio de texto (legenda e tabela)
const triIcon=up=>`<svg class="tri" viewBox="-10 -10 20 20" role="img" aria-label="${up?'subiu':'caiu'}">${triLayers(up)}</svg>`;

// tooltip único, criado uma vez e reaproveitado por todos os gráficos
const tip=d3.select('body').append('div').attr('class','tip');
const showTip=(e,h)=>tip.style('display','block').html(h).style('left',e.clientX+12+'px').style('top',e.clientY+12+'px');
const hideTip=()=>tip.style('display','none');

// barra lateral de navegação; os links são só hashes, quem troca de tela é o roteador do index
function sidebar(){
  document.body.insertAdjacentHTML('afterbegin',`<nav id="side" class="navbar-nav">
  <a href="#home"><span class="ic">🗺</span>Visão geral</a>
  <a href="#estado"><span class="ic">🏫</span>Estado → Escolas</a></nav>`);
}

// barras agrupadas: uma categoria por nota, e duas barras (ano inicial e final) em cada
function barChart(sel,rows,y0,y1){ // rows: [{k,a,b}]
  // m = margens do gráfico; o tamanho vem do próprio quadro, então redesenhar já se ajusta
  const el=d3.select(sel).html(''),{width:W,height:H}=el.node().getBoundingClientRect(),m={t:24,r:8,b:22,l:34};
  const svg=el.append('svg').attr('viewBox',`0 0 ${W} ${H}`);
  const anos=y0===y1?[y0]:[y0,y1]; // mesmo ano nas duas pontas: uma barra só
  // x0 separa as categorias, x1 separa as barras dentro de cada categoria
  const x0=d3.scaleBand(rows.map(r=>r.k),[m.l,W-m.r]).padding(.2),x1=d3.scaleBand(anos,[0,x0.bandwidth()]).padding(.05);
  // *1.1 só pra deixar uma folga no topo; o "||1" evita escala quebrada quando não tem dado
  const y=d3.scaleLinear([0,d3.max(rows,r=>Math.max(r.a||0,r.b||0))*1.1||1],[H-m.b,m.t]);
  svg.append('g').attr('class','axis').attr('transform',`translate(0,${H-m.b})`).call(d3.axisBottom(x0));
  svg.append('g').attr('class','axis').attr('transform',`translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5));
  const col=d3.scaleOrdinal(anos,anos.length>1?['#74c28b','#0b5d2e']:['#0b5d2e']);
  svg.append('g').selectAll('g').data(rows).join('g').attr('transform',r=>`translate(${x0(r.k)},0)`)
   // i=0 é o ano inicial (a), i=1 o final (b)
   .selectAll('rect').data(r=>anos.map((a,i)=>[a,i?r.b:r.a])).join('rect').attr('x',d=>x1(d[0])).attr('width',x1.bandwidth())
   .attr('y',d=>y(d[1]||0)).attr('height',d=>y(0)-y(d[1]||0)).attr('fill',d=>col(d[0]))
   .on('mousemove',(e,d)=>showTip(e,`${d[0]}: ${d[1]?.toFixed(1)}`)).on('mouseleave',hideTip);
  // legenda de cores no canto superior direito
  anos.forEach((a,i)=>{svg.append('rect').attr('x',W-90+i*45).attr('y',4).attr('width',8).attr('height',8).attr('fill',col(a));svg.append('text').attr('x',W-79+i*45).attr('y',12).attr('font-size',10).text(a)});
}

// linha da nota escolhida ao longo dos anos
function lineChart(sel,pts,label){ // pts: [{ano,v}]
  const el=d3.select(sel).html(''),{width:W,height:H}=el.node().getBoundingClientRect(),m={t:24,r:12,b:22,l:34};
  const v=pts.filter(p=>p.v!=null); // anos sem dado ficam de fora dos pontos
  // sem dados: só a mensagem, sem um SVG vazio ocupando o quadro
  if(!v.length){el.append('div').attr('class','text-muted small p-3').text('Sem dados para este filtro');return}
  const svg=el.append('svg').attr('viewBox',`0 0 ${W} ${H}`);
  const x=d3.scaleLinear(d3.extent(pts,p=>p.ano),[m.l,W-m.r]);
  // ±10 pontos de folga em volta do menor e do maior valor, senão a linha encosta nas bordas
  const y=d3.scaleLinear(d3.extent(v,p=>p.v).map((e,i)=>e+(i?10:-10)),[H-m.b,m.t]);
  svg.append('g').attr('class','axis').attr('transform',`translate(0,${H-m.b})`).call(d3.axisBottom(x).tickValues(pts.map(p=>p.ano)).tickFormat(d3.format('d')));
  svg.append('g').attr('class','axis').attr('transform',`translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5));
  svg.append('text').attr('x',m.l).attr('y',12).attr('font-size',11).text(label);
  // defined() faz a linha quebrar onde falta dado em vez de despencar pra zero
  svg.append('path').datum(pts).attr('fill','none').attr('stroke','#0b5d2e').attr('stroke-width',2.5).attr('d',d3.line().defined(p=>p.v!=null).x(p=>x(p.ano)).y(p=>y(p.v)));
  svg.selectAll('circle').data(v).join('circle').attr('cx',p=>x(p.ano)).attr('cy',p=>y(p.v)).attr('r',4).attr('fill','#0b5d2e')
   .on('mousemove',(e,p)=>showTip(e,`${p.ano}: ${p.v.toFixed(1)}`)).on('mouseleave',hideTip);
}
