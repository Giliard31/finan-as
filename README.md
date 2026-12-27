# Controle Financeiro PWA (v9)

Novidades da v9:
- Removidos o botão **Backup** e o **cadeado** do topo para ganhar espaço.
- Agora o topo mostra **Controle Financeiro** / **Entrada e Saídas** e um botão compacto com o nome do usuário (`Conta`) que abre o modal da conta (com opção de **Sair da Conta**).
- Cada usuário salvo no Firestore agora grava automaticamente os campos `email` e `role` (`"usuario"` por padrão).
- Quando você muda `role` para `"admin"` no Firestore do Firebase, o painel do administrador aparece dentro do modal da conta listando todos os usuários cadastrados.
- Cache atualizado para `caderneta-pwa-v9`.

Arquivos alterados em relação à v8:
- `index.html`
- `styles.css`
- `app.js`
- `sw.js`
