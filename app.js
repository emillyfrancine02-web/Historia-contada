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
    const text = c.text || '';

    const words = text.trim()
        ? text.trim().split(/\s+/u).length
        : 0;

    return `
    <div class="chapter-field hc-chapter-card"
        data-chapter-id="${safe(c.id)}">

        <div class="hc-chapter-top">

            <div>
                <span class="hc-chapter-number">
                    CAPÍTULO ${i + 1}
                </span>

                <span class="hc-chapter-words">
                    ${words} palavras
                </span>
            </div>

            <div class="hc-chapter-actions">
                <button type="button" data-action="up"
                    title="Mover para cima">↑</button>

                <button type="button" data-action="down"
                    title="Mover para baixo">↓</button>

                <button type="button" data-action="duplicate"
                    title="Duplicar capítulo">⧉</button>

                <button type="button" data-action="delete"
                    title="Excluir capítulo">✕</button>
            </div>

        </div>

        <label>
            Título do capítulo

            <input class="field" name="chapterTitle"
                value="${safe(c.title || '')}"
                placeholder="Digite o título do capítulo">
        </label>

        <label class="hc-status-label">
            Situação

            <select name="chapterStatus" class="field">
                <option value="draft"
                    ${c.status === 'draft' ? 'selected' : ''}>
                    Rascunho
                </option>

                <option value="published"
                    ${c.status === 'published' ? 'selected' : ''}>
                    Publicado
                </option>
            </select>
        </label>

        <label class="hc-text-label">
            Texto do capítulo

            <textarea
                name="chapterText"
                spellcheck="true"
                placeholder="Comece a escrever sua história..."
            >${safe(text)}</textarea>
        </label>

        <div class="hc-chapter-footer">
            <span class="hc-live-words">
                ${words} palavras
            </span>

            <span class="hc-live-chars">
                ${text.length} caracteres
            </span>
        </div>

    </div>`;
}
function chapterField(c,i){return `<div class="chapter-field shelf"><label>Título do capítulo<input class="field" name="chapterTitle" value="${safe(c.title||'')}"></label><label style="display:block;margin-top:8px">Texto<textarea name="chapterText">${safe(c.text||'')}</textarea></label></div>`}
function fileData(f){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f)})}
function openReader(id){activeStory=stories.find(s=>s.id===id);if(!activeStory)return;activeChapter=Math.min(activeStory.progress||0,Math.max(0,activeStory.chapters.length-1));reader()}
function reader(){const s=activeStory;if(!s)return;$('hero').classList.add('hidden');$('searchArea').classList.add('hidden');$('content').classList.add('hidden');$('editor').classList.add('hidden');$('shelfView').classList.add('hidden');$('reader').classList.remove('hidden');let c=s.chapters[activeChapter];$('reader').innerHTML=`<div class="panel"><button class="back" id="readerBack">← Minha biblioteca</button><div class="reader-head">${coverHTML(s,'reader-cover')}<div><h1>${safe(s.title)}</h1><p class="muted">${safe(s.author)} · ${safe(s.genre)}</p><p class="muted">${s.chapters.length} capítulo(s)</p></div></div><div class="reader-controls"><button id="prevChapter" ${activeChapter===0?'disabled':''}>← Anterior</button><select id="chapterSelect">${s.chapters.map((x,i)=>`<option value="${i}" ${i===activeChapter?'selected':''}>${safe(x.title||'Capítulo '+(i+1))}</option>`).join('')}</select><button id="nextChapter" ${activeChapter>=s.chapters.length-1?'disabled':''}>Próximo →</button><button id="editStory">Editar</button></div><div class="reader-title">${safe(c?.title||'Capítulo')}</div><article class="chapter-text">${safe(c?.text||'Esta história ainda não tem capítulos. Edite-a para adicionar o texto.').replace(/\\n/g,'<br>')}</article><div class="reader-controls"><button id="bookmark">☆ Salvar marcador</button><span class="muted" id="bookmarkInfo">${s.bookmark===activeChapter?'Marcador salvo neste capítulo.':''}</span></div><section class="comments"><h3>Comentários do capítulo</h3><div id="comments">${(s.comments||[]).filter(x=>x.chapter===activeChapter).map(x=>`<div class="comment"><b>${safe(x.name)}</b><p>${safe(x.text)}</p></div>`).join('')||'<p class="muted">Seja a primeira pessoa a comentar.</p>'}</div><form id="commentForm"><input class="field" name="name" placeholder="Seu nome (opcional)"><textarea name="text" placeholder="Escreva um comentário..." required style="width:100%;margin:8px 0;min-height:80px"></textarea><button class="primary">Publicar comentário</button></form></section></div>`;
$('readerBack').onclick=()=>show('library');$('chapterSelect').onchange=e=>{activeChapter=+e.target.value;saveProgress();reader()};$('prevChapter').onclick=()=>{activeChapter--;saveProgress();reader()};$('nextChapter').onclick=()=>{activeChapter++;saveProgress();reader()};$('bookmark').onclick=async()=>{s.bookmark=activeChapter;await saveStory(s);$('bookmarkInfo').textContent='Marcador salvo neste capítulo.'};$('editStory').onclick=()=>editor(s);$('commentForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);s.comments=s.comments||[];s.comments.push({chapter:activeChapter,name:f.get('name')||'Leitor(a)',text:f.get('text'),date:Date.now()});await saveStory(s);reader();toast('Comentário salvo neste aparelho.')}}
async function saveProgress(){activeStory.progress=activeChapter;await saveStory(activeStory);await refresh()}
function shelves(){const names=['Quero ler','Lendo','Lidos'];$('shelfView').classList.remove('hidden');$('shelfView').innerHTML=`<div class="panel"><p class="eyebrow">ORGANIZE SUAS LEITURAS</p><h2>Minhas estantes</h2><p class="muted">Crie estantes e organize suas histórias do seu jeito.</p><form id="shelfForm" class="reader-controls"><input class="field" name="name" placeholder="Nome da nova estante" required><button class="primary">Criar estante</button></form><div id="shelvesList"></div></div>`;let saved=JSON.parse(localStorage.getItem('hc-shelves')||'[]');function draw(){$('shelvesList').innerHTML=[...names,...saved].map(n=>`<div class="shelf"><b>${safe(n)}</b><div class="muted">${stories.filter(s=>(s.shelf||'Quero ler')===n).map(s=>safe(s.title)).join(' · ')||'Nenhuma história nesta estante.'}</div><div class="reader-controls"><select data-shelf="${safe(n)}"><option value="">Adicionar história...</option>${stories.map(s=>`<option value="${s.id}">${safe(s.title)}</option>`).join('')}</select></div></div>`).join('');document.querySelectorAll('[data-shelf]').forEach(el=>el.onchange=async()=>{let s=stories.find(x=>x.id===el.value);if(s){s.shelf=el.dataset.shelf;await saveStory(s);await refresh();draw()}})}draw();$('shelfForm').onsubmit=e=>{e.preventDefault();let n=new FormData(e.target).get('name').trim();if(n&&!names.includes(n)&&!saved.includes(n)){saved.push(n);localStorage.setItem('hc-shelves',JSON.stringify(saved));draw();e.target.reset()}}}
async function refresh(){stories=await allStories();render()}
async function backup(){const data={app:'História contada',version:1,exportedAt:new Date().toISOString(),stories,shelves:JSON.parse(localStorage.getItem('hc-shelves')||'[]')};const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='historia-contada-backup.json';a.click();URL.revokeObjectURL(a.href);toast('Backup exportado. Guarde o arquivo em local seguro.')}
async function restore(f){try{const data=JSON.parse(await f.text());if(!Array.isArray(data.stories))throw Error();for(const s of data.stories)await saveStory(s);if(data.shelves)localStorage.setItem('hc-shelves',JSON.stringify(data.shelves));await refresh();toast('Backup restaurado!')}catch{toast('Não foi possível ler esse backup.')}} 
$('themeBtn').onclick=()=>{document.body.classList.toggle('dark');localStorage.setItem('hc-dark',document.body.classList.contains('dark')?'1':'0')};
$('backupBtn').onclick=backup;$('backupFile').onchange=e=>e.target.files[0]&&restore(e.target.files[0]);
$('backupBtn').addEventListener('contextmenu',e=>{e.preventDefault();$('backupFile').click()});
$('homeBtn').onclick=()=>show('home');$('heroAdd').onclick=()=>show('add');
document.querySelectorAll('.nav').forEach(n=>n.onclick=()=>{if(n.dataset.view==='add')show('add');else show(n.dataset.view)});
$('searchInput').oninput=render;$('genreFilter').onchange=render;
if(localStorage.getItem('hc-dark')==='1')document.body.classList.add('dark');
openDB().then(refresh).catch(()=>toast('Seu navegador não conseguiu abrir o armazenamento local.'));
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));

