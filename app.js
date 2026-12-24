
/* =========================================================
   HISTÓRIA CONTADA — APP.JS
   Biblioteca, leitor, editor, estantes, backup e contas
========================================================= */

'use strict';

/* =========================================================
   1. CONFIGURAÇÕES E VARIÁVEIS
========================================================= */

const DB = 'historia-contada-db';
const STORE = 'stories';

const HC_USERS = 'hc-users';
const HC_SESSION = 'hc-session';

/* =========================================================
   SUPABASE — CONEXÃO COM A NUVEM
========================================================= */

const SUPABASE_URL = 'https://nbxflktdrgxwnbdtzoan.supabase.co';

const SUPABASE_KEY = 'sb_publishable_D9_koW9nmC3F3318oc4UVw_Sv9S2KMH';

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);
let db = null;
let stories = [];
let activeStory = null;
let activeChapter = 0;
let currentView = 'home';
let uploadedCover = null;
let readerChapters = [];

let $ = id => document.getElementById(id);

const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

function safe(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function toast(message) {
  const element = $('toast');
  if (!element) return;

  element.textContent = message;
  element.classList.add('show');

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.classList.remove('show');
  }, 2800);
}

/* =========================================================
   2. BANCO DE DADOS — INDEXEDDB
========================================================= */

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);

    request.onupgradeneeded = event => {
      const database = event.target.result;

      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      db = request.result;

      db.onversionchange = () => {
        db.close();
        db = null;
      };

      resolve(db);
    };

    request.onerror = () => reject(request.error);
  });
}



/* =========================================================
   2.1 ARMAZENAMENTO LOCAL E SINCRONIZAÇÃO
========================================================= */

