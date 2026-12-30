# Álbum de convidados

## Como conferir as mudanças

Em Linux x64 ou WSL2, com Node.js 24 e um navegador Chromium para Linux, use uma conta local comum. Execute estes comandos a partir da raiz do repositório.

```bash
cd _tests/album
npm ci
CHROMIUM_BIN="$(command -v chromium || command -v google-chrome)" npm test
```

O caminho do navegador precisa existir para executar os 23 grupos de testes. Sem `CHROMIUM_BIN`, a suíte executa apenas as 14 verificações de banco e avisa que pulou a parte do navegador.

O script inicia uma instância descartável de PostgreSQL 17 em loopback, com porta e senha temporárias. Encerra o processo e apaga apenas essa instância ao sair. Não precisa de conta do Supabase. O arquivo `fixture.sql` cria um modelo de dados fictício para esse ambiente de teste. Nunca o aplique ao projeto do casamento.

A página e o teste de interface usam a mesma cópia local do SDK Supabase 2.121.0 em `src/vendor`, com licença MIT incluída. A origem é `dist/umd/supabase.js` do pacote fixado no lockfile, com a exportação de `createClient` acrescentada ao final. O Playwright intercepta as requisições e usa respostas locais para autenticação, API e Storage. As operações de dados passam pelas políticas do PostgreSQL de teste. O teste não valida a entrega pelo CDN, o serviço real de imagens ou a implantação no GitHub Pages.

## Compatibilidade do banco restaurado

A versão 2 simula as regras que já existiam no projeto em 28 de dezembro de 2026. A primeira regra contava também os registros aprovados. A segunda ajustava a data e o destaque antes da validação nova. Na transação, a migração desativa somente os dois gatilhos anteriores de mídia se o nome, a função e o tipo de evento forem os esperados. As funções anteriores são mantidas e o gatilho de atualização dos perfis continua habilitado. O registro de administradores permanece sob controle do servidor.

Ao preparar o ambiente, use o patch completo da versão 2 sobre a base de referência. Não aplique os dois patches em sequência. Se uma versão anterior da migração já tiver sido aplicada em outro ambiente, compare o histórico antes de qualquer operação.

## Cuidados para a entrada em produção

1. Confirmar o esquema, os gatilhos, as permissões e o histórico de migrações no projeto correto. A função `public.is_admin()` deve consultar um cadastro controlado pelo servidor. Conferir a origem da decisão antes de depender dela. Confirmar o login anônimo dos convidados.
2. Conferir se o bucket `guest-media` está privado e tem limites de tamanho e tipos de mídia adequados. Verificar a propriedade dos objetos antigos, os tipos das colunas de IDs e a compatibilidade das políticas anteriores. A migração interrompe a operação se o bucket estiver público ou já houver mais de dez pendências de um titular.
3. Preparar uma cópia recuperável e ensaiar primeiro em um ambiente separado. Aplicar a migração inteira em uma transação. As tabelas afetadas ficam bloqueadas para gravação durante a mudança. As versões anteriores do cliente usam um fluxo de gravação diferente. Coordenar a publicação do código com a migração e manter o envio fechado até a validação.
4. Conferir com dois perfis de teste, um visitante e um moderador a leitura, a fila, a aprovação e a retirada. Validar também a criação e a revogação das URLs no serviço de arquivos. A conta do painel precisará entrar novamente devido à separação das sessões.
5. Conferir as fotos anteriores com os noivos. Uma aprovação antiga sem cópia continua privada. Para publicar uma delas, retirar a aprovação antiga pelo painel e aprovar a nova versão. Não há publicação retroativa em lote.

## Comportamento que merece atenção

- O limite vale por identidade autenticada. Trocar de navegador ou perder a sessão anônima pode criar outra identidade. Envios incompletos reservam vaga até a remoção. Retiradas da publicação entram em revisão separada, sem ocupar vaga de envio do convidado.
- O público recebe o nome usado na aprovação e a cópia aprovada. O ID de login, o identificador do original, o avatar e a bio ficam de fora. As fotos são recortadas e convertidas em JPEG. Os vídeos são copiados no formato original, sem remoção de metadados. O banco valida a duração informada. Não mede a duração no arquivo.
- Assinaturas da galeria valem cinco minutos. A retirada evita novas autorizações e o painel solicita a exclusão da cópia. Uma URL já emitida pode funcionar até o vencimento se a limpeza falhar. Arquivos já baixados não podem ser recolhidos. A galeria consulta atualizações enquanto visível, fora dos visualizadores.
- O banco e o Storage não formam uma única transação. Se uma exclusão física falhar, conferir as referências e limpar somente os objetos sem vínculo pelo serviço de armazenamento. Em caso de incidente, suspender envios e publicações e preservar as restrições de acesso durante a recuperação.
