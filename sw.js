
'use strict';

/* ==========================================
   HISTÓRIA CONTADA — SERVICE WORKER
   Cache, atualização e funcionamento offline
========================================== */

const CACHE = 'historia-contada-v9';

const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

/* ==========================================
   INSTALAÇÃO
========================================== */

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

/* ==========================================
   ATIVAÇÃO E LIMPEZA DE CACHES ANTIGOS
========================================== */

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => {
        return Promise.all(
          keys
            .filter(key => key.startsWith('historia-contada-') && key !== CACHE)
            .map(key => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

/* ==========================================
   REQUISIÇÕES E MODO OFFLINE
========================================== */

self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Ignora requisições externas.
  if (url.origin !== self.location.origin) return;

  // Navegação: tenta a rede primeiro e usa o HTML salvo offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(CACHE).then(cache => {
              cache.put('./index.html', copy);
            });
          }

          return response;
        })
        .catch(() => caches.match('./index.html'))
    );

    return;
  }

  // Outros arquivos: cache primeiro, rede depois.
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;

      return fetch(request)
        .then(response => {
          if (!response || !response.ok) return response;

          const copy = response.clone();

          caches.open(CACHE).then(cache => {
            cache.put(request, copy);
          });

          return response;
        })
        .catch(() => {
          return new Response('', {
            status: 503,
            statusText: 'Recurso indisponível offline'
          });
        });
    })
  );
});