// Busca todas as histórias armazenadas no dispositivo.
function hcGetStoredStories() {
  return new Promise((resolve, reject) => {
    if (!db) {
      return reject(new Error('Banco de dados indisponível.'));
    }

    const transaction = db.transaction(STORE, 'readonly');
    const request = transaction.objectStore(STORE).getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

// Exibe somente as histórias da sessão atual.
async function allStories() {
  const stored = await hcGetStoredStories();

  if (hcCurrentUser) {
    return stored.filter(story =>
      story.ownerId === hcCurrentUser.id
    );
  }

  return stored.filter(story => !story.ownerId);
}

// Grava uma história no armazenamento local.
function hcPutLocalStory(story) {
  return new Promise((resolve, reject) => {
    if (!db) {
      return reject(new Error('Banco de dados indisponível.'));
    }

    const transaction = db.transaction(STORE, 'readwrite');

    transaction.objectStore(STORE).put(story);

    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

// Envia uma história para o Supabase.
async function hcUploadStory(story) {
  if (!hcCurrentUser || !navigator.onLine) {
    return false;
  }

  const userId = hcCurrentUser.id;

  const { error } = await supabaseClient
    .from('stories')
    .upsert({
      id: story.id,
      user_id: userId,
      story_data: story,
      updated_at: new Date(
        Number(story.updatedAt) || Date.now()
      ).toISOString()
    }, {
      onConflict: 'user_id,id'
    });

  if (error) {
    console.warn('Erro ao sincronizar história:', error);
    return false;
  }

  return true;
}

// Salva primeiro no dispositivo e depois tenta sincronizar.
async function saveStory(story) {
  if (!db) {
    throw new Error('Banco de dados indisponível.');
  }

  const data = {
    ...story,
    updatedAt: Date.now()
  };

  if (hcCurrentUser) {
    data.ownerId = hcCurrentUser.id;
  } else {
    delete data.ownerId;
  }

  // Primeiro salva no dispositivo.
  await hcPutLocalStory(data);

  // Depois tenta enviar para a nuvem.
  if (hcCurrentUser && navigator.onLine) {
    try {
      const uploaded = await hcUploadStory(data);

      if (!uploaded) {
        console.warn('Sincronização pendente.');
      }
    } catch (error) {
      console.warn('Falha na sincronização:', error);
    }
  }

  Object.assign(story, data);

  return story;
}

// Atualiza a biblioteca visível.
async function refresh() {
  stories = await allStories();
  render();
}

/* =========================================================
   2.2 SINCRONIZAÇÃO E MIGRAÇÃO DE HISTÓRIAS
========================================================= */

let hcSyncPromise = null;
let hcSyncUserId = null;
let hcSyncCompletedUserId = null;

async function hcSyncAccount() {
  if (!hcCurrentUser) return;

  const userId = hcCurrentUser.id;

  if (!navigator.onLine) {
    toast(
      'Sem internet. Suas histórias continuam salvas no dispositivo.'
    );
    return;
  }

  if (hcSyncPromise && hcSyncUserId === userId) {
    return hcSyncPromise;
  }

  if (hcSyncCompletedUserId === userId) {
    return;
  }

  hcSyncUserId = userId;

  hcSyncPromise = (async () => {
    try {
      // 1. Recupera as histórias locais.
      const stored = await hcGetStoredStories();

      const ownedStories = stored.filter(
        story => story.ownerId === userId
      );

      // 2. Identifica histórias antigas sem proprietário.
      const legacyStories = stored.filter(
        story => !story.ownerId
      );

      let migrateLegacy = false;

      if (legacyStories.length) {
        migrateLegacy = confirm(
          `Encontramos ${legacyStories.length} história(s) antigas neste dispositivo.\n\n` +
          'Deseja importar essas histórias para sua conta do História Contada?\n\n' +
          'Se aceitar, elas serão vinculadas à sua conta e enviadas para a nuvem.\n\n' +
          'Se cancelar, continuarão disponíveis apenas localmente, sem serem apagadas.'
        );
      }

      // 3. Busca as histórias da conta na nuvem.
      const { data: remoteStories, error } = await supabaseClient
        .from('stories')
        .select('id, story_data, updated_at')
        .eq('user_id', userId);

      if (error) throw error;

      // 4. Organiza as histórias remotas.
      const merged = new Map();

      for (const row of remoteStories || []) {
        if (!row.story_data || !row.id) continue;

        const remote = {
          ...row.story_data,
          id: row.id,
          ownerId: userId
        };

        const remoteDate =
          Number(remote.updatedAt) ||
          new Date(row.updated_at).getTime() ||
          0;

        remote.updatedAt = remoteDate;

        merged.set(remote.id, {
          story: remote,
          date: remoteDate
        });
      }

      // 5. Compara histórias locais e remotas.
      const localStories = [
        ...ownedStories,
        ...(migrateLegacy ? legacyStories : [])
      ];

      const uploadQueue = [];

      for (const local of localStories) {
        const localStory = {
          ...local,
          ownerId: userId
        };

        const localDate =
          Number(localStory.updatedAt) || 0;

        const remote = merged.get(localStory.id);

        // História ainda inexistente na nuvem.
        if (!remote) {
          merged.set(localStory.id, {
            story: localStory,
            date: localDate
          });

          uploadQueue.push(localStory);
          continue;
        }

        // Mantém a versão local se for mais recente.
        if (localDate > remote.date) {
          merged.set(localStory.id, {
            story: localStory,
            date: localDate
          });

          uploadQueue.push(localStory);
        }
      }

      // 6. Grava as versões escolhidas no dispositivo.
      for (const item of merged.values()) {
        await hcPutLocalStory(item.story);
      }

      // 7. Envia histórias novas ou atualizadas.
      for (const story of uploadQueue) {
        const uploaded = await hcUploadStory(story);

        if (!uploaded) {
          throw new Error(
            'Algumas histórias não puderam ser enviadas à nuvem.'
          );
        }
      }

      // 8. Atualiza a biblioteca.
      stories = await allStories();
      render();

      hcSyncCompletedUserId = userId;

      toast(
        `Sincronização concluída! ${merged.size} história(s) disponíveis.`
      );

    } catch (error) {
      console.error('Erro na sincronização:', error);

      toast(
        'Não foi possível concluir a sincronização. Seus dados locais foram preservados.'
      );

    } finally {
      hcSyncPromise = null;
      hcSyncUserId = null;
    }
  })();

  return hcSyncPromise;
}

// Remove uma história do armazenamento local.
function removeStory(id) {
  return new Promise((resolve, reject) => {
    if (!db) {
      return reject(new Error('Banco de dados indisponível.'));
    }

    const transaction = db.transaction(STORE, 'readwrite');

    transaction.objectStore(STORE).delete(id);

    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
/* =========================================================
   3. CAPAS E CARTÕES
========================================================= */

function coverHTML(story, cls = 'cover') {
  if (story?.cover) {
    return `
      <div class="${safe(cls)}">
        <img
          src="${safe(story.cover)}"
          alt="Capa de ${safe(story.title || 'História')}"
          loading="lazy"
        >
      </div>
    `;
  }

  return `
    <div class="${safe(cls)} cover-placeholder">
      ✦
    </div>
  `;
}

function getProgress(story) {
  const total = (story.chapters || []).length;
  if (!total) return 0;

  const progress = Number(story.progress || 0);
  return Math.max(0, Math.min(100, Math.round(progress / total * 100)));
}

function card(story) {
  const chapters = story.chapters || [];
  const published = chapters.filter(c => c.status === 'published').length;

  return `
    <article class="story-card" data-open="${safe(story.id)}">
      ${coverHTML(story)}
      <div class="story-info">
        <h3>${safe(story.title || 'Sem título')}</h3>
        <p>${safe(story.author || 'Autor desconhecido')}</p>
        <span>${safe(story.genre || 'Sem gênero')}</span>
        <small>${published || chapters.length} capítulo(s)</small>
      </div>
    </article>
  `;
}

/* =========================================================
   4. BIBLIOTECA E PESQUISA
========================================================= */

function render() {
  const grid = $('storyGrid');
  if (!grid) return;

  const search = ($('searchInput')?.value || '').toLowerCase().trim();
  const genre = $('genreFilter')?.value || '';

  const filtered = stories.filter(story => {
    const matchesSearch =
      !search ||
      `${story.title || ''} ${story.author || ''} ${story.genre || ''}`
        .toLowerCase()
        .includes(search);

    const matchesGenre = !genre || story.genre === genre;

    return matchesSearch && matchesGenre;
  });

  const genres = [...new Set(
    stories.map(s => s.genre).filter(Boolean)
  )].sort();

  const genreSelect = $('genreFilter');

  if (genreSelect) {
    const previous = genreSelect.value;

    genreSelect.innerHTML = `
      <option value="">Todos os gêneros</option>
      ${genres.map(g => `
        <option value="${safe(g)}">${safe(g)}</option>
      `).join('')}
    `;

    genreSelect.value = genres.includes(previous) ? previous : '';
  }

  grid.innerHTML = filtered.length
    ? filtered.map(card).join('')
    : '<p class="empty-message">Nenhuma história encontrada.</p>';

  grid.querySelectorAll('[data-open]').forEach(element => {
    element.addEventListener('click', () => {
      openReader(element.dataset.open);
    });
  });

  const continueGrid = $('continueGrid');

  if (continueGrid) {
    const continuing = stories
      .filter(s => Number(s.progress || 0) > 0)
      .slice(0, 6);

    continueGrid.innerHTML = continuing.map(card).join('');

    continueGrid.querySelectorAll('[data-open]').forEach(element => {
      element.addEventListener('click', () => {
        openReader(element.dataset.open);
      });
    });
  }
}

/* =========================================================
   5. NAVEGAÇÃO
========================================================= */

function hideAllViews() {
  [
    'hero',
    'searchArea',
    'content',
    'reader',
    'editor',
    'shelfView'
  ].forEach(id => {
    $(id)?.classList.add('hidden');
  });
}

function show(view) {
  currentView = view;
  hideAllViews();

  document.querySelectorAll('.nav').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.view === view
    );
  });

  if (view === 'home' || view === 'library') {
    $('hero')?.classList.remove('hidden');
    $('searchArea')?.classList.remove('hidden');
    $('content')?.classList.remove('hidden');

    render();
  }

  if (view === 'add') {
    editor();
  }

  if (view === 'shelves') {
    shelves();
  }

  if (view === 'home') {
    const hero = $('hero');
    if (hero) hero.classList.remove('hidden');
  }
}

/* =========================================================
   6. ARQUIVOS E CAPAS
========================================================= */

function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);

    reader.readAsDataURL(file);
  });
}

/* =========================================================
   7. EDITOR DE HISTÓRIAS
========================================================= */

let editorState = null;

function chapterField(chapter, index) {
  return `
    <div class="hc-chapter-card" data-chapter-id="${safe(chapter.id)}">
      <div class="chapter-editor-heading">
        <strong>Capítulo ${index + 1}</strong>

        <div class="chapter-actions">
          <button type="button" data-action="up">↑</button>
          <button type="button" data-action="down">↓</button>
          <button type="button" data-action="duplicate">Duplicar</button>
          <button type="button" data-action="delete">Excluir</button>
        </div>
      </div>

      <input
        type="text"
        name="chapterTitle"
        placeholder="Título do capítulo"
        value="${safe(chapter.title || '')}"
      >

      <select name="chapterStatus">
        <option value="draft" ${chapter.status !== 'published' ? 'selected' : ''}>
          Rascunho
        </option>
        <option value="published" ${chapter.status === 'published' ? 'selected' : ''}>
          Publicado
        </option>
      </select>

      <textarea
        name="chapterText"
        placeholder="Comece a escrever seu capítulo..."
        rows="14"
      >${safe(chapter.text || '')}</textarea>
    </div>
  `;
}

function editor(existing = null) {
  const element = $('editor');
  if (!element) return;

  const story = existing
    ? JSON.parse(JSON.stringify(existing))
    : {
        id: uid(),
        title: '',
        description: '',
        author: hcCurrentUser?.username || '',
        genre: '',
        cover: '',
        chapters: [
          {
            id: uid(),
            title: 'Capítulo 1',
            text: '',
            status: 'draft'
          }
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        progress: 0,
        comments: [],
        bookmarks: []
      };

  if (!Array.isArray(story.chapters)) story.chapters = [];

  if (!story.chapters.length) {
    story.chapters.push({
      id: uid(),
      title: 'Capítulo 1',
      text: '',
      status: 'draft'
    });
  }

  let revision = 0;
  let savedRevision = 0;
  let saveTimer = null;
  let saveQueue = Promise.resolve();
  let disposed = false;

  editorState = {
    story,
    saveNow: null
  };

  element.innerHTML = `
    <div class="editor-header">
      <button type="button" id="editorBack">← Voltar</button>
      <h2>${existing ? 'Editar história' : 'Nova história'}</h2>
      <button type="button" id="editorSave">Salvar</button>
    </div>

    <div class="editor-fields">
      <label>Título da história</label>
      <input
        type="text"
        id="storyTitle"
        value="${safe(story.title)}"
        placeholder="Nome da história"
      >

      <label>Autor</label>
      <input
        type="text"
        id="storyAuthor"
        value="${safe(story.author)}"
        placeholder="Nome do autor"
      >

      <label>Gênero</label>
      <input
        type="text"
        id="storyGenre"
        value="${safe(story.genre)}"
        placeholder="Fantasia, romance, suspense..."
      >

      <label>Sinopse</label>
      <textarea
        id="storyDescription"
        rows="5"
        placeholder="Escreva uma breve apresentação da história"
      >${safe(story.description)}</textarea>

      <label>Capa da história</label>
      <input type="file" id="storyCover" accept="image/*">

      <div id="coverPreview">
        ${coverHTML(story, 'editor-cover')}
      </div>
    </div>

    <div class="editor-statistics" id="editorStats"></div>

    <div class="chapters-header">
      <h3>Capítulos</h3>
      <button type="button" id="addChapter">+ Novo capítulo</button>
    </div>

    <div id="chapterList">
      ${story.chapters.map(chapterField).join('')}
    </div>

    <div class="editor-footer">
      <span id="saveStatus">Alterações salvas</span>
      <button type="button" id="editorSaveBottom">Salvar história</button>
    </div>
  `;

  hideAllViews();
  element.classList.remove('hidden');

  const chapterList = $('chapterList');

  function collectStory() {
    const chapters = [...chapterList.querySelectorAll('.hc-chapter-card')]
      .map((card, index) => ({
        id: card.dataset.chapterId || uid(),
        title: card.querySelector('[name="chapterTitle"]')?.value || '',
        text: card.querySelector('[name="chapterText"]')?.value || '',
        status: card.querySelector('[name="chapterStatus"]')?.value || 'draft',
        order: index
      }));

    return {
      ...story,
      title: $('storyTitle')?.value.trim() || '',
      author: $('storyAuthor')?.value.trim() || '',
      genre: $('storyGenre')?.value.trim() || '',
      description: $('storyDescription')?.value || '',
      cover: story.cover || '',
      chapters,
      updatedAt: Date.now()
    };
  }

  function updateStats() {
    const data = collectStory();
    const published = data.chapters.filter(c => c.status === 'published').length;
    const drafts = data.chapters.length - published;

    const text = data.chapters.map(c => c.text).join(' ');
    const words = text.trim()
      ? text.trim().split(/\s+/u).length
      : 0;

    const chars = text.length;

    const stats = $('editorStats');

    if (stats) {
      stats.innerHTML = `
        <span>${data.chapters.length} capítulos</span>
        <span>${published} publicados</span>
        <span>${drafts} rascunhos</span>
        <span>${words} palavras</span>
        <span>${chars} caracteres</span>
      `;
    }
  }

  function setStatus(message) {
    const status = $('saveStatus');
    if (status) status.textContent = message;
  }

  function scheduleSave() {
    revision++;
    setStatus('Salvando alterações...');

    clearTimeout(saveTimer);

    saveTimer = setTimeout(() => {
      saveNow();
    }, 800);

    updateStats();
  }

  function saveNow() {
    clearTimeout(saveTimer);

    saveQueue = saveQueue.then(async () => {
      if (disposed) return false;

      const savingRevision = revision;
      const data = collectStory();

      if (!data.title) {
        setStatus('Informe o título para salvar.');
        return false;
      }

      try {
        await saveStory(data);
        Object.assign(story, data);

        stories = await allStories();

        if (revision === savingRevision) {
          savedRevision = savingRevision;
          setStatus('Alterações salvas');
        } else {
          setStatus('Novas alterações pendentes...');
          saveTimer = setTimeout(() => saveNow(), 300);
        }

        render();
        return true;
      } catch (error) {
        console.error(error);
        setStatus('Erro ao salvar. Tente novamente.');
        return false;
      }
    });

    return saveQueue;
  }

  editorState.saveNow = saveNow;

  function renderChapters() {
    const current = collectStory().chapters;

    chapterList.innerHTML = current.map(chapterField).join('');

    updateStats();
  }

  chapterList.addEventListener('input', scheduleSave);
  chapterList.addEventListener('change', scheduleSave);

  chapterList.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    const card = button.closest('.hc-chapter-card');
    if (!card) return;

    const chapters = collectStory().chapters;
    const index = chapters.findIndex(c => c.id === card.dataset.chapterId);

    if (index < 0) return;

    const action = button.dataset.action;

    if (action === 'up' && index > 0) {
      [chapters[index - 1], chapters[index]] =
        [chapters[index], chapters[index - 1]];
    }

    if (action === 'down' && index < chapters.length - 1) {
      [chapters[index + 1], chapters[index]] =
        [chapters[index], chapters[index + 1]];
    }

    if (action === 'duplicate') {
      const copy = {
        ...chapters[index],
        id: uid(),
        title: `${chapters[index].title} (cópia)`,
        status: 'draft'
      };

      chapters.splice(index + 1, 0, copy);
    }

    if (action === 'delete') {
      if (!confirm('Deseja excluir este capítulo?')) return;

      chapters.splice(index, 1);

      if (!chapters.length) {
        chapters.push({
          id: uid(),
          title: 'Capítulo 1',
          text: '',
          status: 'draft'
        });
      }
    }

    chapterList.innerHTML = chapters.map(chapterField).join('');
    scheduleSave();
  });

  $('addChapter')?.addEventListener('click', () => {
    const chapters = collectStory().chapters;

    chapters.push({
      id: uid(),
      title: `Capítulo ${chapters.length + 1}`,
      text: '',
      status: 'draft'
    });

    chapterList.innerHTML = chapters.map(chapterField).join('');
    scheduleSave();
  });

  ['storyTitle', 'storyAuthor', 'storyGenre', 'storyDescription'].forEach(id => {
    $(id)?.addEventListener('input', scheduleSave);
  });

  $('storyCover')?.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast('Selecione um arquivo de imagem.');
      return;
    }

    try {
      story.cover = await fileData(file);

      $('coverPreview').innerHTML = coverHTML(story, 'editor-cover');
      scheduleSave();
    } catch {
      toast('Não foi possível carregar a imagem.');
    }
  });

  async function saveAndNotify() {
    const result = await saveNow();

    if (result) toast('História salva com sucesso!');
    else toast('Verifique o título e tente novamente.');
  }

  $('editorSave')?.addEventListener('click', saveAndNotify);
  $('editorSaveBottom')?.addEventListener('click', saveAndNotify);

  $('editorBack')?.addEventListener('click', async () => {
    await saveNow();
    disposed = true;
    show('library');
  });

  updateStats();
}

