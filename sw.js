const CACHE_NAME = 'labible-v46';

// ---------------------------------------------------------------------------
// 11 septembre 2026 — FAIRE PARVENIR UNE CORRECTION DE data/explications.json
//
// 53 explications ont ete reecrites (les passages de l'Ancien Testament que le
// Nouveau rapporte au Christ). Trois obstacles se cumulaient :
//
//   1. _headers sert /*.json en « max-age=31536000, immutable » : le NAVIGATEUR
//      de chaque lecteur garde l'ancien fichier pendant UN AN.
//   2. app.v2.js demandait /data/explications.json SANS ?v= : rien a changer
//      dans l'URL, donc aucun moyen de percer ce cache.
//   3. Purger Cloudflare ne vide que la bordure, JAMAIS les appareils.
//
// Deux mecanismes distincts, parce qu'il y a deux publics :
//
//   LECTEURS INSTALLES — le service worker se reinstalle des que ce fichier
//   change d'un octet, et les STATIC_ASSETS sont refetches avec
//   { cache: 'reload' }, qui ignore le cache HTTP.
//
//   LECTEURS NON INSTALLES — rien ne se reinstalle chez eux : seul un
//   changement d'URL perce l'« immutable ». D'ou le ?v= sur explications.json
//   dans app.v2.js, et le ?v= sur app.v2.js lui-meme (sinon ils garderaient
//   l'ancien script, qui demande l'ancienne URL).
//
// 13 septembre : explications.json passe a ?v=3 (neuf citations rendues
// litterales) et app.v2.js a ?v=50, PARCE QUE c'est lui qui demande l'URL.
// Versionner la donnee sans versionner le script qui la demande ne sert a
// rien : le lecteur non installe garde l'ancien script, donc l'ancienne URL.
//
// 12 septembre : app.v2.js passe a ?v=49 — le bouton Partager envoyait le
// hash du SPA (labible.app/#Actes-16) au lieu de la page du chapitre
// (labible.app/lsg/actes/16). Aucun apercu de lien sur les reseaux, aucun
// benefice de referencement, et 7,7 Mo telecharges par qui suit le lien.
//
// ⚠️ LA CLE DE CACHE EST L'URL COMPLETE. Les deux lignes de STATIC_ASSETS
// ci-dessous doivent porter EXACTEMENT les URLs demandees par les pages :
// '/data/explications.json?v=3' et '/app.v2.js?v=61'. Une seule des deux
// oubliee, et le fichier est precache sous une cle que personne ne demande.
//
// ⚠️ NE PAS monter CACHE_NAME pour cela. Il reste 'labible-v46', donc :
//    - les STATIC_ASSETS (petits) redescendent : ~250 Ko ;
//    - les DATA_ASSETS sont sautes par « if (await cache.match(url)) return » :
//      les ~11 Mo de la Bible ne bougent pas ;
//    - aucun cache ne devient orphelin, donc activate n'en supprime aucun.
//
// 21 septembre : les explications sont RETIREES DE L'AFFICHAGE, le temps de
// les reecrire. app.v2.js passe a ?v=51 et porte la constante
// EXPLICATIONS_ACTIVES = false ; la ligne '/data/explications.json?v=3' sort
// des STATIC_ASSETS, puisque plus personne ne demande ce fichier. Il reste
// dans le depot : rien n'est supprime. Pour les remettre, remettre la ligne
// ici ET repasser la constante a true dans app.v2.js.
//
// A REFAIRE a chaque modification du CONTENU de data/explications.json :
// incrementer son ?v= ici ET dans app.v2.js, les deux ensemble.
// ---------------------------------------------------------------------------

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/styles.css?v=5',
  '/app.v2.js?v=71',
  '/footer.js',
  '/header.js',
  '/manifest.webmanifest',
  '/a-propos.html',
  '/contact.html',
  '/legal.html',
  '/installer.html',
  '/liens.html',
  '/louis-segond.html',
  '/conditions.html',
  '/confidentialite.html',
  '/quiz.html',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
];