/* ==========================================
   HISTÓRIA CONTADA — SISTEMA DE CONTAS
   Primeira versão: cadastro e login local
========================================== */

const HC_USERS = 'hc-users';
const HC_SESSION = 'hc-session';

let hcCurrentUser = JSON.parse(localStorage.getItem(HC_SESSION) || 'null');
let hcAuthMode = 'welcome';

function hcGetUsers() {
    try {
        return JSON.parse(localStorage.getItem(HC_USERS) || '[]');
    } catch {
        return [];
    }
}

function hcSaveUsers(users) {
    localStorage.setItem(HC_USERS, JSON.stringify(users));
}

function hcHashPassword(password) {
    if (!crypto.subtle) {
        throw new Error('A autenticação exige HTTPS ou localhost.');
    }

    return crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(password)
    ).then(hash =>
        Array.from(new Uint8Array(hash))
            .map(b => b.toString(16).padStart(2, '0'))
            .join('')
    );
}

function hcAuthStyles() {
    if ($('hcAuthStyles')) return;

    const style = document.createElement('style');
    style.id = 'hcAuthStyles';

    style.textContent = `
    .hc-auth-overlay {
        position: fixed;
        inset: 0;
        z-index: 99999;
        background: rgba(0,0,0,.62);
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 18px;
        overflow-y: auto;
        font-family: Arial, sans-serif;
    }

    .hc-auth-modal {
        background: #fff;
        color: #252525;
        width: 100%;
        max-width: 760px;
        min-height: 420px;
        border-radius: 12px;
        overflow: hidden;
        display: grid;
        grid-template-columns: 1fr 1fr;
        position: relative;
        box-shadow: 0 15px 60px rgba(0,0,0,.25);
    }

    .hc-auth-left {
        padding: 35px;
        display: flex;
        flex-direction: column;
        justify-content: center;
    }

    .hc-auth-right {
        background: #fff0dc;
        padding: 30px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        text-align: center;
    }

    .hc-auth-right .hc-illustration {
        font-size: 90px;
        margin-bottom: 15px;
    }

    .hc-auth-modal h2 {
        font-size: 24px;
        line-height: 1.3;
        margin: 0 0 22px;
    }

    .hc-auth-modal p {
        line-height: 1.5;
        color: #666;
    }

    .hc-auth-close {
        position: absolute;
        right: 15px;
        top: 12px;
        border: none;
        background: transparent;
        font-size: 25px;
        cursor: pointer;
        z-index: 2;
    }

    .hc-auth-button {
        width: 100%;
        min-height: 43px;
        margin: 6px 0;
        border: 1px solid #333;
        border-radius: 24px;
        background: white;
        color: #222;
        cursor: pointer;
        font-weight: bold;
        font-size: 14px;
    }

    .hc-auth-button.primary {
        background: #ff7043;
        border-color: #ff7043;
        color: white;
    }

    .hc-auth-button:hover {
        opacity: .85;
    }

    .hc-auth-field {
        width: 100%;
        box-sizing: border-box;
        height: 48px;
        padding: 12px;
        border: 1px solid #ccc;
        border-radius: 5px;
        margin: 7px 0 16px;
        font-size: 15px;
        background: white;
        color: #222;
    }

    .hc-auth-label {
        font-weight: bold;
        display: block;
        margin-top: 10px;
    }

    .hc-auth-row {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 8px;
    }

    .hc-auth-link {
        color: #e65e3d;
        cursor: pointer;
        text-decoration: underline;
        background: none;
        border: none;
        margin-top: 12px;
    }

    .hc-auth-error {
        color: #c62828;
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
        background: #ff7043;
        color: white;
        cursor: pointer;
        font-weight: bold;
        box-shadow: 0 3px 12px #0002;
    }

    @media(max-width:600px) {
        .hc-auth-modal {
            grid-template-columns: 1fr;
            max-width: 430px;
        }

        .hc-auth-right {
            display: none;
        }

        .hc-auth-left {
            padding: 28px 22px;
        }
    }

    body.dark .hc-auth-modal {
        background: #252525;
        color: #fff;
    }

    body.dark .hc-auth-field {
        background: #333;
        color: white;
        border-color: #555;
    }

    body.dark .hc-auth-button:not(.primary) {
        background: #333;
        color: white;
        border-color: #777;
    }
    `;

    document.head.appendChild(style);
}

