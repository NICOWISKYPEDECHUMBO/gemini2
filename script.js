// Configuração para PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.11.338/pdf.worker.min.js`;

// Mapeamento dos elementos do DOM
const pdfInput = document.getElementById('pdf-input');
const statusDiv = document.getElementById('status');
const listaArquivosUl = document.getElementById('lista-arquivos');
const filtroArquivosInput = document.getElementById('filtro-arquivos');
const nomeArquivoAtivoDiv = document.getElementById('nome-arquivo-ativo');
const textoExtraidoDiv = document.getElementById('texto-extraido');
const tabelaDados = document.getElementById('tabela-dados');
const btnCopiarTabela = document.getElementById('btn-copiar-tabela');
const btnLimparTabela = document.getElementById('btn-limpar-tabela');
const btnAddLinha = document.getElementById('btn-add-linha');
const btnAddColuna = document.getElementById('btn-add-coluna');


let arquivosProcessados = {}; // Armazena o estado e o texto de cada arquivo

// --- 1. LÓGICA DE UPLOAD E PROCESSAMENTO OCR ---

pdfInput.addEventListener('change', async (event) => {
    const files = event.target.files;
    if (files.length === 0) return;
    if (files.length > 50) {
        alert("Você pode carregar no máximo 50 arquivos por vez.");
        return;
    }

    statusDiv.textContent = `Carregando ${files.length} arquivo(s)...`;
    listaArquivosUl.innerHTML = ''; // Limpa a lista anterior
    arquivosProcessados = {}; // Limpa dados anteriores

    for (const file of files) {
        const fileId = `file-${Date.now()}-${Math.random()}`;
        arquivosProcessados[fileId] = {
            nome: file.name,
            texto: '',
            status: 'processando'
        };
        adicionarArquivoNaLista(fileId);
        
        // Inicia o processo de OCR sem bloquear o loop principal
        processarArquivoPDF(file, fileId);
    }
    statusDiv.textContent = `Processamento iniciado para ${files.length} arquivo(s).`;
});

async function processarArquivoPDF(file, fileId) {
    try {
        const fileReader = new FileReader();
        
        fileReader.onload = async (e) => {
            const typedarray = new Uint8Array(e.target.result);
            const pdf = await pdfjsLib.getDocument(typedarray).promise;
            let textoCompleto = '';
            
            for (let i = 1; i <= pdf.numPages; i++) {
                atualizarStatusArquivo(fileId, `Processando pág. ${i}/${pdf.numPages}`);
                
                const page = await pdf.getPage(i);
                
                // ================================================================
                // MUDANÇA PARA MELHORAR PRECISÃO DO OCR
                // Aumentamos a escala de 2.0 para 3.0. 
                // Isso cria uma imagem de maior resolução para o Tesseract ler.
                // AVISO: Isso vai consumir MAIS MEMÓRIA e ser MAIS LENTO.
                // ================================================================
                const viewport = page.getViewport({ scale: 3.0 }); 
                
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                
                await page.render({ canvasContext: context, viewport: viewport }).promise;
                
                // Usar Tesseract.js na imagem do canvas
                const { data: { text } } = await Tesseract.recognize(canvas, 'por', { // 'por' para português
                    logger: m => console.log(m) // Opcional: ver progresso no console
                });
                textoCompleto += text + '\n\n';
            }
            
            arquivosProcessados[fileId].texto = textoCompleto;
            arquivosProcessados[fileId].status = 'concluido';
            atualizarStatusArquivo(fileId, 'Concluído', true);
        };
        
        fileReader.readAsArrayBuffer(file);

    } catch (error) {
        console.error(`Erro ao processar ${file.name}:`, error);
        arquivosProcessados[fileId].status = 'erro';
        atualizarStatusArquivo(fileId, 'Erro', false);
    }
}


// --- 2. GERENCIAMENTO DA INTERFACE (UI) ---

function adicionarArquivoNaLista(fileId) {
    const arquivo = arquivosProcessados[fileId];
    const li = document.createElement('li');
    li.dataset.fileId = fileId;
    li.innerHTML = `
        <span>${arquivo.nome}</span>
        <span class="status-ocr processando">Pendente</span>
    `;
    li.addEventListener('click', () => exibirTextoDoArquivo(fileId));
    listaArquivosUl.appendChild(li);
}

function atualizarStatusArquivo(fileId, mensagem, concluido = false) {
    const li = listaArquivosUl.querySelector(`[data-file-id="${fileId}"]`);
    if (!li) return;
    
    const statusSpan = li.querySelector('.status-ocr');
    statusSpan.textContent = mensagem;

    if (concluido) {
        statusSpan.classList.remove('processando');
        statusSpan.classList.add('concluido');
    } else if (arquivosProcessados[fileId].status === 'erro') {
        statusSpan.classList.remove('processando');
        statusSpan.classList.add('erro');
        statusSpan.classList.add('erro'); // Correção: Adiciona classe de erro
    }
}


