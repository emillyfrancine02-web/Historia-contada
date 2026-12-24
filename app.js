const DB='historia-contada-db', STORE='stories';
let db, stories=[], activeStory=null, activeChapter=0, currentView='home', uploadedCover='';
const $=id=>document.getElementById(id);
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});r.onsuccess=()=>{db=r.result;resolve()};r.onerror=()=>reject(r.error)})}
function allStories(){return new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
function saveStory(s){return new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readwrite').objectStore(STORE).put(s);r.onsuccess=resolve;r.onerror=()=>reject(r.error)})}
function removeStory(id){return new Promise(resolve=>{const r=db.transaction(STORE,'readwrite').objectStore(STORE).delete(id);r.onsuccess=resolve})}
const uid=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2400)}
function safe(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function coverHTML(s,cls='cover'){return s.cover?`<div class="${cls}"><img src="${s.cover}" alt="Capa de ${safe(s.title)}"></div>`:`<div class="${cls}">✦</div>`}
function card(s){let p=s.chapters?.length?Math.min(100,Math.round(((s.progress||0)+1)/s.chapters.length*100)):0;return `<article class="story-card" data-open="${s.id}">${coverHTML(s)}<h3>${safe(s.title)}</h3><p>${safe(s.author||'Autor desconhecido')} · ${safe(s.genre||'Sem gênero')}</p>${s.progress!=null?`<div class="progress"><span style="width:${p}%"></span></div>`:''}</article>`}
function render(){const q=$('searchInput').value.toLowerCase(),g=$('genreFilter').value;let list=stories.filter(s=>(!q||[s.title,s.author,s.genre].join(' ').toLowerCase().includes(q))&&(!g||s.genre===g));let genres=[...new Set(stories.map(s=>s.genre).filter(Boolean))];$('genreFilter').innerHTML='<option value="">Todos os gêneros</option>'+genres.map(x=>`<option ${x===g?'selected':''}>${safe(x)}</option>`).join('');
let reading=list.filter(s=>s.progress!=null&&s.chapters?.length);$('continueGrid').innerHTML=reading.length?reading.map(card).join(''):'<div class="empty">Sua próxima leitura começa aqui. Abra uma história para acompanhar seu progresso.</div>';
$('storyGrid').innerHTML=list.length?list.map(card).join(''):'<div class="empty">Ainda não há histórias cadastradas. Adicione sua primeira história para começar sua biblioteca.</div>';
document.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>openReader(el.dataset.open))}
function show(view){currentView=view;$('hero').classList.toggle('hidden',view!=='home');$('searchArea').classList.toggle('hidden',!['home','library'].includes(view));$('content').classList.toggle('hidden',!['home','library'].includes(view));$('reader').classList.add('hidden');$('editor').classList.add('hidden');$('shelfView').classList.add('hidden');document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.view===view));if(view==='add')editor();if(view==='shelves')shelves();if(view==='library'){$('hero').classList.add('hidden');render()}}

