const fs = require('fs');
const fsp = require('fs').promises;
const path = require('path');

function calcularTamanhoArquivosIndices() {
    const diretorio = './indexes';
    const resultados = [];

    try {
        // Listar todos os arquivos .txt no diretório
        const arquivos = fs.readdirSync(diretorio)
            .filter(arquivo => arquivo.endsWith('.txt'));

        

        // Processar cada arquivo .txt
        arquivos.forEach(arquivo => {
            const caminhoArquivo = path.join(diretorio, arquivo);
            const conteudo = fs.readFileSync(caminhoArquivo, 'utf8');
            const linhas = conteudo.split('\n');
            
            let totalTamanho = 0;
            let quantidadeArquivos = 0;
            let timestamp = null;

            // Processar cada linha do arquivo
            linhas.forEach((linha, index) => {
                if (linha.trim() === '') return; // Ignorar linhas vazias
                
                if (index === 0) {
                    // Primeira linha é o timestamp
                    timestamp = linha.trim();
                } else {
                    // Demais linhas são registros de arquivos
                    const partes = linha.split('|');
                    if (partes.length >= 4) {
                        const tamanho = parseInt(partes[2]);
                        if (!isNaN(tamanho)) {
                            totalTamanho += tamanho;
                            quantidadeArquivos++;
                        }
                    }
                }
            });

            resultados.push({
                arquivo: arquivo,
                timestamp: timestamp,
                quantidadeArquivos: quantidadeArquivos,
                totalTamanho: totalTamanho,
                totalTamanhoMB: (totalTamanho / (1024 * 1024)).toFixed(2)
            });
        });

        // Exibir resultados
        
        resultados.forEach(resultado => {
            
            
            
            
        });

        // Calcular totais gerais
        const totalGeralArquivos = resultados.reduce((sum, r) => sum + r.quantidadeArquivos, 0);
        const totalGeralTamanho = resultados.reduce((sum, r) => sum + r.totalTamanho, 0);
        const totalGeralTamanhoMB = (totalGeralTamanho / (1024 * 1024)).toFixed(2);

        
        
        

        return resultados;

    } catch (error) {
        console.error('Erro ao processar os arquivos:', error.message);
        return [];
    }
}

// Versão assíncrona (recomendada para produção)
async function calcularTamanhoArquivosIndicesAsync() {
    const fs = require('fs').promises;
    const path = require('path');

    const diretorio = './indexes';
    const resultados = [];

    try {
        // Listar todos os arquivos .txt no diretório
        const arquivos = (await fs.readdir(diretorio))
            .filter(arquivo => arquivo.endsWith('.txt'));

        

        // Processar cada arquivo .txt
        for (const arquivo of arquivos) {
            const caminhoArquivo = path.join(diretorio, arquivo);
            const conteudo = await fs.readFile(caminhoArquivo, 'utf8');
            const linhas = conteudo.split('\n');
            
            let totalTamanho = 0;
            let quantidadeArquivos = 0;
            let timestamp = null;

            // Processar cada linha do arquivo
            linhas.forEach((linha, index) => {
                if (linha.trim() === '') return; // Ignorar linhas vazias
                
                if (index === 0) {
                    // Primeira linha é o timestamp
                    timestamp = linha.trim();
                } else {
                    // Demais linhas são registros de arquivos
                    const partes = linha.split('|');
                    if (partes.length >= 4) {
                        const tamanho = parseInt(partes[2]);
                        if (!isNaN(tamanho)) {
                            totalTamanho += tamanho;
                            quantidadeArquivos++;
                        }
                    }
                }
            });

            resultados.push({
                arquivo: arquivo,
                timestamp: timestamp,
                quantidadeArquivos: quantidadeArquivos,
                totalTamanho: totalTamanho,
                totalTamanhoMB: (totalTamanho / (1024 * 1024)).toFixed(2)
            });
        }

        return resultados;

    } catch (error) {
        console.error('Erro ao processar os arquivos:', error.message);
        return [];
    }
}



