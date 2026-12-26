export interface UpdateItem {
  title: string;
  description: string;
  category: 'feature' | 'improvement' | 'fix' | 'security';
  icon?: string;
}

export interface SystemRelease {
  id: string;
  version: string;
  date: string;
  title: string;
  summary: string;
  items: UpdateItem[];
}

/**
 * Registro de versões e atualizações do sistema Rodochagas Logística.
 * Sempre que subir uma nova atualização ou melhoria, adicione o registro no topo da lista.
 */
export const SYSTEM_RELEASES: SystemRelease[] = [
  {
    id: 'rel_2026_12_26_v2_11_0',
    version: 'v2.11.0',
    date: '26/12/2026',
    title: 'Alta Performance Global, Novo Financeiro, Automação WhatsApp/E-mail & Melhorias em Cargas',
    summary: 'Grande evolução de velocidade e produtividade em todo o sistema: abertura muito mais rápida com Realtime preservado, novos tipos de conjunto e Prompt Fretebras atualizado, duplicação e encerramento automático de cargas, além do módulo Financeiro reformulado com integração de WhatsApp e E-mail Corporativo.',
    items: [
      {
        category: 'improvement',
        title: 'Sistema até 5× Mais Rápido na Abertura e Navegação (Realtime 100% Ativo)',
        description: 'Reestruturação completa do carregamento em 2 fases, consultas paralelas no banco, bundle inicial reduzido em 86% e CSS estático compilado no build — abrindo a tela em poucos segundos e mantendo todas as atualizações em tempo real funcionando sem precisar recarregar a página.'
      },
      {
        category: 'feature',
        title: 'Duplicação de Cargas & Encerramento Automático (30 Dias)',
        description: 'Nova ação "Duplicar" para criar novas cargas reaproveitando todos os dados de uma carga existente com edição imediata, além da regra automática que finaliza cargas após 30 dias sem nova programação.'
      },
      {
        category: 'improvement',
        title: 'Nova Padronização de Tipos de Conjunto & Prompt Fretebras',
        description: 'Reorganização oficial dos 11 Tipos de Conjunto (do Truck 3 Eixos - 14 ton ao Rodotrem 9 Eixos - 50 ton), atualização dos cadastros de veículos existentes e novo mapeamento automático para o Prompt Fretebras.'
      },
      {
        category: 'feature',
        title: 'Módulo Financeiro Reformulado & Leitura Automática de CT-e',
        description: 'Gestão integrada de Contas a Pagar e a Receber com regras reais de adiantamento, saldo e atraso (>6h em Ag. Adiantamento e >72h em Ag. Saldo), extração automática do nº real do CT-e via PDF, 1º/2º/3º Resultados, Controladoria Fiscal e Bancária/OFX com dados 100% reais.'
      },
      {
        category: 'feature',
        title: 'Mensageiro WhatsApp & E-mail Corporativo Integrados',
        description: 'Novos módulos de comunicação e automação de notificações por WhatsApp e E-mail nas transições de status dos embarques, além de comissões de supervisão e embarcadores unificadas nos relatórios.'
      },
      {
        category: 'security',
        title: 'Controle de Acesso Restrito ao Módulo Financeiro',
        description: 'A janela Financeiro e todas as suas sub-abas passam a ser exclusivas para os perfis Administrador do Sistema e Desenvolvedor, com navegação mais leve por carregamento sob demanda.'
      }
    ]
  },
  {
    id: 'rel_2026_11_25_v2_10_0',
    version: 'v2.10.0',
    date: '25/11/2026',
    title: 'Frete Motorista PJ (ETC) e PF (TAC) & Painéis Interativos',
    summary: 'Novo modelo de embarque com diferenciação de frete motorista PJ (ETC) e PF (TAC) desde o cadastro até a divulgação e solicitação de embarque, além de gráficos e listagem de cargas totalmente modernizados e interativos.',
    items: [
      {
        category: 'feature',
        title: 'Modalidades de Frete Motorista PJ (ETC) e PF (TAC)',
        description: 'Cadastro de cargas, oportunidades ativas e solicitação de embarque agora contam com valores distintos para motoristas PJ (ETC) e PF (TAC), mantendo compatibilidade automática com as cargas já existentes.'
      },
      {
        category: 'feature',
        title: 'Seleção de Modalidade no Embarque',
        description: 'Ao solicitar um novo embarque, é possível escolher entre frete PJ ou PF diretamente no fechamento do formulário, aplicando o valor correspondente ao embarque.'
      },
      {
        category: 'improvement',
        title: 'Divulgar Cargas & Prompt Fretebras',
        description: 'A mensagem de divulgação de cargas agora destaca os dois valores de frete (PJ e PF), enquanto o Prompt Fretebras gera o texto padronizado com valor "A combinar".'
      },
      {
        category: 'improvement',
        title: 'Gráficos Interativos (Rosca/Pizza e Funil de Embarques)',
        description: 'Os gráficos do dashboard ganharam alternância entre Rosca e Pizza, destaque suave sem deslocamento de layout, busca/ordenação na legenda e funil de embarques com filtros rápidos.'
      },
      {
        category: 'improvement',
        title: 'Oportunidades de Carga Mais Interativas e Cidades Completas',
        description: 'Nova barra de busca rápida, filtros por status de programação, navegador de data diário, painel expansível nos cards e exibição completa dos nomes das cidades de origem e destino.'
      }
    ]
  },
  {
    id: 'rel_2026_10_30_v2_9_0',
    version: 'v2.9.0',
    date: '30/10/2026',
    title: 'Upgrade de Infraestrutura Supabase & Otimização de Performance',
    summary: 'Preparação do sistema para a transição ao plano corporativo Supabase, garantindo alta escalabilidade, maior limite de conexões simultâneas (Connection Pooling), maior taxa de eventos em tempo real (Realtime WebSockets) e estabilidade operacional.',
    items: [
      {
        category: 'improvement',
        title: 'Upgrade de Infraestrutura e Capacidade de Conexões',
        description: 'Otimização das conexões com o banco de dados Supabase para suportar pool expandido de conexões (Connection Pooling), maior cota de requisições por segundo e backups contínuos de segurança.'
      },
      {
        category: 'improvement',
        title: 'Alta Performance em Tempo Real (Realtime WebSockets)',
        description: 'Expansão da taxa de processamento de eventos simultâneos por segundo via WebSockets, garantindo sincronização imediata de status de cargas, embarques e rastreamento entre todos os operadores.'
      },
      {
        category: 'security',
        title: 'Resiliência e Tolerância a Janelas de Migração',
        description: 'Implementado mecanismo de tentativas automáticas (retry com backoff exponencial) para manter a operação contínua e sem falhas durante manutenções ou escalonamento de servidores em nuvem.'
      },
      {
        category: 'feature',
        title: 'Visualização Limpa de Clientes no Dashboard',
        description: 'O gráfico e a lista de volumes por cliente agora exibem os 15 principais clientes com maior volume carregado e botão "Exibir mais" para ver os demais de forma organizada.'
      }
    ]
  },
  {
    id: 'rel_2026_09_23_v2_8_4',
    version: 'v2.8.4',
    date: '23/09/2026',
    title: 'Gestão Avançada de Embarques, Tabela Interativa e Anexos',
    summary: 'Nova tabela unificada de embarques com filtros multicritério, modal dedicado para comprovantes e anexos, flexibilidade em adiantamentos e relatórios de embarcadores.',
    items: [
      {
        category: 'feature',
        title: 'Tabela Completa de Embarques (ShipmentTable)',
        description: 'Visualização abrangente de todos os embarques com filtros por status, pesquisa instantânea, ordenação personalizada e acesso rápido aos detalhes operacionais.'
      },
      {
        category: 'feature',
        title: 'Gestão de Anexos e Comprovantes (AttachmentModal)',
        description: 'Novo modal para upload, conferência e download de comprovantes de pagamento e documentos de transporte diretamente nos registros de embarque.'
      },
      {
        category: 'improvement',
        title: 'Flexibilidade de Adiantamento e Reversão de Status',
        description: 'Suporte a adiantamento com 0% e transição contínua entre etapas, além de reversão segura de status no dashboard e na tabela.'
      },
      {
        category: 'improvement',
        title: 'Ranking de Embarcadores e Relatórios Analíticos',
        description: 'Cálculos unificados de faturamento e volume de cargas por cliente embarcador nos relatórios e nos painéis do dashboard.'
      },
      {
        category: 'improvement',
        title: 'Otimização de Desempenho e Bundle Splitting',
        description: 'Divisão otimizada de pacotes no Vite para carregamento ultrarrápido dos módulos e painéis de embarque.'
      }
    ]
  },
  {
    id: 'rel_2026_09_21_v2_8_3',
    version: 'v2.8.3',
    date: '21/09/2026',
    title: 'Instalação PWA, Download do App e Acesso Offline',
    summary: 'Aprimoramento do fluxo de instalação do aplicativo Web/PWA, correção no direcionamento de download e implementação de Service Worker com Workbox.',
    items: [
      {
        category: 'fix',
        title: 'Correção de 404 e Fluxo de Instalação do App',
        description: 'Ajuste nas rotas e redirecionamentos da página de download do aplicativo para dispositivos móveis (Android/iOS) e desktop.'
      },
      {
        category: 'feature',
        title: 'Service Worker com Precaching Workbox',
        description: 'Estratégia avançada de cache e roteamento para permitir carregamento instantâneo e estabilidade em conexões móveis.'
      }
    ]
  },
  {
    id: 'rel_2026_09_19_v2_8_2',
    version: 'v2.8.2',
    date: '19/09/2026',
    title: 'Estabilidade Mobile: Correção de Recarregamento e Gestos no Celular',
    summary: 'Correção crítica para aparelhos celulares que impedia o preenchimento de cadastros de cargas e solicitações de embarque devido a recarregamentos automáticos e gestos de rolagem nativos.',
    items: [
      {
        category: 'fix',
        title: 'Bloqueio do Gesto Pull-to-Refresh & Overscroll',
        description: 'Implementado isolamento de rolagem elástica em todos os modais e na aplicação móvel, eliminando recarregamentos acidentais ao rolar o topo ou rodapé de formulários.'
      },
      {
        category: 'fix',
        title: 'Proteção de Teclado e Submissão Mobile',
        description: 'Tratamento das teclas "Enter" e "Ir" dos teclados virtuais para impedir envios prematuros ou reset de assistentes de cadastro de cargas e ordens.'
      },
      {
        category: 'improvement',
        title: 'Segurança de Sessão e Prevenção de Perda de Dados',
        description: 'Adicionada confirmação antes de descarregar a página enquanto modais de cadastro estiverem abertos e proteção contra cliques duplos em conexões móveis.'
      }
    ]
  },
  {
    id: 'rel_2026_09_15_v2_8_0',
    version: 'v2.8.0',
    date: '15/09/2026',
    title: 'Gestão Avançada de Cargas, Histórico de Viagens e Rotas',
    summary: 'Novas ferramentas de visualização geográfica de fretes, histórico operacional de motoristas e painel de controle com a identidade visual da Rodochagas.',
    items: [
      {
        category: 'feature',
        title: 'Mapa Operacional Inteligente',
        description: 'Visualização interativa das origens, destinos e concentração de cargas disponíveis com filtros por proximidade.'
      },
      {
        category: 'feature',
        title: 'Painel de Embarques e Auditoria',
        description: 'Rastreamento completo do status de ordens, geração de comprovantes em PDF e histórico com registros de horários.'
      },
      {
        category: 'improvement',
        title: 'Nova Identidade Visual Rodochagas',
        description: 'Interface redesenhada com a paleta oficial em Azul Profundo e Laranja Vibrante, com suporte otimizado a Modo Escuro e Claro.'
      }
    ]
  },
  {
    id: 'rel_2026_09_01_v2_7_0',
    version: 'v2.7.0',
    date: '01/09/2026',
    title: 'Cálculo de Estadias e Cotações Rápidas de Frete',
    summary: 'Lançamento das ferramentas de cálculo de estadia de veículos conforme legislação ANTT e módulo de cotação instantânea de fretes.',
    items: [
      {
        category: 'feature',
        title: 'Calculadora de Estadias e Paradas',
        description: 'Cálculo automatizado do valor de diárias e atrasos de descarga com emissão de relatórios detalhados.'
      },
      {
        category: 'feature',
        title: 'Histórico de Ferramentas e Ofertas',
        description: 'Centralização de todas as simulações, ofertas convertidas e cotações realizadas pela equipe comercial.'
      },
      {
        category: 'security',
        title: 'Conformidade e Regras de Bloqueio ANTT',
        description: 'Validação preventiva de motoristas com restrições e verificação de titularidade de cadastro.'
      }
    ]
  }
];

export const LATEST_SYSTEM_RELEASE = SYSTEM_RELEASES[0];

const STORAGE_PREFIX = 'rodochagas_seen_update_';

/**
 * Verifica se o modal de novidades deve ser exibido para o usuário.
 * Retorna true apenas no primeiro acesso após uma nova atualização.
 */
export const shouldShowUpdateModal = (userId?: string): boolean => {
  if (!userId) return false;
  try {
    const key = `${STORAGE_PREFIX}${userId}`;
    const lastSeenId = localStorage.getItem(key);
    return lastSeenId !== LATEST_SYSTEM_RELEASE.id;
  } catch {
    return false;
  }
};

/**
 * Marca a versão atual como visualizada pelo usuário para não reabrir automaticamente.
 */
export const markUpdateAsSeen = (userId?: string, releaseId: string = LATEST_SYSTEM_RELEASE.id): void => {
  if (!userId) return;
  try {
    const key = `${STORAGE_PREFIX}${userId}`;
    localStorage.setItem(key, releaseId);
  } catch (err) {
    console.warn('Erro ao salvar status de visualização de atualização:', err);
  }
};