/* =========================================================
   8. LEITOR
========================================================= */

async function openReader(id) {
  const story = stories.find(s => s.id === id);
  if (!story) return;

  activeStory = story;

  const allChapters = story.chapters || [];

  readerChapters = allChapters.filter(c => c.status === 'published');

  if (!readerChapters.length) {
    readerChapters = allChapters;
  }

  if (!readerChapters.length) {
    toast('Esta história ainda não possui capítulos.');
    return;
  }

  const savedIndex = Number(story.progress || 0);
  activeChapter = Math.min(
    Math.max(0, savedIndex),
    readerChapters.length - 1
  );

  reader();
}

function reader() {
  const element = $('reader');
  if (!element || !activeStory) return;

  hideAllViews();
  element.classList.remove('hidden');

  const chapter = readerChapters[activeChapter];

  element.innerHTML = `
    <div class="reader-header">
      <button type="button" id="readerBack">← Biblioteca</button>
      <button type="button" id="readerEdit">Editar história</button>
    </div>

    <div class="reader-story">
      ${coverHTML(activeStory, 'reader-cover')}
      <h2>${safe(activeStory.title)}</h2>
      <p>${safe(activeStory.author || '')}</p>
      <p>${safe(activeStory.description || '')}</p>
    </div>

    <article class="reader-content">
      <h2>${safe(chapter.title || `Capítulo ${activeChapter + 1}`)}</h2>
      <div class="reader-text">${safe(chapter.text || '').replace(/\n/g, '<br>')}</div>
    </article>

    <div class="reader-navigation">
      <button type="button" id="previousChapter"
        ${activeChapter === 0 ? 'disabled' : ''}>
        Anterior
      </button>

      <span>${activeChapter + 1} / ${readerChapters.length}</span>

      <button type="button" id="nextChapter"
        ${activeChapter >= readerChapters.length - 1 ? 'disabled' : ''}>
        Próximo
      </button>
    </div>

    <div class="reader-tools">
      <button type="button" id="bookmarkButton">☆ Marcar capítulo</button>
    </div>

    <section class="reader-comments">
      <h3>Comentários</h3>
      <div id="commentsList"></div>

      <textarea id="commentInput" placeholder="Escreva um comentário..."></textarea>
      <button type="button" id="sendComment">Comentar</button>
    </section>
  `;

  $('readerBack')?.addEventListener('click', () => show('library'));

  $('readerEdit')?.addEventListener('click', () => {
    editor(activeStory);
  });

  $('previousChapter')?.addEventListener('click', () => {
    if (activeChapter > 0) {
      activeChapter--;
      saveProgress();
      reader();
    }
  });

  $('nextChapter')?.addEventListener('click', () => {
    if (activeChapter < readerChapters.length - 1) {
      activeChapter++;
      saveProgress();
      reader();
    }
  });

  $('bookmarkButton')?.addEventListener('click', async () => {
    if (!Array.isArray(activeStory.bookmarks)) {
      activeStory.bookmarks = [];
    }

    const chapterId = chapter.id;
    const exists = activeStory.bookmarks.includes(chapterId);

    activeStory.bookmarks = exists
      ? activeStory.bookmarks.filter(id => id !== chapterId)
      : [...activeStory.bookmarks, chapterId];

    await saveStory(activeStory);

    toast(exists ? 'Marcador removido.' : 'Capítulo marcado!');
    reader();
  });

  $('sendComment')?.addEventListener('click', async () => {
    const input = $('commentInput');
    const text = input?.value.trim();

    if (!text) return;

    if (!Array.isArray(activeStory.comments)) {
      activeStory.comments = [];
    }

    activeStory.comments.push({
      id: uid(),
      chapterId: chapter.id,
      text,
      author: hcCurrentUser?.username || 'Leitor',
      date: Date.now()
    });

    await saveStory(activeStory);

    toast('Comentário adicionado!');
    reader();
  });

  renderComments();
}

