# 03 — Tham khảo CLI

```bash
node cli.js <lệnh> [tham số]
node cli.js help
```

Mọi lệnh (trừ `panic`) dừng ngay với mã 3 nếu có file `.halt` ở gốc dự án.

## `check`

Gọi `/me/permissions`, `/act_<ID>?fields=user_tasks,currency,timezone_name,account_status`,
`/me/accounts?fields=name,tasks`.

**Đỏ, mã thoát 1** khi: ad account có task `MANAGE`; token có `business_management` / `pages_manage_posts` /
`pages_messaging`; tiền tệ khác VND; Page có task ngoài `ADVERTISE`/`ANALYZE`.
**Vàng** khi: múi giờ khác Asia/Saigon, `account_status` ≠ 1, scope ngoài danh sách tối thiểu, `META_PAGE_ID` không có trong `/me/accounts`.

## `report`

```bash
node cli.js report [--level campaign|adset|ad] [--days N | --since YYYY-MM-DD --until YYYY-MM-DD] [--result <action_type>]
```

- Mặc định: `--level campaign`, 7 ngày gần nhất **không gồm hôm nay** (giờ Việt Nam). `--days` từ 1 đến 90.
- Cột: chi tiêu, hiển thị, tiếp cận, tần suất (đỏ nếu ≥ 3.0), CTR, CPM, kết quả, giá/kết quả.
- `--result` mặc định là `onsite_conversion.messaging_conversation_started_7d`.

## `analyze`

```bash
node cli.js analyze [--days N | --since … --until …] [--result <action_type>]
```

Lấy số liệu cả 3 cấp và đánh dấu:

- **Camp đắt**: giá/KQ > 1,5 × trung vị giá/KQ của các campaign, hoặc chi tiêu ≥ trung vị mà 0 kết quả.
- **Tần suất ≥ 3.0** ở campaign, ad set hoặc ad.

## `plan`

Không gửi lệnh ghi nào lên Meta. Lệnh này đọc giá trị hiện tại, chạy guard, ghi `plans/<ISO-time>_<hành-động>.json`,
thêm dòng `<sha256>  <file>` vào `plans/.index`, rồi in bảng tóm tắt.

```bash
node cli.js plan create-from-template <tên> [--vars vars/file.json]
node cli.js plan set-status <ACTIVE|PAUSED> <id> [id...]
node cli.js plan set-budget <id> <VNĐ> [--lifetime] [--force]
```

- `<VNĐ>` nhận `350000` hoặc `350.000`. Từ chối `350k`, `1,5`, số lẻ, số âm.
- `--lifetime`: đổi `lifetime_budget` thay vì `daily_budget`. Trần là `META_MAX_DAILY_BUDGET × số ngày còn lại`, và bắt buộc có `end_time`.
- `--force`: chỉ cho phép vượt **bước %**, không vượt **trần**. Được ghi vào plan và hiện chữ `FORCE` trong bảng.
- File vars: JSON object (một bộ) hoặc mảng (tối đa 50 bộ). Phải đuôi `.json`, không được trỏ vào `.env`.

## `apply`

```bash
node cli.js apply plans/<file>.json
```

1. Plan phải nằm trực tiếp trong `plans/`, có trong `plans/.index`, SHA-256 phải khớp.
2. Plan chưa từng được apply (tra trong `logs/actions.jsonl`).
3. **Preflight**: đọc lại từng đối tượng từ API, chạy lại toàn bộ guard cho mọi thao tác. Chỉ cần một lỗi là
   không gửi gì lên Meta (mã thoát 2).
4. Thực thi tuần tự, kiểm tra `.halt` trước mỗi thao tác, **dừng ở lỗi đầu tiên** và báo các thao tác đã làm.
5. Không nhận `--force` trên dòng lệnh.

## `panic` (chỉ con người)

```bash
node cli.js panic
```

PAUSE mọi campaign có `status=ACTIVE` và tên bắt đầu bằng `META_NAME_PREFIX`. Lệnh này chạy được cả khi có `.halt`,
không dừng ở lỗi (cố tắt càng nhiều càng tốt), và chỉ chạy trong terminal tương tác (mã 4 nếu không phải).

## Mã thoát

| Mã | Ý nghĩa |
|---|---|
| 0 | Thành công |
| 1 | Lỗi chung / `check` đỏ / apply dừng giữa chừng |
| 2 | Guard từ chối |
| 3 | Bị `.halt` chặn |
| 4 | `panic` không chạy từ terminal tương tác |

## Định dạng plan

```json
{
  "version": 1,
  "created_at": "2026-12-15T03:00:00.000Z",
  "action": "set-budget",
  "description": "…",
  "account_id": "1234567890",
  "api_version": "v24.0",
  "name_prefix": "[AI]",
  "ops": [
    {
      "method": "POST",
      "path": "/120200000000001",
      "params": { "daily_budget": "360000" },
      "force": false,
      "target": { "id": "…", "type": "adset", "daily_budget": "300000", "…": "…" },
      "summary": { "action": "Đổi ngân sách", "object": "…", "field": "daily_budget", "old": "300.000 ₫", "new": "360.000 ₫" }
    }
  ]
}
```

Với plan tạo mới, mỗi op có `ref` (ví dụ `b1.campaign`), và tham chiếu tới bước trước bằng `"$ref:b1.campaign"`.
Khi apply, tham chiếu này được thay bằng ID thật.

## Log `logs/actions.jsonl`

Mỗi dòng là một JSON, token đã được che:

| `event` | Khi nào |
|---|---|
| `plan_rejected` | Preflight thất bại (kèm `problems`) |
| `plan_start` / `plan_done` / `plan_stopped` | Bắt đầu / xong / dừng ở lỗi |
| `op` | Từng thao tác: `time`, `endpoint`, `payload`, `result` (`ok`, `response` hoặc `error`) |
| `panic_start` / `panic_end` | Lệnh panic |