function editor(existing) {
    const s = existing || {
        title: '',
        author: hcCurrentUser?.username || '',
        genre: '',
        description: '',
        chapters: []
    };

    let uploadedCover = s.cover || '';
    let workingChapters = (s.chapters || []).map(c => ({
        ...c,
        id: c.id || uid(),
        status: c.status || 'draft'
    }));

    let saveTimer = null;
    let saving = false;
    let pendingSave = false;
    let saveQueue = Promise.resolve();

    $('editor').classList.remove('hidden');

    $('editor').innerHTML = `
    <div class="panel hc-editor-panel">

        <button class="back" id="editBack">← Voltar</button>

        <p class="eyebrow">CENTRAL DE CRIAÇÃO</p>
        <h2>${existing ? 'Editar história' : 'Nova história'}</h2>

        <form id="storyForm">

            <div class="form-grid">

                <label>
                    Título da história
                    <input class="field" name="title"
                        required value="${safe(s.title)}">
                </label>

                <label>
                    Autor
                    <input class="field" name="author"
                        value="${safe(s.author)}">
                </label>

                <label>
                    Gênero
                    <input class="field" name="genre"
                        placeholder="Fantasia, romance..."
                        value="${safe(s.genre)}">
                </label>

                <label>
                    Descrição
                    <input class="field" name="description"
                        value="${safe(s.description)}">
                </label>

                <label class="wide">
                    Capa personalizada

                    <div class="cover-upload">
                        <img id="coverPreview"
                            class="cover-preview"
                            src="${uploadedCover}" alt="">

                        <input type="file" id="coverInput"
                            accept="image/*">
                    </div>
                </label>

            </div>

            <div class="hc-manager">

                <div class="hc-manager-heading">
                    <div>
                        <p class="eyebrow">SEU LIVRO</p>
                        <h2>Gerenciar capítulos</h2>
                        <p class="muted">
                            Escreva, edite e organize sua história.
                        </p>
                    </div>

                    <button type="button" class="primary"
                        id="addChapter">
                        ＋ Novo capítulo
                    </button>
                </div>

                <div class="hc-save-status" id="hcSaveStatus">
                    <span class="hc-save-dot"></span>
                    <span id="hcSaveMessage">Todas as alterações serão salvas automaticamente.</span>
                </div>

                <div class="hc-manager-stats" id="hcChapterStats"></div>

                <div id="chapterFields"></div>

                <button type="button" class="secondary"
                    id="addChapterBottom">
                    ＋ Adicionar capítulo
                </button>

            </div>

            <div class="form-actions">
                <button class="primary" type="submit">
                    Salvar agora
                </button>

                <button type="button" class="secondary" id="cancelEdit">
                    Voltar à biblioteca
                </button>
            </div>

        </form>

        ${existing ? `
            <button class="secondary" id="deleteStory"
                style="margin-top:18px;color:#c44">
                Excluir história
            </button>
        ` : ''}

    </div>`;

    const form = $('storyForm');
    const fields = $('chapterFields');

    function setSaveStatus(message, state = '') {
        const status = $('hcSaveStatus');
        const text = $('hcSaveMessage');

        if (!status || !text) return;

        status.className = 'hc-save-status ' + state;
        text.textContent = message;
    }

    function updateStats() {
        const totalWords = workingChapters.reduce((total, c) => {
            return total + (c.text.trim()
                ? c.text.trim().split(/\s+/u).length
                : 0);
        }, 0);

        const published = workingChapters.filter(
            c => c.status === 'published'
        ).length;

        const drafts = workingChapters.length - published;

        $('hcChapterStats').innerHTML = `
            <div class="hc-stat">
                <strong>${workingChapters.length}</strong>
                <span>Capítulos</span>
            </div>

            <div class="hc-stat">
                <strong>${published}</strong>
                <span>Publicados</span>
            </div>

            <div class="hc-stat">
                <strong>${drafts}</strong>
                <span>Rascunhos</span>
            </div>

            <div class="hc-stat">
                <strong>${totalWords.toLocaleString('pt-BR')}</strong>
                <span>Palavras</span>
            </div>
        `;
    }

    function drawChapters() {
        fields.innerHTML = workingChapters.length
            ? workingChapters.map((c, i) => chapterField(c, i)).join('')
            : `
                <div class="empty hc-empty">
                    <h3>Comece sua história!</h3>
                    <p>Adicione seu primeiro capítulo.</p>
                </div>
            `;

        updateStats();
    }

    function collectStory() {
        const fd = new FormData(form);

        const chapters = workingChapters.map(c => ({
            ...c,
            title: c.title || 'Capítulo sem título',
            text: c.text || '',
            status: c.status || 'draft'
        }));

        return {
            ...s,
            id: s.id || uid(),
            title: fd.get('title'),
            author: fd.get('author'),
            genre: fd.get('genre'),
            description: fd.get('description'),
            cover: uploadedCover,
            chapters,
            updated: Date.now()
        };
    }

    // Salva as alterações em sequência para evitar conflitos.
    function saveNow() {
        clearTimeout(saveTimer);

        if (!form.isConnected) return Promise.resolve();

        const obj = collectStory();

        if (!obj.title.trim()) {
            setSaveStatus('Digite o título para salvar a história.', 'error');
            return Promise.resolve();
        }

        setSaveStatus('Salvando alterações...', 'saving');

        pendingSave = true;

        saveQueue = saveQueue.then(async () => {
            if (!pendingSave) return;

            saving = true;
            const snapshot = obj;

            try {
                await saveStory(snapshot);

                Object.assign(s, snapshot);

                pendingSave = false;
                saving = false;

                // Atualiza a biblioteca sem fechar o editor.
                stories = await allStories();
                render();

                setSaveStatus(
                    'Salvo automaticamente às ' +
                    new Date().toLocaleTimeString('pt-BR'),
                    'saved'
                );

            } catch (error) {
                saving = false;
                console.error('Erro no salvamento:', error);

                setSaveStatus(
                    'Não foi possível salvar. Verifique o armazenamento.',
                    'error'
                );

                throw error;
            }
        });

        return saveQueue;
    }

    function scheduleSave() {
        clearTimeout(saveTimer);

        setSaveStatus('Alterações pendentes...', 'saving');

        saveTimer = setTimeout(() => {
            saveNow().catch(() => {});
        }, 800);
    }

    function addNewChapter() {
        workingChapters.push({
            id: uid(),
            title: '',
            text: '',
            status: 'draft',
            created: Date.now(),
            updated: Date.now()
        });

        drawChapters();
        scheduleSave();

        const cards = fields.querySelectorAll('.hc-chapter-card');

        cards[cards.length - 1]?.scrollIntoView({
            behavior: 'smooth',
            block: 'center'
        });

        const lastTitle = cards[cards.length - 1]
            ?.querySelector('[name=chapterTitle]');

        lastTitle?.focus();
    }

    // Criação de capítulos.
    $('addChapter').onclick = addNewChapter;
    $('addChapterBottom').onclick = addNewChapter;

    // Salvamento automático dos dados gerais e dos capítulos.
    form.addEventListener('input', e => {
        const card = e.target.closest('.hc-chapter-card');

        if (card) {
            const chapter = workingChapters.find(
                c => c.id === card.dataset.chapterId
            );

            if (chapter) {
                if (e.target.name === 'chapterTitle') {
                    chapter.title = e.target.value;
                }

                if (e.target.name === 'chapterText') {
                    chapter.text = e.target.value;

                    const words = chapter.text.trim()
                        ? chapter.text.trim().split(/\s+/u).length
                        : 0;

                    card.querySelector('.hc-live-words').textContent =
                        words + ' palavras';

                    card.querySelector('.hc-live-chars').textContent =
                        chapter.text.length + ' caracteres';

                    card.querySelector('.hc-chapter-words').textContent =
                        words + ' palavras';
                }

                chapter.updated = Date.now();
            }

            updateStats();
        }

        scheduleSave();
    });

    form.addEventListener('change', e => {
        const card = e.target.closest('.hc-chapter-card');

        if (card && e.target.name === 'chapterStatus') {
            const chapter = workingChapters.find(
                c => c.id === card.dataset.chapterId
            );

            if (chapter) {
                chapter.status = e.target.value;
                drawChapters();
            }
        }

        scheduleSave();
    });

    // Reordenação, duplicação e exclusão.
    fields.addEventListener('click', e => {
        const button = e.target.closest('[data-action]');
        if (!button) return;

        const card = button.closest('.hc-chapter-card');
        if (!card) return;

        const index = workingChapters.findIndex(
            c => c.id === card.dataset.chapterId
        );

        if (index < 0) return;

        const action = button.dataset.action;

        if (action === 'up' && index > 0) {
            [workingChapters[index - 1], workingChapters[index]] =
                [workingChapters[index], workingChapters[index - 1]];
        }

        if (action === 'down' && index < workingChapters.length - 1) {
            [workingChapters[index + 1], workingChapters[index]] =
                [workingChapters[index], workingChapters[index + 1]];
        }

        if (action === 'duplicate') {
            const original = workingChapters[index];

            const copy = {
                ...original,
                id: uid(),
                title: (original.title || 'Capítulo') + ' (cópia)',
                created: Date.now(),
                updated: Date.now()
            };

            workingChapters.splice(index + 1, 0, copy);
        }

        if (action === 'delete') {
            if (!confirm('Deseja excluir este capítulo?')) return;

            workingChapters.splice(index, 1);
        }

        drawChapters();
        scheduleSave();
    });

    drawChapters();

    // Capa da história.
    $('coverInput').onchange = async e => {
        const file = e.target.files[0];
        if (!file) return;

        try {
            uploadedCover = await fileData(file);
            $('coverPreview').src = uploadedCover;
            scheduleSave();
        } catch (error) {
            toast('Não foi possível carregar a capa.');
        }
    };

    // Salvar imediatamente.
    form.onsubmit = async e => {
        e.preventDefault();

        if (!form.reportValidity()) return;

        try {
            await saveNow();
            await refresh();
            show('library');
            toast('História e capítulos salvos!');
        } catch {
            toast('Erro ao salvar. Tente novamente.');
        }
    };

    // Antes de sair, tenta concluir o salvamento pendente.
    $('editBack').onclick = async () => {
        clearTimeout(saveTimer);

        try {
            await saveNow();
            show('home');
        } catch {
            if (confirm('Houve um erro ao salvar. Deseja sair mesmo assim?')) {
                show('home');
            }
        }
    };

    $('cancelEdit').onclick = async () => {
        clearTimeout(saveTimer);

        try {
            await saveNow();
            show('library');
        } catch {
            toast('Não foi possível confirmar o salvamento.');
        }
    };

    if (existing) {
        $('deleteStory').onclick = async () => {
            if (!confirm(
                'Excluir esta história e todos os seus capítulos?'
            )) return;

            clearTimeout(saveTimer);

            try {
                await saveQueue;
                await removeStory(s.id);
                await refresh();
                show('library');
                toast('História excluída.');
            } catch {
                toast('Não foi possível excluir a história.');
            }
        };
    }
}