function renderComments() {
  const element = $('commentsList');
  if (!element || !activeStory) return;

  const comments = (activeStory.comments || [])
    .filter(c => c.chapterId === readerChapters[activeChapter]?.id);

  element.innerHTML = comments.length
    ? comments.map(comment => `
        <div class="reader-comment">
          <strong>${safe(comment.author || 'Leitor')}</strong>
          <p>${safe(comment.text)}</p>
        </div>
      `).join('')
    : '<p>Ainda não há comentários neste capítulo.</p>';
}

async function saveProgress() {
  if (!activeStory) return;

  activeStory.progress = activeChapter;
  activeStory.lastRead = Date.now();

  await saveStory(activeStory);

  const index = stories.findIndex(s => s.id === activeStory.id);

  if (index >= 0) {
    stories[index] = activeStory;
  }
}

/* =========================================================
   9. ESTANTES
========================================================= */

function getShelves() {
  try {
    return JSON.parse(localStorage.getItem('hc-shelves') || '[]');
  } catch {
    return [];
  }
}

function shelves() {
  const element = $('shelfView');
  if (!element) return;

  element.classList.remove('hidden');

  const savedShelves = getShelves();

  element.innerHTML = `
    <div class="shelves-header">
      <h2>Minhas estantes</h2>
      <button type="button" id="newShelf">+ Nova estante</button>
    </div>

    <div class="shelves-list">
      ${savedShelves.map(shelf => `
        <div class="shelf-card">
          <h3>${safe(shelf.name)}</h3>
          <p>${(shelf.storyIds || []).length} história(s)</p>
          <button type="button" data-shelf="${safe(shelf.id)}">
            Abrir
          </button>
          <button type="button" data-delete-shelf="${safe(shelf.id)}">
            Excluir
          </button>
        </div>
      `).join('')}
    </div>
  `;

  $('newShelf')?.addEventListener('click', () => {
    const name = prompt('Nome da nova estante:');
    if (!name?.trim()) return;

    savedShelves.push({
      id: uid(),
      name: name.trim(),
      storyIds: []
    });

    localStorage.setItem('hc-shelves', JSON.stringify(savedShelves));
    shelves();
  });

  element.querySelectorAll('[data-delete-shelf]').forEach(button => {
    button.addEventListener('click', () => {
      if (!confirm('Excluir esta estante?')) return;

      const updated = getShelves().filter(
        s => s.id !== button.dataset.deleteShelf
      );

      localStorage.setItem('hc-shelves', JSON.stringify(updated));
      shelves();
    });
  });

  element.querySelectorAll('[data-shelf]').forEach(button => {
    button.addEventListener('click', () => {
      const shelf = getShelves().find(
        s => s.id === button.dataset.shelf
      );

      if (!shelf) return;

      const selected = stories.filter(
        story => (shelf.storyIds || []).includes(story.id)
      );

      element.innerHTML = `
        <button type="button" id="backShelves">← Estantes</button>
        <h2>${safe(shelf.name)}</h2>
        <div class="shelf-stories">
          ${selected.map(card).join('')}
        </div>
        <button type="button" id="addToShelf">Adicionar história</button>
      `;

      element.querySelectorAll('[data-open]').forEach(item => {
        item.addEventListener('click', () => openReader(item.dataset.open));
      });

      $('backShelves')?.addEventListener('click', shelves);

      $('addToShelf')?.addEventListener('click', () => {
        const available = stories.filter(
          s => !(shelf.storyIds || []).includes(s.id)
        );

        if (!available.length) {
          toast('Todas as histórias já estão nesta estante.');
          return;
        }

        const options = available
          .map((s, i) => `${i + 1}. ${s.title}`)
          .join('\n');

        const choice = Number(prompt(
          `Escolha uma história:\n${options}`
        ));

        if (!choice || !available[choice - 1]) return;

        shelf.storyIds.push(available[choice - 1].id);

        localStorage.setItem(
          'hc-shelves',
          JSON.stringify(getShelves().map(s =>
            s.id === shelf.id ? shelf : s
          ))
        );

        shelves();
      });
    });
  });
}