function exibirTextoDoArquivo(fileId) {
    const arquivo = arquivosProcessados[fileId];
    
    // Remove a classe 'active' de todos os outros itens
    document.querySelectorAll('#lista-arquivos li').forEach(item => item.classList.remove('active'));
    // Adiciona a classe 'active' ao item clicado
    listaArquivosUl.querySelector(`[data-file-id="${fileId}"]`).classList.add('active');
    
    nomeArquivoAtivoDiv.textContent = arquivo.nome;
    if (arquivo.status === 'concluido') {
        textoExtraidoDiv.innerHTML = `<p>${arquivo.texto.replace(/\n/g, '<br>')}</p>`;
    } else if (arquivo.status === 'processando') {
        textoExtraidoDiv.innerHTML = `<p class="placeholder">O arquivo ainda está sendo processado...</p>`;
    } else {
        textoExtraidoDiv.innerHTML = `<p class="placeholder">Ocorreu um erro ao processar este arquivo.</p>`;
    }
}

filtroArquivosInput.addEventListener('keyup', () => {
    const filtro = filtroArquivosInput.value.toLowerCase();
    document.querySelectorAll('#lista-arquivos li').forEach(li => {
        const nomeArquivo = li.querySelector('span').textContent.toLowerCase();
        if (nomeArquivo.includes(filtro)) {
            li.style.display = 'flex';
        } else {
            li.style.display = 'none';
        }
    });
});


// --- 3. LÓGICA DA TABELA INTERATIVA ---

let textoSelecionado = '';

// Captura o texto selecionado na área de extração
textoExtraidoDiv.addEventListener('mouseup', () => {
    const selecao = window.getSelection().toString().trim();
    if (selecao) {
        textoSelecionado = selecao;
    }
});

// Permite colar o texto selecionado ao clicar em uma célula da tabela
tabelaDados.addEventListener('click', (event) => {
    const cell = event.target;
    if (cell.tagName === 'TD' && cell.isContentEditable && textoSelecionado) {
        cell.textContent = textoSelecionado;
        textoSelecionado = ''; // Reseta a seleção para evitar colar novamente por acidente
        window.getSelection().removeAllRanges(); // Limpa a seleção visual
    }
});

btnLimparTabela.addEventListener('click', () => {
    if (confirm("Tem certeza que deseja limpar todos os dados da tabela?")) {
        tabelaDados.querySelectorAll('td').forEach(cell => {
            cell.textContent = '';
        });
    }
});

btnCopiarTabela.addEventListener('click', () => {
    let csvContent = '';
    const rows = tabelaDados.querySelectorAll('tr');
    
    rows.forEach(row => {
        const cols = row.querySelectorAll('th, td');
        const rowData = Array.from(cols).map(col => `"${col.textContent.replace(/"/g, '""')}"`).join(',');
        csvContent += rowData + '\r\n';
    });

    // Copia para a área de transferência
    navigator.clipboard.writeText(csvContent).then(() => {
        alert("Tabela copiada para a área de transferência no formato CSV!");
    }).catch(err => {
        console.error('Erro ao copiar: ', err);
        alert("Falha ao copiar a tabela.");
    });
});

// ================================================================
// NOVAS FUNÇÕES - TABELA DINÂMICA
// ================================================================

btnAddLinha.addEventListener('click', () => {
    const tbody = tabelaDados.querySelector('tbody');
    const novaLinha = tbody.insertRow(); // Adiciona uma nova <tr> no final do <tbody>
    
    // Pega o número de colunas do cabeçalho
    const numColunas = tabelaDados.querySelector('thead tr').childElementCount;
    
    // Adiciona o número correto de células à nova linha
    for(let i = 0; i < numColunas; i++) {
        const novaCelula = novaLinha.insertCell();
        novaCelula.contentEditable = "true";
    }
});

btnAddColuna.addEventListener('click', () => {
    // Adiciona a coluna ao cabeçalho (thead)
    const theadRow = tabelaDados.querySelector('thead tr');
    const novoTh = document.createElement('th');
    novoTh.contentEditable = "true";
    novoTh.textContent = "Nova Coluna";
    theadRow.appendChild(novoTh);
    
    // Adiciona a célula correspondente a cada linha do corpo (tbody)
    const tbodyRows = tabelaDados.querySelectorAll('tbody tr');
    tbodyRows.forEach(row => {
        const novaTd = document.createElement('td');
        novaTd.contentEditable = "true";
        row.appendChild(novaTd);
    });
});