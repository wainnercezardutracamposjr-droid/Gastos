/* Guarda o app no aparelho para abrir rápido e sem internet. Não guarda nenhum dado seu. */
var CACHE = "meus-gastos-v1.0.0";
var ARQUIVOS = ["./", "./index.html", "./app.css", "./logic.js", "./cofre.js", "./app.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];

self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(ARQUIVOS); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener("fetch", function(e){
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* Busca a versão nova quando tem internet; sem internet, usa a guardada. */
  e.respondWith(
    fetch(req).then(function(res){
      if (res && res.ok && res.type === "basic"){
        var copia = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copia); });
      }
      return res;
    }).catch(function(){
      return caches.match(req, { ignoreSearch: true }).then(function(r){ return r || caches.match("./index.html"); });
    })
  );
});
