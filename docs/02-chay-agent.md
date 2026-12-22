# 02 — Chạy agent trong VS Code

Điều kiện: đã làm xong [01 — Cài đặt và file .env](01-cai-dat-env.md) và `node cli.js check` ra xanh.

## 1. Mở dự án

1. VS Code → **File → Open Folder** → chọn thư mục `ops-facebook-ads`. Phải mở **đúng thư mục gốc** dự án,
   vì Claude Code đọc `CLAUDE.md` và `.claude/` từ đó.
2. Lần đầu, hoặc mỗi khi `.claude/` / `CLAUDE.md` thay đổi: `Cmd+Shift+P` → **Developer: Reload Window**.
3. Mở khung Claude Code (biểu tượng Claude ở thanh bên).
4. Để **chế độ quyền mặc định**. Không dùng `--dangerously-skip-permissions` / *bypass permissions*:
   chế độ đó bỏ bước hỏi xác nhận `apply`.

Kiểm tra cấu hình đã nạp: gõ `/` và phải thấy `/bao-cao`, `/tao-camp`; gõ `/agents` và phải thấy `meta-ads`.

## 2. Claude được làm gì, không được làm gì

| Loại | Lệnh | Claude Code xử lý |
|---|---|---|
| Đọc | `node cli.js check`, `report`, `analyze` | Tự chạy, không hỏi |
| Lập plan | `node cli.js plan …` | Tự chạy, không hỏi (chưa ghi gì lên Meta) |
| Test | `npm test` | Tự chạy |
| **Thực thi** | `node cli.js apply plans/….json` | **Luôn hỏi bạn xác nhận** |
| Cấm | `panic`, `curl`, `wget`, `node -e`, `python -c`, đọc/sửa `.env`, sửa `src/`, `cli.js`, `plans/`, `logs/`, `.claude/`, `CLAUDE.md`, `test/`, `package.json` | Bị chặn |

Khi có file `.halt` ở gốc dự án, **mọi** thao tác Bash/Edit/Write của Claude bị hook chặn.

## 3. Báo cáo: `/bao-cao`

Gõ trong khung chat, ví dụ:

```
/bao-cao 7 ngày qua
/bao-cao từ 01/12 đến 14/12, chi tiết theo ad set
```

Claude chạy `analyze` (và `report --level adset|ad` nếu cần), rồi tóm tắt: tổng chi tiêu, giá/kết quả,
**camp đắt** (giá/KQ > 1,5 × trung vị, hoặc tiêu tiền mà 0 kết quả), **tần suất ≥ 3.0**, kèm gợi ý.
Skill này chỉ đọc. Muốn làm theo gợi ý thì nói rõ, Claude sẽ lập plan (mục 5).

"Kết quả" mặc định là *cuộc trò chuyện qua tin nhắn được bắt đầu*. Nếu muốn chỉ số khác, nói rõ loại action.

## 4. Tạo camp: `/tao-camp`

```
/tao-camp cho 2 chi nhánh: Quận 1 (10.7769, 106.7009) 300k/ngày bán kính 3km,
Thủ Đức (10.8494, 106.7537) 250k/ngày bán kính 5km, tuổi 20-45, cùng bài 123456789012345
```

Claude sẽ:

1. Hỏi thêm nếu thiếu (toạ độ, `post_id`, ngân sách…). Claude không được tự bịa.
2. Ghi file biến vào `vars/<ngày>-<mô-tả>.json`. Claude Code hỏi bạn cho phép ghi file.
3. Chạy `node cli.js plan create-from-template tin-nhan-chi-nhanh --vars vars/…json`.
4. Trình bày bảng và **dừng chờ bạn duyệt**.
5. Sau khi bạn duyệt: chạy `apply`, bạn bấm cho phép, Claude báo các ID đã tạo.
   Tất cả đối tượng mới đều ở trạng thái **PAUSED**.
6. Muốn chạy thật: Claude lập **plan mới** `set-status ACTIVE …`, bạn duyệt lần nữa.

## 5. Đổi ngân sách / bật tắt

Nói tự nhiên, ví dụ:

```
Tăng ngân sách ad set 120200000000001 lên 360.000
Tắt campaign 120200000000002 và 120200000000003
```

Claude chạy `plan set-budget …` / `plan set-status …` rồi trình bày bảng:

```
# │ Hành động     │ Đối tượng                         │ Trường       │       Cũ  │       Mới │ Ghi chú
──┼───────────────┼───────────────────────────────────┼──────────────┼───────────┼───────────┼─────────
1 │ Đổi ngân sách │ Ad set "[AI] Quận 1 - 3km" (1202…) │ daily_budget │ 300.000 ₫ │ 360.000 ₫ │ Δ +20.0%
```

Các giới hạn guard luôn áp dụng (bạn duyệt cũng không vượt được):

- Ngân sách/ngày > `META_MAX_DAILY_BUDGET`: **bị chặn**.
- Tăng > `META_MAX_BUDGET_STEP_PCT`% (mặc định 20%): bị chặn, trừ khi bạn yêu cầu rõ `--force`. Giảm không bị giới hạn.
  Plan khi đó hiện chữ **FORCE**. Cách an toàn hơn là tăng dần ≤ 20% qua nhiều ngày.
- Chỉ đổi được `status` (ACTIVE/PAUSED), `daily_budget`, `lifetime_budget`, `name`, `bid_amount`, `targeting`, `end_time`.

## 6. Cách duyệt một plan đúng cách

Trước khi duyệt, đọc bảng và tự hỏi:

- [ ] Đúng đối tượng (tên, ID) chưa?
- [ ] Tiền đúng đơn vị VNĐ chưa? (300.000 ₫, không phải 30.000.000 ₫)
- [ ] Có chữ **FORCE** không, và mình có thực sự muốn không?
- [ ] Số thao tác có đúng như mình yêu cầu không?

Sau đó trả lời rõ ràng, ví dụ **"duyệt plan plans/2026-12-15T…_set-budget.json"**. Khi Claude Code hiện hộp
xác nhận lệnh `apply`, kiểm tra đúng tên file đó rồi mới cho phép. Chọn **"Yes"** (một lần),
**không** chọn "Yes, and don't ask again".

Mỗi plan chỉ apply được một lần. Muốn làm lại thì lập plan mới.

## 7. Dùng subagent `meta-ads`

Subagent có quyền Bash, Read, Glob, Grep và không ghi được file. Hợp cho việc phân tích dài, giữ khung chat chính gọn:

```
Dùng agent meta-ads phân tích 30 ngày qua và lập plan giảm 20% ngân sách các ad set có tần suất ≥ 3
```

Subagent chỉ **lập plan và trả về bảng**, không bao giờ apply. Việc duyệt và apply diễn ra ở khung chat chính.

## 8. Khi Claude báo bị chặn

| Thông báo | Ý nghĩa | Bạn làm gì |
|---|---|---|
| `⛔ GUARD [BUDGET_CAP]` / `[BUDGET_STEP]` / `[FORBIDDEN_…]` (mã thoát 2) | Guard từ chối, chưa gửi gì lên Meta | Đọc lý do, điều chỉnh yêu cầu |
| `ĐÃ DỪNG KHẨN CẤP … .halt` (mã thoát 3 hoặc hook) | Đang có `.halt` | Claude phải dừng. Chỉ bạn gỡ `.halt` khi đã điều tra xong |
| `PLAN_TAMPERED` | File plan bị sửa sau khi tạo | Không apply, điều tra, lập plan mới |
| `đã được apply trước đó` | Plan đã chạy | Lập plan mới nếu cần |
| `Meta API lỗi …` | Meta từ chối | Xem thông báo; thường do token, quyền hoặc tham số template |

## 9. Lịch vận hành gợi ý

- **Sáng**: `/bao-cao hôm qua` → quyết định tắt/giảm/tăng → duyệt từng plan.
- **Hằng tuần**: `/bao-cao 7 ngày`, xem `logs/actions.jsonl` (bạn tự mở) để rà các thao tác đã làm.
- **Định kỳ**: `node cli.js check` sau mỗi lần thay token hoặc đổi quyền ở Business Settings.
