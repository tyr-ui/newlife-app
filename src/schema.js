const choice = (label, options) => ({ label, type: 'choice', options });
const number = (label, options = {}) => ({ label, type: 'number', min: 0, max: 1_000_000_000, ...options });
const offset = number('入居日からの相対日数', { min: -36500, max: 36500, nullable: true });
const check = (label) => ({ label, type: 'checkbox' });
const details = (label) => ({ label, type: 'textarea' });
const date = (label) => ({ label, type: 'date' });

export const itemStatuses = ['検討中', '注文済み', '受取済み', '所有', '見送り'];
export const tables = {
  items: {
    label: '買い物', title: 'name', group: 'category', completion: 'completed',
    fields: {
      name: '商品名', category: '分類', product: '候補・型番',
      manufacturer: 'メーカー（選定済み・予定）',
      notes: details('メモ'), offers: { label: '購入候補の比較', type: 'offers' },
      candidates: { label: '候補一覧（JSON配列）', type: 'json' }, store: { label: '店舗', type: 'store' },
      url: '商品URL', thumbnail:'商品写真', qty: number('数量'), estimatedPrice: number('仮予算（品目合計・円）', { nullable: true }),
      actualPrice: number('実額（品目合計・円）', { nullable: true }),
      phase: '購入時期', delivery: '受取方法', buyer: '購入者', owner: '所有者',
      status: choice('購入状況', itemStatuses), owned: check('所有している'),
      purchasePlanned: check('今回の購入に含める'), wishCandidate: check('ほしい物候補'), completed: check('完了'),
      check: '確認事項',
    },
  },
  tasks: {
    label: '手続き', title: 'title', group: 'stage', completion: 'completed',
    fields: {
      title: '手続き名', stage: '分類', phase: '時期', assignee: '担当',
      status: choice('状況', ['未着手', '対応中', '完了']), due: date('固定の期限'),
      dueOffsetDays: offset, contact: '窓口', url: '関連URL（任意）', detail: details('メモ'), completed: check('完了'),
    },
  },
  chores: { label: '定期家事', title: 'title', group: 'category', fields: {} },
  counters: { label: '回数記録', title: 'title', group: 'category', fields: {} },
  measurements: {
    label: '採寸', title: 'title', group: 'area', completion: 'checked',
    fields: {
      title: '採寸箇所', area: '場所', answer: '採寸結果', unit: '単位', when: '測る時期',
      impact: '搬入・設置の確認事項', carryIn: choice('搬入判定', ['確認待ち', '搬入可', '要調整']),
      notes: details('メモ'), checked: check('確認済み'),
    },
  },
  delivery: {
    label: '配送', title: 'target', group: 'method',
    fields: {
      target: '配送品', method: '受取方法', date: date('日付'), dueOffsetDays: offset,
      location: '場所', condition: '受取条件', status: choice('状況', ['未定', '手配済み', '受取済み']),
      cost: number('配送料（円）'), notes: details('メモ'),
    },
  },
  questions: {
    label: '確認事項', title: 'title', group: 'to', completion: 'checked',
    fields: { title: '確認内容', to: '確認先', current: '現状', answer: '回答', when: '時期', impact: '影響', checked: check('確認済み') },
  },
  contacts: {
    label: '連絡先', title: 'name', group: 'category', completion: 'checked',
    fields: { name: '連絡先名', category: '分類', phone: '電話番号', hours: '受付時間', reference: '参照', url: 'URL', notes: details('メモ'), checked: check('確認済み') },
  },
  network: {
    label: 'ネット・防犯', title: 'title', group: 'area', completion: 'checked',
    fields: { title: '項目名', area: '場所・分類', current: '現状', provider: '事業者', answer: '確認結果', impact: '影響', checked: check('確認済み') },
  },
  guides: {
    label: '生活情報', title: 'title', group: 'topic',
    fields: { title: '項目名', topic: '分類', detail: details('詳細'), url: 'URL', amount: number('金額（円）', {nullable:true}), costBasis: choice('固定費の集計区分', ['月額固定費（確定）','月額固定費（見込み）','年額固定費（確定）','年額固定費（見込み）','集計対象外']) },
  },
};

export const metaFields = {
  title: 'ノート名', moveInDate: date('入居日'), moveInConfirmed: check('入居日が確定した'),
  timezone: 'タイムゾーン', source: 'データの出典', notes: details('メモ'),
};

export const fieldSpec = (field) => typeof field === 'string' ? { label: field, type: 'text' } : field;
export const defaultStores = ['ニトリ', '無印良品', 'IKEA', '家電量販店', 'Amazon', '楽天市場'];