// Campo individual de cada capítulo.

function chapterField(c, i) {
    return `
    <div class="chapter-field shelf" data-index="${i}">
        <label>
            Título do capítulo
            <input
                class="field"
                name="chapterTitle"
                value="${safe(c.title || '')}"
                placeholder="Capítulo ${i + 1}"
            >
        </label>

        <label style="display:block;margin-top:12px">
            Texto do capítulo
            <textarea
                name="chapterText"
                placeholder="Comece a escrever sua história..."
                style="width:100%;min-height:300px;resize:vertical"
            >${safe(c.text || '')}</textarea>
        </label>
    </div>`;
}

function fileData(f) {
    return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = rej;
        r.readAsDataURL(f);
    });
}

function openReader(id) {
    activeStory = stories.find(s => s.id === id);
    if (!activeStory) return;

    activeStory.chapters = activeStory.chapters || [];

    const chapters = activeStory.chapters;
    const published = chapters
        .map((chapter, index) => ({ chapter, index }))
        .filter(item => item.chapter.status !== 'draft');

    const available = published.length
        ? published
        : chapters.map((chapter, index) => ({ chapter, index }));

    const savedIndex = activeStory.progress || 0;

    activeChapter = available.some(item => item.index === savedIndex)
        ? savedIndex
        : (available[0]?.index ?? 0);

    reader();
}