// Donnees volumineuses : tout ce qu'il faut pour que l'application soit
// ENTIEREMENT utilisable hors ligne des la premiere installation.
//
// ATTENTION AUX PARAMETRES DE VERSION : la cle de cache est l'URL complete.
// quiz.html demande '/data/quiz.json?v=1' — precharger '/data/quiz.json'
// (sans le ?v=1) ne servirait a rien. Toujours copier l'URL exacte demandee
// par la page.
const DATA_ASSETS = [
  '/data/lsg1910.json',        // 7,7 Mo — la Bible entiere
  '/data/crossrefs.json',      // 2,4 Mo — 225 053 references croisees
  '/data/quiz.json?v=2',       // 0,8 Mo — les 2 032 questions du quiz
  '/data/versets_themes.json?v=12', // 0,06 Mo : les themes (48 depuis le 14 nov. 2026)
];

// Cles devenues obsoletes par un changement de ?v=. `activate` ne supprime que
// des CACHES ENTIERS, par leur nom : ces entrees-la resteraient indefiniment
// dans 'labible-v46', jamais demandees et jamais liberees.
//
// ⚠️ Liste EXPLICITE, jamais un balayage large du type « supprimer ce qui n'est
// pas dans STATIC_ASSETS » : cela effacerait les pages /lsg/* mises en cache a
// la lecture, et le mode hors ligne avec elles.
const CLES_OBSOLETES = [
  '/app.v2.js?v=47',            // remplace par ?v=48
  '/app.v2.js?v=48',            // remplace par ?v=49 (lien de partage)
  '/app.v2.js?v=49',            // remplace par ?v=50 (13 sept.)
  '/data/explications.json',    // remplace par ?v=2
  '/data/explications.json?v=2',// remplace par ?v=3 (citations litterales)
  '/data/explications.json?v=3',// retiree : explications hors affichage
  '/app.v2.js?v=50',            // remplace par ?v=51 (21 sept.)
  '/app.v2.js?v=51',            // remplace par ?v=52 (selection de plusieurs versets)
  '/app.v2.js?v=52',            // remplace par ?v=53 (14 themes de versets, 8 nov.)
  '/data/versets_themes.json',  // remplace par ?v=2 (14 themes ajoutes, 8 nov.)
  '/app.v2.js?v=53',            // remplace par ?v=54 (theme « Noel » renomme, 8 nov.)
  '/data/versets_themes.json?v=2', // remplace par ?v=3 (meme raison)
  '/app.v2.js?v=54',            // remplace par ?v=55 (14 themes de plus, 8 nov.)
  '/data/versets_themes.json?v=3', // remplace par ?v=4 (meme raison)
  '/app.v2.js?v=55',            // remplace par ?v=56 (3 themes de plus, 8 nov.)
  '/data/versets_themes.json?v=4', // remplace par ?v=5 (meme raison)
  '/app.v2.js?v=56',            // remplace par ?v=57 (titres sans « de Dieu », 9 nov.)
  '/data/versets_themes.json?v=5', // remplace par ?v=6 (meme raison)
  '/app.v2.js?v=57',            // remplace par ?v=58 (« Présence de Dieu », 12 nov.)
  '/data/versets_themes.json?v=6', // remplace par ?v=7 (meme raison)
  '/app.v2.js?v=58',            // remplace par ?v=59 (theme « Les derniers temps », 14 nov.)
  '/data/versets_themes.json?v=7', // remplace par ?v=8 (meme raison)
  '/app.v2.js?v=59',            // remplace par ?v=60 (162 versets « derniers temps », 14 nov.)
  '/data/versets_themes.json?v=8', // remplace par ?v=9 (meme raison)
  '/app.v2.js?v=60',            // remplace par ?v=61 (versets ajoutes a 47 themes, 14 nov.)
  '/app.v2.js?v=61',            // remplace par ?v=62 (verset du jour : 348 versets, 18 nov.)
  '/app.v2.js?v=62',            // remplace par ?v=63 (barre du verset en icones + Ecouter, 18 nov.)
  '/app.v2.js?v=63',            // remplace par ?v=64 (barre du verset sur une seule ligne)
  '/app.v2.js?v=64',            // remplace par ?v=65 (Ecouter : voix d'homme si disponible)
  '/app.v2.js?v=65',            // remplace par ?v=66 (icones Bibliotheque, verset du jour, recherche)
  '/data/versets_themes.json?v=9', // remplace par ?v=10 (meme raison)
  '/app.v2.js?v=66',            // remplace par ?v=67 (propheties de l'Ancien Testament, 21 nov.)
  '/data/versets_themes.json?v=10', // remplace par ?v=11 (derniers temps : 290 versets, 21 nov.)
  '/data/quiz.json?v=1',       // remplace par ?v=2 (titres de Psaumes retires des questions, 21 nov.)
  '/app.v2.js?v=67',            // remplace par ?v=68 (derniers temps revus, 22 nov.)
  '/app.v2.js?v=68',            // remplace par ?v=69 (titre de l'accueil, 22 nov.)
  '/app.v2.js?v=69',            // remplace par ?v=70 (« | » au lieu du tiret long, 22 nov.)
  '/app.v2.js?v=70',            // remplace par ?v=71 (plan de lecture, 2 janv. 2027)
  '/data/versets_themes.json?v=11', // remplace par ?v=12 (derniers temps : versets qui se lisent seuls, 22 nov.)
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await Promise.allSettled(
        STATIC_ASSETS.map(url =>
          fetch(url, { cache: 'reload' }).then(res => {
            if (res.ok) return cache.put(url, res);
          }).catch(() => {})
        )
      );
      // Une donnee deja en cache n'est PAS retelechargee. Sans ce test, la
      // moindre modification de sw.js relancait l'installation et refaisait
      // descendre ~11 Mo a chaque utilisateur deja installe. Ces fichiers ne
      // changent quasiment jamais ; pour en forcer un, changer son ?v= (comme
      // pour quiz.json) ou monter CACHE_NAME.
      //
      // allSettled : une donnee qui echoue (reseau instable) ne fait PAS
      // echouer l'installation. Ce qui manque sera recupere par
      // staleWhileRevalidate a la premiere utilisation.
      await Promise.allSettled(
        DATA_ASSETS.map(async url => {
          try {
            if (await cache.match(url)) return;
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok) await cache.put(url, res);
          } catch {}
        })
      );
      console.log('[SW] Donnees hors ligne mises en cache ✓');
    })
  );
  self.skipWaiting();
});

