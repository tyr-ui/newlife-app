import { readFileSync } from 'node:fs';

export const floorplan = 'data:image/png;base64,' + readFileSync(new URL('../public/icon-180.png', import.meta.url)).toString('base64');
export const uidA = 'demo-member-a';
export const uidB = 'demo-member-b';
export const uidOutsider = 'demo-outsider';
export const groupPath = 'newlifeGroups/shared';
export const rowPath = (key) => `${groupPath}/records/${key}`;

export function legacyFixture() {
  const rows = (kind, number, data) => Array.from({ length: number }, (_, i) => ({ id: `${kind}/${i + 1}`, ...data }));
  return {
    schemaVersion: 1,
    meta: {
      title: 'エミュレーターのノート', moveInDate: '2028-03-01', moveInConfirmed: true,
      timezone: 'Asia/Tokyo', floorplanDataUrl: floorplan, source: null, notes: '', legacyMeta: { list: [1] },
    },
    items: rows('item', 74, {
      name: '架空の商品', category: '家具', phase: '入居前', product: '架空型番',
      store: '', url: 'https://example.invalid/item', delivery: '配送', check: '',
      status: '旧版独自の状態', owned: false, completed: true, notes: '',
      qty: 3, estimatedPrice: 9000, actualPrice: 0,
      candidates: ['候補A', { model: '候補B', extra: [null, ''] }], futureField: '新しい項目',
    }),
    tasks: rows('task', 48, {
      title: '架空の手続き', stage: '契約', phase: '', assignee: '担当A', status: '未着手',
      due: '', dueOffsetDays: -1, contact: '', detail: 'テスト用', completed: false,
    }),
    measurements: rows('measurement', 36, {
      title: '架空の採寸', area: '廊下', answer: '100', unit: 'cm', checked: true, when: '', impact: '', notes: '',
    }),
    questions: rows('question', 21, { title: '架空の確認', to: '', current: '', answer: '', when: '', impact: '', checked: false }),
    delivery: rows('delivery', 12, { target: '架空の配送', date: '', method: '', location: '', condition: '', status: '', notes: '' }),
    contacts: rows('contact', 15, { name: '架空の連絡先', category: '', phone: '', hours: '', reference: '', url: '', notes: '', checked: false }),
    network: rows('network', 16, { title: '架空のネット設定', area: '', current: '', provider: '', answer: '', impact: '', checked: true }),
    guides: rows('guide', 41, { title: '架空の生活情報', topic: '', detail: '', url: '', amount: 5 }),
    legacyRoot: { '追加情報': [1, 2, null], future: true },
  };
}