function reader() {
    const s = activeStory;
    if (!s) return;

    const chapters = s.chapters || [];

    const published = chapters
        .map((chapter, index) => ({ chapter, index }))
        .filter(item => item.chapter.status !== 'draft');

    const available = published.length
        ? published
        : chapters.map((chapter, index) => ({ chapter, index }));

    const current = available.find(item => item.index === activeChapter);
    const c = current?.chapter;

    const position = available.findIndex(item => item.index === activeChapter);
    const hasChapters = available.length > 0;

    $('hero').classList.add('hidden');
    $('searchArea').classList.add('hidden');
    $('content').classList.add('hidden');
    $('editor').classList.add('hidden');
    $('shelfView').classList.add('hidden');
    $('reader').classList.remove('hidden');

    $('reader').innerHTML = `
        <div class="panel">

            <button class="back" id="readerBack">
                ← Minha biblioteca
            </button>

            <div class="reader-head">
                ${coverHTML(s, 'reader-cover')}

                <div>
                    <h1>${safe(s.title)}</h1>
                    <p class="muted">
                        ${safe(s.author || 'Autor desconhecido')}
                        · ${safe(s.genre || 'Sem gênero')}
                    </p>
                    <p class="muted">
                        ${available.length} capítulo(s)
                    </p>
                </div>
            </div>

            ${hasChapters ? `
                <div class="reader-controls">

                    <button id="prevChapter" ${position <= 0 ? 'disabled' : ''}>
                        ← Anterior
                    </button>

                    <select id="chapterSelect">
                        ${available.map(item => `
                            <option
                                value="${item.index}"
                                ${item.index === activeChapter ? 'selected' : ''}
                            >
                                ${safe(item.chapter.title || 'Capítulo ' + (item.index + 1))}
                            </option>
                        `).join('')}
                    </select>

                    <button id="nextChapter" ${position >= available.length - 1 ? 'disabled' : ''}>
                        Próximo →
                    </button>

                    <button id="editStory">Editar</button>
                </div>

                <div class="reader-title">
                    ${safe(c?.title || 'Capítulo')}
                </div>

                <article class="chapter-text">${safe(c?.text || '').replace(/\n/g, '<br>')}</article>

                <div class="reader-controls">
                    <button id="bookmark">☆ Salvar marcador</button>

                    <span class="muted" id="bookmarkInfo">
                        ${s.bookmark === activeChapter ? 'Marcador salvo neste capítulo.' : ''}
                    </span>
                </div>

                <section class="comments">
                    <h3>Comentários do capítulo</h3>

                    <div id="comments">
                        ${(s.comments || [])
                            .filter(x => x.chapter === activeChapter)
                            .map(x => `
                                <div class="comment">
                                    <b>${safe(x.name)}</b>
                                    <p>${safe(x.text)}</p>
                                </div>
                            `).join('') || '<p class="muted">Seja a primeira pessoa a comentar.</p>'}
                    </div>

                    <form id="commentForm">
                        <input
                            class="field"
                            name="name"
                            placeholder="Seu nome (opcional)"
                        >

                        <textarea
                            name="text"
                            placeholder="Escreva um comentário..."
                            required
                            style="width:100%;margin:8px 0;min-height:80px"
                        ></textarea>

                        <button class="primary">
                            Publicar comentário
                        </button>
                    </form>
                </section>
            ` : `
                <div class="shelf">
                    <h2>Esta história ainda não possui capítulos.</h2>
                    <p class="muted">
                        Adicione capítulos para começar a leitura.
                    </p>
                    <button class="primary" id="editStory">
                        Adicionar capítulos
                    </button>
                </div>
            `}

        </div>
    `;

    $('readerBack').onclick = () => show('library');

    if (!hasChapters) {
        $('editStory').onclick = () => editor(s);
        return;
    }

    $('chapterSelect').onchange = async e => {
        activeChapter = Number(e.target.value);
        await saveProgress();
        reader();
    };

    $('prevChapter').onclick = async () => {
        if (position > 0) {
            activeChapter = available[position - 1].index;
            await saveProgress();
            reader();
        }
    };

    $('nextChapter').onclick = async () => {
        if (position < available.length - 1) {
            activeChapter = available[position + 1].index;
            await saveProgress();
            reader();
        }
    };

    $('bookmark').onclick = async () => {
        s.bookmark = activeChapter;
        await saveStory(s);
        $('bookmarkInfo').textContent = 'Marcador salvo neste capítulo.';
        toast('Marcador salvo!');
    };

    $('editStory').onclick = () => editor(s);

    $('commentForm').onsubmit = async e => {
        e.preventDefault();

        const f = new FormData(e.target);
        const text = String(f.get('text') || '').trim();

        if (!text) return;

        s.comments = s.comments || [];

        s.comments.push({
            chapter: activeChapter,
            name: String(f.get('name') || '').trim() || 'Leitor(a)',
            text,
            date: Date.now()
        });

        await saveStory(s);
        reader();
        toast('Comentário salvo neste aparelho.');
    };
}

async function saveProgress() {
    if (!activeStory) return;

    activeStory.progress = activeChapter;

    await saveStory(activeStory);

    const index = stories.findIndex(s => s.id === activeStory.id);

    if (index !== -1) {
        stories[index] = activeStory;
    }

    await refresh();
}

