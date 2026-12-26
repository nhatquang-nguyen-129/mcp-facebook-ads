// Nối lệnh tạo ad với campaign và bài viết (core/adlink.js) — KHÔNG gọi Meta API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdLink, buildAdLinks, adLinkIdsToRead, readCampaignNames, oneAdPerAdsetProblems, existingAdsetIdsOfAds, readAdCounts } from '../src/core/adlink.js';
import { CAT } from './helpers.js';

const A = '/act_111222333';
const op = (ref, edge, params) => ({ ref, method: 'POST', path: `${A}/${edge}`, params });
const creative = op('cr', 'adcreatives', { name: '[AI] Ad', object_story_id: '999888_1' });
const ad = (params) => op('ad', 'ads', { name: '[AI] Ad', status: 'PAUSED', creative: { creative_id: '$ref:cr' }, adset_id: '$ref:as', ...params });

describe('Nối lệnh tạo ad', () => {
  test('ad set mới trong camp có sẵn: đọc tên camp từ Meta', () => {
    const ops = [op('as', 'adsets', { campaign_id: '777' }), creative, ad()];
    assert.deepEqual(adLinkIdsToRead(ops), ['777']);
    assert.deepEqual(buildAdLink(ops, 2, { 777: CAT }), { campaignName: CAT, objectStoryId: '999888_1' });
    assert.match(buildAdLink(ops, 2, {}).problem, /chưa đọc được tên campaign 777/);
  });
  test('camp tạo trong cùng plan: lấy tên từ lệnh tạo camp', () => {
    const ops = [op('c', 'campaigns', { name: CAT }), op('as', 'adsets', { campaign_id: '$ref:c' }), creative, ad()];
    assert.deepEqual(adLinkIdsToRead(ops), []);
    assert.equal(buildAdLinks(ops)[3].campaignName, CAT);
    assert.equal(buildAdLinks(ops)[0], undefined);
  });
  test('ad vào ad set có sẵn: chỉ khi ad set chưa có ad nào (A3)', () => {
    const ops = [creative, ad({ adset_id: '555' })];
    assert.deepEqual(adLinkIdsToRead(ops), ['555']);
    assert.deepEqual(existingAdsetIdsOfAds(ops), ['555']);
    assert.match(buildAdLink(ops, 1, { 555: CAT }).problem, /chưa đọc được số ad/, 'không đếm được thì chặn');
    assert.match(buildAdLink(ops, 1, { 555: CAT }, { 555: 1 }).problem, /đã có 1 ad.*mỗi ad set đúng 1 ad/);
    assert.match(buildAdLink(ops, 1, {}, { 555: 0 }).problem, /chưa đọc được campaign/);
    assert.equal(buildAdLink(ops, 1, { 555: CAT }, { 555: 0 }).campaignName, CAT);
    assert.match(oneAdPerAdsetProblems([creative, ad({ adset_id: '555' }), { ...ad({ adset_id: '555' }), ref: 'ad2' }]).join(), /có sẵn 555 có 2 ad/);
    assert.deepEqual(oneAdPerAdsetProblems(ops), []);
  });
  test('đếm ad của ad set có sẵn: đọc lỗi thì để trống', async () => {
    const c = { async getAll(path) { if (path === '/1/ads') return [{ id: 'a' }]; if (path === '/2/ads') return []; throw new Error('x'); } };
    assert.deepEqual(await readAdCounts(c, ['1', '2', '3']), { 1: 1, 2: 0 });
  });
  test('mỗi ad set tạo mới đúng 1 ad (A3)', () => {
    const as = op('as', 'adsets', { campaign_id: '777' });
    assert.deepEqual(oneAdPerAdsetProblems([as, creative, ad()]), []);
    assert.match(oneAdPerAdsetProblems([as, creative]).join(), /có 0 ad/);
    assert.match(oneAdPerAdsetProblems([as, creative, ad(), { ...ad(), ref: 'ad2' }]).join(), /có 2 ad/);
    assert.match(oneAdPerAdsetProblems([{ ...as, ref: undefined }]).join(), /phải có ref/);
  });
  test('creative có sẵn hoặc ref sai bị báo lỗi', () => {
    const ops = [op('as', 'adsets', { campaign_id: '777' }), creative];
    assert.match(buildAdLink([...ops, ad({ creative: { creative_id: '123' } })], 2, { 777: CAT }).problem, /creative có sẵn/);
    assert.match(buildAdLink([...ops, ad({ creative: { creative_id: '$ref:as' } })], 2, { 777: CAT }).problem, /không phải lệnh tạo creative/);
    assert.match(buildAdLink([creative, ad({ adset_id: '$ref:cr' })], 1).problem, /không phải lệnh tạo ad set/);
    assert.match(buildAdLink([creative, ad({ adset_id: undefined })], 1).problem, /adset_id/);
  });
  test('readCampaignNames: campaign lấy name, ad set lấy campaign_name, lỗi thì bỏ qua', async () => {
    const client = {
      async fetchTarget(id) {
        if (id === '777') return { type: 'campaign', name: CAT };
        if (id === '555') return { type: 'adset', campaign_name: 'X' };
        throw new Error('không có');
      },
    };
    assert.deepEqual(await readCampaignNames(client, ['777', '555', '1']), { 777: CAT, 555: 'X' });
  });
});
