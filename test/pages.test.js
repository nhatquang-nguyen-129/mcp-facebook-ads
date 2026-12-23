// Danh sách Page trong rules/<business>/pages.json — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parsePages, loadPages, configuredPages, pageById, pagesForTrack, tracksForPage, defaultPage } from '../src/pages.js';
import { PATHS } from '../src/config.js';
import { TEST_PAGES } from './helpers.js';

const ig = { mode: 'page' };

describe('pages.json', () => {
  test('file thật của kidsplaza hợp lệ', () => {
    const p = loadPages(PATHS.rules, 'kidsplaza');
    assert.ok(p.list.some((x) => x.alias === 'kidsplaza'));
    assert.deepEqual(p.byTrack.Category, ['kidsplaza']);
    const main = p.list.find((x) => x.alias === 'kidsplaza');
    assert.equal(main.instagram.mode, 'linked');
    assert.equal(main.instagram.username, 'cuahangmevabekidsplaza');
  });
  test('Page chưa điền ID không dùng được', () => {
    assert.deepEqual(configuredPages(TEST_PAGES).map((p) => p.alias), ['kidsplaza', 'vetinh_a']);
    assert.equal(pageById(TEST_PAGES, ''), null);
  });
  test('track chỉ được dùng Page khai báo; track chưa khai báo => không Page nào', () => {
    assert.deepEqual(pagesForTrack(TEST_PAGES, 'Category').map((p) => p.alias), ['kidsplaza']);
    assert.deepEqual(pagesForTrack(TEST_PAGES, 'Local'), []);
    assert.deepEqual(tracksForPage(TEST_PAGES, 'vetinh_a'), []);
    assert.equal(defaultPage(TEST_PAGES).id, '999888');
  });
  test('Instagram: linked cần username, page không cần', () => {
    assert.equal(pageById(TEST_PAGES, '999888').instagram.username, 'cuahangmevabekidsplaza');
    assert.equal(pageById(TEST_PAGES, '777666').instagram.mode, 'page');
    assert.equal(parsePages({ pages: { a: { page_id: '1' } } }).list[0].instagram.mode, 'page', 'không khai báo instagram => dùng chính Page');
    assert.throws(() => parsePages({ pages: { a: { page_id: '1', instagram: { mode: 'linked' } } } }), /username/);
    assert.throws(() => parsePages({ pages: { a: { page_id: '1', instagram: { mode: 'khac' } } } }), /instagram.mode/);
  });
  test('giá trị sai => từ chối', () => {
    assert.throws(() => parsePages({}), /pages/);
    assert.throws(() => parsePages({ pages: { A: { instagram: ig } } }), /tên gọi/);
    assert.throws(() => parsePages({ pages: { a: { page_id: 'abc', instagram: ig } } }), /chữ số/);
    assert.throws(() => parsePages({ pages: { a: { page_id: '1', instagram: ig }, b: { page_id: '1', instagram: ig } } }), /trùng/);
    assert.throws(() => parsePages({ pages: { a: { page_id: '1', instagram: ig } }, pages_by_track: { Category: ['x'] } }), /"x"/);
    assert.throws(() => parsePages({ pages: { a: { page_id: '1', instagram: ig } }, default_page: 'x' }), /default_page/);
  });
});
