/* Meus Gastos — leitura dos avisos dos bancos, extratos (OFX e CSV) e categorias.
   Funções puras: não guardam nada e não acessam a internet. */
var LOGIC = (function(){
  "use strict";

  function parseBR(s){
    s = String(s == null ? "" : s).trim().replace(/[R$\s ]/g, "");
    if (!s) return NaN;
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    return Number(s);
  }
  /* Número de extrato: "1.234,56", "-25,90", "-25.90", "1234.5" */
  function parseNum(s){
    s = String(s == null ? "" : s).trim().replace(/[R$\s "]/g, "");
    if (!s) return NaN;
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
    s = s.replace(/[()]/g, "").replace(/^-|-$/g, "").replace(/^\+/, "");
    if (s.indexOf(",") >= 0 && s.indexOf(".") >= 0){
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (s.indexOf(",") >= 0) s = s.replace(",", ".");
    var n = Number(s);
    return neg ? -n : n;
  }
  function r2(n){ return Math.round(n * 100) / 100; }

  function b64ToBytes(s){
    s = String(s).replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "").replace(/=+$/, "");
    while (s.length % 4) s += "=";
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  /* Texto de um arquivo: tenta UTF-8 e, se vier com caractere estragado, Windows-1252 (comum em banco). */
  function bytesToText(u){
    var t = new TextDecoder("utf-8").decode(u);
    if (t.indexOf("�") >= 0){ try { t = new TextDecoder("windows-1252").decode(u); } catch (e) {} }
    return t.replace(/^﻿/, "");
  }

  function hash(s){
    var h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (var i = 0; i < s.length; i++){
      var c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
      h2 ^= h2 >>> 13;
    }
    return ("0000000" + h1.toString(16)).slice(-8) + ("0000000" + (h2 >>> 0).toString(16)).slice(-8);
  }

  function titleCase(s){
    s = String(s || "").trim();
    if (!s) return s;
    if (/[a-zà-ú]/.test(s) && /[A-ZÀ-Ú]/.test(s)) return s.charAt(0).toUpperCase() + s.slice(1);
    return s.split(/(\s+)/).map(function(w){ return /\d/.test(w) ? w.toUpperCase() : w.toLowerCase(); }).join("").replace(/(^|[\s\-\/(])([a-zà-ú])/g, function(_, a, b){ return a + b.toUpperCase(); })
      .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, function(w){ return w.toLowerCase(); }).replace(/^./, function(c){ return c.toUpperCase(); });
  }

  var NOMES = [
    [/uber\s*\*?\s*eats/i, "Uber Eats"], [/uber/i, "Uber"],
    [/99\s*food|99food/i, "99Food"], [/dl\s*\*\s*99|pg\s*\*\s*99|99\s*ride|99\s*\*\s*pop|^99\s*\*|99\s*app|99\s*tecnologia/i, "99 (corrida)"],
    [/ifood|ifd\*/i, "iFood"], [/spotify/i, "Spotify"], [/netflix/i, "Netflix"],
    [/disney/i, "Disney+"], [/amazon\s*prime|prime\s*video/i, "Prime Video"], [/youtube/i, "YouTube"],
    [/shopee/i, "Shopee"], [/mercado\s*livre|mercadolivre/i, "Mercado Livre"], [/amazon/i, "Amazon"],
    [/raizen/i, "Shell Box"], [/apple\.com\/bill|apple\.com/i, "Apple"], [/google\s*\*|google\s*play/i, "Google"]
  ];

  /* Descrição do Inter: 22 letras do estabelecimento, 13 da cidade e o país ("Bra"). */
  function limparDescricao(desc){
    var d = String(desc || "").replace(/\s+$/, "");
    var cidade = "", nome = d;
    if (d.length >= 36 && /[A-Za-z]{3}$/.test(d) && /\s{2,}/.test(d)){
      nome = d.slice(0, 22); cidade = d.slice(22, d.length - 3);
    }
    nome = nome.replace(/\s+/g, " ").trim();
    cidade = cidade.replace(/\s+/g, " ").trim();
    for (var i = 0; i < NOMES.length; i++) if (NOMES[i][0].test(d)) return { nome: NOMES[i][1], cidade: titleCase(cidade) };
    nome = nome.replace(/^(ebn|mp|dl|pg|pag|iz|sumup|infpay|jim\.com|pagseguro|pic|cielo|stone|ton|zp|pp|pay|ec|sympla|ifd|mpago)\s*\*\s*/i, "");
    nome = nome.replace(/^\d{5,}\s*/, "").replace(/\s+Br$/i, "");
    if (!nome) nome = d.replace(/\s+/g, " ").trim();
    return { nome: titleCase(nome), cidade: titleCase(cidade) };
  }

  var REGRAS = [
    ["Combustível", /\bposto\b|shell|ipiranga|petrobras|br\s*mania|raizen|combust|\bgnv\b|ale\s*combust|derivados\s+de\s+petr|petr[oó]leo|auto\s*posto/i],
    ["Veículo", /\bmotos?\b|bajaj|honda|yamaha|oficina|auto\s*pe[cç]as|pneu|borrachar|mec[aâ]nic|lava\s*jato|lava-?r[aá]pido|detran|ipva|licenciamento/i],
    ["Transporte", /uber(?!\s*\*?\s*eats)|dl\s*\*\s*99|pg\s*\*\s*99|99\s*ride|99\s*\*\s*pop|^99\s*\*|99\s*\(corrida\)|cabify|indriver|estacion|zona\s*azul|ped[aá]gio|sem\s*parar|veloe|conectcar|[oô]nibus|metr[oô]|bilhete\s*[uú]nico|passagem|buser|clickbus/i],
    ["Alimentação", /restaur|padaria|panific|lanch|ifood|ifd\*|99\s*food|99food|uber\s*\*?\s*eats|burger|burguer|pizz|food|\bbar\b|a[cç]a[ií]|marmit|caf[eé]|sorvet|doce|churras|espeto|pastel|confeit|bistr|cantina|sushi|hamburg|esfih|salgad|delivery|rotisser|quitand|convenien|lanchon|mc\s*donald|bk\b|burger\s*king|subway|habib|outback|coco\s*bambu/i],
    ["Mercado", /supermerc|mercado(?!\s*livre|livre|\s*pago)|atacad|assai|assaí|carrefour|hortifr|sacol[aã]o|a[cç]ougue|minimerc|merceari|empori|varej[aã]o|\bsuper\b|savegnago|pao\s*de\s*a[cç]ucar|p[aã]o\s+de\s+a[cç][uú]car|dia\s*%|tenda\s*atacado|makro|sams\s*club/i],
    ["Lazer", /spotify|netflix|disney|prime\s*video|youtube|cinema|cinemark|steam|playstation|xbox|nintendo|hbo|\bmax\b|globoplay|deezer|ingresso|\bshow\b|google\s*play|twitch|sympla|parque|academia|smart\s*fit|bluefit/i],
    ["Saúde", /farm[aá]c|drogar|droga\s|drogasil|raia|pacheco|pague\s*menos|cl[ií]nica|hospital|laborat|odonto|dentist|m[eé]dic|[oó]tica|unimed|consulta/i],
    ["Compras", /shopee|mercado\s*livre|mercadolivre|amazon|magalu|magazine|shein|americanas|renner|riachuelo|centauro|nike|netshoes|aliexpress|casas\s*bahia|kabum|decathlon|c&a|hering|\bloja|temu|zara|havan|apple\b/i],
    ["Casa", /energia|cpfl|cemig|enel|light\b|sabesp|saneamento|[aá]gua\b|aluguel|condom[ií]nio|vivo|claro|\btim\b|\boi\b|internet|g[aá]s\b|ultragaz|liquig|net\s*virtua|telef[oô]nica/i]
  ];

  function categorizar(texto, historico, semPadrao){
    var t = String(texto || "");
    for (var i = 0; i < REGRAS.length; i++) if (REGRAS[i][1].test(t)) return REGRAS[i][0];
    if (semPadrao) return null;
    if (/pix|transfer|ted|doc/i.test(historico || "")) return "Transferências";
    return "Outros";
  }
  function chaveDe(nome){
    return String(nome || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  }

  function brDateToISO(s){
    s = String(s || "").trim();
    var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return m[3] + "-" + m[2] + "-" + m[1];
    m = s.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
    if (m) return "20" + m[3] + "-" + m[2] + "-" + m[1];
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[1] + "-" + m[2] + "-" + m[3];
    return null;
  }

  var INVEST = /aplica[cç]|resgate|investiment|poupan|porquinho|\bcdb\b|tesouro|fundo\s+de|cofrinho|caixinha|guardad[oa]\s+na|rdb\b|reserva/i;

  /* ---------------- Bancos ---------------- */
  var BANCOS = [
    ["Nubank", /nubank|nu\s+pagamentos|\bnu\s+financeira/i], ["Inter", /banco\s+inter\b|\binter\b(?!\s*net)/i],
    ["Itaú", /ita[uú]/i], ["Bradesco", /bradesco/i], ["Banco do Brasil", /banco\s+do\s+brasil|\bbb\b/i],
    ["Caixa", /\bcaixa\b(?!\s*eletr)|\bcef\b/i], ["Santander", /santander/i], ["C6 Bank", /\bc6\b/i],
    ["PicPay", /picpay/i], ["Mercado Pago", /mercado\s*pago/i], ["PagBank", /pagbank|pagseguro/i],
    ["Neon", /\bneon\b/i], ["Next", /\bnext\b/i], ["Sicoob", /sicoob/i], ["Sicredi", /sicredi/i],
    ["BTG", /\bbtg\b/i], ["Original", /banco\s+original/i], ["Will Bank", /will\s*bank/i], ["Agibank", /agibank/i]
  ];
  var BANCO_NOMES = BANCOS.map(function(b){ return b[0]; });
  function detectarBanco(texto){
    var t = String(texto || "");
    for (var i = 0; i < BANCOS.length; i++) if (BANCOS[i][1].test(t)) return BANCOS[i][0];
    return null;
  }

  /* ---------------- Extrato do Inter (CSV) ---------------- */
  function parseInterCSV(text, opts){
    var semPadrao = !!(opts && opts.semPadrao);
    var lines = String(text || "").replace(/^﻿/, "").split(/\r?\n/);
    var periodo = null, fim = null, h = -1;
    for (var i = 0; i < lines.length; i++){
      var L = lines[i];
      if (/^\s*per[ií]odo\s*;/i.test(L)){
        periodo = L.split(";").slice(1).join(";").trim();
        var pm = periodo.match(/(\d{2}\/\d{2}\/\d{4})\s*$/); if (pm) fim = brDateToISO(pm[1]);
      }
      if (/^\s*data\s+lan/i.test(L)){ h = i; break; }
    }
    if (h < 0) return null;
    var gastos = [], entradas = [], estornos = [], idx = 0;
    for (var j = h + 1; j < lines.length; j++){
      var line = lines[j];
      if (!line || !line.trim()) continue;
      var f = line.split(";");
      if (f.length < 4) continue;
      var data = brDateToISO(f[0]);
      if (!data) continue;
      var hist = (f[1] || "").trim();
      var valorTxt, saldoTxt, desc;
      if (f.length >= 5){ valorTxt = f[f.length - 2]; saldoTxt = f[f.length - 1]; desc = f.slice(2, f.length - 2).join(";"); }
      else { valorTxt = f[3]; saldoTxt = ""; desc = f[2]; }
      var valor = parseBR(valorTxt);
      if (!isFinite(valor) || valor === 0) continue;
      var rowKey = "x" + hash(["inter", f[0].trim(), hist, desc, String(valorTxt).trim(), String(saldoTxt).trim()].join("|"));
      var limpo = limparDescricao(desc);
      var base = { key: rowKey, data: data, historico: hist, bruto: desc.replace(/\s+/g, " ").trim(), ordem: idx++, banco: "Inter" };
      if (INVEST.test(hist) || INVEST.test(desc)) continue;
      if (valor < 0){
        var isPix = /pix|transfer|ted\b|doc\b/i.test(hist);
        var nome = isPix ? limparDescricao(desc).nome : limpo.nome;
        var descricao = isPix && !/raizen/i.test(desc) ? "Pix para " + titleCase(desc.replace(/\s+/g, " ").trim()) : nome;
        gastos.push(Object.assign(base, {
          valor: r2(-valor), descricao: descricao, categoria: categorizar(desc, hist, semPadrao),
          chave: (isPix && !/raizen/i.test(desc) ? "pix " : "") + chaveDe(isPix ? (/raizen/i.test(desc) ? "shell box" : desc) : limpo.nome),
          detalhes: [hist.replace(/\s+/g, " "), limpo.cidade].filter(Boolean).join(" · ")
        }));
      } else if (/estorno|devolu|reembols|cancel/i.test(hist)){
        estornos.push(Object.assign(base, { valor: r2(valor) }));
      } else {
        entradas.push(Object.assign(base, { valor: r2(valor), descricao: titleCase(desc.replace(/\s+/g, " ").trim()) || hist }));
      }
    }
    var r = parearEstornos(gastos, estornos);
    return { formato: "Inter", banco: "Inter", periodo: periodo, fim: fim, gastos: r.gastos, entradas: entradas, estornos: r.sobra };
  }

  /* Estorno: some com a compra de mesmo valor no mesmo dia ou antes. */
  function parearEstornos(gastos, estornos){
    var sobra = [];
    estornos.forEach(function(e){
      var best = -1;
      for (var k = 0; k < gastos.length; k++){
        var g = gastos[k];
        if (g._pareado || Math.abs(g.valor - e.valor) > 0.005 || g.data > e.data) continue;
        if (best < 0 || g.data > gastos[best].data) best = k;
      }
      if (best >= 0) gastos[best]._pareado = true; else sobra.push(e);
    });
    return { gastos: gastos.filter(function(g){ return !g._pareado; }).map(function(g){ delete g._pareado; return g; }), sobra: sobra };
  }

  /* Descrição de extrato de outros bancos: "Compra no débito - PADARIA X", "Transferência enviada pelo Pix - FULANO - 123..." */
  function descDeExtrato(desc){
    var d = String(desc || "").replace(/\s+/g, " ").trim();
    var partes = d.split(/\s+-\s+/);
    var tipo = "", nome = d;
    if (partes.length > 1 && /compra|transfer|pix|pagamento|d[eé]bito|cr[eé]dito|boleto|ted|doc|saque|dep[oó]sito|recebid|enviad/i.test(partes[0])){
      tipo = partes[0]; nome = partes[1];
    }
    var isPix = /pix|transfer|ted\b|doc\b/i.test(tipo || d);
    var limpo = limparDescricao(nome);
    return { nome: limpo.nome || titleCase(nome), tipo: tipo, isPix: isPix };
  }

  function linhaCSV(line, sep){
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++){
      var ch = line.charAt(i);
      if (q){
        if (ch === '"'){ if (line.charAt(i + 1) === '"'){ cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep){ out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(function(s){ return s.trim(); });
  }

  /* CSV de qualquer banco: acha as colunas de data, valor e descrição. Nubank (conta e cartão) entra aqui. */
  function parseCSV(text, opts){
    var semPadrao = !!(opts && opts.semPadrao);
    var inter = parseInterCSV(text, opts);
    if (inter) return inter;
    var lines = String(text || "").replace(/^﻿/, "").split(/\r?\n/);
    var h = -1, sep = ",", cols = null;
    for (var i = 0; i < Math.min(lines.length, 25); i++){
      var L = lines[i].toLowerCase();
      if (!/(data|date)/.test(L) || !/(valor|amount|value|quantia)/.test(L)) continue;
      sep = (L.split(";").length > L.split(",").length) ? ";" : (L.split("\t").length > 2 ? "\t" : ",");
      cols = linhaCSV(lines[i], sep).map(function(c){ return c.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); });
      h = i; break;
    }
    if (h < 0) return null;
    function idx(re){ for (var k = 0; k < cols.length; k++) if (re.test(cols[k])) return k; return -1; }
    var iData = idx(/^(data|date)/), iValor = idx(/^(valor|amount|value|quantia)/);
    var iDesc = -1;
    [/descri/, /^title|titulo/, /estabelec/, /memo|historico|lancamento/, /nome/].some(function(re){ iDesc = idx(re); return iDesc >= 0; });
    if (iDesc === iData || iDesc === iValor) iDesc = -1;
    if (iData < 0 || iValor < 0) return null;
    var cartao = cols.indexOf("title") >= 0 && cols.indexOf("amount") >= 0 && idx(/saldo|balance/) < 0;
    var banco = (opts && opts.banco) || null;
    var gastos = [], entradas = [], estornos = [], minD = null, maxD = null, n = 0;
    for (var j = h + 1; j < lines.length; j++){
      if (!lines[j] || !lines[j].trim()) continue;
      var f = linhaCSV(lines[j], sep);
      var data = brDateToISO(f[iData]);
      if (!data) continue;
      var v = parseNum(f[iValor]);
      if (!isFinite(v) || v === 0) continue;
      var desc = iDesc >= 0 ? f[iDesc] : "";
      if (INVEST.test(desc)) continue;
      if (cartao) v = -v;
      var key = "x" + hash(["csv", banco || "", data, desc, f[iValor], n++].join("|"));
      if (!minD || data < minD) minD = data;
      if (!maxD || data > maxD) maxD = data;
      var dd = descDeExtrato(desc);
      if (v < 0){
        if (cartao && /pagamento\s+recebido|pagamento\s+da\s+fatura/i.test(desc)) continue;
        gastos.push({ key: key, data: data, valor: r2(-v), descricao: dd.isPix ? "Pix para " + dd.nome : dd.nome,
          categoria: categorizar(desc, dd.isPix ? "Pix" : "", semPadrao), chave: (dd.isPix ? "pix " : "") + chaveDe(dd.nome),
          detalhes: [dd.tipo, cartao ? "cartão de crédito" : ""].filter(Boolean).join(" · "), banco: banco });
      } else if (/estorno|devolu|reembols|cancel/i.test(desc) || cartao){
        estornos.push({ key: key, data: data, valor: r2(v) });
      } else {
        entradas.push({ key: key, data: data, valor: r2(v), descricao: dd.nome || "Entrada", banco: banco });
      }
    }
    var r = parearEstornos(gastos, estornos);
    var fmt = function(iso){ return iso ? iso.slice(8,10) + "/" + iso.slice(5,7) + "/" + iso.slice(0,4) : ""; };
    return { formato: cartao ? "cartão" : "CSV", banco: banco, periodo: minD ? fmt(minD) + " a " + fmt(maxD) : null, fim: maxD,
      gastos: r.gastos, entradas: entradas, estornos: r.sobra };
  }

  /* OFX: o formato de extrato que quase todo banco exporta. */
  function parseOFX(text, opts){
    var semPadrao = !!(opts && opts.semPadrao);
    var t = String(text || "");
    if (!/<STMTTRN>/i.test(t)) return null;
    function tag(b, name){ var m = b.match(new RegExp("<" + name + ">\\s*([^<\\r\\n]*)", "i")); return m ? m[1].trim() : ""; }
    var org = tag(t, "ORG") || tag(t, "FID") || tag(t, "BANKID");
    var banco = (opts && opts.banco) || detectarBanco(org) || (org ? titleCase(org) : null);
    var cartao = /<CCSTMTRS>/i.test(t);
    var blocos = t.split(/<STMTTRN>/i).slice(1);
    var gastos = [], entradas = [], estornos = [], minD = null, maxD = null;
    blocos.forEach(function(b){
      b = b.split(/<\/STMTTRN>/i)[0];
      var dt = tag(b, "DTPOSTED").replace(/\D/g, "").slice(0, 8);
      if (dt.length !== 8) return;
      var data = dt.slice(0,4) + "-" + dt.slice(4,6) + "-" + dt.slice(6,8);
      var amt = parseNum(tag(b, "TRNAMT"));
      if (!isFinite(amt) || amt === 0) return;
      var memo = tag(b, "MEMO") || tag(b, "NAME") || tag(b, "TRNTYPE");
      if (INVEST.test(memo)) return;
      var fit = tag(b, "FITID");
      var key = "x" + hash(["ofx", org, fit, data, String(amt), memo].join("|"));
      if (!minD || data < minD) minD = data;
      if (!maxD || data > maxD) maxD = data;
      var dd = descDeExtrato(memo);
      var tipo = tag(b, "TRNTYPE");
      var pix = dd.isPix || /pix|transf/i.test(memo);
      if (amt < 0){
        gastos.push({ key: key, data: data, valor: r2(-amt), descricao: pix && !/raizen/i.test(memo) ? "Pix para " + dd.nome : dd.nome,
          categoria: categorizar(memo, pix ? "Pix" : "", semPadrao), chave: (pix ? "pix " : "") + chaveDe(dd.nome),
          detalhes: [dd.tipo || (tipo ? tipo.toLowerCase() : ""), cartao ? "cartão de crédito" : ""].filter(Boolean).join(" · "), banco: banco });
      } else if (/estorno|devolu|reembols|cancel/i.test(memo) || (cartao && !/pagamento/i.test(memo))){
        estornos.push({ key: key, data: data, valor: r2(amt) });
      } else if (!(cartao && /pagamento/i.test(memo))){
        entradas.push({ key: key, data: data, valor: r2(amt), descricao: dd.nome || "Entrada", banco: banco });
      }
    });
    var r = parearEstornos(gastos, estornos);
    var fmt = function(iso){ return iso ? iso.slice(8,10) + "/" + iso.slice(5,7) + "/" + iso.slice(0,4) : ""; };
    return { formato: "OFX", banco: banco, periodo: minD ? fmt(minD) + " a " + fmt(maxD) : null, fim: maxD,
      gastos: r.gastos, entradas: entradas, estornos: r.sobra };
  }

  function parseExtrato(nome, texto, opts){
    var n = String(nome || "").toLowerCase();
    if (/\.ofx$|\.qfx$/.test(n) || /<STMTTRN>/i.test(texto)) return parseOFX(texto, opts);
    return parseCSV(texto, opts);
  }

  /* ---------------- Avisos do celular (e-mail "Meus gastos") ---------------- */
  var ESTORNO = /estorn|reembols|devolu[cç][aã]o|devolvid|compra\s+cancelada|cancelamento\s+d[ae]\s+compra/i;
  var IGNORAR = /oferta|promo[cç]|desconto|\bOFF\b|cupom|limite|fatura\s+(fechou|fechada|dispon|venc|aberta|paga|chegou)|vence\s|vencimento|c[oó]digo|token|senha|acesso|login|recusad|negad|n[aã]o\s+(aprovad|autorizad|conclu)|bloquead|cancelad|agendad|lembrete|boleto\s+(dispon|gerado)|investiment|rendeu|rendimento|aplica[cç][aã]o|resgate|empr[eé]stimo|pr[eé]-aprovad|seguro|convite|indica|pontos|cashback|parab[eé]ns|atualiz/i;
  var ENTRADA = /recebe(u|mos)\b|recebid[oa]|te\s+(enviou|mandou|transferiu|pagou)|creditad|dep[oó]sito|caiu\s+(na|em)|entrou\s+(na|em|um|uma)|transfer[eê]ncia\s+recebida|pix\s+recebido|sal[aá]rio/i;
  var GASTO_FORTE = /compra|comprar|comprou|pix\s+(enviado|realizado|feito|efetuado|pago)|voc[eê]\s+(fez|enviou|pagou|transferiu|sacou)|enviou\s+(um\s+)?pix|pagamento\s+(realizado|feito|efetuado|aprovado|de\s+R\$)|pagou|d[eé]bito\s+(de|no|em|autom)|transfer[eê]ncia\s+(enviada|realizada|feita|efetuada)|saque|boleto\s+pago|conta\s+paga|aprovad/i;
  var GASTO_FRACO = /pagamento|d[eé]bito|transfer|valor|quantia|pix/i;

  var STOP = "(?=\\s+(?:para\\s+o\\s+cart|no\\s+cart|com\\s+(?:o\\s+|seu\\s+)?cart|com\\s+final|final\\s+\\d|no\\s+dia|em\\s+\\d{1,2}\\/|dia\\s+\\d|[aà]s\\s+\\d|\\d{1,2}h|foi\\s|est[aá]\\s|realizad|aprovad|efetuad|no\\s+valor|de\\s+R\\$|valor\\b|R\\$|via\\s|usando|pelo\\s|pela\\s|na\\s+sua\\s+conta|em\\s+sua\\s+conta|na\\s+conta|creditad|na\\s+fun[cç]|com\\s+(?:o\\s+)?pix)|\\s*[,;!:()\\n]|\\.(?:\\s|$)|\\s+-\\s|$)";
  var NOME = "([A-Za-zÀ-ú0-9*&'.\\/\\- ]{2,48}?)";
  var RUIM = /^(seu|sua|o|a|os|as|um|uma|voc[eê]|cart[aã]o|conta|d[eé]bito|cr[eé]dito|pix|valor|r\$|dia\b|compra\b|loja\s+virtual$)|^\d+([\/.,:h]\d+)*$/i;

  function valorDoTexto(t){
    var re = /R\$\s*-?\s*(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d+\.\d{2}(?!\d))/g, m, achados = [];
    while ((m = re.exec(t))){
      var antes = t.slice(Math.max(0, m.index - 28), m.index);
      achados.push({ v: parseNum(m[1]), i: m.index, ruim: /limite|dispon[ií]vel|saldo|fatura|cashback|desconto|economiz/i.test(antes) });
    }
    if (!achados.length){
      var m2 = t.match(/(?:valor|quantia|total)\s*(?:de|:)?\s*(?:R\$)?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/i);
      if (m2) return { v: parseNum(m2[1]), i: m2.index };
      return null;
    }
    var bom = achados.filter(function(a){ return !a.ruim; });
    return (bom[0] || achados[0]);
  }
  function primeiroNome(re, t){
    re.lastIndex = 0;
    var m;
    while ((m = re.exec(t))){
      var n = m[1].replace(/\s+/g, " ").trim().replace(/[.\-*]+$/, "").trim();
      if (n.length >= 2 && !RUIM.test(n)) return n;
      if (!re.global) break;
      re.lastIndex = m.index + 1;
    }
    return null;
  }

  /* Lê o texto de um aviso de banco. Devolve { tipo: "gasto" | "entrada" | "estorno", valor, descricao, ... } ou null. */
  function parseAviso(texto, opts){
    var semPadrao = !(opts && opts.comPadrao);
    var t = String(texto || "").replace(/[  ]/g, " ").replace(/enviado\s+do\s+meu\s+\w+/ig, " ")
      .replace(/^\s*(meus\s*gastos\s*[-:]?\s*)/i, "").replace(/\s+/g, " ").trim();
    if (!t) return null;
    var banco = detectarBanco((opts && opts.assunto) || "") || detectarBanco(t);
    var semSaud = t.replace(/^(ol[aá]|oi|ei)\s*,?\s*[A-Za-zÀ-ú]+\s*[,!.]\s*/i, "").replace(/\b(ol[aá]|oi)\s*,?\s*[A-Za-zÀ-ú]+\s*[,!]\s*/i, "");

    /* Inter: "você acaba de comprar no débito no LOJA o valor de R$ 13,98" */
    var ci = t.match(/comprar\s+no\s+(d[eé]bito|cr[eé]dito)\s+(?:no|na|em)\s+(.+?)\s+o\s+valor\s+de\s+R\$\s*([\d.]+,\d{2})/i);
    if (ci){
      var vci = parseBR(ci[3]);
      if (vci > 0){
        var nci = limparDescricao(ci[2]).nome;
        return { tipo: "gasto", valor: r2(vci), descricao: nci, categoria: categorizar(ci[2], "", semPadrao),
          chave: chaveDe(nci), detalhes: "Compra no " + ci[1].toLowerCase(), banco: banco || "Inter" };
      }
    }
    /* Inter: "Você fez um Pix no valor de R$ 45,82 para FULANO" */
    var pe = t.match(/pix\s+no\s+valor\s+de\s+R\$\s*([\d.]+,\d{2})\s+para\s+(.+?)\.?$/i);
    if (pe){
      var vpe = parseBR(pe[1]), quem = pe[2].replace(/\.$/, "").trim();
      if (vpe > 0){
        var raiz = /raizen/i.test(quem);
        return { tipo: "gasto", valor: r2(vpe), descricao: raiz ? "Shell Box" : "Pix para " + titleCase(quem),
          categoria: raiz ? "Combustível" : categorizar(quem, "Pix", semPadrao), chave: raiz ? "shell box" : "pix " + chaveDe(quem),
          detalhes: "Pix enviado", banco: banco };
      }
    }

    var mv = valorDoTexto(t);
    if (!mv || !(mv.v > 0)) return null;
    var valor = r2(mv.v);

    if (ESTORNO.test(t)){
      var le = primeiroNome(new RegExp("\\b(?:em|no|na|de|da|do)\\s+(?!R\\$)" + NOME + STOP, "gi"), semSaud);
      return { tipo: "estorno", valor: valor, descricao: le ? limparDescricao(le).nome : "Estorno", chave: le ? chaveDe(limparDescricao(le).nome) : null, detalhes: "Estorno", banco: banco };
    }

    var forte = GASTO_FORTE.test(t);
    var entrada = ENTRADA.test(t) && !/voc[eê]\s+(fez|enviou|pagou|comprou|transferiu|sacou)|pix\s+enviado|transfer[eê]ncia\s+enviada|\bcompra\b|comprar/i.test(t);
    if (!entrada && IGNORAR.test(t) && !forte) return null;
    if (entrada){
      if (/agendad|limite|fatura/i.test(t) && !/pix\s+recebido|recebeu|te\s+enviou/i.test(t)) return null;
      var de = null, m;
      if ((m = semSaud.match(/(?:pix\s+recebido\s+)?(.+?)\s+te\s+(?:enviou|mandou|transferiu|pagou)\b/i))) de = m[1].replace(/^(pix|transfer[eê]ncia)\s+recebid[oa]\s*/i, "");
      if (!de) de = primeiroNome(new RegExp("\\bde\\s+(?!R\\$|um\\b|uma\\b|pix\\b|transfer|\\d+[,.]\\d)" + NOME + STOP, "gi"), semSaud);
      if (de) de = de.replace(/^(pix|transfer[eê]ncia)\s+(recebid[oa]\s+)?(de\s+)?/i, "").trim();
      if (de && (de.length < 2 || RUIM.test(de))) de = null;
      var nomeDe = de ? titleCase(de) : null;
      var tipoE = /pix/i.test(t) ? "Pix" : /transfer|\bted\b|\bdoc\b/i.test(t) ? "Transferência" : /dep[oó]sito/i.test(t) ? "Depósito" : "";
      return { tipo: "entrada", valor: valor, descricao: nomeDe ? (tipoE ? tipoE + " de " : "") + nomeDe : (tipoE ? tipoE + " recebido" + (tipoE === "Transferência" ? "a" : "") : "Dinheiro recebido"),
        de: nomeDe, detalhes: tipoE ? tipoE + (tipoE === "Transferência" ? " recebida" : " recebido") : "Entrada", banco: banco };
    }
    if (!forte && !GASTO_FRACO.test(t)) return null;

    var isPix = /\bpix\b|transfer[eê]ncia|\bted\b/i.test(t);
    var loja = null;
    var mL = t.match(/(?:estabelecimento|loja|comerciante|local)\s*:\s*(.+?)(?=\s+(?:cart[aã]o|valor|quantia|nome|data|hora)\s*:|$|[,;])/i);
    if (mL) loja = mL[1].trim();
    if (!loja && !isPix) loja = primeiroNome(new RegExp("\\b(?:em|no|na)\\s+(?!R\\$)" + NOME + STOP, "gi"), semSaud);
    var para = primeiroNome(new RegExp("\\bpara\\s+(?!o\\s+cart|seu\\b|sua\\b|voc[eê])" + NOME + STOP, "gi"), semSaud);
    if (!loja && isPix && para) loja = null;
    if (!loja && !para && isPix) loja = primeiroNome(new RegExp("\\b(?:em|no|na)\\s+(?!R\\$)" + NOME + STOP, "gi"), semSaud);
    if (!loja && !para){
      /* Nome em maiúsculas logo depois do valor: "R$ 9,90 SPOTIFY", "R$ 99,90 - VIVO FIBRA" */
      var depois = t.slice(mv.i).replace(/^R\$\s*-?\s*[\d.,]+\s*/, "");
      var mU = depois.match(/^(?:-\s*|em\s+|no\s+|na\s+)?([A-Z0-9][A-Z0-9*&'.\/\- ]{2,40}?)(?=\s+[a-zà-ú]|\s*[,;!:()]|\.(?:\s|$)|$)/);
      if (mU && /[A-Z]{2}/.test(mU[1]) && !RUIM.test(mU[1].trim())) loja = mU[1].trim();
    }
    var saque = /\bsaque\b/i.test(t) && !loja;
    var desc, chave, cat;
    if (loja){
      var lim = limparDescricao(loja);
      desc = lim.nome; chave = chaveDe(desc); cat = categorizar(loja, "", semPadrao);
    } else if (para){
      var raizen = /raizen/i.test(para);
      desc = raizen ? "Shell Box" : (isPix ? "Pix para " : "Pagamento para ") + titleCase(para);
      chave = raizen ? "shell box" : (isPix ? "pix " : "") + chaveDe(para);
      cat = raizen ? "Combustível" : categorizar(para, "Pix", semPadrao);
    } else {
      desc = isPix ? "Pix enviado" : saque ? "Saque" : /boleto/i.test(t) ? "Boleto pago" : /d[eé]bito\s+autom/i.test(t) ? "Débito automático" : /pagamento/i.test(t) ? "Pagamento" : "Compra no cartão";
      chave = saque ? "saque" : null; cat = saque ? null : categorizar(t, "", true);
    }
    var modo = saque ? "Saque" : isPix ? "Pix enviado" : /d[eé]bito\s+autom/i.test(t) ? "Débito automático" : /cr[eé]dito/i.test(t) ? "Compra no crédito" : /d[eé]bito/i.test(t) ? "Compra no débito" : /boleto/i.test(t) ? "Boleto" : /compra/i.test(t) ? "Compra no cartão" : "";
    return { tipo: "gasto", valor: valor, descricao: desc, categoria: cat, chave: chave, detalhes: modo || (t.length > 120 ? t.slice(0, 117) + "…" : t), banco: banco };
  }

  /* E-mail do Shell Box (texto simples). */
  function parseShell(texto){
    var t = String(texto || "").replace(/[  ]/g, " ").replace(/\s+/g, " ");
    var mv = t.match(/Valor final pago:?\s*R\$\s*([\d.]+,\d{2})/i) || t.match(/abastecimento de\s*R\$\s*([\d.]+,\d{2})/i);
    if (!mv) return null;
    var valor = parseBR(mv[1]);
    if (!(valor > 0)) return null;
    var data = null, hora = null;
    var md = t.match(/(\d{2})\/(\d{2})\/(\d{4})\s*(?:às\s*)?(\d{1,2}):(\d{2})/);
    if (md){ data = md[3] + "-" + md[2] + "-" + md[1]; hora = md[4].padStart(2, "0") + ":" + md[5]; }
    var posto = (t.match(/Posto:\s*(.+?)\s+CNPJ/) || [])[1];
    if (posto) posto = posto.replace(/\s+(Ltda|LTDA|S\.?\s?A|ME|EIRELI)\.?\s*$/, "").replace(/\.$/, "").trim();
    var comb = (t.match(/Combustível:\s*(.+?)\s+Litros/i) || [])[1];
    var litros = (t.match(/Litros abastecidos:\s*([\d.,]+)/i) || [])[1];
    return { tipo: "gasto", valor: r2(valor), data: data, hora: hora, descricao: posto ? titleCase(posto) : "Abastecimento Shell Box",
      categoria: "Combustível", chave: "shell box", detalhes: ["Shell Box", comb ? comb.trim() : null, litros ? litros + " L" : null].filter(Boolean).join(" · ") };
  }

  return {
    parseBR: parseBR, parseNum: parseNum, b64ToBytes: b64ToBytes, bytesToText: bytesToText, hash: hash, titleCase: titleCase,
    limparDescricao: limparDescricao, categorizar: categorizar, chaveDe: chaveDe, detectarBanco: detectarBanco, BANCO_NOMES: BANCO_NOMES,
    parseInterCSV: parseInterCSV, parseCSV: parseCSV, parseOFX: parseOFX, parseExtrato: parseExtrato,
    parseAviso: parseAviso, parseShell: parseShell
  };
})();
if (typeof module !== "undefined") module.exports = LOGIC;
