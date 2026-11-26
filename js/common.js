const METRICS={GERAL:'Média geral',CN:'Ciências da Natureza (NU_MEDIA_CN)',CH:'Ciências Humanas (NU_MEDIA_CH)',LP:'Linguagens e Códigos (NU_MEDIA_LP)',MT:'Matemática (NU_MEDIA_MT)',RED:'Redação (NU_MEDIA_RED)'};
const GREENS=['#e9f5ec','#b7e0c1','#74c28b','#2f9a58','#0b5d2e'];
const UF_NAME={'Acre':'AC','Alagoas':'AL','Amapá':'AP','Amazonas':'AM','Bahia':'BA','Ceará':'CE','Distrito Federal':'DF','Espírito Santo':'ES','Goiás':'GO','Maranhão':'MA','Mato Grosso':'MT','Mato Grosso do Sul':'MS','Minas Gerais':'MG','Pará':'PA','Paraíba':'PB','Paraná':'PR','Pernambuco':'PE','Piauí':'PI','Rio de Janeiro':'RJ','Rio Grande do Norte':'RN','Rio Grande do Sul':'RS','Rondônia':'RO','Roraima':'RR','Santa Catarina':'SC','São Paulo':'SP','Sergipe':'SE','Tocantins':'TO'};
const YEARS=d3.range(2009,2016);
const tip=d3.select('body').append('div').attr('class','tip');
const showTip=(e,h)=>tip.style('display','block').html(h).style('left',e.clientX+12+'px').style('top',e.clientY+12+'px');
const hideTip=()=>tip.style('display','none');
function sidebar(on){
  document.body.insertAdjacentHTML('afterbegin',`<nav id="side" class="navbar-nav">
  <a href="index.html" class="${on=='home'?'on':''}"><span class="ic">🗺</span>Visão geral</a>
  <a href="estado.html" class="${on=='uf'?'on':''}"><span class="ic">🏫</span>Estado → Escolas</a></nav>`);
}
function barChart(sel,rows,y0,y1){ // rows: [{k,a,b}]
  const el=d3.select(sel).html(''),{width:W,height:H}=el.node().getBoundingClientRect(),m={t:24,r:8,b:22,l:34};
  const svg=el.append('svg').attr('viewBox',`0 0 ${W} ${H}`);
  const x0=d3.scaleBand(rows.map(r=>r.k),[m.l,W-m.r]).padding(.2),x1=d3.scaleBand([y0,y1],[0,x0.bandwidth()]).padding(.05);
  const y=d3.scaleLinear([0,d3.max(rows,r=>Math.max(r.a||0,r.b||0))*1.1||1],[H-m.b,m.t]);
  svg.append('g').attr('class','axis').attr('transform',`translate(0,${H-m.b})`).call(d3.axisBottom(x0));
  svg.append('g').attr('class','axis').attr('transform',`translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5));
  const col=d3.scaleOrdinal([y0,y1],['#74c28b','#0b5d2e']);
  svg.append('g').selectAll('g').data(rows).join('g').attr('transform',r=>`translate(${x0(r.k)},0)`)
   .selectAll('rect').data(r=>[[y0,r.a],[y1,r.b]]).join('rect').attr('x',d=>x1(d[0])).attr('width',x1.bandwidth())
   .attr('y',d=>y(d[1]||0)).attr('height',d=>y(0)-y(d[1]||0)).attr('fill',d=>col(d[0]))
   .on('mousemove',(e,d)=>showTip(e,`${d[0]}: ${d[1]?.toFixed(1)}`)).on('mouseleave',hideTip);
  [y0,y1].forEach((a,i)=>{svg.append('rect').attr('x',W-90+i*45).attr('y',4).attr('width',8).attr('height',8).attr('fill',col(a));svg.append('text').attr('x',W-79+i*45).attr('y',12).attr('font-size',10).text(a)});
}
function lineChart(sel,pts,label){ // pts: [{ano,v}]
  const el=d3.select(sel).html(''),{width:W,height:H}=el.node().getBoundingClientRect(),m={t:24,r:12,b:22,l:34};
  const svg=el.append('svg').attr('viewBox',`0 0 ${W} ${H}`);
  const x=d3.scaleLinear([2009,2015],[m.l,W-m.r]),v=pts.filter(p=>p.v!=null);
  if(!v.length){el.append('div').attr('class','text-muted small p-3').text('Sem dados para este filtro');return}
  const y=d3.scaleLinear(d3.extent(v,p=>p.v).map((e,i)=>e+(i?10:-10)),[H-m.b,m.t]);
  svg.append('g').attr('class','axis').attr('transform',`translate(0,${H-m.b})`).call(d3.axisBottom(x).ticks(7).tickFormat(d3.format('d')));
  svg.append('g').attr('class','axis').attr('transform',`translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5));
  svg.append('text').attr('x',m.l).attr('y',12).attr('font-size',11).text(label);
  svg.append('path').datum(v).attr('fill','none').attr('stroke','#0b5d2e').attr('stroke-width',2.5).attr('d',d3.line().x(p=>x(p.ano)).y(p=>y(p.v)));
  svg.selectAll('circle').data(v).join('circle').attr('cx',p=>x(p.ano)).attr('cy',p=>y(p.v)).attr('r',4).attr('fill','#0b5d2e')
   .on('mousemove',(e,p)=>showTip(e,`${p.ano}: ${p.v.toFixed(1)}`)).on('mouseleave',hideTip);
}