/* =========================================================
   10. BACKUP E RESTAURAÇÃO
========================================================= */

async function backup() {
  try {
    const data = await allStories();

    const file = new Blob(
      [JSON.stringify({
        app: 'História Contada',
        version: 1,
        date: new Date().toISOString(),
        stories: data
      }, null, 2)],
      { type: 'application/json' }
    );

    const url = URL.createObjectURL(file);
    const link = document.createElement('a');

    link.href = url;
    link.download = `historia-contada-backup-${Date.now()}.json`;
    link.click();

    URL.revokeObjectURL(url);
    toast('Backup criado!');
  } catch (error) {
    console.error(error);
    toast('Não foi possível criar o backup.');
  }
}

async function restore(file) {
  if (!file) return;

  try {
    const text = await file.text();
    const backupData = JSON.parse(text);

    const imported = Array.isArray(backupData)
      ? backupData
      : backupData.stories;

    if (!Array.isArray(imported)) {
      throw new Error('Arquivo de backup inválido.');
    }

    for (const story of imported) {
      if (story && story.id) {
        await saveStory(story);
      }
    }

    await refresh();
    toast('Backup restaurado com sucesso!');
  } catch (error) {
    console.error(error);
    toast('Erro ao restaurar o backup.');
  }
}



/* =========================================================
   11. SISTEMA DE CONTAS — SUPABASE AUTH
========================================================= */