async function recalibrarStorage() {
    const diretorioIndexes = './indexes';
    const diretorioStorage = './storage';
    const arquivoAusentes = './ausentes.txt';
    
    console.log('Iniciando recalibração do storage...\n');

    try {
        // Ler todos os arquivos de índice
        const arquivosIndice = (await fsp.readdir(diretorioIndexes))
            .filter(arquivo => arquivo.endsWith('.txt'));

        console.log(`Encontrados ${arquivosIndice.length} arquivos de índice`);

        const todosArquivosIndex = new Map(); // Map: hashArquivo -> { pastaIndex, tamanho, linhaCompleta }
        const arquivosParaRemover = [];
        const arquivosAusentes = [];

        // Processar cada arquivo de índice
        for (const arquivoIndice of arquivosIndice) {
            const caminhoIndice = path.join(diretorioIndexes, arquivoIndice);
            const nomePastaIndex = arquivoIndice.replace('.txt', '');
            const conteudo = await fsp.readFile(caminhoIndice, 'utf8');
            const linhas = conteudo.split('\n');

            let linhasAtualizadas = [];
            let arquivoModificado = false;

            for (let i = 0; i < linhas.length; i++) {
                const linha = linhas[i].trim();
                if (linha === '') continue;

                if (i === 0) {
                    // Primeira linha (timestamp) - sempre mantém
                    linhasAtualizadas.push(linha);
                    continue;
                }

                // Processar linha de arquivo
                const partes = linha.split('|');
                if (partes.length >= 4) {
                    const hashArquivo = partes[0];
                    const tamanho = partes[2];
                    const caminhoStorage = path.join(diretorioStorage, nomePastaIndex, hashArquivo);

                    try {
                        // Verificar se o arquivo existe no storage
                        await fsp.access(caminhoStorage);
                        
                        // Arquivo existe, adicionar ao mapa e manter no índice
                        todosArquivosIndex.set(hashArquivo, {
                            pastaIndex: nomePastaIndex,
                            tamanho: tamanho,
                            linhaCompleta: linha
                        });
                        linhasAtualizadas.push(linha);
                        
                    } catch (error) {
                        // Arquivo não existe no storage
                        console.log(`❌ Arquivo ausente: ${hashArquivo} (índice: ${arquivoIndice})`);
                        arquivosAusentes.push({
                            hash: hashArquivo,
                            indice: arquivoIndice,
                            linha: linha
                        });
                        arquivoModificado = true; // Marcar que precisamos atualizar este índice
                    }
                } else {
                    // Manter linhas malformadas (por precaução)
                    linhasAtualizadas.push(linha);
                }
            }

            // Se o arquivo foi modificado (teve linhas removidas), salvar versão atualizada
            if (arquivoModificado) {
                const novoConteudo = linhasAtualizadas.join('\n');
                await fsp.writeFile(caminhoIndice, novoConteudo, 'utf8');
                console.log(`📝 Índice atualizado: ${arquivoIndice} (removidos ${linhas.length - linhasAtualizadas.length} registros ausentes)`);
            }
        }

        console.log(`\n✅ Processamento de índices concluído.`);
        console.log(`📊 Total de arquivos indexados: ${todosArquivosIndex.size}`);
        console.log(`❌ Arquivos ausentes no storage: ${arquivosAusentes.length}`);

        // Agora verificar arquivos órfãos no storage
        console.log('\n🔍 Verificando arquivos órfãos no storage...');

        const pastasStorage = (await fsp.readdir(diretorioStorage))
            .filter(nome => {
                // Verificar se é diretório e se corresponde a um índice
                const caminhoPasta = path.join(diretorioStorage, nome);
                return fsp.stat(caminhoPasta).then(stat => stat.isDirectory());
            });

        for (const pastaStorage of pastasStorage) {
            const caminhoPasta = path.join(diretorioStorage, pastaStorage);
            const arquivosNaPasta = await fsp.readdir(caminhoPasta);

            for (const arquivoStorage of arquivosNaPasta) {
                const hashArquivo = arquivoStorage;
                const infoArquivoIndex = todosArquivosIndex.get(hashArquivo);

                if (!infoArquivoIndex || infoArquivoIndex.pastaIndex !== pastaStorage) {
                    // Arquivo órfão - existe no storage mas não no índice correspondente
                    const caminhoArquivo = path.join(caminhoPasta, arquivoStorage);
                    arquivosParaRemover.push({
                        caminho: caminhoArquivo,
                        hash: hashArquivo,
                        pasta: pastaStorage
                    });
                }
            }
        }

        console.log(`📊 Arquivos órfãos encontrados: ${arquivosParaRemover.length}`);

        // Remover arquivos órfãos
        console.log('\n🗑️  Removendo arquivos órfãos...');
        for (const arquivoOrfao of arquivosParaRemover) {
            try {
                await fsp.unlink(arquivoOrfao.caminho);
                console.log(`✅ Removido arquivo órfão: ${arquivoOrfao.hash} (pasta: ${arquivoOrfao.pasta})`);
            } catch (error) {
                console.log(`❌ Erro ao remover arquivo órfão ${arquivoOrfao.hash}: ${error.message}`);
            }
        }

        // Escrever arquivo de ausentes
        console.log('\n📝 Gerando arquivo de ausentes...');
        const linhasAusentes = arquivosAusentes.map(ausente => 
            `INDICE:${ausente.indice}|${ausente.linha}`
        );
        
        await fsp.writeFile(arquivoAusentes, linhasAusentes.join('\n'), 'utf8');
        console.log(`✅ Arquivo de ausentes salvo: ${arquivoAusentes}`);

        // Remover pastas vazias no storage
        console.log('\n🧹 Verificando pastas vazias...');
        for (const pastaStorage of pastasStorage) {
            const caminhoPasta = path.join(diretorioStorage, pastaStorage);
            const arquivosNaPasta = await fsp.readdir(caminhoPasta);
            
            if (arquivosNaPasta.length === 0) {
                await fsp.rmdir(caminhoPasta);
                console.log(`✅ Pasta vazia removida: ${pastaStorage}`);
            }
        }

        // Resumo final
        console.log('\n🎉 RECALIBRAÇÃO CONCLUÍDA!');
        console.log('=' .repeat(50));
        console.log(`📊 Arquivos indexados válidos: ${todosArquivosIndex.size}`);
        console.log(`❌  Arquivos ausentes no storage: ${arquivosAusentes.length}`);
        console.log(`🗑️  Arquivos órfãos removidos: ${arquivosParaRemover.length}`);
        console.log(`📝 Relatório de ausentes: ${arquivoAusentes}`);
        
        return {
            arquivosIndexados: todosArquivosIndex.size,
            arquivosAusentes: arquivosAusentes.length,
            arquivosOrfaosRemovidos: arquivosParaRemover.length,
            arquivosAusentesList: arquivosAusentes
        };

    } catch (error) {
        console.error('❌ Erro durante a recalibração:', error.message);
        throw error;
    }
}

// Função auxiliar para ler o arquivo de ausentes
async function lerArquivoAusentes() {
    try {
        const conteudo = await fsp.readFile('./ausentes.txt', 'utf8');
        const linhas = conteudo.split('\n').filter(linha => linha.trim() !== '');
        
        return linhas.map(linha => {
            const partes = linha.split('|');
            return {
                indice: partes[0].replace('INDICE:', ''),
                hash: partes[1],
                mimeType: partes[2],
                tamanho: partes[3],
                hashConteudo: partes[4]
            };
        });
    } catch (error) {
        console.log('Arquivo de ausentes não encontrado ou vazio');
        return [];
    }
}

// Como usar:
/*
recalibrarStorage()
    .then(resultado => {
        console.log('Recalibração concluída com sucesso!');
    })
    .catch(error => {
        console.error('Erro na recalibração:', error);
    });
*/

module.exports = {
};

module.exports = {
    recalibrarStorage,
    lerArquivoAusentes,
    calcularTamanhoArquivosIndices,
    calcularTamanhoArquivosIndicesAsync
};