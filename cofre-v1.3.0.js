/* Cofre: guarda os dados só neste aparelho, criptografados com a senha.
   - A senha vira uma chave com PBKDF2-SHA-256 (600 mil rodadas + sal aleatório).
   - Os dados são cifrados com AES-GCM de 256 bits, com uma chave aleatória que só existe embrulhada pela senha.
   - Nada sai do aparelho. Sem a senha (ou um backup com a mesma senha), ninguém lê. */
var Cofre = (function(){
  "use strict";
  var DB_NOME = "meus-gastos-cofre", LOJA = "kv", ITER = 600000;
  var AAD_CHAVE = new TextEncoder().encode("meus-gastos:chave:v1");
  var AAD_DADOS = new TextEncoder().encode("meus-gastos:dados:v1");
  var AAD_BIO = new TextEncoder().encode("meus-gastos:bio:v1");
  var chave = null, fila = Promise.resolve(), pendente = null, dbp = null;

  /* ---------- IndexedDB ---------- */
  function abrirDB(){
    if (dbp) return dbp;
    dbp = new Promise(function(ok, falha){
      var r = indexedDB.open(DB_NOME, 1);
      r.onupgradeneeded = function(){ r.result.createObjectStore(LOJA); };
      r.onsuccess = function(){ var db = r.result; db.onversionchange = function(){ db.close(); dbp = null; }; ok(db); };
      r.onerror = function(){ dbp = null; falha(r.error); };
      r.onblocked = function(){ falha(new Error("blocked")); };
    });
    return dbp;
  }
  function op(modo, fn){
    return abrirDB().then(function(db){
      return new Promise(function(ok, falha){
        var tx = db.transaction(LOJA, modo), st = tx.objectStore(LOJA), res;
        var req = fn(st);
        if (req) req.onsuccess = function(){ res = req.result; };
        tx.oncomplete = function(){ ok(res); };
        tx.onerror = function(){ falha(tx.error); };
        tx.onabort = function(){ falha(tx.error || new Error("abort")); };
      });
    });
  }
  function ler(k){ return op("readonly", function(st){ return st.get(k); }); }
  function gravar(k, v){ return op("readwrite", function(st){ return st.put(v, k); }); }
  function gravarVarios(obj){ return op("readwrite", function(st){ Object.keys(obj).forEach(function(k){ st.put(obj[k], k); }); return null; }); }

  /* ---------- base64 ---------- */
  function b64(buf){
    var u = new Uint8Array(buf), s = "";
    for (var i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  }
  function deB64(s){
    var bin = atob(String(s)), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function aleatorio(n){ return crypto.getRandomValues(new Uint8Array(n)); }

  /* ---------- chaves ---------- */
  function derivar(senha, sal, iter){
    var bytes = new TextEncoder().encode(String(senha).normalize("NFC"));
    return crypto.subtle.importKey("raw", bytes, "PBKDF2", false, ["deriveKey"]).then(function(base){
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iter }, base,
        { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
    });
  }
  function desembrulhar(meta, senha, extraivel){
    return derivar(senha, deB64(meta.sal), meta.iter).then(function(kek){
      return crypto.subtle.unwrapKey("raw", deB64(meta.embrulho), kek, { name: "AES-GCM", iv: deB64(meta.ivChave), additionalData: AAD_CHAVE },
        { name: "AES-GCM", length: 256 }, !!extraivel, ["encrypt", "decrypt"]);
    });
  }
  function embrulhar(dek, senha){
    var sal = aleatorio(16), iv = aleatorio(12);
    return derivar(senha, sal, ITER).then(function(kek){
      return crypto.subtle.wrapKey("raw", dek, kek, { name: "AES-GCM", iv: iv, additionalData: AAD_CHAVE });
    }).then(function(emb){
      return { sal: b64(sal), iter: ITER, ivChave: b64(iv), embrulho: b64(emb) };
    });
  }
  function cifrar(k, dados){
    var iv = aleatorio(12), txt = new TextEncoder().encode(JSON.stringify(dados));
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: AAD_DADOS }, k, txt).then(function(ct){
      return { iv: b64(iv), ct: b64(ct), ts: Date.now() };
    });
  }
  function decifrar(k, pacote){
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(pacote.iv), additionalData: AAD_DADOS }, k, deB64(pacote.ct)).then(function(pt){
      return JSON.parse(new TextDecoder().decode(pt));
    });
  }

  /* ---------- tentativas erradas ---------- */
  function espera(n){ return n < 5 ? 0 : Math.min(30000 * Math.pow(2, n - 5), 3600000); }
  function tentativas(){ return ler("tent").then(function(t){ return t || { n: 0, ate: 0 }; }); }
  function errou(){
    return tentativas().then(function(t){
      var n = (t.n || 0) + 1, w = espera(n), nt = { n: n, ate: w ? Date.now() + w : 0 };
      return gravar("tent", nt).then(function(){ return nt; });
    });
  }

  /* ---------- API ---------- */
  function info(){ return ler("meta").then(function(m){ return m ? { login: m.login || "", criadoEm: m.criadoEm || 0 } : null; }); }
  function existe(){ return ler("meta").then(function(m){ return !!(m && m.embrulho); }); }

  function criar(senha, login, dados){
    var dek;
    return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]).then(function(k){
      dek = k; return embrulhar(dek, senha);
    }).then(function(meta){
      meta.v = 1; meta.login = String(login || ""); meta.criadoEm = Date.now();
      return crypto.subtle.exportKey("raw", dek).then(function(raw){
        return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]).then(function(fixa){
          raw = new Uint8Array(raw); raw.fill(0);
          chave = fixa; dek = null;
          return cifrar(chave, dados);
        });
      }).then(function(pac){ return gravarVarios({ meta: meta, dados: pac, tent: { n: 0, ate: 0 } }); });
    }).then(function(){
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function(){});
    });
  }

  function abrir(senha){
    return tentativas().then(function(t){
      if (t.ate && Date.now() < t.ate) throw { code: "espera", ate: t.ate, n: t.n };
      return ler("meta");
    }).then(function(meta){
      if (!meta || !meta.embrulho) throw { code: "sem_cofre" };
      return desembrulhar(meta, senha, false).then(function(k){
        return ler("dados").then(function(pac){
          if (!pac) throw { code: "sem_dados" };
          return decifrar(k, pac).then(function(d){ chave = k; return gravar("tent", { n: 0, ate: 0 }).then(function(){ return d; }); });
        });
      }, function(e){
        if (e && e.code) throw e;
        return errou().then(function(nt){ throw { code: "senha", n: nt.n, ate: nt.ate }; });
      });
    });
  }

  /* Salva sempre a versão mais nova, uma de cada vez. */
  function salvar(dados){
    if (!chave) return Promise.reject({ code: "trancado" });
    pendente = dados;
    var k = chave;
    fila = fila.then(function(){
      if (!pendente) return;
      var d = pendente; pendente = null;
      return cifrar(k, d).then(function(pac){ return gravar("dados", pac); });
    });
    var p = fila;
    fila = fila.catch(function(){});
    return p;
  }
  function trancar(){ chave = null; pendente = null; }
  function aberto(){ return !!chave; }

  function trocarSenha(atual, nova){
    return ler("meta").then(function(meta){
      return desembrulhar(meta, atual, true).then(function(dek){
        return embrulhar(dek, nova).then(function(novo){
          var m = Object.assign({}, meta, novo);
          return gravar("meta", m);
        });
      }, function(e){ if (e && e.code) throw e; throw { code: "senha" }; });
    });
  }

  /* Backup: arquivo trancado com a mesma senha do app. */
  function exportar(dados){
    if (!chave) return Promise.reject({ code: "trancado" });
    return Promise.all([ler("meta"), cifrar(chave, dados)]).then(function(r){
      var m = r[0];
      return JSON.stringify({ app: "meus-gastos", tipo: "backup", v: 1, feitoEm: new Date().toISOString(), login: m.login || "",
        kdf: { sal: m.sal, iter: m.iter }, chave: { iv: m.ivChave, embrulho: m.embrulho }, dados: r[1] });
    });
  }
  function lerBackup(texto, senha){
    var b;
    try { b = JSON.parse(texto); } catch (e) { return Promise.reject({ code: "arquivo" }); }
    if (!b || b.app !== "meus-gastos" || !b.kdf || !b.chave || !b.dados) return Promise.reject({ code: "arquivo" });
    var meta = { sal: b.kdf.sal, iter: Number(b.kdf.iter) || ITER, ivChave: b.chave.iv, embrulho: b.chave.embrulho };
    if (meta.iter < 100000 || meta.iter > 5000000) return Promise.reject({ code: "arquivo" });
    return desembrulhar(meta, senha, false).then(function(k){
      return decifrar(k, b.dados).then(function(d){ return { dados: d, chave: k, meta: meta, login: b.login || "" }; });
    }, function(){ throw { code: "senha" }; });
  }
  function restaurar(texto, senha){
    return lerBackup(texto, senha).then(function(r){
      var meta = Object.assign({ v: 1, login: r.login, criadoEm: Date.now() }, r.meta);
      chave = r.chave;
      return cifrar(chave, r.dados).then(function(pac){
        return gravarVarios({ meta: meta, dados: pac, tent: { n: 0, ate: 0 } });
      }).then(function(){ return r.dados; });
    });
  }
  function apagarTudo(){
    chave = null; pendente = null;
    return abrirDB().then(function(db){ db.close(); dbp = null; }, function(){}).then(function(){
      return new Promise(function(ok){
        var r = indexedDB.deleteDatabase(DB_NOME);
        r.onsuccess = r.onerror = r.onblocked = function(){ ok(); };
      });
    });
  }

  /* ---------- digital / Face ID ----------
     A digital libera um segredo guardado no próprio celular (passkey com PRF). Esse segredo vira outra chave
     que também abre os dados. A senha continua valendo. */
  function bioSuportado(){
    return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create && window.isSecureContext);
  }
  function chaveDaBio(prf, salH){
    return crypto.subtle.importKey("raw", prf, "HKDF", false, ["deriveKey"]).then(function(base){
      return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: salH, info: new TextEncoder().encode("meus-gastos-digital") }, base,
        { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
    });
  }
  function pedirPrf(credId, salPrf){
    return navigator.credentials.get({ publicKey: { challenge: aleatorio(32), allowCredentials: [{ type: "public-key", id: credId }],
      userVerification: "required", timeout: 60000, extensions: { prf: { eval: { first: salPrf } } } } }).then(function(a){
      var ext = a && a.getClientExtensionResults ? a.getClientExtensionResults() : {};
      var r = ext.prf && ext.prf.results && ext.prf.results.first;
      if (!r) throw { code: "sem_prf" };
      return r;
    }, function(e){ throw { code: e && e.name === "NotAllowedError" ? "cancelou" : "falhou" }; });
  }
  function temBio(){ return ler("meta").then(function(m){ return !!(m && m.bio); }); }
  function ligarBio(senha, nome){
    if (!bioSuportado()) return Promise.reject({ code: "sem_suporte" });
    return ler("meta").then(function(meta){
      return desembrulhar(meta, senha, true).then(function(dek){
        var salPrf = aleatorio(32), credId;
        return navigator.credentials.create({ publicKey: {
          rp: { name: "Meus Gastos" },
          user: { id: aleatorio(16), name: meta.login || "meus-gastos", displayName: nome || meta.login || "Meus Gastos" },
          challenge: aleatorio(32),
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
          timeout: 60000, extensions: { prf: { eval: { first: salPrf } } } } })
        .then(function(cred){
          var ext = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
          if (!ext.prf || ext.prf.enabled === false) throw { code: "sem_prf" };
          credId = new Uint8Array(cred.rawId);
          var r = ext.prf.results && ext.prf.results.first;
          return r || pedirPrf(credId, salPrf);
        }, function(e){ throw { code: e && e.name === "NotAllowedError" ? "cancelou" : "falhou" }; })
        .then(function(prf){
          var salH = aleatorio(16), iv = aleatorio(12);
          return chaveDaBio(prf, salH).then(function(k){
            return crypto.subtle.wrapKey("raw", dek, k, { name: "AES-GCM", iv: iv, additionalData: AAD_BIO });
          }).then(function(emb){
            var m = Object.assign({}, meta, { bio: { cred: b64(credId), salPrf: b64(salPrf), salH: b64(salH), iv: b64(iv), embrulho: b64(emb) } });
            return gravar("meta", m);
          });
        });
      }, function(e){ if (e && e.code) throw e; throw { code: "senha" }; });
    });
  }
  function abrirComBio(){
    return ler("meta").then(function(meta){
      if (!meta || !meta.bio) throw { code: "sem_bio" };
      var b = meta.bio;
      return pedirPrf(deB64(b.cred), deB64(b.salPrf)).then(function(prf){
        return chaveDaBio(prf, deB64(b.salH));
      }).then(function(k){
        return crypto.subtle.unwrapKey("raw", deB64(b.embrulho), k, { name: "AES-GCM", iv: deB64(b.iv), additionalData: AAD_BIO },
          { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]).catch(function(){ throw { code: "bio_invalida" }; });
      }).then(function(dk){
        return ler("dados").then(function(pac){ return decifrar(dk, pac); }).then(function(d){
          chave = dk; return gravar("tent", { n: 0, ate: 0 }).then(function(){ return d; });
        });
      });
    });
  }
  function desligarBio(){
    return ler("meta").then(function(meta){ if (!meta) return; var m = Object.assign({}, meta); delete m.bio; return gravar("meta", m); });
  }

  return { bioSuportado: bioSuportado, temBio: temBio, ligarBio: ligarBio, abrirComBio: abrirComBio, desligarBio: desligarBio,
    existe: existe, info: info, criar: criar, abrir: abrir, salvar: salvar, trancar: trancar, aberto: aberto,
    trocarSenha: trocarSenha, exportar: exportar, lerBackup: lerBackup, restaurar: restaurar, apagarTudo: apagarTudo,
    tentativas: tentativas, ITER: ITER };
})();