// Permet a la page de forcer l'activation immediate d'une nouvelle version.
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key !== CACHE_NAME)
        .map(key => {
          console.log('[SW] Suppression ancien cache:', key);
          return caches.delete(key);
        })
    );
    // Puis les entrees perimees A L'INTERIEUR du cache courant.
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CLES_OBSOLETES.map(url => cache.delete(url)));
  })());
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (!url.origin.includes(self.location.origin) && !url.hostname.includes('fonts.googleapis') && !url.hostname.includes('fonts.gstatic')) return;

  // Les donnees volumineuses : cache d'abord, elles ne changent pas souvent.
  if (url.pathname.startsWith('/data/')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (url.hostname.includes('fonts.googleapis') || url.hostname.includes('fonts.gstatic')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // 22 nov. 2026 : header.js et footer.js (sans ?v=) suivent le HTML, sinon une
  // correction de la barre d'onglets n'arrivait qu'a la deuxieme visite.
  if (url.pathname === '/header.js' || url.pathname === '/footer.js') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (request.mode === 'navigate' || request.destination === 'document' || url.pathname.endsWith('.html') || url.pathname === '/') {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Contenu non disponible hors ligne.', { status: 503 });
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request, { cache: 'reload' });
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return caches.match('/offline.html');
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);

  return cached || fetchPromise || new Response('Hors ligne', { status: 503 });
}
