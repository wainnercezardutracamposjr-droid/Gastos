/* Meus Gastos — app (tela, cadastro, cofre, e-mail e contas). */
(function(){
  "use strict";
  var VERSAO = "1.4.0";
  var L = window.LOGIC, C = window.Cofre;
  var TZ = "America/Sao_Paulo";
  var ENTRE = "Entre minhas contas", A_DEFINIR = "A definir";
  var CATS = [
    ["Combustível","#d9a400"],["Alimentação","#e07a1f"],["Mercado","#2f9e5b"],["Transporte","#2f6fd1"],
    ["Veículo","#8a6a3b"],["Transferências","#5b63c9"],["Casa","#149c9c"],["Lazer","#8a4fd1"],
    ["Saúde","#d14a4a"],["Compras","#c2458f"],["Outros","#7d8a84"],[ENTRE,"#64748b"]
  ];
  var EXTRA_CORES = ["#b5651d","#3f8f8f","#9c3f6b","#5f7d2a","#2d5d9f","#a0522d","#6b5bd1","#c06c00"];
  var BANCOS_LISTA = ["Nubank","Inter","Itaú","Bradesco","Banco do Brasil","Caixa","Santander","C6 Bank","PicPay","Mercado Pago","PagBank","Neon","Next","Sicoob","Sicredi","BTG"];
  var LIST_LIMIT = 40;
  var URL_PONTE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.\-]+|macros)\/s\/[A-Za-z0-9_\-]{20,}\/exec$/;

  /* ---------- utilidades ---------- */
  var $ = function(id){ return document.getElementById(id); };
  var brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  function money(n){ return S.ocultar ? "R$ •••" : brl.format(n || 0); }
  function moneyReal(n){ return brl.format(n || 0); }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(ch){ return { "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "'":"&#39;" }[ch]; }); }
  function r2(n){ return Math.round(n * 100) / 100; }
  function parseValor(s){ var v = L.parseBR(String(s || "").replace(/[^\d.,]/g, "")); return isFinite(v) ? r2(v) : NaN; }
  function uid(p){ var a = crypto.getRandomValues(new Uint8Array(9)); return p + Array.prototype.map.call(a, function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function gerarChave(){
    var a = crypto.getRandomValues(new Uint8Array(32)), s = "";
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function spParts(d){
    var o = {};
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).forEach(function(p){ o[p.type] = p.value; });
    return o;
  }
  function spDate(d){ var p = spParts(d); return p.year + "-" + p.month + "-" + p.day; }
  function spHora(d){ var p = spParts(d); return p.hour + ":" + p.minute; }
  function hojeSP(){ return spDate(new Date()); }
  function mesHoje(){ return hojeSP().slice(0, 7); }
  function shiftMes(m, delta){
    var a = m.split("-").map(Number), y = a[0], mm = a[1] + delta;
    while (mm < 1){ mm += 12; y--; } while (mm > 12){ mm -= 12; y++; }
    return y + "-" + String(mm).padStart(2, "0");
  }
  function ultimoDia(m){ var a = m.split("-").map(Number); return new Date(Date.UTC(a[0], a[1], 0)).getUTCDate(); }
  function addDias(iso, n){ var a = iso.split("-").map(Number); var d = new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)); return d.toISOString().slice(0, 10); }
  function difDias(a, b){ var x = a.split("-").map(Number), y = b.split("-").map(Number); return Math.round((Date.UTC(x[0], x[1]-1, x[2]) - Date.UTC(y[0], y[1]-1, y[2])) / 86400000); }
  function nomeMes(m){ var a = m.split("-").map(Number); return new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(a[0], a[1]-1, 15))); }
  function mesAbrev(iso){ var a = iso.split("-").map(Number); return new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(a[0], a[1]-1, a[2]))).replace(".", ""); }
  function dataCurta(iso){ return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : ""; }
  function horaDe(ts){ var p = spParts(new Date(ts)), d = p.year + "-" + p.month + "-" + p.day; return (d === hojeSP() ? "hoje às " : p.day + "/" + p.month + " às ") + p.hour + ":" + p.minute; }
  function primeiroNome(n){ return String(n || "").trim().split(/\s+/)[0] || ""; }
  function isIOS(){ return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function instalado(){ return window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches); }
  var toastT = null;
  function toast(msg){
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function(){ t.hidden = true; }, 3200);
  }
  function lsGet(k){ try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v){ try { localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- estado ---------- */
  var S = {
    d: null, mes: mesHoje(), aba: "gastos", filtro: null, showAll: false, confirmDel: null, editCat: null,
    askId: null, pulados: new Set(), ocultar: false, addTipo: "gasto",
    sync: { state: "off" }, imp: null, cadPasso: 1, cadBancos: [], perfilBancos: [], ultimaAtiv: Date.now(), escondidoEm: 0, vistos: new Set()
  };

  /* ---------- telas ---------- */
  var TELAS = ["telaInstalar","telaBoas","telaCadastro","telaEntrar","telaRestaurar","telaApagar","telaApp"];
  var telaAtual = null, telaAntes = null;
  function mostrar(id){
    if (telaAtual && telaAtual !== id) telaAntes = telaAtual;
    TELAS.forEach(function(t){ $(t).hidden = t !== id; });
    telaAtual = id;
    window.scrollTo(0, 0);
  }

  function boot(){
    $("versao").textContent = "Versão " + VERSAO + ".";
    camposParcelas();
    if (!window.crypto || !crypto.subtle || !window.indexedDB){
      document.body.innerHTML = '<p class="noscript">Este navegador não tem a proteção que o app precisa. Abra no Safari atualizado.</p>';
      return;
    }
    C.existe().then(function(tem){
      if (tem) return irEntrar();
      if (isIOS() && !instalado() && lsGet("pularInstalar") !== "1") return mostrar("telaInstalar");
      mostrar("telaBoas");
    }, function(){
      mostrar("telaBoas");
      toast("Não deu para abrir o armazenamento. Feche o modo anônimo do Safari.");
    });
    if ("serviceWorker" in navigator && location.protocol === "https:"){
      navigator.serviceWorker.register("./sw.js").catch(function(){});
    }
  }

  /* ---------- cadastro ---------- */
  var COMUNS = ["12345678","123456789","1234567890","senha123","senha1234","password1","abc12345","qwerty123","11111111","00000000","12341234","mudar123","brasil123","admin123","a1234567","1q2w3e4r","iloveyou1","flamengo1","corinthians1","palmeiras1"];
  function avaliarSenha(s){
    s = String(s || "");
    var r = { tam: s.length >= 8, letra: /[A-Za-zÀ-ú]/.test(s), num: /\d/.test(s), comum: s.length > 0 && COMUNS.indexOf(s.toLowerCase()) < 0 && !/^(.)\1+$/.test(s) };
    r.ok = r.tam && r.letra && r.num && r.comum;
    return r;
  }
  function pintarRegras(ul, s){
    var r = avaliarSenha(s);
    ul.querySelectorAll("li").forEach(function(li){
      var k = li.getAttribute("data-r");
      li.classList.toggle("ok", !!s && r[k]);
      li.classList.toggle("ruim", !!s && !r[k] && (k !== "tam" || s.length >= 4));
    });
    return r.ok;
  }
  function desenharBancos(el, lista){
    var todos = BANCOS_LISTA.slice();
    lista.forEach(function(b){ if (todos.indexOf(b) < 0) todos.push(b); });
    el.innerHTML = todos.map(function(b){
      return '<button type="button" data-act="banco" data-banco="' + esc(b) + '" aria-pressed="' + (lista.indexOf(b) >= 0) + '">' + esc(b) + '</button>';
    }).join("");
  }
  function cadIr(n){
    S.cadPasso = n;
    document.querySelectorAll("#cadForm .passo").forEach(function(f){ f.hidden = Number(f.getAttribute("data-passo")) !== n; });
    $("cadPasso").textContent = "Passo " + n + " de 4";
    $("cadBarra").style.width = (n * 25) + "%";
    $("cadVoltar").textContent = n === 1 ? "Cancelar" : "Voltar";
    $("cadSeguir").textContent = n === 4 ? "Criar minha conta" : "Continuar";
    $("cadErr").textContent = "";
    var f = document.querySelector('#cadForm .passo[data-passo="' + n + '"] input');
    if (f && n !== 2) setTimeout(function(){ try { f.focus(); } catch (e) {} }, 60);
  }
  function emailValido(e){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); }
  function cadValidar(n){
    if (n === 1){
      var nome = $("cNomeU").value.trim(), email = $("cEmail").value.trim();
      if (nome.length < 2) return "Escreva o seu nome.";
      if (!emailValido(email)) return "Escreva um e-mail válido.";
    }
    if (n === 2){
      var outro = $("cOutroBanco").value.trim();
      if (outro && S.cadBancos.indexOf(outro) < 0) S.cadBancos.push(L.titleCase(outro));
      if (!S.cadBancos.length) return "Escolha pelo menos um banco.";
    }
    if (n === 3){
      var rd = $("cRenda").value.trim(), dia = $("cDia").value.trim(), sd = $("cSaldo").value.trim();
      if (rd && !(parseValor(rd) >= 0)) return "O salário não está certo. Use só números, como 1500,00.";
      if (dia && !(Number(dia) >= 1 && Number(dia) <= 31)) return "O dia do pagamento vai de 1 a 31.";
      if (sd && !isFinite(parseValor(sd))) return "O saldo não está certo. Use só números, como 250,00.";
      if (rd && parseValor(rd) > 0 && !dia) return "Diga em que dia o salário cai.";
    }
    if (n === 4){
      var s1 = $("cSenha").value, s2 = $("cSenha2").value;
      if (!avaliarSenha(s1).ok) return "A senha ainda não cumpre as regras acima.";
      if (s1 !== s2) return "As duas senhas não estão iguais.";
      if (!$("cEntendi").checked) return "Marque que você entendeu como a senha funciona.";
    }
    return null;
  }
  function dadosNovos(){
    var rd = parseValor($("cRenda").value), dia = Number($("cDia").value) || null, sd = $("cSaldo").value.trim();
    var agora = Date.now();
    return {
      v: 1,
      perfil: { nome: $("cNomeU").value.trim().replace(/\s+/g, " "), email: $("cEmail").value.trim().toLowerCase(), bancos: S.cadBancos.slice(), criadoEm: agora },
      cfg: {
        renda: rd > 0 ? rd : 0, diaPag: dia, pagador: $("cPagador").value.trim(), contas: [], catsFora: [ENTRE],
        saldo: sd ? { valor: parseValor(sd), data: hojeSP(), ts: agora } : null,
        regras: {}, extras: [], trancarMin: 5, ocultar: false, ultimoBackup: 0, inicio: mesHoje(),
        ponte: { url: "", chave: gerarChave(), ativa: false, ultimo: 0, ultimoOk: 0 }
      },
      gastos: {}, entradas: {}, vistos: [], extratos: []
    };
  }
  function cadSeguir(){
    var erro = cadValidar(S.cadPasso);
    if (erro){ $("cadErr").textContent = erro; return; }
    if (S.cadPasso < 4){ cadIr(S.cadPasso + 1); return; }
    var btn = $("cadSeguir"); btn.disabled = true; btn.textContent = "Trancando seus dados…";
    var dados = dadosNovos();
    C.criar($("cSenha").value, dados.perfil.email, dados).then(function(){
      $("cSenha").value = ""; $("cSenha2").value = "";
      abrirApp(dados, true);
    }, function(){
      $("cadErr").textContent = "Não deu para criar a conta neste aparelho. Feche o modo anônimo do Safari e tente de novo.";
    }).then(function(){ btn.disabled = false; btn.textContent = "Criar minha conta"; });
  }

  /* ---------- entrar e trancar ---------- */
  var esperaT = null;
  function irEntrar(){
    $("eSenha").value = ""; $("entrarErr").textContent = ""; $("esqueciBox").hidden = true;
    C.info().then(function(i){
      $("eUser").value = (i && i.login) || "";
      $("entrarQuem").textContent = i && i.login ? "Conta " + i.login + ". Digite sua senha para abrir." : "Digite sua senha para abrir.";
    });
    mostrar("telaEntrar");
    checarEspera();
    $("entrarBio").hidden = true;
    C.temBio().then(function(t){ $("entrarBio").hidden = !t; });
  }
  function erroBio(e){
    var c = e && e.code;
    if (c === "cancelou") return "A digital foi cancelada. Tente de novo ou use a senha.";
    if (c === "sem_prf" || c === "sem_suporte") return "Este navegador não tem a digital que o app precisa. No Android use o Chrome atualizado; no iPhone, o Safari (iOS 18 ou mais novo).";
    if (c === "senha") return "Senha errada.";
    if (c === "bio_invalida") return "A digital mudou neste celular. Entre com a senha e ligue a digital de novo.";
    return "Não deu para usar a digital agora. Use a senha.";
  }
  function entrarBio(){
    var btn = $("entrarBio"); btn.disabled = true; $("entrarErr").textContent = "";
    C.abrirComBio().then(function(d){ abrirApp(d, false); }, function(e){ $("entrarErr").textContent = erroBio(e); })
      .then(function(){ btn.disabled = false; });
  }
  function renderBio(){
    var ok = C.bioSuportado();
    if (!ok){
      $("bioInfo").textContent = "Este navegador não tem digital. No Android use o Chrome atualizado; no iPhone, o Safari.";
      $("bioLigar").hidden = true; $("bioDesligar").hidden = true; $("bioSenhaBox").hidden = true; return;
    }
    C.temBio().then(function(t){
      $("bioInfo").textContent = t ? "A digital está ligada: na tela de entrar, toque em \"Entrar com a digital\". A senha continua valendo." : "Abra o app com a digital ou o Face ID em vez de digitar a senha. A senha continua valendo.";
      $("bioLigar").hidden = t; $("bioDesligar").hidden = !t;
      if (t) $("bioSenhaBox").hidden = true;
      $("bioLigar").textContent = $("bioSenhaBox").hidden ? "Ligar a digital" : "Confirmar";
    });
  }
  function bioLigar(){
    var box = $("bioSenhaBox"), err = $("bioErr"); err.textContent = "";
    if (box.hidden){ box.hidden = false; $("bioLigar").textContent = "Confirmar"; $("bioSenha").focus(); return; }
    var senha = $("bioSenha").value;
    if (!senha){ err.textContent = "Digite sua senha."; return; }
    var btn = $("bioLigar"); btn.disabled = true; btn.textContent = "Ligando…";
    C.ligarBio(senha, S.d && S.d.perfil.nome).then(function(){
      $("bioSenha").value = ""; box.hidden = true; toast("Digital ligada.");
    }, function(e){ err.textContent = erroBio(e); if (e && e.code === "senha") $("bioSenha").value = ""; })
      .then(function(){ btn.disabled = false; renderBio(); });
  }
  function checarEspera(){
    clearInterval(esperaT);
    C.tentativas().then(function(t){
      if (!(t.ate && Date.now() < t.ate)){ $("entrarBtn").disabled = false; return; }
      $("entrarBtn").disabled = true;
      var tick = function(){
        var s = Math.ceil((t.ate - Date.now()) / 1000);
        if (s <= 0){ clearInterval(esperaT); $("entrarBtn").disabled = false; $("entrarErr").textContent = "Pode tentar de novo."; return; }
        $("entrarErr").textContent = "Muitas senhas erradas. Espere " + (s >= 60 ? Math.ceil(s / 60) + " min" : s + " s") + " para tentar de novo.";
      };
      tick(); esperaT = setInterval(tick, 1000);
    });
  }
  function entrar(){
    var senha = $("eSenha").value;
    if (!senha){ $("entrarErr").textContent = "Digite sua senha."; return; }
    var btn = $("entrarBtn"); btn.disabled = true; btn.textContent = "Abrindo…"; $("entrarErr").textContent = "";
    C.abrir(senha).then(function(d){
      $("eSenha").value = "";
      abrirApp(d, false);
    }, function(e){
      $("eSenha").value = "";
      if (e && e.code === "senha"){
        $("entrarErr").textContent = e.ate ? "" : "Senha errada." + (e.n >= 3 ? " Depois de 5 erros o app espera um pouco para deixar tentar de novo." : "");
        if (e.ate) checarEspera();
      } else if (e && e.code === "espera") checarEspera();
      else $("entrarErr").textContent = "Não deu para abrir agora. Tente de novo.";
    }).then(function(){ btn.textContent = "Entrar"; if (!$("entrarErr").textContent.match(/Espere/)) btn.disabled = false; });
  }
  function trancar(motivo){
    if (!S.d) return;
    clearTimeout(salvarT);
    var d = S.d;
    d.vistos = Array.from(S.vistos).slice(-4000);
    (salvarPend ? C.salvar(d) : Promise.resolve()).catch(function(){}).then(function(){
      C.trancar();
    });
    salvarPend = false;
    S.d = null; S.vistos = new Set(); S.imp = null; S.filtro = null; S.askId = null; S.pulados = new Set(); S.confirmDel = null; S.editCat = null;
    ["hero","pay","list","places","contas","regras","foraChips","emailBody","askChips","impPrev"].forEach(function(id){ var el = $(id); if (el) el.innerHTML = ""; });
    ["fRenda","fDiaPag","fPagador","fSaldo","pNome","pEmail","tAtual","tNova","tNova2","fValor","fDesc","askNome"].forEach(function(id){ var el = $(id); if (el) el.value = ""; });
    document.querySelectorAll("details.cfg").forEach(function(dt){ dt.open = false; });
    $("toast").hidden = true;
    $("addForm").hidden = true; $("openAdd").hidden = false;
    irEntrar();
    if (motivo) $("entrarErr").textContent = motivo;
  }
  function atividade(){ S.ultimaAtiv = Date.now(); }
  function checarInatividade(){
    if (!S.d) return;
    var min = S.d.cfg.trancarMin;
    var lim = (min === 0 ? 5 : min) * 60000;
    if (Date.now() - S.ultimaAtiv > lim) trancar("O app trancou sozinho por segurança.");
  }
  document.addEventListener("visibilitychange", function(){
    if (document.hidden){
      S.escondidoEm = Date.now();
      document.body.classList.add("privado");
      if (S.d && salvarPend){ clearTimeout(salvarT); salvarAgora(); }
    } else {
      document.body.classList.remove("privado");
      if (S.d){
        var min = S.d.cfg.trancarMin, fora = Date.now() - (S.escondidoEm || Date.now());
        if (min === 0 ? fora > 3000 : fora > min * 60000) return trancar("O app trancou sozinho por segurança.");
        atividade();
        if (S.d.cfg.ponte.ativa && Date.now() - (S.d.cfg.ponte.ultimoOk || 0) > 5 * 60000) sincronizar();
      }
    }
  });
  window.addEventListener("pagehide", function(){ if (S.d && salvarPend){ clearTimeout(salvarT); salvarAgora(); } });
  ["pointerdown","keydown","touchstart","scroll"].forEach(function(ev){ document.addEventListener(ev, atividade, { passive: true, capture: true }); });
  setInterval(checarInatividade, 10000);
  setInterval(function(){ if (S.d && !document.hidden && S.d.cfg.ponte.ativa && Date.now() - (S.d.cfg.ponte.ultimoOk || 0) > 15 * 60000) sincronizar(); }, 60000);

  function migrarDados(d){
    d.cfg = d.cfg || {};
    if (!Array.isArray(d.cfg.contas)) d.cfg.contas = [];
    if (!Array.isArray(d.cfg.catsFora)) d.cfg.catsFora = [ENTRE];
    if (!d.cfg.regras) d.cfg.regras = {};
    if (!Array.isArray(d.cfg.extras)) d.cfg.extras = [];
    if (typeof d.cfg.trancarMin !== "number") d.cfg.trancarMin = 5;
    if (!d.cfg.ponte) d.cfg.ponte = { url: "", chave: gerarChave(), ativa: false, ultimo: 0, ultimoOk: 0 };
    if (!d.cfg.ponte.chave) d.cfg.ponte.chave = gerarChave();
    d.gastos = d.gastos || {}; d.entradas = d.entradas || {};
    d.vistos = Array.isArray(d.vistos) ? d.vistos : []; d.extratos = Array.isArray(d.extratos) ? d.extratos : [];
    d.perfil = d.perfil || { nome: "", email: "", bancos: [] };
    if (!Array.isArray(d.perfil.bancos)) d.perfil.bancos = [];
    return d;
  }
  function abrirApp(d, novo){
    S.d = migrarDados(d);
    S.vistos = new Set(S.d.vistos);
    S.ocultar = !!S.d.cfg.ocultar;
    S.mes = mesHoje(); S.aba = "gastos"; S.filtro = null; S.showAll = false;
    S.sync = S.d.cfg.ponte.ativa ? { state: "loading", msg: "Buscando seus avisos no Gmail…" } : { state: "off" };
    atividade();
    mostrar("telaApp");
    $("dicaInstalar").hidden = !(isIOS() && !instalado()) || lsGet("dicaFechada") === "1";
    preencherCfg();
    render();
    if (novo){
      toast("Conta criada. Seus dados estão trancados com a sua senha.");
      $("cfgEmail").open = true;
    }
    if (S.d.cfg.ponte.ativa) sincronizar();
  }

  /* ---------- salvar (sempre criptografado) ---------- */
  var salvarT = null, salvarPend = false;
  function salvar(){
    if (!S.d) return;
    salvarPend = true;
    clearTimeout(salvarT);
    salvarT = setTimeout(salvarAgora, 250);
  }
  function salvarAgora(){
    if (!S.d) return Promise.resolve();
    salvarPend = false;
    S.d.vistos = Array.from(S.vistos).slice(-4000);
    return C.salvar(S.d).then(function(){ $("saveNote").hidden = true; }, function(){
      var n = $("saveNote"); n.hidden = false;
      n.textContent = "Não deu para salvar a última alteração neste aparelho. Ela continua na tela; tente de novo ou faça um backup.";
    });
  }

  /* ---------- categorias ---------- */
  function allCats(){ return CATS.concat((S.d.cfg.extras || []).map(function(e){ return [e.nome, e.cor]; })); }
  function corDe(cat){
    if (!cat || cat === A_DEFINIR) return "#9aa5a0";
    var c = allCats().filter(function(x){ return x[0] === cat; })[0];
    return c ? c[1] : "#7d8a84";
  }
  function catDe(v){ return v.categoria || A_DEFINIR; }
  function regraDe(chave){ return chave && S.d.cfg.regras ? S.d.cfg.regras[chave] || null : null; }
  function foraDaConta(v){ return (S.d.cfg.catsFora || []).indexOf(catDe(v)) >= 0; }

  /* ---------- dados ---------- */
  function listaGastos(incluiFora){
    var out = [];
    Object.keys(S.d.gastos).forEach(function(k){ var v = S.d.gastos[k]; if (!v.oculto && typeof v.valor === "number" && v.data && (incluiFora || !foraDaConta(v))) out.push({ id: k, v: v }); });
    return out;
  }
  function listaEntradas(incluiIgnoradas){
    var out = [];
    Object.keys(S.d.entradas).forEach(function(k){ var v = S.d.entradas[k]; if (!v.oculto && typeof v.valor === "number" && v.data && (incluiIgnoradas || !v.entreContas)) out.push({ id: k, v: v }); });
    return out;
  }
  function ordenar(a, b){
    var ka = a.v.data + (a.v.hora || "00:00") + String(a.v.ts || a.v.criadoEm || 0).padStart(15, "0");
    var kb = b.v.data + (b.v.hora || "00:00") + String(b.v.ts || b.v.criadoEm || 0).padStart(15, "0");
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  }
  function doMes(lista, m){ return lista.filter(function(g){ return g.v.data.slice(0, 7) === m; }).sort(ordenar); }
  function soma(lista){ return r2(lista.reduce(function(t, g){ return t + g.v.valor; }, 0)); }
  function rendaFixa(){ return Number(S.d.cfg.renda) > 0 ? Number(S.d.cfg.renda) : 0; }
  function pagadorRe(){
    var nome = String(S.d.cfg.pagador || "").trim();
    if (!nome) return null;
    return new RegExp(nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*"), "i");
  }
  function previstoDe(m){ var dia = Math.min(Number(S.d.cfg.diaPag) || 1, ultimoDia(m)); return m + "-" + String(dia).padStart(2, "0"); }
  /* Pagamento do mês: Pix de quem paga perto do dia combinado (10 dias antes até 10 depois). */
  function pagamentoDoMes(m){
    var fixo = rendaFixa(), prev = previstoDe(m), ini = addDias(prev, -10), fim = addDias(prev, 10);
    var re = pagadorRe(), itens = [];
    listaEntradas().forEach(function(g){
      var v = g.v;
      if (v.data < ini || v.data > fim) return;
      if (re ? re.test((v.descricao || "") + " " + (v.de || "")) : v.valor >= fixo * 0.6) itens.push(v);
    });
    if (!re && itens.length > 1){ itens.sort(function(a, b){ return b.valor - a.valor; }); itens = [itens[0]]; }
    itens.sort(function(a, b){ return a.data < b.data ? -1 : 1; });
    var total = r2(itens.reduce(function(t, v){ return t + v.valor; }, 0));
    return { fixo: fixo, total: total, bonus: Math.max(0, r2(total - fixo)), itens: itens, previsto: prev };
  }
  function aEntrarNoMes(m){
    if (m !== mesHoje() || !rendaFixa() || !S.d.cfg.diaPag) return 0;
    var pg = pagamentoDoMes(m);
    if (pg.total > 0) return 0;
    return hojeSP() <= pg.previsto ? pg.fixo : 0;
  }
  function fixasAVencer(m){
    if (m !== mesHoje()) return 0;
    var hoje = Number(hojeSP().slice(8, 10));
    return r2((S.d.cfg.contas || []).filter(function(c){ return contaAtiva(c, m) && c.dia && c.dia > hoje; }).reduce(function(t, c){ return t + (Number(c.valor) || 0); }, 0));
  }
  /* Conta parcelada: vale do mês da 1ª parcela até o da última; depois sai sozinha da lista. */
  function difMeses(a, b){ var x = a.split("-").map(Number), y = b.split("-").map(Number); return (x[0] - y[0]) * 12 + (x[1] - y[1]); }
  function fimDaConta(c){ return c.parcelas && c.inicio ? shiftMes(c.inicio, c.parcelas - 1) : null; }
  function contaAtiva(c, m){ var f = fimDaConta(c); return !f || (m >= c.inicio && m <= f); }
  function limparContasTerminadas(){
    var cur = mesHoje(), saiu = [];
    S.d.cfg.contas = (S.d.cfg.contas || []).filter(function(c){
      var f = fimDaConta(c);
      if (f && f < cur){ saiu.push(c.nome); return false; }
      return true;
    });
    if (saiu.length){
      salvar();
      toast(saiu.length === 1 ? "Acabaram as parcelas de " + saiu[0] + ". Ela saiu da lista de contas." : "Acabaram as parcelas de " + saiu.join(", ") + ". Elas saíram da lista de contas.");
    }
  }
  function depoisDe(v, A){
    if (v.data > A.data) return true;
    if (v.data < A.data) return false;
    var t = v.ts || (v.origem === "extrato" ? 0 : v.criadoEm) || 0;
    return t > (A.ts || 0);
  }
  /* Saldo: o que tinha na conta no dia informado + o que entrou depois − o que saiu depois, até a data "ate". */
  function saldoAte(ate){
    var A = S.d.cfg.saldo;
    if (!A || !A.data || ate < A.data) return null;
    var e = 0, g = 0;
    listaEntradas().forEach(function(x){ if (depoisDe(x.v, A) && x.v.data <= ate) e += x.v.valor; });
    listaGastos().forEach(function(x){ if (depoisDe(x.v, A) && x.v.data <= ate) g += x.v.valor; });
    return { valor: r2(A.valor + e - g), entrou: r2(e), gastou: r2(g) };
  }
  function contaDoMes(m){
    var gastos = doMes(listaGastos(), m), entradas = doMes(listaEntradas(), m);
    var r = { mes: m, gastou: soma(gastos), entrou: soma(entradas), gastos: gastos };
    var A = S.d.cfg.saldo, cur = mesHoje();
    if (!A || !A.data || m < A.data.slice(0, 7) || m > cur) return r;
    var fimM = m === cur ? "9999-12-31" : m + "-" + String(ultimoDia(m)).padStart(2, "0");
    var s = saldoAte(fimM);
    r.ancora = true;
    r.agora = s.valor;
    if (m === A.data.slice(0, 7)){ r.inicioTipo = "ancora"; r.inicio = A.valor; r.inicioData = A.data; r.entrouDepois = s.entrou; r.gastouDepois = s.gastou; }
    else { r.inicioTipo = "mes"; r.inicio = saldoAte(shiftMes(m, -1) + "-" + String(ultimoDia(shiftMes(m, -1))).padStart(2, "0")).valor; }
    if (m === cur){ r.aEntrar = aEntrarNoMes(m); r.fixas = fixasAVencer(m); r.fim = r2(r.agora + r.aEntrar - r.fixas); }
    return r;
  }

  /* ---------- entrada de gastos (e-mail, extrato, à mão) ---------- */
  function meuNome(n){
    var meu = L.chaveDe(S.d.perfil.nome).split(" ").filter(function(p){ return p.length >= 3; });
    if (meu.length < 2) return false;
    var dele = " " + L.chaveDe(n) + " ";
    return meu.every(function(p){ return dele.indexOf(" " + p + " ") >= 0; });
  }
  /* Mesmo gasto vindo de outro caminho (aviso do e-mail, Shell Box, extrato ou à mão): mesmo valor, até 1 dia de diferença. */
  function parecido(colecao, item){
    var achou = null;
    Object.keys(colecao).some(function(k){
      var v = colecao[k];
      if (v.oculto && !v.estornado) return false;
      if (Math.abs(v.valor - item.valor) > 0.005 || Math.abs(difDias(v.data, item.data)) > 1) return false;
      if (v.origem === item.origem || (v.ligados || []).indexOf(item.origem) >= 0) return false;
      achou = k; return true;
    });
    return achou;
  }
  function ligar(v, item){
    v.ligados = (v.ligados || []).concat([item.origem]);
    if (item.key && !v.key) v.key = item.key;
    if (item.banco && !v.banco) v.banco = item.banco;
  }
  function novoGasto(g, origem, extra){
    var cat = g.categoria || null;
    var r = regraDe(g.chave); if (r) cat = r;
    if (!cat && /^pix para /i.test(g.descricao || "") && meuNome(g.descricao.slice(9))) cat = ENTRE;
    var v = Object.assign({ data: g.data, hora: g.hora || null, valor: g.valor, descricao: g.descricao || "Gasto", categoria: cat, chave: g.chave || null,
      detalhes: g.detalhes || null, banco: g.banco || null, origem: origem, criadoEm: Date.now() }, extra || {});
    return v;
  }
  function addGasto(v){ var id = uid("g"); S.d.gastos[id] = v; return id; }
  function addEntrada(v){
    if (v.de && meuNome(v.de)) v.entreContas = true;
    else if (/^(pix|transferência|depósito) de /i.test(v.descricao || "") && meuNome(v.descricao.replace(/^\S+ de /i, ""))) v.entreContas = true;
    var id = uid("e"); S.d.entradas[id] = v; return id;
  }
  function aplicarEstorno(e){
    var melhor = null, mk = null;
    Object.keys(S.d.gastos).forEach(function(k){
      var v = S.d.gastos[k];
      if (v.oculto || Math.abs(v.valor - e.valor) > 0.005) return;
      var dd = difDias(e.data, v.data);
      if (dd < 0 || dd > 60) return;
      var ponto = (e.chave && v.chave === e.chave ? 100 : 0) - dd;
      if (!melhor || ponto > melhor){ melhor = ponto; mk = k; }
    });
    if (mk){ S.d.gastos[mk].oculto = true; S.d.gastos[mk].estornado = true; return true; }
    addEntrada({ data: e.data, hora: e.hora || null, valor: e.valor, descricao: "Estorno" + (e.descricao && e.descricao !== "Estorno" ? " de " + e.descricao : ""), origem: e.origem || "email", criadoEm: Date.now(), ts: e.ts || null, banco: e.banco || null });
    return false;
  }

  /* ---------- ponte do Gmail ---------- */
  function codigoPonte(chave){
    return [
      "/* Ponte do app Meus Gastos.",
      "   Ela só LÊ os e-mails de gastos (assunto \"Meus gastos\", Shell Box e extratos OFX/CSV) e entrega para o app.",
      "   Não apaga, não envia e não muda nada no seu Gmail. Só funciona com a chave abaixo, que só o seu app tem. */",
      "var CHAVE = \"" + chave + "\";",
      "var DIAS_MAX = 120;",
      "",
      "function doGet() {",
      "  return ContentService.createTextOutput(\"Ponte do Meus Gastos funcionando. Pode fechar esta página.\");",
      "}",
      "",
      "function doPost(e) {",
      "  try {",
      "    var corpo = JSON.parse((e && e.postData && e.postData.contents) || \"{}\");",
      "    if (bloqueado_()) return resposta_({ ok: false, erro: \"bloqueado\" });",
      "    if (!chaveCerta_(String(corpo.k || \"\"))) { errou_(); return resposta_({ ok: false, erro: \"chave\" }); }",
      "    if (corpo.acao === \"teste\") return resposta_({ ok: true, versao: 2 });",
      "    return resposta_(buscar_(Number(corpo.desde) || 0, corpo.remetentes));",
      "  } catch (err) {",
      "    return resposta_({ ok: false, erro: \"falha\", detalhe: String((err && err.message) || err).slice(0, 200) });",
      "  }",
      "}",
      "",
      "function buscar_(desde, remetentes) {",
      "  var agora = Date.now();",
      "  var minimo = agora - DIAS_MAX * 86400000;",
      "  if (!desde || desde < minimo) desde = minimo;",
      "  var dias = Math.max(1, Math.ceil((agora - desde) / 86400000) + 1);",
      "  var bancos = (Array.isArray(remetentes) ? remetentes : []).filter(function (r) { return /^[a-z0-9.-]{3,60}$/.test(String(r)); }).slice(0, 30);",
      "  var deBancos = bancos.length ? \" OR (from:(\" + bancos.join(\" OR \") + \") -category:promotions)\" : \"\";",
      "  var q = \"newer_than:\" + dias + \"d (subject:\\\"meus gastos\\\" OR (from:shell.com.br subject:pagamento) OR (has:attachment (filename:ofx OR filename:csv))\" + deBancos + \")\";",
      "  var threads = GmailApp.search(q, 0, 100);",
      "  var itens = [];",
      "  for (var i = 0; i < threads.length && itens.length < 300; i++) {",
      "    var msgs = threads[i].getMessages();",
      "    for (var j = 0; j < msgs.length && itens.length < 300; j++) {",
      "      var m = msgs[j];",
      "      var t = m.getDate().getTime();",
      "      if (t < desde) continue;",
      "      var item = { id: m.getId(), data: t, assunto: String(m.getSubject()).slice(0, 140), de: String(m.getFrom()).slice(0, 140), texto: String(m.getPlainBody()).slice(0, 6000), anexos: [] };",
      "      var anexos = m.getAttachments({ includeInlineImages: false });",
      "      for (var a = 0; a < anexos.length && a < 3; a++) {",
      "        var nome = String(anexos[a].getName() || \"\");",
      "        if (!/\\.(ofx|csv)$/i.test(nome) || anexos[a].getSize() > 600000) continue;",
      "        item.anexos.push({ nome: nome.slice(0, 120), b64: Utilities.base64Encode(anexos[a].getBytes()) });",
      "      }",
      "      if (item.anexos.length) item.texto = item.texto.slice(0, 300);",
      "      itens.push(item);",
      "    }",
      "  }",
      "  itens.sort(function (x, y) { return x.data - y.data; });",
      "  return { ok: true, versao: 2, agora: agora, itens: itens };",
      "}",
      "",
      "function chaveCerta_(k) {",
      "  if (k.length !== CHAVE.length) return false;",
      "  var d = 0;",
      "  for (var i = 0; i < k.length; i++) d |= k.charCodeAt(i) ^ CHAVE.charCodeAt(i);",
      "  return d === 0;",
      "}",
      "function bloqueado_() { return Number(CacheService.getScriptCache().get(\"erros\") || 0) >= 30; }",
      "function errou_() {",
      "  var c = CacheService.getScriptCache();",
      "  c.put(\"erros\", String(Number(c.get(\"erros\") || 0) + 1), 3600);",
      "}",
      "function resposta_(o) {",
      "  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);",
      "}",
      ""
    ].join("\n");
  }
  /* Bancos que mandam e-mail de cada compra/Pix quando você liga isso no app do banco. */
  var REMETENTES = [["nubank.com.br","Nubank"],["picpay.com","PicPay"],["picpay.com.br","PicPay"],["inter.co","Inter"],["bancointer.com.br","Inter"],
    ["itau.com.br","Itaú"],["bradesco.com.br","Bradesco"],["bb.com.br","Banco do Brasil"],["caixa.gov.br","Caixa"],["santander.com.br","Santander"],
    ["c6bank.com.br","C6 Bank"],["mercadopago.com","Mercado Pago"],["mercadopago.com.br","Mercado Pago"],["pagbank.com.br","PagBank"],["pagseguro.com.br","PagBank"],
    ["neon.com.br","Neon"],["next.me","Next"],["sicoob.com.br","Sicoob"],["sicredi.com.br","Sicredi"],["btgpactual.com","BTG"]];
  var ASSUNTO_MOV = /pix|transfer[eê]ncia|compra|pagamento|pagou|recebe|recebid|enviad|aprovad|d[eé]bito|saque|boleto|comprovante|dep[oó]sito|estorno|reembolso/i;
  var ASSUNTO_PROMO = /off\b|desconto|cupom|oferta|golpe|cashback|antecip|conhe[cç]a|aproveite|ganhe|sorteio|black friday|novidade|limite|fatura|empr[eé]stimo|cr[eé]dito pr[eé]/i;
  function bancoDoRemetente(de){
    var m = String(de || "").toLowerCase().match(/@([a-z0-9.-]+)/);
    if (!m) return null;
    var dom = m[1];
    for (var i = 0; i < REMETENTES.length; i++){ var r = REMETENTES[i][0]; if (dom === r || dom.slice(-(r.length + 1)) === "." + r) return REMETENTES[i][1]; }
    return null;
  }
  function chamarPonte(p, corpo){
    if (!URL_PONTE.test(p.url || "")) return Promise.reject({ code: "url" });
    corpo = Object.assign({ k: p.chave, v: 1 }, corpo);
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function(){ if (ctrl) ctrl.abort(); }, 60000);
    return fetch(p.url, { method: "POST", body: JSON.stringify(corpo), headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: ctrl ? ctrl.signal : undefined })
      .then(function(r){
        if (!r.ok) throw { code: "http", status: r.status };
        return r.text();
      }).then(function(txt){
        var j;
        try { j = JSON.parse(txt); } catch (e) { throw { code: /<html/i.test(txt) ? "acesso" : "resposta" }; }
        if (!j || j.ok !== true) throw { code: (j && j.erro) || "resposta", detalhe: j && j.detalhe };
        return j;
      }, function(e){ if (e && e.code) throw e; throw { code: navigator.onLine === false ? "offline" : "rede" }; })
      .then(function(j){ clearTimeout(t); return j; }, function(e){ clearTimeout(t); throw e; });
  }
  function erroPonte(e){
    var c = e && e.code;
    if (c === "url") return "O endereço da ponte não está certo. Ele começa com https://script.google.com/macros/s/ e termina com /exec.";
    if (c === "chave") return "A ponte não reconheceu a chave. Copie o código de novo, cole no Google e faça uma nova implantação.";
    if (c === "bloqueado") return "A ponte bloqueou o acesso por 1 hora depois de muitas tentativas com a chave errada.";
    if (c === "acesso") return "O Google pediu login. Na implantação, escolha \"Quem pode acessar: Qualquer pessoa\".";
    if (c === "offline") return "Sem internet agora. Os gastos entram quando a internet voltar.";
    if (c === "http") return "O Google respondeu com erro (" + (e.status || "?") + "). Confira se a implantação está ativa.";
    if (c === "falha") return "A ponte deu erro no Google" + (e.detalhe ? ": " + e.detalhe : "") + ". Talvez falte autorizar o acesso ao Gmail.";
    return "Não deu para falar com a ponte agora. Tente de novo daqui a pouco.";
  }
  var sincronizando = false;
  function sincronizar(){
    var p = S.d && S.d.cfg.ponte;
    if (!p || !p.ativa || !p.url || sincronizando) return Promise.resolve();
    sincronizando = true;
    S.sync = { state: "loading", msg: "Buscando seus avisos no Gmail…" }; renderSync();
    var desde = p.ultimo ? p.ultimo - 3 * 86400000 : Date.now() - 45 * 86400000;
    var d0 = S.d;
    return chamarPonte(p, { acao: "buscar", desde: desde, remetentes: REMETENTES.map(function(r){ return r[0]; }) }).then(function(j){
      p.versaoPonte = Number(j.versao) || 1;
      if (S.d !== d0) return;
      var r = processarItens(Array.isArray(j.itens) ? j.itens : []);
      p.ultimoOk = Date.now();
      S.sync = { state: "ok", at: p.ultimoOk, novos: r.gastos, entradas: r.entradas, extratos: r.extratos };
      salvar(); render();
    }, function(e){
      if (S.d !== d0) return;
      S.sync = { state: "err", msg: erroPonte(e) }; renderSync();
    }).then(function(){ sincronizando = false; });
  }
  function processarItens(itens){
    var r = { gastos: 0, entradas: 0, extratos: 0 }, p = S.d.cfg.ponte;
    itens.forEach(function(it){
      if (!it || typeof it.id !== "string" || S.vistos.has(it.id)) return;
      var ts = Number(it.data) || Date.now(), d = new Date(ts), data = spDate(d), hora = spHora(d);
      var texto = String(it.texto || "").slice(0, 6000), assunto = String(it.assunto || "");
      if (ts > (p.ultimo || 0)) p.ultimo = ts;
      if (Array.isArray(it.anexos) && it.anexos.length){
        it.anexos.forEach(function(a){
          try {
            var txt = L.bytesToText(L.b64ToBytes(String(a.b64 || "")));
            var ext = L.parseExtrato(String(a.nome || ""), txt, { semPadrao: true, banco: L.detectarBanco(String(it.de || "") + " " + assunto) });
            if (ext && (ext.gastos.length || ext.entradas.length)){ var res = aplicarExtrato(ext, String(a.nome || "extrato"), "e-mail"); r.gastos += res.gastos; r.entradas += res.entradas; r.extratos++; }
          } catch (e) {}
        });
        S.vistos.add(it.id); return;
      }
      if (/shell\.com\.br/i.test(it.de || "") || /valor final pago/i.test(texto)){
        var sh = L.parseShell(texto);
        if (sh){
          var item = novoGasto(Object.assign({}, sh, { data: sh.data || data, hora: sh.hora || hora }), "shell", { msgId: it.id, ts: ts });
          var ks = parecido(S.d.gastos, item);
          if (ks) ligar(S.d.gastos[ks], item); else { addGasto(item); r.gastos++; }
        }
        S.vistos.add(it.id); return;
      }
      var bancoMail = bancoDoRemetente(it.de);
      if (!/meus\s*gastos/i.test(assunto)){
        /* E-mail do próprio banco (Nubank, PicPay…): só os de movimentação, nunca propaganda. */
        if (!bancoMail || !ASSUNTO_MOV.test(assunto) || ASSUNTO_PROMO.test(assunto)){ S.vistos.add(it.id); return; }
        texto = assunto + ". " + texto.replace(/\s+/g, " ").slice(0, 700);
      }
      var a = L.parseAviso(texto, { assunto: assunto + (bancoMail ? " " + bancoMail : "") });
      if (a && bancoMail && !a.banco) a.banco = bancoMail;
      if (a){
        if (a.tipo === "gasto"){
          var g = novoGasto(Object.assign({}, a, { data: data, hora: hora }), "email", { msgId: it.id, ts: ts });
          var kg = parecido(S.d.gastos, g);
          if (kg) ligar(S.d.gastos[kg], g); else { addGasto(g); r.gastos++; }
        } else if (a.tipo === "entrada"){
          var e = { data: data, hora: hora, valor: a.valor, descricao: a.descricao, de: a.de || null, detalhes: a.detalhes || null, banco: a.banco || null, origem: "email", msgId: it.id, ts: ts, criadoEm: Date.now() };
          var ke = parecido(S.d.entradas, e);
          if (ke) ligar(S.d.entradas[ke], e); else { addEntrada(e); r.entradas++; }
        } else if (a.tipo === "estorno"){
          aplicarEstorno(Object.assign({}, a, { data: data, hora: hora, ts: ts, origem: "email" }));
        }
      }
      S.vistos.add(it.id);
    });
    return r;
  }

  /* ---------- extratos ---------- */
  function contarExtrato(ext){
    var novosG = 0, novosE = 0, jaTem = 0;
    var chaves = new Set();
    Object.keys(S.d.gastos).forEach(function(k){ if (S.d.gastos[k].key) chaves.add(S.d.gastos[k].key); });
    Object.keys(S.d.entradas).forEach(function(k){ if (S.d.entradas[k].key) chaves.add(S.d.entradas[k].key); });
    ext.gastos.forEach(function(g){ if (chaves.has(g.key)) jaTem++; else novosG++; });
    ext.entradas.forEach(function(g){ if (chaves.has(g.key)) jaTem++; else novosE++; });
    return { novosG: novosG, novosE: novosE, jaTem: jaTem };
  }
  function aplicarExtrato(ext, nome, via){
    var res = { gastos: 0, entradas: 0, ligados: 0 };
    var chaves = new Set();
    Object.keys(S.d.gastos).forEach(function(k){ if (S.d.gastos[k].key) chaves.add(S.d.gastos[k].key); });
    Object.keys(S.d.entradas).forEach(function(k){ if (S.d.entradas[k].key) chaves.add(S.d.entradas[k].key); });
    ext.gastos.forEach(function(g){
      if (chaves.has(g.key)) return;
      var item = novoGasto(g, "extrato", { key: g.key, banco: g.banco || ext.banco || null });
      var igual = parecido(S.d.gastos, item);
      if (igual){ ligar(S.d.gastos[igual], item); res.ligados++; return; }
      addGasto(item); res.gastos++;
    });
    ext.entradas.forEach(function(g){
      if (chaves.has(g.key)) return;
      var e = { data: g.data, hora: null, valor: g.valor, descricao: g.descricao || "Entrada", de: g.descricao || null, banco: g.banco || ext.banco || null, origem: "extrato", key: g.key, criadoEm: Date.now() };
      var igual = parecido(S.d.entradas, e);
      if (igual){ ligar(S.d.entradas[igual], e); res.ligados++; return; }
      addEntrada(e); res.entradas++;
    });
    S.d.extratos.push({ nome: String(nome).slice(0, 80), banco: ext.banco || null, periodo: ext.periodo || null, via: via, em: Date.now() });
    S.d.extratos = S.d.extratos.slice(-50);
    return res;
  }
  function lerArquivo(f){
    return new Promise(function(ok, falha){
      if (f.size > 5 * 1024 * 1024) return falha({ code: "grande" });
      var r = new FileReader();
      r.onload = function(){ ok(L.bytesToText(new Uint8Array(r.result))); };
      r.onerror = function(){ falha({ code: "ler" }); };
      r.readAsArrayBuffer(f);
    });
  }
  function escolherExtrato(f){
    $("impErr").textContent = ""; S.imp = null; renderImp();
    if (!f) return;
    lerArquivo(f).then(function(txt){
      var ext = L.parseExtrato(f.name, txt, { semPadrao: true, banco: S.d.perfil.bancos.length === 1 ? S.d.perfil.bancos[0] : null });
      if (!ext || (!ext.gastos.length && !ext.entradas.length)){ $("impErr").textContent = "Não achei gastos nesse arquivo. Ele precisa ser o extrato em OFX ou CSV."; return; }
      S.imp = { ext: ext, nome: f.name, conta: contarExtrato(ext) };
      renderImp();
    }, function(e){ $("impErr").textContent = e && e.code === "grande" ? "Arquivo grande demais." : "Não deu para ler esse arquivo."; });
  }
  function renderImp(){
    var el = $("impPrev");
    if (!S.imp){ el.hidden = true; el.innerHTML = ""; return; }
    var ext = S.imp.ext, c = S.imp.conta;
    el.hidden = false;
    el.innerHTML = '<div class="imp"><p><b>' + esc(ext.banco ? "Extrato " + ext.banco : "Extrato") + '</b>' + (ext.periodo ? " · " + esc(ext.periodo) : "") + '</p>' +
      '<p>' + c.novosG + (c.novosG === 1 ? " gasto" : " gastos") + " e " + c.novosE + (c.novosE === 1 ? " entrada" : " entradas") + " para conferir." +
      (c.jaTem ? " " + c.jaTem + " já estavam no app." : "") + ' Os que já vieram pelos avisos do e-mail não entram de novo.</p>' +
      '<div class="actions"><button type="button" class="btn" data-act="impCancelar">Cancelar</button><button type="button" class="btn primary" data-act="impOk"' + (c.novosG + c.novosE ? "" : " disabled") + '>Importar</button></div></div>';
  }

  /* ---------- tela principal ---------- */
  function render(){
    if (!S.d) return;
    limparContasTerminadas();
    var nome = primeiroNome(S.d.perfil.nome);
    $("ola").textContent = nome ? "Olá, " + nome : "Meus gastos";
    $("btnOcultar").setAttribute("aria-pressed", String(S.ocultar));
    $("btnOcultar").setAttribute("aria-label", S.ocultar ? "Mostrar valores" : "Esconder valores");
    $("mesLabel").textContent = nomeMes(S.mes) + " " + S.mes.slice(0, 4);
    $("nextMes").disabled = S.mes >= mesHoje();
    renderAsk(); renderPay(); renderHero(); renderList(); renderSync(); renderEmail(); renderContas(); renderFora(); renderRegras(); renderImp(); renderBackupInfo();
  }

  function pendentes(){ return listaGastos(true).filter(function(g){ return !g.v.categoria; }).sort(ordenar); }
  var lastAsk = null;
  function renderAsk(){
    var el = $("ask"), pend = pendentes().filter(function(g){ return !S.pulados.has(g.id); });
    if (!pend.length){ el.hidden = true; lastAsk = null; S.askId = null; return; }
    var cur = null;
    if (S.askId) cur = pend.filter(function(p){ return p.id === S.askId; })[0] || null;
    if (!cur) cur = pend[0];
    S.askId = cur.id;
    var v = cur.v;
    el.hidden = false;
    $("askCount").textContent = pend.length === 1 ? "Falta 1" : "Faltam " + pend.length;
    $("askWho").textContent = v.descricao || "Gasto";
    $("askAmt").textContent = money(v.valor);
    $("askDet").textContent = [dataCurta(v.data) + (v.hora ? " às " + v.hora : ""), v.banco, v.detalhes].filter(Boolean).join(" · ");
    if (lastAsk !== cur.id){ $("askNome").value = ""; $("askOutra").hidden = true; $("askOutraNome").value = ""; $("askLembrar").checked = true; lastAsk = cur.id; }
    $("askLembrarBox").hidden = !v.chave;
    $("askLembrarTxt").textContent = "Sempre que aparecer \"" + (v.descricao || "esse lugar") + "\", usar a mesma categoria";
    $("askChips").innerHTML = allCats().map(function(c){
      return '<button type="button" class="pill" style="--c:' + esc(c[1]) + '" data-act="askCat" data-cat="' + esc(c[0]) + '">' + esc(c[0]) + '</button>';
    }).join("") + '<button type="button" class="pill new" data-act="askOutra">+ Outra categoria</button>';
  }
  function classificar(id, cat, nome, lembrar){
    var v = S.d.gastos[id];
    if (!v) return;
    v.categoria = cat;
    if (nome) v.descricao = nome.slice(0, 60);
    if (lembrar && v.chave){
      S.d.cfg.regras[v.chave] = cat;
      Object.keys(S.d.gastos).forEach(function(k){ var x = S.d.gastos[k]; if (!x.categoria && x.chave === v.chave) x.categoria = cat; });
    }
    S.askId = null; salvar(); render();
  }
  function novaCategoria(nome){
    nome = String(nome || "").trim().replace(/\s+/g, " ").slice(0, 30);
    if (!nome) return null;
    var existe = allCats().filter(function(c){ return c[0].toLowerCase() === nome.toLowerCase(); })[0];
    if (existe) return existe[0];
    nome = nome.charAt(0).toUpperCase() + nome.slice(1);
    S.d.cfg.extras.push({ nome: nome, cor: EXTRA_CORES[S.d.cfg.extras.length % EXTRA_CORES.length] });
    return nome;
  }

  function renderPay(){
    var el = $("pay"), m = S.mes;
    if (!rendaFixa() || !S.d.cfg.diaPag || m > mesHoje()){ el.hidden = true; return; }
    var pg = pagamentoDoMes(m), nome = String(S.d.cfg.pagador || "").trim();
    var html = '<div class="pl">' + (nome ? "Pagamento da " + esc(nome) : "Salário") + ' · dia ' + esc(pg.previsto.slice(8, 10)) + '</div>';
    if (pg.total > 0){
      var quando = pg.itens.map(function(v){ return dataCurta(v.data); }).filter(function(d, i, a){ return a.indexOf(d) === i; }).join(" e ");
      html += '<div class="pr num"><div><span>Fixo</span><b>' + esc(money(Math.min(pg.fixo, pg.total))) + '</b></div>' +
        '<div class="bonus"><span>Bonificação</span><b>' + esc(money(pg.bonus)) + '</b></div>' +
        '<div><span>Total</span><b>' + esc(money(pg.total)) + '</b></div></div>' +
        '<p class="pn">Caiu em ' + esc(quando) + (pg.total < pg.fixo ? ". Veio menos que o fixo de " + esc(money(pg.fixo)) + "." : ".") + '</p>';
    } else if (hojeSP() <= pg.previsto){
      html += '<div class="pr num"><div><span>Fixo</span><b>' + esc(money(pg.fixo)) + '</b></div><div><span>Bonificação</span><b>—</b></div></div>' +
        '<p class="pn">Previsto para ' + esc(dataCurta(pg.previsto)) + '. Já está somado no "fim do mês".</p>';
    } else {
      html += '<div class="pr num"><div><span>Fixo</span><b>' + esc(money(pg.fixo)) + '</b></div><div><span>Bonificação</span><b>—</b></div></div>' +
        '<p class="pn">Ainda não chegou o aviso do pagamento deste mês. Ele aparece quando o aviso do banco chegar no e-mail, ou adicione como entrada.</p>';
    }
    el.innerHTML = html; el.hidden = false;
  }

  function catsDoMes(m){
    var tot = {}, total = 0;
    doMes(listaGastos(), m).forEach(function(g){ var c = catDe(g.v); tot[c] = (tot[c] || 0) + g.v.valor; total += g.v.valor; });
    var arr = Object.keys(tot).map(function(k){ return [k, r2(tot[k])]; }).sort(function(a, b){ return b[1] - a[1]; });
    return { arr: arr, total: r2(total) };
  }
  function pctTxt(f){ var p = f * 100; return (p >= 10 || p === 0 ? Math.round(p) : Math.round(p * 10) / 10).toString().replace(".", ",") + "%"; }
  function renderHero(){
    var m = S.mes, cur = mesHoje(), nome = nomeMes(m);
    var cd = catsDoMes(m), arr = cd.arr, total = cd.total;
    if (S.filtro && !arr.some(function(a){ return a[0] === S.filtro; })) S.filtro = null;
    var html = '<h2>Para onde foi o dinheiro em ' + esc(nome) + '</h2>';
    if (!arr.length){
      html += '<div class="empty">Ainda não há gastos em ' + esc(nome) + '.</div>';
    } else {
      var R = 78, Cc = 2 * Math.PI * R, off = 0, segs = "", labels = "";
      arr.forEach(function(a){
        var frac = total > 0 ? a[1] / total : 0, len = frac * Cc;
        var gap = arr.length > 1 ? Math.min(1.6, len * 0.3) : 0;
        var on = S.filtro === a[0];
        segs += '<circle class="seg' + (on ? " on" : "") + '" cx="100" cy="100" r="' + R + '" fill="none" stroke="' + esc(corDe(a[0])) + '" stroke-width="26" ' +
          'stroke-dasharray="' + Math.max(0.01, len - gap).toFixed(2) + ' ' + (Cc - len + gap).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" ' +
          'transform="rotate(-90 100 100)" data-act="fcat" data-cat="' + esc(a[0]) + '" role="button" tabindex="0" ' +
          'aria-label="' + esc(a[0] + ": " + pctTxt(frac) + ", " + money(a[1]) + ". Tocar para ver os gastos") + '"></circle>';
        if (frac >= 0.06){
          var ang = (off + len / 2) / Cc * 2 * Math.PI - Math.PI / 2;
          labels += '<text class="pct" x="' + (100 + R * Math.cos(ang)).toFixed(1) + '" y="' + (100 + R * Math.sin(ang) + 4).toFixed(1) + '" text-anchor="middle">' + pctTxt(frac) + '</text>';
        }
        off += len;
      });
      var sel = S.filtro ? arr.filter(function(a){ return a[0] === S.filtro; })[0] : null;
      var center = sel
        ? '<text class="c1" x="100" y="84" text-anchor="middle">' + esc(sel[0].length > 18 ? sel[0].slice(0, 17) + "…" : sel[0]) + '</text><text class="c2" x="100" y="108" text-anchor="middle">' + esc(money(sel[1])) + '</text><text class="c3" x="100" y="126" text-anchor="middle">' + pctTxt(sel[1] / total) + ' dos gastos</text>'
        : '<text class="c1" x="100" y="88" text-anchor="middle">Gastos do mês</text><text class="c2" x="100" y="112" text-anchor="middle">' + esc(money(total)) + '</text><text class="c3" x="100" y="128" text-anchor="middle">toque numa cor</text>';
      html += '<div class="donut' + (S.filtro ? " sel" : "") + '"><svg viewBox="0 0 200 200" role="group" aria-label="Gastos por categoria">' + segs + labels + center + '</svg></div>';
      html += '<div class="legend">' + arr.map(function(a){
        var on = S.filtro === a[0];
        return '<button type="button" class="lg' + (on ? " on" : "") + (a[0] === A_DEFINIR ? " pend" : "") + '" style="--c:' + esc(corDe(a[0])) + '" data-act="fcat" data-cat="' + esc(a[0]) + '" aria-pressed="' + on + '">' +
          '<i></i><span class="n">' + esc(a[0]) + '</span><span class="p num">' + pctTxt(total > 0 ? a[1] / total : 0) + '</span><span class="v num">' + esc(money(a[1])) + '</span></button>';
      }).join("") + '</div>';
    }
    var fora = {}, foraK;
    listaGastos(true).forEach(function(g){ if (g.v.data.slice(0, 7) === m && foraDaConta(g.v)){ var c = catDe(g.v); fora[c] = r2((fora[c] || 0) + g.v.valor); } });
    foraK = Object.keys(fora);
    if (foraK.length) html += '<p class="formula num">Fora da conta: ' + foraK.map(function(k){ return esc(k) + ' (' + esc(money(fora[k])) + ')'; }).join(", ") + '.</p>';

    var cm = contaDoMes(m), base = 0, usado = 0;
    if (cm.ancora && m === cur){
      html += '<dl class="stats num">' +
        '<div><dt>Sobrando agora</dt><dd class="' + (cm.agora >= 0 ? "pos" : "neg") + '">' + esc(money(cm.agora)) + '</dd></div>' +
        (cm.aEntrar ? '<div><dt>Ainda entra (dia ' + esc(previstoDe(m).slice(8, 10)) + ')</dt><dd>' + esc(money(cm.aEntrar)) + '</dd></div>' : '<div><dt>Entrou no mês</dt><dd>' + esc(money(cm.entrou)) + '</dd></div>') +
        '<div><dt>No fim do mês</dt><dd class="' + (cm.fim >= 0 ? "" : "neg") + '">' + esc(money(cm.fim)) + '</dd></div></dl>';
      var f = cm.inicioTipo === "ancora"
        ? esc(money(cm.inicio)) + ' em ' + esc(dataCurta(cm.inicioData)) + (cm.entrouDepois ? ' + ' + esc(money(cm.entrouDepois)) + ' que entrou' : '') + (cm.gastouDepois ? ' − ' + esc(money(cm.gastouDepois)) + ' de gastos depois' : '')
        : esc(money(cm.inicio)) + ' que sobrou de ' + esc(nomeMes(shiftMes(m, -1))) + (cm.entrou ? ' + ' + esc(money(cm.entrou)) + ' que entrou' : '') + (cm.gastou ? ' − ' + esc(money(cm.gastou)) + ' de gastos' : '');
      html += '<p class="formula num">' + f + ' = ' + esc(money(cm.agora)) + ' sobrando' +
        (cm.aEntrar || cm.fixas ? '. No fim do mês: ' + (cm.aEntrar ? '+ ' + esc(money(cm.aEntrar)) + ' do salário' : '') + (cm.fixas ? ' − ' + esc(money(cm.fixas)) + ' de contas fixas' : '') : '') +
        '. <button type="button" class="linkbtn" data-act="abrirSaldo">Acertar saldo</button></p>';
      if (cm.inicioTipo !== "ancora"){ base = cm.inicio + cm.entrou; usado = cm.gastou; }
    } else if (cm.ancora){
      html += '<dl class="stats num">' +
        '<div><dt>' + (cm.inicioTipo === "ancora" ? "Tinha em " + esc(dataCurta(cm.inicioData)) : "Sobrou de " + esc(nomeMes(shiftMes(m, -1)))) + '</dt><dd>' + esc(money(cm.inicio)) + '</dd></div>' +
        '<div><dt>Entrou</dt><dd>' + esc(money(cm.inicioTipo === "ancora" ? cm.entrouDepois : cm.entrou)) + '</dd></div>' +
        '<div><dt>Sobrou no fim</dt><dd class="' + (cm.agora >= 0 ? "pos" : "neg") + '">' + esc(money(cm.agora)) + '</dd></div></dl>';
      if (cm.inicioTipo !== "ancora"){ base = cm.inicio + cm.entrou; usado = cm.gastou; }
    } else {
      var dif = r2(cm.entrou - cm.gastou);
      html += '<dl class="stats num"><div><dt>Entrou</dt><dd>' + esc(money(cm.entrou)) + '</dd></div>' +
        '<div><dt>Gastou</dt><dd>' + esc(money(cm.gastou)) + '</dd></div>' +
        '<div><dt>Diferença</dt><dd class="' + (dif >= 0 ? "pos" : "neg") + '">' + esc(money(dif)) + '</dd></div></dl>';
      if (m === cur && !S.d.cfg.saldo) html += '<p class="formula">Para ver quanto está sobrando, <button type="button" class="linkbtn" data-act="abrirSaldo">diga quanto você tem hoje</button>.</p>';
      base = cm.entrou; usado = cm.gastou;
    }
    if (base > 0){
      var pct = Math.min(100, usado / base * 100);
      html += '<div class="bar' + (usado > base ? " over" : "") + '" role="img" aria-label="Você já usou ' + Math.round(usado / base * 100) + '% do dinheiro do mês"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="barlabel num">' + Math.round(usado / base * 100) + '% do dinheiro do mês já foi usado</div>';
    }
    $("hero").innerHTML = html;
  }

  function srcLabel(v){ return v.origem === "extrato" ? "Extrato" : v.origem === "email" ? "E-mail" : v.origem === "shell" ? "Shell Box" : "Manual"; }
  function renderList(){
    var ehG = S.aba === "gastos";
    $("abaGastos").setAttribute("aria-selected", String(ehG));
    $("abaEntradas").setAttribute("aria-selected", String(!ehG));
    var items = ehG ? doMes(listaGastos(true), S.mes) : doMes(listaEntradas(true), S.mes);
    if (ehG && S.filtro) items = items.filter(function(g){ return catDe(g.v) === S.filtro; });
    var titulo = ehG ? (S.filtro ? S.filtro + " em " : "Gastos de ") + nomeMes(S.mes) : "Entradas de " + nomeMes(S.mes);
    $("listTitle").textContent = titulo + (items.length ? " (" + items.length + ")" : "");
    $("verTodos").hidden = !(ehG && S.filtro);
    var ls = $("listSum"), pl = $("places");
    if (ehG && S.filtro && items.length){
      ls.hidden = false; ls.textContent = "Total: " + money(soma(items));
      var por = {};
      items.forEach(function(g){ var n = (g.v.descricao || S.filtro).trim(); var k = n.toLowerCase(); if (!por[k]) por[k] = { n: n, t: 0, q: 0 }; por[k].t += g.v.valor; por[k].q++; });
      var lugares = Object.keys(por).map(function(k){ return por[k]; }).sort(function(a, b){ return b.t - a.t; });
      pl.hidden = false;
      pl.innerHTML = '<h3>Quanto você gastou em cada lugar</h3>' + lugares.slice(0, 12).map(function(x){
        return '<div class="place"><span class="n">' + esc(x.n) + '</span><span class="q">' + x.q + (x.q === 1 ? " vez" : " vezes") + '</span><span class="v">' + esc(money(x.t)) + '</span></div>';
      }).join("");
    } else if (!ehG && items.length){
      ls.hidden = false; ls.textContent = "Total que entrou: " + money(soma(items.filter(function(g){ return !g.v.entreContas; }))); pl.hidden = true;
    } else { ls.hidden = true; pl.hidden = true; }
    if (!items.length){
      $("list").innerHTML = '<div class="empty">' + esc(ehG ? "Nenhum gasto em " + nomeMes(S.mes) + " ainda." : "Nenhuma entrada em " + nomeMes(S.mes) + " ainda.") + '</div>';
      $("maisItens").hidden = true; return;
    }
    var shown = S.showAll ? items : items.slice(0, LIST_LIMIT);
    $("list").innerHTML = shown.map(function(g){ return ehG ? itemGasto(g) : itemEntrada(g); }).join("");
    var b = $("maisItens");
    if (!S.showAll && items.length > LIST_LIMIT){ b.hidden = false; b.textContent = "Mostrar todos os " + items.length; } else b.hidden = true;
  }
  function itemGasto(g){
    var v = g.v, cat = catDe(v), c = corDe(cat), conf = S.confirmDel === g.id;
    var delLabel = v.origem === "manual" ? (conf ? "Tocar de novo para apagar" : "Apagar") : (conf ? "Tocar de novo para tirar" : "Tirar da lista");
    var pill = !v.categoria
      ? '<button type="button" class="pill pend" data-act="askAbrir" data-id="' + esc(g.id) + '">A definir · responder</button>'
      : '<button type="button" class="pill" style="--c:' + esc(c) + '" data-act="cat" data-id="' + esc(g.id) + '" aria-label="Categoria: ' + esc(cat) + '. Tocar para mudar">' + esc(cat) + '</button>';
    var chips = "";
    if (S.editCat === g.id){
      chips = '<div class="chips" role="group" aria-label="Escolher categoria">' + allCats().map(function(k){
        return '<button type="button" class="pill' + (k[0] === cat ? " on" : "") + '" style="--c:' + esc(k[1]) + '" data-act="setcat" data-id="' + esc(g.id) + '" data-cat="' + esc(k[0]) + '">' + esc(k[0]) + '</button>';
      }).join("") + '</div>';
    }
    return '<div class="item">' +
      '<div class="day"><b class="num">' + esc(v.data.slice(8, 10)) + '</b><small>' + esc(mesAbrev(v.data)) + '</small></div>' +
      '<div><div class="desc">' + esc(v.descricao || cat) + '</div>' +
        '<div class="meta">' + pill + '<span class="src">' + esc(v.banco || srcLabel(v)) + '</span>' +
        (v.hora ? '<span class="num">' + esc(v.hora) + '</span>' : "") +
        (v.detalhes ? '<span>' + esc(v.detalhes) + '</span>' : "") + '</div></div>' +
      '<div class="right"><span class="amount num">' + esc(money(v.valor)) + '</span>' +
      '<button type="button" class="del' + (conf ? " confirm" : "") + '" data-act="del" data-id="' + esc(g.id) + '">' + delLabel + '</button></div>' +
      chips + '</div>';
  }
  function itemEntrada(g){
    var v = g.v, conf = S.confirmDel === g.id;
    return '<div class="item">' +
      '<div class="day"><b class="num">' + esc(v.data.slice(8, 10)) + '</b><small>' + esc(mesAbrev(v.data)) + '</small></div>' +
      '<div><div class="desc">' + esc(v.descricao || "Entrada") + '</div>' +
        '<div class="meta"><span class="src">' + esc(v.banco || srcLabel(v)) + '</span>' +
        (v.hora ? '<span class="num">' + esc(v.hora) + '</span>' : "") +
        (v.entreContas ? '<span class="tag">entre minhas contas (não conta)</span>' : "") + '</div>' +
        '<div class="meta"><button type="button" class="linkbtn" data-act="entreContas" data-id="' + esc(g.id) + '">' + (v.entreContas ? "Contar como entrada" : "Foi entre minhas contas") + '</button></div></div>' +
      '<div class="right"><span class="amount num" style="color:var(--good)">+ ' + esc(money(v.valor)) + '</span>' +
      '<button type="button" class="del' + (conf ? " confirm" : "") + '" data-act="delE" data-id="' + esc(g.id) + '">' + (conf ? "Tocar de novo para tirar" : "Tirar") + '</button></div></div>';
  }

  function renderSync(){
    var el = $("sync"), s = S.sync, p = S.d.cfg.ponte, inner = "", cls = "card sync ";
    if (!p.ativa){
      cls += "";
      inner = '<div class="line"><div class="txt"><span class="dot"></span><span>Os gastos ainda não entram sozinhos. Ligue o e-mail para isso.</span></div><button type="button" class="btn primary" data-act="abrirEmail">Ligar</button></div>';
    } else if (s.state === "loading"){
      cls += "loading";
      inner = '<div class="line"><div class="txt"><span class="dot"></span><span>' + esc(s.msg || "Buscando…") + '</span></div></div>';
    } else if (s.state === "err"){
      cls += "err";
      inner = '<div class="line"><div class="txt"><span class="dot"></span><span>' + esc(s.msg) + '</span></div><button type="button" class="btn" data-act="sincronizar">Tentar de novo</button></div>';
    } else {
      cls += "ok";
      var quando = p.ultimoOk ? "E-mail verificado " + horaDe(p.ultimoOk) : "E-mail ligado";
      inner = '<div class="line"><div class="txt"><span class="dot"></span><span>' + esc(quando) + '</span></div><button type="button" class="btn" data-act="sincronizar">Atualizar</button></div>';
      if (s.state === "ok" && (s.novos || s.entradas || s.extratos)){
        var partes = [];
        if (s.novos) partes.push(s.novos + (s.novos === 1 ? " gasto novo" : " gastos novos"));
        if (s.entradas) partes.push(s.entradas + (s.entradas === 1 ? " entrada nova" : " entradas novas"));
        if (s.extratos) partes.push(s.extratos + (s.extratos === 1 ? " extrato lido" : " extratos lidos"));
        inner += '<div class="sub">' + esc(partes.join(", ")) + '</div>';
      }
    }
    el.className = cls; el.innerHTML = inner;
  }

  function renderEmail(){
    var el = $("emailBody"), p = S.d.cfg.ponte, email = S.d.perfil.email || "seu Gmail";
    var bancos = S.d.perfil.bancos.length ? S.d.perfil.bancos.join(", ") : "dos seus bancos";
    var aberto = el.getAttribute("data-codigo") === "1";
    var urlDigitada = $("pUrl") ? $("pUrl").value : "";
    var h = '';
    h += '<p class="small">Funciona assim: o iPhone manda cada aviso do banco para o seu Gmail com o assunto <b>Meus gastos</b>, e uma ponte gratuita do Google, na sua própria conta, entrega esses e-mails para este app. A ponte só lê esses e-mails e só abre com a chave secreta que só este app tem.</p>';
    h += '<div class="passo-email' + (p.ativa ? " ok" : "") + '"><h3>1. Criar a ponte no Google ' + (p.ativa ? '<span class="tag ok">pronta</span>' : '') + '</h3>';
    if (!p.ativa){
      h += '<ol>' +
        '<li>Toque em <b>Copiar o código</b> aqui embaixo.</li>' +
        '<li>No Safari, abra <b>script.google.com</b> e entre com o <b>' + esc(email) + '</b>. Se aparecer a versão de celular, toque em <b>aA</b> e em <b>Solicitar site para computador</b>.</li>' +
        '<li>Toque em <b>Novo projeto</b>. Apague o texto que já vem escrito, cole o código e toque no disquete para salvar.</li>' +
        '<li>Toque em <b>Implantar</b> → <b>Nova implantação</b> → na engrenagem, escolha <b>App da Web</b>.</li>' +
        '<li>Em <b>Executar como</b>, deixe <b>Eu</b>. Em <b>Quem pode acessar</b>, escolha <b>Qualquer pessoa</b>. Toque em <b>Implantar</b>.</li>' +
        '<li>Toque em <b>Autorizar acesso</b> e escolha sua conta. Se aparecer "O Google não verificou este app", toque em <b>Avançado</b> e em <b>Acessar</b> (é o seu próprio código). Depois em <b>Permitir</b>.</li>' +
        '<li>Copie o <b>URL do app da Web</b> (termina com /exec) e cole aqui embaixo.</li></ol>' +
        '<div class="actions start"><button type="button" class="btn primary" data-act="copiarPonte">Copiar o código</button><button type="button" class="btn" data-act="verCodigo">' + (aberto ? "Esconder o código" : "Ver o código") + '</button></div>' +
        (aberto ? '<textarea class="codigo" id="codigoPonte" readonly spellcheck="false" aria-label="Código da ponte"></textarea>' : '') +
        '<div class="field"><label for="pUrl">URL do app da Web</label><input id="pUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec"></div>' +
        '<div class="err" id="pErr" role="alert"></div>' +
        '<div class="actions start"><button type="button" class="btn primary" data-act="testarPonte" id="btnTestar">Testar e ligar</button></div>';
    } else {
      if (p.versaoPonte && p.versaoPonte < 2) h += '<p class="warn">Atualize a ponte para o app ler também os e-mails do Nubank, PicPay e outros bancos: toque em <b>Copiar o código</b>, cole no lugar do código antigo no script.google.com, salve, e depois em <b>Implantar → Gerenciar implantações</b> toque no lápis, escolha <b>Nova versão</b> e <b>Implantar</b>. O link continua o mesmo.</p>' +
        '<div class="actions start"><button type="button" class="btn primary" data-act="copiarPonte">Copiar o código</button></div>';
      h += '<p>A ponte está ligada. Os gastos entram quando você abre o app e a cada 15 minutos com ele aberto.</p>' +
        '<div class="actions start"><button type="button" class="btn" data-act="sincronizar">Buscar agora</button><button type="button" class="btn" data-act="desligarPonte">Desligar a ponte</button></div>';
    }
    h += '</div>';
    h += '<div class="passo-email"><h3>2. Mandar os avisos do banco para o e-mail</h3><ol>' +
      '<li>No iPhone, confira se o app <b>Mail</b> tem o seu Gmail: Ajustes → Apps → Mail → Contas. Se não tiver, toque em Adicionar Conta → Google.</li>' +
      '<li>Abra o app <b>Atalhos</b> → aba <b>Automação</b> → <b>+</b> (Nova Automação).</li>' +
      '<li>Escolha <b>Notificação</b>, toque em <b>Aplicativo</b> e marque os apps dos seus bancos (' + esc(bancos) + '). Marque <b>Executar Imediatamente</b> e toque em Seguinte.</li>' +
      '<li>Toque em <b>Nova Automação em Branco</b> → <b>Adicionar Ação</b> → procure <b>Enviar E-mail</b>.</li>' +
      '<li>Destinatário: <b>' + esc(email) + '</b>. Assunto: <b>Meus gastos</b>. Na mensagem, toque e escolha <b>Entrada do Atalho</b>.</li>' +
      '<li>Toque na setinha da ação e desligue <b>Mostrar Folha de Redação</b>. Toque em OK.</li></ol>' +
      '<p class="small">Pronto: cada compra, Pix enviado ou Pix recebido vira um e-mail, e o app lê sozinho. Propaganda do banco é ignorada.</p></div>';
    h += '<div class="passo-email"><h3>Extratos por e-mail (opcional)</h3><p>Se o seu banco manda extrato em OFX ou CSV por e-mail para o ' + esc(email) + ', o app também lê esses arquivos sozinho.</p></div>';
    if (p.ativa) h += '<p class="small">Chave secreta vazou ou trocou de celular? <button type="button" class="linkbtn" data-act="novaChave">Gerar uma chave nova</button> (aí precisa colar o código de novo no Google e fazer uma nova implantação).</p>';
    el.innerHTML = h;
    var ta = $("codigoPonte"); if (ta) ta.value = codigoPonte(p.chave);
    var u = $("pUrl"); if (u) u.value = urlDigitada || p.url || "";
  }

  function nomeMesAno(m){ return nomeMes(m) + (m.slice(0, 4) !== mesHoje().slice(0, 4) ? " de " + m.slice(0, 4) : ""); }
  function infoConta(c){
    var partes = [];
    if (c.dia) partes.push("vence dia " + c.dia);
    var f = fimDaConta(c), cur = mesHoje();
    if (f){
      var atual = difMeses(cur, c.inicio) + 1;
      partes.push("parcela " + Math.min(Math.max(atual, 1), c.parcelas) + " de " + c.parcelas);
      partes.push(f === cur ? "esta é a última" : "a última é em " + nomeMesAno(f));
    } else partes.push("todo mês");
    return partes.join(" · ");
  }
  function camposParcelas(){
    if ($("cfParc")) return;
    var acoes = $("contaForm").querySelector(".actions");
    acoes.insertAdjacentHTML("beforebegin",
      '<div class="field"><label for="cfParc">Em quantas vezes</label><input id="cfParc" inputmode="numeric" autocomplete="off" maxlength="3" placeholder="Todo mês"></div>' +
      '<div class="field"><label for="cfParcAtual">Parcela deste mês</label><input id="cfParcAtual" inputmode="numeric" autocomplete="off" maxlength="3" placeholder="1"></div>' +
      '<p class="small full">Se for parcelado, diga em quantas vezes e qual parcela é a deste mês. Depois da última parcela, a conta sai sozinha da lista. Se for todo mês, sem fim, deixe em branco.</p>');
    acoes.insertAdjacentHTML("afterbegin", '<button type="button" class="btn" id="cfCancelar" data-act="cancelarConta" hidden>Cancelar</button>');
  }
  function renderContas(){
    var cs = S.d.cfg.contas || [];
    if (!cs.length){ $("contas").innerHTML = '<div class="empty">Nenhuma conta fixa ainda.</div>'; return; }
    $("contas").innerHTML = cs.map(function(c){
      var conf = S.confirmDel === "conta:" + c.id;
      return '<div class="conta"><div><div style="font-weight:700">' + esc(c.nome) + '</div><div class="when">' + esc(infoConta(c)) + '</div></div>' +
        '<span class="num" style="font-weight:700">' + esc(money(Number(c.valor) || 0)) + '</span>' +
        '<div style="display:flex;gap:14px;align-items:center"><button type="button" class="del" data-act="editConta" data-id="' + esc(c.id) + '">Editar</button>' +
        '<button type="button" class="del' + (conf ? " confirm" : "") + '" data-act="delConta" data-id="' + esc(c.id) + '">' + (conf ? "Confirmar" : "Tirar") + '</button></div></div>';
    }).join("");
  }
  function limparFormConta(){
    S.editConta = null;
    ["cfNome","cfValor","cfDia","cfParc","cfParcAtual"].forEach(function(id){ $(id).value = ""; });
    $("contaForm").querySelector("button[type=submit]").textContent = "Adicionar conta";
    $("cfCancelar").hidden = true;
  }
  function editarConta(id){
    var c = (S.d.cfg.contas || []).filter(function(x){ return x.id === id; })[0];
    if (!c) return;
    S.editConta = id; S.confirmDel = null;
    $("cfNome").value = c.nome || "";
    $("cfValor").value = (Number(c.valor) || 0).toFixed(2).replace(".", ",");
    $("cfDia").value = c.dia || "";
    $("cfParc").value = c.parcelas || "";
    $("cfParcAtual").value = c.parcelas && c.inicio ? Math.min(Math.max(difMeses(mesHoje(), c.inicio) + 1, 1), c.parcelas) : "";
    $("contaForm").querySelector("button[type=submit]").textContent = "Salvar alteração";
    $("cfCancelar").hidden = false;
    $("cfgErr").textContent = "";
    renderContas();
    $("contaForm").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function renderFora(){
    var f = S.d.cfg.catsFora || [];
    $("foraChips").innerHTML = allCats().concat([[A_DEFINIR, "#9aa5a0"]]).map(function(c){
      return '<label><input type="checkbox" data-act="fora" data-cat="' + esc(c[0]) + '"' + (f.indexOf(c[0]) >= 0 ? " checked" : "") + '>' + esc(c[0]) + '</label>';
    }).join("");
  }
  function renderRegras(){
    var rs = Object.keys(S.d.cfg.regras || {});
    $("regras").innerHTML = !rs.length ? '<div class="empty">Nenhum lembrete ainda.</div>' : rs.sort().map(function(k){
      var conf = S.confirmDel === "regra:" + k;
      return '<div class="conta"><div style="font-weight:700;overflow-wrap:anywhere">' + esc(k) + '</div><span class="pill" style="--c:' + esc(corDe(S.d.cfg.regras[k])) + '">' + esc(S.d.cfg.regras[k]) + '</span>' +
        '<button type="button" class="del' + (conf ? " confirm" : "") + '" data-act="delRegra" data-id="' + esc(k) + '">' + (conf ? "Confirmar" : "Tirar") + '</button></div>';
    }).join("");
  }
  function renderBackupInfo(){
    var u = S.d.cfg.ultimoBackup;
    $("bkInfo").textContent = (u ? "Último backup: " + horaDe(u) + ". " : "Você ainda não fez backup. ") + "Ele fica trancado com a sua senha. Guarde no iCloud Drive ou mande para você: se trocar de celular, é com ele que você volta tudo.";
  }
  function preencherCfg(){
    var c = S.d.cfg;
    $("fRenda").value = rendaFixa() ? rendaFixa().toFixed(2).replace(".", ",") : "";
    $("fDiaPag").value = c.diaPag || "";
    $("fPagador").value = c.pagador || "";
    $("fSaldo").value = ""; $("fSaldoData").value = hojeSP(); $("fSaldoData").max = hojeSP();
    $("pNome").value = S.d.perfil.nome || ""; $("pEmail").value = S.d.perfil.email || "";
    S.perfilBancos = S.d.perfil.bancos.slice(); desenharBancos($("pBancos"), S.perfilBancos);
    $("sTrancar").value = String(c.trancarMin);
    $("tUser").value = S.d.perfil.email || "";
    $("bioSenhaBox").hidden = true; $("bioSenha").value = ""; $("bioErr").textContent = ""; renderBio();
    preencherAdd();
  }
  function preencherAdd(){
    $("fCat").innerHTML = '<option value="">Escolher depois</option>' + allCats().map(function(c){ return '<option>' + esc(c[0]) + '</option>'; }).join("");
    $("fBanco").innerHTML = '<option value="">—</option>' + S.d.perfil.bancos.map(function(b){ return '<option>' + esc(b) + '</option>'; }).join("");
  }
  function tipoAdd(t){
    S.addTipo = t;
    $("tipoGasto").setAttribute("aria-checked", String(t === "gasto"));
    $("tipoEntrada").setAttribute("aria-checked", String(t === "entrada"));
    $("fCatBox").hidden = t !== "gasto";
    $("fDescLbl").textContent = t === "gasto" ? "O que foi" : "De onde veio";
    $("fDesc").placeholder = t === "gasto" ? "Ex.: mercado, lanche, farmácia" : "Ex.: salário, freela, Pix do João";
  }

  /* ---------- backup ---------- */
  function fazerBackup(){
    $("bkErr").textContent = "";
    salvarAgora().then(function(){ return C.exportar(S.d); }).then(function(txt){
      var nome = "backup-meus-gastos-" + hojeSP() + ".json";
      var arq = null;
      try { arq = new File([txt], nome, { type: "application/json" }); } catch (e) {}
      var marcar = function(){ S.d.cfg.ultimoBackup = Date.now(); salvar(); renderBackupInfo(); };
      if (arq && navigator.canShare && navigator.canShare({ files: [arq] })){
        return navigator.share({ files: [arq], title: "Backup do Meus Gastos" }).then(marcar, function(e){
          if (e && e.name === "AbortError") return;
          baixar(txt, nome); marcar();
        });
      }
      baixar(txt, nome); marcar();
    }).catch(function(){ $("bkErr").textContent = "Não deu para fazer o backup agora."; });
  }
  function baixar(txt, nome){
    var url = URL.createObjectURL(new Blob([txt], { type: "application/json" }));
    var a = document.createElement("a"); a.href = url; a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  /* ---------- cliques ---------- */
  document.addEventListener("click", function(ev){
    var b = ev.target.closest("[data-act]");
    if (!b || b.tagName === "INPUT") return;
    var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
    switch (act){
      case "pularInstalar": lsSet("pularInstalar", "1"); mostrar("telaBoas"); break;
      case "irCadastro": S.cadBancos = []; desenharBancos($("cBancos"), S.cadBancos); cadIr(1); mostrar("telaCadastro"); break;
      case "irRestaurar": case "irRestaurarApp":
        $("restErr").textContent = ""; $("rArquivo").value = ""; $("rSenha").value = "";
        C.existe().then(function(t){ $("rAviso").hidden = !t; });
        mostrar("telaRestaurar"); break;
      case "irApagar": $("aConf").value = ""; $("apagarErr").textContent = ""; mostrar("telaApagar"); break;
      case "voltarInicio":
        if (S.d) { mostrar("telaApp"); break; }
        C.existe().then(function(t){ if (t) irEntrar(); else mostrar("telaBoas"); }); break;
      case "esqueci": $("esqueciBox").hidden = !$("esqueciBox").hidden; break;
      case "verSenha":
        var alvo = $(b.getAttribute("data-alvo")), ver = alvo.type === "password";
        alvo.type = ver ? "text" : "password"; b.textContent = ver ? "Ocultar" : "Ver"; b.setAttribute("aria-label", ver ? "Ocultar senha" : "Mostrar senha"); break;
      case "banco":
        var lista = b.closest("#cBancos") ? S.cadBancos : S.perfilBancos, nb = b.getAttribute("data-banco"), i = lista.indexOf(nb);
        if (i >= 0) lista.splice(i, 1); else lista.push(nb);
        b.setAttribute("aria-pressed", String(i < 0)); break;
      case "trancar": trancar(); break;
      case "ocultar": S.ocultar = !S.ocultar; S.d.cfg.ocultar = S.ocultar; salvar(); render(); break;
      case "fecharDica": lsSet("dicaFechada", "1"); $("dicaInstalar").hidden = true; break;
      case "fcat": S.aba = "gastos"; S.filtro = S.filtro === b.getAttribute("data-cat") ? null : b.getAttribute("data-cat"); S.showAll = false; renderHero(); renderList();
        if (S.filtro) $("listCard").scrollIntoView({ behavior: "smooth", block: "start" }); break;
      case "limpaFiltro": S.filtro = null; renderHero(); renderList(); break;
      case "aba": S.aba = b.getAttribute("data-aba"); S.filtro = null; S.showAll = false; S.confirmDel = null; renderHero(); renderList(); break;
      case "mais": S.showAll = true; renderList(); break;
      case "abrirAdd": $("addForm").hidden = false; $("openAdd").hidden = true; tipoAdd("gasto"); $("fData").value = hojeSP(); $("fData").max = hojeSP(); $("fValor").focus(); break;
      case "fecharAdd": $("addForm").hidden = true; $("openAdd").hidden = false; $("addErr").textContent = ""; $("addWarn").textContent = ""; break;
      case "tipoAdd": tipoAdd(b.getAttribute("data-tipo")); break;
      case "cat": S.editCat = S.editCat === id ? null : id; renderList(); break;
      case "setcat": classificarDireto(id, b.getAttribute("data-cat")); break;
      case "del":
        if (S.confirmDel !== id){ S.confirmDel = id; renderList(); break; }
        var gv = S.d.gastos[id];
        if (gv){ if (gv.origem === "manual") delete S.d.gastos[id]; else gv.oculto = true; }
        S.confirmDel = null; salvar(); render(); break;
      case "delE":
        if (S.confirmDel !== id){ S.confirmDel = id; renderList(); break; }
        var ev2 = S.d.entradas[id];
        if (ev2){ if (ev2.origem === "manual") delete S.d.entradas[id]; else ev2.oculto = true; }
        S.confirmDel = null; salvar(); render(); break;
      case "entreContas": var en = S.d.entradas[id]; if (en){ en.entreContas = !en.entreContas; salvar(); render(); } break;
      case "askCat": classificar(S.askId, b.getAttribute("data-cat"), $("askNome").value.trim(), $("askLembrar").checked); break;
      case "askOutra": $("askOutra").hidden = false; $("askOutraNome").focus(); break;
      case "askOutraOk":
        var nc = novaCategoria($("askOutraNome").value);
        if (!nc){ $("askOutraNome").focus(); break; }
        preencherAdd(); classificar(S.askId, nc, $("askNome").value.trim(), $("askLembrar").checked); break;
      case "askPular": if (S.askId) S.pulados.add(S.askId); S.askId = null; renderAsk(); break;
      case "askAbrir": S.pulados.delete(id); S.askId = id; renderAsk(); $("ask").scrollIntoView({ behavior: "smooth", block: "start" }); break;
      case "abrirSaldo": $("cfg").open = true; $("fSaldo").focus(); $("saldoForm").scrollIntoView({ behavior: "smooth", block: "center" }); break;
      case "abrirEmail": $("cfgEmail").open = true; $("cfgEmail").scrollIntoView({ behavior: "smooth", block: "start" }); break;
      case "sincronizar": sincronizar(); break;
      case "copiarPonte":
        var cod = codigoPonte(S.d.cfg.ponte.chave);
        (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(cod) : Promise.reject()).then(function(){
          toast("Código copiado. Agora cole no script.google.com.");
        }, function(){ $("emailBody").setAttribute("data-codigo", "1"); renderEmail(); var ta = $("codigoPonte"); if (ta){ ta.focus(); ta.select(); } toast("Selecione o código e copie."); });
        break;
      case "verCodigo": $("emailBody").setAttribute("data-codigo", $("emailBody").getAttribute("data-codigo") === "1" ? "0" : "1"); renderEmail(); break;
      case "testarPonte": testarPonte(); break;
      case "desligarPonte": S.d.cfg.ponte.ativa = false; S.sync = { state: "off" }; salvar(); render(); break;
      case "novaChave": S.d.cfg.ponte.chave = gerarChave(); S.d.cfg.ponte.ativa = false; S.sync = { state: "off" }; $("emailBody").setAttribute("data-codigo", "0"); salvar(); render(); toast("Chave nova criada. Copie o código e faça uma nova implantação."); break;
      case "editConta": editarConta(id); break;
      case "cancelarConta": limparFormConta(); $("cfgErr").textContent = ""; break;
      case "delConta":
        if (S.editConta === id) limparFormConta();
        if (S.confirmDel !== "conta:" + id){ S.confirmDel = "conta:" + id; renderContas(); break; }
        S.d.cfg.contas = S.d.cfg.contas.filter(function(c){ return c.id !== id; }); S.confirmDel = null; salvar(); render(); break;
      case "delRegra":
        if (S.confirmDel !== "regra:" + id){ S.confirmDel = "regra:" + id; renderRegras(); break; }
        delete S.d.cfg.regras[id]; S.confirmDel = null; salvar(); renderRegras(); break;
      case "impCancelar": S.imp = null; $("impArquivo").value = ""; renderImp(); break;
      case "impOk":
        if (!S.imp) break;
        var res = aplicarExtrato(S.imp.ext, S.imp.nome, "arquivo");
        S.imp = null; $("impArquivo").value = ""; salvar(); render();
        toast(res.gastos + (res.gastos === 1 ? " gasto" : " gastos") + " e " + res.entradas + (res.entradas === 1 ? " entrada" : " entradas") + " importados."); break;
      case "backup": fazerBackup(); break;
      case "entrarBio": entrarBio(); break;
      case "bioLigar": bioLigar(); break;
      case "bioDesligar": C.desligarBio().then(function(){ toast("Digital desligada."); renderBio(); }); break;
    }
  });
  document.addEventListener("keydown", function(ev){
    if ((ev.key === "Enter" || ev.key === " ") && ev.target && ev.target.classList && ev.target.classList.contains("seg") && ev.target.getAttribute("data-act") === "fcat"){
      ev.preventDefault(); ev.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }
    if (ev.key === "Enter" && ev.target && ev.target.id === "askOutraNome"){ ev.preventDefault(); document.querySelector('[data-act="askOutraOk"]').click(); }
  });
  document.addEventListener("change", function(ev){
    var t = ev.target;
    if (t.getAttribute && t.getAttribute("data-act") === "fora"){
      var cat = t.getAttribute("data-cat"), f = (S.d.cfg.catsFora || []).filter(function(c){ return c !== cat; });
      if (t.checked) f.push(cat);
      S.d.cfg.catsFora = f; salvar(); render(); return;
    }
    if (t.id === "impArquivo") escolherExtrato(t.files && t.files[0]);
    if (t.id === "sTrancar"){ S.d.cfg.trancarMin = Number(t.value); salvar(); toast("Pronto."); }
    if (t.id === "rArquivo") $("restErr").textContent = "";
  });
  ["cSenha"].forEach(function(id){ $(id).addEventListener("input", function(){ pintarRegras($("cRegras"), $(id).value); }); });

  function classificarDireto(id, cat){
    var v = S.d.gastos[id]; if (!v) return;
    v.categoria = cat; if (v.chave) S.d.cfg.regras[v.chave] = cat;
    S.editCat = null; salvar(); render();
  }
  function testarPonte(){
    var u = ($("pUrl").value || "").trim(), err = $("pErr"), btn = $("btnTestar");
    err.textContent = "";
    if (!URL_PONTE.test(u)){ err.textContent = erroPonte({ code: "url" }); return; }
    btn.disabled = true; btn.textContent = "Testando…";
    var p = S.d.cfg.ponte, d0 = S.d;
    chamarPonte({ url: u, chave: p.chave }, { acao: "teste" }).then(function(){
      if (S.d !== d0) return;
      p.url = u; p.ativa = true; p.ultimo = 0; p.versaoPonte = 0;
      salvar(); toast("Ponte ligada! Buscando seus avisos…");
      render(); sincronizar();
    }, function(e){ if (S.d !== d0) return; err.textContent = erroPonte(e); btn.disabled = false; btn.textContent = "Testar e ligar"; });
  }

  /* ---------- formulários ---------- */
  function on(id, fn){ $(id).addEventListener("submit", function(ev){ ev.preventDefault(); fn(); }); }
  on("cadForm", cadSeguir);
  $("cadVoltar").addEventListener("click", function(){ if (S.cadPasso === 1) mostrar("telaBoas"); else cadIr(S.cadPasso - 1); });
  on("entrarForm", entrar);
  on("restForm", function(){
    var f = $("rArquivo").files && $("rArquivo").files[0], senha = $("rSenha").value;
    if (!f){ $("restErr").textContent = "Escolha o arquivo do backup."; return; }
    if (!senha){ $("restErr").textContent = "Digite a senha do backup."; return; }
    var btn = $("restBtn"); btn.disabled = true; btn.textContent = "Abrindo o backup…";
    lerArquivo(f).then(function(txt){ return C.restaurar(txt, senha); }).then(function(d){
      $("rSenha").value = ""; S.d = null; abrirApp(d, false); toast("Backup recuperado.");
    }, function(e){
      $("restErr").textContent = e && e.code === "senha" ? "Senha errada para esse backup." : e && e.code === "arquivo" ? "Esse arquivo não é um backup do Meus Gastos." : "Não deu para abrir esse backup.";
    }).then(function(){ btn.disabled = false; btn.textContent = "Voltar backup"; });
  });
  on("apagarForm", function(){
    if ($("aConf").value.trim().toUpperCase() !== "APAGAR"){ $("apagarErr").textContent = "Escreva APAGAR para confirmar."; return; }
    S.d = null;
    C.apagarTudo().then(function(){ try { localStorage.clear(); } catch (e) {} location.reload(); });
  });
  on("addForm", function(){
    var valor = parseValor($("fValor").value), data = $("fData").value, desc = $("fDesc").value.trim(), err = $("addErr");
    err.textContent = ""; $("addWarn").textContent = "";
    if (!(valor > 0)){ err.textContent = "Digite um valor maior que zero, como 12,50."; return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)){ err.textContent = "Escolha a data."; return; }
    if (data > hojeSP()){ err.textContent = "A data não pode ser depois de hoje."; return; }
    var banco = $("fBanco").value || null, agora = Date.now();
    if (S.addTipo === "gasto"){
      var cat = $("fCat").value || (desc ? regraDe(L.chaveDe(desc)) : null) || null;
      addGasto({ data: data, hora: data === hojeSP() ? spHora(new Date()) : null, valor: valor, descricao: desc || cat || "Gasto", categoria: cat, chave: desc ? L.chaveDe(desc) : null, detalhes: null, banco: banco, origem: "manual", criadoEm: agora, ts: agora });
    } else {
      addEntrada({ data: data, hora: data === hojeSP() ? spHora(new Date()) : null, valor: valor, descricao: desc || "Entrada", de: desc || null, banco: banco, origem: "manual", criadoEm: agora, ts: agora });
    }
    S.mes = data.slice(0, 7); S.aba = S.addTipo === "gasto" ? "gastos" : "entradas";
    $("fValor").value = ""; $("fDesc").value = ""; $("fCat").value = "";
    $("addForm").hidden = true; $("openAdd").hidden = false;
    salvar(); render(); toast(S.addTipo === "gasto" ? "Gasto salvo." : "Entrada salva.");
  });
  on("rendaForm", function(){
    var rd = $("fRenda").value.trim(), dia = $("fDiaPag").value.trim(), e = $("cfgErr"); e.textContent = "";
    var v = rd ? parseValor(rd) : 0;
    if (rd && !(v >= 0)){ e.textContent = "O salário não está certo."; return; }
    if (dia && !(Number(dia) >= 1 && Number(dia) <= 31)){ e.textContent = "O dia vai de 1 a 31."; return; }
    S.d.cfg.renda = v; S.d.cfg.diaPag = dia ? Number(dia) : null; S.d.cfg.pagador = $("fPagador").value.trim();
    salvar(); render(); toast("Salário salvo.");
  });
  on("saldoForm", function(){
    var v = parseValor($("fSaldo").value), d = $("fSaldoData").value, e = $("cfgErr"); e.textContent = "";
    if (!isFinite(v) || $("fSaldo").value.trim() === ""){ e.textContent = "Digite quanto tem agora, como 250,00."; return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > hojeSP()){ e.textContent = "Escolha um dia até hoje."; return; }
    S.d.cfg.saldo = { valor: v, data: d, ts: d === hojeSP() ? Date.now() : Date.parse(d + "T23:59:59-03:00") };
    $("fSaldo").value = ""; S.mes = mesHoje();
    salvar(); render(); toast("Saldo atualizado.");
  });
  on("contaForm", function(){
    var n = $("cfNome").value.trim(), v = parseValor($("cfValor").value), dia = $("cfDia").value.trim(), e = $("cfgErr"); e.textContent = "";
    if (!n){ e.textContent = "Escreva o nome da conta."; return; }
    if (!(v > 0)){ e.textContent = "Digite o valor da conta."; return; }
    if (dia && !(Number(dia) >= 1 && Number(dia) <= 31)){ e.textContent = "O dia vai de 1 a 31."; return; }
    var pq = $("cfParc").value.trim(), pa = $("cfParcAtual").value.trim(), parcelas = null, inicio = null;
    if (pq){
      parcelas = Number(pq);
      if (!(parcelas >= 1 && parcelas <= 120 && Math.floor(parcelas) === parcelas)){ e.textContent = "Em quantas vezes: um número de 1 a 120."; return; }
      var atual = pa ? Number(pa) : 1;
      if (!(atual >= 1 && atual <= parcelas && Math.floor(atual) === atual)){ e.textContent = "A parcela deste mês vai de 1 a " + parcelas + "."; return; }
      inicio = shiftMes(mesHoje(), -(atual - 1));
    } else if (pa){ e.textContent = "Diga também em quantas vezes foi parcelado."; return; }
    var nova = { nome: n.slice(0, 40), valor: v, dia: dia ? Number(dia) : null, parcelas: parcelas, inicio: inicio };
    var editando = S.editConta;
    if (editando && S.d.cfg.contas.some(function(c){ return c.id === editando; })){
      S.d.cfg.contas = S.d.cfg.contas.map(function(c){ return c.id === editando ? Object.assign({ id: c.id }, nova) : c; });
    } else S.d.cfg.contas.push(Object.assign({ id: uid("c") }, nova));
    limparFormConta();
    salvar(); render(); toast(editando ? "Conta alterada." : "Conta adicionada.");
  });
  on("perfilForm", function(){
    var n = $("pNome").value.trim(), em = $("pEmail").value.trim(), e = $("perfilErr"); e.textContent = "";
    var outro = $("pOutroBanco").value.trim();
    if (outro && S.perfilBancos.indexOf(outro) < 0) S.perfilBancos.push(L.titleCase(outro));
    if (n.length < 2){ e.textContent = "Escreva o seu nome."; return; }
    if (!emailValido(em)){ e.textContent = "Escreva um e-mail válido."; return; }
    S.d.perfil.nome = n; S.d.perfil.email = em.toLowerCase(); S.d.perfil.bancos = S.perfilBancos.slice();
    $("pOutroBanco").value = ""; desenharBancos($("pBancos"), S.perfilBancos); preencherAdd();
    salvar(); render(); toast("Perfil salvo.");
  });
  on("senhaForm", function(){
    var a = $("tAtual").value, n1 = $("tNova").value, n2 = $("tNova2").value, e = $("senhaErr"); e.textContent = "";
    if (!a){ e.textContent = "Digite a senha atual."; return; }
    if (!avaliarSenha(n1).ok){ e.textContent = "A nova senha precisa ter 8 caracteres ou mais, com letra e número, e não ser comum."; return; }
    if (n1 !== n2){ e.textContent = "As duas senhas novas não estão iguais."; return; }
    C.trocarSenha(a, n1).then(function(){
      $("tAtual").value = ""; $("tNova").value = ""; $("tNova2").value = "";
      toast("Senha trocada. Faça um backup novo: os antigos abrem com a senha antiga.");
    }, function(err){ e.textContent = err && err.code === "senha" ? "A senha atual está errada." : "Não deu para trocar a senha agora."; });
  });
  $("prevMes").addEventListener("click", function(){ S.mes = shiftMes(S.mes, -1); S.filtro = null; S.showAll = false; render(); });
  $("nextMes").addEventListener("click", function(){ if (S.mes < mesHoje()){ S.mes = shiftMes(S.mes, 1); S.filtro = null; S.showAll = false; render(); } });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