let hcCurrentUser = null;
let hcAuthMode = 'login';
let hcAuthSubscription = null;

/* =========================================================
   11.1 ESTILOS E MODAL DE AUTENTICAÇÃO
========================================================= */

function hcAuthStyles() {
  if ($('hc-auth-style')) return;

  const style = document.createElement('style');
  style.id = 'hc-auth-style';

  style.textContent = `
    .hc-auth-overlay {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(25, 13, 38, .65);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
    }

    .hc-auth-box {
      width: min(440px, 100%);
      max-height: 90vh;
      overflow-y: auto;
      background: #faf7fd;
      color: #352642;
      border-radius: 18px;
      padding: 28px;
      box-shadow: 0 15px 55px rgba(0,0,0,.25);
    }

    .hc-auth-box h2 {
      color: #60358f;
      margin-top: 0;
    }

    .hc-auth-box input,
    .hc-auth-box select {
      box-sizing: border-box;
      width: 100%;
      padding: 12px;
      margin: 7px 0 14px;
      border: 1px solid #d9c5ef;
      border-radius: 9px;
      background: white;
      color: #352642;
    }

    .hc-auth-box button {
      border: 0;
      border-radius: 9px;
      padding: 11px 16px;
      cursor: pointer;
      margin: 4px;
    }

    .hc-auth-primary {
      background: #8052b8;
      color: white;
      width: 100%;
    }

    .hc-auth-secondary {
      background: #eee5f8;
      color: #60358f;
    }

    .hc-auth-error {
      color: #b42318;
      font-size: 13px;
    }
  `;

  document.head.appendChild(style);
}