function hcCreateAuthModal() {
    hcAuthStyles();

    if ($('hcAuthOverlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'hcAuthOverlay';
    overlay.className = 'hc-auth-overlay';
    overlay.style.display = 'none';

    overlay.innerHTML = `
    <div class="hc-auth-modal">
        <button class="hc-auth-close" id="hcAuthClose">×</button>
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
    </div>`;

    document.body.appendChild(overlay);

    $('hcAuthClose').onclick = hcCloseAuth;
    hcRenderAuth();
}

function hcOpenAuth(mode = 'welcome') {
    hcCreateAuthModal();
    hcAuthMode = mode;
    hcRenderAuth();
    $('hcAuthOverlay').style.display = 'flex';
}

function hcCloseAuth() {
    $('hcAuthOverlay').style.display = 'none';
}

function hcRenderAuth() {
    const content = $('hcAuthContent');

    if (hcAuthMode === 'welcome') {
        content.innerHTML = `
            <h2>Crie sua conta para ter uma experiência completa no História Contada</h2>
            <p>Leia, descubra e organize suas histórias favoritas.</p>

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
                Ao continuar, você poderá acessar sua biblioteca local.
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
            <button class="hc-auth-link" id="hcBack">← Voltar às opções</button>
            <h2>Criar sua conta</h2>

            <form id="hcRegisterForm" class="hc-auth-form">

                <label class="hc-auth-label">E-mail</label>
                <input class="hc-auth-field" type="email"
                    name="email" placeholder="Insira o E-mail" required>

                <label class="hc-auth-label">Nome de usuário</label>
                <input class="hc-auth-field" type="text"
                    name="username" placeholder="Insira o nome de usuário"
                    minlength="3" maxlength="24" required>

                <label class="hc-auth-label">Aniversário</label>
                <div class="hc-auth-row">
                    <select class="hc-auth-field" name="month" required>
                        <option value="">Mês</option>
                        ${Array.from({length:12},(_,i)=>
                            `<option value="${i+1}">${i+1}</option>`
                        ).join('')}
                    </select>

                    <select class="hc-auth-field" name="day" required>
                        <option value="">Dia</option>
                        ${Array.from({length:31},(_,i)=>
                            `<option value="${i+1}">${i+1}</option>`
                        ).join('')}
                    </select>

                    <select class="hc-auth-field" name="year" required>
                        <option value="">Ano</option>
                        ${Array.from({length:100},(_,i)=>{
                            const y = new Date().getFullYear()-i;
                            return `<option value="${y}">${y}</option>`;
                        }).join('')}
                    </select>
                </div>

                <label class="hc-auth-label">Senha</label>
                <input class="hc-auth-field" type="password"
                    name="password" placeholder="Crie uma senha"
                    minlength="8" required>

                <label class="hc-auth-label">Confirmar senha</label>
                <input class="hc-auth-field" type="password"
                    name="confirm" placeholder="Digite novamente"
                    minlength="8" required>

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
            <button class="hc-auth-link" id="hcBack">← Voltar</button>
            <h2>Bem-vindo de volta!</h2>

            <form id="hcLoginForm" class="hc-auth-form">
                <label class="hc-auth-label">E-mail</label>
                <input class="hc-auth-field" type="email"
                    name="email" placeholder="Seu e-mail" required>

                <label class="hc-auth-label">Senha</label>
                <input class="hc-auth-field" type="password"
                    name="password" placeholder="Sua senha" required>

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

async function hcRegister(e) {
    e.preventDefault();

    const fd = new FormData(e.target);

    const email = fd.get('email').trim().toLowerCase();
    const username = fd.get('username').trim();
    const month = Number(fd.get('month'));
    const day = Number(fd.get('day'));
    const year = Number(fd.get('year'));
    const password = fd.get('password');
    const confirm = fd.get('confirm');

    const error = $('hcRegisterError');
    error.textContent = '';

    const users = hcGetUsers();

    if (users.some(u => u.email === email)) {
        error.textContent = 'Este e-mail já possui uma conta.';
        return;
    }

    if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
        error.textContent = 'Este nome de usuário já está em uso.';
        return;
    }

    if (password !== confirm) {
        error.textContent = 'As senhas não correspondem.';
        return;
    }

    const birthday = new Date(year, month - 1, day);

    if (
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
        error.textContent = err.message || 'Não foi possível criar a conta.';
    }
}

async function hcLogin(e) {
    e.preventDefault();

    const fd = new FormData(e.target);
    const email = fd.get('email').trim().toLowerCase();
    const password = fd.get('password');

    const error = $('hcLoginError');

    try {
        const hash = await hcHashPassword(password);
        const user = hcGetUsers().find(
            u => u.email === email && u.passwordHash === hash
        );

        if (!user) {
            error.textContent = 'E-mail ou senha incorretos.';
            return;
        }

        hcLoginUser(user);
        toast('Login realizado com sucesso!');
    } catch (err) {
        error.textContent = err.message || 'Não foi possível entrar.';
    }
}

function hcLoginUser(user) {
    hcCurrentUser = {
        id: user.id,
        username: user.username,
        email: user.email
    };

    localStorage.setItem(HC_SESSION, JSON.stringify(hcCurrentUser));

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
            if (confirm(
                'Conta: ' + hcCurrentUser.username +
                '\\nE-mail: ' + hcCurrentUser.email +
                '\\n\\nDeseja sair?'
            )) hcLogout();
        };
    } else {
        button.textContent = '👤 Entrar';
        button.onclick = () => hcOpenAuth('welcome');
    }
}

function hcInitAuth() {
    hcCreateAuthModal();
    hcUpdateAccountButton();

    // Mostra a tela inicial de cadastro somente no primeiro acesso.
    if (!localStorage.getItem('hc-auth-visited')) {
        localStorage.setItem('hc-auth-visited', '1');
        hcOpenAuth('welcome');
    }
}

// Inicializa depois que o restante do aplicativo foi carregado.
hcInitAuth();

