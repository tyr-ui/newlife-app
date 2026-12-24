import {test} from 'node:test';
import assert from 'node:assert/strict';
import {telHref} from '../src/contact-actions.js';

test('電話番号だけをtelリンクにし、内線・短縮番号・文字列はリンクにしない',()=>{
  assert.equal(telHref('03-1234-5678'),'tel:0312345678');
  assert.equal(telHref('090 1234 5678'),'tel:09012345678');
  assert.equal(telHref('(03)1234-5678'),'tel:0312345678');
  assert.equal(telHref('+81-90-1234-5678'),'tel:+819012345678');
  assert.equal(telHref('0120-123-456'),'tel:0120123456');
  assert.equal(telHref('03-1234-5678（内線9）'),'');
  assert.equal(telHref('#7119'),'');
  assert.equal(telHref('代表 03-1234-5678'),'');
  assert.equal(telHref('123-4567'),'');
  assert.equal(telHref(''),'');
  assert.equal(telHref(null),'');
  assert.equal(telHref(312345678),'');
});
