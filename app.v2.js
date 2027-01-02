/* =========================
   LaBible.app — app.v2.js
   Fonte: /data/lsg1910.json
   ========================= */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const LS = {
  theme: "labible:theme",
  font:  "labible:font",
  last:  "labible:lastRef",
  fav:   "labible:favs",
  hist:  "labible:history",
  plan:  "labible:plan365",
  vdd:   "labible:vddCache",
  wake:  "labible:wakeLock",
  hint:  "labible:hintVerse"
};

const DATA_URL     = "/data/lsg1910.json";
const DATA_URL_CDN = "https://cdn.jsdelivr.net/gh/BMRCO/labible.app@main/data/lsg1910.json";

const state = {
  bible:         null,
  index:         null,
  indexing:      false,
  current:       { book: 0, chapter: 1 },
  deferredPrompt: null,
  readFont:      16,
  vddRef:        null,
  selectedVerse: null,
  explications:  null,
  versetsThemes: null,
  crossrefs:     null
};

/* ---------- helpers ---------- */
function toast(msg){
  const el = $("#toast");
  if(!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2200);
}
function clamp(n, a, b){ return Math.max(a, Math.min(b, n)); }
function normalize(s){
  return (s||"").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/['']/g,"'").replace(/\s+/g," ").trim();
}
function escapeRegExp(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); }
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}
function nowIso(){ return new Date().toISOString(); }
function dateKey(d=new Date()){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

/* ---------- verse action bar ---------- */
function buildVerseShareText(bookName, chapter, verse, text, verseEnd){
  const cleanText = String(text||"").replace(/^¶\s*/,"").trim();
  const ref = refLabel(bookName, chapter, verse, verseEnd);
  return `« ${cleanText} »\n— ${ref} (LSG 1910)`;
}
/* Lien de PARTAGE — la page statique du chapitre, jamais le hash du SPA.
   Meme algorithme que slugify() de generate_chapter_pages.py et que
   slugify_book() de bot.py : les trois doivent rester identiques, sinon le
   lien partage pointe vers une page qui n'existe pas.
     « Ésaïe » -> esaie · « Cantique des Cantiques » -> cantique-des-cantiques
     « 1 Samuel » -> 1-samuel                                                */
function slugifyBook(name){
  return String(name || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/ /g, "-")
    .replace(/[^a-z0-9-]/g, "");
}
function chapterUrl(bookName, chapter){
  return `https://labible.app/lsg/${slugifyBook(bookName)}/${chapter}`;
}
/* Le hash reste l'URL INTERNE de l'application (history.replaceState, liens
   de la liste) : il ouvre le passage dans l'app deja chargee. Il ne doit
   jamais sortir dans un partage — le robot d'un reseau social n'y voit que la
   coquille du SPA, sans titre ni description de chapitre, et le lecteur qui
   le suit telecharge les 7,7 Mo de la Bible au lieu d'une page legere. */
function buildVerseUrl(bookName, chapter){
  return chapterUrl(bookName, chapter);
}

/* ---------- selection de PLUSIEURS versets ----------
   Parfois le sens tient dans deux versets : Jude 18 ne se comprend qu'avec le
   19. La barre d'actions porte donc un « + Verset » qui etend la selection vers
   le BAS, un verset a la fois. Vers le haut n'existe pas : il suffit de partir
   du verset precedent. Un bouton de moins, c'est une barre qui reste lisible a
   une main.

   Plafond a 5 versets : au-dela le texte ne tient plus dans le carre 1080x1080
   a une taille lisible. */
const MAX_VERSETS = 5;

function refLabel(bookName, chapter, v1, v2){
  return `${bookName} ${chapter}:${v1}` + (v2 && v2 > v1 ? `-${v2}` : "");
}

/* Versets du chapitre affiche, tels quels (index 0 = verset 1). */
function chapterVerses(){
  return getBookData(state.current.book)?.get(state.current.chapter) || [];
}

/* Texte continu de v1 a v2. Les versets se suivent sans numero : l'image est
   une citation, pas une page de Bible. Meme choix que le bot pour « 8:38-39 ». */
function joinVerses(v1, v2){
  const arr = chapterVerses(), out = [];
  for(let i = v1; i <= v2; i++){
    const t = arr[i-1];
    if(t == null) continue;
    out.push(String(t).replace(/^\u00b6\s*/, "").trim());
  }
  return out.join(" ");
}

function verseEl(n){ return $(`#verses .verse[data-v="${n}"]`); }

/* Icones des boutons (18 nov. 2026) : meme dessin partout (barre du verset,
   Bibliotheque, verset du jour, recherche). Chaque bouton garde son nom en
   title + aria-label. */
const ICONES = {
  ouvrir:   '<path d="M3 5.5C5.5 4.5 8.5 4.5 12 6.5c3.5-2 6.5-2 9-1v13c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1z"/><path d="M12 6.5v13"/>',
  copier:   '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  partager: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4"/>',
  image:    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 9"/>',
};
function svgIcone(corps){
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${corps}</svg>`;
}
function cssIcones(){
  if(document.getElementById("css-chip-icone")) return;
  const st = document.createElement("style");
  st.id = "css-chip-icone";
  st.textContent = ".chipIcone{display:inline-flex;align-items:center;justify-content:center;min-width:42px;height:40px;padding:0 10px;line-height:0}"
    + ".chipIcone svg{display:block;width:19px;height:19px}"
    + ".chipIcone.enLecture{color:#e2c57a;border-color:rgba(226,197,122,.6)}"
    // Barre du verset : une seule ligne au telephone (base 0, plafond 46px) ;
    // le panneau des references (largeur 100 %) passe dessous.
    + "#verseActionBar{gap:5px!important;padding:8px!important;justify-content:space-between}"
    + "#verseActionBar>.chip.chipIcone{flex:1 1 0;min-width:0;max-width:46px;padding:0;margin:0}";
  document.head.appendChild(st);
}
/* Remplace le contenu d'un bouton existant (HTML statique) par son icone. */
function iconiser(btn, cle, nom){
  if(!btn) return;
  btn.innerHTML = svgIcone(ICONES[cle]);
  btn.classList.add("chipIcone");
  btn.title = nom; btn.setAttribute("aria-label", nom);
}

/* Lecture a voix haute d'un verset (bouton Ecouter) : voix du systeme,
   en francais. Un second appui arrete la lecture. Le texte lu est le texte
   affiche ; seul l'apostrophe typographique devient simple pour la voix. */
function lireVerset(texte, btn){
  const ss = window.speechSynthesis;
  if(!ss) return;
  if(ss.speaking){ ss.cancel(); btn?.classList.remove("enLecture"); return; }
  const u = new SpeechSynthesisUtterance(String(texte).replace(/[\u2019\u02bc]/g, "'"));
  u.lang = "fr-FR";
  u.rate = 0.92;
  // Voix d'homme quand l'appareil en a une (retour de BC, 18 nov. : la voix
  // par defaut d'Android est feminine). Noms connus : Henri (Edge, Windows),
  // Thomas (iPhone, Mac), Paul (Windows), fr-fr-x-frb / frd (Android, Google).
  const fr = (ss.getVoices() || []).filter(v => /^fr/i.test(v.lang));
  const homme = /henri|thomas|paul|claude|daniel|jacques|nicolas|remy|rémy|gérard|gerard|fabrice|antoine|jean|thierry|frb|frd|\bmale|homme|masculin/i;
  const v = fr.find(v => /fr[-_]FR/i.test(v.lang) && homme.test(v.name + " " + v.voiceURI) && /natural|neural|online/i.test(v.name))
         || fr.find(v => /fr[-_]FR/i.test(v.lang) && homme.test(v.name + " " + v.voiceURI))
         || fr.find(v => homme.test(v.name + " " + v.voiceURI))
         || fr.find(v => /fr[-_]FR/i.test(v.lang) && /natural|neural|premium|enhanced/i.test(v.name))
         || fr.find(v => /fr[-_]FR/i.test(v.lang)) || fr[0];
  if(v) u.voice = v;
  u.onend = u.onerror = () => btn?.classList.remove("enLecture");
  btn?.classList.add("enLecture");
  ss.speak(u);
}

function showVerseActions(bookName, chapter, verse, text, el, verseEnd){
  hintDismiss(true);   // le geste est acquis : l'astuce n'a plus lieu d'etre
  const vEnd = Math.max(verse, verseEnd || verse);
  const arr  = chapterVerses();

  // Tout ce qui est dans la plage est surligne, pas seulement le premier.
  $$(".verse.selected").forEach(p => p.classList.remove("selected"));
  let dernier = el;
  for(let n = verse; n <= vEnd; n++){
    const p = verseEl(n) || (n === verse ? el : null);
    if(p){ p.classList.add("selected"); dernier = p; }
  }

  const texte = vEnd > verse ? joinVerses(verse, vEnd) : text;
  state.selectedVerse = { bookName, chapter, verse, verseEnd: vEnd, text: texte };
  $("#verseActionBar")?.remove();

  const bar = document.createElement("div");
  bar.id = "verseActionBar";
  bar.style.cssText = `display:flex;gap:8px;padding:8px 12px;margin-top:4px;background:rgba(226,197,122,.1);border-radius:12px;border:1px solid rgba(226,197,122,.25);flex-wrap:wrap;`;
  const ref = refLabel(bookName, chapter, verse, vEnd);

  // Refaire la barre avec une autre plage, sans toucher au reste.
  const refaire = (v2) => showVerseActions(bookName, chapter, verse, text, el, v2);

  const fermer = () => {
    try{ if("speechSynthesis" in window) speechSynthesis.cancel(); } catch{}
    bar.remove();
    $$(".verse.selected").forEach(p => p.classList.remove("selected"));
    state.selectedVerse = null;
  };

  // 18 nov. 2026 (demande de BC) : boutons en icones, pour tenir sur une
  // ligne. Chaque bouton garde son nom (title + aria-label) : visible au
  // survol, lu par les lecteurs d'ecran. Partager : le symbole habituel des
  // reseaux sociaux. Nouveau : Ecouter, lecture du verset par la voix du
  // telephone (hors ligne, pour n'importe quel verset).
  cssIcones();
  const icone = (nom, svg, action) => {
    const b = document.createElement("button");
    b.className = "chip chipIcone";
    b.type = "button";
    b.title = nom;
    b.setAttribute("aria-label", nom);
    b.innerHTML = svg;
    b.onclick = action;
    return b;
  };
  const SVG = (corps, plein) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="${plein ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${corps}</svg>`;

  const isFav = getFavs().some(f => f.type==="verse" && f.ref===ref);
  const btnFav = icone(isFav ? "Retirer des favoris" : "Ajouter aux favoris",
    SVG('<path d="M6 3h12v18l-6-4-6 4z"/>', isFav),
    () => { toggleFavVerse(bookName, chapter, verse, texte, vEnd); fermer(); });
  if(isFav) btnFav.style.color = "#e2c57a";

  const btnAudio = ("speechSynthesis" in window) ? icone("Écouter",
    SVG('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
    () => lireVerset(texte, btnAudio)) : null;

  const btnCopy = icone("Copier",
    SVG('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
    async () => { await copyText(`${buildVerseShareText(bookName, chapter, verse, texte, vEnd)}\n📖 ${buildVerseUrl(bookName, chapter)}`); fermer(); });

  const btnShare = icone("Partager",
    SVG('<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4"/>'),
    async () => { await shareVerse(bookName, chapter, verse, texte, vEnd); fermer(); });

  const btnImg = icone("Créer une image",
    SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 9"/>'),
    async () => { await shareVerseImage(bookName, chapter, verse, texte, vEnd); fermer(); });

  const btnClose = icone("Fermer",
    SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
    () => { fermer(); });

  // « + Verset » : etendre vers le bas. Absent au dernier verset du chapitre
  // et une fois le plafond atteint — un bouton qui ne fait rien est pire que
  // pas de bouton.
  const plus = icone("Ajouter le verset suivant",
    SVG('<path d="M12 5v14M5 12h14"/>'), () => refaire(vEnd + 1));
  const moins = icone("Retirer le dernier verset",
    SVG('<path d="M5 12h14"/>'), () => refaire(vEnd - 1));

  bar.append(btnFav);
  if(btnAudio) bar.append(btnAudio);
  bar.append(btnCopy, btnShare, btnImg);
  if(vEnd < arr.length && (vEnd - verse + 1) < MAX_VERSETS) bar.append(plus);
  if(vEnd > verse) bar.append(moins);
  bar.append(btnClose);

  // La barre va sous le DERNIER verset de la plage, pas sous le premier :
  // sinon elle couperait la citation en deux.
  dernier.insertAdjacentElement("afterend", bar);

  // Explication du verset (si disponible) — bouton + panneau dans la barre
  // Explication et references croisees restent sur le PREMIER verset de la
  // plage : les deux sont indexees par verset simple. C'est voulu, ne pas
  // « corriger » en y mettant la plage — la cle n'existerait pas.
  attachExplication(bar, `${bookName} ${chapter}:${verse}`);
  const _cb = state.bible.books[state.current.book];
  if(_cb) attachReferences(bar, _cb.nr, chapter, verse);
}

/* ── Explications : RETIREES DE L'AFFICHAGE le 21 septembre 2026 ──────────
   Les 893 explications du fichier sont en cours de reecriture : le registre
   d'origine decrivait le verset de l'exterieur au lieu de parler a qui lit.
   Tant que l'ensemble n'est pas homogene, le bouton « Expliquer » ne
   s'affiche sur aucun verset.

   RIEN N'EST SUPPRIME. data/explications.json reste dans le depot, intact.
   Pour les remettre : passer cette constante a true. C'est la SEULE ligne a
   changer ici — mais il faut alors remettre aussi la ligne
   '/data/explications.json?v=N' dans les STATIC_ASSETS de sw.js, sinon le
   fichier n'est plus prechargé et la fonction ne marche pas hors ligne. */
const EXPLICATIONS_ACTIVES = false;

async function loadExplications(){
  if(state.explications) return state.explications;
  // En cas d'echec (hors ligne, 404), on NE met rien en cache : un objet
  // vide est "truthy" et desactiverait la fonctionnalite pour toute la
  // session, meme apres le retour du reseau. On renvoie {} sans le stocker,
  // pour que la prochaine tentative refasse la requete.
  try{
    // ?v=3 (13 sept. 2026) — neuf citations rendues litterales : sept etaient
    // miennes et citaient un verset du Nouveau Testament avec des mots qui
    // n'y sont pas. ?v=2 le 11 sept. pour les 53 explications reecrites.
    // Sans ce parametre,
    // _headers sert ce fichier en « immutable, max-age=1 an » et le
    // navigateur d'un lecteur non installe garderait l'ancien jusqu'en 2027.
    // A INCREMENTER a chaque modification du CONTENU de explications.json,
    // en meme temps que la ligne correspondante de STATIC_ASSETS dans sw.js :
    // la cle de cache du service worker est l'URL COMPLETE, ?v= compris.
    const res = await fetch("/data/explications.json?v=3");
    if(!res.ok) return {};
    state.explications = await res.json();
  } catch { return {}; }
  return state.explications;
}

/* ---------- vue "Versets" (thèmes) — intégrée à l'app ---------- */
async function loadVersetsThemes(){
  if(state.versetsThemes) return state.versetsThemes;
  // En cas d'echec (hors ligne, 404), on NE met rien en cache : un objet
  // vide est "truthy" et desactiverait la fonctionnalite pour toute la
  // session, meme apres le retour du reseau. On renvoie {} sans le stocker,
  // pour que la prochaine tentative refasse la requete.
  try{
    const res = await fetch("/data/versets_themes.json?v=12");
    if(!res.ok) return {};
    state.versetsThemes = await res.json();
  } catch { return {}; }
  return state.versetsThemes;
}

function versetsShowHub(){
  $("#versetsTheme").style.display = "none";
  $("#versetsHub").style.display = "";
}

function versetsShowTheme(key){
  const themes = state.versetsThemes || {};
  const t = themes[key];
  if(!t) return;

  $("#themeIcon").innerHTML = t.icon;
  $("#themeLabel").textContent = t.label;
  $("#themeLead").innerHTML = `${escapeHtml(t.lead)} <strong>${t.refs.length} versets</strong> — Bible Louis Segond 1910.`;

  const list = $("#themeVerseList");
  list.innerHTML = "";
  t.refs.forEach(([bookName, c, v]) => {
    const bi = findBookIndex(bookName);
    if(bi < 0) return;
    const bookMap = getBookData(bi);
    const verses  = bookMap?.get(c) || [];
    const text    = verses[v - 1];
    if(text === undefined) return;

    const a = document.createElement("a");
    a.className = "versetItem";
    a.href = "#";
    const refSpan = document.createElement("span");
    refSpan.className = "versetRef";
    refSpan.textContent = `${bookName} ${c}:${v}`;
    const textSpan = document.createElement("span");
    textSpan.className = "versetText";
    textSpan.textContent = `« ${String(text).replace(/^¶\s*/g, "").trim()} »`;
    a.append(refSpan, textSpan);
    a.addEventListener("click", async (e) => { e.preventDefault(); await openReference({ bi, c, v }); });
    list.appendChild(a);
  });

  $("#versetsHub").style.display = "none";
  $("#versetsTheme").style.display = "";
  $("#versetsTheme").scrollIntoView({ block: "start", behavior: "instant" });
}

// Libellés courts pour les cartes du hub (l'entête "Versets par thème" donne déjà
// le contexte ; le titre complet — "Versets sur…" — reste utilisé dans la vue détail).
const VERSETS_SHORT_LABEL = {
  protection: "Protection", guerison: "Guérison", paix: "Paix",
  amour: "Amour", esperance: "Espérance", priere: "Prière",
  promesses: "Promesses", deuil: "Réconfort dans le deuil", pardon: "Pardon",
  peur: "Peur et angoisse", confiance: "Confiance", force: "Force et courage",
  famille: "Famille", gratitude: "Gratitude et louange", combat: "Combat spirituel",
  solitude: "Présence de Dieu", "derniers-temps": "Derniers temps",
  foi: "Foi", encouragement: "Encouragement", sagesse: "Sagesse", joie: "Joie",
  benediction: "Bénédiction", mariage: "Mariage", enfants: "Enfants", amitie: "Amitié",
  travail: "Travail", tristesse: "Tristesse", salut: "Salut", "saint-esprit": "Saint-Esprit",
  "naissance-de-jesus": "Naissance de Jésus", "nouvel-an": "Nouvelle année",
  resurrection: "Résurrection", grace: "Grâce", patience: "Patience", humilite: "Humilité",
  colere: "Colère", argent: "Argent", mere: "Mère", pere: "Père", jeunes: "Jeunes",
  femmes: "Femmes", matin: "Matin", soir: "Soir", repentance: "Repentance",
  "vie-eternelle": "Vie éternelle",
  "paroles-de-jesus": "Paroles de Jésus", propheties: "Prophéties", psaumes: "Psaumes"
};

async function renderVersetsHub(){
  const themes = await loadVersetsThemes();
  const grid = $("#themeGrid");
  if(grid.dataset.built === "1") return;
  grid.innerHTML = "";
  Object.entries(themes).forEach(([key, t]) => {
    const card = document.createElement("a");
    card.className = "themeCard";
    card.href = "#";
    const short = VERSETS_SHORT_LABEL[key] || t.label;
    card.innerHTML = `<span class="em">${t.icon}</span> ${escapeHtml(short)}`;
    card.addEventListener("click", (e) => { e.preventDefault(); versetsShowTheme(key); });
    grid.appendChild(card);
  });
  grid.dataset.built = "1";
}

function attachExplication(bar, refKey){
  if(!EXPLICATIONS_ACTIVES) return;   // voir la constante, plus haut
  function inject(map){
    if(!map || !map[refKey]) return;
    if(bar.querySelector(".btnExplain")) return;
    const btnExp = document.createElement("button");
    btnExp.className = "chip btnExplain";
    btnExp.style.borderColor = "rgba(226,197,122,.4)";
    btnExp.textContent = "💡 Expliquer";
    bar.insertBefore(btnExp, bar.lastChild);

    const panel = document.createElement("div");
    panel.style.cssText = "display:none;width:100%;margin-top:8px;padding:12px 14px;background:rgba(226,197,122,.07);border:1px solid rgba(226,197,122,.22);border-radius:12px;line-height:1.65;font-size:14.5px;";
    panel.textContent = map[refKey];
    bar.appendChild(panel);

    btnExp.addEventListener("click", () => {
      const open = panel.style.display !== "none";
      panel.style.display = open ? "none" : "block";
      btnExp.textContent = open ? "💡 Expliquer" : "▲ Masquer";
    });
  }
  if(state.explications) inject(state.explications);
  else loadExplications().then(inject);
}

async function loadCrossRefs(){
  if(state.crossrefs) return state.crossrefs;
  // En cas d'echec (hors ligne, 404), on NE met rien en cache : un objet
  // vide est "truthy" et desactiverait la fonctionnalite pour toute la
  // session, meme apres le retour du reseau. On renvoie {} sans le stocker,
  // pour que la prochaine tentative refasse la requete.
  try{
    const res = await fetch("/data/crossrefs.json");
    if(!res.ok) return {};
    state.crossrefs = await res.json();
  } catch { return {}; }
  return state.crossrefs;
}

function _biFromNr(nr){
  const b = state.bible.books;
  for(let i=0;i<b.length;i++) if(b[i].nr === nr) return i;
  return -1;
}
function _refVerseText(nr, c, v){
  const bm = state.bible.data.get(nr);
  const arr = bm && bm.get(c);
  const t = arr && arr[v-1];
  return t ? String(t).replace(/¶/g,"").replace(/\s+/g," ").trim() : "";
}

function attachReferences(bar, bookNr, chapter, verse){
  loadCrossRefs().then(map => {
    const byBook = map && map[String(bookNr)];
    const list = byBook && byBook[`${chapter}:${verse}`];
    if(!list || !list.length) return;
    if(bar.querySelector(".btnRefs")) return;

    const btn = document.createElement("button");
    btn.className = "chip chipIcone btnRefs";
    btn.style.borderColor = "rgba(226,197,122,.4)";
    btn.title = "Références croisées";
    btn.setAttribute("aria-label", "Références croisées");
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
    bar.insertBefore(btn, bar.lastChild);

    const panel = document.createElement("div");
    panel.style.cssText = "display:none;width:100%;margin-top:8px;padding:6px;background:rgba(226,197,122,.05);border:1px solid rgba(226,197,122,.22);border-radius:12px;";

    for(const [tb,tc,tv] of list){
      const bi = _biFromNr(tb);
      if(bi < 0) continue;
      const name = state.bible.books[bi].name;
      const row = document.createElement("a");
      row.href = `#${name}-${tc}`;
      row.style.cssText = "display:block;padding:9px 10px;border-radius:9px;text-decoration:none;color:inherit;";
      const rref = document.createElement("div");
      rref.style.cssText = "font-family:'EB Garamond',serif;font-weight:600;font-size:15px;color:#c9a640;";
      rref.textContent = `${name} ${tc}:${tv}`;
      const rtxt = document.createElement("div");
      rtxt.style.cssText = "font-family:'EB Garamond',serif;font-size:13.5px;opacity:.6;margin-top:2px;line-height:1.4;";
      const t = _refVerseText(tb, tc, tv);
      rtxt.textContent = t.length > 120 ? t.slice(0,118).trim()+"…" : t;
      row.append(rref, rtxt);
      row.addEventListener("click", async (e) => { e.preventDefault(); await openReference({ bi, c:tc, v:tv }); });
      panel.appendChild(row);
    }

    const credit = document.createElement("div");
    credit.style.cssText = "font-size:10.5px;opacity:.4;text-align:center;padding:7px 4px 3px;";
    credit.textContent = "Références croisées · OpenBible.info · CC BY";
    panel.appendChild(credit);

    bar.appendChild(panel);
    btn.addEventListener("click", () => {
      const open = panel.style.display !== "none";
      panel.style.display = open ? "none" : "block";
      // Bouton en icone (18 nov.) : on garde l'icone, l'etat ouvert se lit
      // a la couleur doree et au nom (lecteurs d'ecran).
      btn.classList.toggle("enLecture", !open);
      const nom = open ? "Références croisées" : "Masquer les références";
      btn.title = nom; btn.setAttribute("aria-label", nom);
    });
  });
}

async function shareVerse(bookName, chapter, verse, text, verseEnd){
  const shareText = buildVerseShareText(bookName, chapter, verse, text, verseEnd);
  const url = buildVerseUrl(bookName, chapter);
  if(navigator.share){
    try{ await navigator.share({ title:`${refLabel(bookName, chapter, verse, verseEnd)} | LaBible.app`, text: shareText, url }); } catch{}
  } else { await copyText(`${shareText}\n📖 ${url}`); }
}

async function shareVerseImage(bookName, chapter, verse, text, verseEnd){
  try{
    const ref = refLabel(bookName, chapter, verse, verseEnd);
    const cv = await renderVerseImage(bookName, chapter, verse, text, verseEnd);
    const blob = await new Promise(r => cv.toBlob(r, "image/png"));
    if(!blob){ toast("Impossible de générer l'image."); return; }
    const fname = `labible-${bookName}-${chapter}-${verse}${verseEnd && verseEnd > verse ? "-" + verseEnd : ""}.png`.replace(/[^\w.-]+/g, "_");
    const file = new File([blob], fname, { type:"image/png" });
    const url = buildVerseUrl(bookName, chapter);
    const caption = `${ref} | LaBible.app\n📖 ${url}`;
    if(navigator.canShare && navigator.canShare({ files:[file] })){
      try{ await navigator.share({ files:[file], title:`${ref} | LaBible.app`, text: caption }); return; }
      catch(e){ if(e && e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Image enregistrée.");
  } catch(e){ toast("Erreur lors de la création de l'image."); }
}

function _roundRect(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

function _wrapCanvas(ctx, text, maxW){
  const words = text.split(" ").filter(Boolean);
  const lines = []; let cur = words[0] || "";
  for(let i=1;i<words.length;i++){
    const w = words[i];
    if(ctx.measureText(cur + " " + w).width <= maxW) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if(cur) lines.push(cur);
  return lines;
}

const IMG_PALETTES = {
  psaume:    { top:[8,16,40],  bot:[4,9,24],   accent:[150,185,220], wm:[100,130,165] },
  proverbe:  { top:[26,18,8],  bot:[15,10,4],  accent:[214,170,90],  wm:[150,120,70] },
  jesus:     { top:[12,12,12], bot:[4,4,4],    accent:[205,180,120], wm:[125,112,72] },
  prophetie: { top:[22,10,38], bot:[13,5,24],  accent:[190,160,210], wm:[140,120,165] },
  default:   { top:[10,14,30], bot:[6,10,22],  accent:[201,166,64],  wm:[130,120,80] },
};
function _norm(s){ return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(); }
const _WISDOM = ["proverbes","ecclesiaste","job"];
const _GOSPELS = ["matthieu","marc","luc","jean"];
const _PROPHETS = ["esaie","jeremie","lamentations","ezechiel","daniel","osee","joel","amos","abdias","jonas","michee","nahum","habacuc","sophonie","aggee","zacharie","malachie","apocalypse"];
function paletteForBook(bookName){
  const b = _norm(bookName);
  if(b.indexOf("psaume") === 0) return IMG_PALETTES.psaume;
  if(_WISDOM.includes(b)) return IMG_PALETTES.proverbe;
  if(_GOSPELS.includes(b)) return IMG_PALETTES.jesus;
  if(_PROPHETS.includes(b)) return IMG_PALETTES.prophetie;
  return IMG_PALETTES.default;
}

async function renderVerseImage(bookName, chapter, verse, text, verseEnd){
  const W = 1080, H = 1080;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  try{
    await document.fonts.load('400 60px "EB Garamond"');
    await document.fonts.load('600 46px "EB Garamond"');
    await document.fonts.load('600 30px "DM Sans"');
    await document.fonts.ready;
  } catch {}
  // fond dégradé + halo doré + cadre
  const P = paletteForBook(bookName);
  const rgb = (c,a) => (a==null ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
  const g = ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0, rgb(P.top)); g.addColorStop(1, rgb(P.bot));
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
  const rg = ctx.createRadialGradient(W/2,-140,40,W/2,-140,760);
  rg.addColorStop(0, rgb(P.accent,0.12)); rg.addColorStop(1, rgb(P.accent,0));
  ctx.fillStyle = rg; ctx.fillRect(0,0,W,H);
  ctx.strokeStyle = rgb(P.accent,0.22); ctx.lineWidth = 2;
  _roundRect(ctx,40,40,W-80,H-80,26); ctx.stroke();

  // texte — typographie FR : espace insécable avant ; : ! ? et guillemets liés
  let t = String(text).replace(/¶/g,"").replace(/\s+/g," ").trim();
  t = t.replace(/\s*([;:!?])/g, "\u00a0$1");
  const quoted = "«\u00a0" + t + "\u00a0»";

  const PAD = 110, maxW = W - 2*PAD;
  const topLimit = 160, bottomLimit = H - 150;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  // Plancher descendu de 28 a 22 px : une plage de plusieurs versets est
  // bien plus longue qu'un verset seul, et a 28 px le texte debordait du
  // cadre au lieu de retrecir.
  let size = 60, lines = [];
  for(; size >= 22; size -= 2){
    ctx.font = `400 ${size}px "EB Garamond", Georgia, serif`;
    lines = _wrapCanvas(ctx, quoted, maxW);
    if(lines.length * (size*1.34) + 130 <= (bottomLimit - topLimit)) break;
  }
  const lh = size*1.34;
  const blockH = lines.length*lh + 130;
  let y = topLimit + ((bottomLimit - topLimit) - blockH)/2 + size;
  ctx.fillStyle = "#f0ead8";
  ctx.font = `400 ${size}px "EB Garamond", Georgia, serif`;
  for(const ln of lines){ ctx.fillText(ln, W/2, y); y += lh; }
  y += 4;
  ctx.strokeStyle = rgb(P.accent,0.5); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W/2-60, y); ctx.lineTo(W/2+60, y); ctx.stroke();
  y += 56;
  ctx.fillStyle = rgb(P.accent);
  ctx.font = `600 46px "EB Garamond", Georgia, serif`;
  ctx.fillText(refLabel(bookName, chapter, verse, verseEnd), W/2, y);

  // filigrane
  ctx.font = `600 30px "DM Sans", system-ui, sans-serif`;
  ctx.textAlign = "left";
  const wa = ctx.measureText("LaBible.app").width, wb = ctx.measureText("  ·  LSG 1910").width;
  const x0 = (W - (wa + wb))/2;
  ctx.fillStyle = rgb(P.accent); ctx.fillText("LaBible.app", x0, H-64);
  ctx.fillStyle = rgb(P.wm); ctx.fillText("  ·  LSG 1910", x0 + wa, H-64);

  return cv;
}

/* ---------- views ---------- */
function setView(view){
  $$(".tab").forEach(t => t.classList.toggle("active", t.dataset.view === view));
  $$(".view").forEach(v => v.classList.toggle("active", v.id === `view-${view}`));
  if(view === "library") renderLibrary();
  if(view === "versets"){ versetsShowHub(); renderVersetsHub(); }
  $("#verseActionBar")?.remove();
  $$(".verse.selected").forEach(p => p.classList.remove("selected"));
  state.selectedVerse = null;
  hintSyncView(view);
}
function bindTabs(){
  $$(".tab[data-view]").forEach(tab => tab.addEventListener("click", () => setView(tab.dataset.view)));
  $("#btnBackThemes")?.addEventListener("click", (e) => { e.preventDefault(); versetsShowHub(); });
  $("#btnThemeReadAll")?.addEventListener("click", (e) => { e.preventDefault(); setView("read"); });
}

/* ---------- theme / font ---------- */
const ICON_SUN  = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
function applyTheme(theme){
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem(LS.theme, theme);
  const btn = $("#btnTheme");
  if(btn){ btn.innerHTML = theme === "light" ? ICON_MOON : ICON_SUN; btn.setAttribute("aria-label", theme === "light" ? "Passer en mode sombre" : "Passer en mode clair"); }
}
function loadTheme(){ applyTheme(localStorage.getItem(LS.theme) === "light" ? "light" : "dark"); }
function applyFont(px){
  state.readFont = clamp(px, 14, 22);
  document.documentElement.style.setProperty("--readFont", `${state.readFont}px`);
  localStorage.setItem(LS.font, String(state.readFont));
}
function loadFont(){
  const v = parseInt(localStorage.getItem(LS.font) || "16", 10);
  applyFont(isFinite(v) ? v : 16);
}

/* ---------- charger la bible ---------- */
async function loadBible(){
  let res;
  try{
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    res = await fetch(DATA_URL, { signal: ctrl.signal });
    clearTimeout(timer);
    if(!res.ok) throw new Error("local failed");
  } catch(e){
    try{
      res = await fetch(DATA_URL_CDN);
      if(!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch(e2){
      throw new Error("Impossible de charger la Bible. Vérifiez votre connexion.");
    }
  }

  const raw = await res.json();
  const verses = Array.isArray(raw) ? raw : (raw.verses || raw.data || raw);
  if(!Array.isArray(verses) || !verses.length) throw new Error("Format lsg1910.json invalide.");

  const dataMap  = new Map();
  const bookMeta = new Map();

  for(const v of verses){
    const bookNr  = v.book ?? v.book_nr ?? v.bookNumber ?? v.b;
    const chapNr  = v.chapter ?? v.chap ?? v.c;
    const verseNr = v.verse ?? v.v;
    const text    = String(v.text ?? v.t ?? "")
      .replace(/\\u([0-9a-fA-F]{4})/g, (_,h) => String.fromCharCode(parseInt(h,16)))
      .trim();
    const bname   = v.book_name ?? v.bookName ?? v.name ?? `Livre ${bookNr}`;
    if(!bookNr || !chapNr || !verseNr) continue;
    if(!bookMeta.has(bookNr)) bookMeta.set(bookNr, bname);
    if(!dataMap.has(bookNr)) dataMap.set(bookNr, new Map());
    const bookMap = dataMap.get(bookNr);
    if(!bookMap.has(chapNr)) bookMap.set(chapNr, []);
    bookMap.get(chapNr)[verseNr - 1] = text;
  }

  const sortedNrs = [...bookMeta.keys()].sort((a,b) => a - b);
  const books = sortedNrs.map(nr => ({ nr, name: bookMeta.get(nr), abbr: [] }));
  state.bible = { books, data: dataMap };

  initSelectors();

  const hashRef = parseHashRef();
  if(hashRef){
    state.current.book = hashRef.bi;
    state.current.chapter = hashRef.c;
  } else {
    const last = localStorage.getItem(LS.last);
    if(last){
      const ref = parseReference(last);
      if(ref){ state.current.book = ref.bi; state.current.chapter = ref.c; }
    }
  }

  $("#bookSelect").value = String(state.current.book);
  refreshChapterSelect();
  // 22 nov. 2026 : a l'ouverture de labible.app sans #chapitre, le titre et
  // l'adresse de l'accueil restent ceux de l'accueil (Google affichait
  // « Genese 1 » comme titre de la page d'accueil).
  state.accueilSansHash = !hashRef;
  renderReading(hashRef && hashRef.v ? hashRef.v : null);

  await computeVerseOfDay();
  await renderPlan();
  renderLibrary();
  buildIndex();
  if(EXPLICATIONS_ACTIVES) loadExplications();
  loadCrossRefs();
  loadVersetsThemes();
}

/* ---------- sélecteurs ---------- */
function initSelectors(){
  const bookSelect    = $("#bookSelect");
  const chapterSelect = $("#chapterSelect");

  bookSelect.innerHTML = "";
  state.bible.books.forEach((b, i) => {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = b.name;
    bookSelect.appendChild(opt);
  });

  bookSelect.addEventListener("change", async () => {
    state.current.book = parseInt(bookSelect.value, 10);
    state.current.chapter = 1;
    refreshChapterSelect();
    renderReading();
  });
  chapterSelect.addEventListener("change", () => {
    state.current.chapter = parseInt(chapterSelect.value, 10);
    renderReading();
  });
  $("#verseSelect")?.addEventListener("change", (e) => {
    renderReading(parseInt(e.target.value, 10));
  });

  $("#btnPrev")?.addEventListener("click", () => navChapter(-1));
  $("#btnNext")?.addEventListener("click", () => navChapter(+1));
  $("#btnCopyRef")?.addEventListener("click", () => {
    if(state.selectedVerse){ const { bookName, chapter, verse, verseEnd, text } = state.selectedVerse; copyText(buildVerseShareText(bookName, chapter, verse, text, verseEnd)); }
    else { copyText(currentRefString()); }
  });
  $("#btnShare")?.addEventListener("click", () => {
    if(state.selectedVerse){ const { bookName, chapter, verse, verseEnd, text } = state.selectedVerse; shareVerse(bookName, chapter, verse, text, verseEnd); }
    else { shareCurrent(); }
  });
  $("#btnBookmark")?.addEventListener("click", toggleFavCurrent);
  $("#btnFontMinus")?.addEventListener("click", () => applyFont(state.readFont - 1));
  $("#btnFontPlus")?.addEventListener("click",  () => applyFont(state.readFont + 1));
  $("#btnVDD")?.addEventListener("click", async () => {
    await computeVerseOfDay(true);
    if(state.vddRef){ await openReference(state.vddRef); toast("Verset du jour ✅"); }
  });
}

function getBookData(bi){
  const book = state.bible.books[bi];
  if(!book) return null;
  return state.bible.data.get(book.nr) || null;
}

function refreshChapterSelect(){
  const chapterSelect = $("#chapterSelect");
  const bookMap = getBookData(state.current.book);
  const total   = bookMap ? bookMap.size : 1;
  chapterSelect.innerHTML = "";
  for(let c = 1; c <= total; c++){
    const opt = document.createElement("option");
    opt.value = String(c);
    opt.textContent = String(c);
    chapterSelect.appendChild(opt);
  }
  state.current.chapter = clamp(state.current.chapter, 1, total);
  chapterSelect.value = String(state.current.chapter);
}

function refreshVerseSelect(total, selected){
  const vs = $("#verseSelect");
  if(!vs) return;
  total = total || 1;
  vs.innerHTML = "";
  for(let v = 1; v <= total; v++){
    const opt = document.createElement("option");
    opt.value = String(v);
    opt.textContent = String(v);
    vs.appendChild(opt);
  }
  vs.value = String(clamp(selected || 1, 1, total));
}

async function navChapter(delta){
  const bi     = state.current.book;
  const bookMap = getBookData(bi);
  const total  = bookMap ? bookMap.size : 1;
  let c = state.current.chapter + delta;
  if(c < 1){
    if(bi > 0){ state.current.book -= 1; $("#bookSelect").value = String(state.current.book); const prevMap = getBookData(state.current.book); state.current.chapter = prevMap ? prevMap.size : 1; refreshChapterSelect(); renderReading(); }
    else toast("Début de la Bible.");
    return;
  }
  if(c > total){
    if(bi < state.bible.books.length - 1){ state.current.book += 1; $("#bookSelect").value = String(state.current.book); state.current.chapter = 1; refreshChapterSelect(); renderReading(); }
    else toast("Fin de la Bible.");
    return;
  }
  state.current.chapter = c;
  $("#chapterSelect").value = String(c);
  renderReading();
}

function currentRefString(){
  const book = state.bible.books[state.current.book];
  return `${book.name} ${state.current.chapter}`;
}

/* ---------- favoris / historique ---------- */
function getFavs(){ try{ return JSON.parse(localStorage.getItem(LS.fav)||"[]"); }catch{ return []; } }
function setFavs(a){ localStorage.setItem(LS.fav, JSON.stringify(a)); }
function getHistory(){ try{ return JSON.parse(localStorage.getItem(LS.hist)||"[]"); }catch{ return []; } }
function setHistory(a){ localStorage.setItem(LS.hist, JSON.stringify(a)); }

function pushHistory(ref){
  let arr = getHistory().filter(x => x?.ref !== ref);
  arr.unshift({ ref, at: nowIso() });
  setHistory(arr.slice(0, 30));
}

function updateFavButtonState(){
  const ref = currentRefString();
  const btn = $("#btnBookmark");
  if(btn) btn.textContent = getFavs().some(f => f.type==="ref" && f.ref===ref) ? "✅ Favori" : "🔖 Favori";
}

// Limite unique pour la liste de favoris. Deux valeurs differentes (120 et 200)
// coexistaient sur la MEME liste : ajouter un chapitre en favori tronquait a 120
// et supprimait silencieusement des versets deja enregistres.
const FAV_MAX = 200;

function toggleFavCurrent(){
  const ref  = currentRefString();
  const favs = getFavs();
  const idx  = favs.findIndex(f => f.type==="ref" && f.ref===ref);
  if(idx >= 0){ favs.splice(idx,1); toast("Favori supprimé."); }
  else { favs.unshift({ type:"ref", ref, at: nowIso() }); toast("Favori ajouté."); }
  setFavs(favs.slice(0, FAV_MAX));
  updateFavButtonState();
  renderLibrary();
}

function toggleFavVerse(bookName, chapter, verse, text, verseEnd){
  const ref  = refLabel(bookName, chapter, verse, verseEnd);
  const favs = getFavs();
  const idx  = favs.findIndex(f => f.type==="verse" && f.ref===ref);
  if(idx >= 0){ favs.splice(idx,1); toast("Verset retiré."); }
  else { favs.unshift({ type:"verse", ref, text: String(text||""), at: nowIso() }); toast("Verset ajouté ⭐"); }
  setFavs(favs.slice(0, FAV_MAX));
  renderLibrary();
}

/* ---------- astuce "touchez un verset" ---------- */
/* Le geste qui ouvre la barre d'actions (image, explication, references,
   favori, copier, partager) n'etait signale nulle part. Cette ligne l'indique
   une seule fois, puis disparait definitivement : des que l'utilisateur touche
   un verset, elle a fait son travail. */

function hintSeen(){
  try{ return localStorage.getItem(LS.hint) === "0"; } catch { return false; }
}

/* On pilote l'affichage par style.display, PAS par l'attribut hidden.
   [hidden]{display:none} est une regle du navigateur (specificite 0,1,0) : le
   style inline de l'element (display:flex) la battait, et box.hidden = true
   n'avait aucun effet visible. La croix ne fermait donc rien. */
function hintVisible(){
  const box = $("#verseHint");
  return !!box && box.style.display !== "none";
}

function hintShow(visible){
  const box = $("#verseHint");
  if(!box) return;
  box.style.display = visible ? "flex" : "none";
  hintReserveSpace();
}

/* L'astuce flotte au-dessus du texte. Deux ajustements tant qu'elle est la :
   - une marge basse au <body>, pour qu'elle ne recouvre AUCUN verset ;
   - le toast (« Bible chargee ✅ ») remonte : il occupe exactement la meme
     place (bottom:18px, centre) et les deux se superposaient. */
function hintReserveSpace(){
  const on = hintVisible();
  document.body.style.paddingBottom = on ? "78px" : "";
  const toast = $("#toast");
  if(toast) toast.style.bottom = on ? "86px" : "";
}

function hintDismiss(persist){
  if(persist) { try{ localStorage.setItem(LS.hint, "0"); } catch {} }
  hintShow(false);
}

/* Etant en position:fixed, elle flotterait au-dessus du Plan, de la
   Bibliotheque et des Versets : on ne l'affiche que dans la vue de lecture. */
function hintSyncView(view){
  if(hintSeen()) return;
  hintShow(view === "read");
}

function bindVerseHint(){
  const box = $("#verseHint");
  if(!box) return;
  if(hintSeen()){ hintShow(false); return; }   // deja vue : plus jamais
  const vueActive = document.querySelector(".tab.active")?.dataset.view || "read";
  hintShow(vueActive === "read");
  $("#verseHintClose")?.addEventListener("click", () => hintDismiss(true));
}

/* ---------- ecran maintenu allume pendant la lecture ---------- */
/* L'ecran d'un telephone s'eteint apres 30 s a 2 min : genant quand on lit un
   chapitre, le telephone pose. L'API Screen Wake Lock l'empeche.

   Active par defaut, desactivable par le bouton du bandeau (preference gardee).
   Le systeme LIBERE le verrou des que la page est masquee : il faut donc le
   redemander a chaque retour, d'ou l'ecoute de 'visibilitychange'. */

let _wakeLock = null;

function wakeSupported(){ return "wakeLock" in navigator; }
function wakeWanted(){ return localStorage.getItem(LS.wake) !== "0"; }  // defaut : actif

async function wakeAcquire(){
  if(!wakeSupported() || _wakeLock) return;
  try{
    _wakeLock = await navigator.wakeLock.request("screen");
    _wakeLock.addEventListener("release", () => { _wakeLock = null; wakeRefreshButton(); });
  } catch { _wakeLock = null; }   // refus du navigateur, batterie faible, onglet masque
}

async function wakeRelease(){
  const l = _wakeLock;
  _wakeLock = null;
  try{ await l?.release(); } catch {}
}

async function wakeApply(){
  if(wakeWanted() && document.visibilityState === "visible") await wakeAcquire();
  else await wakeRelease();
  wakeRefreshButton();
}

function wakeRefreshButton(){
  const btn = $("#btnWake");
  if(!btn) return;
  if(!wakeSupported()){ btn.hidden = true; return; }
  btn.hidden = false;
  const on = wakeWanted();
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.style.color   = on ? "#e2c57a" : "";
  btn.style.opacity = on ? "1" : ".55";
  btn.title = on ? "Écran maintenu allumé — appuyez pour désactiver"
                 : "Garder l'écran allumé pendant la lecture";
}

function bindWakeLock(){
  const btn = $("#btnWake");
  if(!wakeSupported()){ if(btn) btn.hidden = true; return; }
  btn?.addEventListener("click", async () => {
    localStorage.setItem(LS.wake, wakeWanted() ? "0" : "1");
    await wakeApply();
    toast(wakeWanted() ? "Écran maintenu allumé." : "L'écran peut s'éteindre.");
  });
  document.addEventListener("visibilitychange", wakeApply);
  wakeApply();
}

/* ---------- rendu lecture ---------- */
function renderReading(highlightVerse=null){
  try{
    $("#verseActionBar")?.remove();
    state.selectedVerse = null;

    const book    = state.bible.books[state.current.book];
    const bookMap = getBookData(state.current.book);
    const c       = state.current.chapter;
    const verses  = bookMap?.get(c) || [];

    $("#pageHeader").textContent = `${book.name} ${c}`;
    const box = $("#verses");
    box.innerHTML = "";

    verses.forEach((t, i) => {
      if(t === undefined || t === null) return;
      const p = document.createElement("p");
      p.className = "verse";

      const vnum = document.createElement("span");
      vnum.className = "vnum";
      vnum.textContent = String(i + 1);

      const span = document.createElement("span");
      span.textContent = " " + String(t).replace(/^¶\s*/g, "").trim();

      p.append(vnum, span);
      // Le numero sur l'element : la selection de plage doit retrouver les
      // versets voisins dans le DOM, et l'index des enfants ne suffit pas —
      // un verset absent du fichier est saute au rendu.
      p.dataset.v = String(i + 1);
      p.addEventListener("click", () => {
        if(p.classList.contains("selected")){
          $("#verseActionBar")?.remove();
          $$(".verse.selected").forEach(q => q.classList.remove("selected"));
          state.selectedVerse = null;
        }
        else { showVerseActions(book.name, c, i+1, t, p); }
      });

      if(highlightVerse && (i+1) === highlightVerse){
        p.style.outline = "2px solid rgba(226,197,122,.35)";
        p.style.borderRadius = "12px";
        p.style.padding = "6px 8px";
        setTimeout(() => p.scrollIntoView({ block:"center", behavior:"smooth" }), 80);
      }
      box.appendChild(p);
    });

    const refStr = `${book.name} ${c}`;
    localStorage.setItem(LS.last, refStr);
    pushHistory(refStr);
    updateFavButtonState();
    if(!state.accueilSansHash){
      history.replaceState(null, "", `#${book.name}-${c}`);
      document.title = `${book.name} ${c} | LaBible.app`;
    }
    state.accueilSansHash = false;
    refreshVerseSelect(verses.length, highlightVerse);
  } catch(err){
    $("#pageHeader").textContent = "Erreur";
    $("#verses").innerHTML = `<p class="verse"><span class="vnum">!</span><span>${escapeHtml(err.message)}</span></p>`;
  }
}

/* ---------- swipe ---------- */
function bindSwipe(){
  const page = $("#readerPage");
  if(!page) return;
  let sx=0, sy=0, active=false;
  page.addEventListener("touchstart", e => { const t = e.touches?.[0]; if(!t) return; sx=t.clientX; sy=t.clientY; active=true; }, {passive:true});
  page.addEventListener("touchend", e => {
    if(!active) return; active=false;
    const t = e.changedTouches?.[0]; if(!t) return;
    const dx = t.clientX - sx; const dy = t.clientY - sy;
    if(Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy)*1.2) return;
    navChapter(dx < 0 ? +1 : -1);
  }, {passive:true});
}

/* ---------- recherche ---------- */
function findBookIndex(bookPart){
  const key = normalize(bookPart);
  const books = state.bible.books;
  for(let i=0;i<books.length;i++) if(normalize(books[i].name) === key) return i;
  for(let i=0;i<books.length;i++){ const n = normalize(books[i].name); if(n.startsWith(key) || n.includes(key)) return i; }
  return -1;
}

function parseReference(input){
  const s = normalize(input);
  const m = s.match(/(\d+)\s*(?::\s*(\d+))?\s*$/);
  if(!m) return null;
  const chap = parseInt(m[1],10);
  const verse = m[2] ? parseInt(m[2],10) : null;
  const bookPart = s.slice(0, m.index).trim();
  if(!bookPart) return null;
  const bi = findBookIndex(bookPart);
  if(bi < 0) return null;
  return { bi, c: chap, v: verse };
}

// Lit un lien profond "#Livre-Chapitre" ou "#Livre-Chapitre:Verset"
function parseHashRef(){
  try{
    const s = decodeURIComponent((location.hash || "").replace(/^#/, "")).trim();
    if(!s) return null;
    const m = s.match(/^(.+)-(\d+)(?::(\d+))?$/);
    if(!m) return null;
    const bi = findBookIndex(m[1].trim());
    if(bi < 0) return null;
    const ref = { bi, c: parseInt(m[2], 10) };
    if(m[3]) ref.v = parseInt(m[3], 10);
    return ref;
  } catch { return null; }
}

function highlightText(text, query, exact){
  if(exact){
    // Recherche exacte : ne surligne que le mot/l'expression entière, pas les mots qui la contiennent
    // (ex: "destin" ne surligne pas "destinés"). Les bornes tolèrent les lettres accentuées.
    const w = String(query || "").trim();
    if(!w) return escapeHtml(text);
    const esc = escapeRegExp(w);
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(${esc})(?![\\p{L}\\p{N}])`, "giu");
    return escapeHtml(text).replace(re, m => `<span class="hl">${m}</span>`);
  }
  const q = normalize(query);
  if(q.length < 2) return escapeHtml(text);
  let out = escapeHtml(text);
  q.split(" ").filter(w=>w.length>=2).slice(0,6).forEach(w => {
    const re = new RegExp(escapeRegExp(w), "ig");
    out = out.replace(re, m => `<span class="hl">${escapeHtml(m)}</span>`);
  });
  return out;
}

async function openReference(ref){
  state.current.book = ref.bi;
  const bookMap = getBookData(ref.bi);
  const total   = bookMap ? bookMap.size : 1;
  state.current.chapter = clamp(ref.c, 1, total);
  $("#bookSelect").value = String(ref.bi);
  refreshChapterSelect();
  $("#chapterSelect").value = String(state.current.chapter);
  setView("read");
  const verses = bookMap?.get(state.current.chapter) || [];
  renderReading(ref.v ? clamp(ref.v, 1, verses.length || 1) : null);
}

async function buildIndex(force=false){
  if(state.index && !force) return;
  if(state.indexing) return;
  state.indexing = true;
  const items = [];
  for(let bi=0; bi<state.bible.books.length; bi++){
    const book = state.bible.books[bi];
    const bookMap = state.bible.data.get(book.nr);
    if(!bookMap) continue;
    for(const [chapNr, verses] of bookMap){
      verses.forEach((t, vi) => {
        if(!t) return;
        const clean = String(t).replace(/¶/g, "").replace(/\s+/g, " ").trim();
        items.push({ bi, c: chapNr, v: vi+1, norm: normalize(clean), original: clean });
      });
    }
  }
  state.index = items;
  state.indexing = false;
}

window.appSearch = function(qRaw){
  if(!state.bible) return null;
  if(!state.index) return null;

  // Recherche exacte : "mot" ou «mot» → le mot (ou l'expression) entier uniquement,
  // pas les mots qui le contiennent (ex: "destin" ne renvoie pas "destinés", "prédestinés").
  const trimmed = String(qRaw || "").trim();
  let exactWord = null;
  let m;
  if((m = trimmed.match(/^["“](.*)["”]$/)) || (m = trimmed.match(/^«\s*(.*?)\s*»$/))){
    exactWord = m[1].trim();
  }
  const isExact = exactWord !== null;

  const q = normalize(isExact ? exactWord : trimmed);
  if(!q) return [];

  if(!isExact){
    const ref = parseReference(qRaw);
    if(ref){
      const book = state.bible.books[ref.bi];
      const bookMap = getBookData(ref.bi);
      const verses  = bookMap?.get(ref.c) || [];
      const text    = ref.v ? String(verses[ref.v - 1] || "") : "";
      return [{ ref: `${book.name} ${ref.c}${ref.v ? ":"+ref.v : ""}`, text, _parsed: ref }];
    }
  }

  let matchFn;
  if(isExact){
    const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`, "i");
    matchFn = norm => re.test(norm);
  } else {
    matchFn = norm => norm.includes(q);
  }

  // Sem teto: devolve TODAS as ocorrências, em ordem bíblica (Genèse -> Apocalypse).
  // A paginação (50 + "Afficher plus") é tratada na UI (index.html).
  const results = [];
  for(const item of state.index){
    if(matchFn(item.norm)){
      const bName = state.bible.books[item.bi].name;
      results.push({ ref: `${bName} ${item.c}:${item.v}`, text: item.original, textHtml: highlightText(item.original, isExact ? exactWord : qRaw, isExact), _parsed: { bi: item.bi, c: item.c, v: item.v } });
    }
  }
  return results;
};

window.appGoTo = async function(refStr){
  const ref = parseReference(refStr);
  if(ref) await openReference(ref);
};

/* ---------- clipboard / share ---------- */
async function copyText(t){
  try{ await navigator.clipboard.writeText(t); toast("Copié ✅"); }
  catch{ toast("Impossible de copier."); }
}

async function shareCurrent(){
  const book = state.bible.books[state.current.book];
  const c    = state.current.chapter;
  const bookMap = getBookData(state.current.book);
  const verses  = bookMap?.get(c) || [];
  const first   = verses[0] ? String(verses[0]).replace(/^¶\s*/, "").slice(0, 100) : "";
  const url     = chapterUrl(book.name, c);
  const shareText = first ? `${book.name} ${c} :\n"${first}…"` : `${book.name} ${c}`;
  if(navigator.share){ try{ await navigator.share({ title:`${book.name} ${c} | LaBible.app`, text: shareText, url }); } catch{} }
  else { await copyText(`${shareText}\n\n📖 ${url}`); }
}

/* ---------- verset du jour ---------- */

// Versículos curados — impactantes e compreensíveis sem contexto
const VDD_CURATED = [
  ["Jean", 3, 16], ["Philippiens", 4, 13], ["Jérémie", 29, 11],
  ["Psaumes", 23, 1], ["Romains", 8, 28], ["Matthieu", 11, 28],
  ["Proverbes", 3, 5], ["Ésaïe", 40, 31], ["Josué", 1, 9],
  ["Psaumes", 46, 2], ["Jean", 14, 6], ["Romains", 8, 38],
  ["Galates", 2, 20], ["Ésaïe", 41, 10], ["Psaumes", 118, 24],
  ["Matthieu", 6, 33], ["Luc", 1, 37], ["Jean", 10, 10],
  ["Romains", 5, 8], ["Éphésiens", 2, 8], ["1 Jean", 4, 8],
  ["Psaumes", 27, 1], ["Proverbes", 18, 10], ["Jean", 8, 32],
  ["Matthieu", 5, 16], ["Colossiens", 3, 23], ["Psaumes", 34, 9],
  ["Romains", 12, 2], ["2 Corinthiens", 5, 17], ["Ésaïe", 43, 2],
  ["Jean", 16, 33], ["Hébreux", 11, 1], ["Psaumes", 37, 4],
  ["Proverbes", 16, 3], ["Matthieu", 28, 20], ["Apocalypse", 21, 4],
  ["Psaumes", 139, 14], ["Romains", 15, 13], ["1 Corinthiens", 13, 4],
  ["Ésaïe", 55, 8], ["Jean", 15, 5], ["Psaumes", 91, 1],
  ["Proverbes", 31, 25], ["Michée", 6, 8], ["Lamentations", 3, 22],
  ["Zacharie", 4, 6], ["Psaumes", 19, 2], ["Jean", 11, 25],
  ["Romains", 8, 1], ["Matthieu", 7, 7], ["Psaumes", 16, 11],
  ["Proverbes", 4, 23], ["Ésaïe", 26, 3], ["Jean", 14, 27],
  ["Hébreux", 4, 16], ["Psaumes", 145, 18], ["Galates", 5, 22],
  ["Romains", 1, 16], ["1 Pierre", 5, 7], ["Psaumes", 32, 8],
  ["Colossiens", 4, 6], ["Ésaïe", 53, 5], ["Jean", 6, 35],
  // 18 nov. 2026 : 285 versets ajoutes, pris dans les pages de theme du site
  // (versets qui se lisent seuls, sans contexte) ; un verset different chaque jour.
  ["Matthieu", 6, 26], ["Psaumes", 39, 7], ["Philippiens", 4, 6],
  ["Psaumes", 37, 5], ["Jacques", 2, 26], ["Jean", 15, 13],
  ["Psaumes", 18, 32], ["Hébreux", 10, 35], ["Psaumes", 126, 5],
  ["Psaumes", 100, 4], ["Jean", 14, 14], ["Proverbes", 3, 6],
  ["Psaumes", 91, 4], ["Jean", 3, 17], ["Jean", 10, 11],
  ["Psaumes", 23, 4], ["Psaumes", 5, 3], ["Deutéronome", 28, 6],
  ["Jean", 6, 40], ["Psaumes", 37, 7], ["Psaumes", 34, 5],
  ["Psaumes", 23, 3], ["Psaumes", 103, 12], ["Actes", 2, 38],
  ["Proverbes", 22, 4], ["Psaumes", 127, 3], ["Ésaïe", 30, 21],
  ["Psaumes", 42, 11], ["Psaumes", 4, 8], ["Psaumes", 9, 10],
  ["1 Corinthiens", 13, 13], ["1 Jean", 4, 9], ["1 Corinthiens", 16, 13],
  ["Deutéronome", 31, 8], ["Psaumes", 126, 3], ["Psaumes", 107, 1],
  ["Jean", 15, 7], ["Proverbes", 3, 13], ["Psaumes", 91, 10],
  ["Actes", 4, 12], ["Jean", 13, 34], ["Psaumes", 46, 10],
  ["Psaumes", 90, 14], ["Proverbes", 10, 22], ["Jean", 10, 27],
  ["Lamentations", 3, 26], ["Psaumes", 94, 19], ["Psaumes", 30, 2],
  ["Psaumes", 130, 3], ["Romains", 8, 16], ["Jacques", 4, 10],
  ["Psaumes", 128, 3], ["Proverbes", 16, 9], ["Psaumes", 130, 5],
  ["Psaumes", 3, 5], ["Psaumes", 28, 7], ["1 Jean", 4, 19],
  ["Exode", 15, 2], ["Philippiens", 1, 6], ["Philippiens", 4, 4],
  ["1 Thessaloniciens", 5, 18], ["Jacques", 5, 16], ["Proverbes", 4, 7],
  ["Psaumes", 91, 14], ["Romains", 10, 9], ["Matthieu", 5, 9],
  ["Psaumes", 121, 2], ["Marc", 1, 35], ["Psaumes", 128, 2],
  ["Jean", 14, 2], ["Jacques", 5, 8], ["Psaumes", 118, 6],
  ["Psaumes", 41, 3], ["Ésaïe", 1, 18], ["1 Corinthiens", 3, 16],
  ["Philippiens", 2, 3], ["Proverbes", 22, 6], ["Jérémie", 33, 3],
  ["Lamentations", 3, 24], ["Psaumes", 29, 11], ["Ésaïe", 26, 4],
  ["1 Jean", 3, 1], ["Psaumes", 31, 24], ["Psaumes", 63, 8],
  ["Jean", 15, 11], ["Psaumes", 95, 2], ["Ésaïe", 55, 6],
  ["Proverbes", 9, 10], ["Psaumes", 121, 3], ["1 Jean", 1, 9],
  ["Matthieu", 6, 34], ["Psaumes", 119, 105], ["Ésaïe", 33, 2],
  ["Psaumes", 119, 1], ["1 Jean", 5, 13], ["Ecclésiaste", 7, 8],
  ["Luc", 12, 32], ["Psaumes", 73, 26], ["Ésaïe", 43, 25],
  ["1 Corinthiens", 6, 19], ["Matthieu", 11, 29], ["Proverbes", 17, 6],
  ["1 Jean", 5, 14], ["Michée", 7, 7], ["Psaumes", 34, 14],
  ["Psaumes", 91, 2], ["Ésaïe", 49, 16], ["Psaumes", 138, 3],
  ["Proverbes", 17, 22], ["Colossiens", 4, 2], ["Ésaïe", 65, 24],
  ["Proverbes", 16, 16], ["Psaumes", 121, 5], ["1 Jean", 5, 12],
  ["Luc", 6, 31], ["Psaumes", 34, 8], ["Psaumes", 57, 8],
  ["Psaumes", 146, 5], ["Jean", 6, 47], ["2 Pierre", 3, 15],
  ["Psaumes", 56, 4], ["Psaumes", 103, 2], ["Michée", 7, 19],
  ["Galates", 5, 16], ["Matthieu", 23, 12], ["3 Jean", 1, 4],
  ["Matthieu", 21, 22], ["Romains", 12, 12], ["Psaumes", 119, 165],
  ["Nahum", 1, 7], ["Sophonie", 3, 17], ["Ésaïe", 40, 29],
  ["Psaumes", 32, 11], ["Hébreux", 13, 15], ["Éphésiens", 6, 18],
  ["Jacques", 3, 17], ["Psaumes", 18, 2], ["1 Timothée", 1, 15],
  ["Matthieu", 5, 3], ["Psaumes", 34, 18], ["Psaumes", 121, 8],
  ["Jacques", 1, 12], ["Hébreux", 13, 8], ["1 Jean", 4, 18],
  ["Psaumes", 107, 20], ["Éphésiens", 4, 32], ["Éphésiens", 4, 30],
  ["Psaumes", 25, 9], ["Psaumes", 103, 13], ["Jérémie", 31, 3],
  ["Lamentations", 3, 25], ["Hébreux", 12, 14], ["Ésaïe", 12, 2],
  ["1 Jean", 3, 16], ["Psaumes", 118, 14], ["Matthieu", 5, 12],
  ["Psaumes", 145, 2], ["Psaumes", 90, 12], ["Psaumes", 18, 19],
  ["Jean", 10, 9], ["Matthieu", 5, 4], ["Psaumes", 51, 10],
  ["Psaumes", 119, 147], ["Psaumes", 72, 19], ["Psaumes", 118, 17],
  ["Psaumes", 56, 11], ["Psaumes", 116, 8], ["Colossiens", 3, 13],
  ["Ézéchiel", 36, 27], ["Proverbes", 18, 12], ["Ésaïe", 58, 7],
  ["Nombres", 23, 19], ["1 Jean", 3, 3], ["Romains", 12, 18],
  ["Psaumes", 84, 12], ["Psaumes", 147, 11], ["Psaumes", 59, 17],
  ["Actes", 2, 28], ["Psaumes", 105, 1], ["Psaumes", 111, 10],
  ["Psaumes", 18, 30], ["Ésaïe", 45, 22], ["Matthieu", 5, 5],
  ["Psaumes", 1, 3], ["Psaumes", 84, 10], ["Deutéronome", 28, 3],
  ["1 Timothée", 6, 12], ["Ésaïe", 43, 5], ["Psaumes", 147, 3],
  ["Ésaïe", 44, 22], ["1 Corinthiens", 2, 10], ["Luc", 1, 52],
  ["Jean", 10, 28], ["Psaumes", 62, 5], ["Luc", 2, 14],
  ["Psaumes", 112, 7], ["1 Jean", 4, 12], ["Proverbes", 15, 13],
  ["Psaumes", 147, 7], ["Proverbes", 19, 20], ["Psaumes", 34, 4],
  ["Hébreux", 7, 25], ["Matthieu", 5, 6], ["Psaumes", 16, 8],
  ["Psaumes", 42, 8], ["Psaumes", 112, 5], ["Jean", 6, 51],
  ["Proverbes", 29, 25], ["Proverbes", 16, 24], ["Proverbes", 28, 13],
  ["1 Jean", 4, 13], ["Romains", 12, 16], ["Apocalypse", 3, 20],
  ["Psaumes", 27, 14], ["Philippiens", 4, 9], ["Psaumes", 40, 4],
  ["Jean", 14, 21], ["Psaumes", 97, 12], ["2 Corinthiens", 9, 15],
  ["Daniel", 2, 21], ["Psaumes", 34, 7], ["Matthieu", 5, 7],
  ["Psaumes", 18, 28], ["Psaumes", 88, 13], ["1 Pierre", 3, 9],
  ["Jérémie", 1, 8], ["Jérémie", 17, 14], ["Psaumes", 51, 2],
  ["Psaumes", 143, 10], ["Psaumes", 18, 27], ["Psaumes", 55, 22],
  ["Psaumes", 33, 20], ["Ésaïe", 55, 12], ["Psaumes", 37, 3],
  ["Osée", 11, 4], ["Psaumes", 106, 1], ["Colossiens", 4, 5],
  ["Psaumes", 34, 19], ["Matthieu", 5, 8], ["Psaumes", 19, 14],
  ["Ésaïe", 60, 1], ["Jérémie", 33, 6], ["Psaumes", 51, 9],
  ["Jacques", 1, 5], ["Psaumes", 119, 166], ["Proverbes", 16, 20],
  ["Psaumes", 146, 1], ["Proverbes", 15, 33], ["Psaumes", 62, 6],
  ["Psaumes", 23, 2], ["Psaumes", 130, 6], ["3 Jean", 1, 2],
  ["Luc", 17, 3], ["Galates", 6, 9], ["Jérémie", 17, 7],
  ["Psaumes", 143, 8], ["Psaumes", 50, 14], ["Proverbes", 23, 23],
  ["Psaumes", 62, 7], ["Deutéronome", 32, 39], ["Ésaïe", 32, 17],
  ["2 Corinthiens", 2, 14], ["Proverbes", 4, 5], ["Psaumes", 56, 3],
  ["Exode", 23, 25], ["Psaumes", 91, 15], ["Psaumes", 111, 1],
  ["Psaumes", 144, 2], ["Proverbes", 3, 8], ["Ézéchiel", 36, 26],
  ["Psaumes", 147, 1], ["Proverbes", 30, 5], ["Hébreux", 10, 23],
  ["Éphésiens", 1, 3], ["2 Samuel", 22, 3], ["Genèse", 12, 2],
  ["Psaumes", 135, 3], ["2 Thessaloniciens", 3, 3], ["Psaumes", 33, 1],
  ["2 Timothée", 4, 18], ["Psaumes", 9, 9], ["Psaumes", 62, 2],
  ["Psaumes", 119, 114], ["Psaumes", 36, 7], ["Genèse", 28, 15],
];

function seededRand(seed){
  let x = seed >>> 0;
  x ^= x << 13; x >>>= 0; x ^= x >> 17; x >>>= 0; x ^= x << 5; x >>>= 0;
  return x >>> 0;
}

async function computeVerseOfDay(force=false){
  const k = dateKey();
  if(!force){
    try{
      const cached = JSON.parse(localStorage.getItem(LS.vdd)||"null");
      if(cached?.key===k && cached?.ref){
        state.vddRef = cached.ref;
        const el = $("#vddBox");
        if(el) el.textContent = cached.text || "—";
        return;
      }
    } catch{}
  }

  // Rotation par jour (18 nov. 2026) : un verset different chaque jour, sans
  // repetition avant d'avoir parcouru toute la liste (avant : tirage pseudo-
  // aleatoire, qui pouvait redonner le meme verset deux jours de suite).
  const [ay, am, ad] = k.split("-").map(Number);
  const jour  = Math.floor(Date.UTC(ay, (am||1) - 1, ad||1) / 86400000);
  const entry = VDD_CURATED[((jour % VDD_CURATED.length) + VDD_CURATED.length) % VDD_CURATED.length];
  const [bookName, chapNr, verseNr] = entry;

  const bi = findBookIndex(bookName);
  if(bi < 0) return;

  const bookMap = getBookData(bi);
  if(!bookMap) return;

  const verses = bookMap.get(chapNr) || [];
  const text   = String(verses[verseNr - 1] || "").replace(/^¶\s*/g, "").trim();
  if(!text) return;

  const books  = state.bible.books;
  state.vddRef = { bi, c: chapNr, v: verseNr };
  const line   = `${books[bi].name} ${chapNr}:${verseNr} — ${text}`;
  const el     = $("#vddBox");
  if(el) el.textContent = line;
  localStorage.setItem(LS.vdd, JSON.stringify({ key:k, ref:state.vddRef, text:line, at:nowIso() }));
}

/* ---------- plan 365 ---------- */
/* Janvier 2027 (BC) : lecture du jour, progression de l'année, mois à cocher.
   L'ancien plan partait de la PREMIÈRE VISITE : qui avait ouvert le site en octobre
   voyait « Jour 90 » sans avoir rien lu. Désormais la personne choisit son départ.
   État : { start:"AAAA-MM-JJ", done:{ "1":1, … } } sous une clé neuve ; l'ordre des
   lectures n'a pas changé, et une progression de l'ancien plan est reprise. */
const LS_PLAN2 = "labible:plan365.v2";
const PLAN_MOIS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const PLAN_JOURS = ["dim.","lun.","mar.","mer.","jeu.","ven.","sam."];
let planListe = null, planMois = null;

function planLectures(){
  if(planListe) return planListe;
  const books = state.bible.books;
  const toChaps = (arr) => arr.flatMap(bm => {
    const bMap = state.bible.data.get(bm.nr);
    const bi = books.findIndex(x=>x.nr===bm.nr);
    return bMap ? [...bMap.keys()].map(c => ({ bi, c, livre:bm.name })) : [];
  });
  const ot = toChaps(books.slice(0, 39)), nt = toChaps(books.slice(39));
  const plan = []; let oi=0, ni=0;
  for(let d=1; d<=365; d++){
    const refs = [];
    if(ni < nt.length) refs.push(nt[ni++]);
    const otDay = ((ot.length-oi)/(365-d+1) > 2.2) ? 3 : 2;
    for(let k=0; k<otDay && oi<ot.length; k++) refs.push(ot[oi++]);
    plan.push(refs);
  }
  return (planListe = plan);
}

/* Dates en jours du calendrier local (midi, pour ignorer les changements d'heure). */
function planDate(iso){ const [a,m,j] = iso.split("-").map(Number); return new Date(a, m-1, j, 12); }
function planIso(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function planAjoute(d, n){ return new Date(d.getFullYear(), d.getMonth(), d.getDate()+n, 12); }
function planJour(st){ return Math.round((planDate(planIso(new Date())) - planDate(st.start)) / 86400000) + 1; }

function planCharger(){
  try{
    const st = JSON.parse(localStorage.getItem(LS_PLAN2)||"null");
    if(st && /^\d{4}-\d\d-\d\d$/.test(st.start) && st.done) return st;
  } catch{}
  try{                                    // ancien plan, seulement s'il a servi
    const v1 = JSON.parse(localStorage.getItem(LS.plan)||"null");
    if(v1 && v1.doneDay > 0 && v1.createdAt){
      const st = { start: planIso(new Date(v1.createdAt)), done:{} };
      for(let d=1; d<=Math.min(365, v1.doneDay); d++) st.done[d] = 1;
      planGarder(st); return st;
    }
  } catch{}
  return null;
}
function planGarder(st){ try{ localStorage.setItem(LS_PLAN2, JSON.stringify(st)); } catch{} }

/* [Genèse 1, Genèse 2, Genèse 3] devient « Genèse 1 à 3 ». */
function planGroupes(refs){
  const g = [];
  refs.forEach(r => {
    const d = g[g.length-1];
    if(d && d.bi===r.bi && d.fin===r.c-1) d.fin = r.c;
    else g.push({ bi:r.bi, livre:r.livre, c:r.c, fin:r.c });
  });
  return g.map(x => ({ bi:x.bi, c:x.c, label: x.fin===x.c ? `${x.livre} ${x.c}` : `${x.livre} ${x.c} ${x.fin===x.c+1 ? "et" : "à"} ${x.fin}` }));
}

function planEl(tag, cls, txt){ const e = document.createElement(tag); if(cls) e.className = cls; if(txt!=null) e.textContent = txt; return e; }
function planBouton(cls, txt, fn){ const b = planEl("button", cls, txt); b.type = "button"; b.addEventListener("click", fn); return b; }
function planOuvrir(r){ return openReference({ bi:r.bi, c:r.c, v:null }); }

async function renderPlan(){
  const zone = $("#planZone"); if(!zone) return;
  zone.innerHTML = "";
  const st = planCharger(), lectures = planLectures();
  const reset = $("#btnResetPlan"); if(reset) reset.hidden = !st;

  if(!st){                                // choix du départ
    const an = new Date().getFullYear(), auj = planIso(new Date());
    const debut = (iso) => { planGarder({ start:iso, done:{} }); planMois = null; renderPlan(); };
    const b = planEl("div", "planBox planCarte");
    b.appendChild(planEl("div", "planSur", "Lire la Bible en un an"));
    b.appendChild(planEl("div", "planGrand", "2 à 4 chapitres par jour"));
    b.appendChild(planEl("p", "muted", "L'Ancien et le Nouveau Testament se lisent en même temps, dans l'ordre des livres. Quand commencez-vous ?"));
    const a = planEl("div", "planActions");
    a.appendChild(planBouton("btnPrimary", "Commencer aujourd'hui", () => debut(auj)));
    if(auj !== `${an}-01-01`) a.appendChild(planBouton("btn", `Suivre l'année ${an} (1er janvier)`, () => debut(`${an}-01-01`)));
    b.appendChild(a); zone.appendChild(b);
    return;
  }

  const n = planJour(st), jour = clamp(n, 1, 365), dep = planDate(st.start);
  const fait = (d) => !!st.done[d];
  const marquer = (d) => { if(fait(d)) delete st.done[d]; else st.done[d] = 1; planGarder(st); renderPlan(); };
  let lus = 0, retard = 0, premier = 0;
  for(let d=1; d<=365; d++){
    if(fait(d)) lus++;
    else { if(!premier) premier = d; if(d < n) retard++; }
  }

  // 1. la lecture du jour
  const dj = planAjoute(dep, jour-1);
  const b1 = planEl("div", "planBox planCarte");
  const h1 = planEl("div", "planLigne");
  h1.appendChild(planEl("div", "planSur", "Lecture du jour"));
  h1.appendChild(planEl("div", "planPastille", `Jour ${jour} sur 365`));
  b1.appendChild(h1);
  b1.appendChild(planEl("div", "muted small", `${PLAN_JOURS[dj.getDay()]} ${dj.getDate()===1 ? "1er" : dj.getDate()} ${PLAN_MOIS[dj.getMonth()]} ${dj.getFullYear()}`));
  b1.appendChild(planEl("div", "planGrand", planGroupes(lectures[jour-1]).map(g=>g.label).join(" · ")));
  const ch = planEl("div", "planChaps");
  lectures[jour-1].forEach(r => ch.appendChild(planBouton("chip", `${r.livre} ${r.c}`, () => planOuvrir(r))));
  b1.appendChild(ch);
  const a1 = planEl("div", "planActions");
  const bm = planBouton(fait(jour) ? "btn" : "btnPrimary", fait(jour) ? "✓ Lecture faite" : "Marquer comme lu", () => marquer(jour));
  bm.setAttribute("aria-pressed", String(fait(jour)));
  a1.appendChild(bm); b1.appendChild(a1); zone.appendChild(b1);

  // 2. la progression
  let serie = 0;
  for(let d = fait(jour) ? jour : jour-1; d>=1 && fait(d); d--) serie++;
  const pct = lus===365 ? 100 : Math.floor(lus*100/365);
  const b2 = planEl("div", "planBox");
  const h2 = planEl("div", "planLigne");
  h2.appendChild(planEl("div", "planTitle", "Progression"));
  h2.appendChild(planEl("div", "planPastille", `${pct} %`));
  b2.appendChild(h2);
  b2.appendChild(planEl("div", "muted small", `${lus} ${lus>1 ? "jours lus" : "jour lu"} sur 365`));
  const w = planEl("div", "progressWrap"), bar = planEl("div", "progressBar"), fill = planEl("div", "progressFill");
  fill.style.width = `${lus*100/365}%`; bar.appendChild(fill); w.appendChild(bar); b2.appendChild(w);
  const inf = planEl("div", "planInfos");
  if(serie > 1) inf.appendChild(planEl("span", "planPastille", `${serie} jours de suite`));
  inf.appendChild(planEl("span", "planPastille", retard ? `${retard} ${retard>1 ? "lectures" : "lecture"} à rattraper` : "À jour"));
  b2.appendChild(inf);
  if(retard && premier){
    b2.appendChild(planEl("p", "muted small", "Vous pouvez rattraper ces lectures dans la liste, ou décaler le plan et reprendre aujourd'hui là où vous en êtes."));
    b2.appendChild(planBouton("btn", "Reprendre aujourd'hui", () => {
      st.start = planIso(planAjoute(planDate(planIso(new Date())), 1-premier));
      planGarder(st); planMois = null; renderPlan(); toast(`Le plan reprend au jour ${premier}.`);
    }));
  }
  zone.appendChild(b2);

  // 3. les mois
  const mois = [];
  for(let d=1; d<=365; d++){
    const x = planAjoute(dep, d-1), k = `${x.getFullYear()}-${x.getMonth()}`;
    if(!mois.length || mois[mois.length-1].k !== k) mois.push({ k, a:x.getFullYear(), m:x.getMonth(), jours:[] });
    mois[mois.length-1].jours.push({ d, x });
  }
  let im = mois.findIndex(x => x.k === planMois);
  if(im < 0) im = mois.findIndex(x => x.jours.some(y => y.d===jour));
  const M = mois[im];
  const b3 = planEl("div", "planBox planLarge");
  const h3 = planEl("div", "planLigne");
  const prev = planBouton("chip", "‹", () => { planMois = mois[im-1].k; renderPlan(); }); prev.disabled = im===0; prev.setAttribute("aria-label", "Mois précédent");
  const next = planBouton("chip", "›", () => { planMois = mois[im+1].k; renderPlan(); }); next.disabled = im===mois.length-1; next.setAttribute("aria-label", "Mois suivant");
  const tit = planEl("div", "planMoisTitre");
  tit.appendChild(planEl("strong", "", `${PLAN_MOIS[M.m]} ${M.a}`));
  tit.appendChild(planEl("span", "muted small", `${M.jours.filter(y=>fait(y.d)).length} sur ${M.jours.length}`));
  h3.append(prev, tit, next); b3.appendChild(h3);
  const ul = planEl("ul", "planListe");
  M.jours.forEach(({ d, x }) => {
    const li = planEl("li", "planJour" + (d===n ? " estAuj" : "") + (fait(d) ? " estLu" : ""));
    const c = planBouton("planCoche", fait(d) ? "✓" : "", () => marquer(d));
    c.setAttribute("aria-pressed", String(fait(d)));
    c.setAttribute("aria-label", `Jour ${d} : ${fait(d) ? "lu" : "à lire"}`);
    const t = planEl("div", "planJourTexte");
    t.appendChild(planEl("div", "muted small", `${PLAN_JOURS[x.getDay()]} ${x.getDate()===1 ? "1er" : x.getDate()} · jour ${d}` + (d===n ? " · aujourd'hui" : "")));
    const l = planEl("div", "planLiens");
    planGroupes(lectures[d-1]).forEach(g => l.appendChild(planBouton("planLien", g.label, () => planOuvrir(g))));
    t.appendChild(l); li.append(c, t); ul.appendChild(li);
  });
  b3.appendChild(ul); zone.appendChild(b3);

  if(reset) reset.onclick = () => {
    if(!confirm("Effacer la progression et choisir un nouveau départ ?")) return;
    try{ localStorage.removeItem(LS_PLAN2); localStorage.removeItem(LS.plan); } catch{}
    planMois = null; renderPlan();
  };
}

/* ---------- bibliothèque ---------- */
function renderLibrary(){
  const favs = getFavs(); const hist = getHistory();
  const renderItems = (containerId, items, limit=30) => {
    const box = $(containerId);
    box.innerHTML = items.length ? "" : `<div class="muted small">Aucun élément.</div>`;
    items.slice(0, limit).forEach(f => {
      const div = document.createElement("div");
      div.className = "item";
      div.innerHTML = `<div class="itemTop"><div><div class="itemRef">${escapeHtml(f.ref||"")}</div><div class="itemMeta">${escapeHtml(new Date(f.at||Date.now()).toLocaleString("fr-FR"))}</div></div></div>${f.text?`<div class="itemMeta" style="margin-top:8px">${escapeHtml(f.text).slice(0,200)}${f.text.length>200?"…":""}</div>`:""}<div class="itemBtns"><button class="chip chipIcone" title="Ouvrir" aria-label="Ouvrir" data-open="${escapeHtml(f.ref)}">${svgIcone(ICONES.ouvrir)}</button><button class="chip chipIcone" title="Copier" aria-label="Copier" data-copy="${escapeHtml(f.ref)}">${svgIcone(ICONES.copier)}</button><button class="chip chipIcone" title="Partager" aria-label="Partager" data-share="${escapeHtml(f.ref)}">${svgIcone(ICONES.partager)}</button></div>`;
      box.appendChild(div);
    });
    box.querySelectorAll("[data-open]").forEach(btn => btn.addEventListener("click", async () => { const r = parseReference(btn.getAttribute("data-open")); if(r) await openReference(r); else toast("Référence non reconnue."); }));
    box.querySelectorAll("[data-copy]").forEach(btn => btn.addEventListener("click", () => {
      const refStr = btn.getAttribute("data-copy"); const parsed = parseReference(refStr);
      const bookMap = parsed ? getBookData(parsed.bi) : null; const verses = bookMap?.get(parsed?.c) || [];
      const text = parsed?.v ? String(verses[parsed.v-1]||"") : ""; const bName = parsed ? state.bible.books[parsed.bi].name : "";
      if(parsed?.v && text){ copyText(buildVerseShareText(bName, parsed.c, parsed.v, text)); }
      else { copyText(parsed ? chapterUrl(bName, parsed.c) : refStr); }
    }));
    box.querySelectorAll("[data-share]").forEach(btn => btn.addEventListener("click", async () => {
      const refStr = btn.getAttribute("data-share"); const parsed = parseReference(refStr);
      const bookMap = parsed ? getBookData(parsed.bi) : null; const verses = bookMap?.get(parsed?.c) || [];
      const text = parsed?.v ? String(verses[parsed.v-1]||"") : ""; const bName = parsed ? state.bible.books[parsed.bi].name : "";
      await shareVerse(bName, parsed?.c, parsed?.v, text);
    }));
  };
  renderItems("#favList", favs);
  renderItems("#historyList", hist);
}

function bindLibraryButtons(){
  $("#btnClearFav")?.addEventListener("click", () => { if(confirm("Supprimer tous les favoris ?")){ localStorage.removeItem(LS.fav); renderLibrary(); toast("Favoris supprimés."); } });
  $("#btnClearHistory")?.addEventListener("click", () => { if(confirm("Supprimer l'historique ?")){ localStorage.removeItem(LS.hist); renderLibrary(); toast("Historique supprimé."); } });
  $("#btnOpenVDD")?.addEventListener("click", async () => { if(!state.vddRef) await computeVerseOfDay(true); if(state.vddRef) await openReference(state.vddRef); });
  $("#btnCopyVDD")?.addEventListener("click", () => copyText($("#vddBox")?.textContent||""));
  /* Meme image que depuis la barre d'actions : on retrouve le texte exact du
     verset a partir de state.vddRef, plutot que de decouper #vddBox (qui
     contient aussi la reference et un tiret). */
  $("#btnImgVDD")?.addEventListener("click", async () => {
    if(!state.vddRef) await computeVerseOfDay(true);
    const r = state.vddRef;
    if(!r || !state.bible) { toast("Verset du jour indisponible."); return; }
    const book   = state.bible.books[r.bi];
    const verses = getBookData(r.bi)?.get(r.c) || [];
    const text   = String(verses[r.v - 1] || "").replace(/^¶\s*/g, "").trim();
    if(!book || !text) { toast("Verset du jour indisponible."); return; }
    await shareVerseImage(book.name, r.c, r.v, text);
  });
}

/* ---------- PWA ---------- */
function bindInstall(){
  const btn = $("#btnInstall");
  if(!btn) return;
  function checkInstalled(){ return window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: minimal-ui)").matches || window.navigator.standalone === true || document.referrer.includes("android-app://") || localStorage.getItem("pwa:installed") === "1"; }
  if(checkInstalled()){ btn.hidden = true; return; }
  btn.hidden = false; // toujours visible si l'app n'est pas installée
  // On laisse le navigateur proposer l'installation automatiquement (bannière native).
  // Le bouton mène aux instructions (utile sur iPhone et si la bannière a été fermée).
  btn.addEventListener("click", () => { window.location.href = "/installer.html"; });
  window.addEventListener("appinstalled", () => { state.deferredPrompt = null; localStorage.setItem("pwa:installed","1"); btn.hidden = true; toast("Installée ✅"); });
  window.addEventListener("focus", () => { if(checkInstalled()) btn.hidden = true; });
}

function bindHeaderActions(){
  $("#btnHome")?.addEventListener("click", () => { setView("read"); window.scrollTo({top:0, behavior:"smooth"}); });
  $("#btnTheme")?.addEventListener("click", () => { const cur = document.documentElement.getAttribute("data-theme")||"dark"; applyTheme(cur==="dark" ? "light" : "dark"); });
}

/* ---------- init ---------- */
async function init(){
  cssIcones();
  iconiser(document.getElementById("btnOpenVDD"), "ouvrir", "Ouvrir le verset du jour");
  iconiser(document.getElementById("btnCopyVDD"), "copier", "Copier le verset du jour");
  iconiser(document.getElementById("btnImgVDD"), "image", "Créer une image du verset du jour");
  const y = $("#year"); if(y) y.textContent = String(new Date().getFullYear());
  loadTheme(); loadFont(); bindTabs(); bindHeaderActions(); bindSwipe(); bindLibraryButtons(); bindInstall(); bindWakeLock(); bindVerseHint();
  try{ await loadBible(); toast("Bible chargée ✅"); }
  catch(err){ console.error(err); $("#pageHeader").textContent = "Erreur"; $("#verses").innerHTML = `<p class="verse"><span class="vnum">!</span><span>${escapeHtml(err.message||String(err))}</span></p>`; toast(String(err.message||err)); }
}

init();
