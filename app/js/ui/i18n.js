/**
 * Minimal i18n. The shell and the main actions are translated; detailed table
 * headers and help text stay English for now.
 */

const DICTS = {
  en: {
    'nav.setup': 'Setup',
    'nav.players': 'Players',
    'nav.pairings': 'Pairings',
    'nav.results': 'Results',
    'nav.standings': 'Standings',
    'nav.publish': 'Publish',
    'nav.tournament': 'Tournament',
    'nav.admin': 'Admin',
    'nav.settings': 'Settings',
    'top.open': 'Open…',
    'top.new': 'New tournament',
    'top.undo': 'Undo',
    'top.redo': 'Redo',
    'action.addPlayer': 'Add player',
    'action.importList': 'Import list…',
    'action.pairRound': 'Pair round',
    'action.repairRound': 'Re-pair round',
    'action.exportHtml': 'Export HTML',
    'action.exportCsv': 'Export CSV',
    'action.cancel': 'Cancel',
    'action.save': 'Save',
    'action.delete': 'Delete',
    'action.close': 'Close',
    'action.selectShown': 'Select shown',
    'action.clear': 'Clear',
    'title.setup': 'Setup',
    'title.players': 'Players',
    'title.pairings': 'Pairings',
    'title.results': 'Results',
    'title.standings': 'Standings',
    'title.publish': 'Publish',
    'title.settings': 'Settings',
    'title.import': 'Import players',
    'language.label': 'Language',
    'theme.dark': 'Dark',
    'theme.medium': 'Medium',
    'theme.light': 'Light',
    'theme.label': 'Theme',
    'recovery.title': 'Recover unsaved tournament?',
    'recovery.body': 'The previous session did not finish cleanly. my-OpenGotha saved a recovery copy.',
    'recovery.recover': 'Recover',
    'recovery.discard': 'Discard',
  },
  fr: {
    'nav.setup': 'Configuration',
    'nav.players': 'Joueurs',
    'nav.pairings': 'Appariements',
    'nav.results': 'Résultats',
    'nav.standings': 'Classement',
    'nav.publish': 'Publier',
    'nav.tournament': 'Tournoi',
    'nav.admin': 'Administration',
    'nav.settings': 'Réglages',
    'top.open': 'Ouvrir…',
    'top.new': 'Nouveau tournoi',
    'top.undo': 'Annuler',
    'top.redo': 'Rétablir',
    'action.addPlayer': 'Ajouter un joueur',
    'action.importList': 'Importer une liste…',
    'action.pairRound': 'Apparier le round',
    'action.repairRound': 'Réapparier le round',
    'action.exportHtml': 'Exporter en HTML',
    'action.exportCsv': 'Exporter en CSV',
    'action.cancel': 'Annuler',
    'action.save': 'Enregistrer',
    'action.delete': 'Supprimer',
    'action.close': 'Fermer',
    'action.selectShown': 'Tout cocher',
    'action.clear': 'Vider',
    'title.setup': 'Configuration',
    'title.players': 'Joueurs',
    'title.pairings': 'Appariements',
    'title.results': 'Résultats',
    'title.standings': 'Classement',
    'title.publish': 'Publier',
    'title.settings': 'Réglages',
    'title.import': 'Importer des joueurs',
    'language.label': 'Langue',
    'theme.dark': 'Sombre',
    'theme.medium': 'Moyen',
    'theme.light': 'Clair',
    'theme.label': 'Thème',
    'recovery.title': 'Récupérer le tournoi non enregistré ?',
    'recovery.body': "La session précédente ne s'est pas terminée correctement. Une copie de secours est disponible.",
    'recovery.recover': 'Récupérer',
    'recovery.discard': 'Ignorer',
  },
  zh: {
    'nav.setup': '设置',
    'nav.players': '棋手',
    'nav.pairings': '对阵',
    'nav.results': '成绩',
    'nav.standings': '排名',
    'nav.publish': '发布',
    'nav.tournament': '比赛',
    'nav.admin': '权限管理',
    'nav.settings': '系统设置',
    'top.open': '打开…',
    'top.new': '新建比赛',
    'top.undo': '撤销',
    'top.redo': '重做',
    'action.addPlayer': '添加棋手',
    'action.importList': '导入名单…',
    'action.pairRound': '编排本轮',
    'action.repairRound': '重新编排',
    'action.exportHtml': '导出 HTML',
    'action.exportCsv': '导出 CSV',
    'action.cancel': '取消',
    'action.save': '保存',
    'action.delete': '删除',
    'action.close': '关闭',
    'action.selectShown': '全选当前',
    'action.clear': '清空',
    'title.setup': '比赛设置',
    'title.players': '棋手',
    'title.pairings': '对阵编排',
    'title.results': '成绩录入',
    'title.standings': '排名',
    'title.publish': '发布',
    'title.settings': '系统设置',
    'title.import': '导入棋手',
    'language.label': '语言',
    'theme.dark': '深色',
    'theme.medium': '中等',
    'theme.light': '浅色',
    'theme.label': '主题',
    'recovery.title': '恢复未保存的比赛？',
    'recovery.body': '上次会话未正常结束，my-OpenGotha 保存了恢复副本。',
    'recovery.recover': '恢复',
    'recovery.discard': '放弃',
  },
};

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'zh', label: '中文' },
];

let current = 'en';

export function setLanguage(code) {
  current = DICTS[code] ? code : 'en';
  try {
    window.localStorage.setItem('og.lang', current);
  } catch {
    /* private mode */
  }
  return current;
}

export function getLanguage() {
  return current;
}

export function t(key, fallback = '') {
  const dict = DICTS[current] || DICTS.en;
  return dict[key] ?? DICTS.en[key] ?? (fallback || key);
}

/** Translate every element carrying data-i18n / data-i18n-placeholder. */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((element) => {
    element.textContent = t(element.dataset.i18n, element.textContent);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder, element.placeholder);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((element) => {
    element.title = t(element.dataset.i18nTitle, element.title);
  });
}
