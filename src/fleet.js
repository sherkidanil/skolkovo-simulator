// Length, width, height and wheelbase in metres. Performance is tuned for
// this simulation. The light traffic models use hand-built profiles.
export const fleet = [
  { id:'m3', author:'Drifter Models', name:'BMW M3', type:'Седан · G80', length:4.794, width:1.903, height:1.433, base:2.857,
    radius:.352, color:'#087562', acceleration:5.9, top:57, eye:1.47, wheel:.54, dash:'#30333b' },
  { id:'911', name:'Porsche 911 Carrera 4S', type:'992 · Aerokit', author:'JK3Dstudios', length:4.519, width:1.852, height:1.298, base:2.45,
    radius:.344, color:'#454349', acceleration:6.65, top:63, eye:1.335, wheel:.56, dash:'#462a25' },
  { id:'g500', author:'arttujulin', name:'Mercedes-Benz G 500', type:'Внедорожник · W463', length:4.817, width:1.931, height:1.969, base:2.89,
    radius:.402, color:'#9eabb2', acceleration:4.35, top:48, eye:1.91, wheel:.49, dash:'#60472e' },
  { id:'mini', author:'Natashaaak', license:'MIT', name:'MINI Cooper S', type:'F56 · Адаптация', length:3.85, width:1.727, height:1.414, base:2.495,
    radius:.318, color:'#ed5123', acceleration:4.8, top:48, eye:1.48, wheel:.61, dash:'#852d22' },
  { id:'m4', author:'SRT Performance', name:'BMW M4 Competition', type:'Купе · G82', proxy:'m3', length:4.794, width:1.887, height:1.393, base:2.857,
    radius:.37, color:'#e4ebf2', acceleration:6.3, top:61, eye:1.41, wheel:.54, dash:'#38282b' },
  { id:'x5', author:'BMW Car IT', name:'BMW X5', type:'Кроссовер · G05', proxy:'g500', length:4.936, width:2.004, height:1.745, base:2.975,
    radius:.375, color:'#3577a7', acceleration:4.6, top:52, eye:1.77, wheel:.52, dash:'#49322c' },
  { id:'f80', name:'BMW M3', type:'Седан · F80', author:'stefrolland', proxy:'m3', length:4.671, width:1.877, height:1.43, base:2.812,
    radius:.333, color:'#1a5998', acceleration:5.6, top:57, eye:1.41, wheel:.54, dash:'#252832' },
  { id:'classic', name:'Mini Cooper S', type:'Classic · Правый руль', author:'kowalski_30', proxy:'mini', length:3.18, width:1.47, height:1.345, base:2.036,
    radius:.27, color:'#174031', acceleration:3.6, top:40, eye:1.33, wheel:.62, dash:'#302b25' },
];

export function carSpec(id) {
  return fleet.find(spec=>spec.id===id) || fleet[0];
}