function shelves() {
    const names = ['Quero ler', 'Lendo', 'Lidos'];

    $('shelfView').classList.remove('hidden');

    $('shelfView').innerHTML = `
        <div class="panel">
            <p class="eyebrow">ORGANIZE SUAS LEITURAS</p>
            <h2>Minhas estantes</h2>

            <p class="muted">
                Crie estantes e organize suas histórias do seu jeito.
            </p>

            <form id="shelfForm" class="reader-controls">
                <input
                    class="field"
                    name="name"
                    placeholder="Nome da nova estante"
                    required
                >

                <button class="primary">Criar estante</button>
            </form>

            <div id="shelvesList"></div>
        </div>
    `;

    let saved = JSON.parse(localStorage.getItem('hc-shelves') || '[]');

    function draw() {
        $('shelvesList').innerHTML = [...names, ...saved].map(n => `
            <div class="shelf">
                <b>${safe(n)}</b>

                <div class="muted">
                    ${
                        stories
                            .filter(s => (s.shelf || 'Quero ler') === n)
                            .map(s => safe(s.title))
                            .join(' · ') || 'Nenhuma história nesta estante.'
                    }
                </div>

                <div class="reader-controls">
                    <select data-shelf="${safe(n)}">
                        <option value="">Adicionar história...</option>

                        ${stories.map(s => `
                            <option value="${safe(s.id)}">
                                ${safe(s.title)}
                            </option>
                        `).join('')}
                    </select>
                </div>
            </div>
        `).join('');

        document.querySelectorAll('[data-shelf]').forEach(el => {
            el.onchange = async () => {
                const story = stories.find(s => s.id === el.value);
                if (!story) return;

                story.shelf = el.dataset.shelf;

                await saveStory(story);
                await refresh();
                draw();

                toast('História adicionada à estante!');
            };
        });
    }

    draw();

    $('shelfForm').onsubmit = e => {
        e.preventDefault();

        const input = new FormData(e.target);
        const name = String(input.get('name') || '').trim();

        if (!name) return;

        const exists = [...names, ...saved].some(
            n => n.toLowerCase() === name.toLowerCase()
        );

        if (exists) {
            toast('Essa estante já existe.');
            return;
        }

        saved.push(name);

        localStorage.setItem('hc-shelves', JSON.stringify(saved));

        draw();
        e.target.reset();

        toast('Nova estante criada!');
    };
}

async function refresh() {
    stories = await allStories();
    render();
}

