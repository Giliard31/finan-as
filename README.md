# Controle Financeiro PWA (v11 - Completo e Corrigido)

O que foi corrigido na v11:
- Corrigido o erro de sintaxe em `openPinLockIfNeeded()` dentro de `app.js` (faltava fechar `}`), que travava o aplicativo na tela de abertura.
- Botão **Pular abertura →** agora fecha a tela inicial diretamente no HTML (independente do `app.js`).
- Adicionado temporizador de segurança no HTML para nunca travar na tela de abertura.
- Cache do Service Worker atualizado para `caderneta-pwa-v11`.

Mantém 100% da originalidade da v10:
- Cabeçalho **Controle Financeiro** / **Entrada e Saídas** clicável com botão compacto do usuário.
- 3 blocos compactos (`Rec. 15`, `Rec. 30`, `Rec. Extra`) e gráfico de barras.
- Formulário de gastos e lista ocultáveis + checklist **✓ Pago** sem devolver o valor.
- Abas inferiores (**Início**, **Reajuste**, **Depósitos**, **Extra**).
- Firebase Auth + Firestore (`fina-12013`), **Manter conectado neste aparelho**, papel `admin`/`usuario` e preferência de digital.
