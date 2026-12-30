// Pictures occupy a 128 by 128 field, as in the game's atlas.
const pizza = (kind, raw) => (g,t) => {
 const {oval}=t; oval(g,64,64,57,57,raw?'#ddc79c':'#a96025',5); oval(g,64,64,48,48,raw?'#fff1d5':'#f4c560',0);
 const spots=[[42,40],[83,39],[39,82],[84,83],[63,63]];
 for (const [x,y] of spots) {
  if(kind==='Mucarela') oval(g,x,y,12,9,raw?'#fffbee':'#ffe99c',0);
  if(kind==='Marguerita') { oval(g,x,y,12,12,raw?'#ea7665':'#d53d2e',2); oval(g,x+5,y+2,5,8,'#478b3c',0,.6); }
  if(kind==='Banana') { oval(g,x,y,12,12,'#ffe791',2); oval(g,x,y,3,3,'#a16a38',0); }
  if(kind==='Calabresa') { oval(g,x,y,12,12,raw?'#d78b80':'#a83c2d',2); oval(g,x,y,7,7,null,3,0); }
 }
};
const face = (color, ears, muzzle) => (g,t) => { const {oval,poly,face}=t; for(const x of [26,102]) oval(g,x,30,ears,ears,color,5); oval(g,64,70,48,45,color,6); face(g,64,65,1); oval(g,64,88,18,12,muzzle,3); oval(g,64,84,5,4,'#38251f',0); };
const station = (color, top, kind) => (g,t) => { const {box,oval,poly}=t; box(g,17,57,94,58,9,color,6); box(g,12,49,104,15,5,top,5); if(kind===0){oval(g,64,35,31,20,'#6bb34b',5);for(const x of [43,63,83])oval(g,x,45,9,10,'#70378a',3);} if(kind===1){poly(g,[[64,8],[22,64],[106,64]],'#3d8650',5);box(g,58,64,12,41,2,'#80532f',0);} if(kind===2){oval(g,64,60,45,17,'#91d9d4',5);oval(g,64,60,30,9,'#4dbbc0',0);} if(kind===3){box(g,42,24,44,25,6,'#f1d6a0',4);oval(g,64,83,18,12,'#fff2d2',3);} if(kind===4){oval(g,64,38,29,19,'#4c2923',5);oval(g,64,39,18,11,'#f08032',0);} if(kind===5){oval(g,64,35,28,24,'#fff2d6',5);oval(g,64,35,13,12,'#ef6949',0);} if(kind===6){box(g,38,20,52,35,9,'#d69f67',5);oval(g,64,40,15,10,'#fff1d4',3);} };
export const AUTUMN_PAINT = {
 uva(g,{oval,poly}) { for(const [x,y] of [[42,51],[64,51],[86,51],[51,72],[75,72],[63,94]]) oval(g,x,y,13,14,'#713589',4); poly(g,[[60,36],[70,13],[100,15],[83,38]],'#6bad4c',5); },
 sucoUva(g,{poly,oval}) { poly(g,[[28,31],[100,31],[89,116],[39,116]],'#d8edf0',6); poly(g,[[33,52],[95,52],[87,111],[41,111]],'#64247e',0); poly(g,[[70,46],[78,10],[87,12],[79,47]],'#f6d789',4); oval(g,64,52,31,7,'#8646a0',3); },
 pinhao(g,{oval}) { for(const x of [34,64,94]) oval(g,x,70,15,40,'#914c26',5,.2); },
 pinhaoQuente(g,{oval,poly}) { poly(g,[[18,40],[110,40],[64,119]],'#e6c28d',6); for(const [x,y] of [[42,45],[65,39],[87,46]]) oval(g,x,y,13,20,'#9c5429',4,.3); },
 massa(g,{oval}) { oval(g,64,92,53,20,'#ad7142',5); oval(g,64,66,43,32,'#f7e8cb',5); },
 mussarela(g,{oval}) { oval(g,64,68,49,43,'#fff8dd',6); oval(g,48,50,14,8,'#ffffff',0); },
 tomate(g,{oval,poly}) { oval(g,64,71,51,44,'#e34432',6); poly(g,[[64,51],[50,25],[63,33],[70,14],[76,34],[100,27],[79,51]],'#559743',5); },
 banana(g,{pen}) { g.beginPath(); g.moveTo(18,35); g.bezierCurveTo(10,110,95,122,110,53); g.bezierCurveTo(82,83,45,84,18,35); g.closePath(); pen(g,'#f6d54b',6); },
 calabresa(g,{oval}) { oval(g,64,65,51,24,'#a83f31',6,-.4); oval(g,35,77,6,7,'#e3a08a',0); },
 cebola(g,{oval,poly}) { oval(g,64,70,45,44,'#a861a2',6); poly(g,[[52,28],[64,8],[76,28]],'#8eae67',4); oval(g,50,60,8,20,'#cf8bc6',0,.4); },
 cruaMucarela:pizza('Mucarela',true), pizzaMucarela:pizza('Mucarela',false), cruaMarguerita:pizza('Marguerita',true), pizzaMarguerita:pizza('Marguerita',false),
 cruaBanana:pizza('Banana',true), pizzaBanana:pizza('Banana',false), cruaCalabresa:pizza('Calabresa',true), pizzaCalabresa:pizza('Calabresa',false),
 gralha(g,t) { const {oval,poly}=t; oval(g,64,69,45,46,'#5684a9',6); poly(g,[[22,45],[37,17],[51,40]],'#375d85',5); for(const x of [46,82]) oval(g,x,62,5,6,'#30241f',0); poly(g,[[49,80],[79,80],[64,99]],'#edbb49',5); },
 cutia:face('#bd8450',11,'#f4dbb3'),
 gamba(g,t) { const {oval,poly,face}=t; for(const x of [26,102]) oval(g,x,33,14,16,'#545052',5); oval(g,64,70,48,43,'#545052',6); poly(g,[[54,29],[74,29],[70,89],[58,89]],'#fff1dc',0); face(g,64,67,1); oval(g,64,91,9,6,'#e99596',3); },
 burrinho(g,t) { const {oval,face}=t; for(const x of [35,93]) {oval(g,x,27,12,24,'#9d8d80',5);oval(g,x,25,5,15,'#dfa7a4',0);} oval(g,64,73,42,42,'#9d8d80',6);face(g,64,68,1);oval(g,64,94,22,14,'#ead7c2',4); },
 vine:station('#9d7041','#ae7b4c',0), araucaria:station('#b07c4c','#bb9261',1), tub:station('#a97448','#d4a276',2), table:station('#ac723b','#e2b77d',3),
 press:station('#96592f','#e4b578',0), pot:station('#966b48','#dad0ad',4), oven:station('#b56c4c','#deb18a',4), bench:station('#b7804c','#e7c28f',3),
 bed:station('#8b613f','#b78755',5), dairy:station('#d6c7ab','#f7ebd4',6), dough:station('#b77e48','#edcda2',6), forno(g,t) { const {oval,box,face}=t; for(const x of [30,98]) oval(g,x,33,11,11,'#bd8056',5); box(g,17,32,94,78,28,'#cc9063',6); face(g,64,56,1); oval(g,64,86,29,21,'#63362a',5); oval(g,64,90,17,10,'#ef8a3b',0); },
};
