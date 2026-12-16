// Explicitly exercise the legacy UI in regression tests that depend on its navigation.
export async function selectLegacyLayout(page) {
  await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
  await page.getByRole('button',{name:'従来の画面に戻す',exact:true}).click();
  await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ホーム',exact:true}).click();
}
