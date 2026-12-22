# 05 — Kiến trúc và bảo trì

## Cấu trúc thư mục

```
cli.js                  Điểm vào: kiểm tra .halt → định tuyến lệnh → mã thoát
src/
  guard/                Lớp chặn (KHÔNG gọi mạng)
    rules.js            assertWriteAllowed(): allowlist endpoint/field, PAUSED, tiền tố, trần, bước %
    money.js            parseVnd / toApiAmount / formatVnd (VND không thập phân)
    halt.js             checkHalt()
    integrity.js        writePlan / verifyPlan (SHA-256 + plans/.index)
  config.js             Đọc .env (chỉ file, không đọc env shell), đăng ký token để che
  meta.js               Client Graph API: token qua header Authorization; postGuarded() là đường ghi duy nhất
  redact.js             Che token trong console và log
  plan.js               Lập plan (chỉ đọc API)
  apply.js              Preflight + thực thi tuần tự + log
  report.js             report / analyze
  check.js              Kiểm tra quyền
  panic.js              Dừng khẩn cấp
  template.js           Render {{biến}}, tham chiếu $ref
  log.js / format.js    Ghi logs/actions.jsonl; bảng, màu, ngày giờ VN
templates/              Template + vars mẫu
test/                   node:test, không gọi Meta
docs/                   Tài liệu này
plans/ logs/ vars/      Dữ liệu vận hành (gitignore)
```

## Luồng plan → apply

```
plan ──► đọc đối tượng (fetchTarget) ──► guard ──► plans/X.json + SHA-256 vào plans/.index ──► in bảng
                                                              │
                                     con người đọc bảng, duyệt │
                                                              ▼
apply ──► verifyPlan (hash) ──► chưa apply? ──► preflight: đọc lại + guard mọi op
      ──► từng op: checkHalt → resolve $ref → postGuarded (guard lần nữa) → log ──► dừng ở lỗi đầu tiên
```

## Thêm template mới

1. Tạo `templates/<ten-moi>.json` (tên chỉ gồm `a-z`, `0-9`, `-`), cấu trúc giống `tin-nhan-chi-nhanh.json`:
   - `variables`: khai báo biến với `type` ∈ `string | number | integer | vnd | digits`, tuỳ chọn `min`, `max`, `default`.
   - `ops`: mảng `{ ref, edge, params }`, với `edge` ∈ `campaigns | adsets | ads | adcreatives`.
   - Dùng `{{PREFIX}}` ở đầu mọi `name`, `"status": "PAUSED"` cho campaign/adset/ad, `"$ref:<ref>"` để nối các bước.
2. Viết file vars mẫu `templates/<ten-moi>.vars.example.json`.
3. Thử: `node cli.js plan create-from-template <ten-moi> --vars templates/<ten-moi>.vars.example.json`.
   Lệnh này chỉ lập plan; đừng apply bằng dữ liệu mẫu.

Lưu ý: Claude bị cấm sửa `src/`, `test/`. Thư mục `templates/` thì Claude sửa được, nhưng Claude Code sẽ hỏi bạn trước.
Guard vẫn bảo đảm template mới không thể tạo đối tượng ACTIVE, thiếu tiền tố hay vượt trần.

## Sửa code / guard

Claude Code trong dự án này bị cấm sửa code. Khi cần sửa:

1. Tự sửa bằng editor, hoặc tạm dùng Claude Code ở một bản clone khác không có `.claude/settings.json` này.
   Bản clone đó không có `.env`.
2. Thêm test cho mọi quy tắc guard mới trong `test/guard.test.js`.
3. `npm test` phải pass hết.
4. Review diff của `src/guard/` thật kỹ trước khi commit.

## Test

```bash
npm test     # node --test test/*.test.js
```

- `test/guard.test.js`: VND không nhân 100, vượt trần, vượt bước tăng 20%, `--force`, endpoint cấm, field cấm, `.halt`, plan bị sửa.
- `test/tooling.test.js`: template hàng loạt, che token, đánh giá `check`, `analyze`, CLI thoát mã 3 khi có `.halt`,
  `panic` từ chối khi không có terminal.

Không test nào gọi Meta API.

## Phiên bản Graph API

Meta ngừng hỗ trợ các phiên bản cũ theo chu kỳ. Khi nâng `META_API_VERSION`:

1. Đọc changelog của Marketing API cho phiên bản mới (tên field, enum objective/optimization_goal, targeting).
2. Đổi `META_API_VERSION` trong `.env`, chạy `node cli.js check`.
3. Lập thử plan từ template. Nếu Meta báo lỗi tham số khi apply, sửa template.
   Các đối tượng tạo dở đều ở trạng thái PAUSED.
