/* Zenite Voo · motor de cálculo da missão em grade (versão 1)
 * Usado pelo planejador web e, depois, pelo app Android.
 * Entrada: polígono [lon, lat] + parâmetros. Saída: linhas, fotos e estimativas.
 */
(function (raiz) {
  'use strict';

  // Câmeras conhecidas. Sensor em mm (largura x altura), focal em mm, foto em pixels.
  // intervaloMin = menor tempo seguro entre duas fotos, em segundos.
  var CAMERAS = {
    air2_48: { nome: 'Mavic Air 2 · 48 MP', sw: 6.4, sh: 4.8, f: 4.5, px: 8000, py: 6000, intervaloMin: 5, minBateria: 24 },
    air2_12: { nome: 'Mavic Air 2 · 12 MP', sw: 6.4, sh: 4.8, f: 4.5, px: 4000, py: 3000, intervaloMin: 2, minBateria: 24 },
    mini2_12: { nome: 'Mini 2 · 12 MP', sw: 6.17, sh: 4.55, f: 4.49, px: 4000, py: 3000, intervaloMin: 2, minBateria: 22 }
  };

  var MAX_PONTOS = 2000, MAX_HA = 3000, MAX_FOTOS = 50000;
  var R = 6371008.8; // raio médio da Terra (m)
  var RAD = Math.PI / 180;

  function projetor(pontos) {
    var lon0 = 0, lat0 = 0;
    pontos.forEach(function (p) { lon0 += p[0]; lat0 += p[1]; });
    lon0 /= pontos.length; lat0 /= pontos.length;
    var kx = R * RAD * Math.cos(lat0 * RAD), ky = R * RAD;
    return {
      para: function (p) { return [(p[0] - lon0) * kx, (p[1] - lat0) * ky]; },
      de: function (q) { return [q[0] / kx + lon0, q[1] / ky + lat0]; }
    };
  }

  function girar(p, ang) { var c = Math.cos(ang), s = Math.sin(ang); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }

  function areaM2(q) {
    var a = 0;
    for (var i = 0; i < q.length; i++) { var j = (i + 1) % q.length; a += q[i][0] * q[j][1] - q[j][0] * q[i][1]; }
    return Math.abs(a) / 2;
  }

  function envoltoria(pts) { // casco convexo (monotone chain)
    var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (p.length < 3) return p;
    var cruz = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    var inf = [], sup = [];
    p.forEach(function (x) { while (inf.length >= 2 && cruz(inf[inf.length - 2], inf[inf.length - 1], x) <= 0) inf.pop(); inf.push(x); });
    for (var i = p.length - 1; i >= 0; i--) { var x = p[i]; while (sup.length >= 2 && cruz(sup[sup.length - 2], sup[sup.length - 1], x) <= 0) sup.pop(); sup.push(x); }
    inf.pop(); sup.pop();
    return inf.concat(sup);
  }

  // Ângulo (rad, matemático, a partir do leste) das linhas que deixa a área mais "estreita":
  // linhas paralelas ao lado que dá a menor largura = menos linhas e menos curvas.
  function anguloAuto(q) {
    var h = envoltoria(q), melhor = 0, menor = Infinity;
    for (var i = 0; i < h.length; i++) {
      var a = h[i], b = h[(i + 1) % h.length];
      var ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      var lo = Infinity, hi = -Infinity;
      h.forEach(function (p) { var y = girar(p, -ang)[1]; lo = Math.min(lo, y); hi = Math.max(hi, y); });
      if (hi - lo < menor - 1e-6) { menor = hi - lo; melhor = ang; }
    }
    return melhor;
  }

  // Douglas-Peucker em metros, aumentando a tolerância até caber em 'max' pontos
  function simplificar(q, max) {
    if (q.length <= max) return q;
    function dp(pts, tol) {
      var guarda = new Array(pts.length).fill(false); guarda[0] = guarda[pts.length - 1] = true;
      var pilha = [[0, pts.length - 1]];
      while (pilha.length) {
        var par = pilha.pop(), a = pts[par[0]], b = pts[par[1]], dmax = -1, idx = -1;
        var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9;
        for (var i = par[0] + 1; i < par[1]; i++) {
          var d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L;
          if (d > dmax) { dmax = d; idx = i; }
        }
        if (dmax > tol) { guarda[idx] = true; pilha.push([par[0], idx], [idx, par[1]]); }
      }
      return pts.filter(function (_, i) { return guarda[i]; });
    }
    // anel fechado: divide no ponto mais distante do primeiro e simplifica as duas metades
    var far = 0, dm = -1;
    q.forEach(function (p, i) { var d = Math.hypot(p[0] - q[0][0], p[1] - q[0][1]); if (d > dm) { dm = d; far = i; } });
    var m1 = q.slice(0, far + 1), m2 = q.slice(far).concat([q[0]]), tol = 0.05, r = q;
    for (var k = 0; k < 40; k++) { r = dp(m1, tol).concat(dp(m2, tol).slice(1, -1)); if (r.length <= max) break; tol *= 1.6; }
    return r.length <= max ? r : r.slice(0, max);
  }

  // O contorno se cruza (cantos marcados fora de ordem)?
  function seCruza(q) {
    var n = q.length;
    var lado = function (a, b, c) { var v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return v > 1e-9 ? 1 : v < -1e-9 ? -1 : 0; };
    for (var i = 0; i < n; i++) {
      var a = q[i], b = q[(i + 1) % n];
      for (var j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        var c = q[j], d = q[(j + 1) % n];
        if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return true;
      }
    }
    return false;
  }

  // Interseções de uma reta horizontal y com o polígono
  function cortes(q, y) {
    var xs = [];
    for (var i = 0; i < q.length; i++) {
      var a = q[i], b = q[(i + 1) % q.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    return xs.sort(function (m, n) { return m - n; });
  }

  // Azimute (graus a partir do norte, sentido horário) de um ângulo matemático
  function azimute(angMat) { var az = 90 - angMat / RAD; return ((az % 360) + 360) % 360; }

  function num(v, padrao, min, max) {
    var n = Number(v); if (!isFinite(n)) n = padrao;
    return Math.min(max, Math.max(min, n));
  }

  function planejar(entrada) {
    var area = (entrada.area || []).filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]); });
    if (area.length > 1) { var u = area[0], v = area[area.length - 1]; if (u[0] === v[0] && u[1] === v[1]) area = area.slice(0, -1); }
    if (area.length < 3) return { erro: 'Desenhe ou importe uma área com pelo menos 3 pontos.' };

    var cam = CAMERAS[entrada.camera] || CAMERAS.air2_48;
    var altura = num(entrada.altura, 120, 30, 490);
    var fr = num(entrada.sobreFrontal, 75, 30, 95) / 100;
    var lat = num(entrada.sobreLateral, 60, 20, 95) / 100;
    var vel = num(entrada.velocidade, 5.6, 1, 15);
    var minBat = cam.minBateria || 24;   // minutos de mapeamento por bateria até o retorno: só para estimar quantas baterias o plano gasta

    var prj = projetor(area);
    var q = area.map(prj.para);
    var avisos = [];
    if (q.length > MAX_PONTOS) { q = simplificar(q, MAX_PONTOS); avisos.push('O contorno tinha ' + area.length + ' pontos; simplifiquei para ' + q.length + ' (diferença de poucos centímetros na borda).'); }
    if (seCruza(q)) return { erro: 'O contorno da área se cruza (cantos marcados fora de ordem). Corrija o desenho em Editar.' };
    var m2 = areaM2(q);
    if (m2 / 10000 > MAX_HA) return { erro: 'Área de ' + Math.round(m2 / 10000) + ' ha: acima do limite de ' + MAX_HA + ' ha por plano. Divida em planos menores.' };

    // Faixa que cada foto cobre no chão (semelhança de triângulos: chão/altura = sensor/focal)
    var largura = altura * cam.sw / cam.f;      // atravessando a linha de voo (lado maior da foto)
    var comprimento = altura * cam.sh / cam.f;  // ao longo da linha de voo
    var espMax = largura * (1 - lat);
    var fotoMax = comprimento * (1 - fr);

    var auto = entrada.direcao == null || entrada.direcao === '' || !isFinite(Number(entrada.direcao));
    var ang = auto ? anguloAuto(q) : (90 - Number(entrada.direcao)) * RAD;

    var r = q.map(function (p) { return girar(p, -ang); });
    var ymin = Infinity, ymax = -Infinity;
    r.forEach(function (p) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); });
    var W = ymax - ymin;
    // tolerância de 2% de um intervalo: evita uma linha a mais por centímetros
    var nInt = Math.max(1, Math.ceil(W / espMax - 0.02));
    var esp = W / nInt;
    var eps = Math.min(0.05, W / 1000);
    var xmn = Infinity, xmx = -Infinity;
    r.forEach(function (p) { xmn = Math.min(xmn, p[0]); xmx = Math.max(xmx, p[0]); });
    if ((nInt + 1) * ((xmx - xmn) / fotoMax + 2) > MAX_FOTOS) return { erro: 'Esse plano passaria de ' + MAX_FOTOS.toLocaleString('pt-BR') + ' fotos. Aumente a altura, reduza as sobreposições ou divida a área.' };
    var recorte = false;

    var linhas = [], menorPasso = Infinity, maiorPasso = 0, nFotos = 0, tempoTrechos = 0;
    for (var i = 0; i <= nInt; i++) {
      var y = ymin + i * esp;
      if (i === 0) y += eps; if (i === nInt) y -= eps;
      var xs = cortes(r, y);
      if (xs.length < 2) continue;
      if (xs.length > 2) recorte = true;
      var x0 = xs[0], x1 = xs[xs.length - 1];
      var L = x1 - x0;
      // linha da borda que só raspa uma ponta da área: a faixa da linha vizinha já cobre (só quando a lateral é >= 50%)
      if ((i === 0 || i === nInt) && nInt > 1 && L < fotoMax * 0.5 && esp <= largura / 2) continue;
      var ida = linhas.length % 2 === 0;
      // trechos dentro da área (pares de cortes); fora deles o drone só atravessa, sem fotografar
      var trechos = [];
      for (var t = 0; t + 1 < xs.length; t += 2) trechos.push([xs[t], xs[t + 1]]);
      if (!ida) trechos = trechos.reverse().map(function (tr) { return [tr[1], tr[0]]; });
      var fotos = [], somaL = 0, segs = [];
      trechos.forEach(function (tr) {
        var a = tr[0], b = tr[1], Lt = Math.abs(b - a), sg = b >= a ? 1 : -1;
        somaL += Lt;
        // trecho mais curto que o passo entre fotos: uma foto só, no meio
        var nF = Lt < fotoMax ? 0 : Math.ceil(Lt / fotoMax - 0.02);
        var passo = nF ? Lt / nF : 0;
        if (nF) { menorPasso = Math.min(menorPasso, passo); maiorPasso = Math.max(maiorPasso, passo); }
        // trecho curto com fotos mais próximas: o drone reduz a velocidade para a câmera acompanhar
        var vT = nF ? Math.min(vel, passo / cam.intervaloMin) : vel;
        tempoTrechos += Lt / vT;
        var fT = [];
        for (var k = 0; k <= nF; k++) fT.push(prj.de(girar([nF ? a + sg * k * passo : (a + b) / 2, y], ang)));
        segs.push({ inicio: prj.de(girar([a, y], ang)), fim: prj.de(girar([b, y], ang)), velocidade: vT, fotos: fT });
        Array.prototype.push.apply(fotos, fT);
      });
      var ini = prj.de(girar([ida ? x0 : x1, y], ang)), fim = prj.de(girar([ida ? x1 : x0, y], ang));
      linhas.push({ inicio: ini, fim: fim, comprimento: L, dentro: somaL, trechos: segs, rumo: azimute(ida ? ang : ang + Math.PI), fotos: fotos });
      nFotos += fotos.length;
    }
    if (!linhas.length) return { erro: 'Não foi possível traçar linhas nessa área.' };
    if (!isFinite(menorPasso)) menorPasso = maiorPasso = fotoMax;
    if (recorte) avisos.push('A área tem recortes (formato de L, U ou com reentrâncias): o drone atravessa os recortes sem fotografar. Se o recorte serve para evitar torre, rede elétrica ou vizinho, divida em dois planos.');

    // Distâncias: linhas + travessias entre o fim de uma e o início da seguinte
    var distLinhas = 0, distTrav = 0;
    linhas.forEach(function (l, idx) {
      distLinhas += l.comprimento;
      if (idx > 0) { var a = prj.para(linhas[idx - 1].fim), b = prj.para(l.inicio); distTrav += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    });
    var dist = distLinhas + distTrav;
    var CURVA_S = 6;                       // desacelerar, virar e acelerar em cada fim de linha (estimativa)
    var subirDescer = altura / 5 + altura / 3; // subida ~5 m/s e descida ~3 m/s
    var distLivre = dist - linhas.reduce(function (s, l) { return s + l.dentro; }, 0);
    var tempo = tempoTrechos + distLivre / vel + Math.max(0, linhas.length - 1) * CURVA_S + subirDescer;
    var baterias = Math.max(1, Math.ceil(tempo / (minBat * 60)));

    var intervalo = maiorPasso / vel;
    var velMax = maiorPasso / cam.intervaloMin;
    if (intervalo < cam.intervaloMin * 0.97) {
      avisos.push('A câmera precisa de ' + cam.intervaloMin + ' s entre fotos, mas a essa velocidade seriam ' +
        intervalo.toFixed(1) + ' s. Reduza a velocidade para no máximo ' + velMax.toFixed(1) + ' m/s ou a sobreposição frontal.');
    }

    // Sobreposição real: espaçamento distribuído por igual; a tolerância de 2% pode deixá-la até ~1 ponto abaixo da pedida.
    // A frontal mostrada é o pior caso (maior passo entre fotos).
    return {
      camera: cam,
      areaHa: m2 / 10000,
      linhas: linhas,
      nLinhas: linhas.length,
      nFotos: nFotos,
      largura: largura,
      comprimento: comprimento,
      espacamento: esp,
      passoFoto: menorPasso,
      sobreLateralReal: 1 - esp / largura,
      sobreFrontalReal: 1 - maiorPasso / comprimento,
      gsdCm: largura / cam.px * 100,
      intervalo: intervalo,
      velocidadeMax: velMax,
      distancia: dist,
      tempoS: tempo,
      baterias: baterias,
      direcaoGraus: azimute(ang) % 180,
      avisos: avisos
    };
  }

  /* ---------- KML / KMZ ---------- */
  function lerCoords(txt) {
    return String(txt || '').trim().split(/\s+/).map(function (t) {
      var c = t.split(',').map(Number); return [c[0], c[1]];
    }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; });
  }

  // Devolve { area: [[lon,lat]...], nome, origem } ou { erro }
  function lerKML(texto, ParserXML) {
    var P = ParserXML || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    if (!P) return { erro: 'Leitor de XML indisponível.' };
    var doc;
    try { doc = new P().parseFromString(String(texto), 'application/xml'); } catch (e) { return { erro: 'Arquivo KML inválido.' }; }
    if (doc.getElementsByTagName('parsererror').length) return { erro: 'Arquivo KML incompleto ou corrompido.' };
    var porTag = function (n, t) { return Array.prototype.slice.call(n.getElementsByTagNameNS ? n.getElementsByTagNameNS('*', t) : n.getElementsByTagName(t)); };
    var nomeEl = porTag(doc, 'name')[0];
    var nome = nomeEl ? String(nomeEl.textContent || '').trim().slice(0, 80) : '';
    var polis = porTag(doc, 'Polygon');
    if (polis.length) {
      // maior polígono do arquivo (contorno externo)
      var melhor = null, maior = -1, validos = 0;
      polis.forEach(function (pg) {
        var ext = porTag(pg, 'outerBoundaryIs')[0] || pg;
        var c = porTag(ext, 'coordinates')[0];
        var pts = c ? lerCoords(c.textContent) : [];
        if (pts.length >= 3) { validos++; var a = areaM2(pts.map(projetor(pts).para)); if (a > maior) { maior = a; melhor = pts; } }
      });
      if (melhor) {
        if (melhor.length > 1) { var u = melhor[0], v = melhor[melhor.length - 1]; if (u[0] === v[0] && u[1] === v[1]) melhor = melhor.slice(0, -1); }
        return { area: melhor, nome: nome, origem: 'poligono', nPoligonos: validos };
      }
    }
    // Sem polígono (ex.: missão do Drone Harmony): usa o contorno de todos os pontos
    var todos = [];
    porTag(doc, 'coordinates').forEach(function (c) { if (todos.length < 200000) Array.prototype.push.apply(todos, lerCoords(c.textContent).slice(0, 50000)); });
    if (todos.length >= 3) {
      var prj = projetor(todos);
      var h = envoltoria(todos.map(prj.para)).map(prj.de);
      if (h.length >= 3) return { area: h, nome: nome, origem: 'contorno' };
    }
    return { erro: 'Não encontrei uma área (polígono) nesse arquivo.' };
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }

  function gerarKML(nome, area, plano) {
    var c = function (p) { return p[0].toFixed(8) + ',' + p[1].toFixed(8); };
    var anel = area.concat([area[0]]).map(c).join(' ');
    var s = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + esc(nome) + '</name>' +
      '<Style id="area"><LineStyle><color>ffffffff</color><width>2</width></LineStyle><PolyStyle><color>33ffffff</color></PolyStyle></Style>' +
      '<Style id="rota"><LineStyle><color>ff24f2bd</color><width>3</width></LineStyle></Style>' +
      '<Placemark><name>Área</name><styleUrl>#area</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>' + anel + '</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>';
    if (plano && plano.linhas) {
      var rota = [];
      plano.linhas.forEach(function (l) { rota.push(l.inicio, l.fim); });
      s += '<Placemark><name>Rota</name><styleUrl>#rota</styleUrl><LineString><tessellate>1</tessellate><coordinates>' + rota.map(c).join(' ') + '</coordinates></LineString></Placemark>';
      s += '<Folder><name>Fotos (' + plano.nFotos + ')</name>';
      var n = 0;
      plano.linhas.forEach(function (l) { l.fotos.forEach(function (f) { n++; s += '<Placemark><name>' + n + '</name><Point><coordinates>' + c(f) + '</coordinates></Point></Placemark>'; }); });
      s += '</Folder>';
    }
    return s + '</Document></kml>';
  }

  /* ---------- Litchi: pontos de passagem (CSV do Mission Hub e KML) ---------- */
  // O Litchi aceita até 99 pontos por missão: planos maiores saem em várias partes, na ordem de voo.
  var LITCHI_MAX = 98; // par: o início e o fim de cada trecho de fotos ficam sempre na mesma parte
  function distM(a, b) {
    var R = 6371008.8, la1 = a[1] * Math.PI / 180, la2 = b[1] * Math.PI / 180;
    var dla = la2 - la1, dlo = (b[0] - a[0]) * Math.PI / 180;
    var h = Math.sin(dla / 2) * Math.sin(dla / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) * Math.sin(dlo / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function pontosLitchi(plano, altura, velocidade) {
    var wps = [];
    plano.linhas.forEach(function (l) {
      var rumo = Math.round(l.rumo) % 360;
      (l.trechos || []).forEach(function (t) {
        if (t.fotos.length >= 2) {
          var passo = distM(t.fotos[0], t.fotos[1]);
          wps.push({ p: t.fotos[0], rumo: rumo, vel: t.velocidade, dist: Math.max(1, Math.floor(passo * 10) / 10), foto: false });   // distância arredondada para baixo: a última foto nunca passa do fim
          wps.push({ p: t.fotos[t.fotos.length - 1], rumo: rumo, vel: velocidade, dist: -1, foto: false });
        } else if (t.fotos.length === 1) {
          // trecho curto: uma foto só, no meio
          wps.push({ p: t.inicio, rumo: rumo, vel: velocidade, dist: -1, foto: false });
          wps.push({ p: t.fotos[0], rumo: rumo, vel: velocidade, dist: -1, foto: true });
        }
      });
    });
    return wps;
  }
  function linhaCSV(w, altura) {
    var acoes = [];
    for (var i = 0; i < 15; i++) acoes.push(i === 0 && w.foto ? '1,0' : '-1,0');
    // latitude,longitude,altura,rumo,curva,giro,modo do gimbal (2 = interpolar),gimbal,ações…,altura relativa à decolagem,velocidade,POI(4),foto por tempo,foto por distância
    return [w.p[1].toFixed(8), w.p[0].toFixed(8), altura.toFixed(1), w.rumo, 0, 0, 2, -90].join(',') + ',' + acoes.join(',') + ',' +
      [0, w.vel.toFixed(1), 0, 0, 0, 0, -1, w.dist].join(',');
  }
  var CAB_CSV = 'latitude,longitude,altitude(m),heading(deg),curvesize(m),rotationdir,gimbalmode,gimbalpitchangle,' +
    Array.apply(null, Array(15)).map(function (_, i) { return 'actiontype' + (i + 1) + ',actionparam' + (i + 1); }).join(',') +
    ',altitudemode,speed(m/s),poi_latitude,poi_longitude,poi_altitude(m),poi_altitudemode,photo_timeinterval,photo_distinterval';
  function gerarLitchi(nome, plano, altura, velocidade) {
    var wps = pontosLitchi(plano, altura, velocidade), partes = [];
    for (var i = 0; i < wps.length; i += LITCHI_MAX) partes.push(wps.slice(i, i + LITCHI_MAX));
    return partes.map(function (pts, k) {
      var titulo = nome + (partes.length > 1 ? ' - parte ' + (k + 1) + ' de ' + partes.length : '');
      var csv = CAB_CSV + '\n' + pts.map(function (w) { return linhaCSV(w, altura); }).join('\n') + '\n';
      var co = function (w) { return w.p[0].toFixed(8) + ',' + w.p[1].toFixed(8) + ',' + altura.toFixed(1); };
      var kml = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + esc(titulo) + '</name>' +
        '<Placemark><name>' + esc(titulo) + '</name><LineString><altitudeMode>relativeToGround</altitudeMode><coordinates>' +
        pts.map(co).join(' ') + '</coordinates></LineString></Placemark></Document></kml>';   // só a rota: cada vértice vira um ponto de passagem
      return { titulo: titulo, csv: csv, kml: kml, pontos: pts.length };
    });
  }

  var api = { MAX_PONTOS: MAX_PONTOS, CAMERAS: CAMERAS, planejar: planejar, lerKML: lerKML, gerarKML: gerarKML, gerarLitchi: gerarLitchi, envoltoria: envoltoria };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.Missao = api;
})(typeof window !== 'undefined' ? window : this);