function hcCreateAuthModal() {
  if ($('hcAuthModal')) return;

  const modal = document.createElement('div');

  modal.id = 'hcAuthModal';
  modal.className = 'hc-auth-overlay hidden';

  modal.innerHTML = `
    <div class="hc-auth-box">
      <button type="button" id="hcAuthClose"
        class="hc-auth-secondary">
        Fechar
      </button>

      <div id="hcAuthContent"></div>
    </div>
  `;

  document.body.appendChild(modal);

  $('hcAuthClose')?.addEventListener('click', hcCloseAuth);
}

function hcOpenAuth(mode = 'login') {
  hcAuthMode = mode;

  hcRenderAuth();

  $('hcAuthModal')?.classList.remove('hidden');
}

function hcCloseAuth() {
  $('hcAuthModal')?.classList.add('hidden');
}

/* =========================================================
   11.2 FORMULÁRIO DE LOGIN E CADASTRO
========================================================= */

function hcRenderAuth() {
  const content = $('hcAuthContent');

  if (!content) return;

  const register = hcAuthMode === 'register';

  const months = Array.from({ length: 12 }, (_, i) =>
    `<option value="${i + 1}">${i + 1}</option>`
  ).join('');

  const days = Array.from({ length: 31 }, (_, i) =>
    `<option value="${i + 1}">${i + 1}</option>`
  ).join('');

  const currentYear = new Date().getFullYear();

  const years = Array.from({ length: 100 }, (_, i) => {
    const year = currentYear - i;

    return `<option value="${year}">${year}</option>`;
  }).join('');

  content.innerHTML = `
    <h2>${register ? 'Criar conta' : 'Entrar'}</h2>

    <form id="hcAuthForm">

      ${register ? `
        <label>Nome de usuário</label>

        <input
          id="hcUsername"
          required
          minlength="3"
          maxlength="30"
        >

        <label>Data de nascimento</label>

        <div class="hc-birthday">
          <select id="hcDay" required>
            <option value="">Dia</option>
            ${days}
          </select>

          <select id="hcMonth" required>
            <option value="">Mês</option>
            ${months}
          </select>

          <select id="hcYear" required>
            <option value="">Ano</option>
            ${years}
          </select>
        </div>
      ` : ''}

      <label>E-mail</label>

      <input
        id="hcEmail"
        type="email"
        required
        autocomplete="email"
      >

      <label>Senha</label>

      <input
        id="hcPassword"
        type="password"
        required
        minlength="6"
        autocomplete="${register ? 'new-password' : 'current-password'}"
      >

      <p id="hcAuthError" class="hc-auth-error"></p>

      <button type="submit" class="hc-auth-primary">
        ${register ? 'Cadastrar' : 'Entrar'}
      </button>

    </form>

    <button
      type="button"
      id="hcSwitchAuth"
      class="hc-auth-secondary"
    >
      ${register ? 'Já tenho uma conta' : 'Criar uma conta'}
    </button>

    <button
      type="button"
      id="hcContinueGuest"
      class="hc-auth-secondary"
    >
      Continuar sem conta
    </button>
  `;

  $('hcAuthForm')?.addEventListener('submit', async event => {
    event.preventDefault();

    const submit = $('hcAuthForm')
      ?.querySelector('[type="submit"]');

    if (submit) submit.disabled = true;

    try {
      if (register) {
        await hcRegister();
      } else {
        await hcLogin();
      }
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  $('hcSwitchAuth')?.addEventListener('click', () => {
    hcOpenAuth(register ? 'login' : 'register');
  });

  $('hcContinueGuest')?.addEventListener('click', hcCloseAuth);
}

/* =========================================================
   11.3 USUÁRIO ATUAL
========================================================= */

function hcSetCurrentUser(user) {
  if (!user) {
    hcCurrentUser = null;
  } else {
    hcCurrentUser = {
      id: user.id,
      email: user.email,

      username:
        user.user_metadata?.username ||
        user.email?.split('@')[0] ||
        'Leitor',

      birthday: user.user_metadata?.birthday || '',

      createdAt: user.created_at
    };
  }

  hcUpdateAccountButton();
}

/* =========================================================
   11.4 CADASTRO
========================================================= */

async function hcRegister() {
  const username = $('hcUsername')?.value.trim();

  const email = $('hcEmail')
    ?.value.trim().toLowerCase();

  const password = $('hcPassword')?.value;

  const day = $('hcDay')?.value;
  const month = $('hcMonth')?.value;
  const year = $('hcYear')?.value;

  const error = $('hcAuthError');

  if (!username || username.length < 3) {
    error.textContent =
      'O nome precisa ter pelo menos 3 caracteres.';

    return;
  }

  if (!email || !password || password.length < 6) {
    error.textContent =
      'Informe um e-mail válido e uma senha com pelo menos 6 caracteres.';

    return;
  }

  if (!day || !month || !year) {
    error.textContent =
      'Preencha a data de nascimento.';

    return;
  }

  const birthday =
    `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const parsedDate = new Date(`${birthday}T00:00:00`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.getFullYear() !== Number(year) ||
    parsedDate.getMonth() + 1 !== Number(month) ||
    parsedDate.getDate() !== Number(day)
  ) {
    error.textContent =
      'Informe uma data de nascimento válida.';

    return;
  }

  try {
    const { data, error: authError } =
      await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            username,
            birthday
          }
        }
      });

    if (authError) throw authError;

    if (data.session && data.user) {
      hcSetCurrentUser(data.user);

      hcCloseAuth();

      await hcSyncAccount();

      toast('Conta criada com sucesso!');

    } else {
      error.textContent =
        'Cadastro iniciado! Confira seu e-mail e confirme o endereço antes de entrar.';
    }

  } catch (err) {
    console.error('Erro no cadastro:', err);

    error.textContent =
      err.message || 'Não foi possível criar sua conta.';
  }
}

/* =========================================================
   11.5 LOGIN
========================================================= */

async function hcLogin() {
  const email = $('hcEmail')
    ?.value.trim().toLowerCase();

  const password = $('hcPassword')?.value;

  const error = $('hcAuthError');

  try {
    const { data, error: authError } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (authError) throw authError;

    hcSetCurrentUser(data.user);

    hcCloseAuth();

    await hcSyncAccount();

    toast('Bem-vindo ao História Contada!');

  } catch (err) {
    console.error('Erro no login:', err);

    error.textContent =
      err.message || 'E-mail ou senha incorretos.';
  }
}

/* =========================================================
   11.6 LOGOUT
========================================================= */

async function hcLogout() {
  try {
    const { error } =
      await supabaseClient.auth.signOut();

    if (error) throw error;

    hcSetCurrentUser(null);

    // Limpa a referência à conta anterior.
    stories = [];
    activeStory = null;
    activeChapter = 0;
    readerChapters = [];

    // Permite sincronizar novamente no próximo login.
    hcSyncCompletedUserId = null;

    // Carrega apenas histórias locais sem proprietário.
    await refresh();

    show('home');

    toast('Você saiu da sua conta.');

  } catch (err) {
    console.error('Erro ao sair:', err);

    toast('Não foi possível sair da conta.');
  }
}

/* =========================================================
   11.7 BOTÃO DA CONTA
========================================================= */

function hcUpdateAccountButton() {
  let button = $('hcAccountButton');

  if (!button) {
    button = document.createElement('button');

    button.id = 'hcAccountButton';
    button.type = 'button';
    button.className = 'hc-account-button';

    document.querySelector('.topbar')
      ?.appendChild(button);
  }

  if (!button) return;

  if (hcCurrentUser) {
    button.textContent = hcCurrentUser.username;

    button.onclick = () => {
      if (confirm('Deseja sair da sua conta?')) {
        hcLogout();
      }
    };

  } else {
    button.textContent = 'Entrar';

    button.onclick = () => {
      hcOpenAuth('login');
    };
  }
}

/* =========================================================
   11.8 INICIALIZAÇÃO DA AUTENTICAÇÃO
========================================================= */

async function hcInitAuth() {
  hcAuthStyles();
  hcCreateAuthModal();

  try {
    // Recupera a sessão salva pelo Supabase.
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    hcSetCurrentUser(data.session?.user || null);

    // Se já estiver conectado, sincroniza a conta.
    if (data.session?.user) {
      await hcSyncAccount();
    }

    // Observa alterações de autenticação.
    const { data: listener } =
      supabaseClient.auth.onAuthStateChange(
        (event, session) => {
          const previousUserId =
            hcCurrentUser?.id || null;

          const nextUserId =
            session?.user?.id || null;

          hcSetCurrentUser(session?.user || null);

          if (previousUserId !== nextUserId) {
            hcSyncCompletedUserId = null;
          }

          if (!session?.user) {
            stories = [];
            render();
          }
        }
      );

    hcAuthSubscription = listener.subscription;

  } catch (err) {
    console.error(
      'Erro ao inicializar autenticação:',
      err
    );

    hcSetCurrentUser(null);

    toast(
      'Não foi possível verificar sua sessão online.'
    );
  }
}
/* =========================================================
   12. EVENTOS PRINCIPAIS
========================================================= */

document.querySelectorAll('.nav').forEach(button => {
  button.addEventListener('click', () => {
    show(button.dataset.view);
  });
});

$('homeBtn')?.addEventListener('click', () => show('home'));

$('heroAdd')?.addEventListener('click', () => show('add'));

$('searchInput')?.addEventListener('input', render);

$('genreFilter')?.addEventListener('change', render);

$('backupBtn')?.addEventListener('click', backup);

$('backupFile')?.addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (file) await restore(file);

  event.target.value = '';
});

$('themeBtn')?.addEventListener('click', () => {
  document.body.classList.toggle('dark');

  localStorage.setItem(
    'hc-theme',
    document.body.classList.contains('dark') ? 'dark' : 'light'
  );
});

/* =========================================================
   13. INICIALIZAÇÃO
========================================================= */

async function initApp() {
  try {
    await openDB();
    await refresh();

    const theme = localStorage.getItem('hc-theme');

    if (theme === 'dark') {
      document.body.classList.add('dark');
    }

    show('home');
  } catch (error) {
    console.error('Erro ao iniciar o aplicativo:', error);
    toast('Não foi possível abrir o armazenamento local.');
  }

await hcInitAuth();
}

initApp();
