// Danh sách Page trong rules/{COMPANY}/{DEPARTMENT}/accounts/{ACCOUNT}/pages.json — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parsePages, loadPages, loadAdDefaults, parseAdDefaults, configuredPages, pageById, pagesForTrack, tracksForPage, defaultPage } from '../src/pages.js';
import { PATHS } from '../src/config.js';
import { join } from 'node:path';

const MAIN = join(PATHS.rules, 'kids', 'marketing', 'accounts', 'main');
import { TEST_PAGES } from './helpers.js';

const ig = { mode: 'page' };

describe('pages.json', () => {
  test('file thật của kidsplaza hợp lệ', () => {
    const p = loadPages(MAIN);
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

describe('ad-defaults.json', () => {
  test('file thật của kidsplaza có url_tags đã chốt (ad.md A5)', () => {
    assert.equal(loadAdDefaults(MAIN).urlTags, 'utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}');
  });
  test('file thật có tracking_specs: Pixel và app KidsPlaza, không offline (ad.md A5)', () => {
    const ts = loadAdDefaults(MAIN).trackingSpecs;
    assert.deepEqual(ts.map((x) => x['action.type'][0]).sort(), ['app_custom_event', 'offsite_conversion']);
    assert.deepEqual(ts.find((x) => x.fb_pixel).fb_pixel, ['717758208292927']);
    assert.deepEqual(ts.find((x) => x.application).application, ['389408764508634']);
  });
  test('tracking_specs sai dạng => từ chối; null => không gửi', () => {
    const c = { url_tags: 'a=b' };
    assert.equal(parseAdDefaults({ creative: c }).trackingSpecs, null);
    assert.throws(() => parseAdDefaults({ creative: c, ad: { tracking_specs: [] } }), /tracking_specs/);
    assert.throws(() => parseAdDefaults({ creative: c, ad: { tracking_specs: [{ fb_pixel: ['1'] }] } }), /tracking_specs/);
    assert.throws(() => parseAdDefaults({ creative: c, ad: { tracking_specs: [{ 'action.type': 'offsite_conversion' }] } }), /tracking_specs/);
  });
  test('url_tags có khoảng trắng => từ chối; không khai báo => không có mặc định, không bắt buộc', () => {
    assert.throws(() => parseAdDefaults({ creative: { url_tags: 'a b' } }), /url_tags/);
    assert.throws(() => parseAdDefaults({ creative: { url_tags: { required: false, default: '' } } }), /url_tags/);
    const empty = parseAdDefaults({});
    assert.deepEqual([empty.urlTags, empty.urlTagsRequired, empty.trackingSpecs, empty.trackingRequired], [null, false, null, false]);
  });
  test('dạng { required, default }: có default thì áp; required mà thiếu default => lỗi cấu hình', () => {
    const d = parseAdDefaults({ creative: { url_tags: { required: true, default: 'a=b' } }, ad: { tracking_specs: { required: false, default: null } } });
    assert.deepEqual([d.urlTags, d.urlTagsRequired, d.trackingSpecs, d.trackingRequired], ['a=b', true, null, false]);
    assert.throws(() => parseAdDefaults({ ad: { tracking_specs: { required: true, default: null } } }), /bắt buộc nhưng chưa khai báo default/);
    assert.throws(() => parseAdDefaults({ ad: { tracking_specs: { required: 'yes', default: null } } }), /required/);
    const legacy = parseAdDefaults({ creative: { url_tags: 'a=b' } });
    assert.equal(legacy.urlTagsRequired, false, 'cách ghi cũ: không bắt buộc');
  });
  test('instagram.required: chỉ với linked, boolean', () => {
    const p = (ig) => parsePages({ pages: { a: { page_id: '1', instagram: ig } } });
    assert.equal(p({ mode: 'linked', username: 'x', instagram_id: '2', required: true }).list[0].instagram.required, true);
    assert.equal(p({ mode: 'linked', username: 'x' }).list[0].instagram.required, false);
    assert.throws(() => p({ mode: 'page', required: true }), /không đặt required/);
    assert.throws(() => p({ mode: 'linked', username: 'x', required: 1 }), /required/);
  });
});