async function backup() {
    const data = {
        app: 'História Contada',
        version: 1,
        exportedAt: new Date().toISOString(),
        stories,
        shelves: JSON.parse(localStorage.getItem('hc-shelves') || '[]')
    };

    const blob = new Blob(
        [JSON.stringify(data, null, 2)],
        { type: 'application/json' }
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = 'historia-contada-backup.json';

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    toast('Backup exportado. Guarde o arquivo em local seguro.');
}

async function restore(f) {
    try {
        const data = JSON.parse(await f.text());

        if (!Array.isArray(data.stories)) {
            throw Error('Backup inválido');
        }

        for (const s of data.stories) {
            await saveStory(s);
        }

        if (Array.isArray(data.shelves)) {
            localStorage.setItem(
                'hc-shelves',
                JSON.stringify(data.shelves)
            );
        }

        await refresh();
        toast('Backup restaurado!');

    } catch (error) {
        console.error(error);
        toast('Não foi possível ler esse backup.');
    }
}

$('themeBtn').onclick = () => {
    document.body.classList.toggle('dark');

    localStorage.setItem(
        'hc-dark',
        document.body.classList.contains('dark') ? '1' : '0'
    );
};

$('backupBtn').onclick = backup;

$('backupFile').onchange = e => {
    if (e.target.files[0]) {
        restore(e.target.files[0]);
        e.target.value = '';
    }
};

$('backupBtn').addEventListener('contextmenu', e => {
    e.preventDefault();
    $('backupFile').click();
});

$('homeBtn').onclick = () => show('home');
$('heroAdd').onclick = () => show('add');

document.querySelectorAll('.nav').forEach(n => {
    n.onclick = () => {
        if (n.dataset.view === 'add') {
            show('add');
        } else {
            show(n.dataset.view);
        }
    };
});

$('searchInput').oninput = render;
$('genreFilter').onchange = render;

if (localStorage.getItem('hc-dark') === '1') {
    document.body.classList.add('dark');
}

/* ==========================================
   HISTÓRIA CONTADA — SISTEMA DE CONTAS
   Cadastro, login e sessão local
========================================== */

const HC_USERS = 'hc-users';
const HC_SESSION = 'hc-session';

let hcCurrentUser = null;
let hcAuthMode = 'welcome';

/* ---------- DADOS DAS CONTAS ---------- */

function hcGetUsers() {
    try {
        const users = JSON.parse(localStorage.getItem(HC_USERS) || '[]');
        return Array.isArray(users) ? users : [];
    } catch {
        return [];
    }
}

function hcSaveUsers(users) {
    localStorage.setItem(HC_USERS, JSON.stringify(users));
}

function hcLoadSession() {
    try {
        const session = JSON.parse(localStorage.getItem(HC_SESSION) || 'null');

        if (!session || !session.id) return null;

        const user = hcGetUsers().find(u => u.id === session.id);

        if (!user) {
            localStorage.removeItem(HC_SESSION);
            return null;
        }

        return {
            id: user.id,
            username: user.username,
            email: user.email
        };
    } catch {
        localStorage.removeItem(HC_SESSION);
        return null;
    }
}

/* ---------- SENHA ---------- */

async function hcHashPassword(password) {
    if (!window.crypto?.subtle) {
        throw new Error('A autenticação exige HTTPS ou localhost.');
    }

    const hash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(password)
    );

    return Array.from(new Uint8Array(hash))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

/* ---------- ESTILOS ---------- */

function hcAuthStyles() {
    if ($('hcAuthStyles')) return;

    const style = document.createElement('style');
    style.id = 'hcAuthStyles';

    style.textContent = `
    :root {
        --hc-primary: #8052b8;
        --hc-primary-dark: #60358f;
        --hc-primary-light: #a77bd4;
        --hc-lavender: #eee5f8;
        --hc-lilac: #d9c5ef;
    }

    .hc-auth-overlay {
        position: fixed;
        inset: 0;
        z-index: 99999;
        background: rgba(28, 15, 40, .72);
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 18px;
        overflow-y: auto;
        font-family: Arial, sans-serif;
        box-sizing: border-box;
    }

    .hc-auth-modal {
        background: #fff;
        color: #352642;
        width: 100%;
        max-width: 780px;
        min-height: 440px;
        border-radius: 18px;
        overflow: hidden;
        display: grid;
        grid-template-columns: 1fr 1fr;
        position: relative;
        box-shadow: 0 18px 65px rgba(0,0,0,.3);
    }

    .hc-auth-left {
        padding: 38px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        min-width: 0;
    }

    .hc-auth-right {
        background: linear-gradient(145deg, #8052b8, #60358f);
        color: white;
        padding: 30px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        text-align: center;
    }

    .hc-auth-right p {
        color: #f2eafa;
    }

    .hc-auth-right .hc-illustration {
        font-size: 90px;
        margin-bottom: 15px;
    }

    .hc-auth-modal h2 {
        font-size: 25px;
        line-height: 1.35;
        margin: 0 0 18px;
    }

    .hc-auth-modal p {
        line-height: 1.5;
        color: #887b96;
    }

    .hc-auth-close {
        position: absolute;
        right: 15px;
        top: 12px;
        border: none;
        background: transparent;
        font-size: 27px;
        cursor: pointer;
        z-index: 2;
        color: #60358f;
    }

    .hc-auth-button {
        width: 100%;
        min-height: 45px;
        margin: 7px 0;
        border: 1px solid #d9c5ef;
        border-radius: 25px;
        background: white;
        color: #60358f;
        cursor: pointer;
        font-weight: bold;
        font-size: 14px;
        transition: .2s;
    }

    .hc-auth-button.primary {
        background: #8052b8;
        border-color: #8052b8;
        color: white;
    }

    .hc-auth-button:hover {
        opacity: .85;
        transform: translateY(-1px);
    }

    .hc-auth-field {
        width: 100%;
        box-sizing: border-box;
        height: 47px;
        padding: 12px;
        border: 1px solid #e6d9f1;
        border-radius: 8px;
        margin: 7px 0 14px;
        font-size: 15px;
        background: white;
        color: #352642;
        outline: none;
    }

    .hc-auth-field:focus {
        border-color: #8052b8;
        box-shadow: 0 0 0 3px rgba(128,82,184,.12);
    }

    .hc-auth-label {
        font-weight: bold;
        display: block;
        margin-top: 9px;
        color: #60358f;
    }

    .hc-auth-row {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 8px;
    }

    .hc-auth-link {
        color: #8052b8;
        cursor: pointer;
        text-decoration: underline;
        background: none;
        border: none;
        margin-top: 12px;
        padding: 5px;
    }

    .hc-auth-error {
        color: #c75c75;
        font-size: 13px;
        min-height: 20px;
        margin: 4px 0;
    }

    .hc-auth-form {
        max-height: 75vh;
        overflow-y: auto;
        padding-right: 8px;
    }

    .hc-account-button {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 1000;
        border: none;
        border-radius: 30px;
        padding: 12px 18px;
        background: #8052b8;
        color: white;
        cursor: pointer;
        font-weight: bold;
        box-shadow: 0 3px 15px rgba(60,30,90,.25);
    }

    .hc-account-button:hover {
        background: #60358f;
    }

    body.dark .hc-auth-modal {
        background: #292131;
        color: #fff;
    }

    body.dark .hc-auth-modal p {
        color: #c9bad8;
    }

    body.dark .hc-auth-field {
        background: #382e43;
        color: white;
        border-color: #59476b;
    }

    body.dark .hc-auth-label {
        color: #d9c5ef;
    }

    body.dark .hc-auth-button:not(.primary) {
        background: #382e43;
        color: white;
        border-color: #59476b;
    }

    @media(max-width:600px) {
        .hc-auth-modal {
            grid-template-columns: 1fr;
            max-width: 430px;
            min-height: auto;
        }

        .hc-auth-right {
            display: none;
        }

        .hc-auth-left {
            padding: 35px 22px;
        }

        .hc-auth-modal h2 {
            font-size: 22px;
        }

        .hc-account-button {
            right: 12px;
            bottom: 12px;
        }
    }
    `;

    document.head.appendChild(style);
}

/* ---------- JANELA DE AUTENTICAÇÃO ---------- */

function hcCreateAuthModal() {
    hcAuthStyles();

    if ($('hcAuthOverlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'hcAuthOverlay';
    overlay.className = 'hc-auth-overlay';
    overlay.style.display = 'none';

    overlay.innerHTML = `
        <div class="hc-auth-modal">

            <button class="hc-auth-close" id="hcAuthClose">
                ×
            </button>

            <div class="hc-auth-left" id="hcAuthContent"></div>

            <div class="hc-auth-right">
                <div class="hc-illustration">📖✨</div>

                <h2>Histórias que merecem ser contadas.</h2>

                <p>
                    Descubra novos mundos, acompanhe suas leituras
                    e construa sua própria biblioteca.
                </p>

                <p>♡ Sua próxima história começa aqui.</p>
            </div>

        </div>
    `;

    document.body.appendChild(overlay);

    $('hcAuthClose').onclick = hcCloseAuth;

    overlay.addEventListener('click', e => {
        if (e.target === overlay) hcCloseAuth();
    });

    hcRenderAuth();
}

function hcOpenAuth(mode = 'welcome') {
    hcCreateAuthModal();

    hcAuthMode = mode;
    hcRenderAuth();

    $('hcAuthOverlay').style.display = 'flex';
}

function hcCloseAuth() {
    const overlay = $('hcAuthOverlay');

    if (overlay) {
        overlay.style.display = 'none';
    }
}

/* ---------- TELAS ---------- */

function hcRenderAuth() {
    const content = $('hcAuthContent');
    if (!content) return;

    if (hcAuthMode === 'welcome') {
        content.innerHTML = `
            <h2>
                Crie sua conta para ter uma experiência completa
                no História Contada
            </h2>

            <p>
                Leia, descubra e organize suas histórias favoritas.
            </p>

            <button class="hc-auth-button primary" id="hcGoRegister">
                Criar conta com e-mail
            </button>

            <button class="hc-auth-button" id="hcGoLogin">
                Já tenho uma conta
            </button>

            <button class="hc-auth-button" id="hcContinue">
                Continuar sem conta
            </button>

            <p style="font-size:12px">
                Você também pode utilizar o aplicativo sem criar uma conta.
            </p>
        `;

        $('hcGoRegister').onclick = () => {
            hcAuthMode = 'register';
            hcRenderAuth();
        };

        $('hcGoLogin').onclick = () => {
            hcAuthMode = 'login';
            hcRenderAuth();
        };

        $('hcContinue').onclick = hcCloseAuth;
    }

    if (hcAuthMode === 'register') {
        content.innerHTML = `
            <button class="hc-auth-link" id="hcBack">
                ← Voltar às opções
            </button>

            <h2>Criar sua conta</h2>

            <form id="hcRegisterForm" class="hc-auth-form">

                <label class="hc-auth-label">E-mail</label>

                <input
                    class="hc-auth-field"
                    type="email"
                    name="email"
                    placeholder="Insira seu e-mail"
                    maxlength="254"
                    required
                >

                <label class="hc-auth-label">Nome de usuário</label>

                <input
                    class="hc-auth-field"
                    type="text"
                    name="username"
                    placeholder="Escolha seu nome de usuário"
                    minlength="3"
                    maxlength="24"
                    pattern="[A-Za-z0-9_]+"
                    title="Use apenas letras, números e underline."
                    required
                >

                <label class="hc-auth-label">Aniversário</label>

                <div class="hc-auth-row">

                    <select class="hc-auth-field" name="month" required>
                        <option value="">Mês</option>

                        ${Array.from({length:12},(_,i) =>
                            `<option value="${i+1}">${i+1}</option>`
                        ).join('')}
                    </select>

                    <select class="hc-auth-field" name="day" required>
                        <option value="">Dia</option>

                        ${Array.from({length:31},(_,i) =>
                            `<option value="${i+1}">${i+1}</option>`
                        ).join('')}
                    </select>

                    <select class="hc-auth-field" name="year" required>
                        <option value="">Ano</option>

                        ${Array.from({length:100},(_,i) => {
                            const y = new Date().getFullYear() - i;
                            return `<option value="${y}">${y}</option>`;
                        }).join('')}
                    </select>

                </div>

                <label class="hc-auth-label">Senha</label>

                <input
                    class="hc-auth-field"
                    type="password"
                    name="password"
                    placeholder="Crie uma senha"
                    minlength="8"
                    autocomplete="new-password"
                    required
                >

                <label class="hc-auth-label">Confirmar senha</label>

                <input
                    class="hc-auth-field"
                    type="password"
                    name="confirm"
                    placeholder="Digite novamente"
                    minlength="8"
                    autocomplete="new-password"
                    required
                >

                <div class="hc-auth-error" id="hcRegisterError"></div>

                <button class="hc-auth-button primary" type="submit">
                    Criar minha conta
                </button>

            </form>
        `;

        $('hcBack').onclick = () => {
            hcAuthMode = 'welcome';
            hcRenderAuth();
        };

        $('hcRegisterForm').onsubmit = hcRegister;
    }

    if (hcAuthMode === 'login') {
        content.innerHTML = `
            <button class="hc-auth-link" id="hcBack">
                ← Voltar
            </button>

            <h2>Bem-vindo de volta!</h2>

            <form id="hcLoginForm" class="hc-auth-form">

                <label class="hc-auth-label">E-mail</label>

                <input
                    class="hc-auth-field"
                    type="email"
                    name="email"
                    placeholder="Seu e-mail"
                    autocomplete="email"
                    required
                >

                <label class="hc-auth-label">Senha</label>

                <input
                    class="hc-auth-field"
                    type="password"
                    name="password"
                    placeholder="Sua senha"
                    autocomplete="current-password"
                    required
                >

                <div class="hc-auth-error" id="hcLoginError"></div>

                <button class="hc-auth-button primary" type="submit">
                    Entrar
                </button>

            </form>

            <button class="hc-auth-link" id="hcRegisterLink">
                Ainda não tem conta? Cadastre-se
            </button>
        `;

        $('hcBack').onclick = () => {
            hcAuthMode = 'welcome';
            hcRenderAuth();
        };

        $('hcRegisterLink').onclick = () => {
            hcAuthMode = 'register';
            hcRenderAuth();
        };

        $('hcLoginForm').onsubmit = hcLogin;
    }
}

/* ---------- CADASTRO ---------- */

async function hcRegister(e) {
    e.preventDefault();

    const fd = new FormData(e.target);

    const email = String(fd.get('email') || '').trim().toLowerCase();
    const username = String(fd.get('username') || '').trim();
    const month = Number(fd.get('month'));
    const day = Number(fd.get('day'));
    const year = Number(fd.get('year'));
    const password = String(fd.get('password') || '');
    const confirm = String(fd.get('confirm') || '');

    const error = $('hcRegisterError');
    error.textContent = '';

    const users = hcGetUsers();

    if (!email || !username) {
        error.textContent = 'Preencha todos os campos.';
        return;
    }

    if (users.some(u => u.email.toLowerCase() === email)) {
        error.textContent = 'Este e-mail já possui uma conta.';
        return;
    }

    if (users.some(
        u => u.username.toLowerCase() === username.toLowerCase()
    )) {
        error.textContent = 'Este nome de usuário já está em uso.';
        return;
    }

    if (password.length < 8) {
        error.textContent = 'A senha precisa ter pelo menos 8 caracteres.';
        return;
    }

    if (password !== confirm) {
        error.textContent = 'As senhas não correspondem.';
        return;
    }

    const birthday = new Date(year, month - 1, day);

    if (
        !month || !day || !year ||
        birthday.getFullYear() !== year ||
        birthday.getMonth() !== month - 1 ||
        birthday.getDate() !== day ||
        birthday > new Date()
    ) {
        error.textContent = 'Informe uma data de nascimento válida.';
        return;
    }

    try {
        const user = {
            id: uid(),
            email,
            username,
            birthday: `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`,
            passwordHash: await hcHashPassword(password),
            createdAt: Date.now()
        };

        users.push(user);
        hcSaveUsers(users);

        hcLoginUser(user);

        toast('Conta criada com sucesso!');

    } catch (err) {
        error.textContent = err.message ||
            'Não foi possível criar sua conta.';
    }
}

/* ---------- LOGIN ---------- */

async function hcLogin(e) {
    e.preventDefault();

    const fd = new FormData(e.target);

    const email = String(fd.get('email') || '').trim().toLowerCase();
    const password = String(fd.get('password') || '');

    const error = $('hcLoginError');
    error.textContent = '';

    try {
        const hash = await hcHashPassword(password);

        const user = hcGetUsers().find(
            u => u.email.toLowerCase() === email &&
                 u.passwordHash === hash
        );

        if (!user) {
            error.textContent = 'E-mail ou senha incorretos.';
            return;
        }

        hcLoginUser(user);

        toast('Login realizado com sucesso!');

    } catch (err) {
        error.textContent = err.message ||
            'Não foi possível entrar.';
    }
}

/* ---------- SESSÃO ---------- */

function hcLoginUser(user) {
    hcCurrentUser = {
        id: user.id,
        username: user.username,
        email: user.email
    };

    localStorage.setItem(
        HC_SESSION,
        JSON.stringify(hcCurrentUser)
    );

    localStorage.setItem('hc-auth-visited', '1');

    hcCloseAuth();
    hcUpdateAccountButton();
}

function hcLogout() {
    if (!confirm('Deseja realmente sair da sua conta?')) return;

    hcCurrentUser = null;

    localStorage.removeItem(HC_SESSION);

    hcUpdateAccountButton();
    hcOpenAuth('welcome');
}

/* ---------- BOTÃO DA CONTA ---------- */

function hcUpdateAccountButton() {
    let button = $('hcAccountButton');

    if (!button) {
        button = document.createElement('button');
        button.id = 'hcAccountButton';
        button.className = 'hc-account-button';

        document.body.appendChild(button);
    }

    if (hcCurrentUser) {
        button.textContent = '👤 ' + hcCurrentUser.username;

        button.onclick = () => {
            const leave = confirm(
                'Conta: ' + hcCurrentUser.username +
                '\nE-mail: ' + hcCurrentUser.email +
                '\n\nDeseja sair da sua conta?'
            );

            if (leave) hcLogout();
        };

    } else {
        button.textContent = '👤 Entrar';

        button.onclick = () => hcOpenAuth('welcome');
    }
}

/* ---------- INICIALIZAÇÃO ---------- */

function hcInitAuth() {
    hcCurrentUser = hcLoadSession();

    hcCreateAuthModal();
    hcUpdateAccountButton();

    if (!localStorage.getItem('hc-auth-visited')) {
        localStorage.setItem('hc-auth-visited', '1');
        hcOpenAuth('welcome');
    }
}

hcInitAuth();
